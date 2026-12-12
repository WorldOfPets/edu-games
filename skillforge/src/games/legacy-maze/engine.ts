import {
  METRIC_KEYS,
  type Choice,
  type ChosenOption,
  type DecisionOption,
  type Level,
  type LevelDependency,
  type LevelIncident,
  type LevelResult,
  type MetricKey,
  type Metrics,
  type Quality,
  type ResultDimension,
  type Simulation,
} from './types'

export const METRIC_LABELS: Record<MetricKey, string> = {
  risk: 'Миграционный риск',
  downtime: 'Простой',
  cost: 'Бюджет',
  compliance: 'Соответствие',
  load: 'Нагрузка команды',
}

export const QUALITY_LABEL: Record<Quality, string> = {
  strong: 'сильное',
  viable: 'допустимое',
  risky: 'рискованное',
}

export const QUALITY_VALUE: Record<Quality, number> = {
  strong: 1,
  viable: 0.55,
  risky: 0.15,
}

const LOAD_THRESHOLD = 65
const LOAD_RISK_WEIGHT = 0.4

export function clampMetric(key: MetricKey, value: number): number {
  if (key === 'risk' || key === 'compliance' || key === 'load') {
    return Math.max(0, Math.min(100, Math.round(value)))
  }
  return Math.max(0, Math.round(value))
}

export function applyEffects(metrics: Metrics, effects: Partial<Metrics>): Metrics {
  const next: Metrics = { ...metrics }
  for (const key of METRIC_KEYS) {
    const delta = effects[key]
    if (typeof delta === 'number') next[key] = clampMetric(key, next[key] + delta)
  }
  return next
}

export function optionForChoice(
  level: Level,
  choice: Choice,
): DecisionOption | undefined {
  const decision = level.decisions.find((item) => item.id === choice.decisionId)
  return decision?.options.find((item) => item.id === choice.optionId)
}

export function isLevelComplete(level: Level, choices: Choice[]): boolean {
  return level.decisions.every((decision) =>
    choices.some(
      (choice) =>
        choice.decisionId === decision.id &&
        decision.options.some((option) => option.id === choice.optionId),
    ),
  )
}

function selectedOptions(level: Level, choices: Choice[]): DecisionOption[] {
  const result: DecisionOption[] = []
  for (const decision of level.decisions) {
    const choice = choices.find((item) => item.decisionId === decision.id)
    if (!choice) continue
    const option = decision.options.find((item) => item.id === choice.optionId)
    if (option) result.push(option)
  }
  return result
}

export function effectiveRisk(metrics: Metrics): number {
  const overload = Math.max(0, metrics.load - LOAD_THRESHOLD)
  return Math.max(0, Math.min(100, Math.round(metrics.risk + overload * LOAD_RISK_WEIGHT)))
}

export function dependencyBreachesForSequence(
  level: Level,
  sequence: readonly string[],
): LevelDependency[] {
  return level.dependencies.filter((dependency) => {
    const before = sequence.indexOf(dependency.before)
    const after = sequence.indexOf(dependency.after)
    return before >= 0 && after >= 0 && before > after
  })
}

function dependencyIncidents(
  level: Level,
  chosen: DecisionOption[],
): { incidents: LevelIncident[]; breaches: LevelDependency[] } {
  const incidents: LevelIncident[] = []
  const breaches: LevelDependency[] = []
  const seen = new Set<string>()

  for (const option of chosen) {
    if (!option.sequence) continue
    for (const dependency of dependencyBreachesForSequence(level, option.sequence)) {
      const key = `${dependency.before}-${dependency.after}`
      if (seen.has(key)) continue
      seen.add(key)
      breaches.push(dependency)
      incidents.push({
        id: `dependency-${key}`,
        kind: 'dependency',
        status: 'breach',
        title: `Нарушена зависимость: ${dependency.label}`,
        detail: dependency.failure,
        penalty: dependency.penalty,
      })
    }
  }

  return { incidents, breaches }
}

function checkIncidents(
  level: Level,
  chosen: DecisionOption[],
  complete: boolean,
): LevelIncident[] {
  if (!complete) return []
  const tags = new Set(chosen.flatMap((option) => option.tags ?? []))
  return level.checks.map((check) => {
    const passed = tags.has(check.requiresTag)
    return {
      id: `check-${check.id}`,
      kind: 'check' as const,
      status: passed ? ('passed' as const) : ('breach' as const),
      title: check.label,
      detail: passed ? check.pass : check.fail,
      penalty: passed ? undefined : check.penalty,
    }
  })
}

export function simulateLevel(level: Level, choices: Choice[]): Simulation {
  const complete = isLevelComplete(level, choices)
  const chosen = selectedOptions(level, choices)
  let metrics: Metrics = { ...level.initial }

  for (const option of chosen) metrics = applyEffects(metrics, option.effects)

  const dependencies = dependencyIncidents(level, chosen)
  for (const dependency of dependencies.breaches) {
    metrics = applyEffects(metrics, dependency.penalty)
  }

  const checks = checkIncidents(level, chosen, complete)
  for (const incident of checks) {
    if (incident.penalty) metrics = applyEffects(metrics, incident.penalty)
  }

  return {
    metrics,
    effectiveRisk: effectiveRisk(metrics),
    incidents: [...dependencies.incidents, ...checks],
    dependencyBreaches: dependencies.breaches,
    complete,
  }
}

export function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score >= 85) return 3
  if (score >= 68) return 2
  if (score >= 48) return 1
  return 0
}

export function outcomeForStars(stars: number): 'stable' | 'contained' | 'fragile' | 'failed' {
  if (stars >= 3) return 'stable'
  if (stars >= 2) return 'contained'
  if (stars >= 1) return 'fragile'
  return 'failed'
}

function riskPoints(value: number, target: number): number {
  if (value <= target) return 25
  const remainder = Math.max(0, 1 - (value - target) / Math.max(1, 100 - target))
  return 25 * remainder
}

function downtimePoints(value: number, window: number): number {
  if (value <= window) return 20
  const remainder = Math.max(0, 1 - (value - window) / Math.max(1, window))
  return 20 * remainder
}

function costPoints(value: number, budget: number): number {
  if (value <= budget) return 20
  const remainder = Math.max(0, 1 - (value - budget) / Math.max(1, budget))
  return 20 * remainder
}

function compliancePoints(value: number, target: number): number {
  if (value >= target) return 25
  return 25 * Math.max(0, Math.min(1, value / Math.max(1, target)))
}

function rationalePoints(chosen: DecisionOption[], total: number): number {
  if (total <= 0) return 0
  const qualityTotal = chosen.reduce((sum, option) => sum + QUALITY_VALUE[option.quality], 0)
  return 10 * (qualityTotal / total)
}

function chosenBreakdown(level: Level, choices: Choice[]): ChosenOption[] {
  const chosen: ChosenOption[] = []
  for (const decision of level.decisions) {
    const choice = choices.find((item) => item.decisionId === decision.id)
    if (!choice) continue
    const option = decision.options.find((item) => item.id === choice.optionId)
    if (!option) continue
    chosen.push({
      decisionId: decision.id,
      decisionTitle: decision.title,
      optionId: option.id,
      label: option.label,
      quality: option.quality,
      feedback: option.feedback,
      effects: option.effects,
    })
  }
  return chosen
}

export function evaluateLevel(level: Level, choices: Choice[]): LevelResult {
  const simulation = simulateLevel(level, choices)
  const chosenOptions = selectedOptions(level, choices)
  const chosen = chosenBreakdown(level, choices)
  const complete = simulation.complete
  const metrics = simulation.metrics
  const risk = simulation.effectiveRisk

  const riskScore = Math.round(riskPoints(risk, level.riskTarget))
  const downtimeScore = Math.round(downtimePoints(metrics.downtime, level.window))
  const costScore = Math.round(costPoints(metrics.cost, level.budget))
  const complianceScore = Math.round(compliancePoints(metrics.compliance, level.complianceTarget))
  const rationaleScore = Math.round(rationalePoints(chosenOptions, level.decisions.length))

  const dimensions: ResultDimension[] = [
    {
      key: 'risk',
      label: 'Миграционный риск',
      points: riskScore,
      max: 25,
      detail:
        risk <= level.riskTarget
          ? `эффективный риск ${risk} при цели ≤ ${level.riskTarget}`
          : `эффективный риск ${risk}, цель ≤ ${level.riskTarget}; нагрузка ${metrics.load}`,
    },
    {
      key: 'downtime',
      label: 'Простой',
      points: downtimeScore,
      max: 20,
      detail:
        metrics.downtime <= level.window
          ? `${metrics.downtime} ч при окне ${level.window} ч`
          : `${metrics.downtime} ч, окно ${level.window} ч превышено`,
    },
    {
      key: 'cost',
      label: 'Бюджет',
      points: costScore,
      max: 20,
      detail:
        metrics.cost <= level.budget
          ? `${metrics.cost} из ${level.budget} млн ₽`
          : `${metrics.cost} млн ₽, смета ${level.budget} млн ₽ превышена`,
    },
    {
      key: 'compliance',
      label: 'Соответствие',
      points: complianceScore,
      max: 25,
      detail:
        metrics.compliance >= level.complianceTarget
          ? `${metrics.compliance} при цели ≥ ${level.complianceTarget}`
          : `${metrics.compliance}, цель ≥ ${level.complianceTarget}`,
    },
    {
      key: 'rationale',
      label: 'Обоснованность',
      points: rationaleScore,
      max: 10,
      detail: `${chosenOptions.filter((option) => option.quality === 'strong').length} сильных из ${
        level.decisions.length
      } решений`,
    },
  ]

  const score = complete
    ? Math.max(
        0,
        Math.min(
          100,
          dimensions.reduce((sum, dimension) => sum + dimension.points, 0),
        ),
      )
    : 0
  const stars: 0 | 1 | 2 | 3 = complete ? starsForScore(score) : 0
  const failures = simulation.incidents.filter((incident) => incident.status === 'breach')
  const dependencyFailures = failures.filter(
    (incident) => incident.kind === 'dependency',
  ).length
  const starCap: 0 | 1 | 2 | 3 =
    dependencyFailures >= 2 ? 1 : failures.length > 0 ? 2 : 3
  const cappedStars: 0 | 1 | 2 | 3 = Math.min(stars, starCap) as 0 | 1 | 2 | 3
  const outcome = cappedStars >= 1 ? level.outcomes.good : level.outcomes.bad

  return {
    levelId: level.id,
    complete,
    score,
    stars: cappedStars,
    metrics,
    effectiveRisk: risk,
    incidents: simulation.incidents,
    dependencyBreaches: simulation.dependencyBreaches,
    dimensions,
    chosen,
    outcome,
    compliance: metrics.compliance,
  }
}

export function effectParts(effects: Partial<Metrics>): {
  key: MetricKey
  label: string
  text: string
  tone: 'good' | 'bad' | 'neutral'
}[] {
  return METRIC_KEYS.flatMap((key) => {
    const delta = effects[key]
    if (typeof delta !== 'number' || delta === 0) return []
    const negativeIsGood = key !== 'compliance'
    const good = negativeIsGood ? delta < 0 : delta > 0
    const tone: 'good' | 'bad' = good ? 'good' : 'bad'
    const sign = delta > 0 ? '+' : '−'
    const value = Math.abs(delta)
    const text =
      key === 'downtime'
        ? `${sign}${value} ч`
        : key === 'cost'
          ? `${sign}${value} млн ₽`
          : key === 'compliance'
            ? `${sign}${value} п.п.`
            : `${sign}${value}`
    return [{ key, label: METRIC_LABELS[key], text, tone }]
  })
}


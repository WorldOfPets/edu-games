import {
  METRIC_KEYS,
  ROLE_IDS,
  type Choice,
  type CrisisLevel,
  type CrisisResult,
  type Decision,
  type DecisionOption,
  type DecisionTag,
  type Fact,
  type Handoff,
  type HandoffQuality,
  type HandoffReview,
  type HandoffTarget,
  type MetricKey,
  type Metrics,
  type OutcomeKey,
  type Quality,
  type ResultDimension,
  type RoleId,
  type RunStep,
  type TimelineEntry,
} from './types'

export const QUALITY_VALUE: Record<Quality, number> = {
  best: 1,
  ok: 0.62,
  bad: 0.2,
}

export const QUALITY_LABEL: Record<Quality, string> = {
  best: 'сильное',
  ok: 'допустимое',
  bad: 'слабое',
}

export const HANDOFF_QUALITY_LABEL: Record<HandoffQuality, string> = {
  useful: 'полезная передача',
  noise: 'шум',
  harmful: 'вредная передача',
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  health: 'Здоровье сервиса',
  dataLoss: 'Потери данных',
  regulatory: 'Регуляторный риск',
  trust: 'Доверие',
}

export const METRIC_SHORT_LABELS: Record<MetricKey, string> = {
  health: 'здоровье',
  dataLoss: 'данные',
  regulatory: 'регуляторный риск',
  trust: 'доверие',
}

export const ROLE_LABELS: Record<RoleId, string> = {
  engineer: 'инженер',
  commander: 'командир',
  comms: 'связь и право',
}

export const ROLE_SHORT_LABELS: Record<RoleId, string> = {
  engineer: 'Инженер',
  commander: 'Командир',
  comms: 'Связь/право',
}

export const FAILURE_LIMITS = {
  healthMin: 50,
  trustMin: 30,
  dataLossMax: 75,
  regulatoryMax: 85,
} as const

export function clampMetric(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function formatDuration(minutes: number): string {
  if (minutes < 0) return `−${formatDuration(Math.abs(minutes))}`
  if (minutes < 60) return `${minutes} мин`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} ч` : `${hours} ч ${rest} мин`
}

export function formatClock(clock: string, offsetMinutes: number): string {
  const match = clock.match(/(\d{1,2}):(\d{2})/)
  if (!match) return clock
  const prefix = clock.slice(0, match.index)
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const total = hours * 60 + minutes + offsetMinutes
  const dayShift = Math.floor(total / (24 * 60))
  const inDay = ((total % (24 * 60)) + 24 * 60) % (24 * 60)
  const hh = String(Math.floor(inDay / 60)).padStart(2, '0')
  const mm = String(inDay % 60).padStart(2, '0')
  const shift = dayShift > 0 ? ` +${dayShift} д` : ''
  return `${prefix}${hh}:${mm}${shift}`
}

export function metricTone(key: MetricKey, value: number): 'good' | 'mid' | 'bad' | 'critical' {
  const inverted = key === 'dataLoss' || key === 'regulatory'
  const level = inverted ? value : 100 - value
  if (level <= 20) return 'good'
  if (level <= 45) return 'mid'
  if (level <= 70) return 'bad'
  return 'critical'
}

export function metricState(key: MetricKey, value: number): string {
  const inverted = key === 'dataLoss' || key === 'regulatory'
  const good = inverted ? value <= 20 : value >= 80
  const bad = inverted ? value >= 60 : value <= 40
  if (good) return inverted ? 'под контролем' : 'в норме'
  if (bad) return inverted ? 'высокий' : 'низкий'
  return inverted ? 'умеренный' : 'проседает'
}

export function applyEffects(metrics: Metrics, effects: Partial<Metrics>): Metrics {
  const next: Metrics = { ...metrics }
  for (const key of METRIC_KEYS) {
    const delta = effects[key]
    if (typeof delta === 'number') next[key] = clampMetric(next[key] + delta)
  }
  return next
}

export function effectSummary(effects: Partial<Metrics>): string {
  return METRIC_KEYS.flatMap((key) => {
    const delta = effects[key]
    if (typeof delta !== 'number' || delta === 0) return []
    const inverted = key === 'dataLoss' || key === 'regulatory'
    const improves = inverted ? delta < 0 : delta > 0
    return [
      `${improves ? 'улучшает' : 'ухудшает'} ${METRIC_SHORT_LABELS[key]} на ${Math.abs(delta)}`,
    ]
  }).join(', ')
}

export function factById(level: CrisisLevel, factId: string): Fact | undefined {
  return level.facts.find((fact) => fact.id === factId)
}

export function decisionById(level: CrisisLevel, decisionId: string): Decision | undefined {
  return level.decisions.find((decision) => decision.id === decisionId)
}

export function handoffTarget(fact: Fact, role: RoleId): HandoffTarget | undefined {
  return fact.targets.find((target) => target.role === role)
}

export function knownFactIds(
  level: CrisisLevel,
  role: RoleId,
  handoffs: Handoff[],
): Set<string> {
  const ids = new Set(level.facts.filter((fact) => fact.owner === role).map((fact) => fact.id))
  for (const handoff of handoffs) {
    if (handoff.to !== role) continue
    const fact = factById(level, handoff.factId)
    if (fact && handoffTarget(fact, role)) ids.add(handoff.factId)
  }
  return ids
}

export function knowledgeFor(
  level: CrisisLevel,
  role: RoleId,
  handoffs: Handoff[],
): Fact[] {
  const ids = knownFactIds(level, role, handoffs)
  return level.facts.filter((fact) => ids.has(fact.id))
}

export function availableHandoffTargets(
  level: CrisisLevel,
  role: RoleId,
  fact: Fact,
  handoffs: Handoff[],
): HandoffTarget[] {
  if (!knownFactIds(level, role, handoffs).has(fact.id)) return []
  return fact.targets.filter((target) => {
    if (target.role === role) return false
    return !knownFactIds(level, target.role, handoffs).has(fact.id)
  })
}

export function isOptionAvailable(
  level: CrisisLevel,
  decision: Decision,
  option: DecisionOption,
  handoffs: Handoff[],
): boolean {
  if (!option.requiresFact) return true
  return knownFactIds(level, decision.role, handoffs).has(option.requiresFact)
}

export function bestOption(decision: Decision): DecisionOption | undefined {
  return decision.options.find((option) => option.quality === 'best')
}

export function handoffsFromSteps(steps: RunStep[]): Handoff[] {
  return steps.flatMap((step) =>
    step.kind === 'handoff' ? [{ factId: step.factId, to: step.to }] : [],
  )
}

export function choicesFromSteps(steps: RunStep[]): Choice[] {
  return steps.flatMap((step) =>
    step.kind === 'choice'
      ? [{ decisionId: step.decisionId, optionId: step.optionId }]
      : [],
  )
}

export function stepsFromParts(handoffs: Handoff[], choices: Choice[]): RunStep[] {
  return [
    ...handoffs.map<RunStep>((handoff) => ({
      kind: 'handoff',
      factId: handoff.factId,
      to: handoff.to,
    })),
    ...choices.map<RunStep>((choice) => ({
      kind: 'choice',
      decisionId: choice.decisionId,
      optionId: choice.optionId,
    })),
  ]
}

export function metricsForSteps(level: CrisisLevel, steps: RunStep[]): Metrics {
  let metrics: Metrics = { ...level.initialMetrics }
  const knowledge: Record<RoleId, Set<string>> = {
    engineer: new Set(),
    commander: new Set(),
    comms: new Set(),
  }
  for (const fact of level.facts) knowledge[fact.owner].add(fact.id)

  for (const step of steps) {
    if (step.kind === 'handoff') {
      const fact = factById(level, step.factId)
      if (!fact) continue
      const target = handoffTarget(fact, step.to)
      if (!target) continue
      if (knowledge[step.to].has(fact.id)) continue
      const holder = ROLE_IDS.some((role) => knowledge[role].has(fact.id))
      if (!holder) continue
      knowledge[step.to].add(fact.id)
      metrics = applyEffects(metrics, target.effects ?? {})
      continue
    }

    const decision = decisionById(level, step.decisionId)
    const option = decision?.options.find((candidate) => candidate.id === step.optionId)
    if (!decision || !option) continue
    if (option.requiresFact && !knowledge[decision.role].has(option.requiresFact)) continue
    metrics = applyEffects(metrics, option.effects)
  }

  return metrics
}

export function minutesForSteps(level: CrisisLevel, steps: RunStep[]): number {
  let minutes = 0
  const knowledge: Record<RoleId, Set<string>> = {
    engineer: new Set(),
    commander: new Set(),
    comms: new Set(),
  }
  for (const fact of level.facts) knowledge[fact.owner].add(fact.id)
  const chosen = new Set<string>()

  for (const step of steps) {
    if (step.kind === 'handoff') {
      const fact = factById(level, step.factId)
      if (!fact) continue
      const target = handoffTarget(fact, step.to)
      if (!target) continue
      if (knowledge[step.to].has(fact.id)) continue
      const holder = ROLE_IDS.some((role) => knowledge[role].has(fact.id))
      if (!holder) continue
      knowledge[step.to].add(fact.id)
      minutes += target.minutes
      continue
    }

    const decision = decisionById(level, step.decisionId)
    const option = decision?.options.find((candidate) => candidate.id === step.optionId)
    if (!decision || !option || chosen.has(decision.id)) continue
    if (option.requiresFact && !knowledge[decision.role].has(option.requiresFact)) continue
    chosen.add(decision.id)
    minutes += option.minutes
  }

  return minutes
}

function averageQuality(options: DecisionOption[], fallback: number): number {
  if (options.length === 0) return fallback
  return options.reduce((total, option) => total + QUALITY_VALUE[option.quality], 0) / options.length
}

function taggedQuality(
  decisions: Decision[],
  chosen: Map<string, DecisionOption>,
  tag: DecisionTag,
  fallback: number,
): number {
  const options = decisions.flatMap((decision) => {
    const option = chosen.get(decision.id)
    return option?.tags?.includes(tag) ? [option] : []
  })
  return averageQuality(options, fallback)
}

function starsForScore(score: number, failed: boolean): 0 | 1 | 2 | 3 {
  if (failed) return 0
  if (score >= 82) return 3
  if (score >= 66) return 2
  if (score >= 50) return 1
  return 0
}

function outcomeFor(score: number, failed: boolean): OutcomeKey {
  if (failed) return 'failed'
  if (score >= 82) return 'bridged'
  if (score >= 66) return 'contained'
  return 'costly'
}

const OUTCOME_TITLES: Record<OutcomeKey, string> = {
  bridged: 'Мост выдержал',
  contained: 'Инцидент удержан',
  costly: 'Дорогая ночь',
  failed: 'Смена провалена',
}

export function evaluateRun(level: CrisisLevel, steps: RunStep[]): CrisisResult {
  const knowledge: Record<RoleId, Set<string>> = {
    engineer: new Set(),
    commander: new Set(),
    comms: new Set(),
  }
  for (const fact of level.facts) knowledge[fact.owner].add(fact.id)

  const chosen = new Map<string, DecisionOption>()
  const timeline: TimelineEntry[] = []
  const handoffReviews: HandoffReview[] = []
  let metrics: Metrics = { ...level.initialMetrics }
  let minutesUsed = 0
  let usefulHandoffs = 0
  let noiseHandoffs = 0
  let harmfulHandoffs = 0
  let invalidSteps = 0

  for (const [stepIndex, step] of steps.entries()) {
    if (step.kind === 'handoff') {
      const fact = factById(level, step.factId)
      const target = fact ? handoffTarget(fact, step.to) : undefined
      if (!fact || !target) {
        invalidSteps += 1
        continue
      }
      if (knowledge[step.to].has(fact.id)) {
        invalidSteps += 1
        continue
      }
      const holder = ROLE_IDS.find((role) => knowledge[role].has(fact.id))
      if (!holder) {
        invalidSteps += 1
        continue
      }

      knowledge[step.to].add(fact.id)
      const startedAt = minutesUsed
      minutesUsed += target.minutes
      metrics = applyEffects(metrics, target.effects ?? {})
      if (target.quality === 'useful') usefulHandoffs += 1
      else if (target.quality === 'noise') noiseHandoffs += 1
      else harmfulHandoffs += 1

      timeline.push({
        id: `h-${stepIndex}-${fact.id}-${step.to}`,
        kind: 'handoff',
        at: formatClock(level.clock, startedAt),
        minutes: minutesUsed,
        title: `${fact.title} → ${ROLE_LABELS[step.to]}`,
        detail: target.note,
        tone:
          target.quality === 'useful'
            ? 'good'
            : target.quality === 'noise'
              ? 'neutral'
              : 'bad',
        factId: fact.id,
      })
      handoffReviews.push({
        factId: fact.id,
        factTitle: fact.title,
        from: fact.owner,
        to: step.to,
        quality: target.quality,
        minutes: target.minutes,
        note: target.note,
      })
      continue
    }

    const decision = decisionById(level, step.decisionId)
    const option = decision?.options.find((candidate) => candidate.id === step.optionId)
    if (!decision || !option || chosen.has(decision.id)) {
      invalidSteps += 1
      continue
    }
    if (option.requiresFact && !knowledge[decision.role].has(option.requiresFact)) {
      invalidSteps += 1
      continue
    }

    chosen.set(decision.id, option)
    const startedAt = minutesUsed
    minutesUsed += option.minutes
    metrics = applyEffects(metrics, option.effects)
    timeline.push({
      id: `d-${stepIndex}-${decision.id}`,
      kind: 'decision',
      at: formatClock(level.clock, startedAt),
      minutes: minutesUsed,
      title: option.label,
      detail: decision.prompt,
      tone: option.quality === 'best' ? 'good' : option.quality === 'ok' ? 'neutral' : 'bad',
    })
  }

  const chosenOptions = [...chosen.values()]
  const decisionValue =
    level.decisions.reduce((total, decision) => {
      const option = chosen.get(decision.id)
      return total + (option ? QUALITY_VALUE[option.quality] : 0)
    }, 0) / Math.max(1, level.decisions.length)
  const correct = chosenOptions.filter((option) => option.quality === 'best').length
  const escalationValue = taggedQuality(level.decisions, chosen, 'escalation', decisionValue)
  const communicationValue = taggedQuality(
    level.decisions,
    chosen,
    'communication',
    decisionValue,
  )

  const handoffTotal = usefulHandoffs + noiseHandoffs + harmfulHandoffs
  const bridgeValue =
    handoffTotal === 0
      ? 0
      : (usefulHandoffs + noiseHandoffs * 0.35) / handoffTotal

  const recoveryValue = metrics.health / 100
  const timeValue = Math.max(
    0,
    Math.min(1, 1 - minutesUsed / Math.max(1, level.timeBudget)),
  )
  const damageValue =
    (100 - metrics.dataLoss + (100 - metrics.regulatory) + metrics.trust) / 300
  const overtime = Math.max(0, minutesUsed - level.timeBudget)

  const raw =
    recoveryValue * 30 +
    timeValue * 10 +
    escalationValue * 15 +
    communicationValue * 20 +
    bridgeValue * 10 +
    damageValue * 15

  const failureReasons: string[] = []
  if (chosen.size < level.decisions.length) {
    failureReasons.push(
      `Не все решения приняты: ${chosen.size} из ${level.decisions.length}.`,
    )
  }
  if (invalidSteps > 0) {
    failureReasons.push(
      `Часть действий не выполнена: ${invalidSteps} — факт не был передан роли вовремя.`,
    )
  }
  if (metrics.health < FAILURE_LIMITS.healthMin) {
    failureReasons.push(
      `Сервис не восстановлен: здоровье ${metrics.health}/100, порог ${FAILURE_LIMITS.healthMin}.`,
    )
  }
  if (metrics.trust < FAILURE_LIMITS.trustMin) {
    failureReasons.push(
      `Доверие ниже допустимого: ${metrics.trust}/100, порог ${FAILURE_LIMITS.trustMin}.`,
    )
  }
  if (metrics.dataLoss > FAILURE_LIMITS.dataLossMax) {
    failureReasons.push(
      `Потери данных выше порога: ${metrics.dataLoss}/100, допустимо ${FAILURE_LIMITS.dataLossMax}.`,
    )
  }
  if (metrics.regulatory > FAILURE_LIMITS.regulatoryMax) {
    failureReasons.push(
      `Регуляторный риск выше порога: ${metrics.regulatory}/100, допустимо ${FAILURE_LIMITS.regulatoryMax}.`,
    )
  }
  if (minutesUsed > level.timeBudget) {
    failureReasons.push(
      `Бюджет времени исчерпан: ${minutesUsed} из ${level.timeBudget} минут.`,
    )
  }
  if (raw < 50) {
    failureReasons.push(
      `Итоговый счёт ниже порога 50: ${Math.round(raw)}/100.`,
    )
  }

  const failed = failureReasons.length > 0
  const score = failed ? Math.min(45, Math.round(raw)) : Math.round(raw)
  const stars = starsForScore(score, failed)
  const outcomeKey = outcomeFor(score, failed)
  const outcomeText =
    outcomeKey === 'bridged'
      ? level.outcomes.bridged
      : outcomeKey === 'failed'
        ? level.outcomes.failed
        : level.outcomes.contained

  const dimensions: ResultDimension[] = [
    {
      key: 'recovery',
      label: 'Восстановление',
      points: Math.round(recoveryValue * 30),
      max: 30,
      detail: `Здоровье сервиса ${metrics.health}/100`,
    },
    {
      key: 'time',
      label: 'Время',
      points: Math.round(timeValue * 10),
      max: 10,
      detail:
        overtime > 0
          ? `Просрочка ${formatDuration(overtime)}`
          : `${minutesUsed} из ${level.timeBudget} минут, осталось ${formatDuration(level.timeBudget - minutesUsed)}`,
    },
    {
      key: 'escalation',
      label: 'Эскалация',
      points: Math.round(escalationValue * 15),
      max: 15,
      detail:
        Math.round(escalationValue * 100) +
        '% по эскалационным решениям',
    },
    {
      key: 'communication',
      label: 'Коммуникация',
      points: Math.round(communicationValue * 20),
      max: 20,
      detail: Math.round(communicationValue * 100) + '% по сообщениям наружу и внутрь',
    },
    {
      key: 'bridge',
      label: 'Мост фактов',
      points: Math.round(bridgeValue * 10),
      max: 10,
      detail:
        handoffTotal === 0
          ? 'Ни один факт не передан между ролями'
          : `${usefulHandoffs} полезных, ${noiseHandoffs} шумных, ${harmfulHandoffs} вредных`,
    },
    {
      key: 'damage',
      label: 'Ущерб',
      points: Math.round(damageValue * 15),
      max: 15,
      detail: `данные ${metrics.dataLoss}, регуляторный риск ${metrics.regulatory}, доверие ${metrics.trust}`,
    },
  ]

  return {
    score,
    stars,
    passed: !failed && stars > 0,
    failed,
    failureReasons,
    correct,
    decisionsTotal: level.decisions.length,
    minutesUsed,
    overtime,
    metrics,
    usefulHandoffs,
    noiseHandoffs,
    harmfulHandoffs,
    bridgeAccuracy: Math.round(bridgeValue * 100),
    escalation: Math.round(escalationValue * 100),
    communication: Math.round(communicationValue * 100),
    outcomeKey,
    outcomeTitle: OUTCOME_TITLES[outcomeKey],
    outcomeText,
    dimensions,
    handoffReviews,
    timeline,
  }
}

export function evaluateLevel(
  level: CrisisLevel,
  choices: Choice[],
  handoffs: Handoff[],
): CrisisResult {
  return evaluateRun(level, stepsFromParts(handoffs, choices))
}

export function maskTimelineForRole(
  level: CrisisLevel,
  role: RoleId,
  handoffs: Handoff[],
  timeline: TimelineEntry[],
): TimelineEntry[] {
  const known = knownFactIds(level, role, handoffs)
  return timeline.map((entry) => {
    if (entry.kind !== 'handoff' || !entry.factId || known.has(entry.factId)) {
      return entry
    }
    return {
      ...entry,
      title: 'Факт передан другой роли',
      detail: 'Содержание скрыто: этого факта нет на пульте.',
    }
  })
}

import {
  METRIC_KEYS,
  type Choice,
  type Decision,
  type DecisionOption,
  type MetricKey,
  type Metrics,
  type OutcomeKey,
  type Quality,
  type ResultDimension,
  type RoleId,
  type ZeroDayLevel,
  type ZeroDayResult,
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

export const METRIC_LABELS: Record<MetricKey, string> = {
  severity: 'Критичность',
  dataLoss: 'Потери данных',
  downtime: 'Простой',
  regulatory: 'Регуляторный риск',
  reputation: 'Репутационный риск',
}

export const METRIC_SHORT_LABELS: Record<MetricKey, string> = {
  severity: 'критичность',
  dataLoss: 'данные',
  downtime: 'простой',
  regulatory: 'регуляторный риск',
  reputation: 'репутация',
}

export const ROLE_LABELS: Record<RoleId, string> = {
  soc: 'SOC',
  engineer: 'инженер',
  lawyer: 'юрист',
  comms: 'коммуникации',
}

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

export function riskLabel(value: number): string {
  if (value <= 20) return 'низкий'
  if (value <= 40) return 'умеренный'
  if (value <= 60) return 'высокий'
  return 'критический'
}

export function riskTone(value: number): 'low' | 'mid' | 'high' | 'critical' {
  if (value <= 20) return 'low'
  if (value <= 40) return 'mid'
  if (value <= 60) return 'high'
  return 'critical'
}

export function applyEffects(metrics: Metrics, effects: Partial<Metrics>): Metrics {
  const next: Metrics = { ...metrics }
  for (const key of METRIC_KEYS) {
    const delta = effects[key]
    if (typeof delta === 'number') next[key] = clampMetric(next[key] + delta)
  }
  return next
}

export function optionForChoice(
  level: ZeroDayLevel,
  choice: Choice,
): DecisionOption | undefined {
  const decision = level.decisions.find((item) => item.id === choice.decisionId)
  return decision?.options.find((item) => item.id === choice.optionId)
}

export function metricsForChoices(level: ZeroDayLevel, choices: Choice[]): Metrics {
  let metrics: Metrics = { ...level.initialMetrics }
  for (const decision of level.decisions) {
    const choice = choices.find((item) => item.decisionId === decision.id)
    if (!choice) continue
    const option = decision.options.find((item) => item.id === choice.optionId)
    if (option) metrics = applyEffects(metrics, option.effects)
  }
  return metrics
}

export function minutesForChoices(level: ZeroDayLevel, choices: Choice[]): number {
  let minutes = 0
  for (const choice of choices) {
    const option = optionForChoice(level, choice)
    if (option) minutes += option.minutes
  }
  return minutes
}

export function riskIndex(metrics: Metrics): number {
  const total = METRIC_KEYS.reduce((sum, key) => sum + metrics[key], 0)
  return Math.round(total / METRIC_KEYS.length)
}

export function bestOption(decision: Decision): DecisionOption | undefined {
  return decision.options.find((option) => option.quality === 'best')
}

function averageQuality(options: DecisionOption[], fallback: number): number {
  if (options.length === 0) return fallback
  return options.reduce((sum, option) => sum + QUALITY_VALUE[option.quality], 0) / options.length
}

function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score >= 85) return 3
  if (score >= 65) return 2
  if (score >= 45) return 1
  return 0
}

function outcomeForResult(score: number, risk: number): OutcomeKey {
  if (score >= 85 && risk <= 55) return 'controlled'
  if (score >= 65 && risk <= 65) return 'limited'
  if (score >= 45) return 'costly'
  return 'crisis'
}

const OUTCOME_TITLE: Record<OutcomeKey, string> = {
  controlled: 'Инцидент локализован',
  limited: 'Ущерб ограничен',
  costly: 'Дорогая победа',
  crisis: 'Кризис вышел из-под контроля',
}

export function evaluateLevel(
  level: ZeroDayLevel,
  choices: Choice[],
  consultedRoles: RoleId[],
): ZeroDayResult {
  const found: DecisionOption[] = []
  let decisionTotal = 0

  for (const decision of level.decisions) {
    const choice = choices.find((item) => item.decisionId === decision.id)
    const option = choice
      ? decision.options.find((item) => item.id === choice.optionId)
      : undefined
    if (!option) continue
    found.push(option)
    decisionTotal += QUALITY_VALUE[option.quality]
  }

  const decisionValue = decisionTotal / Math.max(1, level.decisions.length)
  const correct = found.filter((option) => option.quality === 'best').length
  const defensible = found.filter((option) => option.quality !== 'bad').length

  const communicationOptions = found.filter((option) =>
    option.tags?.includes('communication'),
  )
  const complianceOptions = found.filter((option) =>
    option.tags?.includes('compliance'),
  )
  const communicationValue = averageQuality(communicationOptions, decisionValue)
  const complianceValue = averageQuality(complianceOptions, decisionValue)

  const uniqueRoles = new Set(consultedRoles)
  const roleValue = Math.min(1, uniqueRoles.size / Math.max(1, level.roleSlots))

  const metrics = metricsForChoices(level, choices)
  const risk = riskIndex(metrics)
  const outcomeValue = Math.max(0, 1 - risk / 100)
  const minutesUsed = minutesForChoices(level, choices)
  const overtime = Math.max(0, minutesUsed - level.timeBudget)
  const penalty = Math.min(12, Math.ceil(overtime / 10) * 2)

  const raw =
    decisionValue * 45 +
    roleValue * 10 +
    communicationValue * 15 +
    complianceValue * 15 +
    outcomeValue * 15 -
    penalty
  const score = Math.max(0, Math.min(100, Math.round(raw)))
  const stars = starsForScore(score)
  const outcomeKey = outcomeForResult(score, risk)

  const dimensions: ResultDimension[] = [
    {
      key: 'decisions',
      label: 'Решения',
      points: Math.round(decisionValue * 45),
      max: 45,
      detail: `${correct} из ${level.decisions.length} сильных, ${defensible} защитимых`,
    },
    {
      key: 'roles',
      label: 'Роли',
      points: Math.round(roleValue * 10),
      max: 10,
      detail: `${uniqueRoles.size} из ${level.roleSlots} слотов штаба`,
    },
    {
      key: 'communication',
      label: 'Коммуникация',
      points: Math.round(communicationValue * 15),
      max: 15,
      detail: `${Math.round(communicationValue * 100)}% по выбранным коммуникационным решениям`,
    },
    {
      key: 'compliance',
      label: 'Комплаенс',
      points: Math.round(complianceValue * 15),
      max: 15,
      detail: `${Math.round(complianceValue * 100)}% по выбранным комплаенс-решениям`,
    },
    {
      key: 'outcome',
      label: 'Исход',
      points: Math.round(outcomeValue * 15),
      max: 15,
      detail: `средний риск ${risk}/100`,
    },
  ]

  return {
    score,
    stars,
    correct,
    defensible,
    decisionsTotal: level.decisions.length,
    minutesUsed,
    overtime,
    roleCoverage: Math.round(roleValue * 100),
    communication: Math.round(communicationValue * 100),
    compliance: Math.round(complianceValue * 100),
    metrics,
    risk,
    outcomeKey,
    outcomeTitle: OUTCOME_TITLE[outcomeKey],
    outcomeText:
      outcomeKey === 'controlled' || outcomeKey === 'limited'
        ? level.outcomes.controlled
        : level.outcomes.severe,
    dimensions,
  }
}

export function effectSummary(effects: Partial<Metrics>): string {
  return METRIC_KEYS.flatMap((key) => {
    const delta = effects[key]
    if (typeof delta !== 'number' || delta === 0) return []
    const direction = delta < 0 ? 'снижает' : 'повышает'
    return [`${direction} ${METRIC_SHORT_LABELS[key]} на ${Math.abs(delta)}`]
  }).join(', ')
}

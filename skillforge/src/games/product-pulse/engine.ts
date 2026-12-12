import type {
  BossConfig,
  DecisionTrace,
  LevelResult,
  MetricEffect,
  MetricKey,
  OutcomeCheck,
  OutcomeResult,
  ProductLevel,
  ProductMetrics,
  RationaleCriterionId,
  RationaleResult,
} from './types'

export type MetricFormat = 'revenue' | 'money' | 'percent' | 'capacity'

export type MetricMeta = {
  label: string
  short: string
  format: MetricFormat
  better: 'up' | 'down'
  max: number
}

export const METRIC_KEYS: MetricKey[] = [
  'revenue',
  'activation',
  'retention',
  'cac',
  'ltv',
  'capacity',
  'trust',
  'evidence',
]

export const METRIC_META: Record<MetricKey, MetricMeta> = {
  revenue: {
    label: 'MRR',
    short: 'выручка в месяц',
    format: 'revenue',
    better: 'up',
    max: 5000,
  },
  activation: {
    label: 'Активация',
    short: 'первый результат клиента',
    format: 'percent',
    better: 'up',
    max: 100,
  },
  retention: {
    label: 'Retention',
    short: 'удержание через 30 дней',
    format: 'percent',
    better: 'up',
    max: 100,
  },
  cac: {
    label: 'CAC',
    short: 'стоимость привлечения',
    format: 'money',
    better: 'down',
    max: 100000,
  },
  ltv: {
    label: 'LTV',
    short: 'ценность клиента',
    format: 'money',
    better: 'up',
    max: 100000,
  },
  capacity: {
    label: 'Мощность',
    short: 'запас команды',
    format: 'capacity',
    better: 'up',
    max: 100,
  },
  trust: {
    label: 'Доверие',
    short: 'доверие стейкхолдеров',
    format: 'percent',
    better: 'up',
    max: 100,
  },
  evidence: {
    label: 'Доказательства',
    short: 'проверенные факты',
    format: 'percent',
    better: 'up',
    max: 100,
  },
}

export const MIN_RATIONALE_LENGTH = 40

export function clampMetric(key: MetricKey, value: number): number {
  return Math.max(0, Math.min(METRIC_META[key].max, Math.round(value)))
}

export function applyEffects(metrics: ProductMetrics, effects: MetricEffect): ProductMetrics {
  const next: ProductMetrics = { ...metrics }
  for (const key of METRIC_KEYS) {
    const delta = effects[key]
    if (delta === undefined) continue
    next[key] = clampMetric(key, next[key] + delta)
  }
  return next
}

export function ltvCacRatio(metrics: ProductMetrics): number {
  if (metrics.cac <= 0 || metrics.ltv <= 0) return 0
  return metrics.ltv / metrics.cac
}

export function applyPath(
  level: ProductLevel,
  picks: Record<string, string>,
): { metrics: ProductMetrics; traces: DecisionTrace[] } {
  let metrics: ProductMetrics = { ...level.baseline }
  const traces: DecisionTrace[] = []

  for (const decision of level.decisions) {
    const optionId = picks[decision.id]
    if (!optionId) break
    const option = decision.options.find((item) => item.id === optionId)
    if (!option) {
      throw new Error(`Неизвестный вариант «${optionId}» в решении «${decision.title}».`)
    }

    const before = metrics
    const after = applyEffects(before, option.effects)
    traces.push({
      decisionId: decision.id,
      decisionTitle: decision.title,
      optionId: option.id,
      optionLabel: option.label,
      quality: option.quality,
      tags: [...option.tags],
      consequence: option.consequence,
      evidence: option.evidence,
      before,
      after,
    })
    metrics = after
  }

  return { metrics, traces }
}

function criterionPassed(id: RationaleCriterionId, text: string): boolean {
  const normalized = text.toLowerCase()
  if (id === 'metric') {
    return (
      /retention|mrr|cac|ltv|payback|churn/.test(normalized) ||
      /(удерж|отток|активац|выручк|конверси|окупа|доход)/.test(normalized)
    )
  }
  if (id === 'tradeoff') {
    return (
      /(риск|ценой|зато|однако|вместо|отказ|компромисс|потер|дорог|медленн|жертв)/.test(
        normalized,
      )
    )
  }
  return /(недел|спринт|месяц|квартал|a\/b|эксперимент|провер|порог|метрик|через)/.test(
    normalized,
  )
}

export function scoreRationale(text: string, boss: BossConfig): RationaleResult {
  const trimmed = text.trim()
  const criteria = boss.rubric.map((criterion) => ({
    id: criterion.id,
    label: criterion.label,
    hint: criterion.hint,
    passed: criterionPassed(criterion.id, trimmed),
  }))
  const points = criteria.filter((criterion) => criterion.passed).length * 2

  return {
    text: trimmed,
    length: trimmed.length,
    criteria,
    points,
    maxPoints: boss.rubric.length * 2,
  }
}

function evaluateOutcome(check: OutcomeCheck, metrics: ProductMetrics): OutcomeResult {
  const actual = check.metric === 'ratio' ? ltvCacRatio(metrics) : metrics[check.metric]
  const passed = check.op === 'gte' ? actual >= check.value : actual <= check.value
  return { ...check, actual, passed }
}

export function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score >= 86) return 3
  if (score >= 65) return 2
  if (score >= 45) return 1
  return 0
}

function resultHeadline(level: ProductLevel, stars: 0 | 1 | 2 | 3, missingRationale: boolean): string {
  if (missingRationale) return 'Совет ждёт обоснование'
  if (stars === 3) return level.boss ? 'Совет дал добро' : 'Ставка сработала'
  if (stars === 2) return 'Спринт закрыт, но цена видна'
  if (stars === 1) return 'Прошли, но потеряли сигнал'
  return 'Решение не прошло'
}

function resultVerdict(stars: 0 | 1 | 2 | 3, criticalFailures: string[]): string {
  if (stars === 3) {
    return 'Метрики и решения сходятся: команда получила результат и не сожгла доверие.'
  }
  if (criticalFailures.length > 0) {
    return `Критический порог не пройден: ${criticalFailures.join('; ')}. Поэтому потолок — ${
      criticalFailures.length >= 2 ? 'одна звезда' : 'две звезды'
    }, даже если общий счёт высокий.`
  }
  if (stars === 2) {
    return 'Результат есть, но запас прочности меньше, чем хотелось бы. Разбери, где потерял сигнал.'
  }
  if (stars === 1) {
    return 'Спринт закрыт с потерями. Это не провал знания, а дорогая ставка — переиграй её с другим фокусом.'
  }
  return 'Совет или рынок не принял решение. Переиграй спринт: сначала порог, потом действие.'
}

export function simulateLevel(
  level: ProductLevel,
  picks: Record<string, string>,
  rationaleText = '',
): LevelResult {
  const path = applyPath(level, picks)
  if (path.traces.length !== level.decisions.length) {
    throw new Error('Не все решения спринта приняты.')
  }

  const metrics = path.metrics
  const ratio = ltvCacRatio(metrics)
  const outcomes = level.outcomes.map((check) => evaluateOutcome(check, metrics))
  const maxOutcomePoints = level.outcomes.reduce((sum, check) => sum + check.weight, 0)
  const outcomePoints = outcomes.reduce(
    (sum, check) => (check.passed ? sum + check.weight : sum),
    0,
  )

  const rationale = level.boss ? scoreRationale(rationaleText, level.boss) : undefined
  const missingRationale = Boolean(
    level.boss && rationaleText.trim().length < Math.max(level.boss.minLength, MIN_RATIONALE_LENGTH),
  )
  const maxQualityPoints =
    level.decisions.length * 2 + (level.boss ? level.boss.rubric.length * 2 : 0)
  const qualityPoints =
    path.traces.reduce((sum, trace) => sum + trace.quality, 0) + (rationale?.points ?? 0)
  const qualityComponent = (qualityPoints / maxQualityPoints) * 65
  const outcomeComponent = (outcomePoints / maxOutcomePoints) * 35
  const rawScore = Math.round(qualityComponent + outcomeComponent)
  const score = missingRationale ? Math.min(rawScore, 44) : rawScore
  const criticalFailures = outcomes
    .filter((outcome) => outcome.critical && !outcome.passed)
    .map((outcome) => outcome.label)

  let stars = missingRationale ? 0 : starsForScore(score)
  if (criticalFailures.length >= 2) {
    stars = Math.min(stars, 1) as 0 | 1 | 2 | 3
  } else if (criticalFailures.length === 1) {
    stars = Math.min(stars, 2) as 0 | 1 | 2 | 3
  }
  if (level.boss && !missingRationale) {
    const rationalePoints = rationale?.points ?? 0
    if (rationalePoints < 4) stars = Math.min(stars, 2) as 0 | 1 | 2 | 3
    if (rationalePoints === 0) stars = Math.min(stars, 1) as 0 | 1 | 2 | 3
  }

  return {
    levelId: level.id,
    metrics,
    ratio,
    traces: path.traces,
    outcomes,
    qualityPoints,
    maxQualityPoints,
    outcomePoints,
    maxOutcomePoints,
    rationale,
    missingRationale,
    criticalFailures,
    score,
    stars,
    passed: stars > 0 && !missingRationale,
    headline: resultHeadline(level, stars, missingRationale),
    verdict: reasonForVerdict(stars, criticalFailures, missingRationale),
  }
}

function reasonForVerdict(
  stars: 0 | 1 | 2 | 3,
  criticalFailures: string[],
  missingRationale: boolean,
): string {
  if (missingRationale) {
    return 'Стратегия не защищена: совет не может голосовать за решение без метрики, цены и проверки.'
  }
  return resultVerdict(stars, criticalFailures)
}

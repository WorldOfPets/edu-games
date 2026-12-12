export const METRIC_KEYS = ['activation', 'retention', 'revenue', 'trust'] as const

export type MetricKey = (typeof METRIC_KEYS)[number]
export type Metrics = Record<MetricKey, number>
export type TeamId = 'product' | 'engineering' | 'growth'

export type ExperimentCard = {
  id: string
  name: string
  team: TeamId
  cost: 1 | 2
  effects: Partial<Metrics>
}

export type TycoonLevel = {
  id: number
  title: string
  brief: string
  stakeholder: {
    name: string
    role: string
  }
  baseline: Metrics
  targets: Partial<Metrics>
  trustFloor: number
  threeStarTrust: number
  deck: ExperimentCard[]
}

export type Plan = Record<number, string[]>

export type WeekOutcome = {
  before: Metrics
  after: Metrics
  deltas: Metrics
  conflictTeams: TeamId[]
  conflict: boolean
  churn: boolean
  usedCards: ExperimentCard[]
}

export type LevelVerdict = {
  won: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  reason: string
  missing: MetricKey[]
}

export type RunFlags = {
  conflicts: number
  churns: number
}

export const WEEK_COUNT = 3
export const LEVEL_SECONDS = 60
export const CAPACITY_PER_WEEK = 3
export const MIN_CARDS_PER_WEEK = 2
export const CHURN_THRESHOLD = 40
export const CONFLICT_TRUST_PENALTY = 3
export const CONFLICT_EFFECT_MULTIPLIER = 0.75
export const CHURN_PENALTY: Metrics = {
  activation: -5,
  retention: -3,
  revenue: -4,
  trust: -7,
}

export const METRIC_META: Record<
  MetricKey,
  { label: string; short: string; symbol: string; color: string }
> = {
  activation: {
    label: 'Активация',
    short: 'первый результат',
    symbol: 'A',
    color: '#2a8f86',
  },
  retention: {
    label: 'Удержание',
    short: 'возвращаются',
    symbol: 'R',
    color: '#4f8a5f',
  },
  revenue: {
    label: 'Выручка',
    short: 'платят',
    symbol: '₽',
    color: '#b7832f',
  },
  trust: {
    label: 'Доверие',
    short: 'верят команде',
    symbol: 'T',
    color: '#c86448',
  },
}

export const TEAM_META: Record<TeamId, { label: string; short: string; color: string }> = {
  product: { label: 'Продукт', short: 'PROD', color: '#2a8f86' },
  engineering: { label: 'Инженерия', short: 'ENG', color: '#b7832f' },
  growth: { label: 'Рост', short: 'GROWTH', color: '#c86448' },
}

const card = (
  id: string,
  name: string,
  team: TeamId,
  cost: 1 | 2,
  effects: Partial<Metrics>,
): ExperimentCard => ({ id, name, team, cost, effects })

const interviews = card('interviews', 'Интервью', 'product', 1, {
  activation: 4,
  retention: 8,
  trust: 6,
})
const onboarding = card('onboarding', 'Онбординг', 'engineering', 2, {
  activation: 18,
  retention: 4,
  trust: -2,
})
const support = card('support', 'Поддержка', 'product', 2, {
  activation: 2,
  retention: 12,
  revenue: -2,
  trust: 8,
})
const pricing = card('pricing', 'Цена', 'growth', 1, {
  activation: 2,
  revenue: 16,
  trust: -5,
})
const churnTalks = card('churnTalks', 'Ушедшие', 'product', 1, {
  activation: 2,
  retention: 10,
  trust: 4,
})
const referral = card('referral', 'Рефералы', 'growth', 1, {
  activation: 8,
  retention: -2,
  revenue: 6,
  trust: -2,
})
const perf = card('perf', 'Скорость', 'engineering', 2, {
  activation: 6,
  retention: 9,
  trust: 2,
})
const apology = card('apology', 'Разбор', 'product', 1, {
  retention: 2,
  revenue: -3,
  trust: 10,
})
const pilot = card('pilot', 'Пилот', 'growth', 2, {
  retention: 3,
  revenue: 20,
  trust: -3,
})
const quickfix = card('quickfix', 'Хотфикс', 'engineering', 1, {
  retention: 6,
  revenue: 3,
  trust: 2,
})
const caseStudy = card('caseStudy', 'Кейс', 'product', 1, {
  activation: 4,
  retention: 2,
  revenue: 8,
  trust: 5,
})
const launch = card('launch', 'Запуск', 'engineering', 2, {
  activation: 20,
  retention: -6,
  revenue: 4,
  trust: -8,
})

export const CARD_LIBRARY: Record<string, ExperimentCard> = {
  interviews,
  onboarding,
  support,
  pricing,
  churnTalks,
  referral,
  perf,
  apology,
  pilot,
  quickfix,
  caseStudy,
  launch,
}

export const TYCOON_LEVELS: TycoonLevel[] = [
  {
    id: 1,
    title: 'Первый сигнал',
    brief: 'Три недели до пилота. Доведи активацию и удержание, не потеряв доверие Ирины.',
    stakeholder: { name: 'Ирина', role: 'владелица кофейни' },
    baseline: { activation: 26, retention: 32, revenue: 18, trust: 64 },
    targets: { activation: 58, retention: 52, trust: 60 },
    trustFloor: 28,
    threeStarTrust: 74,
    deck: [interviews, onboarding, support, pricing, churnTalks, referral, perf, apology],
  },
  {
    id: 2,
    title: 'Платный пилот',
    brief: 'Пилот платит. Нужны выручка и удержание — без конфликтов команд.',
    stakeholder: { name: 'Марк', role: 'инвестор' },
    baseline: { activation: 42, retention: 38, revenue: 30, trust: 56 },
    targets: { activation: 64, retention: 60, revenue: 62, trust: 58 },
    trustFloor: 27,
    threeStarTrust: 63,
    deck: [onboarding, pricing, pilot, support, perf, referral, quickfix, caseStudy],
  },
  {
    id: 3,
    title: 'Совет директоров',
    brief: 'Три недели до совета. Собери все четыре метрики и не сожги доверие.',
    stakeholder: { name: 'Совет', role: 'инвесторы и клиенты' },
    baseline: { activation: 54, retention: 50, revenue: 54, trust: 60 },
    targets: { activation: 74, retention: 68, revenue: 74, trust: 66 },
    trustFloor: 27,
    threeStarTrust: 72,
    deck: [onboarding, pricing, support, perf, referral, launch, caseStudy, apology],
  },
]

export function emptyPlan(): Plan {
  return { 0: [], 1: [], 2: [] }
}

export function cloneMetrics(metrics: Metrics): Metrics {
  return { ...metrics }
}

export function clampMetric(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function clampMetrics(metrics: Metrics): Metrics {
  return {
    activation: clampMetric(metrics.activation),
    retention: clampMetric(metrics.retention),
    revenue: clampMetric(metrics.revenue),
    trust: clampMetric(metrics.trust),
  }
}

export function getWeekCards(plan: Plan, week: number): string[] {
  return plan[week] ?? []
}

export function usedCardIds(plan: Plan): Set<string> {
  return new Set(Object.values(plan).flat())
}

export function capacityUsed(plan: Plan, week: number, deck: ExperimentCard[]): number {
  const byId = new Map(deck.map((item) => [item.id, item]))
  return getWeekCards(plan, week).reduce((sum, id) => sum + (byId.get(id)?.cost ?? 0), 0)
}

export function conflictTeamsFor(plan: Plan, week: number, deck: ExperimentCard[]): TeamId[] {
  const byId = new Map(deck.map((item) => [item.id, item]))
  const counts = new Map<TeamId, number>()
  for (const id of getWeekCards(plan, week)) {
    const item = byId.get(id)
    if (!item) continue
    counts.set(item.team, (counts.get(item.team) ?? 0) + 1)
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([team]) => team)
}

export function canPlaceCard(
  plan: Plan,
  week: number,
  cardId: string,
  level: TycoonLevel,
): boolean {
  const item = level.deck.find((entry) => entry.id === cardId)
  if (!item) return false
  if (usedCardIds(plan).has(cardId)) return false
  if (getWeekCards(plan, week).length >= 3) return false
  return capacityUsed(plan, week, level.deck) + item.cost <= CAPACITY_PER_WEEK
}

export function placeCard(
  plan: Plan,
  week: number,
  cardId: string,
  level: TycoonLevel,
): Plan | null {
  if (!canPlaceCard(plan, week, cardId, level)) return null
  return {
    ...plan,
    [week]: [...getWeekCards(plan, week), cardId],
  }
}

export function removeCard(plan: Plan, week: number, cardId: string): Plan {
  return {
    ...plan,
    [week]: getWeekCards(plan, week).filter((id) => id !== cardId),
  }
}

export function simulateWeek(
  level: TycoonLevel,
  plan: Plan,
  week: number,
  metrics: Metrics,
): WeekOutcome {
  const before = cloneMetrics(metrics)
  const ids = getWeekCards(plan, week)
  const byId = new Map(level.deck.map((item) => [item.id, item]))
  const usedCards = ids
    .map((id) => byId.get(id))
    .filter((item): item is ExperimentCard => Boolean(item))
  const conflictTeams = conflictTeamsFor(plan, week, level.deck)
  const conflict = conflictTeams.length > 0
  const next = cloneMetrics(before)

  for (const item of usedCards) {
    const reduced = conflict && conflictTeams.includes(item.team)
    for (const key of METRIC_KEYS) {
      const delta = item.effects[key]
      if (delta === undefined) continue
      const applied = reduced && delta > 0 ? Math.round(delta * CONFLICT_EFFECT_MULTIPLIER) : delta
      next[key] += applied
    }
  }

  if (conflict) next.trust -= CONFLICT_TRUST_PENALTY

  let clamped = clampMetrics(next)
  const churn = clamped.retention < CHURN_THRESHOLD
  if (churn) {
    clamped = clampMetrics({
      activation: clamped.activation + CHURN_PENALTY.activation,
      retention: clamped.retention + CHURN_PENALTY.retention,
      revenue: clamped.revenue + CHURN_PENALTY.revenue,
      trust: clamped.trust + CHURN_PENALTY.trust,
    })
  }

  return {
    before,
    after: clamped,
    deltas: {
      activation: clamped.activation - before.activation,
      retention: clamped.retention - before.retention,
      revenue: clamped.revenue - before.revenue,
      trust: clamped.trust - before.trust,
    },
    conflictTeams,
    conflict,
    churn,
    usedCards,
  }
}

export function missingTargets(level: TycoonLevel, metrics: Metrics): MetricKey[] {
  return METRIC_KEYS.filter((key) => {
    const target = level.targets[key]
    return target !== undefined && metrics[key] < target
  })
}

export function evaluateLevel(
  level: TycoonLevel,
  metrics: Metrics,
  flags: RunFlags,
): LevelVerdict {
  const missing = missingTargets(level, metrics)
  const trustFailed = metrics.trust < level.trustFloor
  const won = missing.length === 0 && !trustFailed
  let stars: LevelVerdict['stars'] = 0

  if (won) {
    if (flags.conflicts === 0 && flags.churns === 0 && metrics.trust >= level.threeStarTrust) {
      stars = 3
    } else if (flags.churns === 0) {
      stars = 2
    } else {
      stars = 1
    }
  }

  let reason: string
  if (won) {
    reason =
      stars === 3
        ? 'Цель взята чисто: цифры сошлись, доверие цело.'
        : stars === 2
          ? 'Цель взята, но команда или продукт потеряли темп.'
          : 'Цель взята дорогой ценой: отток был.'
  } else if (trustFailed) {
    reason = 'Доверие сгорело: стейкхолдер вышел из игры.'
  } else if (missing.length > 0) {
    reason = `Не хватило: ${missing.map((key) => METRIC_META[key].label.toLowerCase()).join(', ')}.`
  } else {
    reason = 'Цель не собрана.'
  }

  const margin = METRIC_KEYS.reduce((sum, key) => {
    const target = level.targets[key]
    return target === undefined ? sum : sum + Math.max(0, metrics[key] - target)
  }, 0)
  const score = won
    ? Math.min(
        100,
        70 +
          Math.round(margin / 2) +
          (flags.conflicts === 0 ? 5 : 0) +
          (flags.churns === 0 ? 5 : 0),
      )
    : Math.max(5, Math.round(50 - missing.length * 10 - flags.churns * 5))

  return { won, stars, score, reason, missing }
}

export function targetLabel(level: TycoonLevel, key: MetricKey): string | null {
  const target = level.targets[key]
  return target === undefined ? null : String(target)
}

export function formatEffects(effects: Partial<Metrics>): string {
  return METRIC_KEYS.filter((key) => effects[key] !== undefined)
    .map((key) => {
      const value = effects[key] ?? 0
      const sign = value > 0 ? '+' : value < 0 ? '−' : ''
      return `${sign}${Math.abs(value)}${METRIC_META[key].symbol}`
    })
    .join(' ')
}

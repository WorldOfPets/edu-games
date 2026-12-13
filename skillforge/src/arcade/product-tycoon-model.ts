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

export type TwistKind = 'competitor' | 'pricing' | 'platform' | 'board'

export type TycoonTwist = {
  kind: TwistKind
  rivalActivation?: number
  rivalRevenue?: number
  priceRevenueMultiplier?: number
  priceTrustPenalty?: number
  churnThreshold?: number
  platformActivationMultiplier?: number
  platformRetentionMultiplier?: number
}

export type TycoonLevel = {
  id: number
  chapter: 1 | 2 | 3
  weekInChapter: 1 | 2 | 3 | 4
  isBoss: boolean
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
  twist: TycoonTwist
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
  churnThreshold: number
  usedCards: ExperimentCard[]
  twist: TwistKind
}

export type VerdictReason = 'CLEAN' | 'COST' | 'CHURN' | 'TRUST' | 'MISSING' | 'TIME' | 'FLOOR'

export type LevelVerdict = {
  won: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  reason: string
  reasonCode: VerdictReason
  missing: MetricKey[]
}

export type RunFlags = {
  conflicts: number
  churns: number
}

export const WEEK_COUNT = 1
export const LEVEL_SECONDS = 60
export const CAPACITY_PER_WEEK = 3
export const MIN_CARDS_PER_WEEK = 2
export const CHURN_THRESHOLD = 40
export const CONFLICT_TRUST_PENALTY = 3
export const CONFLICT_EFFECT_MULTIPLIER = 0.75
export const TYCOON_LEVEL_COUNT = 12
export const CHAPTER_COUNT = 3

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

export const TWIST_META: Record<
  TwistKind,
  { icon: string; label: string; short: string; aria: string }
> = {
  competitor: {
    icon: '⚔',
    label: 'Конкурент',
    short: '−A −₽',
    aria: 'Конкурент давит на активацию и выручку каждую неделю.',
  },
  pricing: {
    icon: '₽',
    label: 'Смена цены',
    short: '₽ +',
    aria: 'Цена выросла: выручка усиливается, доверие падает.',
  },
  platform: {
    icon: '⇄',
    label: 'Смена платформы',
    short: 'A − R +',
    aria: 'Платформа сменилась: активация слабее, удержание сильнее.',
  },
  board: {
    icon: '♛',
    label: 'Совет',
    short: '⚔ ₽ ⇄',
    aria: 'Совет: конкурент, новая цена и смена платформы одновременно.',
  },
}

export type TycoonChapter = {
  id: 1 | 2 | 3
  title: string
  icon: string
  twist: TwistKind
  aria: string
}

export const TYCOON_CHAPTERS: TycoonChapter[] = [
  {
    id: 1,
    title: 'Конкурент',
    icon: '⚔',
    twist: 'competitor',
    aria: 'Глава 1. Конкурент. Четыре недели давления.',
  },
  {
    id: 2,
    title: 'Цена',
    icon: '₽',
    twist: 'pricing',
    aria: 'Глава 2. Цена. Четыре недели ценовых изменений.',
  },
  {
    id: 3,
    title: 'Платформа',
    icon: '⇄',
    twist: 'platform',
    aria: 'Глава 3. Платформа. Четыре недели миграции.',
  },
]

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
const boardMemo = card('boardMemo', 'Совет', 'product', 2, {
  activation: 10,
  retention: 12,
  revenue: 10,
  trust: 10,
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
  boardMemo,
}

const competitor = (rivalActivation: number, rivalRevenue: number): TycoonTwist => ({
  kind: 'competitor',
  rivalActivation,
  rivalRevenue,
})

const pricingWeek = (): TycoonTwist => ({
  kind: 'pricing',
  priceRevenueMultiplier: 1.4,
  priceTrustPenalty: 2,
  churnThreshold: 44,
})

const platformWeek = (): TycoonTwist => ({
  kind: 'platform',
  platformActivationMultiplier: 0.7,
  platformRetentionMultiplier: 1.2,
})

export const TYCOON_LEVELS: TycoonLevel[] = [
  {
    id: 1,
    chapter: 1,
    weekInChapter: 1,
    isBoss: false,
    title: 'Первый сигнал',
    brief: 'Одна неделя. Доведи активацию и удержание, не потеряв доверие Ирины.',
    stakeholder: { name: 'Ирина', role: 'владелица кофейни' },
    baseline: { activation: 32, retention: 38, revenue: 18, trust: 64 },
    targets: { activation: 50, retention: 48 },
    trustFloor: 28,
    threeStarTrust: 66,
    twist: competitor(4, 3),
    deck: [interviews, onboarding, support, pricing, churnTalks, referral, perf, apology],
  },
  {
    id: 2,
    chapter: 1,
    weekInChapter: 2,
    isBoss: false,
    title: 'Платный пилот',
    brief: 'Пилот платит. Нужны активация, удержание и выручка — конкурент рядом.',
    stakeholder: { name: 'Марк', role: 'инвестор' },
    baseline: { activation: 42, retention: 42, revenue: 34, trust: 60 },
    targets: { activation: 58, retention: 46, revenue: 38 },
    trustFloor: 27,
    threeStarTrust: 62,
    twist: competitor(4, 4),
    deck: [onboarding, support, pricing, pilot, referral, quickfix, caseStudy, churnTalks],
  },
  {
    id: 3,
    chapter: 1,
    weekInChapter: 3,
    isBoss: false,
    title: 'Удержание',
    brief: 'Конкурент забирает новых. Верни активацию и удержание без провала выручки.',
    stakeholder: { name: 'Лена', role: 'руководитель поддержки' },
    baseline: { activation: 48, retention: 48, revenue: 42, trust: 58 },
    targets: { activation: 62, retention: 52, revenue: 44 },
    trustFloor: 28,
    threeStarTrust: 60,
    twist: competitor(5, 4),
    deck: [onboarding, support, perf, pricing, pilot, referral, quickfix, caseStudy],
  },
  {
    id: 4,
    chapter: 1,
    weekInChapter: 4,
    isBoss: false,
    title: 'Гонка',
    brief: 'Глава закрывается гонкой. Собери три метрики против сильного конкурента.',
    stakeholder: { name: 'Ирина', role: 'владелица кофейни' },
    baseline: { activation: 60, retention: 58, revenue: 56, trust: 56 },
    targets: { activation: 74, retention: 62, revenue: 66 },
    trustFloor: 28,
    threeStarTrust: 48,
    twist: competitor(5, 5),
    deck: [onboarding, support, perf, pricing, pilot, referral, launch, caseStudy],
  },
  {
    id: 5,
    chapter: 2,
    weekInChapter: 1,
    isBoss: false,
    title: 'Новая цена',
    brief: 'Цена выросла. Выручка стала сильнее, доверие — хрупче.',
    stakeholder: { name: 'Марк', role: 'инвестор' },
    baseline: { activation: 44, retention: 50, revenue: 36, trust: 62 },
    targets: { activation: 60, retention: 52, revenue: 56 },
    trustFloor: 28,
    threeStarTrust: 53,
    twist: pricingWeek(),
    deck: [pricing, support, caseStudy, referral, quickfix, onboarding, apology, churnTalks],
  },
  {
    id: 6,
    chapter: 2,
    weekInChapter: 2,
    isBoss: false,
    title: 'Прайс-лист',
    brief: 'Три ценовых хода за неделю. Найди план без оттока и без конфликта.',
    stakeholder: { name: 'Даниил', role: 'финансовый директор' },
    baseline: { activation: 52, retention: 54, revenue: 44, trust: 60 },
    targets: { activation: 64, retention: 54, revenue: 66 },
    trustFloor: 30,
    threeStarTrust: 56,
    twist: pricingWeek(),
    deck: [onboarding, pricing, pilot, support, referral, launch, caseStudy, quickfix],
  },
  {
    id: 7,
    chapter: 2,
    weekInChapter: 3,
    isBoss: false,
    title: 'Маржа',
    brief: 'Маржа важнее объёма. Цена даёт выручку, но отток теперь ближе.',
    stakeholder: { name: 'Лена', role: 'руководитель поддержки' },
    baseline: { activation: 58, retention: 60, revenue: 52, trust: 58 },
    targets: { activation: 76, retention: 64, revenue: 72 },
    trustFloor: 30,
    threeStarTrust: 49,
    twist: pricingWeek(),
    deck: [support, pricing, pilot, onboarding, perf, referral, caseStudy, apology],
  },
  {
    id: 8,
    chapter: 2,
    weekInChapter: 4,
    isBoss: false,
    title: 'Совет по цене',
    brief: 'Финальная цена главы. Выручка, удержание и доверие должны сойтись.',
    stakeholder: { name: 'Марк', role: 'инвестор' },
    baseline: { activation: 66, retention: 66, revenue: 64, trust: 54 },
    targets: { activation: 74, retention: 75, revenue: 84 },
    trustFloor: 28,
    threeStarTrust: 48,
    twist: pricingWeek(),
    deck: [onboarding, pricing, pilot, support, perf, referral, launch, caseStudy],
  },
  {
    id: 9,
    chapter: 3,
    weekInChapter: 1,
    isBoss: false,
    title: 'Переезд',
    brief: 'Платформа сменилась. Активация просела, удержание стало сильнее.',
    stakeholder: { name: 'Олег', role: 'технический директор' },
    baseline: { activation: 56, retention: 56, revenue: 50, trust: 60 },
    targets: { activation: 62, retention: 68, revenue: 58 },
    trustFloor: 28,
    threeStarTrust: 66,
    twist: platformWeek(),
    deck: [onboarding, support, pricing, churnTalks, perf, referral, caseStudy, quickfix],
  },
  {
    id: 10,
    chapter: 3,
    weekInChapter: 2,
    isBoss: false,
    title: 'Миграция',
    brief: 'Миграция съедает активацию. Собери удержание и выручку на новой платформе.',
    stakeholder: { name: 'Олег', role: 'технический директор' },
    baseline: { activation: 64, retention: 64, revenue: 58, trust: 58 },
    targets: { activation: 78, retention: 70, revenue: 64 },
    trustFloor: 30,
    threeStarTrust: 60,
    twist: platformWeek(),
    deck: [onboarding, support, pricing, churnTalks, perf, pilot, caseStudy, apology],
  },
  {
    id: 11,
    chapter: 3,
    weekInChapter: 3,
    isBoss: false,
    title: 'Новый канал',
    brief: 'Новый канал не спасает активацию. Держи удержание и выручку.',
    stakeholder: { name: 'Лена', role: 'руководитель поддержки' },
    baseline: { activation: 72, retention: 72, revenue: 66, trust: 56 },
    targets: { activation: 79, retention: 84, revenue: 74 },
    trustFloor: 30,
    threeStarTrust: 62,
    twist: platformWeek(),
    deck: [onboarding, support, pricing, churnTalks, perf, launch, caseStudy, quickfix],
  },
  {
    id: 12,
    chapter: 3,
    weekInChapter: 4,
    isBoss: true,
    title: 'Совет директоров',
    brief: 'Босс. Конкурент, новая цена и платформа одновременно. Все четыре метрики.',
    stakeholder: { name: 'Совет', role: 'инвесторы и клиенты' },
    baseline: { activation: 78, retention: 76, revenue: 78, trust: 52 },
    targets: { activation: 80, retention: 88, revenue: 92, trust: 55 },
    trustFloor: 30,
    threeStarTrust: 55,
    twist: {
      kind: 'board',
      rivalActivation: 6,
      rivalRevenue: 5,
      priceRevenueMultiplier: 1.4,
      priceTrustPenalty: 2,
      churnThreshold: 44,
      platformActivationMultiplier: 0.75,
      platformRetentionMultiplier: 1.2,
    },
    deck: [onboarding, pricing, pilot, support, perf, launch, caseStudy, boardMemo],
  },
]

export function chapterForLevel(levelId: number): TycoonChapter {
  const level = TYCOON_LEVELS.find((entry) => entry.id === levelId)
  return TYCOON_CHAPTERS[(level?.chapter ?? 1) - 1]
}

export function levelsForChapter(chapter: 1 | 2 | 3): TycoonLevel[] {
  return TYCOON_LEVELS.filter((level) => level.chapter === chapter)
}

export function emptyPlan(): Plan {
  return { 0: [] }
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
  if (getWeekCards(plan, week).length >= CAPACITY_PER_WEEK) return false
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

function scaledEffect(
  key: MetricKey,
  delta: number,
  twist: TycoonTwist,
  conflict: boolean,
): number {
  if (delta <= 0) return delta
  let value = delta
  if (key === 'activation' && twist.platformActivationMultiplier !== undefined) {
    value *= twist.platformActivationMultiplier
  }
  if (key === 'retention' && twist.platformRetentionMultiplier !== undefined) {
    value *= twist.platformRetentionMultiplier
  }
  if (key === 'revenue' && twist.priceRevenueMultiplier !== undefined) {
    value *= twist.priceRevenueMultiplier
  }
  if (conflict) value *= CONFLICT_EFFECT_MULTIPLIER
  return Math.round(value)
}

export function churnThresholdFor(level: TycoonLevel): number {
  return level.twist.churnThreshold ?? CHURN_THRESHOLD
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
  const twist = level.twist

  for (const item of usedCards) {
    const reduced = conflict && conflictTeams.includes(item.team)
    for (const key of METRIC_KEYS) {
      const delta = item.effects[key]
      if (delta === undefined) continue
      next[key] += scaledEffect(key, delta, twist, reduced)
    }
  }

  if (twist.rivalActivation) next.activation -= twist.rivalActivation
  if (twist.rivalRevenue) next.revenue -= twist.rivalRevenue
  if (twist.priceTrustPenalty) next.trust -= twist.priceTrustPenalty
  if (conflict) next.trust -= CONFLICT_TRUST_PENALTY

  let clamped = clampMetrics(next)
  const churnThreshold = churnThresholdFor(level)
  const churn = clamped.retention < churnThreshold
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
    churnThreshold,
    usedCards,
    twist: twist.kind,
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
  finishReason?: 'time',
): LevelVerdict {
  const missing = missingTargets(level, metrics)
  const trustFailed = metrics.trust < level.trustFloor
  const won = !finishReason && missing.length === 0 && !trustFailed
  let stars: LevelVerdict['stars'] = 0
  let reasonCode: VerdictReason = 'MISSING'

  if (finishReason === 'time') {
    reasonCode = 'TIME'
  } else if (trustFailed) {
    reasonCode = 'TRUST'
  } else if (missing.length > 0) {
    reasonCode = 'MISSING'
  } else if (won) {
    reasonCode = 'FLOOR'
  }

  if (won) {
    if (flags.conflicts === 0 && flags.churns === 0 && metrics.trust >= level.threeStarTrust) {
      stars = 3
      reasonCode = 'CLEAN'
    } else if (flags.churns === 0) {
      stars = 2
      reasonCode = 'COST'
    } else {
      stars = 1
      reasonCode = 'CHURN'
    }
  }

  let reason: string
  if (finishReason === 'time') {
    reason = 'Время вышло. Неделя не запущена.'
  } else if (won) {
    reason =
      stars === 3
        ? 'Цель взята чисто: цифры сошлись, доверие цело.'
        : stars === 2
          ? 'Цель взята, но команда или продукт потеряли темп.'
          : 'Цель взята дорогой ценой: отток был.'
  } else if (trustFailed) {
    reason = 'Доверие сгорело: стейкхолдер вышел из игры.'
  } else {
    reason = `Не хватило: ${missing.map((key) => METRIC_META[key].label.toLowerCase()).join(', ')}.`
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

  return { won, stars, score, reason, reasonCode, missing }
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

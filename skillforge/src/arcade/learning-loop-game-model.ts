export const LOOP_LEVEL_SECONDS = 60
export const LOOP_TOTAL_LEVELS = 3
export const LOOP_MAX_STARS = LOOP_TOTAL_LEVELS * 3

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export const DAY_TINY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const

export type MetricKey = 'skill' | 'energy' | 'retention'
export type Metrics = Record<MetricKey, number>

export type CardKind = 'theory' | 'practice' | 'review' | 'rest' | 'trap'

export type LearningCard = {
  id: string
  kind: CardKind
  title: string
  minutes: number
  energy: number
  skill: number
  retention: number
  focus?: boolean
}

export type LevelEvent = {
  day: number
  title: string
  energy?: number
  retention?: number
}

export type LoopLevel = {
  id: number
  title: string
  brief: string
  target: number
  retentionGoal: number
  energyGoal: number
  maxCards: number
  baseline: Metrics
  dueReviews: number
  events: LevelEvent[]
  hand: string[]
  gain: number
  par: number
}

export type WeekPlan = Array<string | null>

export type WeekState = {
  levelIndex: number
  plan: WeekPlan
  metrics: Metrics
  dueReviews: number
}

export type Carry = {
  nextDue: number
}

export type DaySnapshot = {
  day: number
  cardId: string | null
  echoFrom: number[]
  eventTitle: string | null
  energy: number
  retention: number
  skill: number
  notes: string[]
}

export type Risk = 'low' | 'warn' | 'high' | 'critical'

export type WeekResult = {
  levelId: number
  plan: WeekPlan
  days: DaySnapshot[]
  final: Metrics
  minEnergy: number
  burnout: boolean
  burnoutDay: number | null
  goalMet: boolean
  stars: number
  score: number
  reviewsPlaced: number
  reviewDays: number[]
  spaced: boolean
  crammed: boolean
  trapUsed: boolean
  missedReviews: number
  nextDue: number
  energySpent: number
  producedSkill: number
  efficiency: number
  risk: Risk
  headline: string
  reason: string
}

export type Projection = {
  final: Metrics
  minEnergy: number
  risk: Risk
  goalMet: boolean
  stars: number
  skillShort: number
  burnout: boolean
}

export type PlacementResult = {
  state: WeekState
  error: string | null
}

export const LOOP_CARDS = {
  theory: {
    id: 'theory',
    kind: 'theory',
    title: 'Theory',
    minutes: 30,
    energy: -8,
    skill: 3,
    retention: 3,
  },
  practice: {
    id: 'practice',
    kind: 'practice',
    title: 'Practice',
    minutes: 45,
    energy: -14,
    skill: 8,
    retention: 2,
    focus: true,
  },
  build: {
    id: 'build',
    kind: 'practice',
    title: 'Build',
    minutes: 40,
    energy: -12,
    skill: 9,
    retention: 4,
    focus: true,
  },
  recall: {
    id: 'recall',
    kind: 'review',
    title: 'Recall',
    minutes: 15,
    energy: -6,
    skill: 2,
    retention: 11,
  },
  errors: {
    id: 'errors',
    kind: 'review',
    title: 'Errors',
    minutes: 25,
    energy: -10,
    skill: 4,
    retention: 8,
  },
  teach: {
    id: 'teach',
    kind: 'practice',
    title: 'Explain',
    minutes: 15,
    energy: -8,
    skill: 5,
    retention: 7,
  },
  rest: {
    id: 'rest',
    kind: 'rest',
    title: 'Rest',
    minutes: 0,
    energy: 20,
    skill: 0,
    retention: 3,
  },
  walk: {
    id: 'walk',
    kind: 'rest',
    title: 'Walk',
    minutes: 20,
    energy: 10,
    skill: 0,
    retention: 1,
  },
  cram: {
    id: 'cram',
    kind: 'trap',
    title: 'Cram',
    minutes: 120,
    energy: -24,
    skill: 10,
    retention: -5,
  },
  scroll: {
    id: 'scroll',
    kind: 'trap',
    title: 'Scroll',
    minutes: 30,
    energy: -4,
    skill: 1,
    retention: -4,
  },
  allnighter: {
    id: 'allnighter',
    kind: 'trap',
    title: 'All-nighter',
    minutes: 180,
    energy: -34,
    skill: 14,
    retention: -8,
  },
} satisfies Record<string, LearningCard>

const CARD_INDEX = LOOP_CARDS as Record<string, LearningCard>

export const LOOP_LEVELS: LoopLevel[] = [
  {
    id: 1,
    title: 'First loop',
    brief: 'Three evenings. Reach 32 skill.',
    target: 32,
    retentionGoal: 62,
    energyGoal: 45,
    maxCards: 3,
    baseline: { skill: 18, retention: 52, energy: 68 },
    dueReviews: 0,
    events: [],
    hand: ['theory', 'practice', 'recall', 'rest', 'cram', 'scroll'],
    gain: 1,
    par: 0.55,
  },
  {
    id: 2,
    title: 'Review debt',
    brief: 'Two reviews are overdue. Close the loop.',
    target: 52,
    retentionGoal: 74,
    energyGoal: 45,
    maxCards: 4,
    baseline: { skill: 34, retention: 58, energy: 54 },
    dueReviews: 2,
    events: [{ day: 2, title: 'Late call', energy: -6 }],
    hand: ['theory', 'practice', 'build', 'recall', 'errors', 'rest', 'walk', 'cram'],
    gain: 1,
    par: 0.6,
  },
  {
    id: 3,
    title: 'Plateau',
    brief: 'Gain is slow. Reach 78 without burnout.',
    target: 78,
    retentionGoal: 76,
    energyGoal: 14,
    maxCards: 4,
    baseline: { skill: 59, retention: 64, energy: 48 },
    dueReviews: 2,
    events: [
      { day: 1, title: 'Bad sleep', energy: -8 },
      { day: 3, title: 'Rough day', retention: -3 },
    ],
    hand: ['theory', 'build', 'practice', 'teach', 'recall', 'rest', 'allnighter', 'scroll'],
    gain: 0.72,
    par: 0.5,
  },
]

export function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function cardById(id: string): LearningCard | undefined {
  return CARD_INDEX[id]
}

export function emptyPlan(): WeekPlan {
  return Array.from({ length: 7 }, () => null)
}

export function planCount(plan: WeekPlan): number {
  return plan.filter((id) => id !== null).length
}

export function usedCardIds(plan: WeekPlan): Set<string> {
  const used = new Set<string>()
  for (const id of plan) {
    if (id) used.add(id)
  }
  return used
}

export function normalizePlan(level: LoopLevel, plan: WeekPlan): WeekPlan {
  const used = new Set<string>()
  return Array.from({ length: 7 }, (_, day) => {
    const id = plan[day] ?? null
    if (!id || used.has(id)) return null
    if (!level.hand.includes(id)) return null
    used.add(id)
    return id
  })
}

export function createWeekState(levelIndex: number, carry?: Carry | null): WeekState {
  const index = Math.max(0, Math.min(LOOP_TOTAL_LEVELS - 1, Math.round(levelIndex)))
  const level = LOOP_LEVELS[index]
  return {
    levelIndex: index,
    plan: emptyPlan(),
    metrics: { ...level.baseline },
    dueReviews: carry ? Math.max(level.dueReviews, carry.nextDue) : level.dueReviews,
  }
}

export function placementError(
  level: LoopLevel,
  state: WeekState,
  cardId: string,
  day: number,
): string | null {
  if (!level.hand.includes(cardId) || !cardById(cardId)) return 'That card is not in this hand.'
  if (usedCardIds(state.plan).has(cardId)) return 'That card is already placed.'
  if (!Number.isInteger(day) || day < 0 || day > 6) return 'Pick a day from Monday to Sunday.'
  if (state.plan[day]) return 'That day already has a card.'
  if (planCount(state.plan) >= level.maxCards) return `Only ${level.maxCards} cards fit this week.`
  return null
}

export function placeCard(
  level: LoopLevel,
  state: WeekState,
  cardId: string,
  day: number,
): PlacementResult {
  const error = placementError(level, state, cardId, day)
  if (error) return { state, error }
  const plan = [...state.plan]
  plan[day] = cardId
  return { state: { ...state, plan }, error: null }
}

export function removeDay(state: WeekState, day: number): WeekState {
  if (!Number.isInteger(day) || day < 0 || day > 6) return state
  if (!state.plan[day]) return state
  const plan = [...state.plan]
  plan[day] = null
  return { ...state, plan }
}

export function clearPlan(state: WeekState): WeekState {
  return { ...state, plan: emptyPlan() }
}

export function reviewGap(days: number[]): number | null {
  if (days.length < 2) return null
  let gap = 7
  for (let index = 1; index < days.length; index += 1) {
    gap = Math.min(gap, days[index] - days[index - 1])
  }
  return gap
}

export function riskForProjection(burnout: boolean, minEnergy: number): Risk {
  if (burnout) return 'critical'
  if (minEnergy <= 14) return 'high'
  if (minEnergy <= 26) return 'warn'
  return 'low'
}

export function riskLabel(risk: Risk): string {
  if (risk === 'critical') return 'BURNOUT'
  if (risk === 'high') return 'BURNOUT RISK'
  if (risk === 'warn') return 'WATCH ENERGY'
  return 'STEADY'
}

export function simulateWeek(level: LoopLevel, state: WeekState): WeekResult {
  const plan = normalizePlan(level, state.plan)
  const cards = plan.map((id) => (id ? cardById(id) : undefined))
  const reviewDays: number[] = []
  plan.forEach((id, day) => {
    if (id && cardById(id)?.kind === 'review') reviewDays.push(day)
  })
  reviewDays.sort((a, b) => a - b)
  const gap = reviewGap(reviewDays)
  const spaced = reviewDays.length >= 2 && gap !== null && gap >= 2
  const crammed = reviewDays.length >= 2 && gap !== null && gap < 2
  const trapUsed = cards.some((card) => card?.kind === 'trap')

  const echoMap = new Map<number, number[]>()
  for (const day of reviewDays) {
    for (const offset of [1, 3]) {
      const target = day + offset
      if (target > 6) continue
      const list = echoMap.get(target) ?? []
      list.push(day)
      echoMap.set(target, list)
    }
  }

  const metrics: Metrics = { ...state.metrics }
  const days: DaySnapshot[] = []
  const reviewsPlaced = reviewDays.length
  let missedReviews = 0
  let lastTheoryDay: number | null = null
  let energySpent = 0
  let producedSkill = 0
  let burnout = false
  let burnoutDay: number | null = null
  let minEnergy = metrics.energy
  let debtNote = ''

  if (state.dueReviews > 0) {
    if (reviewsPlaced > 0) {
      const bonus = Math.min(3, state.dueReviews)
      metrics.retention = clamp(metrics.retention + bonus)
      debtNote = `Debt closed · +${bonus} R`
    } else {
      missedReviews = state.dueReviews
      const penalty = Math.min(15, state.dueReviews * 4)
      metrics.retention = clamp(metrics.retention - penalty)
      debtNote = `${missedReviews} reviews returned · −${penalty} R`
    }
  }

  for (let day = 0; day < 7; day += 1) {
    const notes: string[] = []
    if (day === 0 && debtNote) notes.push(debtNote)

    metrics.energy = clamp(metrics.energy + 2)
    metrics.retention = clamp(metrics.retention - 1)

    const event = level.events.find((entry) => entry.day === day)
    if (event) {
      if (event.energy) metrics.energy = clamp(metrics.energy + event.energy)
      if (event.retention) metrics.retention = clamp(metrics.retention + event.retention)
      notes.push(event.title)
    }

    const echoFrom = echoMap.get(day) ?? []
    if (echoFrom.length > 0) {
      const factor = crammed ? 0.4 : 1
      const retentionGain = Math.max(1, Math.round(echoFrom.length * 4 * factor))
      const skillGain = Math.max(0, Math.round(echoFrom.length * 1 * factor))
      metrics.retention = clamp(metrics.retention + retentionGain)
      metrics.skill = clamp(metrics.skill + skillGain)
      producedSkill += skillGain
      notes.push(`Loop returned · +${retentionGain} R`)
    }

    minEnergy = Math.min(minEnergy, metrics.energy)

    if (metrics.energy <= 0) {
      burnout = true
      burnoutDay = day
      notes.push('Energy hit zero.')
      days.push({
        day,
        cardId: plan[day] ?? null,
        echoFrom,
        eventTitle: event?.title ?? null,
        energy: metrics.energy,
        retention: metrics.retention,
        skill: metrics.skill,
        notes,
      })
      break
    }

    const card = cards[day]
    if (card) {
      const energyBefore = metrics.energy
      const tired = energyBefore < 30
      const gainFactor = (tired ? 0.7 : 1) * level.gain
      let skillGain = Math.round(card.skill * gainFactor)
      if (card.focus && lastTheoryDay !== null && day - lastTheoryDay <= 2 && card.skill > 0) {
        skillGain += 3
        notes.push('Theory nearby · +3 S')
      }
      let retentionGain = card.retention
      if (card.kind === 'review' && crammed) {
        retentionGain = Math.round(retentionGain * 0.6)
        notes.push('Crammed · echo cut')
      }

      metrics.energy = clamp(metrics.energy + card.energy)
      metrics.skill = clamp(metrics.skill + skillGain)
      metrics.retention = clamp(metrics.retention + retentionGain)
      if (card.energy < 0) energySpent += Math.abs(card.energy)
      if (skillGain > 0) producedSkill += skillGain
      if (card.kind === 'theory') lastTheoryDay = day
      if (tired && card.skill > 0) notes.push('Tired · gain cut')
      if (card.kind === 'review') notes.push('Review point')
    } else if (level.events.some((entry) => entry.day === day)) {
      notes.push('No card · day lost')
    }

    minEnergy = Math.min(minEnergy, metrics.energy)

    if (metrics.energy <= 0 && card) {
      burnout = true
      burnoutDay = day
      notes.push('Energy hit zero.')
    }

    days.push({
      day,
      cardId: plan[day] ?? null,
      echoFrom,
      eventTitle: event?.title ?? null,
      energy: metrics.energy,
      retention: metrics.retention,
      skill: metrics.skill,
      notes,
    })

    if (burnout) break
  }

  if (burnout) metrics.energy = 0

  const goalMet = !burnout && metrics.skill >= level.target
  const stars = goalMet
    ? 1 +
      (metrics.retention >= level.retentionGoal ? 1 : 0) +
      (!trapUsed && metrics.energy >= level.energyGoal ? 1 : 0)
    : 0
  const nextDue = reviewsPlaced > 0 ? 1 : Math.max(1, state.dueReviews + 1)
  const efficiency = clamp(
    Math.round(
      (producedSkill / Math.max(1, energySpent) / Math.max(0.1, level.par)) * 100,
    ),
  )

  const skillRatio = Math.min(1, metrics.skill / Math.max(1, level.target))
  let score = Math.round(
    skillRatio * 40 +
      metrics.retention * 0.22 +
      metrics.energy * 0.18 +
      (reviewsPlaced > 0 ? 10 : 0) +
      (spaced ? 5 : 0) -
      (crammed ? 6 : 0) -
      (trapUsed ? 8 : 0),
  )
  score = clamp(score)
  if (!goalMet) score = Math.min(score, 58)
  if (burnout) score = Math.min(score, 34)

  let headline = 'WEEK CLEARED'
  if (burnout) headline = 'BURNOUT'
  else if (!goalMet) headline = 'SHORT'
  else if (stars === 3) headline = 'LOOP CLOSED'

  let reason: string
  if (burnout) {
    reason = `Energy hit zero on ${DAY_SHORT[burnoutDay ?? 0]}.`
  } else if (!goalMet) {
    const short = Math.max(0, level.target - metrics.skill)
    reason =
      missedReviews > 0
        ? `${short} skill short. ${missedReviews} reviews returned.`
        : `${short} skill short.`
  } else if (crammed) {
    reason = 'Goal met, but two reviews sat too close.'
  } else if (trapUsed) {
    reason = 'Goal met. Cram bought the number, not the loop.'
  } else if (stars === 3) {
    reason = 'Skill, retention, energy. The loop holds.'
  } else if (metrics.retention < level.retentionGoal) {
    reason = 'Goal met. Retention is soft.'
  } else {
    reason = 'Goal met. Energy is thin.'
  }

  return {
    levelId: level.id,
    plan,
    days,
    final: metrics,
    minEnergy,
    burnout,
    burnoutDay,
    goalMet,
    stars,
    score,
    reviewsPlaced,
    reviewDays,
    spaced,
    crammed,
    trapUsed,
    missedReviews,
    nextDue,
    energySpent,
    producedSkill,
    efficiency,
    risk: riskForProjection(burnout, minEnergy),
    headline,
    reason,
  }
}

export function projectWeek(level: LoopLevel, state: WeekState): Projection {
  const result = simulateWeek(level, state)
  return {
    final: result.final,
    minEnergy: result.minEnergy,
    risk: result.risk,
    goalMet: result.goalMet,
    stars: result.stars,
    skillShort: Math.max(0, level.target - result.final.skill),
    burnout: result.burnout,
  }
}

export function starsForLevel(stars: number): 0 | 1 | 2 | 3 {
  return Math.max(0, Math.min(3, Math.round(stars))) as 0 | 1 | 2 | 3
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds))
  return `0:${String(safe).padStart(2, '0')}`
}

export function starText(stars: number): string {
  return `${stars} of 3`
}

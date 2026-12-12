export type ChapterId = 1 | 2 | 3

export type CardKind =
  | 'theory'
  | 'practice'
  | 'review'
  | 'project'
  | 'rest'
  | 'exam'

export type CardEffect = {
  energy: number
  skill: number
  retention: number
  consistency: number
}

export type PracticeCard = {
  id: string
  kind: CardKind
  title: string
  detail: string
  minutes: number
  effect: CardEffect
  focus?: boolean
  requiresSkill?: number
}

export type WeekMetrics = {
  skill: number
  retention: number
  energy: number
  consistency: number
}

export type WeekEventTone = 'good' | 'bad' | 'neutral'

export type WeekEvent = {
  day: number
  title: string
  detail: string
  tone: WeekEventTone
  effect?: Partial<WeekMetrics>
}

export type WeekTargets = {
  skill: number
  retention: number
  consistency: number
  efficiency: number
  par: number
}

export type WeekLevel = {
  id: number
  chapter: ChapterId
  title: string
  objective: string
  brief: string
  rule: string
  slots: number
  slotDays: number[]
  baseline: WeekMetrics
  targets: WeekTargets
  hand: PracticeCard[]
  dueReviews: number
  events: WeekEvent[]
  gainMultiplier?: number
  examCardId?: string
  requiredCardId?: string
  minReviews?: number
  hint: string
  debrief: string
  boss?: {
    title: string
    subtitle: string
  }
}

export type LearningChapter = {
  id: ChapterId
  title: string
  subtitle: string
}

export type LearningLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type LearningGameProgress = {
  version: string
  levels: Record<string, LearningLevelProgress>
  achievements: string[]
}

export type LearningProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'learning-loop': LearningGameProgress
  }
}

export type WeekPlan = Array<string | null>

export type WeekLogEntry = {
  day: number
  tone: WeekEventTone
  text: string
}

export type WeekDay = {
  day: number
  label: string
  cardId: string | null
  echoFrom: number[]
  eventTitle: string | null
  energy: number
  skill: number
  retention: number
  consistency: number
  notes: string[]
}

export type WeekCriteria = {
  retention: boolean
  consistency: boolean
  efficiency: boolean
}

export type WeekResult = {
  levelId: number
  plan: WeekPlan
  days: WeekDay[]
  final: WeekMetrics
  efficiency: number
  energySpent: number
  skillGain: number
  producedSkill: number
  retentionGain: number
  goalMet: boolean
  burnout: boolean
  examPlaced: boolean
  examOnTime: boolean
  missedReviews: number
  reviewEchoes: number
  spaced: boolean
  crammed: boolean
  criteria: WeekCriteria
  stars: 0 | 1 | 2 | 3
  score: number
  headline: string
  verdict: string
  log: WeekLogEntry[]
}

export type LoopSummary = {
  reviewDays: Array<{ index: number; day: number; title: string }>
  echoDays: number[]
  gap: number | null
  spaced: boolean
  crammed: boolean
  status: string
  tone: 'good' | 'warn' | 'bad' | 'idle'
}

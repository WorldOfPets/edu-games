export type SkillId = 'data' | 'critical' | 'ai'

export type Check = {
  id: string
  label: string
  hint: string
  result: string
  relevant: boolean
}

export type DiagnosisOption = {
  id: string
  label: string
  correct: boolean
  why: string
}

export type FollowUp = {
  prompt: string
  options: DiagnosisOption[]
}

export type ChartSeries = {
  label: string
  values: number[]
  color?: string
}

export type ChartData = {
  title: string
  labels: string[]
  series: ChartSeries[]
  format: 'number' | 'money' | 'percent'
  unit?: string
}

export type Metric = {
  label: string
  value: string
  delta: string
  tone: 'good' | 'bad' | 'neutral'
}

export type Level = {
  id: number
  chapter: 1 | 2 | 3
  title: string
  objective: string
  skill: SkillId
  brief: string
  question: string
  metrics: Metric[]
  chart: ChartData
  checks: Check[]
  diagnosis: DiagnosisOption[]
  followUp?: FollowUp
  debrief: string
}

export type LevelProgress = {
  status: 'locked' | 'unlocked' | 'in_progress' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  timeMs: number
  completedAt: string | null
}

export type GameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type Progress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'signal-noise': GameProgress
  }
}

export type ScoreResult = {
  correct: boolean
  score: number
  stars: 0 | 1 | 2 | 3
  relevantChecks: number
  wrongChecks: number
  followUpCorrect: boolean | null
}

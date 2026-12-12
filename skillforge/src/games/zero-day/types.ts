export const ROLE_IDS = ['soc', 'engineer', 'lawyer', 'comms'] as const
export type RoleId = (typeof ROLE_IDS)[number]

export const METRIC_KEYS = [
  'severity',
  'dataLoss',
  'downtime',
  'regulatory',
  'reputation',
] as const
export type MetricKey = (typeof METRIC_KEYS)[number]
export type Metrics = Record<MetricKey, number>

export type Quality = 'best' | 'ok' | 'bad'
export type Dimension = 'communication' | 'compliance'

export type RoleCastMember = {
  name: string
  title: string
  mark: string
}

export type RoleBrief = {
  focus: string
  intel: string
  blindSpot: string
}

export type Role = RoleCastMember & RoleBrief & { id: RoleId }

export type DecisionOption = {
  id: string
  label: string
  detail: string
  minutes: number
  quality: Quality
  effects: Partial<Metrics>
  requiresRole?: RoleId
  tags?: Dimension[]
  feedback: string
}

export type Decision = {
  id: string
  at: string
  prompt: string
  context: string
  options: DecisionOption[]
}

export type LevelOutcomes = {
  controlled: string
  severe: string
}

export type ZeroDayLevel = {
  id: number
  chapter: 1 | 2 | 3
  title: string
  incidentCode: string
  clock: string
  timeBudget: number
  roleSlots: number
  objective: string
  brief: string
  systems: string[]
  initialMetrics: Metrics
  roles: Record<RoleId, RoleBrief>
  decisions: Decision[]
  outcomes: LevelOutcomes
  debrief: string
  boss?: boolean
}

export type Choice = {
  decisionId: string
  optionId: string
}

export type OutcomeKey = 'controlled' | 'limited' | 'costly' | 'crisis'

export type ResultDimension = {
  key: string
  label: string
  points: number
  max: number
  detail: string
}

export type ZeroDayResult = {
  score: number
  stars: 0 | 1 | 2 | 3
  correct: number
  defensible: number
  decisionsTotal: number
  minutesUsed: number
  overtime: number
  roleCoverage: number
  communication: number
  compliance: number
  metrics: Metrics
  risk: number
  outcomeKey: OutcomeKey
  outcomeTitle: string
  outcomeText: string
  dimensions: ResultDimension[]
}

export type ZeroDayLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
  state?: {
    compliance: number
    outcome: OutcomeKey
  }
}

export type ZeroDayGameProgress = {
  version: string
  levels: Record<string, ZeroDayLevelProgress>
  achievements: string[]
}

export type ZeroDayProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'zero-day': ZeroDayGameProgress
  }
}

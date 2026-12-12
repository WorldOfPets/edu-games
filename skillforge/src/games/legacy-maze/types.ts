export const CHAPTER_IDS = [1, 2, 3] as const
export type Chapter = (typeof CHAPTER_IDS)[number]

export const SYSTEM_IDS = ['orion', 'sklad', 'compass'] as const
export type SystemId = (typeof SYSTEM_IDS)[number]

export const SYSTEM_STATUSES = ['legacy', 'migrating', 'migrated', 'blocked'] as const
export type SystemStatus = (typeof SYSTEM_STATUSES)[number]

export const METRIC_KEYS = ['risk', 'downtime', 'cost', 'compliance', 'load'] as const
export type MetricKey = (typeof METRIC_KEYS)[number]
export type Metrics = Record<MetricKey, number>

export const QUALITIES = ['strong', 'viable', 'risky'] as const
export type Quality = (typeof QUALITIES)[number]

export type OptionEffect = Partial<Metrics>

export type DecisionKind =
  | 'wave'
  | 'inventory'
  | 'dependency'
  | 'risk'
  | 'budget'
  | 'pilot'
  | 'data'
  | 'integration'
  | 'training'
  | 'privacy'
  | 'registry'
  | 'rollback'
  | 'commission'

export type DecisionOption = {
  id: string
  label: string
  detail: string
  quality: Quality
  effects: OptionEffect
  feedback: string
  tags?: string[]
  sequence?: SystemId[]
}

export type Decision = {
  id: string
  kind: DecisionKind
  title: string
  prompt: string
  context: string
  options: DecisionOption[]
}

export type LevelDependency = {
  before: SystemId
  after: SystemId
  label: string
  failure: string
  penalty: OptionEffect
}

export type LevelCheck = {
  id: string
  label: string
  requiresTag: string
  pass: string
  fail: string
  penalty: OptionEffect
}

export type LevelSystem = {
  id: SystemId
  name: string
  role: string
  stack: string
  target: string
  risk: string
  status: SystemStatus
}

export type LevelOutcome = {
  title: string
  text: string
}

export type Level = {
  id: number
  chapter: Chapter
  title: string
  subtitle: string
  objective: string
  brief: string
  constraints: string[]
  budget: number
  window: number
  riskTarget: number
  complianceTarget: number
  initial: Metrics
  systems: LevelSystem[]
  dependencies: LevelDependency[]
  decisions: Decision[]
  checks: LevelCheck[]
  outcomes: {
    good: LevelOutcome
    bad: LevelOutcome
  }
  debrief: string
  boss?: boolean
}

export type Choice = {
  decisionId: string
  optionId: string
}

export type LevelIncident = {
  id: string
  kind: 'dependency' | 'check'
  status: 'breach' | 'passed'
  title: string
  detail: string
  penalty?: OptionEffect
}

export type Simulation = {
  metrics: Metrics
  effectiveRisk: number
  incidents: LevelIncident[]
  dependencyBreaches: LevelDependency[]
  complete: boolean
}

export type ResultDimension = {
  key: 'risk' | 'downtime' | 'cost' | 'compliance' | 'rationale'
  label: string
  points: number
  max: number
  detail: string
}

export type ChosenOption = {
  decisionId: string
  decisionTitle: string
  optionId: string
  label: string
  quality: Quality
  feedback: string
  effects: OptionEffect
}

export type LevelResult = {
  levelId: number
  complete: boolean
  score: number
  stars: 0 | 1 | 2 | 3
  metrics: Metrics
  effectiveRisk: number
  incidents: LevelIncident[]
  dependencyBreaches: LevelDependency[]
  dimensions: ResultDimension[]
  chosen: ChosenOption[]
  outcome: LevelOutcome
  compliance: number
}

export type LevelStatus = 'locked' | 'unlocked' | 'completed'

export type LevelProgress = {
  status: LevelStatus
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
  state?: {
    compliance: number
    outcome: 'stable' | 'contained' | 'fragile' | 'failed'
  }
}

export type LegacyGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type LegacyProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'legacy-maze': LegacyGameProgress
  }
}

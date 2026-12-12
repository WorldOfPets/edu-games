export type Chapter = 1 | 2 | 3

export type DecisionLayer = 'edge' | 'compute' | 'data' | 'cache' | 'queue' | 'ops'

export type EventKind =
  | 'spike'
  | 'zone'
  | 'cache'
  | 'queue'
  | 'failover'
  | 'backup'
  | 'consistency'
  | 'oncall'
  | 'latency'

export type OptionEffect = {
  costMonthly: number
  capacityRps: number
  dbCapacityRps: number
  latencyMs: number
  zones: number
  availability: number
  failoverSeconds: number
  complexity: number
  cacheHitRate: number
  cacheDropProtection: number
  successPenalty: number
  queueBuffer: boolean
  backups: boolean
  rpoSeconds: number
  drReductionSeconds: number
  autoscale: boolean
  oncall: boolean
  observability: number
  consistent: boolean
}

export type DecisionOption = {
  id: string
  label: string
  summary: string
  effect: OptionEffect
}

export type Decision = {
  id: string
  layer: DecisionLayer
  label: string
  question: string
  options: DecisionOption[]
}

export type Island = {
  id: string
  name: string
  role: string
  zone: string
  detail: string
  layers: DecisionLayer[]
}

export type LevelEvent = {
  id: string
  time: string
  title: string
  detail: string
  kind: EventKind
  trafficMultiplier?: number
  capacityLoss?: number
  latencyPenaltyMs?: number
  cacheDrop?: number
  cachePenaltyMs?: number
  requiresZones?: number
  requiresQueue?: boolean
  queuePenalty?: number
  requiresFailover?: boolean
  failoverBudgetSeconds?: number
  failoverLatencyMs?: number
  requiresBackup?: boolean
  requiresConsistency?: boolean
  requiresOncall?: boolean
  message: string
  failure: string
}

export type LevelTarget = {
  successRate: number
  p95Ms: number
  availability: number
  budget: number
  maxComplexity: number
  rtoSeconds?: number
  rpoSeconds?: number
}

export type Workload = {
  trafficRps: number
  baseCapacityRps: number
  baseLatencyMs: number
  baseAvailability: number
  baseCostMonthly: number
  baseComplexity: number
  peakHour: number
  seed: number
}

export type Level = {
  id: number
  chapter: Chapter
  title: string
  subtitle: string
  objective: string
  brief: string
  constraints: string[]
  target: LevelTarget
  workload: Workload
  islands: Island[]
  decisions: Decision[]
  events: LevelEvent[]
  hint: string
  debrief: string
}

export type Build = Record<string, string>

export type SlaCheck = {
  id: string
  label: string
  value: number | null
  target: number
  unit: '%' | 'ms' | 's'
  pass: boolean
}

export type EventStatus = 'passed' | 'degraded' | 'failed'

export type EventResult = {
  id: string
  title: string
  time: string
  status: EventStatus
  detail: string
}

export type ScoreBreakdown = {
  sla: number
  economy: number
  resilience: number
  simplicity: number
}

export type Simulation = {
  levelId: number
  complete: boolean
  peakRps: number
  capacityRps: number
  servedRps: number
  droppedRps: number
  successRate: number
  p95Ms: number
  availability: number
  monthlyCost: number
  zones: number
  failoverSeconds: number
  rtoSeconds: number
  rpoSeconds: number | null
  cacheHitRate: number
  complexity: number
  checks: SlaCheck[]
  events: EventResult[]
  score: number
  stars: 0 | 1 | 2 | 3
  breakdown: ScoreBreakdown
  failures: string[]
}

export type DemandPoint = {
  hour: number
  label: string
  rps: number
}

export type LevelStatus = 'locked' | 'unlocked' | 'in_progress' | 'completed'

export type LevelProgress = {
  status: LevelStatus
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  timeMs?: number
  completedAt?: string | null
}

export type ArchGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type ArchProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    archipelago: ArchGameProgress
  }
}

export type RunOutcome = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  timeMs: number
  costRatio: number
}

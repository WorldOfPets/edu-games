export const ROLE_IDS = ['engineer', 'commander', 'comms'] as const
export type RoleId = (typeof ROLE_IDS)[number]

export type Chapter = 1 | 2 | 3

export const SEVERITIES = ['SEV-1', 'SEV-2', 'SEV-3'] as const
export type Severity = (typeof SEVERITIES)[number]

export const METRIC_KEYS = ['health', 'dataLoss', 'regulatory', 'trust'] as const
export type MetricKey = (typeof METRIC_KEYS)[number]
export type Metrics = Record<MetricKey, number>

export const FACT_KINDS = ['signal', 'runbook', 'legal'] as const
export type FactKind = (typeof FACT_KINDS)[number]

export type Quality = 'best' | 'ok' | 'bad'
export type HandoffQuality = 'useful' | 'noise' | 'harmful'

export type DecisionTag = 'escalation' | 'communication' | 'runbook' | 'legal'

export type RoleCastMember = {
  name: string
  title: string
  mark: string
}

export type RoleBrief = {
  focus: string
  sees: string
  blind: string
}

export type HandoffTarget = {
  role: RoleId
  minutes: number
  quality: HandoffQuality
  note: string
  effects?: Partial<Metrics>
}

export type Fact = {
  id: string
  title: string
  detail: string
  owner: RoleId
  kind: FactKind
  targets: HandoffTarget[]
}

export type DecisionOption = {
  id: string
  label: string
  detail: string
  minutes: number
  quality: Quality
  effects: Partial<Metrics>
  requiresFact?: string
  tags?: DecisionTag[]
  feedback: string
}

export type Decision = {
  id: string
  at: string
  role: RoleId
  prompt: string
  context: string
  options: DecisionOption[]
}

export type LevelOutcomes = {
  bridged: string
  contained: string
  failed: string
}

export type CrisisLevel = {
  id: number
  chapter: Chapter
  title: string
  incidentCode: string
  clock: string
  timeBudget: number
  severity: Severity
  service: string
  objective: string
  brief: string
  initialMetrics: Metrics
  roles: Record<RoleId, RoleBrief>
  facts: Fact[]
  decisions: Decision[]
  outcomes: LevelOutcomes
  debrief: string
  boss?: boolean
}

export type Choice = {
  decisionId: string
  optionId: string
}

export type Handoff = {
  factId: string
  to: RoleId
}

export type RunStep =
  | { kind: 'handoff'; factId: string; to: RoleId }
  | { kind: 'choice'; decisionId: string; optionId: string }

export type TimelineEntry = {
  id: string
  kind: 'handoff' | 'decision'
  at: string
  minutes: number
  title: string
  detail: string
  tone: 'good' | 'bad' | 'neutral'
  factId?: string
}

export type HandoffReview = {
  factId: string
  factTitle: string
  from: RoleId
  to: RoleId
  quality: HandoffQuality
  minutes: number
  note: string
}

export type ResultDimension = {
  key: string
  label: string
  points: number
  max: number
  detail: string
}

export type OutcomeKey = 'bridged' | 'contained' | 'costly' | 'failed'

export type CrisisResult = {
  score: number
  stars: 0 | 1 | 2 | 3
  passed: boolean
  failed: boolean
  failureReasons: string[]
  correct: number
  decisionsTotal: number
  minutesUsed: number
  overtime: number
  metrics: Metrics
  usefulHandoffs: number
  noiseHandoffs: number
  harmfulHandoffs: number
  bridgeAccuracy: number
  escalation: number
  communication: number
  outcomeKey: OutcomeKey
  outcomeTitle: string
  outcomeText: string
  dimensions: ResultDimension[]
  handoffReviews: HandoffReview[]
  timeline: TimelineEntry[]
}

export type CrisisLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
  state?: {
    health: number
    bridge: number
    outcome: OutcomeKey
  }
}

export type CrisisGameProgress = {
  version: string
  levels: Record<string, CrisisLevelProgress>
  achievements: string[]
}

export type CrisisProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'crisis-bridge': CrisisGameProgress
  }
}

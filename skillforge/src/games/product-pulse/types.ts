export type ChapterId = 1 | 2 | 3

export type MetricKey =
  | 'revenue'
  | 'activation'
  | 'retention'
  | 'cac'
  | 'ltv'
  | 'capacity'
  | 'trust'
  | 'evidence'

export type ProductMetrics = Record<MetricKey, number>

export type MetricEffect = Partial<ProductMetrics>

export type OptionTag =
  | 'learning'
  | 'retention'
  | 'revenue'
  | 'efficiency'
  | 'speed'
  | 'risk'
  | 'trust'

export type DecisionOption = {
  id: string
  label: string
  detail: string
  effects: MetricEffect
  quality: 0 | 1 | 2
  tags: OptionTag[]
  consequence: string
  evidence: string
}

export type Decision = {
  id: string
  title: string
  prompt: string
  context: string
  options: DecisionOption[]
}

export type OutcomeMetric = MetricKey | 'ratio'

export type OutcomeCheck = {
  id: string
  label: string
  metric: OutcomeMetric
  op: 'gte' | 'lte'
  value: number
  weight: 1 | 2 | 3
  critical?: boolean
}

export type RationaleCriterionId = 'metric' | 'tradeoff' | 'test'

export type RationaleCriterion = {
  id: RationaleCriterionId
  label: string
  hint: string
}

export type BossConfig = {
  prompt: string
  context: string
  rubric: RationaleCriterion[]
  minLength: number
}

export type ProductLevel = {
  id: number
  chapter: ChapterId
  title: string
  objective: string
  brief: string
  event: {
    title: string
    detail: string
    source: string
  }
  hypothesis: string
  backlog: string[]
  baseline: ProductMetrics
  decisions: Decision[]
  outcomes: OutcomeCheck[]
  hint: string
  debrief: string
  boss?: BossConfig
}

export type ProductChapter = {
  id: ChapterId
  title: string
  subtitle: string
}

export type ProductLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type ProductGameProgress = {
  version: string
  levels: Record<string, ProductLevelProgress>
  achievements: string[]
}

export type ProductProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'product-pulse': ProductGameProgress
  }
}

export type DecisionTrace = {
  decisionId: string
  decisionTitle: string
  optionId: string
  optionLabel: string
  quality: 0 | 1 | 2
  tags: OptionTag[]
  consequence: string
  evidence: string
  before: ProductMetrics
  after: ProductMetrics
}

export type RationaleCriterionResult = {
  id: RationaleCriterionId
  label: string
  hint: string
  passed: boolean
}

export type RationaleResult = {
  text: string
  length: number
  criteria: RationaleCriterionResult[]
  points: number
  maxPoints: number
}

export type OutcomeResult = OutcomeCheck & {
  actual: number
  passed: boolean
}

export type LevelResult = {
  levelId: number
  metrics: ProductMetrics
  ratio: number
  traces: DecisionTrace[]
  outcomes: OutcomeResult[]
  qualityPoints: number
  maxQualityPoints: number
  outcomePoints: number
  maxOutcomePoints: number
  rationale?: RationaleResult
  missingRationale: boolean
  criticalFailures: string[]
  score: number
  stars: 0 | 1 | 2 | 3
  passed: boolean
  headline: string
  verdict: string
}

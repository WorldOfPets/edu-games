export type Chapter = 1 | 2 | 3

export type SlotCategory = 'data' | 'features' | 'model' | 'metric' | 'release'

export type EventKind = 'drift' | 'cost' | 'monitoring' | 'rollback'

export type BlockEffect = {
  quality: number
  robustness: number
  explanation: number
  costMonthly: number
  traits?: string[]
  leak?: string
}

export type PipelineOption = {
  id: string
  label: string
  summary: string
  effect: BlockEffect
}

export type PipelineSlot = {
  id: string
  category: SlotCategory
  label: string
  hint: string
  options: PipelineOption[]
}

export type DatasetPreview = {
  id: string
  name: string
  task: string
  target: string
  sizeLabel: string
  note: string
  columns: string[]
  rows: string[][]
}

export type CaseCheck =
  | { kind: 'requires'; blockId: string; message: string }
  | { kind: 'forbids'; blockId: string; message: string }
  | { kind: 'requiresTrait'; trait: string; message: string }
  | { kind: 'requiresAnyTrait'; traits: string[]; message: string }
  | { kind: 'forbidsTrait'; trait: string; message: string }
  | { kind: 'forbidsLeak'; message: string }
  | { kind: 'minQuality'; value: number; message: string }
  | { kind: 'minRobustness'; value: number; message: string }
  | { kind: 'minExplanation'; value: number; message: string }
  | { kind: 'maxMonthlyCost'; value: number; message: string }

export type TestCase = {
  id: string
  title: string
  scenario: string
  goal: string
  passNote: string
  checks: CaseCheck[]
}

export type LevelEvent = {
  id: string
  kind: EventKind
  title: string
  signal: string
  detail: string
  requiresAnyTrait: string[]
  penalty: {
    quality?: number
    robustness?: number
    explanation?: number
    costMonthly?: number
  }
  passNote: string
  failNote: string
}

export type BaseMetrics = {
  quality: number
  robustness: number
  explanation: number
}

export type PipelineLevel = {
  id: number
  chapter: Chapter
  title: string
  subtitle: string
  objective: string
  brief: string
  dataset: DatasetPreview
  slots: PipelineSlot[]
  baseMetrics: BaseMetrics
  baseCostMonthly: number
  budget: number
  cases: TestCase[]
  event?: LevelEvent
  hint: string
  debrief: string
  assumptions: string[]
  boss?: boolean
}

export type Build = Record<string, string>

export type LeakFinding = {
  blockId: string
  label: string
  note: string
}

export type CaseResult = {
  caseId: string
  title: string
  passed: boolean
  reason: string
  problems: string[]
}

export type EventResult = {
  id: string
  title: string
  status: 'passed' | 'failed'
  detail: string
}

export type ScoreBreakdown = {
  quality: number
  robustness: number
  cost: number
  explanation: number
}

export type PipelineSimulation = {
  levelId: number
  complete: boolean
  selected: Build
  quality: number
  robustness: number
  explanation: number
  costScore: number
  costMonthly: number
  budget: number
  costRatio: number
  cases: CaseResult[]
  events: EventResult[]
  leaks: LeakFinding[]
  passed: boolean
  score: number
  stars: 0 | 1 | 2 | 3
  breakdown: ScoreBreakdown
  failures: string[]
}

export type LevelStatus = 'locked' | 'unlocked' | 'in_progress' | 'completed'

export type LevelProgress = {
  status: LevelStatus
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type MlFlowGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type MlFlowProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'ml-flow': MlFlowGameProgress
  }
}

export type RunOutcome = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  costRatio: number
}

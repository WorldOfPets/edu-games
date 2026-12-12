export type Chapter = 1 | 2 | 3

export type DomainId = 'fintech' | 'retail' | 'govtech'

export type SignalKind = 'cohort' | 'feature' | 'threshold'

export type AttrValue = string | number | boolean

export type FieldFormat = 'text' | 'number' | 'money' | 'percent' | 'bool'

export type EntityField = {
  key: string
  label: string
  format: FieldFormat
}

export type CaseEntity = {
  id: string
  code: string
  name: string
  context: string
  anomaly: boolean
  attrs: Record<string, AttrValue>
}

export type SignalRule =
  | { op: 'eq' | 'neq'; value: AttrValue }
  | { op: 'gte' | 'lte'; value: number }
  | { op: 'between'; from: number; to: number }

export type SignalChoice = {
  label: string
  rule: SignalRule
}

export type CaseSignal = {
  id: string
  kind: SignalKind
  label: string
  detail: string
  field: string
  choices: SignalChoice[]
  correctChoice: number
  evidence: boolean
  leak?: boolean
  proxy?: boolean
}

export type MechanismOption = {
  id: string
  label: string
  detail: string
}

export type MechanismQuestion = {
  question: string
  options: MechanismOption[]
  correct: string
}

export type DomainCase = {
  id: number
  chapter: Chapter
  domain: DomainId
  title: string
  caseCode: string
  subtitle: string
  mechanic: string
  objective: string
  brief: string
  stakes: string
  entityLabel: string
  fields: EntityField[]
  entities: CaseEntity[]
  signals: CaseSignal[]
  slots: number
  minPrecision: number
  minRecall: number
  mechanism: MechanismQuestion
  hints: string[]
  debrief: string
  boss?: boolean
}

export type SignalSelection = {
  signalId: string
  choiceIndex: number
}

export type Submission = {
  signals: SignalSelection[]
  mechanism: string
}

export type EvidenceResult = {
  required: number
  selected: number
  complete: boolean
  missing: string[]
  decoys: string[]
}

export type CaseEvaluation = {
  levelId: number
  matched: string[]
  truePositives: string[]
  falsePositives: string[]
  falseNegatives: string[]
  precision: number
  recall: number
  ruleOk: boolean
  mechanismOk: boolean
  leakUsed: boolean
  falseAccusation: boolean
  evidence: EvidenceResult
  passed: boolean
  score: number
  stars: 0 | 1 | 2 | 3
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

export type DomainGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type DomainProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'domain-detective': DomainGameProgress
  }
}

export type RunOutcome = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  score: number
}

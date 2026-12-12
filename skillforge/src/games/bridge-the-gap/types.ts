export type ChapterId = 1 | 2 | 3

export type Dimension = 'fidelity' | 'usefulness' | 'trust' | 'clarity'

export type BlockKind =
  | 'fact'
  | 'analogy'
  | 'number'
  | 'risk'
  | 'action'
  | 'caveat'
  | 'nextStep'

export type AudienceId =
  | 'engineer'
  | 'product'
  | 'finance'
  | 'client'
  | 'support'
  | 'investor'
  | 'partner'
  | 'council'

export type ScoreEffects = Record<Dimension, number>

export type Audience = {
  id: AudienceId
  name: string
  role: string
  company: string
  initials: string
  quote: string
  cares: string
  hiddenConcern: string
}

export type Constraint = {
  id: string
  label: string
  rule: string
  format: string
  maxSeconds: number
  maxAttention: number
  minBlocks: number
  maxBlocks: number
  noJargon: boolean
  requireAsk: boolean
}

export type MessageBlock = {
  id: string
  kind: BlockKind
  label: string
  text: string
  seconds: number
  attention: number
  fits: AudienceId[]
  effects: ScoreEffects
  heard?: string
  misread?: string
  jargon?: string[]
  explains?: string[]
  ask?: boolean
  concern?: boolean
}

export type ObjectionQuality = 'strong' | 'partial' | 'weak'

export type ObjectionOption = {
  id: string
  label: string
  detail: string
  quality: ObjectionQuality
  reply: string
}

export type Objection = {
  prompt: string
  options: ObjectionOption[]
}

export type CouncilCheck = {
  id: string
  audience: string
  label: string
  dimension: Dimension
  min: number
}

export type BridgeChapter = {
  id: ChapterId
  title: string
  subtitle: string
}

export type BridgeLevel = {
  id: number
  chapter: ChapterId
  title: string
  concept: string
  objective: string
  brief: string
  setting: string
  audience: Audience
  constraint: Constraint
  blocks: MessageBlock[]
  coreFactIds: string[]
  intendedBlockIds: string[]
  objection: Objection
  councilChecks?: CouncilCheck[]
  hint: string
  debrief: string
}

export type BridgeLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type BridgeGameProgress = {
  version: string
  levels: Record<string, BridgeLevelProgress>
  achievements: string[]
}

export type BridgeProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'bridge-the-gap': BridgeGameProgress
  }
}

export type RetellingLineKind = 'heard' | 'misread' | 'jargon' | 'missing'

export type RetellingLine = {
  id: string
  kind: RetellingLineKind
  text: string
}

export type Retelling = {
  summary: string
  lines: RetellingLine[]
  jargon: string[]
  heardAsk: string | null
  misfits: number
}

export type BuildIssueCode =
  | 'unknown'
  | 'duplicate'
  | 'too-few'
  | 'too-many'
  | 'over-time'
  | 'over-attention'

export type BuildIssue = {
  code: BuildIssueCode
  message: string
}

export type BuildMeters = {
  seconds: number
  attention: number
  count: number
  maxSeconds: number
  maxAttention: number
  minBlocks: number
  maxBlocks: number
}

export type BlockTrace = {
  blockId: string
  kind: BlockKind
  label: string
  text: string
  fits: boolean
  seconds: number
  attention: number
  heard: string
}

export type ObjectionResult = {
  optionId: string
  label: string
  quality: ObjectionQuality
  reply: string
}

export type CouncilCheckResult = CouncilCheck & {
  actual: number
  passed: boolean
}

export type ExplanationResult = {
  levelId: number
  blockIds: string[]
  breakdown: Record<Dimension, number>
  score: number
  stars: 0 | 1 | 2 | 3
  passed: boolean
  coreCovered: boolean
  askIncluded: boolean
  unexplainedJargon: string[]
  constraintPassed: boolean
  retelling: Retelling
  traces: BlockTrace[]
  objection: ObjectionResult | null
  council: CouncilCheckResult[]
  headline: string
  verdict: string
  lowestDimension: Dimension
}

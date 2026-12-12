export const ROLE_IDS = ['operator', 'engineer', 'dispatcher', 'observer'] as const
export type RoleId = (typeof ROLE_IDS)[number]

export const CHAPTER_IDS = [1, 2, 3] as const
export type Chapter = (typeof CHAPTER_IDS)[number]

export const FRAGMENT_KINDS = ['map', 'code', 'constraint', 'signal'] as const
export type FragmentKind = (typeof FRAGMENT_KINDS)[number]

export const NODE_IDS = ['src', 'sw', 'core', 'out', 'alt', 'probe'] as const
export type NodeId = (typeof NODE_IDS)[number]

export const LINK_IDS = ['l1', 'l2', 'l3', 'b1', 'b2', 'mon'] as const
export type LinkId = (typeof LINK_IDS)[number]

export const LINK_LABELS: Record<LinkId, string> = {
  l1: 'С-1',
  l2: 'С-2',
  l3: 'С-3',
  b1: 'Р-1',
  b2: 'Р-2',
  mon: 'ЭФИР',
}

export const LINK_STATES = ['dark', 'active', 'fault'] as const
export type LinkState = (typeof LINK_STATES)[number]

export type TrapRule = {
  safeAfter: string[]
  safeNote: string
  unsafeBreaks: LinkId[]
  unsafeIntegrity: number
  unsafeNote: string
}

export type Fragment = {
  id: string
  owner: RoleId
  kind: FragmentKind
  title: string
  detail: string
  note: string
  activates: LinkId[]
  breaks: LinkId[]
  integrityDelta: number
  seconds: number
  requires: string[]
  trap?: TrapRule
}

export type LevelOutcomes = {
  success: string
  degraded: string
  failed: string
}

export type RelayLevel = {
  id: number
  chapter: Chapter
  title: string
  code: string
  objective: string
  brief: string
  roleIds: RoleId[]
  stationNotes: Partial<Record<RoleId, string>>
  nodeLabels: Record<NodeId, string>
  targets: LinkId[]
  initialActive: LinkId[]
  initialFaults: LinkId[]
  transmissionLimit: number
  secondsBudget: number
  integrityFloor: number
  maxNoise: number
  fragments: Fragment[]
  solution: string[]
  debrief: string
  hint: string
  outcomes: LevelOutcomes
  boss?: boolean
}

export type Transmission = {
  factId: string
  from: RoleId
}

export type RelayState = {
  links: Record<LinkId, LinkState>
  integrity: number
  used: number
  seconds: number
}

export type FrameStatus = 'ok' | 'success' | 'failure'

export type RelayFrame = {
  factId: string
  from: RoleId
  title: string
  note: string
  activated: LinkId[]
  repaired: LinkId[]
  broken: LinkId[]
  integrity: number
  seconds: number
  used: number
  linkStates: Record<LinkId, LinkState>
  trap: boolean
  status: FrameStatus
}

export type TimelineTone = 'good' | 'warn' | 'bad'
export type TimelineKind = 'route' | 'support' | 'noise' | 'trap'

export type TimelineEntry = {
  id: string
  factId: string
  title: string
  from: RoleId
  atSeconds: number
  detail: string
  tone: TimelineTone
  kind: TimelineKind
}

export type ResultDimension = {
  key: string
  label: string
  points: number
  max: number
  detail: string
}

export type OutcomeKey = 'routed' | 'steady' | 'lost'

export type RelayResult = {
  score: number
  stars: 0 | 1 | 2 | 3
  passed: boolean
  failed: boolean
  failureReasons: string[]
  outcomeKey: OutcomeKey
  outcomeTitle: string
  outcomeText: string
  state: RelayState
  frames: RelayFrame[]
  timeline: TimelineEntry[]
  dimensions: ResultDimension[]
  used: number
  limit: number
  useful: number
  noise: number
  harmful: number
  chatter: number
  trapsSprung: number
  integrity: number
  activeTargets: LinkId[]
  targetTotal: number
  seconds: number
  secondsBudget: number
}

export type RelayLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type RelayGameProgress = {
  version: string
  levels: Record<string, RelayLevelProgress>
  achievements: string[]
}

export type RelayProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'comms-relay': RelayGameProgress
  }
}

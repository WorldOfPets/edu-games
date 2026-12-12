export type Chapter = 1 | 2 | 3

export type VimMode = 'normal' | 'insert' | 'visual' | 'visual-line' | 'command'

export type Feature =
  | 'motion'
  | 'insert'
  | 'delete'
  | 'undo'
  | 'change'
  | 'visual'
  | 'yank'
  | 'registers'
  | 'search'
  | 'macros'
  | 'substitute'

export type Cursor = {
  line: number
  col: number
}

export type RegisterValue = {
  text: string
  linewise: boolean
}

export type GoalCheck =
  | { kind: 'target'; id: string; label: string }
  | { kind: 'absent'; id: string; label: string; text: string }
  | { kind: 'present'; id: string; label: string; text: string }
  | { kind: 'lineCount'; id: string; label: string; text: string; count: number }
  | { kind: 'normal'; id: string; label: string }
  | { kind: 'register'; id: string; label: string; register: string; text?: string }
  | { kind: 'macro'; id: string; label: string; register: string }
  | { kind: 'search'; id: string; label: string }

export type VimLevel = {
  id: number
  chapter: Chapter
  title: string
  file: string
  fileNote: string
  brief: string
  objective: string
  hint: string
  debrief: string
  initial: string[]
  target: string[]
  cursor: Cursor
  features: Feature[]
  goals: GoalCheck[]
  budget: number
  par: number
  solution: string[]
  tree: string[]
  boss?: boolean
}

export type GoalResult = {
  id: string
  label: string
  done: boolean
}

export type PendingKind =
  | 'none'
  | 'operator'
  | 'text-object'
  | 'g'
  | 'macro-record'
  | 'macro-play'
  | 'register'

export type Operator = 'd' | 'c' | 'y'

export type TextObject = 'inner' | 'around'

export type ActionKind =
  | 'none'
  | 'move'
  | 'edit'
  | 'yank'
  | 'mode'
  | 'invalid'
  | 'undo'
  | 'command'
  | 'macro'

export type UndoSnapshot = {
  lines: string[]
  cursor: Cursor
}

export type EditorState = {
  lines: string[]
  cursor: Cursor
  mode: VimMode
  visualAnchor: Cursor | null
  pending: PendingKind
  operator: Operator | null
  operatorCount: number
  motionCount: number
  count: number
  register: string
  command: string
  commandKind: ':' | '/' | null
  lastSearch: string
  searched: boolean
  textObject: TextObject | null
  registers: Record<string, RegisterValue>
  macros: Record<string, string[]>
  recording: string | null
  recordBuffer: string[]
  history: UndoSnapshot[]
  steps: number
  mistakes: number
  notice: string
  lastAction: ActionKind
  invalidTick: number
  editTick: number
  moveTick: number
  replayDepth: number
}

export type ScoredRun = {
  stars: 0 | 1 | 2 | 3
  score: number
}

export type RunOutcome = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  steps: number
  mistakes: number
}

export type LevelStatus = 'locked' | 'unlocked' | 'completed'

export type LevelProgress = {
  status: LevelStatus
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type VimQuestGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type VimQuestProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'vim-quest': VimQuestGameProgress
  }
}

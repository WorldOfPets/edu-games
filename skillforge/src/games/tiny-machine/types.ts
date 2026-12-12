export type Chapter = 1 | 2 | 3

/** 0 = east, 1 = south, 2 = west, 3 = north. */
export type Direction = 0 | 1 | 2 | 3

export type TurnDirection = 'left' | 'right'

export type BlockType =
  | 'move'
  | 'turn'
  | 'pick'
  | 'drop'
  | 'wait'
  | 'repeat'
  | 'if'
  | 'set'
  | 'add'

export type ConditionKind = 'wallAhead' | 'carrying' | 'memEquals'

export type MoveBlock = { id: string; type: 'move' }
export type PickBlock = { id: string; type: 'pick' }
export type DropBlock = { id: string; type: 'drop' }
export type WaitBlock = { id: string; type: 'wait' }
export type TurnBlock = { id: string; type: 'turn'; direction: TurnDirection }
export type RepeatBlock = {
  id: string
  type: 'repeat'
  count: number
  body: ProgramBlock[]
}
export type IfBlock = {
  id: string
  type: 'if'
  condition: ConditionKind
  slot: number
  value: number
  body: ProgramBlock[]
  elseBody: ProgramBlock[]
}
export type SetBlock = { id: string; type: 'set'; slot: number; value: number }
export type AddBlock = { id: string; type: 'add'; slot: number; amount: number }

export type ProgramBlock =
  | MoveBlock
  | PickBlock
  | DropBlock
  | WaitBlock
  | TurnBlock
  | RepeatBlock
  | IfBlock
  | SetBlock
  | AddBlock

/** Where a new block is inserted: the root list or a container body. */
export type BlockTarget = string

export type Point = { x: number; y: number }

export type DoorSpec = {
  id: string
  x: number
  y: number
  opens:
    | { kind: 'timer'; afterTick: number }
    | { kind: 'memory'; slot: number; min: number }
    | { kind: 'plate'; plateId: string }
}

export type PlateSpec = { id: string; x: number; y: number }

export type WorldSpec = {
  rows: string[]
  startDirs?: Direction[]
  doors?: DoorSpec[]
  plates?: PlateSpec[]
  goal: 'docks' | 'pads'
}

export type GameLevel = {
  id: number
  chapter: Chapter
  title: string
  brief: string
  objective: string
  mechanic: string
  newBlocks: BlockType[]
  palette: BlockType[]
  hint: string
  debrief: string
  /** Fewest ticks that still win. Three stars. */
  par: number
  maxSteps: number
  world: WorldSpec
  solution: ProgramBlock[]
}

export type ChapterInfo = {
  id: Chapter
  title: string
  subtitle: string
}

export type RobotSnapshot = {
  id: string
  x: number
  y: number
  dir: Direction
  carrying: string | null
}

export type ParcelSnapshot = { id: string; x: number; y: number }

export type CrateSnapshot = { id: string; x: number; y: number }

export type DockSnapshot = { id: string; x: number; y: number; filled: boolean }

export type DoorSnapshot = {
  id: string
  x: number
  y: number
  open: boolean
  kind: DoorSpec['opens']['kind']
  label: string
}

export type PlateSnapshot = { id: string; x: number; y: number; pressed: boolean }

export type FrameEventKind =
  | 'start'
  | 'move'
  | 'turn'
  | 'pick'
  | 'drop'
  | 'wait'
  | 'push'
  | 'set'
  | 'bump'
  | 'door'
  | 'win'
  | 'fail'

export type FrameEvent = {
  robotIndex: number
  kind: FrameEventKind
  text: string
}

export type ActiveBlock = { robotIndex: number; path: string[] }

export type RunFrame = {
  tick: number
  robots: RobotSnapshot[]
  parcels: ParcelSnapshot[]
  crates: CrateSnapshot[]
  docks: DockSnapshot[]
  doors: DoorSnapshot[]
  plates: PlateSnapshot[]
  memory: number[]
  active: ActiveBlock[]
  events: FrameEvent[]
}

export type RunResult = {
  status: 'win' | 'fail'
  ticks: number
  frames: RunFrame[]
  reason: string
  stars: 0 | 1 | 2 | 3
  score: number
  blockCount: number
  failureBlockId: string | null
  failureRobot: number | null
}

export type TinyLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  bestSteps: number | null
  attempts: number
  completedAt: string | null
}

export type TinyGameProgress = {
  version: string
  levels: Record<string, TinyLevelProgress>
  achievements: string[]
}

export type TinyProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'tiny-machine': TinyGameProgress
  }
}

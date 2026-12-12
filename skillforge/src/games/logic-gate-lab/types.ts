export type GateType = 'NAND' | 'NOT' | 'AND' | 'OR' | 'XOR'

export type GateSpec = {
  type: GateType
  name: string
  glyph: string
  arity: 1 | 2
  formula: string
}

export type GateInstance = {
  id: string
  type: GateType
  /** Column on the breadboard grid. */
  x: number
  /** Row on the breadboard grid. */
  y: number
}

export type PortRef =
  | { kind: 'switch'; index: number }
  | { kind: 'gate'; id: string; port: 'in'; index: number }
  | { kind: 'gate'; id: string; port: 'out' }
  | { kind: 'lamp'; index: number }

export type Wire = {
  id: string
  from: PortRef
  to: PortRef
}

export type Circuit = {
  gates: GateInstance[]
  wires: Wire[]
}

export type TruthRow = {
  inputs: boolean[]
  expected: boolean[]
}

export type ReferenceSource =
  | { kind: 'input'; index: number }
  | { kind: 'gate'; id: string }

export type ReferenceGate = {
  id: string
  type: GateType
  inputs: ReferenceSource[]
}

export type LevelReference = {
  gates: ReferenceGate[]
  outputs: ReferenceSource[]
}

export type LogicLevel = {
  id: number
  chapter: 1 | 2 | 3
  title: string
  brief: string
  objective: string
  goal: string
  concept: string
  hint: string
  debrief: string
  inputs: string[]
  outputs: string[]
  target: TruthRow[]
  palette: GateType[]
  parGates: number
  limitGates: number
  reference: LevelReference
}

export type LogicChapter = {
  id: 1 | 2 | 3
  title: string
  subtitle: string
}

export type GateEvaluation = {
  outputs: (boolean | null)[]
  gateValues: Record<string, boolean>
  wireValues: Record<string, boolean>
  error: 'cycle' | null
}

export type RowResult = GateEvaluation & {
  inputs: boolean[]
  expected: boolean[]
  passed: boolean
  failedOutputs: number[]
}

export type CircuitRun = {
  rows: RowResult[]
  passed: boolean
  error: string | null
  firstFailIndex: number
  gateCount: number
}

export type ScoreResult = {
  stars: 0 | 1 | 2 | 3
  score: number
}

export type LevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  bestGates: number | null
  attempts: number
  completedAt: string | null
}

export type LogicGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type LogicProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'logic-gate-lab': LogicGameProgress
  }
}

export type Achievement = {
  id: string
  label: string
  description: string
}

export type BoardPoint = {
  x: number
  y: number
}

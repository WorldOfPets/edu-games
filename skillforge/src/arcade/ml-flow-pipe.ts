/**
 * ML Flow — pipeline puzzle rules.
 *
 * Pure, deterministic state. No Phaser, no React, no timers.
 * The scene reads a board, swaps pipes, and animates the result.
 */

export const LEVEL_SECONDS = 60
export const GRID_W = 6
export const GRID_H = 4

export const N = 1
export const E = 2
export const S = 4
export const W = 8

export type Rotation = 0 | 1 | 2 | 3
export type Shape = 'h' | 'v' | 'elbow'
export type LeakKind = 'target' | 'dupe' | 'contamination'
export type StationKind = 'data' | 'features' | 'model' | 'metric'
export type Phase = 'build' | 'running' | 'resolved' | 'failed' | 'complete'

export type Coord = { x: number; y: number }

export type StationSpec = {
  kind: StationKind
  mask: number
}

export type PipeState = {
  shape: Shape
  rot: Rotation
  leak: LeakKind | null
  /** Leak type that was cut when this pipe was installed. */
  fixed: LeakKind | null
}

export type CellState = {
  station: StationSpec | null
  pipe: PipeState | null
}

export type Board = {
  level: Level
  cells: CellState[][]
}

export type LevelCell = Coord & {
  station?: StationSpec
  pipe?: {
    shape: Shape
    rot: Rotation
    leak?: LeakKind
  }
}

export type Level = {
  id: number
  code: string
  name: string
  focus: string
  seconds: number
  start: Coord
  features: Coord
  model: Coord
  sink: Coord
  cells: LevelCell[]
  baseline: [number, number, number]
  clean: [number, number, number]
}

export type FlowOutcome = {
  path: Coord[] | null
  leak: { at: Coord; kind: LeakKind } | null
  reason: 'clean' | 'leak' | 'path'
}

export const SHAPE_META: Record<Shape, { label: string; short: string }> = {
  h: { label: 'STRAIGHT', short: 'H' },
  v: { label: 'RISER', short: 'V' },
  elbow: { label: 'BEND', short: 'BEND' },
}

export const LEAK_META: Record<
  LeakKind,
  { label: string; short: string; fix: string; message: string }
> = {
  target: {
    label: 'TARGET LEAK',
    short: 'TARGET',
    fix: 'CUTOFF',
    message: 'Target leak — replace the red pipe.',
  },
  dupe: {
    label: 'DUPLICATE SPLIT',
    short: 'DUPES',
    fix: 'DEDUPE',
    message: 'Duplicate split — replace the red pipe.',
  },
  contamination: {
    label: 'TRAIN/TEST LEAK',
    short: 'CONTAM',
    fix: 'SPLIT FIRST',
    message: 'Train/test leak — replace the red pipe.',
  },
}

const BASE_MASK: Record<Shape, number> = {
  h: E | W,
  v: N | S,
  elbow: N | E,
}

function station(kind: StationKind, mask: number, x: number, y: number): LevelCell {
  return { x, y, station: { kind, mask } }
}

function pipe(
  x: number,
  y: number,
  shape: Shape,
  rot: Rotation,
  leak?: LeakKind,
): LevelCell {
  return { x, y, pipe: { shape, rot, leak } }
}

export const LEVELS: Level[] = [
  {
    id: 1,
    code: '01',
    name: 'SNAPSHOT',
    focus: 'TARGET LEAK',
    seconds: LEVEL_SECONDS,
    start: { x: 0, y: 1 },
    features: { x: 2, y: 1 },
    model: { x: 4, y: 1 },
    sink: { x: 5, y: 1 },
    baseline: [0.58, 0.51, 0.62],
    clean: [0.86, 0.82, 0.88],
    cells: [
      station('data', E, 0, 1),
      station('features', N | S, 2, 1),
      station('model', S | E, 4, 1),
      station('metric', W, 5, 1),
      pipe(1, 1, 'elbow', 3),
      pipe(2, 0, 'elbow', 1),
      pipe(2, 2, 'elbow', 0),
      pipe(3, 2, 'h', 0, 'target'),
      pipe(4, 2, 'elbow', 3),
    ],
  },
  {
    id: 2,
    code: '02',
    name: 'DEDUPE',
    focus: 'DUPLICATE SPLIT',
    seconds: LEVEL_SECONDS,
    start: { x: 0, y: 1 },
    features: { x: 2, y: 1 },
    model: { x: 4, y: 1 },
    sink: { x: 5, y: 1 },
    baseline: [0.61, 0.54, 0.6],
    clean: [0.87, 0.85, 0.9],
    cells: [
      station('data', E, 0, 1),
      station('features', N | S, 2, 1),
      station('model', N | E, 4, 1),
      station('metric', W, 5, 1),
      pipe(1, 1, 'elbow', 2),
      pipe(2, 2, 'elbow', 3),
      pipe(2, 0, 'elbow', 1),
      pipe(3, 0, 'h', 0, 'dupe'),
      pipe(4, 0, 'elbow', 1),
    ],
  },
  {
    id: 3,
    code: '03',
    name: 'SPLIT FIRST',
    focus: 'TRAIN/TEST CONTAMINATION',
    seconds: LEVEL_SECONDS,
    start: { x: 0, y: 1 },
    features: { x: 2, y: 1 },
    model: { x: 4, y: 1 },
    sink: { x: 5, y: 1 },
    baseline: [0.55, 0.49, 0.58],
    clean: [0.89, 0.86, 0.92],
    cells: [
      station('data', E, 0, 1),
      station('features', N | S, 2, 1),
      station('model', S | E, 4, 1),
      station('metric', W, 5, 1),
      pipe(1, 0, 'elbow', 1, 'dupe'),
      pipe(1, 1, 'elbow', 3, 'target'),
      pipe(2, 0, 'elbow', 2),
      pipe(2, 2, 'elbow', 0),
      pipe(3, 2, 'h', 0, 'contamination'),
      pipe(4, 2, 'elbow', 3),
    ],
  },
]

export function normalizeRot(value: number): Rotation {
  return (((Math.round(value) % 4) + 4) % 4) as Rotation
}

export function rotateMask(mask: number, turns: number): number {
  const shift = ((Math.round(turns) % 4) + 4) % 4
  return ((mask << shift) | (mask >> (4 - shift))) & 15
}

export function connectorsFor(shape: Shape, rot: Rotation): number {
  // Straight sections keep their axis; only bends need a new rotation.
  if (shape === 'h') return BASE_MASK.h
  if (shape === 'v') return BASE_MASK.v
  return rotateMask(BASE_MASK[shape], rot)
}

export function maskForCell(cell: CellState | undefined): number {
  if (!cell) return 0
  if (cell.station) return cell.station.mask
  if (cell.pipe) return connectorsFor(cell.pipe.shape, cell.pipe.rot)
  return 0
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H
}

export function sameCoord(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y
}

export function createBoard(levelIndex = 0): Board {
  const level = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.round(levelIndex)))]
  const cells: CellState[][] = Array.from({ length: GRID_H }, () =>
    Array.from({ length: GRID_W }, () => ({
      station: null,
      pipe: null,
    })),
  )

  for (const entry of level.cells) {
    const cell = cells[entry.y]?.[entry.x]
    if (!cell) continue
    cell.station = entry.station ? { ...entry.station } : null
    cell.pipe = entry.pipe
      ? {
          shape: entry.pipe.shape,
          rot: entry.pipe.rot,
          leak: entry.pipe.leak ?? null,
          fixed: null,
        }
      : null
  }

  return { level, cells }
}

function cloneCells(cells: CellState[][]): CellState[][] {
  return cells.map((row) =>
    row.map((cell) => ({
      station: cell.station ? { ...cell.station } : null,
      pipe: cell.pipe ? { ...cell.pipe } : null,
    })),
  )
}

export function isPlaceable(board: Board, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false
  return board.cells[y][x].station === null
}

export function placePipe(
  board: Board,
  x: number,
  y: number,
  shape: Shape,
  rot: Rotation,
): Board {
  if (!isPlaceable(board, x, y)) return board
  const before = board.cells[y][x].pipe
  const fixed = before ? (before.leak ?? before.fixed) : null
  const cells = cloneCells(board.cells)
  cells[y][x] = {
    station: null,
    pipe: {
      shape,
      rot: normalizeRot(rot),
      leak: null,
      fixed,
    },
  }
  return { level: board.level, cells }
}

export function rotatePipe(board: Board, x: number, y: number): Board {
  if (!inBounds(x, y)) return board
  const cell = board.cells[y][x]
  if (cell.station || !cell.pipe) return board
  const cells = cloneCells(board.cells)
  cells[y][x] = {
    station: null,
    pipe: {
      ...cell.pipe,
      rot: normalizeRot(cell.pipe.rot + 1),
    },
  }
  return { level: board.level, cells }
}

const DIRS: { bit: number; dx: number; dy: number }[] = [
  { bit: N, dx: 0, dy: -1 },
  { bit: E, dx: 1, dy: 0 },
  { bit: S, dx: 0, dy: 1 },
  { bit: W, dx: -1, dy: 0 },
]

function connected(board: Board, from: Coord, to: Coord): boolean {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) + Math.abs(dy) !== 1) return false
  const fromMask = maskForCell(board.cells[from.y]?.[from.x])
  const toMask = maskForCell(board.cells[to.y]?.[to.x])
  if (dx === 1) return (fromMask & E) !== 0 && (toMask & W) !== 0
  if (dx === -1) return (fromMask & W) !== 0 && (toMask & E) !== 0
  if (dy === 1) return (fromMask & S) !== 0 && (toMask & N) !== 0
  return (fromMask & N) !== 0 && (toMask & S) !== 0
}

/**
 * Find a simple source → features → model → metric path.
 * Leaks conduct, so the scene can animate flow up to the first spray.
 */
export function findPath(board: Board): Coord[] | null {
  const level = board.level
  const targets: Coord[] = [level.features, level.model, level.sink]
  const seen = new Set<string>()
  const route: Coord[] = []

  const walk = (current: Coord, targetIndex: number): boolean => {
    route.push(current)
    if (sameCoord(current, targets[targetIndex])) {
      targetIndex += 1
      if (targetIndex >= targets.length) return true
    }

    const key = `${current.x},${current.y}`
    seen.add(key)

    for (const dir of DIRS) {
      const next = { x: current.x + dir.dx, y: current.y + dir.dy }
      if (!inBounds(next.x, next.y)) continue
      const nextKey = `${next.x},${next.y}`
      if (seen.has(nextKey)) continue
      if (!connected(board, current, next)) continue
      if (walk(next, targetIndex)) return true
    }

    seen.delete(key)
    route.pop()
    return false
  }

  if (!walk(level.start, 0)) return null
  return route.map((cell) => ({ ...cell }))
}

export function firstLeakOnPath(
  board: Board,
  path: Coord[],
): { at: Coord; kind: LeakKind } | null {
  for (const coord of path) {
    const pipe = board.cells[coord.y]?.[coord.x]?.pipe
    if (pipe?.leak) return { at: { ...coord }, kind: pipe.leak }
  }
  return null
}

export function runOutcome(board: Board): FlowOutcome {
  const path = findPath(board)
  if (!path) return { path: null, leak: null, reason: 'path' }
  const leak = firstLeakOnPath(board, path)
  if (leak) return { path, leak, reason: 'leak' }
  return { path, leak: null, reason: 'clean' }
}

export function countLeaks(board: Board): number {
  return board.cells.flat().filter((cell) => cell.pipe?.leak).length
}

export function starsForLevel(timeLeftMs: number, runs: number): 1 | 2 | 3 {
  if (runs <= 2 && timeLeftMs >= 25_000) return 3
  if (runs <= 4 && timeLeftMs >= 8_000) return 2
  return 1
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

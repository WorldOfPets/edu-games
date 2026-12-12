import { describe, expect, it } from 'vitest'
import {
  E,
  LEVELS,
  N,
  S,
  W,
  connectorsFor,
  countLeaks,
  createBoard,
  findPath,
  firstLeakOnPath,
  isPlaceable,
  placePipe,
  rotateMask,
  rotatePipe,
  runOutcome,
  starsForLevel,
} from '../../src/arcade/ml-flow-pipe'

function solveLevelOne() {
  let board = createBoard(0)
  board = rotatePipe(board, 2, 0)
  board = placePipe(board, 1, 0, 'elbow', 1)
  board = placePipe(board, 3, 2, 'h', 0)
  return board
}

function solveLevelTwo() {
  let board = createBoard(1)
  board = placePipe(board, 1, 2, 'elbow', 0)
  board = placePipe(board, 3, 0, 'h', 0)
  board = rotatePipe(board, 4, 0)
  return board
}

function solveLevelThree() {
  let board = createBoard(2)
  board = placePipe(board, 1, 1, 'elbow', 3)
  board = placePipe(board, 1, 0, 'elbow', 1)
  board = placePipe(board, 3, 2, 'h', 0)
  return board
}

describe('ml flow pipe geometry', () => {
  it('rotates elbows clockwise through four connectors', () => {
    expect(connectorsFor('elbow', 0)).toBe(N | E)
    expect(connectorsFor('elbow', 1)).toBe(E | S)
    expect(connectorsFor('elbow', 2)).toBe(S | W)
    expect(connectorsFor('elbow', 3)).toBe(W | N)
    expect(connectorsFor('h', 1)).toBe(E | W)
    expect(connectorsFor('v', 3)).toBe(N | S)
  })

  it('wraps mask rotation in both directions', () => {
    expect(rotateMask(N, 1)).toBe(E)
    expect(rotateMask(N, 4)).toBe(N)
    expect(rotateMask(W, -1)).toBe(S)
  })

  it('exposes three 60 second levels', () => {
    expect(LEVELS).toHaveLength(3)
    expect(LEVELS.every((level) => level.seconds === 60)).toBe(true)
  })
})

describe('ml flow solving', () => {
  it('starts level one disconnected', () => {
    const board = createBoard(0)
    expect(runOutcome(board).reason).toBe('path')
    expect(findPath(board)).toBeNull()
    expect(countLeaks(board)).toBe(1)
  })

  it('solves level one with one rotation and two placements', () => {
    const board = solveLevelOne()
    const outcome = runOutcome(board)
    expect(outcome.reason).toBe('clean')
    expect(outcome.path?.length).toBe(10)
    expect(outcome.path?.[0]).toEqual({ x: 0, y: 1 })
    expect(outcome.path?.at(-1)).toEqual({ x: 5, y: 1 })
    expect(countLeaks(board)).toBe(0)
  })

  it('stops on the target leak before the metric', () => {
    let board = createBoard(0)
    board = rotatePipe(board, 2, 0)
    board = placePipe(board, 1, 0, 'elbow', 1)
    const outcome = runOutcome(board)
    expect(outcome.reason).toBe('leak')
    expect(outcome.leak?.kind).toBe('target')
    expect(outcome.leak?.at).toEqual({ x: 3, y: 2 })
    expect(firstLeakOnPath(board, outcome.path ?? [])?.kind).toBe('target')
  })

  it('solves level two around the duplicate split', () => {
    const board = solveLevelTwo()
    expect(runOutcome(board).reason).toBe('clean')
    expect(countLeaks(board)).toBe(0)
    expect(board.cells[0][3].pipe?.fixed).toBe('dupe')
  })

  it('solves level three with all three leaks sealed', () => {
    const board = solveLevelThree()
    expect(runOutcome(board).reason).toBe('clean')
    expect(board.cells[1][1].pipe?.fixed).toBe('target')
    expect(board.cells[0][1].pipe?.fixed).toBe('dupe')
    expect(board.cells[2][3].pipe?.fixed).toBe('contamination')
  })

  it('keeps station cells fixed', () => {
    const board = createBoard(1)
    expect(isPlaceable(board, 0, 1)).toBe(false)
    expect(isPlaceable(board, 2, 1)).toBe(false)
    expect(isPlaceable(board, 4, 1)).toBe(false)
    expect(isPlaceable(board, 5, 1)).toBe(false)
    expect(placePipe(board, 2, 1, 'h', 0)).toBe(board)
    expect(rotatePipe(board, 2, 1)).toBe(board)
  })

  it('can replace a clean pipe without losing its fix tag', () => {
    let board = solveLevelThree()
    board = placePipe(board, 1, 1, 'elbow', 2)
    expect(board.cells[1][1].pipe?.fixed).toBe('target')
    expect(board.cells[1][1].pipe?.leak).toBeNull()
  })
})

describe('ml flow stars', () => {
  it('gives three stars for a fast clean run', () => {
    expect(starsForLevel(40_000, 1)).toBe(3)
    expect(starsForLevel(40_000, 2)).toBe(3)
  })

  it('drops stars for repeated runs or low time', () => {
    expect(starsForLevel(40_000, 3)).toBe(2)
    expect(starsForLevel(12_000, 2)).toBe(2)
    expect(starsForLevel(4_000, 1)).toBe(1)
    expect(starsForLevel(40_000, 8)).toBe(1)
  })
})

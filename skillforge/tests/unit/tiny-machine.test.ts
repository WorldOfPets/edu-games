import { describe, expect, it } from 'vitest'
import type { GameLevel, ProgramBlock } from '../../src/games/tiny-machine/types'
import {
  TINY_TOTAL_LEVELS,
  tinyChapters,
  tinyLevels,
} from '../../src/games/tiny-machine/levels'
import {
  blockLabel,
  collectBlockTypes,
  countBlocks,
  createBlock,
  describeBlock,
  findBlock,
  initialFrame,
  insertBlock,
  moveBlockTo,
  removeBlock,
  reorderBlock,
  runProgram,
  scoreForSteps,
  starsForSteps,
  updateBlock,
} from '../../src/games/tiny-machine/engine'
import {
  TINY_STORAGE_KEY,
  createTinyProgress,
  getTinyChapterCompleted,
  getTinyChapterStars,
  getTinyCompletedCount,
  getTinyNextLevel,
  getTinyTotalStars,
  isTinyLevelUnlocked,
  mergeTinyProgress,
  parseTinyProgress,
  recordTinyRun,
  serializeTinyProgress,
} from '../../src/games/tiny-machine/progress'

function blockTypes(level: GameLevel): string[] {
  return collectBlockTypes(level.solution)
}

function customLevel(base: GameLevel, overrides: Partial<GameLevel>): GameLevel {
  return { ...base, ...overrides }
}

function move(id: string): ProgramBlock {
  return { id, type: 'move' }
}

function turnRight(id: string): ProgramBlock {
  return { id, type: 'turn', direction: 'right' }
}

describe('Tiny Machine levels', () => {
  it('has 12 levels in 3 chapters of 4, with a final boss', () => {
    expect(tinyLevels).toHaveLength(12)
    expect(TINY_TOTAL_LEVELS).toBe(12)
    expect(tinyChapters).toHaveLength(3)
    for (const chapter of [1, 2, 3] as const) {
      expect(tinyLevels.filter((level) => level.chapter === chapter)).toHaveLength(4)
    }
    expect(new Set(tinyLevels.map((level) => level.id)).size).toBe(12)
    expect(tinyLevels[11].chapter).toBe(3)
    expect(tinyLevels[11].title).toBe('Смена')
  })

  it('keeps rectangles, robots, goals and short briefs', () => {
    for (const level of tinyLevels) {
      const widths = new Set(level.world.rows.map((row) => row.length))
      expect(widths.size, `level ${level.id} rows must be rectangular`).toBe(1)
      expect(level.world.rows.length).toBeGreaterThan(2)
      const frame = initialFrame(level)
      expect(frame.robots.length, `level ${level.id} needs a robot`).toBeGreaterThan(0)
      expect(
        frame.docks.length > 0 || level.world.rows.some((row) => row.includes('o')),
        `level ${level.id} needs a goal`,
      ).toBe(true)
      expect(level.brief.trim().split(/\s+/).length).toBeLessThanOrEqual(60)
      expect(level.brief.length).toBeGreaterThan(35)
      expect(level.objective.length).toBeGreaterThan(8)
      expect(level.hint.length).toBeGreaterThan(15)
      expect(level.par).toBeGreaterThan(0)
      expect(level.maxSteps).toBeGreaterThan(level.par)
    }
  })

  it('unlocks its palette only as far as the reference solution needs', () => {
    for (const level of tinyLevels) {
      for (const type of blockTypes(level)) {
        expect(level.palette, `level ${level.id} uses ${type}`).toContain(type)
      }
    }
  })

  it('teaches one new mechanic in each level', () => {
    const mechanics = tinyLevels.map((level) => level.mechanic)
    expect(new Set(mechanics).size).toBe(12)
    expect(new Set(tinyLevels.flatMap((level) => level.newBlocks)).size).toBeGreaterThanOrEqual(8)
    expect(tinyLevels[0].newBlocks).toEqual(['move'])
    expect(tinyLevels[1].newBlocks).toEqual(['turn'])
    expect(tinyLevels[2].newBlocks).toEqual(['pick', 'drop'])
    expect(tinyLevels[4].newBlocks).toEqual(['repeat'])
    expect(tinyLevels[5].newBlocks).toEqual(['if'])
    expect(tinyLevels[6].newBlocks).toEqual(['set'])
    expect(tinyLevels[9].newBlocks).toEqual(['add'])
  })

  it('starts chapter 3 with parallel robots and shared memory', () => {
    const parallel = tinyLevels.filter((level) => initialFrame(level).robots.length === 2)
    expect(parallel.map((level) => level.id)).toEqual([9, 10, 11, 12])
    expect(blockTypes(tinyLevels[9])).toContain('add')
    expect(blockTypes(tinyLevels[11])).toContain('add')
    expect(tinyLevels[11].world.doors?.some((door) => door.opens.kind === 'plate')).toBe(true)
    expect(tinyLevels[11].world.doors?.some((door) => door.opens.kind === 'memory')).toBe(true)
  })

  it('is solvable at par on every level', () => {
    for (const level of tinyLevels) {
      const run = runProgram(level, level.solution)
      expect(run.status, `level ${level.id}: ${run.reason}`).toBe('win')
      expect(run.ticks, `level ${level.id} par`).toBe(level.par)
      expect(run.ticks).toBeLessThanOrEqual(level.maxSteps)
      expect(run.stars, `level ${level.id} stars`).toBe(3)
      expect(run.frames[run.frames.length - 1].tick).toBe(run.ticks)
      expect(run.blockCount).toBeGreaterThan(0)
    }
  })
})

describe('Tiny Machine VM', () => {
  const levelOne = tinyLevels[0]

  it('moves the robot one tile per tick', () => {
    const run = runProgram(levelOne, [move('a'), move('b'), move('c'), move('d')])
    expect(run.status).toBe('win')
    expect(run.ticks).toBe(4)
    expect(run.frames.map((frame) => frame.robots[0].x)).toEqual([1, 2, 3, 4, 5])
    expect(run.frames[run.frames.length - 1].events.some((event) => event.kind === 'win')).toBe(true)
  })

  it('turns without spending a movement tile', () => {
    const run = runProgram(levelOne, [turnRight('t')])
    expect(run.status).toBe('fail')
    expect(run.frames[1].robots[0]).toMatchObject({ x: 1, y: 2, dir: 1 })
  })

  it('fails visibly on a wall and keeps the last good position', () => {
    const run = runProgram(levelOne, [turnRight('t1'), turnRight('t2'), move('m')])
    expect(run.status).toBe('fail')
    expect(run.reason).toContain('стену')
    expect(run.failureBlockId).toBe('m')
    expect(run.frames[run.frames.length - 1].robots[0]).toMatchObject({ x: 1, y: 2 })
    expect(run.frames[run.frames.length - 1].events.at(-1)?.kind).toBe('bump')
    expect(run.stars).toBe(0)
  })

  it('fails when the program ends before the goal', () => {
    const run = runProgram(levelOne, [move('a')])
    expect(run.status).toBe('fail')
    expect(run.reason).toContain('закончилась')
    expect(run.ticks).toBe(1)
  })

  it('enforces the step limit', () => {
    const tight = customLevel(levelOne, { maxSteps: 3 })
    const run = runProgram(tight, [move('a'), move('b'), move('c'), move('d')])
    expect(run.status).toBe('fail')
    expect(run.reason).toContain('не уложилась')
    expect(run.ticks).toBe(3)
  })

  it('repeats a body exactly the requested number of times', () => {
    const program: ProgramBlock[] = [
      { id: 'r', type: 'repeat', count: 4, body: [move('m')] },
    ]
    const run = runProgram(levelOne, program)
    expect(run.status).toBe('win')
    expect(run.ticks).toBe(4)
    expect(run.frames.filter((frame) => frame.active.length > 0)).toHaveLength(4)
  })

  it('evaluates wallAhead and the else branch inside a loop', () => {
    const levelTwo = tinyLevels[1]
    const run = runProgram(levelTwo, [
      {
        id: 'r',
        type: 'repeat',
        count: 10,
        body: [
          {
            id: 'cond',
            type: 'if',
            condition: 'wallAhead',
            slot: 0,
            value: 0,
            body: [turnRight('t')],
            elseBody: [move('m')],
          },
        ],
      },
    ])
    expect(run.status).toBe('win')
    expect(run.ticks).toBe(10)
    expect(run.frames.some((frame) => frame.events.some((event) => event.kind === 'turn'))).toBe(
      true,
    )
    expect(run.frames.filter((frame) => frame.events.some((event) => event.kind === 'move'))).toHaveLength(8)
  })

  it('evaluates the carrying condition', () => {
    const levelNine = tinyLevels[8]
    const program: ProgramBlock[] = [
      turnRight('t'),
      move('m1'),
      { id: 'p', type: 'pick' },
      {
        id: 'cond',
        type: 'if',
        condition: 'carrying',
        slot: 0,
        value: 0,
        body: [move('m2'), move('m3'), { id: 'd', type: 'drop' }],
        elseBody: [],
      },
    ]
    const run = runProgram(levelNine, program)
    expect(run.status).toBe('win')
    expect(run.ticks).toBe(6)
  })

  it('opens a timer door only after its tick', () => {
    const timerLevel = tinyLevels[3]
    const withoutWait = runProgram(timerLevel, [
      ...Array.from({ length: 3 }, (_, index) => move(`m${index}`)),
    ])
    expect(withoutWait.status).toBe('fail')
    expect(withoutWait.reason).toContain('дверь')
    const run = runProgram(timerLevel, timerLevel.solution)
    expect(run.status).toBe('win')
    expect(run.frames[4].doors[0].open).toBe(true)
    expect(run.frames[3].doors[0].open).toBe(false)
  })

  it('opens a memory door with a code and blocks it without one', () => {
    const codeLevel = tinyLevels[6]
    const withoutCode = runProgram(codeLevel, [
      ...Array.from({ length: 3 }, (_, index) => move(`m${index}`)),
    ])
    expect(withoutCode.status).toBe('fail')
    expect(withoutCode.reason).toContain('дверь')
    const run = runProgram(codeLevel, codeLevel.solution)
    expect(run.status).toBe('win')
    expect(run.frames[1].memory[0]).toBe(4)
    expect(run.frames[1].doors[0].open).toBe(true)
  })

  it('adds two robots to shared memory and opens shared doors', () => {
    const sharedLevel = tinyLevels[9]
    const run = runProgram(sharedLevel, sharedLevel.solution)
    expect(run.status).toBe('win')
    const final = run.frames[run.frames.length - 1]
    expect(final.memory[0]).toBe(2)
    expect(final.robots).toHaveLength(2)
    expect(final.doors.every((door) => door.open)).toBe(true)
  })

  it('pushes a crate onto a plate and opens a plate door', () => {
    const crateLevel = tinyLevels[10]
    const initial = initialFrame(crateLevel)
    expect(initial.crates).toHaveLength(2)
    const run = runProgram(crateLevel, crateLevel.solution)
    expect(run.status).toBe('win')
    const final = run.frames[run.frames.length - 1]
    expect(final.crates.map((crate) => `${crate.x},${crate.y}`)).toEqual(['5,1', '11,1'])
    expect(final.plates.every((plate) => plate.pressed)).toBe(true)
    expect(final.doors.every((door) => door.open)).toBe(true)
    expect(final.plates).toHaveLength(2)
  })

  it('solves the boss with crates, shared memory and two docks', () => {
    const boss = tinyLevels[11]
    const run = runProgram(boss, boss.solution)
    expect(run.status).toBe('win')
    expect(run.ticks).toBe(18)
    const final = run.frames[run.frames.length - 1]
    expect(final.docks).toHaveLength(2)
    expect(final.docks.every((dock) => dock.filled)).toBe(true)
    expect(final.memory[0]).toBe(2)
    expect(final.plates.every((plate) => plate.pressed)).toBe(true)
  })

  it('detects two robots trying to enter the same tile', () => {
    const twoRobots = tinyLevels[8]
    const collision = customLevel(twoRobots, {
      world: { rows: ['#######', '#..AB..#', '#######'], goal: 'pads' },
    })
    const run = runProgram(collision, [move('m')])
    expect(run.status).toBe('fail')
    expect(run.reason).toContain('столкнулись')
    expect(run.frames[run.frames.length - 1].robots[0]).toMatchObject({ x: 3, y: 1 })
  })

  it('is deterministic', () => {
    const boss = tinyLevels[11]
    const first = runProgram(boss, boss.solution)
    const second = runProgram(boss, boss.solution)
    expect(first).toEqual(second)
  })

  it('scores stars by efficiency', () => {
    expect(starsForSteps(levelOne, 4)).toBe(3)
    expect(starsForSteps(levelOne, 5)).toBe(2)
    expect(starsForSteps(levelOne, 6)).toBe(2)
    expect(starsForSteps(levelOne, 7)).toBe(1)
    expect(scoreForSteps(levelOne, 4)).toBe(100)
    expect(scoreForSteps(levelOne, 5)).toBeLessThan(100)
    expect(scoreForSteps(levelOne, 40)).toBe(30)
  })

  it('exposes a readable initial frame', () => {
    const boss = tinyLevels[11]
    const frame = initialFrame(boss)
    expect(frame.tick).toBe(0)
    expect(frame.memory).toEqual([0, 0])
    expect(frame.doors).toHaveLength(4)
    expect(frame.doors.every((door) => !door.open)).toBe(true)
    expect(frame.plates).toHaveLength(2)
    expect(frame.active).toEqual([])
  })
})

describe('Tiny Machine program helpers', () => {
  it('inserts, reorders and removes blocks', () => {
    let program: ProgramBlock[] = []
    program = insertBlock(program, 'root', move('a'))
    program = insertBlock(program, 'root', move('b'))
    program = insertBlock(program, 'root', move('c'))
    expect(program.map((block) => block.id)).toEqual(['a', 'b', 'c'])
    program = reorderBlock(program, 'c', 'up')
    expect(program.map((block) => block.id)).toEqual(['a', 'c', 'b'])
    program = removeBlock(program, 'c')
    expect(program.map((block) => block.id)).toEqual(['a', 'b'])
    expect(findBlock(program, 'b')?.type).toBe('move')
    expect(findBlock(program, 'zzz')).toBeNull()
  })

  it('supports nested repeat and if bodies', () => {
    const repeat = createBlock('repeat')
    let program: ProgramBlock[] = [repeat]
    program = insertBlock(program, `${repeat.id}:body`, move('inside'))
    const condition = createBlock('if')
    program = insertBlock(program, `${repeat.id}:body`, condition)
    program = insertBlock(program, `${condition.id}:then`, turnRight('then-move'))
    program = insertBlock(program, `${condition.id}:else`, move('else-move'))
    expect(countBlocks(program)).toBe(5)
    expect(findBlock(program, 'then-move')?.type).toBe('turn')
    expect(findBlock(program, 'else-move')?.type).toBe('move')

    const movedOut = moveBlockTo(program, 'inside', 'root')
    expect(findBlock(movedOut, 'inside')).not.toBeNull()
    expect(movedOut.filter((block) => block.id === 'inside')).toHaveLength(1)
    expect(movedOut.some((block) => block.id === repeat.id)).toBe(true)
  })

  it('refuses to move a container into its own body', () => {
    const repeat = createBlock('repeat')
    const program = insertBlock([], 'root', repeat)
    const next = moveBlockTo(program, repeat.id, `${repeat.id}:body`)
    expect(next).toBe(program)
  })

  it('updates parameters immutably', () => {
    const repeat = createBlock('repeat')
    const program = [repeat]
    const next = updateBlock(program, repeat.id, (block) =>
      block.type === 'repeat' ? { ...block, count: 7 } : block,
    )
    expect(findBlock(next, repeat.id)).toMatchObject({ count: 7 })
    expect(findBlock(program, repeat.id)).toMatchObject({ count: 3 })
  })

  it('labels blocks in Russian', () => {
    expect(blockLabel('move')).toBe('Шаг')
    expect(blockLabel('repeat')).toBe('Повторить')
    expect(describeBlock(move('m'))).toBe('Шаг вперёд')
    expect(describeBlock(turnRight('t'))).toBe('Поворот направо')
    expect(
      describeBlock({ id: 'r', type: 'repeat', count: 3, body: [] }),
    ).toBe('Повторить 3 раза')
    expect(
      describeBlock({ id: 'r1', type: 'repeat', count: 5, body: [] }),
    ).toBe('Повторить 5 раз')
  })
})

describe('Tiny Machine progress', () => {
  function completedLevel(progress: ReturnType<typeof createTinyProgress>, levelId: number) {
    return recordTinyRun(progress, levelId, {
      won: true,
      stars: 3,
      score: 100,
      steps: tinyLevels[levelId - 1].par,
    })
  }

  it('starts with level 1 open and everything else locked', () => {
    const progress = createTinyProgress()
    expect(progress.schemaVersion).toBe(1)
    expect(progress.app).toBe('skillforge')
    expect(TINY_STORAGE_KEY).toBe('skillforge.tiny-machine.v1')
    expect(isTinyLevelUnlocked(progress, 1)).toBe(true)
    expect(isTinyLevelUnlocked(progress, 2)).toBe(false)
    expect(getTinyCompletedCount(progress)).toBe(0)
    expect(getTinyTotalStars(progress)).toBe(0)
    expect(getTinyNextLevel(progress)).toBe(1)
  })

  it('records a win, unlocks the next level and keeps best results', () => {
    let progress = createTinyProgress()
    progress = recordTinyRun(progress, 1, { won: true, stars: 2, score: 80, steps: 6 })
    expect(progress.games['tiny-machine'].levels['1']).toMatchObject({
      status: 'completed',
      stars: 2,
      bestScore: 80,
      bestSteps: 6,
      attempts: 1,
    })
    expect(isTinyLevelUnlocked(progress, 2)).toBe(true)
    expect(getTinyNextLevel(progress)).toBe(2)

    progress = recordTinyRun(progress, 1, { won: true, stars: 3, score: 100, steps: 4 })
    expect(progress.games['tiny-machine'].levels['1']).toMatchObject({
      stars: 3,
      bestScore: 100,
      bestSteps: 4,
      attempts: 2,
    })

    progress = recordTinyRun(progress, 1, { won: true, stars: 1, score: 40, steps: 9 })
    expect(progress.games['tiny-machine'].levels['1']).toMatchObject({
      stars: 3,
      bestScore: 100,
      bestSteps: 4,
      attempts: 3,
    })
  })

  it('stores failed attempts without stars or unlock', () => {
    let progress = createTinyProgress()
    progress = recordTinyRun(progress, 1, { won: false, stars: 0, score: 0, steps: null })
    expect(progress.games['tiny-machine'].levels['1']).toMatchObject({
      status: 'unlocked',
      stars: 0,
      bestScore: 0,
      bestSteps: null,
      attempts: 1,
    })
    expect(isTinyLevelUnlocked(progress, 2)).toBe(false)
    expect(getTinyCompletedCount(progress)).toBe(0)
    expect(progress.games['tiny-machine'].achievements).toEqual([])
  })

  it('ignores runs on locked or unknown levels', () => {
    const progress = createTinyProgress()
    expect(recordTinyRun(progress, 2, { won: false, stars: 0, score: 0, steps: null })).toBe(progress)
    expect(recordTinyRun(progress, 0, { won: false, stars: 0, score: 0, steps: null })).toBe(progress)
    expect(recordTinyRun(progress, 99, { won: false, stars: 0, score: 0, steps: null })).toBe(progress)
  })

  it('unlocks achievements and chapter totals', () => {
    let progress = createTinyProgress()
    for (let levelId = 1; levelId <= 12; levelId += 1) {
      progress = completedLevel(progress, levelId)
    }
    expect(getTinyCompletedCount(progress)).toBe(12)
    expect(getTinyTotalStars(progress)).toBe(36)
    expect(getTinyChapterCompleted(progress, 1)).toBe(4)
    expect(getTinyChapterStars(progress, 3)).toBe(12)
    expect(progress.games['tiny-machine'].achievements).toEqual(
      expect.arrayContaining([
        'first-shift',
        'floor-team',
        'logic-ready',
        'two-robots',
        'shift-master',
        'three-star-shift',
        'perfect-boss',
      ]),
    )
  })

  it('exports and parses its own JSON', () => {
    let progress = createTinyProgress()
    progress = completedLevel(progress, 1)
    const text = serializeTinyProgress(progress)
    const data = JSON.parse(text) as {
      schemaVersion: number
      app: string
      games: Record<string, unknown>
    }
    expect(data.schemaVersion).toBe(1)
    expect(data.app).toBe('skillforge')
    expect(data.games['tiny-machine']).toBeDefined()
    const parsed = parseTinyProgress(text)
    expect(parsed.games['tiny-machine'].levels['1']).toEqual(
      progress.games['tiny-machine'].levels['1'],
    )
    expect(parsed.games['tiny-machine'].achievements).toContain('first-shift')
  })

  it('accepts a BOM-prefixed export', () => {
    let progress = createTinyProgress()
    progress = completedLevel(progress, 1)
    const parsed = parseTinyProgress(`\uFEFF${serializeTinyProgress(progress)}`)
    expect(parsed.games['tiny-machine'].levels['1'].stars).toBe(3)
  })

  it('merges without losing stars, steps or achievements', () => {
    let current = createTinyProgress()
    current = recordTinyRun(current, 1, { won: true, stars: 3, score: 100, steps: 4 })
    current = recordTinyRun(current, 1, { won: true, stars: 2, score: 80, steps: 7 })

    let incoming = createTinyProgress()
    incoming = recordTinyRun(incoming, 1, { won: true, stars: 2, score: 80, steps: 5 })
    incoming = recordTinyRun(incoming, 2, { won: true, stars: 3, score: 92, steps: 10 })
    incoming.games['tiny-machine'].achievements = ['first-shift', 'manual-badge']

    const merged = mergeTinyProgress(current, incoming)
    expect(merged.games['tiny-machine'].levels['1']).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      bestSteps: 4,
      attempts: 2,
    })
    expect(merged.games['tiny-machine'].levels['2']).toMatchObject({
      status: 'completed',
      stars: 3,
      bestSteps: 10,
    })
    expect(merged.games['tiny-machine'].achievements).toEqual(
      expect.arrayContaining(['first-shift', 'manual-badge']),
    )
  })

  it('rejects broken JSON and broken schema', () => {
    expect(() => parseTinyProgress('not json')).toThrow('JSON')
    const valid = JSON.parse(serializeTinyProgress(createTinyProgress())) as Record<
      string,
      unknown
    >
    expect(() => parseTinyProgress(JSON.stringify({ ...valid, schemaVersion: 2 }))).toThrow(
      'версия',
    )
    expect(() => parseTinyProgress(JSON.stringify({ ...valid, app: 'other' }))).toThrow(
      'SkillForge',
    )
    expect(() => parseTinyProgress(JSON.stringify({ ...valid, games: {} }))).toThrow(
      'Tiny Machine',
    )
    expect(() =>
      parseTinyProgress(JSON.stringify({ ...valid, games: { 'tiny-machine': {} } })),
    ).toThrow('levels')
  })

  it('validates level values on import', () => {
    const valid = JSON.parse(serializeTinyProgress(createTinyProgress())) as {
      games: Record<string, { levels: Record<string, unknown> }>
    }
    const baseLevel = {
      status: 'completed',
      stars: 3,
      bestScore: 100,
      bestSteps: 4,
      attempts: 1,
      completedAt: null,
    }
    const withLevel = (level: Record<string, unknown>, key = '1') => {
      const next = JSON.parse(JSON.stringify(valid)) as typeof valid
      next.games['tiny-machine'].levels[key] = level
      return JSON.stringify(next)
    }

    expect(() => parseTinyProgress(withLevel({ ...baseLevel, stars: 4 }))).toThrow('звёзды')
    expect(() => parseTinyProgress(withLevel({ ...baseLevel, bestScore: 101 }))).toThrow('score')
    expect(() => parseTinyProgress(withLevel({ ...baseLevel, attempts: -1 }))).toThrow('attempts')
    expect(() => parseTinyProgress(withLevel({ ...baseLevel, bestSteps: 0 }))).toThrow('bestSteps')
    expect(() => parseTinyProgress(withLevel(baseLevel, '13'))).toThrow('уровень')
  })
})

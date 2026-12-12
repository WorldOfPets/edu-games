import { describe, expect, it } from 'vitest'
import type { Circuit, GateType, Wire } from '../../src/games/logic-gate-lab/types'
import {
  GATE_SPECS,
  LOGIC_CHAPTERS,
  LOGIC_TOTAL_LEVELS,
  buildReferenceCircuit,
  isGateType,
  logicGateLevels,
} from '../../src/games/logic-gate-lab/levels'
import {
  evaluateCircuit,
  evaluateGate,
  gateArity,
  runCircuit,
  scoreCircuit,
  starsForGateCount,
} from '../../src/games/logic-gate-lab/engine'
import {
  ACHIEVEMENTS,
  LOGIC_STORAGE_KEY,
  createLogicProgress,
  getLogicChapterStars,
  getLogicCompletedCount,
  getLogicLevelProgress,
  getLogicNextLevel,
  getLogicTotalStars,
  isLogicLevelUnlocked,
  mergeLogicProgress,
  parseLogicProgress,
  recordLogicCompletion,
  serializeLogicProgress,
} from '../../src/games/logic-gate-lab/progress'

const boss = logicGateLevels[11]

function gateCircuit(type: GateType): Circuit {
  const arity = GATE_SPECS[type].arity
  const wires: Wire[] = [
    {
      id: 'in-0',
      from: { kind: 'switch', index: 0 },
      to: { kind: 'gate', id: 'g', port: 'in', index: 0 },
    },
    {
      id: 'out',
      from: { kind: 'gate', id: 'g', port: 'out' },
      to: { kind: 'lamp', index: 0 },
    },
  ]
  if (arity === 2) {
    wires.push({
      id: 'in-1',
      from: { kind: 'switch', index: 1 },
      to: { kind: 'gate', id: 'g', port: 'in', index: 1 },
    })
  }
  return {
    gates: [{ id: 'g', type, x: 0, y: 0 }],
    wires,
  }
}

function invalidProgress(mutator: (value: Record<string, unknown>) => void): string {
  const base = JSON.parse(serializeLogicProgress(createLogicProgress())) as Record<string, unknown>
  mutator(base)
  return JSON.stringify(base)
}

describe('Logic Gate Lab levels', () => {
  it('has 12 levels, three chapters and four levels each', () => {
    expect(logicGateLevels).toHaveLength(12)
    expect(LOGIC_TOTAL_LEVELS).toBe(12)
    expect(LOGIC_CHAPTERS).toHaveLength(3)
    for (const chapter of LOGIC_CHAPTERS) {
      expect(logicGateLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(logicGateLevels.map((level) => level.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
    expect(logicGateLevels[11]?.chapter).toBe(3)
  })

  it('keeps content brief and each level has one concrete goal', () => {
    for (const level of logicGateLevels) {
      expect(level.brief.trim().split(/\s+/).length).toBeLessThanOrEqual(60)
      expect(level.objective.length).toBeGreaterThan(12)
      expect(level.hint.length).toBeGreaterThan(20)
      expect(level.concept.length).toBeGreaterThan(10)
      expect(level.goal.length).toBeGreaterThan(3)
      expect(level.parGates).toBeGreaterThan(0)
      expect(level.limitGates).toBeGreaterThanOrEqual(level.parGates)
      expect(level.limitGates).toBeLessThanOrEqual(20)
    }
  })

  it('has valid gate palettes and reference circuits within the palette', () => {
    expect(isGateType('NAND')).toBe(true)
    expect(isGateType('toString')).toBe(false)
    for (const level of logicGateLevels) {
      expect(level.palette.length).toBeGreaterThan(0)
      expect(new Set(level.palette).size).toBe(level.palette.length)
      for (const type of level.palette) {
        expect(isGateType(type)).toBe(true)
        expect(GATE_SPECS[type].arity).toBeGreaterThanOrEqual(1)
      }
      for (const gate of level.reference.gates) {
        expect(level.palette).toContain(gate.type)
        expect(gate.inputs).toHaveLength(GATE_SPECS[gate.type].arity)
      }
    }
  })

  it.each(logicGateLevels.map((level) => [level.id, level.title] as const))(
    'level %i (%s) has a complete truth table and a valid reference',
    (levelId) => {
      const level = logicGateLevels.find((candidate) => candidate.id === levelId)
      expect(level).toBeDefined()
      if (!level) return

      const rowCount = 2 ** level.inputs.length
      expect(level.target).toHaveLength(rowCount)
      const seen = new Set<string>()
      for (const row of level.target) {
        expect(row.inputs).toHaveLength(level.inputs.length)
        expect(row.expected).toHaveLength(level.outputs.length)
        for (const value of [...row.inputs, ...row.expected]) {
          expect(typeof value).toBe('boolean')
        }
        seen.add(row.inputs.map((value) => (value ? '1' : '0')).join(''))
      }
      expect(seen.size).toBe(rowCount)

      const reference = buildReferenceCircuit(level)
      expect(level.reference.gates.length).toBeLessThanOrEqual(level.parGates)
      expect(level.reference.gates.length).toBeLessThanOrEqual(level.limitGates)
      const run = runCircuit(level, reference)
      expect(run.error).toBeNull()
      expect(run.passed).toBe(true)
      expect(run.firstFailIndex).toBe(-1)
      expect(run.gateCount).toBe(level.reference.gates.length)
    },
  )
})

describe('Logic Gate Lab engine', () => {
  it('evaluates every gate type correctly', () => {
    expect(gateArity('NOT')).toBe(1)
    expect(gateArity('NAND')).toBe(2)
    expect(gateArity('AND')).toBe(2)
    expect(gateArity('OR')).toBe(2)
    expect(gateArity('XOR')).toBe(2)

    const cases: Array<[boolean, boolean, boolean, boolean, boolean]> = [
      [false, false, true, false, false],
      [false, true, true, false, true],
      [true, false, false, false, true],
      [true, true, false, true, true],
    ]
    for (const [a, b, not, and, or] of cases) {
      expect(evaluateGate('NOT', [a])).toBe(not)
      expect(evaluateGate('AND', [a, b])).toBe(and)
      expect(evaluateGate('OR', [a, b])).toBe(or)
      expect(evaluateGate('XOR', [a, b])).toBe(a !== b)
      expect(evaluateGate('NAND', [a, b])).toBe(!(a && b))
    }
  })

  it('evaluates a circuit graph with fan-out and lamps', () => {
    const circuit: Circuit = {
      gates: [
        { id: 'not-a', type: 'NOT', x: 0, y: 0 },
        { id: 'not-b', type: 'NOT', x: 1, y: 0 },
      ],
      wires: [
        {
          id: 'a-1',
          from: { kind: 'switch', index: 0 },
          to: { kind: 'gate', id: 'not-a', port: 'in', index: 0 },
        },
        {
          id: 'a-2',
          from: { kind: 'switch', index: 0 },
          to: { kind: 'gate', id: 'not-b', port: 'in', index: 0 },
        },
        {
          id: 'lamp-0',
          from: { kind: 'gate', id: 'not-a', port: 'out' },
          to: { kind: 'lamp', index: 0 },
        },
        {
          id: 'lamp-1',
          from: { kind: 'gate', id: 'not-b', port: 'out' },
          to: { kind: 'lamp', index: 1 },
        },
      ],
    }

    const result = evaluateCircuit(boss, circuit, [true, false, false, false])
    expect(result.error).toBeNull()
    expect(result.outputs).toEqual([false, false])
    expect(result.gateValues).toEqual({ 'not-a': false, 'not-b': false })
    expect(Object.keys(result.wireValues)).toHaveLength(4)
    expect(result.wireValues['a-1']).toBe(true)
    expect(result.wireValues['lamp-0']).toBe(false)
  })

  it('treats an unconnected gate input and lamp as no signal', () => {
    const circuit = gateCircuit('AND')
    circuit.wires = circuit.wires.filter((wire) => wire.id !== 'out')
    const result = evaluateCircuit(boss, circuit, [true, true, false, false])
    expect(result.outputs).toEqual([null, null])
    expect(result.gateValues.g).toBe(true)
  })

  it('detects cycles and refuses to produce a row', () => {
    const circuit: Circuit = {
      gates: [
        { id: 'a', type: 'NOT', x: 0, y: 0 },
        { id: 'b', type: 'NOT', x: 1, y: 0 },
      ],
      wires: [
        {
          id: 'a-in',
          from: { kind: 'gate', id: 'b', port: 'out' },
          to: { kind: 'gate', id: 'a', port: 'in', index: 0 },
        },
        {
          id: 'b-in',
          from: { kind: 'gate', id: 'a', port: 'out' },
          to: { kind: 'gate', id: 'b', port: 'in', index: 0 },
        },
        {
          id: 'lamp',
          from: { kind: 'gate', id: 'a', port: 'out' },
          to: { kind: 'lamp', index: 0 },
        },
      ],
    }

    const result = evaluateCircuit(boss, circuit, [false, false, false, false])
    expect(result.error).toBe('cycle')
    expect(result.outputs).toEqual([null, null])
    const run = runCircuit(boss, circuit)
    expect(run.passed).toBe(false)
    expect(run.error).toContain('Петля')
    expect(run.rows).toHaveLength(0)
  })

  it('checks the whole truth table and points at the failing row', () => {
    const level = logicGateLevels[0]
    expect(level).toBeDefined()
    if (!level) return

    const reference = buildReferenceCircuit(level)
    expect(runCircuit(level, reference).passed).toBe(true)

    const broken: Circuit = {
      ...reference,
      wires: reference.wires.filter((wire) => wire.to.kind !== 'lamp'),
    }
    const failed = runCircuit(level, broken)
    expect(failed.passed).toBe(false)
    expect(failed.firstFailIndex).toBeGreaterThanOrEqual(0)
    expect(failed.rows.length).toBe(level.target.length)
    expect(failed.rows[failed.firstFailIndex]?.failedOutputs).toContain(0)
    expect(failed.rows[failed.firstFailIndex]?.outputs[0]).toBeNull()
  })

  it('does not let a circuit exceed the stand gate limit', () => {
    const level = logicGateLevels[0]
    expect(level).toBeDefined()
    if (!level) return
    const circuit: Circuit = {
      gates: Array.from({ length: level.limitGates + 1 }, (_, index) => ({
        id: `g${index}`,
        type: 'NAND' as const,
        x: index % 4,
        y: Math.floor(index / 4),
      })),
      wires: [],
    }
    const run = runCircuit(level, circuit)
    expect(run.passed).toBe(false)
    expect(run.error).toContain('максимум')
  })

  it('scores gate count and efficiency stars', () => {
    expect(starsForGateCount(0, 5)).toBe(0)
    expect(starsForGateCount(5, 5)).toBe(3)
    expect(starsForGateCount(6, 5)).toBe(2)
    expect(starsForGateCount(7, 5)).toBe(2)
    expect(starsForGateCount(8, 5)).toBe(1)
    expect(scoreCircuit(5, 5, 1)).toEqual({ stars: 3, score: 100 })
    expect(scoreCircuit(7, 5, 1)).toEqual({ stars: 2, score: 84 })
    expect(scoreCircuit(7, 5, 2)).toEqual({ stars: 2, score: 81 })
    expect(scoreCircuit(8, 5, 4)).toEqual({ stars: 1, score: 67 })
    expect(scoreCircuit(20, 5, 1).score).toBe(30)
  })
})

describe('Logic Gate Lab progress', () => {
  it('starts with only level 1 unlocked', () => {
    const progress = createLogicProgress()
    expect(LOGIC_STORAGE_KEY).toBe('skillforge.logic-gate-lab.v1')
    expect(isLogicLevelUnlocked(progress, 1)).toBe(true)
    expect(isLogicLevelUnlocked(progress, 2)).toBe(false)
    expect(getLogicLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getLogicLevelProgress(progress, 2).status).toBe('locked')
    expect(getLogicCompletedCount(progress)).toBe(0)
    expect(getLogicNextLevel(progress)).toBe(1)
  })

  it('records completions, keeps the best result and unlocks the next level', () => {
    let progress = createLogicProgress()
    progress = recordLogicCompletion(progress, 1, 2, 80, 5)
    expect(getLogicLevelProgress(progress, 1).status).toBe('completed')
    expect(getLogicLevelProgress(progress, 1).stars).toBe(2)
    expect(getLogicLevelProgress(progress, 1).bestScore).toBe(80)
    expect(getLogicLevelProgress(progress, 1).bestGates).toBe(5)
    expect(getLogicLevelProgress(progress, 1).attempts).toBe(1)
    expect(isLogicLevelUnlocked(progress, 2)).toBe(true)
    expect(getLogicTotalStars(progress)).toBe(2)
    expect(getLogicNextLevel(progress)).toBe(2)

    progress = recordLogicCompletion(progress, 1, 3, 90, 3)
    expect(getLogicLevelProgress(progress, 1).stars).toBe(3)
    expect(getLogicLevelProgress(progress, 1).bestScore).toBe(90)
    expect(getLogicLevelProgress(progress, 1).bestGates).toBe(3)
    expect(getLogicLevelProgress(progress, 1).attempts).toBe(2)

    progress = recordLogicCompletion(progress, 1, 1, 70, 2)
    expect(getLogicLevelProgress(progress, 1).stars).toBe(3)
    expect(getLogicLevelProgress(progress, 1).bestScore).toBe(90)
    expect(getLogicLevelProgress(progress, 1).bestGates).toBe(2)
    expect(getLogicLevelProgress(progress, 1).attempts).toBe(3)
  })

  it('adds achievements, including the perfect campaign', () => {
    let progress = createLogicProgress()
    progress = recordLogicCompletion(progress, 1, 3, 100, 1)
    expect(progress.games['logic-gate-lab'].achievements).toContain('first-light')
    expect(progress.games['logic-gate-lab'].achievements).toContain('nand-whisperer')

    for (let id = 1; id <= LOGIC_TOTAL_LEVELS; id += 1) {
      progress = recordLogicCompletion(progress, id, 3, 100, 1)
    }
    expect(getLogicCompletedCount(progress)).toBe(12)
    expect(getLogicTotalStars(progress)).toBe(36)
    expect(getLogicChapterStars(progress, 1)).toBe(12)
    expect(getLogicChapterStars(progress, 3)).toBe(12)
    expect(progress.games['logic-gate-lab'].achievements).toHaveLength(ACHIEVEMENTS.length)
    expect(progress.games['logic-gate-lab'].achievements).toContain('perfect')
  })

  it('serializes, parses and tolerates a BOM', () => {
    let progress = createLogicProgress()
    progress = recordLogicCompletion(progress, 1, 3, 100, 1)
    progress = recordLogicCompletion(progress, 2, 2, 84, 6)

    const text = serializeLogicProgress(progress)
    expect(text.startsWith('\uFEFF')).toBe(false)

    const parsed = parseLogicProgress(text)
    expect(getLogicLevelProgress(parsed, 1).stars).toBe(3)
    expect(getLogicLevelProgress(parsed, 2).bestGates).toBe(6)
    expect(parsed.games['logic-gate-lab'].achievements).toContain('first-light')

    const withBom = parseLogicProgress(`\uFEFF${text}`)
    expect(getLogicTotalStars(withBom)).toBe(5)
  })

  it('rejects invalid schema, JSON and level values', () => {
    expect(() => parseLogicProgress('{oops')).toThrow('JSON')
    expect(() =>
      parseLogicProgress(invalidProgress((value) => {
        value.schemaVersion = 2
      })),
    ).toThrow('версия')
    expect(() =>
      parseLogicProgress(invalidProgress((value) => {
        value.app = 'another-app'
      })),
    ).toThrow('SkillForge')
    expect(() =>
      parseLogicProgress(invalidProgress((value) => {
        value.games = {}
      })),
    ).toThrow('Logic Gate Lab')
    expect(() =>
      parseLogicProgress(invalidProgress((value) => {
        const games = value.games as Record<string, Record<string, unknown>>
        games['logic-gate-lab'] = { ...games['logic-gate-lab'], levels: { 99: { stars: 1 } } }
      })),
    ).toThrow('Неизвестный уровень')
    expect(() =>
      parseLogicProgress(invalidProgress((value) => {
        const games = value.games as Record<string, Record<string, unknown>>
        games['logic-gate-lab'] = {
          ...games['logic-gate-lab'],
          levels: {
            1: {
              status: 'completed',
              stars: 9,
              bestScore: 100,
              bestGates: 1,
              attempts: 1,
              completedAt: null,
            },
          },
        }
      })),
    ).toThrow('звёзды')
    expect(() =>
      parseLogicProgress(invalidProgress((value) => {
        const games = value.games as Record<string, Record<string, unknown>>
        games['logic-gate-lab'] = {
          ...games['logic-gate-lab'],
          levels: {
            1: {
              status: 'completed',
              stars: 3,
              bestScore: 100,
              bestGates: 99,
              attempts: 1,
              completedAt: null,
            },
          },
        }
      })),
    ).toThrow('вентилей')
  })

  it('merges imported progress without losing the better result', () => {
    let current = createLogicProgress()
    current = recordLogicCompletion(current, 1, 3, 90, 3)

    let incoming = createLogicProgress()
    incoming = recordLogicCompletion(incoming, 1, 2, 100, 5)
    incoming = recordLogicCompletion(incoming, 2, 3, 100, 4)

    const merged = mergeLogicProgress(current, incoming)
    expect(getLogicLevelProgress(merged, 1).stars).toBe(3)
    expect(getLogicLevelProgress(merged, 1).bestScore).toBe(100)
    expect(getLogicLevelProgress(merged, 1).bestGates).toBe(3)
    expect(getLogicLevelProgress(merged, 1).attempts).toBe(1)
    expect(getLogicLevelProgress(merged, 2).status).toBe('completed')
    expect(getLogicTotalStars(merged)).toBe(6)
    expect(merged.games['logic-gate-lab'].achievements).toContain('first-light')
  })
})

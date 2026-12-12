import { describe, expect, it } from 'vitest'
import type {
  Build,
  EventResponses,
  RunOutcome,
} from '../../src/games/flow-factory/types'
import {
  FF_CHAPTERS,
  FF_TOTAL_LEVELS,
  flowFactoryLevels,
} from '../../src/games/flow-factory/levels'
import {
  FLOW_TICK_COUNT,
  estimateCost,
  isBuildComplete,
  previewLine,
  simulateLevel,
  starsForScore,
} from '../../src/games/flow-factory/engine'
import {
  createFlowProgress,
  getFlowChapterCompleted,
  getFlowChapterStars,
  getFlowCompletedCount,
  getFlowLevelProgress,
  getFlowNextLevel,
  getFlowTotalStars,
  isFlowLevelUnlocked,
  mergeFlowProgress,
  parseFlowProgress,
  recordFlowRun,
  serializeFlowProgress,
} from '../../src/games/flow-factory/progress'

const SOLUTIONS: Record<number, Build> = {
  1: { capacity: 'press', buffer: 'balanced', staffing: 'standard' },
  2: { capacity: 'weld', speed: 'standard', buffer: 'balanced' },
  3: { capacity: 'paint', buffer: 'balanced', staffing: 'standard' },
  4: { capacity: 'paint', buffer: 'balanced', energy: 'hybrid', staffing: 'standard' },
  5: { supply: 'warehouse', buffer: 'balanced', staffing: 'standard', energy: 'fixed' },
  6: { capacity: 'paint', energy: 'hybrid', buffer: 'balanced' },
  7: { capacity: 'press', buffer: 'balanced', staffing: 'rapid', routing: 'flex' },
  8: { upgrade: 'line', buffer: 'balanced', energy: 'contract', staffing: 'standard' },
  9: { layout: 'islands', capacity: 'paint', buffer: 'balanced', staffing: 'standard' },
  10: { automation: 'cobot', capacity: 'paint', staffing: 'standard', energy: 'hybrid' },
  11: { capacity: 'line', buffer: 'balanced', staffing: 'rapid', energy: 'hybrid' },
  12: {
    capacity: 'line',
    automation: 'cobot',
    buffer: 'balanced',
    staffing: 'rapid',
    energy: 'hybrid',
  },
}

const RESPONSES: Record<number, EventResponses> = {
  1: { 'late-steel': 'reserve' },
  2: { jam: 'maintenance' },
  3: { 'drive-failure': 'service' },
  4: { 'tariff-spike': 'generator', thickness: 'sort' },
  5: { border: 'ration', tariff: 'pay' },
  6: { peak: 'generator' },
  7: { 'press-clamp': 'manual' },
  8: { tariff: 'generator', supply: 'reserve' },
  9: { 'route-closed': 'reroute', supply: 'reserve' },
  10: { 'robot-fault': 'second-line', 'quality-drift': 'verify' },
  11: { outage: 'generator', supply: 'reserve', cracks: 'sort' },
  12: {
    supply: 'wait',
    peak: 'generator',
    'robot-fault': 'parallel',
    quality: 'verify',
  },
}

function findLevel(id: number) {
  const level = flowFactoryLevels.find((candidate) => candidate.id === id)
  if (!level) throw new Error(`Level ${id} is missing`)
  return level
}

function outcome(
  passed: boolean,
  stars: 0 | 1 | 2 | 3,
  score: number,
  costRatio = 1,
  eventLoss = 0,
): RunOutcome {
  return {
    passed,
    stars,
    score,
    timeMs: 120000,
    costRatio,
    eventLoss,
  }
}

describe('flow factory levels', () => {
  it('ships 12 levels in three chapters of four', () => {
    expect(flowFactoryLevels).toHaveLength(12)
    expect(FF_TOTAL_LEVELS).toBe(12)
    expect(FF_CHAPTERS).toHaveLength(3)
    for (const chapter of [1, 2, 3] as const) {
      expect(flowFactoryLevels.filter((level) => level.chapter === chapter)).toHaveLength(4)
    }
    expect(flowFactoryLevels.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
  })

  it('gives every level a map, a target, 3-4 decisions and events', () => {
    for (const level of flowFactoryLevels) {
      expect(level.stations.length).toBeGreaterThanOrEqual(4)
      expect(level.stations.length).toBeLessThanOrEqual(6)
      expect(level.decisions.length).toBeGreaterThanOrEqual(3)
      expect(level.decisions.length).toBeLessThanOrEqual(5)
      expect(level.events.length).toBeGreaterThan(0)
      expect(level.target.throughput).toBeGreaterThan(0)
      expect(level.target.budget).toBeGreaterThan(0)
      expect(level.target.maxScrap).toBeGreaterThan(0)
      expect(level.target.maxWip).toBeGreaterThan(0)
      expect(level.target.maxEventLoss).toBeGreaterThan(0)
      expect(level.brief.length).toBeGreaterThan(120)
      expect(level.debrief.length).toBeGreaterThan(80)
      expect(level.hint.length).toBeGreaterThan(40)

      const stationIds = new Set<string>()
      for (const station of level.stations) {
        expect(stationIds.has(station.id)).toBe(false)
        stationIds.add(station.id)
        expect(station.baseRate).toBeGreaterThan(0)
        expect(station.energyKw).toBeGreaterThan(0)
      }

      const decisionIds = new Set<string>()
      for (const decision of level.decisions) {
        expect(decisionIds.has(decision.id)).toBe(false)
        decisionIds.add(decision.id)
        expect(decision.options.length).toBeGreaterThanOrEqual(2)
        const optionIds = new Set<string>()
        for (const option of decision.options) {
          expect(optionIds.has(option.id)).toBe(false)
          optionIds.add(option.id)
          expect(option.label.length).toBeGreaterThan(3)
          expect(option.summary.length).toBeGreaterThan(10)
        }
      }

      const eventIds = new Set<string>()
      for (const request of level.events) {
        expect(eventIds.has(request.id)).toBe(false)
        eventIds.add(request.id)
        expect(request.responses.length).toBeGreaterThanOrEqual(2)
        expect(request.responses.length).toBeLessThanOrEqual(3)
        expect(request.atTick).toBeGreaterThanOrEqual(0)
        expect(request.atTick).toBeLessThan(FLOW_TICK_COUNT)
        expect(request.lesson.length).toBeGreaterThan(20)
      }
    }
  })

  it('makes the final level a five-decision boss with four events', () => {
    const boss = findLevel(12)
    expect(boss.decisions).toHaveLength(5)
    expect(boss.events.length).toBeGreaterThanOrEqual(4)
    expect(boss.subtitle).toMatch(/Босс/i)
    expect(boss.stations).toHaveLength(6)
  })
})

describe('flow factory engine', () => {
  it('reaches three stars on the intended build for every level', () => {
    for (const level of flowFactoryLevels) {
      const result = simulateLevel(level, SOLUTIONS[level.id], RESPONSES[level.id])
      expect(result.configured, `level ${level.id}`).toBe(true)
      expect(result.finished, `level ${level.id}`).toBe(true)
      expect(result.checks.every((check) => check.pass), `level ${level.id}`).toBe(true)
      expect(result.stars, `level ${level.id}`).toBe(3)
      expect(result.score, `level ${level.id}`).toBeGreaterThanOrEqual(88)
      expect(result.costPerHour).toBeLessThanOrEqual(level.target.budget)
      expect(result.throughput).toBeGreaterThanOrEqual(level.target.throughput)
      expect(result.failures).toEqual([])
    }
  })

  it('is deterministic for the same level, build and responses', () => {
    const level = findLevel(12)
    const first = simulateLevel(level, SOLUTIONS[12], RESPONSES[12])
    const second = simulateLevel(level, SOLUTIONS[12], RESPONSES[12])
    expect(second).toEqual(first)
  })

  it('refuses to simulate an incomplete build', () => {
    const level = findLevel(1)
    expect(isBuildComplete(level, { capacity: 'press' })).toBe(false)
    const result = simulateLevel(level, { capacity: 'press' }, {})
    expect(result.configured).toBe(false)
    expect(result.finished).toBe(false)
    expect(result.stars).toBe(0)
    expect(result.failures.join(' ')).toMatch(/решения/i)
  })

  it('pauses at an event until a response is chosen', () => {
    const level = findLevel(1)
    const pending = simulateLevel(level, SOLUTIONS[1], {})
    expect(pending.configured).toBe(true)
    expect(pending.finished).toBe(false)
    expect(pending.pendingEventId).toBe('late-steel')
    expect(pending.score).toBe(0)
    expect(pending.checks).toEqual([])

    const finished = simulateLevel(level, SOLUTIONS[1], RESPONSES[1])
    expect(finished.finished).toBe(true)
    expect(finished.pendingEventId).toBeNull()
    expect(finished.events).toHaveLength(1)
    expect(finished.events[0].responseLabel).toBe('Поднять резерв со склада')
  })

  it('detects the bottleneck before and after the fix', () => {
    const level = findLevel(1)
    const before = previewLine(level, {})
    const after = previewLine(level, SOLUTIONS[1])
    expect(before.bottleneckId).toBe('press')
    expect(before.bottleneckName).toBe('Штамповка')
    expect(after.bottleneckId).toBe('press')
    expect(after.capacityPerHour).toBeGreaterThan(before.capacityPerHour)

    const level4 = findLevel(4)
    expect(previewLine(level4, {}).bottleneckId).toBe('paint')
    expect(previewLine(level4, SOLUTIONS[4]).bottleneckId).toBe('weld')

    const result = simulateLevel(level, SOLUTIONS[1], RESPONSES[1])
    const bottleneck = result.stations.find((station) => station.id === result.bottleneckId)
    expect(bottleneck).toBeDefined()
    expect(bottleneck?.utilization).toBeGreaterThan(90)
    expect(bottleneck?.avgQueue).toBeGreaterThan(0)
  })

  it('fails a wrong capacity choice and a wrong line upgrade', () => {
    const level1 = findLevel(1)
    const wrong1 = simulateLevel(
      level1,
      { ...SOLUTIONS[1], capacity: 'weld' },
      RESPONSES[1],
    )
    expect(wrong1.stars).toBe(0)
    expect(wrong1.throughput).toBeLessThan(level1.target.throughput)
    expect(wrong1.failures).toContain('Пропускная способность')

    const level2 = findLevel(2)
    const wrong2 = simulateLevel(
      level2,
      { ...SOLUTIONS[2], capacity: 'paint' },
      RESPONSES[2],
    )
    expect(wrong2.stars).toBe(0)
    expect(wrong2.throughput).toBeLessThan(level2.target.throughput)

    const level8 = findLevel(8)
    const wrong8 = simulateLevel(
      level8,
      { ...SOLUTIONS[8], upgrade: 'press' },
      RESPONSES[8],
    )
    expect(wrong8.stars).toBe(0)
    expect(wrong8.throughput).toBeLessThan(level8.target.throughput)
  })

  it('makes buffer size matter for a downstream stoppage', () => {
    const level = findLevel(3)
    const lean = simulateLevel(
      level,
      { ...SOLUTIONS[3], buffer: 'lean' },
      RESPONSES[3],
    )
    const balanced = simulateLevel(level, SOLUTIONS[3], RESPONSES[3])
    const leanLoss = lean.checks.find((check) => check.id === 'resilience')
    const balancedLoss = balanced.checks.find((check) => check.id === 'resilience')
    expect(leanLoss?.value).toBeGreaterThan(balancedLoss?.value ?? 0)
    expect(lean.stars).toBe(0)
    expect(balanced.stars).toBe(3)
  })

  it('charges event response costs in the final shift cost', () => {
    const level = findLevel(1)
    const preview = previewLine(level, SOLUTIONS[1])
    const result = simulateLevel(level, SOLUTIONS[1], RESPONSES[1])
    expect(result.responseCost).toBe(1300)
    expect(result.costPerHour).toBe(
      Math.round(result.operatingCost + result.energyCost + result.responseCost),
    )
    expect(result.costPerHour).toBeGreaterThan(preview.costPerHour)
    expect(estimateCost(level, SOLUTIONS[1])).toBe(preview.costPerHour)
  })

  it('makes every boss decision matter', () => {
    const boss = findLevel(12)
    const variants: Array<[Build, EventResponses, string]> = [
      [{ ...SOLUTIONS[12], capacity: 'press' }, RESPONSES[12], 'line reconstruction'],
      [{ ...SOLUTIONS[12], automation: 'manual' }, RESPONSES[12], 'robot automation'],
      [{ ...SOLUTIONS[12], buffer: 'lean' }, RESPONSES[12], 'buffer'],
      [{ ...SOLUTIONS[12], staffing: 'standard' }, RESPONSES[12], 'staffing'],
      [{ ...SOLUTIONS[12], energy: 'grid' }, RESPONSES[12], 'energy'],
    ]
    for (const [build, responses, label] of variants) {
      const result = simulateLevel(boss, build, responses)
      expect(result.stars, `${label} should not carry the boss`).toBe(0)
    }
  })

  it('maps scores to one, two or three stars', () => {
    expect(starsForScore(88)).toBe(3)
    expect(starsForScore(87)).toBe(2)
    expect(starsForScore(72)).toBe(2)
    expect(starsForScore(71)).toBe(1)
  })
})

describe('flow factory progress', () => {
  it('starts with only the first level unlocked', () => {
    const progress = createFlowProgress()
    expect(isFlowLevelUnlocked(progress, 1)).toBe(true)
    expect(isFlowLevelUnlocked(progress, 2)).toBe(false)
    expect(getFlowLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getFlowLevelProgress(progress, 2).status).toBe('locked')
    expect(getFlowNextLevel(progress)).toBe(1)
  })

  it('records a failed attempt without unlocking the next level', () => {
    const progress = recordFlowRun(createFlowProgress(), 1, outcome(false, 0, 34, 0.9))
    expect(getFlowLevelProgress(progress, 1).status).toBe('in_progress')
    expect(getFlowLevelProgress(progress, 1).attempts).toBe(1)
    expect(getFlowLevelProgress(progress, 1).bestScore).toBe(0)
    expect(isFlowLevelUnlocked(progress, 2)).toBe(false)
    expect(getFlowCompletedCount(progress)).toBe(0)
  })

  it('completes a level, keeps the best result and unlocks the next', () => {
    let progress = createFlowProgress()
    progress = recordFlowRun(progress, 1, outcome(true, 3, 93, 0.8, 0))
    expect(getFlowLevelProgress(progress, 1).status).toBe('completed')
    expect(getFlowLevelProgress(progress, 1).bestScore).toBe(93)
    expect(isFlowLevelUnlocked(progress, 2)).toBe(true)
    expect(getFlowNextLevel(progress)).toBe(2)

    progress = recordFlowRun(progress, 1, outcome(true, 1, 74, 0.95, 4))
    expect(getFlowLevelProgress(progress, 1).stars).toBe(3)
    expect(getFlowLevelProgress(progress, 1).bestScore).toBe(93)
    expect(getFlowLevelProgress(progress, 1).attempts).toBe(2)
    expect(getFlowTotalStars(progress)).toBe(3)
  })

  it('unlocks chapter and achievement milestones', () => {
    let progress = createFlowProgress()
    for (let id = 1; id <= 4; id += 1) {
      progress = recordFlowRun(progress, id, outcome(true, 3, 92, 0.85, 0))
    }
    expect(getFlowCompletedCount(progress)).toBe(4)
    expect(getFlowChapterCompleted(progress, 1)).toBe(4)
    expect(getFlowChapterStars(progress, 1)).toBe(12)
    expect(progress.games['flow-factory'].achievements).toContain('first-shift')
    expect(progress.games['flow-factory'].achievements).toContain('line-runner')
    expect(progress.games['flow-factory'].achievements).toContain('lean-line')
    expect(progress.games['flow-factory'].achievements).toContain('no-stops')
  })

  it('round-trips export and import with a BOM', () => {
    let progress = createFlowProgress()
    progress = recordFlowRun(progress, 1, outcome(true, 3, 94, 0.8, 0))
    const serialized = serializeFlowProgress(progress)
    const imported = parseFlowProgress(`\uFEFF${serialized}`)
    expect(imported.schemaVersion).toBe(1)
    expect(imported.games['flow-factory'].levels['1'].stars).toBe(3)
    expect(imported.games['flow-factory'].levels['1'].bestScore).toBe(94)
    expect(imported.games['flow-factory'].achievements).toContain('first-shift')
  })

  it('restores milestone achievements from imported levels', () => {
    const progress = recordFlowRun(
      createFlowProgress(),
      1,
      outcome(true, 3, 91, 0.9, 1),
    )
    progress.games['flow-factory'].achievements = []
    const imported = parseFlowProgress(serializeFlowProgress(progress))
    expect(imported.games['flow-factory'].achievements).toContain('first-shift')
  })

  it('exports a schema-shaped file with the game id', () => {
    const progress = recordFlowRun(createFlowProgress(), 1, outcome(true, 2, 78))
    const raw = JSON.parse(serializeFlowProgress(progress)) as {
      schemaVersion: number
      app: string
      games: Record<string, { version: string; levels: Record<string, unknown> }>
    }
    expect(raw.schemaVersion).toBe(1)
    expect(raw.app).toBe('skillforge')
    expect(raw.games['flow-factory'].version).toBe('1.0.0')
    expect(raw.games['flow-factory'].levels['1']).toBeDefined()
  })

  it('merges best results and achievements', () => {
    const current = recordFlowRun(
      createFlowProgress(),
      1,
      outcome(true, 3, 95, 0.8, 0),
    )
    let incoming = createFlowProgress()
    incoming = recordFlowRun(incoming, 1, outcome(true, 1, 72, 0.95, 4))
    incoming = recordFlowRun(incoming, 2, outcome(true, 2, 80, 0.9, 2))
    incoming = recordFlowRun(incoming, 3, outcome(true, 2, 82, 0.9, 2))
    incoming = recordFlowRun(incoming, 4, outcome(true, 2, 83, 0.9, 2))

    const merged = mergeFlowProgress(current, incoming)
    expect(merged.games['flow-factory'].levels['1'].stars).toBe(3)
    expect(merged.games['flow-factory'].levels['1'].bestScore).toBe(95)
    expect(merged.games['flow-factory'].levels['2'].stars).toBe(2)
    expect(merged.games['flow-factory'].achievements).toContain('line-runner')
  })

  it('rejects unsupported schemas and broken files', () => {
    const raw = JSON.parse(serializeFlowProgress(createFlowProgress())) as {
      schemaVersion: number
    }
    raw.schemaVersion = 2
    expect(() => parseFlowProgress(JSON.stringify(raw))).toThrow(/версия/i)
    expect(() => parseFlowProgress('{')).toThrow(/JSON/i)
    expect(() =>
      parseFlowProgress(JSON.stringify({ schemaVersion: 1, app: 'skillforge' })),
    ).toThrow(/games/i)
    expect(() =>
      parseFlowProgress(
        JSON.stringify({ schemaVersion: 1, app: 'skillforge', games: {} }),
      ),
    ).toThrow(/Flow Factory/i)
  })

  it('rejects unknown levels, invalid stars and invalid scores', () => {
    const base = JSON.parse(serializeFlowProgress(createFlowProgress())) as {
      games: { 'flow-factory': { levels: Record<string, unknown> } }
    }
    base.games['flow-factory'].levels['13'] = {
      status: 'completed',
      stars: 3,
      bestScore: 90,
      attempts: 1,
    }
    expect(() => parseFlowProgress(JSON.stringify(base))).toThrow(/уровень/i)

    const another = JSON.parse(serializeFlowProgress(createFlowProgress())) as {
      games: { 'flow-factory': { levels: Record<string, unknown> } }
    }
    another.games['flow-factory'].levels['1'] = {
      status: 'completed',
      stars: 4,
      bestScore: 90,
      attempts: 1,
    }
    expect(() => parseFlowProgress(JSON.stringify(another))).toThrow(/звёзд/i)

    const third = JSON.parse(serializeFlowProgress(createFlowProgress())) as {
      games: { 'flow-factory': { levels: Record<string, unknown> } }
    }
    third.games['flow-factory'].levels['1'] = {
      status: 'completed',
      stars: 3,
      bestScore: 101,
      attempts: 1,
    }
    expect(() => parseFlowProgress(JSON.stringify(third))).toThrow(/score/i)
  })
})

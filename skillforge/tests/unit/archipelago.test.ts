import { describe, expect, it } from 'vitest'
import type { Build, RunOutcome, Simulation } from '../../src/games/archipelago/types'
import { ARCH_TOTAL_LEVELS, archipelagoLevels } from '../../src/games/archipelago/levels'
import {
  demandProfile,
  estimateCost,
  isBuildComplete,
  simulateLevel,
  starsForScore,
} from '../../src/games/archipelago/engine'
import {
  createArchProgress,
  getArchChapterCompleted,
  getArchCompletedCount,
  getArchLevelProgress,
  getArchNextLevel,
  getArchTotalStars,
  isArchLevelUnlocked,
  mergeArchProgress,
  parseArchProgress,
  recordArchRun,
  serializeArchProgress,
} from '../../src/games/archipelago/progress'

const SOLUTIONS: Record<number, Build> = {
  1: {
    compute: 'two-nodes',
    data: 'ha-postgres',
    cache: 'redis',
    queue: 'no-queue',
  },
  2: {
    compute: 'autoscale',
    data: 'read-replica',
    cache: 'redis',
    queue: 'managed',
  },
  3: {
    compute: 'multi-az',
    data: 'ha',
    cache: 'ha',
    ops: 'auto',
  },
  4: {
    compute: 'multi-az',
    data: 'global',
    cache: 'regional',
    routing: 'latency',
  },
  5: {
    compute: 'autoscale',
    data: 'ha',
    cache: 'redis',
    queue: 'managed',
  },
  6: {
    compute: 'autoscale',
    data: 'ha',
    cache: 'cluster',
    protection: 'coalescing',
  },
  7: {
    compute: 'multi-az',
    data: 'sync',
    ops: 'automated',
    queue: 'durable',
  },
  8: {
    compute: 'active-active',
    data: 'shards',
    routing: 'latency',
    cache: 'regional',
  },
  9: {
    compute: 'reserved',
    storage: 'tiering',
    data: 'reserved-ha',
    cache: 'ha',
  },
  10: {
    compute: 'multi-region',
    data: 'multi-region',
    ops: 'oncall',
    backup: 'nightly',
  },
  11: {
    compute: 'warm',
    data: 'sync',
    backup: 'continuous',
    dr: 'automated',
  },
  12: {
    edge: 'cdn',
    compute: 'autoscale',
    data: 'replicas',
    cache: 'cluster',
    ops: 'managed',
  },
}

function outcome(
  passed: boolean,
  stars: 0 | 1 | 2 | 3,
  score: number,
  costRatio = 1,
): RunOutcome {
  return { passed, stars, score, timeMs: 1000, costRatio }
}

function findLevel(id: number) {
  const level = archipelagoLevels.find((candidate) => candidate.id === id)
  if (!level) throw new Error(`Level ${id} is missing`)
  return level
}

function expectSolutionResult(result: Simulation): void {
  expect(result.complete).toBe(true)
  expect(result.checks.every((check) => check.pass)).toBe(true)
  expect(result.stars).toBe(3)
  expect(result.score).toBeGreaterThanOrEqual(88)
  expect(result.monthlyCost).toBeLessThanOrEqual(5600)
}

describe('archipelago levels', () => {
  it('ships 12 levels in three chapters of four', () => {
    expect(archipelagoLevels).toHaveLength(12)
    expect(ARCH_TOTAL_LEVELS).toBe(12)
    for (const chapter of [1, 2, 3] as const) {
      expect(archipelagoLevels.filter((level) => level.chapter === chapter)).toHaveLength(4)
    }
    expect(archipelagoLevels.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
  })

  it('gives every level concrete decisions, targets and incidents', () => {
    for (const level of archipelagoLevels) {
      expect(level.decisions.length).toBeGreaterThanOrEqual(3)
      expect(level.decisions.length).toBeLessThanOrEqual(5)
      expect(level.events.length).toBeGreaterThan(0)
      expect(level.islands).toHaveLength(3)
      expect(level.target.budget).toBeGreaterThan(0)
      expect(level.target.p95Ms).toBeGreaterThan(0)
      expect(level.target.successRate).toBeGreaterThan(0.9)
      expect(level.target.successRate).toBeLessThan(1)
      expect(level.brief.length).toBeGreaterThan(120)
      expect(level.debrief.length).toBeGreaterThan(80)

      const decisionIds = new Set<string>()
      for (const decision of level.decisions) {
        expect(decisionIds.has(decision.id)).toBe(false)
        decisionIds.add(decision.id)
        expect(decision.options.length).toBeGreaterThanOrEqual(2)
        const optionIds = new Set<string>()
        for (const option of decision.options) {
          expect(optionIds.has(option.id)).toBe(false)
          optionIds.add(option.id)
          for (const value of Object.values(option.effect)) {
            if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true)
          }
        }
      }
    }
  })

  it('makes the final level a five-decision boss', () => {
    const boss = findLevel(12)
    expect(boss.decisions).toHaveLength(5)
    expect(boss.events.length).toBeGreaterThanOrEqual(4)
    expect(boss.target.rtoSeconds).toBeDefined()
    expect(boss.target.rpoSeconds).toBeDefined()
    expect(boss.subtitle).toMatch(/Босс/i)
  })
})

describe('archipelago engine', () => {
  it('reaches three stars on the intended build for every level', () => {
    for (const level of archipelagoLevels) {
      const result = simulateLevel(level, SOLUTIONS[level.id])
      expectSolutionResult(result)
      expect(result.monthlyCost).toBeLessThanOrEqual(level.target.budget)
    }
  })

  it('is deterministic for the same level and build', () => {
    const level = findLevel(8)
    const first = simulateLevel(level, SOLUTIONS[8])
    const second = simulateLevel(level, SOLUTIONS[8])
    expect(second).toEqual(first)
  })

  it('refuses to simulate a partial build', () => {
    const level = findLevel(1)
    expect(isBuildComplete(level, { compute: 'two-nodes' })).toBe(false)
    const result = simulateLevel(level, { compute: 'two-nodes' })
    expect(result.complete).toBe(false)
    expect(result.stars).toBe(0)
    expect(result.failures.join(' ')).toMatch(/решения/i)
  })

  it('fails a single-zone build during a zone incident', () => {
    const level = findLevel(3)
    const result = simulateLevel(level, {
      compute: 'single',
      data: 'ha',
      cache: 'ha',
      ops: 'auto',
    })
    expect(result.checks.some((check) => !check.pass)).toBe(true)
    expect(result.stars).toBe(0)
    expect(result.zones).toBe(1)
    expect(result.availability).toBeLessThan(level.target.availability * 100)
  })

  it('fails the night feed without a queue', () => {
    const level = findLevel(5)
    const result = simulateLevel(level, {
      compute: 'autoscale',
      data: 'ha',
      cache: 'redis',
      queue: 'none',
    })
    expect(result.stars).toBe(0)
    expect(result.successRate).toBeLessThan(level.target.successRate * 100)
  })

  it('fails a stampede without coalescing', () => {
    const level = findLevel(6)
    const result = simulateLevel(level, {
      compute: 'autoscale',
      data: 'ha',
      cache: 'cluster',
      protection: 'none',
    })
    expect(result.stars).toBe(0)
    expect(result.p95Ms).toBeGreaterThan(level.target.p95Ms)
  })

  it('charges for overbuilding and denies a third star', () => {
    const level = findLevel(2)
    const result = simulateLevel(level, {
      compute: 'multi-region',
      data: 'cluster',
      cache: 'redis-ha',
      queue: 'kafka',
    })
    expect(result.complete).toBe(true)
    expect(result.monthlyCost).toBeGreaterThan(level.target.budget)
    expect(result.stars).toBeLessThan(3)
    expect(result.score).toBeLessThan(88)
  })

  it('makes every boss decision matter', () => {
    const boss = findLevel(12)
    const variants: Array<[Build, string]> = [
      [{ ...SOLUTIONS[12], edge: 'none' }, 'CDN'],
      [{ ...SOLUTIONS[12], compute: 'reserved' }, 'compute'],
      [{ ...SOLUTIONS[12], data: 'single' }, 'data'],
      [{ ...SOLUTIONS[12], cache: 'single' }, 'cache'],
      [{ ...SOLUTIONS[12], ops: 'none' }, 'queue/backup'],
    ]
    for (const [variant, label] of variants) {
      const result = simulateLevel(boss, variant)
      expect(result.stars, `${label} should not carry the boss`).toBeLessThan(3)
    }
  })

  it('uses the database failover even when another data decision is present', () => {
    const level = findLevel(9)
    const result = simulateLevel(level, SOLUTIONS[9])
    expect(result.failoverSeconds).toBe(45)
    expect(result.zones).toBe(2)
  })

  it('keeps a cheap build at two stars for thin resilience', () => {
    const level = findLevel(1)
    const result = simulateLevel(level, {
      ...SOLUTIONS[1],
      data: 'single-postgres',
    })
    expect(result.checks.every((check) => check.pass)).toBe(true)
    expect(result.stars).toBe(2)
  })

  it('charges for ignoring storage tiering', () => {
    const level = findLevel(9)
    const result = simulateLevel(level, {
      ...SOLUTIONS[9],
      storage: 'hot',
    })
    expect(result.checks.every((check) => check.pass)).toBe(true)
    expect(result.monthlyCost).toBeGreaterThan(level.target.budget)
    expect(result.stars).toBe(2)
  })

  it('reports the same cost as the live estimate', () => {
    for (const level of archipelagoLevels) {
      expect(estimateCost(level, SOLUTIONS[level.id])).toBe(
        simulateLevel(level, SOLUTIONS[level.id]).monthlyCost,
      )
    }
  })

  it('produces a seeded demand profile', () => {
    const level = findLevel(12)
    const first = demandProfile(level)
    const second = demandProfile(level)
    expect(first).toHaveLength(12)
    expect(second).toEqual(first)
    expect(first.every((point) => point.rps > 0)).toBe(true)
    expect(Math.max(...first.map((point) => point.rps))).toBeLessThanOrEqual(
      level.workload.trafficRps,
    )
  })

  it('maps scores to one, two or three stars', () => {
    expect(starsForScore(88)).toBe(3)
    expect(starsForScore(87)).toBe(2)
    expect(starsForScore(72)).toBe(2)
    expect(starsForScore(71)).toBe(1)
  })
})

describe('archipelago progress', () => {
  it('starts with only the first level unlocked', () => {
    const progress = createArchProgress()
    expect(isArchLevelUnlocked(progress, 1)).toBe(true)
    expect(isArchLevelUnlocked(progress, 2)).toBe(false)
    expect(getArchLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getArchLevelProgress(progress, 2).status).toBe('locked')
    expect(getArchNextLevel(progress)).toBe(1)
  })

  it('records a failed attempt without unlocking the next level', () => {
    const progress = recordArchRun(createArchProgress(), 1, outcome(false, 0, 32, 0.9))
    expect(getArchLevelProgress(progress, 1).status).toBe('in_progress')
    expect(getArchLevelProgress(progress, 1).attempts).toBe(1)
    expect(getArchLevelProgress(progress, 1).bestScore).toBe(0)
    expect(isArchLevelUnlocked(progress, 2)).toBe(false)
    expect(getArchCompletedCount(progress)).toBe(0)
  })

  it('completes a level, keeps the best result and unlocks the next', () => {
    let progress = createArchProgress()
    progress = recordArchRun(progress, 1, outcome(true, 3, 89, 0.8))
    expect(getArchLevelProgress(progress, 1).status).toBe('completed')
    expect(getArchLevelProgress(progress, 1).bestScore).toBe(89)
    expect(isArchLevelUnlocked(progress, 2)).toBe(true)
    expect(getArchNextLevel(progress)).toBe(2)

    progress = recordArchRun(progress, 1, outcome(true, 1, 70, 0.9))
    expect(getArchLevelProgress(progress, 1).stars).toBe(3)
    expect(getArchLevelProgress(progress, 1).bestScore).toBe(89)
    expect(getArchLevelProgress(progress, 1).attempts).toBe(2)
    expect(getArchTotalStars(progress)).toBe(3)
  })

  it('unlocks achievements from completed levels and budget runs', () => {
    let progress = createArchProgress()
    for (let id = 1; id <= 4; id += 1) {
      progress = recordArchRun(progress, id, outcome(true, 3, 90, 0.7))
    }
    expect(getArchCompletedCount(progress)).toBe(4)
    expect(getArchChapterCompleted(progress, 1)).toBe(4)
    expect(progress.games.archipelago.achievements).toContain('first-landing')
    expect(progress.games.archipelago.achievements).toContain('island-hopper')
    expect(progress.games.archipelago.achievements).toContain('budget-keeper')
  })

  it('round-trips export and import with a BOM', () => {
    let progress = createArchProgress()
    progress = recordArchRun(progress, 1, outcome(true, 3, 92, 0.7))
    const serialized = serializeArchProgress(progress)
    const imported = parseArchProgress(`\uFEFF${serialized}`)
    expect(imported.schemaVersion).toBe(1)
    expect(imported.games.archipelago.levels['1'].stars).toBe(3)
    expect(imported.games.archipelago.levels['1'].bestScore).toBe(92)
    expect(imported.games.archipelago.achievements).toContain('first-landing')
  })

  it('restores milestone achievements from imported levels', () => {
    const progress = recordArchRun(createArchProgress(), 1, outcome(true, 3, 91, 0.9))
    progress.games.archipelago.achievements = []
    const imported = parseArchProgress(serializeArchProgress(progress))
    expect(imported.games.archipelago.achievements).toContain('first-landing')
  })

  it('exports a schema-shaped file with the game id', () => {
    const progress = recordArchRun(createArchProgress(), 1, outcome(true, 2, 76))
    const raw = JSON.parse(serializeArchProgress(progress)) as {
      schemaVersion: number
      app: string
      games: Record<string, { version: string; levels: Record<string, unknown> }>
    }
    expect(raw.schemaVersion).toBe(1)
    expect(raw.app).toBe('skillforge')
    expect(raw.games.archipelago.version).toBe('1.0.0')
    expect(raw.games.archipelago.levels['1']).toBeDefined()
  })

  it('merges best results and achievements', () => {
    const current = recordArchRun(createArchProgress(), 1, outcome(true, 3, 95, 0.7))
    let incoming = createArchProgress()
    incoming = recordArchRun(incoming, 1, outcome(true, 1, 70, 0.9))
    incoming = recordArchRun(incoming, 2, outcome(true, 2, 78, 0.9))

    const merged = mergeArchProgress(current, incoming)
    expect(merged.games.archipelago.levels['1'].stars).toBe(3)
    expect(merged.games.archipelago.levels['1'].bestScore).toBe(95)
    expect(merged.games.archipelago.levels['2'].stars).toBe(2)
    expect(merged.games.archipelago.achievements).toContain('budget-keeper')
  })

  it('rejects unsupported schemas and broken files', () => {
    const raw = JSON.parse(serializeArchProgress(createArchProgress())) as {
      schemaVersion: number
    }
    raw.schemaVersion = 2
    expect(() => parseArchProgress(JSON.stringify(raw))).toThrow(/версия/i)
    expect(() => parseArchProgress('{')).toThrow(/JSON/i)
    expect(() => parseArchProgress(JSON.stringify({ schemaVersion: 1, app: 'skillforge' }))).toThrow(
      /games/i,
    )
  })

  it('rejects unknown levels and invalid star values', () => {
    const base = JSON.parse(serializeArchProgress(createArchProgress())) as {
      games: { archipelago: { levels: Record<string, unknown> } }
    }
    base.games.archipelago.levels['13'] = {
      status: 'completed',
      stars: 3,
      bestScore: 90,
      attempts: 1,
    }
    expect(() => parseArchProgress(JSON.stringify(base))).toThrow(/уровень/i)

    const another = JSON.parse(serializeArchProgress(createArchProgress())) as {
      games: { archipelago: { levels: Record<string, unknown> } }
    }
    another.games.archipelago.levels['1'] = {
      status: 'completed',
      stars: 4,
      bestScore: 90,
      attempts: 1,
    }
    expect(() => parseArchProgress(JSON.stringify(another))).toThrow(/звёзд/i)
  })
})

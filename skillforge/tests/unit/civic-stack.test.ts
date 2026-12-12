import { describe, expect, it } from 'vitest'
import type {
  BuildState,
  BuildingKind,
  CivicRunOutcome,
  DistrictId,
  Level,
} from '../../src/games/civic-stack/types'
import { CIVIC_CHAPTERS, civicLevels } from '../../src/games/civic-stack/levels'
import {
  CS_BUILDING_SPECS,
  CS_LINK_COST,
  CS_TOGGLE_COSTS,
  computeBuildCost,
  demandTotal,
  simulateDay,
  starsForScore,
  validateBuildState,
  startingBuild,
} from '../../src/games/civic-stack/engine'
import {
  createCivicProgress,
  getCivicChapterCompleted,
  getCivicCompletedCount,
  getCivicLevelProgress,
  getCivicNextLevel,
  getCivicTotalStars,
  isCivicLevelUnlocked,
  mergeCivicProgress,
  parseCivicProgress,
  recordCivicRun,
  serializeCivicProgress,
} from '../../src/games/civic-stack/progress'

type Placement = {
  kind: BuildingKind
  district: DistrictId
  boost?: boolean
  accessible?: boolean
  secure?: boolean
  reserve?: boolean
}

type Solution = {
  buildings: Placement[]
  links: Array<[DistrictId, DistrictId]>
}

const SOLUTIONS: Record<number, Solution> = {
  1: {
    buildings: [
      { kind: 'identity', district: 'center' },
      { kind: 'identity', district: 'river' },
    ],
    links: [],
  },
  2: {
    buildings: [
      { kind: 'payments', district: 'center' },
      { kind: 'payments', district: 'station' },
    ],
    links: [
      ['center', 'river'],
      ['station', 'industry'],
    ],
  },
  3: {
    buildings: [
      { kind: 'payments', district: 'center', boost: true },
      { kind: 'payments', district: 'station' },
    ],
    links: [
      ['center', 'river'],
      ['station', 'port'],
    ],
  },
  4: {
    buildings: [
      { kind: 'identity', district: 'center', boost: true, accessible: true },
      { kind: 'identity', district: 'industry', accessible: true },
      { kind: 'health', district: 'center', accessible: true },
    ],
    links: [
      ['center', 'river'],
      ['center', 'station'],
    ],
  },
  5: {
    buildings: [
      { kind: 'identity', district: 'center' },
      { kind: 'identity', district: 'station' },
      { kind: 'cache', district: 'center' },
    ],
    links: [
      ['center', 'river'],
      ['center', 'station'],
      ['station', 'industry'],
      ['station', 'port'],
    ],
  },
  6: {
    buildings: [
      { kind: 'emergency', district: 'center', reserve: true },
      { kind: 'emergency', district: 'port', reserve: true },
    ],
    links: [
      ['center', 'river'],
      ['center', 'station'],
      ['center', 'port'],
      ['port', 'industry'],
    ],
  },
  7: {
    buildings: [
      { kind: 'transport', district: 'center', boost: true },
      { kind: 'transport', district: 'station' },
    ],
    links: [
      ['center', 'river'],
      ['center', 'industry'],
      ['station', 'industry'],
    ],
  },
  8: {
    buildings: [
      { kind: 'identity', district: 'center', accessible: true },
      { kind: 'transport', district: 'center', accessible: true },
      { kind: 'transport', district: 'station', accessible: true },
      { kind: 'health', district: 'center', accessible: true },
    ],
    links: [
      ['center', 'river'],
      ['center', 'station'],
      ['station', 'industry'],
      ['station', 'port'],
    ],
  },
  9: {
    buildings: [
      { kind: 'identity', district: 'center', secure: true },
      { kind: 'identity', district: 'station', secure: true },
      { kind: 'payments', district: 'center', secure: true },
      { kind: 'health', district: 'center', secure: true },
    ],
    links: [
      ['center', 'river'],
      ['center', 'station'],
      ['center', 'industry'],
    ],
  },
  10: {
    buildings: [
      { kind: 'identity', district: 'center', accessible: true },
      { kind: 'identity', district: 'station', accessible: true },
      { kind: 'payments', district: 'center', accessible: true },
      { kind: 'health', district: 'center', accessible: true },
      { kind: 'cache', district: 'center', accessible: true },
    ],
    links: [
      ['center', 'river'],
      ['center', 'station'],
      ['center', 'industry'],
      ['station', 'port'],
    ],
  },
  11: {
    buildings: [
      { kind: 'identity', district: 'center', boost: true, accessible: true, secure: true },
      { kind: 'identity', district: 'river', accessible: true, secure: true },
      { kind: 'payments', district: 'center', accessible: true, secure: true },
      { kind: 'payments', district: 'river', accessible: true, secure: true },
      { kind: 'health', district: 'center', accessible: true, secure: true },
    ],
    links: [
      ['center', 'river'],
      ['center', 'station'],
      ['center', 'industry'],
      ['station', 'port'],
    ],
  },
  12: {
    buildings: [
      { kind: 'identity', district: 'center', boost: true, secure: true, accessible: true },
      { kind: 'payments', district: 'center', boost: true, secure: true, accessible: true },
      { kind: 'transport', district: 'center', boost: true, secure: true, accessible: true },
      { kind: 'health', district: 'center', secure: true, accessible: true },
      { kind: 'education', district: 'center', secure: true, accessible: true },
      {
        kind: 'emergency',
        district: 'center',
        boost: true,
        secure: true,
        reserve: true,
        accessible: true,
      },
    ],
    links: [
      ['center', 'north'],
      ['center', 'river'],
      ['center', 'station'],
      ['center', 'industry'],
      ['station', 'port'],
    ],
  },
}

function makeBuild(solution: Solution): BuildState {
  return {
    buildings: solution.buildings.map((placement, index) => ({
      id: `b-${index + 1}`,
      kind: placement.kind,
      district: placement.district,
      boost: Boolean(placement.boost),
      accessible: Boolean(placement.accessible),
      secure: Boolean(placement.secure),
      reserve: Boolean(placement.reserve),
    })),
    links: solution.links.map(([a, b], index) => ({
      id: `l-${index + 1}`,
      a,
      b,
    })),
  }
}

function levelById(id: number): Level {
  const level = civicLevels.find((candidate) => candidate.id === id)
  if (!level) throw new Error(`Level ${id} is missing`)
  return level
}

function outcome(
  passed: boolean,
  stars: 0 | 1 | 2 | 3,
  score: number,
  costRatio = 1,
  peakQueue = 5,
): CivicRunOutcome {
  return { passed, stars, score, timeMs: 1000, costRatio, peakQueue }
}

describe('Civic Stack levels', () => {
  it('has 12 levels, 3 chapters of 4 and a boss', () => {
    expect(civicLevels).toHaveLength(12)
    expect(CIVIC_CHAPTERS).toHaveLength(3)
    for (const chapter of CIVIC_CHAPTERS) {
      expect(civicLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(civicLevels[11].id).toBe(12)
    expect(civicLevels[11].title).toContain('Город без сервисов')
    expect(civicLevels.every((level, index) => level.id === index + 1)).toBe(true)
  })

  it('keeps briefs short and gives every level one concrete mechanic', () => {
    for (const level of civicLevels) {
      const words = level.brief.trim().split(/\s+/)
      expect(words.length, `level ${level.id} brief has ${words.length} words`).toBeLessThanOrEqual(70)
      expect(level.objective.length).toBeGreaterThan(10)
      expect(level.mechanic.length).toBeGreaterThan(3)
      expect(level.hint.length).toBeGreaterThan(10)
      expect(level.debrief.length).toBeGreaterThan(10)
      expect(level.palette.length).toBeGreaterThan(0)
      expect(level.demand.length).toBeGreaterThan(1)
      expect(demandTotal(level)).toBeGreaterThan(0)
      expect(level.target.budget).toBeGreaterThan(0)
      expect(level.target.coverage).toBeGreaterThan(0.8)
      expect(level.target.latencyMs).toBeGreaterThan(50)
    }
  })

  it('uses valid districts, services and events', () => {
    const districts = new Set(['center', 'north', 'river', 'station', 'port', 'industry'])
    const services = new Set([
      'identity',
      'payments',
      'transport',
      'health',
      'education',
      'emergency',
    ])
    for (const level of civicLevels) {
      for (const entry of level.demand) {
        expect(districts.has(entry.district)).toBe(true)
        expect(services.has(entry.service)).toBe(true)
        expect(entry.amount).toBeGreaterThan(0)
      }
      const seen = new Set<string>()
      for (const entry of level.demand) {
        const key = `${entry.district}|${entry.service}`
        expect(seen.has(key), `level ${level.id} duplicates ${key}`).toBe(false)
        seen.add(key)
      }
      for (const event of level.events) {
        expect(event.atTick).toBeGreaterThanOrEqual(1)
        expect(event.atTick + event.duration - 1).toBeLessThanOrEqual(12)
        if (event.kind === 'isolate') expect(districts.has(event.district)).toBe(true)
        if (event.kind === 'brownout' || event.kind === 'spike') {
          expect(services.has(event.service)).toBe(true)
        }
      }
    }
  })

  it('introduces one new thing per level', () => {
    expect(civicLevels[0].features).toHaveLength(0)
    expect(civicLevels[1].features).toContain('links')
    expect(civicLevels[2].features).toContain('boost')
    expect(civicLevels[3].features).toContain('access')
    expect(civicLevels[4].palette.some((entry) => entry.kind === 'cache')).toBe(true)
    expect(civicLevels[5].features).toContain('reserve')
    expect(civicLevels[8].features).toContain('secure')
    expect(civicLevels[11].features).toContain('secure')
  })

  it('starts the budget-cut level over budget and inside palette limits', () => {
    const level = levelById(10)
    const start = startingBuild(level)
    expect(computeBuildCost(start)).toBeGreaterThan(level.target.budget)
    expect(validateBuildState(level, start)).toHaveLength(0)
  })
})

describe('Civic Stack engine', () => {
  it('solves every level with the intended build and earns three stars', () => {
    const problems: string[] = []
    for (const level of civicLevels) {
      const simulation = simulateDay(level, makeBuild(SOLUTIONS[level.id]))
      if (!simulation.passed) {
        problems.push(`level ${level.id} failed: ${simulation.failures.join(' ')}`)
      } else if (simulation.stars !== 3) {
        problems.push(
          `level ${level.id} score ${simulation.score}, cost ${simulation.totalCost}/${simulation.budget}`,
        )
      }
    }
    expect(problems).toEqual([])
  })

  it('is deterministic', () => {
    const level = levelById(3)
    const build = makeBuild(SOLUTIONS[3])
    expect(simulateDay(level, build)).toEqual(simulateDay(level, build))
  })

  it('shows the missing node as uncovered requests', () => {
    const level = levelById(1)
    const oneNode = makeBuild({
      buildings: [{ kind: 'identity', district: 'center' }],
      links: [],
    })
    const simulation = simulateDay(level, oneNode)
    expect(simulation.passed).toBe(false)
    const coverage = simulation.checks.find((check) => check.id === 'coverage')
    expect(coverage?.pass).toBe(false)
    expect(simulation.districts.find((district) => district.district === 'river')?.served).toBe(0)
    expect(simulation.ticks[0].districts.river.down).toBe(true)
  })

  it('builds a visible queue when capacity is short', () => {
    const level = levelById(3)
    const unboosted = makeBuild(SOLUTIONS[3])
    unboosted.buildings = unboosted.buildings.map((building) => ({
      ...building,
      boost: false,
    }))
    const short = simulateDay(level, unboosted)
    const reference = simulateDay(level, makeBuild(SOLUTIONS[3]))
    expect(short.peakQueue).toBeGreaterThan(0)
    expect(short.latencyMs).toBeGreaterThan(reference.latencyMs)
    expect(short.passed).toBe(false)
  })

  it('requires the accessibility channel once it is introduced', () => {
    const level = levelById(4)
    const build = makeBuild(SOLUTIONS[4])
    build.buildings = build.buildings.map((building) => ({ ...building, accessible: false }))
    const simulation = simulateDay(level, build)
    expect(simulation.passed).toBe(false)
    expect(simulation.checks.find((check) => check.id === 'access')?.pass).toBe(false)
  })

  it('forces a cache choice in the cache level', () => {
    const level = levelById(5)
    const build = makeBuild(SOLUTIONS[5])
    build.buildings = build.buildings.filter((building) => building.kind !== 'cache')
    const simulation = simulateDay(level, build)
    expect(simulation.passed).toBe(false)
    expect(simulation.checks.find((check) => check.id === 'coverage')?.pass).toBe(false)
  })

  it('drops coverage during a brownout without reserve', () => {
    const level = levelById(6)
    const build = makeBuild(SOLUTIONS[6])
    build.buildings = build.buildings.map((building) => ({ ...building, reserve: false }))
    const simulation = simulateDay(level, build)
    expect(simulation.passed).toBe(false)
    expect(simulation.ticks[4].event).toContain('Отключение')
  })

  it('keeps the station served during the fibre cut only with a local node', () => {
    const level = levelById(7)
    const noLocal = makeBuild({
      buildings: [
        { kind: 'transport', district: 'center', boost: true },
        { kind: 'transport', district: 'river' },
      ],
      links: [
        ['center', 'river'],
        ['center', 'industry'],
        ['center', 'station'],
      ],
    })
    const failed = simulateDay(level, noLocal)
    expect(failed.passed).toBe(false)
    expect(failed.ticks[6].isolated).toContain('station')

    const local = simulateDay(level, makeBuild(SOLUTIONS[7]))
    expect(local.passed).toBe(true)
    expect(local.ticks[6].isolated).toContain('station')
    expect(local.ticks[6].districts.station.served).toBeGreaterThan(0)
    expect(local.ticks[6].districts.station.down).toBe(false)
  })

  it('fails the security audit when one node is unencrypted', () => {
    const level = levelById(9)
    const build = makeBuild(SOLUTIONS[9])
    const insecure = build.buildings.map((building, index) =>
      index === 3 ? { ...building, secure: false } : building,
    )
    const simulation = simulateDay(level, { ...build, buildings: insecure })
    expect(simulation.passed).toBe(false)
    expect(simulation.checks.find((check) => check.id === 'security')?.pass).toBe(false)
  })

  it('starts the budget cut level in the red', () => {
    const level = levelById(10)
    const start = startingBuild(level)
    const simulation = simulateDay(level, start)
    expect(simulation.passed).toBe(false)
    expect(simulation.checks.find((check) => check.id === 'budget')?.pass).toBe(false)
  })

  it('marks the boss events on the map', () => {
    const level = levelById(12)
    const simulation = simulateDay(level, makeBuild(SOLUTIONS[12]))
    expect(simulation.passed).toBe(true)
    expect(simulation.ticks[3].event).toContain('скорой')
    expect(simulation.ticks[6].event).toContain('Утечка')
    expect(simulation.ticks[7].isolated).toContain('north')
  })

  it('prices buildings, toggles and links', () => {
    const build = makeBuild({
      buildings: [
        { kind: 'payments', district: 'center', boost: true, accessible: true },
        { kind: 'cache', district: 'station' },
      ],
      links: [['center', 'station']],
    })
    const expected =
      CS_BUILDING_SPECS.payments.cost +
      CS_TOGGLE_COSTS.boost +
      CS_TOGGLE_COSTS.accessible +
      CS_BUILDING_SPECS.cache.cost +
      CS_LINK_COST
    expect(computeBuildCost(build)).toBe(expected)
    expect(CS_BUILDING_SPECS.cache.cost).toBeLessThan(CS_BUILDING_SPECS.identity.cost)
  })

  it('validates palette limits and duplicate links', () => {
    const level = levelById(1)
    const build = makeBuild({
      buildings: [
        { kind: 'identity', district: 'center' },
        { kind: 'identity', district: 'river' },
        { kind: 'identity', district: 'station' },
      ],
      links: [],
    })
    expect(validateBuildState(level, build).length).toBeGreaterThan(0)
    const linkLevel = levelById(2)
    const duplicate = makeBuild({
      buildings: [{ kind: 'payments', district: 'center' }],
      links: [
        ['center', 'river'],
        ['river', 'center'],
      ],
    })
    expect(validateBuildState(linkLevel, duplicate).length).toBeGreaterThan(0)
  })

  it('maps score to stars and never rewards a failed day', () => {
    expect(starsForScore(0)).toBe(0)
    expect(starsForScore(73)).toBe(1)
    expect(starsForScore(74)).toBe(2)
    expect(starsForScore(87)).toBe(2)
    expect(starsForScore(88)).toBe(3)
    const failed = simulateDay(levelById(1), makeBuild({ buildings: [], links: [] }))
    expect(failed.passed).toBe(false)
    expect(failed.score).toBe(0)
    expect(failed.stars).toBe(0)
  })

  it('reports cost and queue diagnostics', () => {
    const simulation = simulateDay(levelById(6), makeBuild(SOLUTIONS[6]))
    expect(simulation.diagnostic).toContain('Самое узкое место')
    expect(simulation.totalCost).toBe(simulation.buildCost + simulation.opsCost)
    expect(simulation.ticks).toHaveLength(12)
  })
})

describe('Civic Stack progress', () => {
  it('unlocks levels one by one', () => {
    const start = createCivicProgress()
    expect(isCivicLevelUnlocked(start, 1)).toBe(true)
    expect(isCivicLevelUnlocked(start, 2)).toBe(false)
    expect(getCivicNextLevel(start)).toBe(1)

    const first = recordCivicRun(start, 1, outcome(true, 2, 78, 0.9))
    expect(getCivicLevelProgress(first, 1).status).toBe('completed')
    expect(getCivicLevelProgress(first, 1).stars).toBe(2)
    expect(getCivicLevelProgress(first, 1).attempts).toBe(1)
    expect(isCivicLevelUnlocked(first, 2)).toBe(true)
    expect(getCivicCompletedCount(first)).toBe(1)
    expect(getCivicTotalStars(first)).toBe(2)
    expect(getCivicNextLevel(first)).toBe(2)
    expect(getCivicChapterCompleted(first, 1)).toBe(1)
  })

  it('keeps the best stars and score and counts attempts', () => {
    let progress = createCivicProgress()
    progress = recordCivicRun(progress, 1, outcome(false, 0, 0))
    expect(getCivicLevelProgress(progress, 1).status).toBe('in_progress')
    progress = recordCivicRun(progress, 1, outcome(true, 1, 65))
    progress = recordCivicRun(progress, 1, outcome(true, 3, 92))
    progress = recordCivicRun(progress, 1, outcome(false, 0, 0))
    const level = getCivicLevelProgress(progress, 1)
    expect(level.status).toBe('completed')
    expect(level.stars).toBe(3)
    expect(level.bestScore).toBe(92)
    expect(level.attempts).toBe(4)
    expect(level.timeMs).toBe(4000)
    expect(level.completedAt).toBeTruthy()
  })

  it('serializes and parses a BOM-prefixed export', () => {
    let progress = createCivicProgress()
    progress = recordCivicRun(progress, 1, outcome(true, 3, 90, 0.7, 0))
    const text = serializeCivicProgress(progress)
    const parsed = parseCivicProgress(`\uFEFF${text}`)
    expect(parsed.games['civic-stack'].levels['1'].stars).toBe(3)
    expect(parsed.games['civic-stack'].levels['1'].bestScore).toBe(90)
    expect(parsed.games['civic-stack'].achievements).toContain('first-key')
    expect(parsed.games['civic-stack'].achievements).toContain('budget-keeper')
    expect(parsed.games['civic-stack'].achievements).toContain('no-queue')
  })

  it('rejects malformed JSON, wrong schemas and bad levels', () => {
    expect(() => parseCivicProgress('{')).toThrow()
    expect(() => parseCivicProgress(JSON.stringify({ schemaVersion: 2 }))).toThrow()
    expect(() =>
      parseCivicProgress(
        JSON.stringify({
          schemaVersion: 1,
          app: 'skillforge',
          games: { 'civic-stack': { version: '1.0.0', levels: {} } },
        }),
      ),
    ).toThrow()
    const badLevel = {
      schemaVersion: 1,
      app: 'skillforge',
      exportedAt: new Date().toISOString(),
      player: { alias: 'player', createdAt: new Date().toISOString() },
      games: {
        'civic-stack': {
          version: '1.0.0',
          levels: { 13: { status: 'completed', stars: 3, bestScore: 90, attempts: 1 } },
        },
      },
    }
    expect(() => parseCivicProgress(JSON.stringify(badLevel))).toThrow()
    const badStars = {
      ...badLevel,
      games: {
        'civic-stack': {
          version: '1.0.0',
          levels: { 1: { status: 'completed', stars: 9, bestScore: 90, attempts: 1 } },
        },
      },
    }
    expect(() => parseCivicProgress(JSON.stringify(badStars))).toThrow()
  })

  it('merges progress without losing stars or achievements', () => {
    const left = recordCivicRun(createCivicProgress(), 1, outcome(true, 1, 60, 0.9))
    const right = recordCivicRun(createCivicProgress(), 1, outcome(true, 3, 91, 0.7, 0))
    const merged = mergeCivicProgress(left, right)
    const level = getCivicLevelProgress(merged, 1)
    expect(level.stars).toBe(3)
    expect(level.bestScore).toBe(91)
    expect(level.attempts).toBe(1)
    expect(merged.games['civic-stack'].achievements).toContain('first-key')
  })

  it('awards the full achievement set for a perfect run through all levels', () => {
    let progress = createCivicProgress()
    for (let level = 1; level <= 12; level += 1) {
      progress = recordCivicRun(
        progress,
        level,
        outcome(true, 3, 95, 0.6, 0),
      )
    }
    expect(getCivicCompletedCount(progress)).toBe(12)
    expect(getCivicTotalStars(progress)).toBe(36)
    const achievements = progress.games['civic-stack'].achievements
    expect(achievements).toContain('city-architect')
    expect(achievements).toContain('perfect-city')
    expect(achievements).toContain('star-grid')
    expect(achievements).toContain('boss-solver')
    expect(achievements).toContain('incident-ready')
  })
})

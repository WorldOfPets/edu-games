import { describe, expect, it } from 'vitest'
import {
  CHAPTERS,
  LEVEL_SECONDS,
  LEVELS,
  MIN_REPLICAS,
  RUN_SECONDS,
  SERVICE_IDS,
  ZONES,
  allLinks,
  canRun,
  capacityFor,
  chapterAt,
  costOf,
  createBuild,
  emptyLinks,
  evaluate,
  formatClock,
  formatPercent,
  isBossLevel,
  isStormZone,
  linkForPair,
  placementComplete,
  starsForCost,
  stormZonesOf,
  surgeOf,
  twistOf,
} from '../../src/arcade/archipelago-arcade'
import type {
  Build,
  Links,
  LevelDef,
  ServiceId,
  ZoneId,
} from '../../src/arcade/archipelago-arcade'

type Placement = Record<ServiceId, [ZoneId, number]>

function buildOn(placements: Placement): Build {
  const build = createBuild({
    edge: placements.edge[1],
    app: placements.app[1],
    data: placements.data[1],
  })
  SERVICE_IDS.forEach((id) => {
    build[id].zone = placements[id][0]
  })
  return build
}

/** Cheapest three-star build for every level. */
const SOLUTIONS: Record<number, Placement> = {
  1: { edge: ['mist', 1], app: ['basalt', 1], data: ['coral', 1] },
  2: { edge: ['mist', 2], app: ['basalt', 1], data: ['coral', 1] },
  3: { edge: ['mist', 2], app: ['basalt', 1], data: ['coral', 2] },
  4: { edge: ['mist', 2], app: ['basalt', 2], data: ['coral', 2] },
  5: { edge: ['mist', 2], app: ['basalt', 2], data: ['coral', 1] },
  6: { edge: ['mist', 3], app: ['basalt', 2], data: ['coral', 2] },
  7: { edge: ['mist', 2], app: ['basalt', 2], data: ['coral', 3] },
  8: { edge: ['mist', 2], app: ['basalt', 3], data: ['coral', 2] },
  9: { edge: ['mist', 2], app: ['basalt', 2], data: ['coral', 3] },
  10: { edge: ['mist', 3], app: ['basalt', 3], data: ['coral', 2] },
  11: { edge: ['mist', 3], app: ['basalt', 2], data: ['coral', 3] },
  12: { edge: ['mist', 3], app: ['basalt', 3], data: ['coral', 3] },
}

const links: Links = allLinks()

function solutionFor(levelIndex: number): Build {
  return buildOn(SOLUTIONS[levelIndex + 1])
}

describe('archipelago campaign', () => {
  it('has twelve 60-second levels in three chapters of four', () => {
    expect(LEVELS).toHaveLength(12)
    expect(LEVELS.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    expect(LEVEL_SECONDS).toBe(60)
    expect(RUN_SECONDS).toBe(5)
    expect(CHAPTERS).toHaveLength(3)
    for (const chapter of CHAPTERS) {
      expect(LEVELS.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(new Set(LEVELS.map((level) => level.seed)).size).toBe(12)
    expect(LEVELS.filter((level) => isBossLevel(level)).map((level) => level.id)).toEqual([12])
    for (const level of LEVELS) {
      expect(level.budget).toBeGreaterThan(0)
      expect(level.threeStarCost).toBeLessThanOrEqual(level.twoStarCost)
      expect(level.twoStarCost).toBeLessThanOrEqual(level.budget)
      expect(level.brief.split(/\s+/).length).toBeLessThan(40)
    }
  })

  it('escalates traffic across the campaign', () => {
    expect(LEVELS[0].traffic).toBeLessThan(LEVELS[3].traffic)
    expect(LEVELS[4].traffic).toBeLessThan(LEVELS[7].traffic)
    expect(LEVELS[8].traffic).toBeLessThan(LEVELS[11].traffic)
  })

  it('adds one chapter twist at a time', () => {
    expect(twistOf(LEVELS[0])).toBe('calm')
    expect(twistOf(LEVELS[1])).toBe('surge')
    expect(twistOf(LEVELS[4])).toBe('storm')
    expect(twistOf(LEVELS[8])).toBe('double')
    expect(twistOf(LEVELS[11])).toBe('double')
    expect(chapterAt(1).twist).toBe('surge')
    expect(chapterAt(2).twist).toBe('storm')
    expect(chapterAt(3).twist).toBe('double')
    expect(stormZonesOf(LEVELS[0])).toEqual([])
    expect(stormZonesOf(LEVELS[1])).toEqual([])
    expect(stormZonesOf(LEVELS[4])).toEqual(['basalt'])
    expect(stormZonesOf(LEVELS[8])).toEqual(['basalt', 'coral'])
    expect(stormZonesOf(LEVELS[11])).toEqual(['basalt', 'coral'])
    expect(isStormZone(LEVELS[10], 'mist')).toBe(true)
    expect(isStormZone(LEVELS[10], 'basalt')).toBe(false)
    expect(surgeOf(LEVELS[0])).toBe(1)
    expect(surgeOf(LEVELS[11])).toBeCloseTo(1.15, 6)
  })

  it('maps every service pair to one canonical link', () => {
    expect(linkForPair('edge', 'app')).toBe('edgeApp')
    expect(linkForPair('app', 'edge')).toBe('edgeApp')
    expect(linkForPair('app', 'data')).toBe('appData')
    expect(linkForPair('data', 'app')).toBe('appData')
    expect(linkForPair('edge', 'data')).toBeNull()
    expect(linkForPair('data', 'edge')).toBeNull()
  })
})

describe('build economy', () => {
  it('charges only for deployed services', () => {
    expect(costOf(createBuild())).toBe(0)
    expect(costOf(solutionFor(0))).toBe(230)
    expect(costOf(solutionFor(3))).toBe(460)
    expect(costOf(solutionFor(11))).toBe(690)
  })

  it('needs three placements and two links before a run', () => {
    const build = createBuild()
    expect(placementComplete(build)).toBe(false)
    expect(canRun(build, emptyLinks())).toBe(false)
    build.edge.zone = 'mist'
    build.edge.replicas = MIN_REPLICAS
    build.app.zone = 'basalt'
    build.data.zone = 'coral'
    expect(placementComplete(build)).toBe(true)
    expect(canRun(build, emptyLinks())).toBe(false)
    expect(canRun(build, links)).toBe(true)
  })

  it('applies a 25 percent site bonus only to the island speciality', () => {
    expect(capacityFor('app', { zone: 'basalt', replicas: 1 }, [], false)).toBe(100)
    expect(capacityFor('edge', { zone: 'basalt', replicas: 1 }, [], false)).toBe(60)
    expect(capacityFor('data', { zone: 'coral', replicas: 1 }, [], false)).toBe(93.75)
  })

  it('loses one replica on each storm island and keeps the rest alive', () => {
    expect(capacityFor('edge', { zone: 'mist', replicas: 1 }, ['mist'], true)).toBe(0)
    expect(capacityFor('edge', { zone: 'mist', replicas: 2 }, ['mist'], true)).toBe(75)
    expect(capacityFor('edge', { zone: 'mist', replicas: 3 }, ['mist'], true)).toBe(150)
    expect(capacityFor('edge', { zone: 'coral', replicas: 1 }, ['mist'], true)).toBe(60)
    expect(
      capacityFor('app', { zone: 'basalt', replicas: 3 }, ['basalt', 'coral'], true),
    ).toBe(200)
    expect(
      capacityFor('data', { zone: 'coral', replicas: 3 }, ['basalt', 'coral'], true),
    ).toBe(187.5)
    expect(
      capacityFor('edge', { zone: 'mist', replicas: 3 }, ['basalt', 'coral'], true),
    ).toBe(225)
  })
})

describe('level solutions', () => {
  it('passes every level with its cheapest three-star build', () => {
    LEVELS.forEach((level, index) => {
      const result = evaluate(solutionFor(index), links, level)
      expect(result.passed, `level ${level.id}: ${result.reason}`).toBe(true)
      expect(result.stars, `level ${level.id} stars`).toBe(3)
      expect(result.cost).toBeLessThanOrEqual(level.threeStarCost)
      expect(result.sla + 1e-9).toBeGreaterThanOrEqual(level.slaTarget)
      expect(result.reason).toBe('SLA held.')
    })
  })

  it('passes level one with one replica per tier on the right sites', () => {
    const result = evaluate(solutionFor(0), links, LEVELS[0])
    expect(result.missing).toBeNull()
    expect(result.cost).toBe(230)
    expect(result.capacityCalm).toBe(75)
    expect(result.sla).toBeCloseTo(75 / 76, 6)
    expect(result.passed).toBe(true)
    expect(result.stars).toBe(3)
    expect(result.queueAt).toBe('edge')
    expect(result.reason).toBe('SLA held.')
  })

  it('fails level one when the edge misses its site bonus', () => {
    const build = buildOn({
      edge: ['basalt', 1],
      app: ['coral', 1],
      data: ['mist', 1],
    })
    const result = evaluate(build, links, LEVELS[0])
    expect(result.passed).toBe(false)
    expect(result.sla).toBeLessThan(LEVELS[0].slaTarget)
    expect(result.reason).toContain('LINK')
  })

  it('explains a missed surge with one phrase', () => {
    const build = buildOn({
      edge: ['mist', 1],
      app: ['basalt', 1],
      data: ['coral', 1],
    })
    const result = evaluate(build, links, LEVELS[1])
    expect(result.passed).toBe(false)
    expect(result.surge).toBeCloseTo(1.1, 6)
    expect(result.lateTraffic).toBeCloseTo(96.8, 6)
    expect(result.sla).toBeLessThan(LEVELS[1].slaTarget)
    expect(result.reason).toBe("LINK can't hold the surge.")
  })

  it('shows the storm failure when the application is not replicated', () => {
    const build = buildOn({
      edge: ['mist', 2],
      app: ['basalt', 1],
      data: ['coral', 1],
    })
    const result = evaluate(build, links, LEVELS[4])
    expect(result.passed).toBe(false)
    expect(result.downAt).toBe('app')
    expect(result.sla).toBeCloseTo((3 * (93.75 / 96)) / 5, 6)
    expect(result.reason).toBe('CORE down on BASALT.')
  })

  it('fails the twin-storm boss when one tier is not tripled', () => {
    const build = buildOn({
      edge: ['mist', 3],
      app: ['basalt', 3],
      data: ['coral', 2],
    })
    const result = evaluate(build, links, LEVELS[11])
    expect(result.passed).toBe(false)
    expect(result.downAt).toBeNull()
    expect(result.queueAt).toBe('data')
    expect(result.sla).toBeLessThan(LEVELS[11].slaTarget)
    expect(result.reason).toBe('DATA is the bottleneck.')
  })

  it('fails a passing SLA when the build is over budget', () => {
    const result = evaluate(solutionFor(0), links, LEVELS[0])
    expect(result.passed).toBe(true)
    const expensive = buildOn({
      edge: ['mist', 3],
      app: ['basalt', 3],
      data: ['coral', 3],
    })
    const over = evaluate(expensive, links, LEVELS[0])
    expect(over.sla).toBeGreaterThanOrEqual(LEVELS[0].slaTarget)
    expect(over.cost).toBe(690)
    expect(over.passed).toBe(false)
    expect(over.reason).toBe('$690 > $460 budget.')
  })

  it('explains missing placements and links before a run', () => {
    const empty = createBuild()
    empty.edge.zone = 'mist'
    const incomplete = evaluate(empty, emptyLinks(), LEVELS[0])
    expect(incomplete.missing).toBe('place')
    expect(incomplete.reason).toBe('Place three services.')
    expect(incomplete.passed).toBe(false)

    const placed = solutionFor(0)
    const unlinked = evaluate(placed, emptyLinks(), LEVELS[0])
    expect(unlinked.missing).toBe('link')
    expect(unlinked.reason).toBe('Connect the chain.')
    expect(unlinked.sla).toBe(0)
  })

  it('awards stars for cheaper builds and one star above the budget only when passed', () => {
    const level = LEVELS[0]
    expect(starsForCost(level, 230)).toBe(3)
    expect(starsForCost(level, 340)).toBe(2)
    expect(starsForCost(level, 390)).toBe(1)
    expect(starsForCost(level, 461)).toBe(0)
  })
})

describe('formatting', () => {
  it('formats the level clock', () => {
    expect(formatClock(60_000)).toBe('1:00')
    expect(formatClock(59_001)).toBe('1:00')
    expect(formatClock(59_000)).toBe('0:59')
    expect(formatClock(0)).toBe('0:00')
  })

  it('formats SLA ratios with one decimal only when needed', () => {
    expect(formatPercent(1)).toBe('100%')
    expect(formatPercent(0.96)).toBe('96%')
    expect(formatPercent(75 / 76)).toBe('98.7%')
    expect(formatPercent(0.9947)).toBe('99.5%')
  })

  it('exposes all three islands and their speciality', () => {
    expect(ZONES.map((zone) => zone.bonus)).toEqual(['app', 'data', 'edge'])
    expect(ZONES.map((zone) => zone.letter)).toEqual(['A', 'B', 'C'])
  })

  it('keeps the level helper bounded', () => {
    const level: LevelDef = LEVELS[11]
    expect(level.stormZone).not.toBeNull()
    expect(level.secondStormZone).not.toBeNull()
  })
})

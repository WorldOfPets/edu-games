import { describe, expect, it } from 'vitest'
import {
  LEVEL_SECONDS,
  LEVELS,
  MIN_REPLICAS,
  RUN_SECONDS,
  SERVICE_IDS,
  ZONES,
  allLinks,
  canRun,
  capacityFor,
  costOf,
  createBuild,
  emptyLinks,
  evaluate,
  formatClock,
  formatPercent,
  linkForPair,
  placementComplete,
  starsForCost,
} from '../../src/arcade/archipelago-arcade'
import type { Build, Links, ServiceId, ZoneId } from '../../src/arcade/archipelago-arcade'

function buildOn(
  placements: Record<ServiceId, [ZoneId, number]>,
): Build {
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

const level1Build = (): Build =>
  buildOn({
    edge: ['mist', 1],
    app: ['basalt', 1],
    data: ['coral', 1],
  })

const level2Build = (): Build =>
  buildOn({
    edge: ['mist', 2],
    app: ['basalt', 2],
    data: ['coral', 1],
  })

const level3Build = (): Build =>
  buildOn({
    edge: ['mist', 3],
    app: ['basalt', 2],
    data: ['coral', 2],
  })

const links: Links = allLinks()

describe('archipelago levels', () => {
  it('has three escalating 60-second levels', () => {
    expect(LEVELS).toHaveLength(3)
    expect(LEVELS.map((level) => level.id)).toEqual([1, 2, 3])
    expect(LEVEL_SECONDS).toBe(60)
    expect(RUN_SECONDS).toBe(5)
    for (const level of LEVELS) {
      expect(level.budget).toBeGreaterThan(0)
      expect(level.threeStarCost).toBeLessThanOrEqual(level.twoStarCost)
      expect(level.twoStarCost).toBeLessThanOrEqual(level.budget)
      expect(level.brief.split(/\s+/).length).toBeLessThan(20)
    }
    expect(LEVELS[0].stormZone).toBeNull()
    expect(LEVELS[1].stormZone).toBe('basalt')
    expect(LEVELS[2].stormZone).toBe('mist')
    expect(LEVELS[0].traffic).toBeLessThan(LEVELS[1].traffic)
    expect(LEVELS[1].traffic).toBeLessThan(LEVELS[2].traffic)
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
    const empty = createBuild()
    expect(costOf(empty)).toBe(0)
    expect(costOf(level1Build())).toBe(230)
    expect(costOf(level2Build())).toBe(350)
    expect(costOf(level3Build())).toBe(500)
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
    const slot = { zone: 'basalt' as ZoneId, replicas: 1 }
    expect(capacityFor('app', slot, null, false)).toBe(100)
    expect(capacityFor('edge', slot, null, false)).toBe(60)
    expect(capacityFor('data', { zone: 'coral', replicas: 1 }, null, false)).toBe(93.75)
  })

  it('loses one replica in a storm and keeps the rest alive', () => {
    expect(capacityFor('edge', { zone: 'mist', replicas: 1 }, 'mist', true)).toBe(0)
    expect(capacityFor('edge', { zone: 'mist', replicas: 2 }, 'mist', true)).toBe(75)
    expect(capacityFor('edge', { zone: 'mist', replicas: 3 }, 'mist', true)).toBe(150)
    expect(capacityFor('edge', { zone: 'coral', replicas: 1 }, 'mist', true)).toBe(60)
  })
})

describe('level solutions', () => {
  it('passes level one with one replica per tier on the right sites', () => {
    const result = evaluate(level1Build(), links, LEVELS[0])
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

  it('passes level two only after reinforcing the storm island', () => {
    const result = evaluate(level2Build(), links, LEVELS[1])
    expect(result.cost).toBe(350)
    expect(result.capacityCalm).toBeCloseTo(93.75, 5)
    expect(result.capacityStorm).toBeCloseTo(93.75, 5)
    expect(result.sla).toBe(1)
    expect(result.passed).toBe(true)
    expect(result.stars).toBe(3)
  })

  it('shows the storm failure when the application is not replicated', () => {
    const build = buildOn({
      edge: ['mist', 2],
      app: ['basalt', 1],
      data: ['coral', 1],
    })
    const result = evaluate(build, links, LEVELS[1])
    expect(result.passed).toBe(false)
    expect(result.downAt).toBe('app')
    expect(result.sla).toBeCloseTo(3 / 5, 6)
    expect(result.reason).toBe('CORE down on BASALT.')
  })

  it('passes level three with all three tiers reinforced', () => {
    const result = evaluate(level3Build(), links, LEVELS[2])
    expect(result.cost).toBe(500)
    expect(result.capacityCalm).toBeCloseTo(187.5, 5)
    expect(result.capacityStorm).toBeCloseTo(150, 5)
    expect(result.sla).toBeCloseTo((3 + 2 * (150 / 152)) / 5, 6)
    expect(result.passed).toBe(true)
    expect(result.stars).toBe(3)
    expect(result.reason).toBe('SLA held.')
  })

  it('misses level three when the edge is only doubled', () => {
    const build = buildOn({
      edge: ['mist', 2],
      app: ['basalt', 2],
      data: ['coral', 2],
    })
    const result = evaluate(build, links, LEVELS[2])
    expect(result.passed).toBe(false)
    expect(result.sla).toBeLessThan(LEVELS[2].slaTarget)
    expect(result.queueAt).toBe('edge')
    expect(result.reason).toBe('LINK is the bottleneck.')
  })

  it('fails a passing SLA when the build is over budget', () => {
    const build = buildOn({
      edge: ['mist', 3],
      app: ['basalt', 3],
      data: ['coral', 3],
    })
    const result = evaluate(build, links, LEVELS[2])
    expect(result.sla).toBeGreaterThanOrEqual(LEVELS[2].slaTarget)
    expect(result.cost).toBe(690)
    expect(result.passed).toBe(false)
    expect(result.reason).toBe('$690 > $600 budget.')
  })

  it('explains missing placements and links before a run', () => {
    const empty = createBuild()
    empty.edge.zone = 'mist'
    const incomplete = evaluate(empty, emptyLinks(), LEVELS[0])
    expect(incomplete.missing).toBe('place')
    expect(incomplete.reason).toBe('Place three services.')
    expect(incomplete.passed).toBe(false)

    const placed = level1Build()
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
})

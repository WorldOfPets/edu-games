import { describe, expect, it } from 'vitest'
import {
  LEVELS,
  ROUND_SECONDS,
  SERVICES,
  activeEvent,
  demandEntries,
  emptyPlan,
  formatClock,
  linkExists,
  nodeAt,
  paletteLimit,
  placeNode,
  planCost,
  removeNode,
  routeFor,
  simulate,
  toggleLink,
  type DistrictId,
  type Plan,
  type ServiceKind,
} from '../../src/arcade/civic-stack-game'

function planFor(
  levelIndex: number,
  nodes: Array<[DistrictId, ServiceKind]>,
  links: Array<[DistrictId, DistrictId]>,
): Plan {
  const level = LEVELS[levelIndex]
  let plan = emptyPlan()
  for (const [district, kind] of nodes) {
    const edit = placeNode(level, plan, kind, district)
    if (edit.issue) throw new Error(`place ${kind} at ${district}: ${edit.issue}`)
    plan = edit.plan
  }
  for (const [a, b] of links) {
    const edit = toggleLink(level, plan, a, b)
    if (edit.issue) throw new Error(`link ${a}-${b}: ${edit.issue}`)
    plan = edit.plan
  }
  return plan
}

const L1 = planFor(
  0,
  [
    ['center', 'identity'],
    ['river', 'identity'],
  ],
  [['center', 'station']],
)

const L2 = planFor(
  1,
  [
    ['center', 'identity'],
    ['industry', 'identity'],
    ['river', 'health'],
    ['station', 'health'],
  ],
  [['station', 'river']],
)

const L3 = planFor(
  2,
  [
    ['center', 'identity'],
    ['north', 'payments'],
    ['port', 'payments'],
    ['river', 'health'],
    ['industry', 'health'],
  ],
  [
    ['station', 'center'],
    ['center', 'north'],
  ],
)

describe('the three nights', () => {
  it('ships three escalating levels of exactly sixty seconds', () => {
    expect(LEVELS).toHaveLength(3)
    expect(ROUND_SECONDS).toBe(60)
    expect(LEVELS.map((level) => level.id)).toEqual([1, 2, 3])
    expect(LEVELS[0].events).toHaveLength(0)
    expect(LEVELS[1].events[0].kind).toBe('blackout')
    expect(LEVELS[2].events.length).toBeGreaterThanOrEqual(2)
  })

  it('only asks for services that exist in the palette', () => {
    for (const level of LEVELS) {
      for (const entry of demandEntries(level)) {
        expect(paletteLimit(level, entry.service)).toBeGreaterThan(0)
        expect(SERVICES[entry.service].capacity).toBeGreaterThan(0)
      }
    }
  })

  it('has a demand and a budget that require a decision', () => {
    for (const level of LEVELS) {
      const demand = demandEntries(level).reduce((total, entry) => total + entry.amount, 0)
      expect(demand).toBeGreaterThan(0)
      expect(level.budget).toBeGreaterThan(0)
      expect(level.budget).toBeLessThan(500)
    }
  })
})

describe('building the stack', () => {
  it('allows one service per district and respects palette limits', () => {
    const level = LEVELS[0]
    const first = placeNode(level, emptyPlan(), 'identity', 'center')
    expect(first.issue).toBeNull()
    expect(first.plan.nodes).toHaveLength(1)

    const second = placeNode(level, first.plan, 'identity', 'center')
    expect(second.issue).toBe('occupied')

    const withTwo = placeNode(level, first.plan, 'identity', 'river').plan
    const third = placeNode(level, withTwo, 'identity', 'station')
    expect(third.issue).toBe('limit')
  })

  it('prices services and links and allows an over-budget plan', () => {
    const level = LEVELS[0]
    const plan = planFor(
      0,
      [
        ['center', 'identity'],
        ['river', 'identity'],
      ],
      [
        ['center', 'station'],
        ['river', 'station'],
      ],
    )
    expect(planCost(plan)).toBe(SERVICES.identity.cost * 2 + 9 * 2)
    expect(planCost(plan)).toBeGreaterThan(level.budget)
    expect(simulate(level, plan).budgetPass).toBe(false)
  })

  it('toggles links and refuses self-links', () => {
    const level = LEVELS[0]
    const added = toggleLink(level, emptyPlan(), 'center', 'river')
    expect(linkExists(added.plan, 'river', 'center')).toBe(true)
    const removed = toggleLink(level, added.plan, 'river', 'center')
    expect(linkExists(removed.plan, 'center', 'river')).toBe(false)
    expect(toggleLink(level, emptyPlan(), 'center', 'center').issue).toBe('same')
  })

  it('removes a node but keeps the network it was attached to', () => {
    const plan = planFor(0, [['center', 'identity']], [['center', 'river']])
    const next = removeNode(plan, 'center')
    expect(nodeAt(next, 'center')).toBeUndefined()
    expect(next.links).toHaveLength(1)
  })
})

describe('routes and coverage', () => {
  it('finds the nearest matching node through the link graph', () => {
    expect(routeFor(L1, 'station', 'identity')).toEqual(['station', 'center'])
    expect(routeFor(L1, 'industry', 'identity')).toEqual(['industry'])
  })

  it('runs a clean first night with queues, coverage and a three-star day', () => {
    const simulation = simulate(LEVELS[0], L1)
    expect(simulation.passed).toBe(true)
    expect(simulation.stars).toBe(3)
    expect(simulation.coverage).toBe(1)
    expect(simulation.latencyMs).toBeLessThan(LEVELS[0].latencyMs)
    expect(simulation.peakQueue).toBeGreaterThan(0)
    expect(simulation.ticks).toHaveLength(12)
  })

  it('fails the first night when the third district is not linked', () => {
    const unlinked = planFor(
      0,
      [
        ['center', 'identity'],
        ['river', 'identity'],
      ],
      [],
    )
    const simulation = simulate(LEVELS[0], unlinked)
    expect(simulation.passed).toBe(false)
    expect(simulation.coveragePass).toBe(false)
    expect(simulation.reason).toContain('Station')
  })

  it('turns an empty map into a visible failure, not a crash', () => {
    const simulation = simulate(LEVELS[0], emptyPlan())
    expect(simulation.passed).toBe(false)
    expect(simulation.coverage).toBe(0)
    expect(simulation.stars).toBe(0)
    expect(simulation.reason.length).toBeGreaterThan(0)
  })
})

describe('blackout and pressure', () => {
  it('takes the station node offline and restores it after the blackout', () => {
    const event = LEVELS[1].events[0]
    expect(activeEvent(LEVELS[1], event.atTick - 1)).toBeNull()
    expect(activeEvent(LEVELS[1], event.atTick)).toBe(event)
    expect(activeEvent(LEVELS[1], event.atTick + event.duration - 1)).toBe(event)
    expect(activeEvent(LEVELS[1], event.atTick + event.duration)).toBeNull()

    const simulation = simulate(LEVELS[1], L2)
    expect(simulation.ticks[event.atTick - 1].dark).toBe('station')
    expect(simulation.ticks[event.atTick - 1].nodes.station.offline).toBe(true)
    expect(simulation.ticks[event.atTick + event.duration - 2]?.dark ?? null).toBe('station')
    expect(simulation.ticks[event.atTick + event.duration - 1]?.dark ?? null).toBeNull()
    expect(simulation.passed).toBe(true)
  })

  it('fails the second night if the dark station has no route', () => {
    const noLink = planFor(
      1,
      [
        ['center', 'identity'],
        ['industry', 'identity'],
        ['river', 'health'],
        ['station', 'health'],
      ],
      [],
    )
    const simulation = simulate(LEVELS[1], noLink)
    expect(simulation.passed).toBe(false)
    expect(simulation.reason).toContain('Station')
  })

  it('still passes the second night with a care team outside the station', () => {
    const outOfStation = planFor(
      1,
      [
        ['center', 'identity'],
        ['industry', 'identity'],
        ['river', 'health'],
        ['north', 'health'],
      ],
      [['station', 'river']],
    )
    expect(simulate(LEVELS[1], outOfStation).passed).toBe(true)
  })

  it('runs the boss night and punishes putting the only key in the blackout', () => {
    expect(simulate(LEVELS[2], L3).passed).toBe(true)
    expect(simulate(LEVELS[2], L3).stars).toBe(3)

    const keyAtStation = planFor(
      2,
      [
        ['station', 'identity'],
        ['north', 'payments'],
        ['port', 'payments'],
        ['river', 'health'],
        ['industry', 'health'],
      ],
      [
        ['station', 'center'],
        ['center', 'north'],
      ],
    )
    const failed = simulate(LEVELS[2], keyAtStation)
    expect(failed.passed).toBe(false)
    expect(failed.coveragePass).toBe(false)
    expect(failed.reason).toContain('dark')
  })

  it('is deterministic and reports queues and latency in every tick', () => {
    const first = simulate(LEVELS[2], L3)
    const second = simulate(LEVELS[2], L3)
    expect(JSON.stringify(first)).toBe(JSON.stringify(second))
    expect(first.ticks.every((tick) => tick.latencyMs >= 0 && tick.queue >= 0)).toBe(true)
    expect(first.ticks.some((tick) => tick.queue > 0)).toBe(true)
  })
})

describe('clock', () => {
  it('formats the round clock without going negative', () => {
    expect(formatClock(60_000)).toBe('1:00')
    expect(formatClock(59_100)).toBe('1:00')
    expect(formatClock(9_000)).toBe('0:09')
    expect(formatClock(-500)).toBe('0:00')
  })
})

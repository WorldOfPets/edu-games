import { describe, expect, it } from 'vitest'
import {
  ARCADE_LEVELS,
  FAIL_COPY,
  LEVEL_MS,
  MINUTE_BUDGET,
  advanceMinute,
  bridgeCount,
  clockAt,
  createRun,
  deliverFact,
  factById,
  factsForRole,
  healthPercent,
  isFactUnlocked,
  readyOfRole,
  startRun,
  starsFor,
  tickRun,
  waitingSlots,
} from '../../src/arcade/crisis-bridge-game'
import { ROLE_IDS } from '../../src/games/crisis-bridge/types'

function fresh(levelIndex = 0) {
  const level = ARCADE_LEVELS[levelIndex]
  const run = startRun(createRun(level))
  return { level, run }
}

describe('crisis bridge arcade content', () => {
  it('builds three compact levels from the crisis-bridge curriculum', () => {
    expect(ARCADE_LEVELS).toHaveLength(3)
    for (const level of ARCADE_LEVELS) {
      expect(level.nodes).toHaveLength(6)
      expect(level.slots).toHaveLength(3)
      expect(level.facts.length).toBeGreaterThanOrEqual(5)
      expect(level.code).toMatch(/^MRD-/)
      expect(level.clockLabel).toMatch(/^\d{2}:\d{2}$/)
      expect(level.source).toBeGreaterThanOrEqual(0)
      expect(level.support).toBeGreaterThanOrEqual(0)
    }
  })

  it('gives every role facts and every bridge answer a real fact', () => {
    for (const level of ARCADE_LEVELS) {
      for (const role of ROLE_IDS) {
        expect(factsForRole(level, role).length).toBeGreaterThan(0)
      }
      for (const slot of level.slots) {
        expect(slot.answers.length).toBeGreaterThan(0)
        for (const answerId of slot.answers) {
          expect(factById(level, answerId)).toBeDefined()
        }
      }
    }
  })

  it('keeps one answer per level available at minute zero', () => {
    for (const level of ARCADE_LEVELS) {
      const available = level.slots.filter((slot) =>
        slot.answers.some((answerId) => {
          const fact = factById(level, answerId)
          return fact ? isFactUnlocked(fact, 0) : false
        }),
      )
      expect(available.length).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('crisis bridge arcade run rules', () => {
  it('starts on the brief and switches to a 60 second playing run', () => {
    const { level, run } = fresh()
    expect(createRun(level).phase).toBe('brief')
    expect(run.phase).toBe('playing')
    expect(run.timeLeftMs).toBe(LEVEL_MS)
    expect(run.minutes).toBe(0)
    expect(run.nodes).toEqual(level.nodes.map((node) => node.startHealth))
    expect(bridgeCount(run)).toBe(0)
  })

  it('pulses the map and charges a price for withheld ready facts', () => {
    const { level, run } = fresh(0)
    expect(waitingSlots(level, run)).toEqual([0, 1])

    const next = advanceMinute(level, run)
    expect(next.run.minutes).toBe(1)
    expect(next.run.pulses).toBe(1)
    expect(next.withheld).toBe(2)
    expect(next.run.withheld).toBe(2)
    expect(next.run.notice).toContain('Ждут: 2')
    expect(next.run.nodes.some((health, index) => health < run.nodes[index])).toBe(true)
  })

  it('does not charge withholding for facts that are still locked', () => {
    let { level, run } = fresh(0)
    let delivered = deliverFact(level, run, 'f1-zone')
    expect(delivered.outcome).toBe('filled')
    run = delivered.run
    delivered = deliverFact(level, run, 'f1-release')
    expect(delivered.outcome).toBe('filled')
    run = delivered.run
    expect(waitingSlots(level, run)).toEqual([])

    const first = advanceMinute(level, run)
    expect(first.withheld).toBe(0)
    expect(first.run.minutes).toBe(1)
    expect(first.run.withheld).toBe(0)
    const second = advanceMinute(level, first.run)
    expect(second.withheld).toBe(0)
    expect(second.run.minutes).toBe(2)
    expect(waitingSlots(level, second.run)).toEqual([2])
  })

  it('closes the bridge after three correct facts', () => {
    let { level, run } = fresh(0)
    run = deliverFact(level, run, 'f1-zone').run
    run = deliverFact(level, run, 'f1-release').run
    run = advanceMinute(level, run).run
    run = advanceMinute(level, run).run
    expect(waitingSlots(level, run)).toEqual([2])

    const result = deliverFact(level, run, 'f1-synthetic')
    expect(result.outcome).toBe('won')
    expect(result.run.phase).toBe('won')
    expect(bridgeCount(result.run)).toBe(3)
    expect(result.run.stars).toBeGreaterThanOrEqual(1)
    expect(result.run.notice).toBe('Мост закрыт.')
  })

  it('delays the fix and damages the map for a wrong fact', () => {
    let { level, run } = fresh(0)
    run = advanceMinute(level, run).run
    const beforeMinutes = run.minutes
    const beforeSource = run.nodes[level.source]
    const result = deliverFact(level, run, 'f1-rto')

    expect(result.outcome).toBe('wrong')
    expect(result.delayed).toBe(true)
    expect(result.run.minutes).toBe(beforeMinutes + 1)
    expect(result.run.wrong).toBe(1)
    expect(result.run.rejected).toContain('f1-rto')
    expect(result.run.slots.every((slot) => slot === null)).toBe(true)
    expect(result.run.nodes[level.source]).toBeLessThan(beforeSource)
    expect(result.run.notice).toContain('Минута потеряна')
  })

  it('does not let a locked fact into the bridge', () => {
    const { level, run } = fresh(0)
    const result = deliverFact(level, run, 'f1-synthetic')
    expect(result.outcome).toBe('locked')
    expect(result.run.minutes).toBe(run.minutes)
    expect(result.run.wrong).toBe(0)
    expect(result.run.notice).toBe('Факт ещё закрыт.')
  })

  it('accepts the second valid answer for a span as a redundant fact, not a mistake', () => {
    let { level, run } = fresh(1)
    run = deliverFact(level, run, 'f2-real').run
    run = advanceMinute(level, run).run
    run = deliverFact(level, run, 'f2-source').run
    run = advanceMinute(level, run).run
    const redundant = deliverFact(level, run, 'f2-lag')

    expect(redundant.outcome).toBe('redundant')
    expect(redundant.run.wrong).toBe(0)
    expect(redundant.run.minutes).toBe(run.minutes)
    expect(redundant.run.rejected).toContain('f2-lag')
    expect(redundant.run.notice).toBe('Мост уже знает это.')
  })

  it('keeps only one answer visible per role when the card is available', () => {
    const { level, run } = fresh(2)
    const engineer = readyOfRole(level, run, 'engineer')
    expect(engineer.map((fact) => fact.id)).toContain('f3-dupes')
    expect(engineer.map((fact) => fact.id)).not.toContain('f3-cause')
  })

  it('ends the run when the shift timer reaches zero', () => {
    const { run } = fresh()
    const lost = tickRun(run, LEVEL_MS + 1000)
    expect(lost.phase).toBe('lost')
    expect(lost.failReason).toBe('shift')
    expect(lost.timeLeftMs).toBe(0)
    expect(lost.notice).toBe('Смена кончилась.')
  })

  it('ends the run at minute fifteen', () => {
    let { level, run } = fresh(2)
    for (let index = 0; index < MINUTE_BUDGET; index += 1) {
      const result = advanceMinute(level, run)
      run = result.run
      if (run.phase === 'lost') break
    }
    expect(run.phase).toBe('lost')
    expect(['clock', 'systems']).toContain(run.failReason)
  })

  it('awards fewer stars for a noisy or damaged run', () => {
    const { level, run } = fresh(0)
    const clean = {
      ...run,
      phase: 'won' as const,
      minutes: 3,
      nodes: level.nodes.map(() => 90),
      wrong: 0,
      withheld: 0,
    }
    expect(starsFor(clean)).toBe(3)
    expect(starsFor({ ...clean, wrong: 1 })).toBe(2)
    expect(starsFor({ ...clean, nodes: level.nodes.map(() => 20) })).toBe(1)
    expect(starsFor({ ...clean, phase: 'lost' })).toBe(0)
  })

  it('computes the incident clock across midnight', () => {
    expect(clockAt(ARCADE_LEVELS[0], 0)).toBe('22:41')
    expect(clockAt(ARCADE_LEVELS[0], 5)).toBe('22:46')
    expect(clockAt(ARCADE_LEVELS[2], 3)).toBe('00:15')
    expect(clockAt(ARCADE_LEVELS[2], 20)).toBe('00:32')
  })

  it('has failure copy for every failure mode', () => {
    expect(Object.keys(FAIL_COPY).sort()).toEqual(['clock', 'shift', 'systems'])
    for (const copy of Object.values(FAIL_COPY)) {
      expect(copy.title.length).toBeGreaterThan(0)
      expect(copy.line.length).toBeGreaterThan(0)
    }
  })

  it('reports a readable overall health percentage', () => {
    const { run } = fresh()
    expect(healthPercent(run)).toBeGreaterThan(0)
    expect(healthPercent({ ...run, nodes: [100, 100, 100, 100, 100, 100] })).toBe(100)
    expect(healthPercent({ ...run, nodes: [0, 0, 0, 0, 0, 0] })).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BUFFER,
  LEVELS,
  MACHINES,
  MAX_BUFFER,
  SHIFT_SECONDS,
  bottleneckSlot,
  canRun,
  clampBuffer,
  createShift,
  emptyPlan,
  formatCash,
  formatClock,
  judgeShift,
  planCost,
  planIsOverBudget,
  simulateShift,
  starsFor,
} from '../../src/arcade/flow-factory-game'
import type { LevelSpec, MachineId, Plan, ShiftResult } from '../../src/arcade/flow-factory-game'

function planOf(machines: MachineId[], buffers: number[]): Plan {
  return { slots: machines.map((machine, index) => ({ machine, buffer: buffers[index] })) }
}

function simulateWithRepairs(level: LevelSpec, plan: Plan, repairCount: number): ShiftResult {
  const shift = createShift(level, plan)
  let repaired = 0
  while (!shift.finished) {
    shift.step(50)
    const events = shift.drainEvents()
    for (const event of events) {
      if (event.type !== 'breakdown') continue
      if (repaired >= repairCount) continue
      if (shift.repair(event.slot)) repaired += 1
    }
  }
  return shift.result()
}

describe('level design', () => {
  it('ships three 60 second shifts with valid slots and breakdowns', () => {
    expect(LEVELS).toHaveLength(3)
    for (const level of LEVELS) {
      expect(level.seconds).toBe(SHIFT_SECONDS)
      expect(level.slots).toBeGreaterThanOrEqual(3)
      expect(level.slots).toBeLessThanOrEqual(4)
      expect(level.demand).toBe(level.stars[0])
      expect(level.stars[1]).toBeGreaterThan(level.stars[0])
      expect(level.stars[2]).toBeGreaterThan(level.stars[1])
      expect(level.budget).toBeGreaterThan(0)
      expect(level.palette.length).toBeGreaterThanOrEqual(level.slots)
      expect(level.breakdowns.length).toBeGreaterThan(0)
      for (const breakdown of level.breakdowns) {
        expect(breakdown.slot).toBeGreaterThanOrEqual(0)
        expect(breakdown.slot).toBeLessThan(level.slots)
        expect(breakdown.atSec).toBeGreaterThan(0)
        expect(breakdown.atSec).toBeLessThan(level.seconds)
        expect(breakdown.durationSec).toBeGreaterThan(0)
      }
    }
  })

  it('escalates demand and lets the fastest machines cost more', () => {
    expect(LEVELS[0].demand).toBeLessThan(LEVELS[1].demand)
    expect(LEVELS[1].demand).toBeLessThan(LEVELS[2].demand)
    expect(MACHINES.shear.cycleMs).toBeGreaterThan(MACHINES.press.cycleMs)
    expect(MACHINES.press.cycleMs).toBeGreaterThan(MACHINES.lathe.cycleMs)
    expect(MACHINES.lathe.cycleMs).toBeGreaterThan(MACHINES.mill.cycleMs)
    expect(MACHINES.mill.cycleMs).toBeGreaterThan(MACHINES.robot.cycleMs)
    expect(MACHINES.shear.cost).toBeLessThan(MACHINES.press.cost)
    expect(MACHINES.press.cost).toBeLessThan(MACHINES.lathe.cost)
    expect(MACHINES.lathe.cost).toBeLessThan(MACHINES.mill.cost)
    expect(MACHINES.mill.cost).toBeLessThan(MACHINES.robot.cost)
  })
})

describe('planning and budget', () => {
  it('starts every slot empty with a working default buffer', () => {
    const plan = emptyPlan(LEVELS[0])
    expect(plan.slots).toHaveLength(3)
    expect(plan.slots.every((slot) => slot.machine === null)).toBe(true)
    expect(plan.slots.every((slot) => slot.buffer === DEFAULT_BUFFER)).toBe(true)
    expect(planCost(LEVELS[0], plan)).toBe(0)
    expect(canRun(LEVELS[0], plan)).toBe(false)
  })

  it('prices machine cards and every buffer row', () => {
    const level = LEVELS[0]
    const plan = planOf(['press', 'lathe', 'shear'], [2, 4, 1])
    const expected =
      MACHINES.press.cost +
      MACHINES.lathe.cost +
      MACHINES.shear.cost +
      2 * level.bufferCost
    expect(planCost(level, plan)).toBe(expected)
    expect(planIsOverBudget(level, plan)).toBe(false)
    expect(canRun(level, plan)).toBe(true)
  })

  it('blocks a run until every slot is filled and the plan fits the budget', () => {
    const level = LEVELS[0]
    const incomplete = planOf(['press', 'press', 'press'], [2, 2, 2])
    incomplete.slots[2].machine = null
    expect(canRun(level, incomplete)).toBe(false)

    const tooExpensive = planOf(['lathe', 'lathe', 'lathe'], [2, 2, 2])
    expect(planIsOverBudget(level, tooExpensive)).toBe(true)
    expect(canRun(level, tooExpensive)).toBe(false)
  })

  it('clamps buffers between one and six', () => {
    expect(clampBuffer(0)).toBe(1)
    expect(clampBuffer(99)).toBe(MAX_BUFFER)
    expect(clampBuffer(3.4)).toBe(3)
  })

  it('finds the slowest machine, not the most expensive', () => {
    expect(bottleneckSlot(planOf(['lathe', 'press', 'mill'], [2, 2, 2]))).toBe(1)
    expect(bottleneckSlot(planOf(['shear', 'press', 'lathe'], [2, 2, 2]))).toBe(0)
    expect(bottleneckSlot(emptyPlan(LEVELS[1]))).toBe(-1)
  })
})

describe('shift simulation', () => {
  it('runs the full clock and delivers nothing on an empty line', () => {
    const result = simulateShift(LEVELS[0], emptyPlan(LEVELS[0]))
    expect(result.delivered).toBe(0)
    expect(result.elapsedMs).toBe(60_000)
    expect(result.verdict.passed).toBe(false)
  })

  it('is deterministic for the same level and plan', () => {
    const plan = planOf(['press', 'press', 'press'], [2, 2, 2])
    const first = simulateShift(LEVELS[0], plan)
    const second = simulateShift(LEVELS[0], plan)
    expect(first.delivered).toBe(second.delivered)
    expect(first.spent).toBe(second.spent)
    expect(first.verdict).toEqual(second.verdict)
  })

  it('breaks the scripted slot, then rebuilds on its own', () => {
    const level = LEVELS[0]
    const shift = createShift(level, planOf(['press', 'press', 'press'], [2, 2, 2]))
    while (shift.elapsedMs < 27_000) shift.step(50)
    expect(shift.snapshot().brokenSlots).toContain(0)
    while (shift.elapsedMs < 35_000) shift.step(50)
    expect(shift.snapshot().brokenSlots).not.toContain(0)
    expect(shift.finished).toBe(false)
    while (!shift.finished) shift.step(50)
    expect(shift.finished).toBe(true)
  })

  it('lets a player buy a faster rebuild and charges for it', () => {
    const level = LEVELS[0]
    const shift = createShift(level, planOf(['press', 'press', 'press'], [2, 2, 2]))
    while (shift.elapsedMs < 27_000) shift.step(50)
    expect(shift.snapshot().brokenSlots).toContain(0)
    const before = shift.spent
    expect(shift.repair(0)).toBe(true)
    expect(shift.spent).toBe(before + level.repairCost)
    expect(shift.repair(0)).toBe(false)
    for (let index = 0; index < 26; index += 1) shift.step(50)
    expect(shift.snapshot().brokenSlots).not.toContain(0)
  })

  it('turns extra buffer rows into throughput when the bottleneck is fed faster', () => {
    const level = LEVELS[0]
    const machines: MachineId[] = ['lathe', 'press', 'press']
    const lean = simulateShift(level, planOf(machines, [2, 2, 2]))
    const buffered = simulateShift(level, planOf(machines, [2, MAX_BUFFER, 2]))
    expect(buffered.delivered).toBeGreaterThan(lean.delivered)
    expect(buffered.spent).toBeGreaterThan(lean.spent)
  })

  it('keeps queues inside the configured buffer', () => {
    const level = LEVELS[0]
    const plan = planOf(['lathe', 'press', 'press'], [2, 4, 2])
    const shift = createShift(level, plan)
    let peak = 0
    while (!shift.finished) {
      shift.step(50)
      for (const station of shift.stations) {
        peak = Math.max(peak, station.queue.length)
        expect(station.queue.length).toBeLessThanOrEqual(station.bufferLimit)
      }
    }
    expect(peak).toBe(4)
  })
})

describe('judging', () => {
  it('uses demand and budget as separate gates', () => {
    const level = LEVELS[0]
    expect(judgeShift(level, 30, 1500)).toMatchObject({ passed: true, stars: 2 })
    expect(judgeShift(level, 35, 1500)).toMatchObject({ passed: true, stars: 3 })
    expect(judgeShift(level, 21, 1500)).toMatchObject({ passed: false, shortfall: 3, stars: 0 })
    expect(judgeShift(level, 30, 1800)).toMatchObject({ passed: false, overBy: 70, stars: 0 })
    expect(judgeShift(level, 21, 1800).reason).toContain('Short 3')
    expect(judgeShift(level, 21, 1800).reason).toContain('$70 over')
  })

  it('scales stars from demand to the three-star target', () => {
    const level = LEVELS[0]
    expect(starsFor(level, level.demand - 1)).toBe(0)
    expect(starsFor(level, level.demand)).toBe(1)
    expect(starsFor(level, level.stars[1] - 1)).toBe(1)
    expect(starsFor(level, level.stars[1])).toBe(2)
    expect(starsFor(level, level.stars[2])).toBe(3)
  })

  it('formats the clock and cash for the HUD', () => {
    expect(formatClock(60_000)).toBe('1:00')
    expect(formatClock(9_400)).toBe('0:10')
    expect(formatCash(1700)).toBe('$1,700')
  })
})

describe('all shifts are winnable', () => {
  it('clears shift one by buffering the bottleneck, not by repairing', () => {
    const level = LEVELS[0]
    const plan = planOf(['lathe', 'press', 'press'], [2, 3, 2])
    expect(planCost(level, plan)).toBe(level.budget)
    const result = simulateWithRepairs(level, plan, 0)
    expect(result.verdict.passed).toBe(true)
    expect(result.verdict.stars).toBe(3)

    const repairAttempt = simulateWithRepairs(level, plan, 1)
    expect(repairAttempt.delivered).toBeGreaterThan(result.delivered)
    expect(repairAttempt.verdict.passed).toBe(false)
    expect(repairAttempt.verdict.overBy).toBeGreaterThan(0)
  })

  it('clears shift two by balancing all four lathes and repairing once', () => {
    const level = LEVELS[1]
    const plan = planOf(['lathe', 'lathe', 'lathe', 'lathe'], [2, 2, 2, 2])
    expect(planCost(level, plan)).toBeLessThanOrEqual(level.budget)
    const result = simulateWithRepairs(level, plan, 1)
    expect(result.verdict.passed).toBe(true)
    expect(result.verdict.stars).toBe(3)
    expect(result.spent).toBeLessThanOrEqual(level.budget)
  })

  it('clears shift three with four mills and exactly one repair', () => {
    const level = LEVELS[2]
    const plan = planOf(['mill', 'mill', 'mill', 'mill'], [2, 2, 2, 2])
    expect(planCost(level, plan)).toBeLessThanOrEqual(level.budget)
    const oneRepair = simulateWithRepairs(level, plan, 1)
    expect(oneRepair.verdict.passed).toBe(true)
    expect(oneRepair.verdict.stars).toBe(3)
    expect(oneRepair.spent).toBeLessThanOrEqual(level.budget)

    const twoRepairs = simulateWithRepairs(level, plan, 2)
    expect(twoRepairs.delivered).toBeGreaterThan(oneRepair.delivered)
    expect(twoRepairs.verdict.passed).toBe(false)
    expect(twoRepairs.verdict.overBy).toBeGreaterThan(0)
  })

  it('offers no-buffer and buffered routes with different star outcomes on shift one', () => {
    const level = LEVELS[0]
    const leanPlan = planOf(['lathe', 'press', 'press'], [2, 2, 2])
    const lean = simulateShift(level, leanPlan)
    expect(lean.verdict.passed).toBe(true)
    expect(lean.verdict.stars).toBe(2)

    const bufferedPlan = planOf(['lathe', 'press', 'press'], [2, 3, 2])
    const buffered = simulateShift(level, bufferedPlan)
    expect(buffered.verdict.passed).toBe(true)
    expect(buffered.verdict.stars).toBe(3)
  })
})

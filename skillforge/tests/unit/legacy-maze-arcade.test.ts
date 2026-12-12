import { describe, expect, it } from 'vitest'
import {
  CORRECT_ORDER,
  DEPENDENCIES,
  LEVELS,
  LEVEL_SECONDS,
  MAX_STARS,
  OUTAGE_LIMIT,
  SYSTEM_IDS,
  SYSTEMS,
  formatClock,
  isCutoverReady,
  outageAfterMiss,
  outageAfterStale,
  placedCount,
  scoreLevel,
  starsFor,
  validateCutover,
} from '../../src/arcade/legacy-maze-rules'

function permutations<T>(values: readonly T[]): T[][] {
  if (values.length <= 1) return [[...values]]
  const result: T[][] = []
  values.forEach((value, index) => {
    const rest = [...values.slice(0, index), ...values.slice(index + 1)]
    for (const tail of permutations(rest)) result.push([value, ...tail])
  })
  return result
}

describe('legacy maze level design', () => {
  it('ships three escalating sixty-second cutovers', () => {
    expect(LEVELS).toHaveLength(3)
    expect(LEVELS.map((level) => level.id)).toEqual([1, 2, 3])
    expect(LEVELS.map((level) => level.seconds)).toEqual([60, 60, 60])
    expect(LEVEL_SECONDS).toBe(60)
    expect(MAX_STARS).toBe(9)
    expect(LEVELS[0].missOutage).toBeLessThan(LEVELS[1].missOutage)
    expect(LEVELS[1].missOutage).toBeLessThan(LEVELS[2].missOutage)
  })

  it('maps each level back to the production content', () => {
    expect(LEVELS.map((level) => level.sourceLevel)).toEqual([1, 2, 5])
    expect(LEVELS.map((level) => level.title)).toEqual(['AUDIT', 'HIDDEN LINKS', 'LIVE PILOT'])
  })

  it('introduces one obstacle at a time', () => {
    expect(LEVELS[0].hiddenEdge).toBeNull()
    expect(LEVELS[0].staleLink).toBe(false)
    expect(LEVELS[1].hiddenEdge).toBe('sklad-compass')
    expect(LEVELS[1].staleLink).toBe(false)
    expect(LEVELS[2].hiddenEdge).toBeNull()
    expect(LEVELS[2].staleLink).toBe(true)
    expect(LEVELS[2].staleOutage).toBeGreaterThan(0)
  })

  it('uses the three systems and three real dependencies', () => {
    expect(SYSTEM_IDS).toEqual(['orion', 'sklad', 'compass'])
    expect(DEPENDENCIES).toHaveLength(3)
    expect(DEPENDENCIES.map((dependency) => dependency.before)).toEqual([
      'orion',
      'orion',
      'sklad',
    ])
  })
})

describe('cutover validation', () => {
  it('accepts the chain of master data, stock, EDI', () => {
    expect(validateCutover(CORRECT_ORDER)).toEqual({ ok: true })
    expect(isCutoverReady(CORRECT_ORDER)).toBe(true)
  })

  it('has exactly one winning order', () => {
    const winning = permutations(SYSTEM_IDS).filter((order) => validateCutover(order).ok)
    expect(winning).toEqual([CORRECT_ORDER])
  })

  it('stops at the first wave that breaks a dependency', () => {
    const skladFirst = validateCutover(['sklad', 'orion', 'compass'])
    expect(skladFirst).toMatchObject({
      ok: false,
      kind: 'dependency',
      wave: 0,
      dependency: { id: 'orion-sklad' },
    })

    const compassFirst = validateCutover(['compass', 'orion', 'sklad'])
    expect(compassFirst).toMatchObject({
      ok: false,
      kind: 'dependency',
      wave: 0,
    })
    if (!compassFirst.ok && compassFirst.dependency) {
      // Compass is fed by both systems; either missing feed is a real fault.
      expect(['orion-compass', 'sklad-compass']).toContain(compassFirst.dependency.id)
    }

    const middle = validateCutover(['orion', 'compass', 'sklad'])
    expect(middle).toMatchObject({
      ok: false,
      kind: 'dependency',
      wave: 1,
      dependency: { id: 'sklad-compass' },
    })
  })

  it('reports the first empty wave', () => {
    const check = validateCutover(['orion', null, 'compass'])
    expect(check).toMatchObject({ ok: false, kind: 'incomplete', wave: 1 })
    expect(isCutoverReady(['orion', null, 'compass'])).toBe(false)
    expect(placedCount(['orion', null, 'compass'])).toBe(2)
  })

  it('rejects duplicate systems even when all slots are full', () => {
    const check = validateCutover(['orion', 'orion', 'compass'])
    expect(check).toMatchObject({ ok: false, kind: 'duplicate', wave: 1 })
    expect(isCutoverReady(['orion', 'orion', 'compass'])).toBe(false)
  })

  it('names the missing system in one phrase', () => {
    const check = validateCutover(['orion', 'compass', 'sklad'])
    expect(check.ok).toBe(false)
    if (!check.ok) {
      expect(check.message).toBe('COMPASS needs SKLAD first.')
    }
  })
})

describe('outage meter', () => {
  it('adds the level penalty and caps at one hundred', () => {
    expect(outageAfterMiss(0, LEVELS[0])).toBe(24)
    expect(outageAfterMiss(24, LEVELS[0])).toBe(48)
    expect(outageAfterMiss(90, LEVELS[2])).toBe(OUTAGE_LIMIT)
    expect(outageAfterMiss(-10, LEVELS[0])).toBe(24)
  })

  it('charges a smaller penalty for the stale pilot link', () => {
    expect(outageAfterStale(0, LEVELS[2])).toBe(12)
    expect(outageAfterStale(96, LEVELS[2])).toBe(OUTAGE_LIMIT)
  })
})

describe('scoring', () => {
  it('gives three stars only to a fast, clean cutover', () => {
    const clean = scoreLevel({
      solved: true,
      timeLeftMs: 48_000,
      outage: 0,
      misses: 0,
    })
    expect(clean).toBe(248)
    expect(starsFor(clean)).toBe(3)

    const slowed = scoreLevel({
      solved: true,
      timeLeftMs: 12_000,
      outage: 0,
      misses: 0,
    })
    expect(starsFor(slowed)).toBe(2)

    const messy = scoreLevel({
      solved: true,
      timeLeftMs: 30_000,
      outage: 54,
      misses: 2,
    })
    expect(starsFor(messy)).toBe(1)
    expect(starsFor(scoreLevel({ solved: false, timeLeftMs: 60_000, outage: 0, misses: 0 }))).toBe(0)
  })

  it('pays more for saved time and a healthy meter', () => {
    const fast = scoreLevel({ solved: true, timeLeftMs: 50_000, outage: 0, misses: 0 })
    const slow = scoreLevel({ solved: true, timeLeftMs: 10_000, outage: 0, misses: 0 })
    const dirty = scoreLevel({ solved: true, timeLeftMs: 50_000, outage: 48, misses: 2 })
    expect(fast).toBeGreaterThan(slow)
    expect(fast).toBeGreaterThan(dirty)
    expect(fast).toBeLessThanOrEqual(260)
  })

  it('never scores a failed cutover', () => {
    expect(scoreLevel({ solved: false, timeLeftMs: 1_000, outage: 0, misses: 0 })).toBe(0)
  })
})

describe('ui helpers', () => {
  it('formats the sixty-second window', () => {
    expect(formatClock(60_000)).toBe('1:00')
    expect(formatClock(59_100)).toBe('1:00')
    expect(formatClock(9_000)).toBe('0:09')
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(-500)).toBe('0:00')
  })

  it('keeps system metadata complete', () => {
    for (const id of SYSTEM_IDS) {
      const system = SYSTEMS[id]
      expect(system.name.length).toBeGreaterThan(2)
      expect(system.short).toHaveLength(2)
      expect(system.accent).toBeGreaterThan(0)
    }
  })
})

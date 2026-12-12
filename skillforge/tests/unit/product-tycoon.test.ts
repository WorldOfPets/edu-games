import { describe, expect, it } from 'vitest'
import {
  CAPACITY_PER_WEEK,
  CARD_LIBRARY,
  LEVEL_SECONDS,
  METRIC_KEYS,
  TYCOON_LEVELS,
  WEEK_COUNT,
  canPlaceCard,
  capacityUsed,
  cloneMetrics,
  conflictTeamsFor,
  emptyPlan,
  evaluateLevel,
  placeCard,
  removeCard,
  simulateWeek,
} from '../../src/arcade/product-tycoon-model'

function playKnownSolution(levelIndex: number) {
  const level = TYCOON_LEVELS[levelIndex]
  const plans: Record<number, string[]> =
    levelIndex === 0
      ? {
          0: ['onboarding', 'interviews'],
          1: ['support', 'pricing'],
          2: ['referral', 'apology'],
        }
      : levelIndex === 1
        ? {
            0: ['onboarding', 'caseStudy'],
            1: ['support', 'referral'],
            2: ['pilot', 'quickfix'],
          }
        : {
            0: ['onboarding', 'caseStudy'],
            1: ['support', 'pricing'],
            2: ['apology', 'referral'],
          }

  let metrics = cloneMetrics(level.baseline)
  let plan = emptyPlan()
  const flags = { conflicts: 0, churns: 0 }
  for (let week = 0; week < WEEK_COUNT; week += 1) {
    for (const id of plans[week]) {
      const next = placeCard(plan, week, id, level)
      expect(next, `${level.title}, week ${week + 1}, ${id}`).not.toBeNull()
      plan = next ?? plan
    }
    const outcome = simulateWeek(level, plan, week, metrics)
    metrics = outcome.after
    if (outcome.conflict) flags.conflicts += 1
    if (outcome.churn) flags.churns += 1
  }

  return { level, plan, metrics, flags, verdict: evaluateLevel(level, metrics, flags) }
}

describe('Product Tycoon model', () => {
  it('ships three short levels with unique eight-card decks', () => {
    expect(TYCOON_LEVELS).toHaveLength(3)
    expect(WEEK_COUNT).toBe(3)
    expect(LEVEL_SECONDS).toBe(60)
    expect(CAPACITY_PER_WEEK).toBe(3)

    for (const level of TYCOON_LEVELS) {
      expect(level.deck).toHaveLength(8)
      expect(new Set(level.deck.map((card) => card.id)).size).toBe(8)
      expect(level.deck.every((card) => card.cost >= 1 && card.cost <= 2)).toBe(true)
      for (const key of METRIC_KEYS) {
        if (level.targets[key] !== undefined) {
          expect(level.targets[key]).toBeGreaterThanOrEqual(0)
          expect(level.targets[key]).toBeLessThanOrEqual(100)
        }
      }
    }
  })

  it('enforces weekly capacity and one use per card', () => {
    const level = TYCOON_LEVELS[0]
    let plan = emptyPlan()
    expect(canPlaceCard(plan, 0, 'onboarding', level)).toBe(true)
    const first = placeCard(plan, 0, 'onboarding', level)
    expect(first).not.toBeNull()
    plan = first ?? plan
    expect(capacityUsed(plan, 0, level.deck)).toBe(2)
    expect(canPlaceCard(plan, 0, 'perf', level)).toBe(false)
    expect(canPlaceCard(plan, 0, 'interviews', level)).toBe(true)
    plan = placeCard(plan, 0, 'interviews', level) ?? plan
    expect(capacityUsed(plan, 0, level.deck)).toBe(3)
    expect(canPlaceCard(plan, 0, 'pricing', level)).toBe(false)
    expect(canPlaceCard(plan, 1, 'onboarding', level)).toBe(false)
    expect(removeCard(plan, 0, 'interviews')[0]).toEqual(['onboarding'])
  })

  it('detects two cards from the same team and reduces positive effects', () => {
    const level = TYCOON_LEVELS[0]
    let plan = emptyPlan()
    plan = placeCard(plan, 0, 'interviews', level) ?? plan
    plan = placeCard(plan, 0, 'churnTalks', level) ?? plan
    expect(conflictTeamsFor(plan, 0, level.deck)).toEqual(['product'])

    const outcome = simulateWeek(level, plan, 0, level.baseline)
    expect(outcome.conflict).toBe(true)
    expect(outcome.churn).toBe(false)
    // +4/+8/+6 and +2/+10/+4 become +3/+6/+5 and +2/+8/+3, then -3 trust.
    expect(outcome.after).toEqual({
      activation: 31,
      retention: 46,
      revenue: 18,
      trust: 69,
    })
  })

  it('applies a churn wave below forty retention', () => {
    const level = TYCOON_LEVELS[1]
    let plan = emptyPlan()
    plan = placeCard(plan, 0, 'referral', level) ?? plan
    plan = placeCard(plan, 0, 'caseStudy', level) ?? plan
    const outcome = simulateWeek(level, plan, 0, level.baseline)
    expect(outcome.conflict).toBe(false)
    expect(outcome.churn).toBe(true)
    // 38 retention - 2 from referral + 2 from case study = 38, then churn -3.
    expect(outcome.after.retention).toBe(35)
    expect(outcome.after.trust).toBe(52)
    expect(outcome.deltas.activation).toBe(7)
  })

  it('solves every level cleanly with three stars', () => {
    for (let index = 0; index < TYCOON_LEVELS.length; index += 1) {
      const { verdict, metrics, flags } = playKnownSolution(index)
      expect(verdict.won, TYCOON_LEVELS[index].title).toBe(true)
      expect(verdict.stars, TYCOON_LEVELS[index].title).toBe(3)
      expect(flags).toEqual({ conflicts: 0, churns: 0 })
      expect(metrics.trust).toBeGreaterThanOrEqual(TYCOON_LEVELS[index].threeStarTrust)
    }
  })

  it('caps a messy win at two stars and a churn win at one', () => {
    const level = TYCOON_LEVELS[2]
    const wonMetrics = { activation: 90, retention: 90, revenue: 90, trust: 90 }
    expect(evaluateLevel(level, wonMetrics, { conflicts: 1, churns: 0 }).stars).toBe(2)
    expect(evaluateLevel(level, wonMetrics, { conflicts: 1, churns: 1 }).stars).toBe(1)
    expect(evaluateLevel(level, wonMetrics, { conflicts: 0, churns: 0 }).stars).toBe(3)
  })

  it('explains a loss with the missing metric, not a report', () => {
    const level = TYCOON_LEVELS[2]
    const verdict = evaluateLevel(
      level,
      { activation: 80, retention: 60, revenue: 80, trust: 70 },
      { conflicts: 0, churns: 0 },
    )
    expect(verdict.won).toBe(false)
    expect(verdict.stars).toBe(0)
    expect(verdict.reason).toContain('удержание')
  })

  it('keeps card effects visible and finite', () => {
    for (const card of Object.values(CARD_LIBRARY)) {
      const entries = METRIC_KEYS.filter((key) => card.effects[key] !== undefined)
      expect(entries.length).toBeGreaterThan(0)
      for (const key of entries) {
        const value = card.effects[key] ?? 0
        expect(Number.isFinite(value)).toBe(true)
        expect(Math.abs(value)).toBeLessThanOrEqual(20)
      }
    }
  })
})

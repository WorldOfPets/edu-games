import { describe, expect, it } from 'vitest'
import {
  DAY_SHORT,
  LOOP_CARDS,
  LOOP_LEVELS,
  LOOP_LEVEL_SECONDS,
  LOOP_MAX_STARS,
  LOOP_TOTAL_LEVELS,
  clearPlan,
  createWeekState,
  emptyPlan,
  formatClock,
  normalizePlan,
  placeCard,
  planCount,
  projectWeek,
  removeDay,
  simulateWeek,
  usedCardIds,
} from '../../src/arcade/learning-loop-game-model'
import type { LoopLevel, WeekPlan, WeekState } from '../../src/arcade/learning-loop-game-model'

function combinations<T>(items: T[], size: number): T[][] {
  const output: T[][] = []
  const walk = (start: number, picked: T[]) => {
    if (picked.length === size) {
      output.push([...picked])
      return
    }
    for (let index = start; index < items.length; index += 1) {
      picked.push(items[index])
      walk(index + 1, picked)
      picked.pop()
    }
  }
  walk(0, [])
  return output
}

function permutations<T>(items: T[], size: number): T[][] {
  const output: T[][] = []
  const used = new Set<number>()
  const picked: T[] = []
  const walk = () => {
    if (picked.length === size) {
      output.push([...picked])
      return
    }
    for (let index = 0; index < items.length; index += 1) {
      if (used.has(index)) continue
      used.add(index)
      picked.push(items[index])
      walk()
      picked.pop()
      used.delete(index)
    }
  }
  walk()
  return output
}

const DAYS = [0, 1, 2, 3, 4, 5, 6]
const cache = new Map<number, { plan: WeekPlan; state: WeekState; stars: number; score: number }>()

function searchBest(level: LoopLevel) {
  const cached = cache.get(level.id)
  if (cached) return cached
  let best: { plan: WeekPlan; state: WeekState; stars: number; score: number } | null = null
  for (let count = 1; count <= level.maxCards; count += 1) {
    for (const cards of combinations(level.hand, count)) {
      for (const days of permutations(DAYS, count)) {
        const plan = emptyPlan()
        cards.forEach((id, index) => {
          plan[days[index]] = id
        })
        const state: WeekState = {
          levelIndex: level.id - 1,
          plan,
          metrics: { ...level.baseline },
          dueReviews: level.dueReviews,
        }
        const result = simulateWeek(level, state)
        if (
          !best ||
          result.stars > best.stars ||
          (result.stars === best.stars && result.score > best.score)
        ) {
          best = { plan, state, stars: result.stars, score: result.score }
        }
      }
    }
  }
  if (!best) throw new Error(`no plan for level ${level.id}`)
  cache.set(level.id, best)
  return best
}

describe('learning loop arcade levels', () => {
  it('ships three levels on a three-week board', () => {
    expect(LOOP_TOTAL_LEVELS).toBe(3)
    expect(LOOP_MAX_STARS).toBe(9)
    expect(LOOP_LEVELS.map((level) => level.id)).toEqual([1, 2, 3])
    expect(LOOP_LEVELS.map((level) => level.title)).toEqual([
      'First loop',
      'Review debt',
      'Plateau',
    ])
  })

  it('raises the target and keeps review debt across the board', () => {
    expect(LOOP_LEVELS[0].target).toBeLessThan(LOOP_LEVELS[1].target)
    expect(LOOP_LEVELS[1].target).toBeLessThan(LOOP_LEVELS[2].target)
    expect(LOOP_LEVELS[0].dueReviews).toBe(0)
    expect(LOOP_LEVELS[1].dueReviews).toBeGreaterThan(0)
    expect(LOOP_LEVELS[2].dueReviews).toBeGreaterThanOrEqual(LOOP_LEVELS[1].dueReviews)
  })

  it('carries missed reviews into the next week', () => {
    const light = createWeekState(2, { nextDue: 1 })
    const heavy = createWeekState(2, { nextDue: 4 })
    expect(light.dueReviews).toBe(LOOP_LEVELS[2].dueReviews)
    expect(heavy.dueReviews).toBe(4)
  })

  it('keeps every hand card real and every level short', () => {
    for (const level of LOOP_LEVELS) {
      expect(level.hand.length).toBeGreaterThanOrEqual(6)
      expect(level.maxCards).toBeGreaterThanOrEqual(3)
      expect(level.maxCards).toBeLessThanOrEqual(4)
      expect(level.brief.length).toBeLessThan(60)
      expect(level.hand.every((id) => Boolean(LOOP_CARDS[id as keyof typeof LOOP_CARDS]))).toBe(
        true,
      )
      expect(new Set(level.hand).size).toBe(level.hand.length)
    }
  })

  it('has a three-star plan for every level', () => {
    for (const level of LOOP_LEVELS) {
      const best = searchBest(level)
      expect(best.stars, `level ${level.id} best plan`).toBe(3)
    }
  })

  it('meets the skill, retention and energy goals on every best plan', () => {
    for (const level of LOOP_LEVELS) {
      const best = searchBest(level)
      const result = simulateWeek(level, best.state)
      expect(result.burnout).toBe(false)
      expect(result.goalMet).toBe(true)
      expect(result.final.skill).toBeGreaterThanOrEqual(level.target)
      expect(result.final.retention).toBeGreaterThanOrEqual(level.retentionGoal)
      expect(result.final.energy).toBeGreaterThanOrEqual(level.energyGoal)
      expect(result.stars).toBe(3)
      expect(result.trapUsed).toBe(false)
      expect(result.nextDue).toBeGreaterThanOrEqual(1)
    }
  })

  it('fails an empty week', () => {
    for (const level of LOOP_LEVELS) {
      const state = createWeekState(level.id - 1)
      const result = simulateWeek(level, state)
      expect(result.goalMet).toBe(false)
      expect(result.stars).toBe(0)
      expect(result.final.skill).toBeLessThan(level.target)
    }
  })

  it('counts a missed review debt and grows the next week', () => {
    const level = LOOP_LEVELS[1]
    const state = createWeekState(1)
    const result = simulateWeek(level, state)
    expect(result.reviewsPlaced).toBe(0)
    expect(result.missedReviews).toBe(level.dueReviews)
    expect(result.nextDue).toBe(level.dueReviews + 1)
  })

  it('closes the debt and keeps one review due when a review is placed', () => {
    const level = LOOP_LEVELS[1]
    const initial = createWeekState(1)
    const placed = placeCard(level, initial, 'recall', 3)
    expect(placed.error).toBeNull()
    const result = simulateWeek(level, placed.state)
    expect(result.missedReviews).toBe(0)
    expect(result.reviewsPlaced).toBe(1)
    expect(result.nextDue).toBe(1)
    expect(result.final.retention).toBeGreaterThan(initial.metrics.retention)
  })

  it('distinguishes spaced reviews from cramming', () => {
    const level = LOOP_LEVELS[1]
    const base = createWeekState(1)
    const crammed = placeCard(level, placeCard(level, base, 'recall', 0).state, 'errors', 1)
    const spaced = placeCard(level, placeCard(level, base, 'recall', 0).state, 'errors', 3)
    expect(crammed.error).toBeNull()
    expect(spaced.error).toBeNull()
    const crammedResult = simulateWeek(level, crammed.state)
    const spacedResult = simulateWeek(level, spaced.state)
    expect(crammedResult.crammed).toBe(true)
    expect(crammedResult.spaced).toBe(false)
    expect(spacedResult.spaced).toBe(true)
    expect(spacedResult.final.retention).toBeGreaterThan(crammedResult.final.retention)
  })

  it('burns out when an all-nighter lands early on the plateau', () => {
    const level = LOOP_LEVELS[2]
    const state = createWeekState(2)
    let current = placeCard(level, state, 'allnighter', 0)
    expect(current.error).toBeNull()
    current = placeCard(level, current.state, 'build', 1)
    expect(current.error).toBeNull()
    const result = simulateWeek(level, current.state)
    expect(result.burnout).toBe(true)
    expect(result.burnoutDay).toBe(1)
    expect(result.final.energy).toBe(0)
    expect(result.stars).toBe(0)
    expect(result.risk).toBe('critical')
  })

  it('shows a burnout risk in the projection before the run', () => {
    const level = LOOP_LEVELS[2]
    const state = createWeekState(2)
    let current = placeCard(level, state, 'allnighter', 0)
    current = placeCard(level, current.state, 'build', 1)
    const projection = projectWeek(level, current.state)
    expect(projection.burnout).toBe(true)
    expect(projection.risk).toBe('critical')
    expect(projection.skillShort).toBeGreaterThan(0)
  })

  it('does not let a trap card buy the calm-finish star', () => {
    const level = LOOP_LEVELS[0]
    let state = createWeekState(0)
    state = placeCard(level, state, 'recall', 0).state
    state = placeCard(level, state, 'rest', 1).state
    state = placeCard(level, state, 'cram', 2).state
    const result = simulateWeek(level, state)
    expect(result.goalMet).toBe(true)
    expect(result.trapUsed).toBe(true)
    expect(result.stars).toBe(2)
    expect(result.reason).toContain('Cram')
  })

  it('previews the same numbers the run produces', () => {
    const level = LOOP_LEVELS[0]
    const best = searchBest(level)
    const projection = projectWeek(level, best.state)
    const result = simulateWeek(level, best.state)
    expect(projection.final).toEqual(result.final)
    expect(projection.stars).toBe(result.stars)
    expect(projection.risk).toBe(result.risk)
  })
})

describe('learning loop placement rules', () => {
  it('places one card per day and removes it', () => {
    const level = LOOP_LEVELS[0]
    const state = createWeekState(0)
    const first = placeCard(level, state, 'theory', 0)
    expect(first.error).toBeNull()
    expect(first.state.plan[0]).toBe('theory')
    expect(planCount(first.state.plan)).toBe(1)
    const occupied = placeCard(level, first.state, 'practice', 0)
    expect(occupied.error).toContain('already has a card')
    const removed = removeDay(first.state, 0)
    expect(removed.plan[0]).toBeNull()
  })

  it('rejects a card twice and an unknown card', () => {
    const level = LOOP_LEVELS[0]
    const state = createWeekState(0)
    const first = placeCard(level, state, 'theory', 0)
    expect(placeCard(level, first.state, 'theory', 2).error).toContain('already placed')
    expect(placeCard(level, state, 'exam', 2).error).toContain('not in this hand')
  })

  it('enforces the weekly card limit', () => {
    const level = LOOP_LEVELS[0]
    let state = createWeekState(0)
    state = placeCard(level, state, 'theory', 0).state
    state = placeCard(level, state, 'practice', 1).state
    state = placeCard(level, state, 'recall', 2).state
    const fourth = placeCard(level, state, 'rest', 3)
    expect(fourth.error).toContain('Only 3 cards')
  })

  it('normalizes hand membership, duplicates and old days', () => {
    const level = LOOP_LEVELS[0]
    const plan: WeekPlan = ['theory', 'theory', 'exam', null, 'practice', null, null]
    const clean = normalizePlan(level, plan)
    expect(clean[0]).toBe('theory')
    expect(clean[1]).toBeNull()
    expect(clean[2]).toBeNull()
    expect(clean[4]).toBe('practice')
    expect(usedCardIds(plan)).toEqual(new Set(['theory', 'exam', 'practice']))
  })

  it('clears a whole week', () => {
    const level = LOOP_LEVELS[1]
    let state = createWeekState(1)
    state = placeCard(level, state, 'theory', 0).state
    state = placeCard(level, state, 'practice', 2).state
    expect(planCount(state.plan)).toBe(2)
    expect(planCount(clearPlan(state).plan)).toBe(0)
  })
})

describe('learning loop presentation helpers', () => {
  it('formats the 60 second clock', () => {
    expect(LOOP_LEVEL_SECONDS).toBe(60)
    expect(formatClock(60)).toBe('0:60')
    expect(formatClock(9)).toBe('0:09')
    expect(formatClock(0)).toBe('0:00')
  })

  it('names all seven days', () => {
    expect(DAY_SHORT).toHaveLength(7)
    expect(DAY_SHORT[0]).toBe('Mon')
    expect(DAY_SHORT[6]).toBe('Sun')
  })

  it('scores a cleared loop above a short week', () => {
    for (const level of LOOP_LEVELS) {
      const best = searchBest(level)
      const won = simulateWeek(level, best.state)
      const empty = simulateWeek(level, createWeekState(level.id - 1))
      expect(won.score).toBeGreaterThan(empty.score)
      expect(won.score).toBeLessThanOrEqual(100)
      expect(empty.score).toBeLessThanOrEqual(58)
    }
  })
})

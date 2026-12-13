import { describe, expect, it } from 'vitest'
import {
  CAPACITY_PER_WEEK,
  CHURN_PENALTY,
  CONFLICT_TRUST_PENALTY,
  TYCOON_CHAPTERS,
  TYCOON_LEVELS,
  canPlaceCard,
  churnThresholdFor,
  emptyPlan,
  evaluateLevel,
  placeCard,
  removeCard,
  simulateWeek,
} from '../../src/arcade/product-tycoon-model'
import {
  MAX_IMPORT_BYTES,
  PROGRESS_GAME,
  PROGRESS_KEY,
  ProgressImportError,
  createEmptyProgress,
  currentLevelId,
  getLevelRecord,
  isLevelUnlocked,
  loadProgress,
  mergeProgress,
  parseImportedProgress,
  recordResult,
  replaceProgress,
  saveProgress,
  serializeProgress,
  totalBestScore,
  totalStars,
} from '../../src/arcade/product-tycoon-progress'
import type { ExperimentCard, Metrics, Plan, TycoonLevel } from '../../src/arcade/product-tycoon-model'
import type { StorageLike, TycoonProgress } from '../../src/arcade/product-tycoon-progress'

function combinations(deck: ExperimentCard[]): ExperimentCard[][] {
  const result: ExperimentCard[][] = []
  const walk = (start: number, picked: ExperimentCard[], cost: number) => {
    if (picked.length >= 2) result.push([...picked])
    if (picked.length === CAPACITY_PER_WEEK) return
    for (let index = start; index < deck.length; index += 1) {
      const card = deck[index]
      if (cost + card.cost > CAPACITY_PER_WEEK) continue
      picked.push(card)
      walk(index + 1, picked, cost + card.cost)
      picked.pop()
    }
  }
  walk(0, [], 0)
  return result
}

function bestOutcome(level: TycoonLevel) {
  let best: { plan: Plan; stars: number; score: number } | null = null
  for (const combo of combinations(level.deck)) {
    const plan: Plan = { 0: combo.map((card) => card.id) }
    const outcome = simulateWeek(level, plan, 0, level.baseline)
    const verdict = evaluateLevel(level, outcome.after, {
      conflicts: outcome.conflict ? 1 : 0,
      churns: outcome.churn ? 1 : 0,
    })
    if (
      verdict.won &&
      (!best ||
        verdict.stars > best.stars ||
        (verdict.stars === best.stars && verdict.score > best.score))
    ) {
      best = { plan, stars: verdict.stars, score: verdict.score }
    }
  }
  return best
}

function storageWith(value: string): StorageLike {
  let stored = value
  return {
    getItem: () => stored,
    setItem: (_key, next) => {
      stored = next
    },
  }
}

function metrics(activation: number, retention: number, revenue: number, trust: number): Metrics {
  return { activation, retention, revenue, trust }
}

describe('product tycoon levels', () => {
  it('has twelve unique weeks, three chapters of four, and a board boss', () => {
    expect(TYCOON_LEVELS).toHaveLength(12)
    expect(TYCOON_CHAPTERS).toHaveLength(3)
    expect(new Set(TYCOON_LEVELS.map((level) => level.id))).toEqual(
      new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
    )
    for (const chapter of TYCOON_CHAPTERS) {
      expect(TYCOON_LEVELS.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    const boss = TYCOON_LEVELS[TYCOON_LEVELS.length - 1]
    expect(boss.isBoss).toBe(true)
    expect(boss.twist.kind).toBe('board')
    expect(boss.targets).toEqual({
      activation: expect.any(Number),
      retention: expect.any(Number),
      revenue: expect.any(Number),
      trust: expect.any(Number),
    })
  })

  it('applies one chapter twist per chapter', () => {
    expect(TYCOON_LEVELS.filter((level) => level.chapter === 1).every((level) => level.twist.kind === 'competitor')).toBe(true)
    expect(TYCOON_LEVELS.filter((level) => level.chapter === 2).every((level) => level.twist.kind === 'pricing')).toBe(true)
    expect(TYCOON_LEVELS.filter((level) => level.chapter === 3 && !level.isBoss).every((level) => level.twist.kind === 'platform')).toBe(true)
    expect(TYCOON_CHAPTERS.map((chapter) => chapter.twist)).toEqual(['competitor', 'pricing', 'platform'])
  })

  it('keeps every deck valid, short, and within the icon-card budget', () => {
    for (const level of TYCOON_LEVELS) {
      expect(level.deck.length).toBeGreaterThanOrEqual(6)
      expect(level.deck.length).toBeLessThanOrEqual(8)
      expect(new Set(level.deck.map((card) => card.id)).size).toBe(level.deck.length)
      for (const card of level.deck) {
        expect(card.cost).toBeGreaterThanOrEqual(1)
        expect(card.cost).toBeLessThanOrEqual(2)
        expect(Object.keys(card.effects).length).toBeGreaterThan(0)
      }
      expect(level.brief.split(/\s+/).length).toBeLessThanOrEqual(40)
      expect(level.trustFloor).toBeGreaterThan(0)
      expect(level.threeStarTrust).toBeGreaterThanOrEqual(level.trustFloor)
      for (const key of Object.keys(level.targets) as Array<keyof Metrics>) {
        const target = level.targets[key]
        expect(target, `level ${level.id} has an empty ${key} target`).toBeDefined()
        expect(target!).toBeGreaterThanOrEqual(level.baseline[key])
      }
    }
  })

  it('makes every week beatable and every week three-star clean', () => {
    for (const level of TYCOON_LEVELS) {
      const best = bestOutcome(level)
      expect(best, `level ${level.id} has no winning plan`).not.toBeNull()
      expect(best?.stars, `level ${level.id} has no three-star plan`).toBe(3)
    }
  })

  it('enforces capacity and one copy of a card per week', () => {
    const level = TYCOON_LEVELS[0]
    const plan = emptyPlan()
    expect(canPlaceCard(plan, 0, 'onboarding', level)).toBe(true)
    const afterFirst = placeCard(plan, 0, 'onboarding', level)
    expect(afterFirst).not.toBeNull()
    expect(canPlaceCard(afterFirst!, 0, 'onboarding', level)).toBe(false)
    expect(canPlaceCard(afterFirst!, 0, 'interviews', level)).toBe(true)
    const afterSecond = placeCard(afterFirst!, 0, 'interviews', level)
    expect(afterSecond).not.toBeNull()
    expect(canPlaceCard(afterSecond!, 0, 'pricing', level)).toBe(false)
    const removed = removeCard(afterSecond!, 0, 'onboarding')
    expect(canPlaceCard(removed, 0, 'pricing', level)).toBe(true)
  })
})

describe('product tycoon twists and scoring', () => {
  it('drains activation and revenue in a competitor week', () => {
    const level = TYCOON_LEVELS[0]
    const neutral: TycoonLevel = { ...level, twist: { kind: 'competitor' } }
    const plan: Plan = { 0: ['onboarding', 'interviews'] }
    const withRival = simulateWeek(level, plan, 0, level.baseline)
    const withoutRival = simulateWeek(neutral, plan, 0, level.baseline)
    expect(withRival.after.activation).toBe(withoutRival.after.activation - 4)
    expect(withRival.after.revenue).toBe(withoutRival.after.revenue - 3)
    expect(withRival.twist).toBe('competitor')
  })

  it('amplifies positive revenue and charges trust in a pricing week', () => {
    const level = TYCOON_LEVELS[4]
    expect(level.twist.kind).toBe('pricing')
    const plan: Plan = { 0: ['pricing'] }
    const outcome = simulateWeek(level, plan, 0, level.baseline)
    expect(outcome.after.revenue).toBe(level.baseline.revenue + 22)
    expect(outcome.after.trust).toBe(level.baseline.trust - 7)
    expect(outcome.churnThreshold).toBe(44)
    expect(churnThresholdFor(level)).toBe(44)
  })

  it('weakens positive activation and strengthens retention on a platform week', () => {
    const level = TYCOON_LEVELS[8]
    expect(level.twist.kind).toBe('platform')
    const plan: Plan = { 0: ['perf', 'caseStudy'] }
    const outcome = simulateWeek(level, plan, 0, level.baseline)
    expect(outcome.after.activation).toBe(level.baseline.activation + 4 + 3)
    expect(outcome.after.retention).toBe(level.baseline.retention + 11 + 2)
    expect(outcome.churnThreshold).toBe(40)
  })

  it('reduces conflicted team effects and charges trust', () => {
    const level = TYCOON_LEVELS[1]
    const plan: Plan = { 0: ['support', 'caseStudy'] }
    const outcome = simulateWeek(level, plan, 0, level.baseline)
    expect(outcome.conflict).toBe(true)
    expect(outcome.conflictTeams).toEqual(['product'])
    expect(outcome.after.trust).toBe(level.baseline.trust + 6 + 4 - CONFLICT_TRUST_PENALTY)
  })

  it('applies churn penalties and raises the threshold when a twist says so', () => {
    const level: TycoonLevel = {
      ...TYCOON_LEVELS[0],
      twist: { kind: 'pricing', churnThreshold: 90, priceTrustPenalty: 2 },
      baseline: metrics(20, 10, 20, 50),
      targets: {},
      deck: TYCOON_LEVELS[0].deck,
    }
    const outcome = simulateWeek(level, { 0: [] }, 0, level.baseline)
    expect(outcome.churn).toBe(true)
    expect(outcome.after.retention).toBe(10 + CHURN_PENALTY.retention)
    expect(outcome.after.trust).toBe(50 + CHURN_PENALTY.trust - 2)
  })

  it('awards three, two, one, and zero stars with stable scores', () => {
    const level = TYCOON_LEVELS[0]
    const clean = evaluateLevel(level, { activation: 60, retention: 60, revenue: 30, trust: 70 }, {
      conflicts: 0,
      churns: 0,
    })
    expect(clean.won).toBe(true)
    expect(clean.stars).toBe(3)
    expect(clean.reasonCode).toBe('CLEAN')
    expect(clean.score).toBeGreaterThanOrEqual(70)
    expect(clean.score).toBeLessThanOrEqual(100)

    const cost = evaluateLevel(level, { activation: 55, retention: 55, revenue: 30, trust: 60 }, {
      conflicts: 1,
      churns: 0,
    })
    expect(cost.stars).toBe(2)
    expect(cost.reasonCode).toBe('COST')

    const churn = evaluateLevel(level, { activation: 55, retention: 55, revenue: 30, trust: 60 }, {
      conflicts: 0,
      churns: 1,
    })
    expect(churn.stars).toBe(1)
    expect(churn.reasonCode).toBe('CHURN')

    const missing = evaluateLevel(level, { activation: 40, retention: 40, revenue: 30, trust: 60 }, {
      conflicts: 0,
      churns: 0,
    })
    expect(missing.won).toBe(false)
    expect(missing.stars).toBe(0)
    expect(missing.reasonCode).toBe('MISSING')
    expect(missing.missing).toEqual(['activation', 'retention'])
  })

  it('fails on trust floor and reports time separately', () => {
    const level = TYCOON_LEVELS[0]
    const trust = evaluateLevel(level, { activation: 80, retention: 80, revenue: 30, trust: 10 }, {
      conflicts: 0,
      churns: 0,
    })
    expect(trust.won).toBe(false)
    expect(trust.reasonCode).toBe('TRUST')

    const time = evaluateLevel(level, level.baseline, { conflicts: 0, churns: 0 }, 'time')
    expect(time.won).toBe(false)
    expect(time.reasonCode).toBe('TIME')
    expect(time.score).toBeGreaterThan(0)
  })
})

describe('product tycoon progress', () => {
  it('starts empty, unlocks week one, and locks the rest', () => {
    const progress = createEmptyProgress()
    expect(progress.levels).toEqual({})
    expect(totalStars(progress)).toBe(0)
    expect(totalBestScore(progress)).toBe(0)
    expect(isLevelUnlocked(progress, 1)).toBe(true)
    expect(isLevelUnlocked(progress, 2)).toBe(false)
    expect(currentLevelId(progress)).toBe(1)
  })

  it('records stars, best score, attempts, and sequential unlock', () => {
    const now = new Date('2026-12-13T10:00:00.000Z')
    let progress = createEmptyProgress()
    progress = recordResult(progress, 1, 2, 82, now)
    let first = getLevelRecord(progress, 1)
    expect(first).toEqual({
      stars: 2,
      bestScore: 82,
      attempts: 1,
      completedAt: now.toISOString(),
    })
    expect(isLevelUnlocked(progress, 2)).toBe(true)
    expect(currentLevelId(progress)).toBe(2)
    expect(totalStars(progress)).toBe(2)

    progress = recordResult(progress, 1, 0, 20, new Date('2026-12-13T11:00:00.000Z'))
    first = getLevelRecord(progress, 1)
    expect(first?.stars).toBe(2)
    expect(first?.bestScore).toBe(82)
    expect(first?.attempts).toBe(2)

    progress = recordResult(progress, 1, 3, 95, new Date('2026-12-13T12:00:00.000Z'))
    first = getLevelRecord(progress, 1)
    expect(first?.stars).toBe(3)
    expect(first?.bestScore).toBe(95)
    expect(first?.attempts).toBe(3)
    expect(first?.completedAt).toBe(now.toISOString())
    expect(currentLevelId(progress)).toBe(2)
  })

  it('keeps completed levels unlocked even if the previous import is incomplete', () => {
    const progress = createEmptyProgress()
    progress.levels['4'] = {
      stars: 1,
      bestScore: 50,
      attempts: 1,
      completedAt: '2026-12-13T10:00:00.000Z',
    }
    expect(isLevelUnlocked(progress, 4)).toBe(true)
    expect(isLevelUnlocked(progress, 5)).toBe(true)
    expect(isLevelUnlocked(progress, 3)).toBe(false)
  })

  it('merges by max stars, best score, attempts, and keeps completion time', () => {
    const a = createEmptyProgress()
    a.levels['1'] = {
      stars: 2,
      bestScore: 70,
      attempts: 2,
      completedAt: '2026-12-01T00:00:00.000Z',
    }
    a.levels['2'] = { stars: 1, bestScore: 40, attempts: 1 }
    const b = createEmptyProgress()
    b.levels['1'] = {
      stars: 3,
      bestScore: 90,
      attempts: 4,
      completedAt: '2026-12-02T00:00:00.000Z',
    }
    b.levels['3'] = { stars: 2, bestScore: 60, attempts: 2 }
    const merged = mergeProgress(a, b)
    expect(getLevelRecord(merged, 1)).toEqual({
      stars: 3,
      bestScore: 90,
      attempts: 4,
      completedAt: '2026-12-01T00:00:00.000Z',
    })
    expect(getLevelRecord(merged, 2)?.stars).toBe(1)
    expect(getLevelRecord(merged, 3)?.stars).toBe(2)
    expect(totalBestScore(merged)).toBe(190)
  })

  it('replaces progress without inheriting current levels', () => {
    const a = createEmptyProgress()
    a.levels['1'] = { stars: 3, bestScore: 90, attempts: 2 }
    const b = createEmptyProgress()
    b.levels['2'] = { stars: 1, bestScore: 50, attempts: 1 }
    const replaced = replaceProgress(b)
    expect(replaced.levels['1']).toBeUndefined()
    expect(getLevelRecord(replaced, 2)?.stars).toBe(1)
    expect(a.levels['1'].stars).toBe(3)
  })

  it('loads and migrates the old three-level stars map', () => {
    const storage = storageWith(JSON.stringify({ 1: 3, 2: 2, 3: 1 }))
    const progress = loadProgress(storage)
    expect(getLevelRecord(progress, 1)).toEqual({
      stars: 3,
      bestScore: 0,
      attempts: 1,
    })
    expect(getLevelRecord(progress, 3)?.stars).toBe(1)
    expect(isLevelUnlocked(progress, 4)).toBe(true)
    expect(currentLevelId(progress)).toBe(4)
  })

  it('saves and reloads structured progress at the arcade key', () => {
    let raw = ''
    const storage: StorageLike = {
      getItem: () => raw || null,
      setItem: (key, value) => {
        expect(key).toBe(PROGRESS_KEY)
        raw = value
      },
    }
    const progress = recordResult(createEmptyProgress(), 1, 3, 88)
    expect(saveProgress(progress, storage)).toBe(true)
    const loaded = loadProgress(storage)
    expect(getLevelRecord(loaded, 1)?.stars).toBe(3)
    expect(getLevelRecord(loaded, 1)?.bestScore).toBe(88)
  })

  it('ignores blocked or malformed storage', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadProgress(throwing).levels).toEqual({})
    expect(saveProgress(createEmptyProgress(), throwing)).toBe(false)
    expect(loadProgress(storageWith('{oops')).levels).toEqual({})
    expect(loadProgress(storageWith(JSON.stringify({ schemaVersion: 1 }))).levels).toEqual({})
  })

  it('exports JSON and imports it with a UTF-8 BOM', () => {
    const progress = recordResult(createEmptyProgress(), 3, 2, 74)
    const json = serializeProgress(progress, new Date('2026-12-13T10:00:00.000Z'))
    expect(json).toContain('"schemaVersion": 1')
    expect(json).toContain(`"game": "${PROGRESS_GAME}"`)
    const imported = parseImportedProgress(`\uFEFF${json}`)
    expect(getLevelRecord(imported, 3)?.stars).toBe(2)
    expect(getLevelRecord(imported, 3)?.bestScore).toBe(74)
  })

  it('accepts legacy star maps on import', () => {
    const imported = parseImportedProgress(JSON.stringify({ 1: 2, 2: 1 }))
    expect(getLevelRecord(imported, 1)?.stars).toBe(2)
    expect(getLevelRecord(imported, 2)?.stars).toBe(1)
  })

  it('rejects oversized, malformed, foreign, and invalid records', () => {
    expect(() => parseImportedProgress('x'.repeat(MAX_IMPORT_BYTES + 1))).toThrow(ProgressImportError)
    expect(() => parseImportedProgress('')).toThrow(ProgressImportError)
    expect(() => parseImportedProgress('{')).toThrow(ProgressImportError)
    expect(() => parseImportedProgress(JSON.stringify({ schemaVersion: 2 }))).toThrow(ProgressImportError)
    expect(() =>
      parseImportedProgress(
        JSON.stringify({
          schemaVersion: 1,
          app: 'other',
          game: PROGRESS_GAME,
          levels: {},
        }),
      ),
    ).toThrow(ProgressImportError)
    expect(() =>
      parseImportedProgress(
        JSON.stringify({
          schemaVersion: 1,
          app: 'skillforge',
          game: 'other',
          levels: {},
        }),
      ),
    ).toThrow(ProgressImportError)
    expect(() =>
      parseImportedProgress(
        JSON.stringify({
          schemaVersion: 1,
          app: 'skillforge',
          game: PROGRESS_GAME,
          levels: { 1: { stars: 9, bestScore: 120, attempts: -1 } },
        }),
      ),
    ).toThrow(ProgressImportError)
    expect(() =>
      parseImportedProgress(
        JSON.stringify({
          schemaVersion: 1,
          app: 'skillforge',
          game: PROGRESS_GAME,
          levels: { 1: { stars: 1, bestScore: 50, attempts: 1, completedAt: 'not-a-date' } },
        }),
      ),
    ).toThrow(ProgressImportError)
  })

  it('keeps only known week ids and normalizes exports', () => {
    const imported = parseImportedProgress(
      JSON.stringify({
        schemaVersion: 1,
        app: 'skillforge',
        game: PROGRESS_GAME,
        levels: {
          1: { stars: 1, bestScore: 50, attempts: 1 },
          99: { stars: 3, bestScore: 100, attempts: 9 },
        },
      }),
    )
    expect(Object.keys(imported.levels)).toEqual(['1'])
    expect(imported.schemaVersion).toBe(1)
  })
})

describe('progress helper invariants', () => {
  it('uses the fixed storage key', () => {
    expect(PROGRESS_KEY).toBe('skillforge.product-tycoon.arcade.v1')
  })

  it('does not mutate the original progress', () => {
    const base: TycoonProgress = createEmptyProgress()
    const next = recordResult(base, 1, 3, 90, new Date('2026-12-13T10:00:00.000Z'))
    expect(base.levels).toEqual({})
    expect(next.levels['1'].stars).toBe(3)
  })
})

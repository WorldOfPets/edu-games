import { describe, expect, it } from 'vitest'
import type { Choice, Level, LevelResult } from '../../src/games/legacy-maze/types'
import {
  LEGACY_CHAPTERS,
  LEGACY_TOTAL_LEVELS,
  legacyLevels,
} from '../../src/games/legacy-maze/levels'
import {
  dependencyBreachesForSequence,
  evaluateLevel,
  isLevelComplete,
  outcomeForStars,
  starsForScore,
} from '../../src/games/legacy-maze/engine'
import {
  LM_STORAGE_KEY,
  createLegacyProgress,
  getLegacyChapterCompleted,
  getLegacyCompletedCount,
  getLegacyLevelProgress,
  getLegacyNextLevel,
  getLegacyTotalStars,
  isLegacyLevelUnlocked,
  mergeLegacyProgress,
  parseLegacyProgress,
  recordLegacyAttempt,
  serializeLegacyProgress,
} from '../../src/games/legacy-maze/progress'

function findLevel(id: number): Level {
  const level = legacyLevels.find((candidate) => candidate.id === id)
  if (!level) throw new Error(`Level ${id} is missing`)
  return level
}

function allChoices(level: Level): Choice[][] {
  let combinations: Choice[][] = [[]]
  for (const decision of level.decisions) {
    combinations = combinations.flatMap((prefix) =>
      decision.options.map((option) => [
        ...prefix,
        { decisionId: decision.id, optionId: option.id },
      ]),
    )
  }
  return combinations
}

function bestResult(level: Level): { result: LevelResult; choices: Choice[] } {
  let best: { result: LevelResult; choices: Choice[] } | null = null
  for (const choices of allChoices(level)) {
    const result = evaluateLevel(level, choices)
    if (!best || result.score > best.result.score) best = { result, choices }
  }
  if (!best) throw new Error(`Level ${level.id} has no choices`)
  return best
}

function strongChoices(level: Level): Choice[] {
  return level.decisions.map((decision) => {
    const option = decision.options.find((candidate) => candidate.quality === 'strong')
    if (!option) throw new Error(`Level ${level.id} has no strong option in ${decision.id}`)
    return { decisionId: decision.id, optionId: option.id }
  })
}

function worstChoices(level: Level): Choice[] {
  return level.decisions.map((decision) => {
    const option = decision.options[decision.options.length - 1]
    return { decisionId: decision.id, optionId: option.id }
  })
}

describe('Legacy Maze levels', () => {
  it('has 12 levels in three chapters of four', () => {
    expect(legacyLevels).toHaveLength(LEGACY_TOTAL_LEVELS)
    expect(LEGACY_CHAPTERS).toHaveLength(3)
    expect(legacyLevels.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    for (const chapter of LEGACY_CHAPTERS) {
      expect(legacyLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(legacyLevels.filter((level) => level.boss).map((level) => level.id)).toEqual([12])
  })

  it('has complete, non-empty decisions and options', () => {
    for (const level of legacyLevels) {
      expect(level.title.length).toBeGreaterThan(3)
      expect(level.brief.length).toBeGreaterThan(120)
      expect(level.constraints.length).toBeGreaterThanOrEqual(3)
      expect(level.checks.length).toBeGreaterThanOrEqual(1)
      expect(level.dependencies.length).toBeGreaterThanOrEqual(1)
      expect(level.systems).toHaveLength(3)
      expect(new Set(level.systems.map((system) => system.id)).size).toBe(3)
      if (level.boss) {
        expect(level.decisions).toHaveLength(5)
      } else {
        expect(level.decisions.length).toBeGreaterThanOrEqual(3)
        expect(level.decisions.length).toBeLessThanOrEqual(4)
      }

      const decisionIds = new Set<string>()
      for (const decision of level.decisions) {
        expect(decisionIds.has(decision.id)).toBe(false)
        decisionIds.add(decision.id)
        expect(decision.prompt.length).toBeGreaterThan(5)
        expect(decision.options.length).toBeGreaterThanOrEqual(2)
        expect(decision.options.length).toBeLessThanOrEqual(3)

        const optionIds = new Set<string>()
        for (const option of decision.options) {
          expect(optionIds.has(option.id)).toBe(false)
          optionIds.add(option.id)
          expect(option.label.length).toBeGreaterThan(2)
          expect(option.detail.length).toBeGreaterThan(3)
          expect(option.feedback.length).toBeGreaterThan(20)
          const changedMetrics = Object.values(option.effects).filter(
            (value) => typeof value === 'number' && value !== 0,
          )
          expect(changedMetrics.length).toBeGreaterThanOrEqual(2)
        }
      }

      const wave = level.decisions.find((decision) => decision.kind === 'wave')
      expect(wave).toBeTruthy()
      for (const option of wave?.options ?? []) {
        expect(option.sequence).toBeTruthy()
        if (option.sequence) {
          expect(option.sequence.length).toBeGreaterThanOrEqual(2)
          expect(new Set(option.sequence).size).toBe(option.sequence.length)
        }
      }
    }
  })

  it('references every check tag in at least one option', () => {
    for (const level of legacyLevels) {
      const tags = new Set(
        level.decisions.flatMap((decision) =>
          decision.options.flatMap((option) => option.tags ?? []),
        ),
      )
      for (const check of level.checks) {
        expect(tags.has(check.requiresTag), `${level.id}: ${check.requiresTag}`).toBe(true)
      }
    }
  })

  it('is solvable with three stars on every level', () => {
    for (const level of legacyLevels) {
      const best = bestResult(level)
      expect(best.result.complete).toBe(true)
      expect(best.result.score, `level ${level.id}`).toBeGreaterThanOrEqual(85)
      expect(best.result.stars, `level ${level.id}`).toBe(3)
      expect(
        best.result.incidents.filter((incident) => incident.status === 'breach'),
        `level ${level.id} best path should not breach`,
      ).toHaveLength(0)
    }
  })

  it('always has a strong path that passes checks and targets', () => {
    for (const level of legacyLevels) {
      const result = evaluateLevel(level, strongChoices(level))
      expect(result.complete).toBe(true)
      expect(result.stars, `level ${level.id}`).toBe(3)
      expect(result.incidents.every((incident) => incident.status === 'passed')).toBe(true)
      expect(result.dimensions.reduce((sum, dimension) => sum + dimension.points, 0)).toBe(
        result.score,
      )
    }
  })

  it('scores careless choices lower and deterministic', () => {
    for (const level of legacyLevels) {
      const good = evaluateLevel(level, strongChoices(level))
      const bad = evaluateLevel(level, worstChoices(level))
      expect(bad.score).toBeLessThan(good.score)
      expect(bad.stars).toBeLessThan(3)
      const repeated = evaluateLevel(level, strongChoices(level))
      expect(repeated).toEqual(good)
    }
  })

  it('surfaces dependency breaches on a wrong wave', () => {
    const level = findLevel(1)
    const riskyWave = level.decisions[0].options.find(
      (option) => option.quality === 'risky',
    )
    expect(riskyWave?.sequence).toEqual(['compass', 'orion', 'sklad'])
    const result = evaluateLevel(level, [
      { decisionId: level.decisions[0].id, optionId: riskyWave?.id ?? '' },
      ...strongChoices(level).slice(1),
    ])
    expect(result.dependencyBreaches).toHaveLength(2)
    expect(result.incidents.filter((incident) => incident.kind === 'dependency')).toHaveLength(2)
    expect(result.metrics.risk).toBeGreaterThan(level.initial.risk)
    expect(result.stars).toBeLessThanOrEqual(1)
  })

  it('caps stars when a required check fails', () => {
    const level = findLevel(1)
    const result = evaluateLevel(level, [
      {
        decisionId: level.decisions[0].id,
        optionId: level.decisions[0].options[0].id,
      },
      {
        decisionId: level.decisions[1].id,
        optionId: level.decisions[1].options[0].id,
      },
      {
        decisionId: level.decisions[2].id,
        optionId: level.decisions[2].options[2].id,
      },
    ])
    expect(
      result.incidents.some(
        (incident) => incident.kind === 'check' && incident.status === 'breach',
      ),
    ).toBe(true)
    expect(result.stars).toBeLessThanOrEqual(2)
  })

  it('fails incomplete plans without stars', () => {
    const level = findLevel(3)
    const result = evaluateLevel(level, [
      {
        decisionId: level.decisions[0].id,
        optionId: level.decisions[0].options[0].id,
      },
    ])
    expect(isLevelComplete(level, [])).toBe(false)
    expect(result.complete).toBe(false)
    expect(result.stars).toBe(0)
    expect(result.score).toBe(0)
  })

  it('finds dependency breaches only when both systems are in sequence', () => {
    const level = findLevel(1)
    expect(dependencyBreachesForSequence(level, ['orion', 'sklad', 'compass'])).toHaveLength(0)
    expect(dependencyBreachesForSequence(level, ['compass', 'orion', 'sklad'])).toHaveLength(2)
    expect(dependencyBreachesForSequence(level, ['sklad', 'orion'])).toHaveLength(1)
  })

  it('maps scores and outcomes to stars', () => {
    expect(starsForScore(0)).toBe(0)
    expect(starsForScore(47)).toBe(0)
    expect(starsForScore(48)).toBe(1)
    expect(starsForScore(67)).toBe(1)
    expect(starsForScore(68)).toBe(2)
    expect(starsForScore(84)).toBe(2)
    expect(starsForScore(85)).toBe(3)
    expect(starsForScore(100)).toBe(3)
    expect(outcomeForStars(0)).toBe('failed')
    expect(outcomeForStars(1)).toBe('fragile')
    expect(outcomeForStars(2)).toBe('contained')
    expect(outcomeForStars(3)).toBe('stable')
  })
})

describe('Legacy Maze progress', () => {
  it('starts with only level 1 unlocked', () => {
    const progress = createLegacyProgress()
    expect(isLegacyLevelUnlocked(progress, 1)).toBe(true)
    expect(isLegacyLevelUnlocked(progress, 2)).toBe(false)
    expect(getLegacyLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getLegacyLevelProgress(progress, 2).status).toBe('locked')
    expect(getLegacyNextLevel(progress)).toBe(1)
    expect(getLegacyCompletedCount(progress)).toBe(0)
    expect(getLegacyTotalStars(progress)).toBe(0)
  })

  it('records best result, attempts and unlocks the next level', () => {
    const level = findLevel(1)
    const good = evaluateLevel(level, strongChoices(level))
    let progress = createLegacyProgress()
    progress = recordLegacyAttempt(progress, 1, good, '2026-12-12T10:00:00.000Z')
    expect(getLegacyLevelProgress(progress, 1).stars).toBe(3)
    expect(getLegacyLevelProgress(progress, 1).bestScore).toBe(good.score)
    expect(getLegacyLevelProgress(progress, 1).attempts).toBe(1)
    expect(getLegacyLevelProgress(progress, 1).status).toBe('completed')
    expect(isLegacyLevelUnlocked(progress, 2)).toBe(true)
    expect(getLegacyNextLevel(progress)).toBe(2)
    expect(getLegacyChapterCompleted(progress, 1)).toBe(1)
    expect(progress.games['legacy-maze'].achievements).toContain('first-cutover')

    const bad = evaluateLevel(level, worstChoices(level))
    progress = recordLegacyAttempt(progress, 1, bad, '2026-12-12T10:10:00.000Z')
    expect(getLegacyLevelProgress(progress, 1).stars).toBe(3)
    expect(getLegacyLevelProgress(progress, 1).bestScore).toBe(good.score)
    expect(getLegacyLevelProgress(progress, 1).attempts).toBe(2)
    expect(getLegacyLevelProgress(progress, 1).completedAt).toBe(
      '2026-12-12T10:00:00.000Z',
    )
  })

  it('does not unlock the next level on a zero-star attempt', () => {
    const level = findLevel(1)
    const bad = evaluateLevel(level, worstChoices(level))
    const progress = recordLegacyAttempt(
      createLegacyProgress(),
      1,
      { ...bad, stars: 0, score: 20 },
      '2026-12-12T10:00:00.000Z',
    )
    expect(getLegacyLevelProgress(progress, 1).status).toBe('unlocked')
    expect(isLegacyLevelUnlocked(progress, 2)).toBe(false)
    expect(getLegacyLevelProgress(progress, 1).attempts).toBe(1)
  })

  it('exports and imports a round-trip with BOM support', () => {
    const level = findLevel(1)
    const result = evaluateLevel(level, strongChoices(level))
    const progress = recordLegacyAttempt(createLegacyProgress(), 1, result)
    const serialized = serializeLegacyProgress(progress)
    const parsed = parseLegacyProgress(serialized)
    expect(parsed.schemaVersion).toBe(1)
    expect(parsed.app).toBe('skillforge')
    expect(parsed.games['legacy-maze'].levels['1']).toEqual(
      progress.games['legacy-maze'].levels['1'],
    )
    expect(parsed.games['legacy-maze'].achievements).toEqual(
      progress.games['legacy-maze'].achievements,
    )

    const withBom = parseLegacyProgress(`\uFEFF${serialized}`)
    expect(withBom.games['legacy-maze'].levels['1'].bestScore).toBe(result.score)
  })

  it('merges best stars and score without losing attempts', () => {
    const level = findLevel(1)
    const good = evaluateLevel(level, strongChoices(level))
    const current = recordLegacyAttempt(
      createLegacyProgress(),
      1,
      good,
      '2026-12-12T10:00:00.000Z',
    )

    const incoming = createLegacyProgress()
    incoming.games['legacy-maze'].levels['1'] = {
      status: 'completed',
      stars: 2,
      bestScore: 70,
      attempts: 4,
      completedAt: '2026-12-01T10:00:00.000Z',
      state: { compliance: 60, outcome: 'contained' },
    }
    incoming.games['legacy-maze'].levels['2'] = {
      status: 'completed',
      stars: 1,
      bestScore: 52,
      attempts: 2,
      completedAt: '2026-12-02T10:00:00.000Z',
      state: { compliance: 55, outcome: 'fragile' },
    }

    const merged = mergeLegacyProgress(current, incoming)
    const first = merged.games['legacy-maze'].levels['1']
    expect(first.stars).toBe(3)
    expect(first.bestScore).toBe(good.score)
    expect(first.attempts).toBe(4)
    expect(first.completedAt).toBe('2026-12-12T10:00:00.000Z')
    expect(merged.games['legacy-maze'].levels['2'].stars).toBe(1)
    expect(isLegacyLevelUnlocked(merged, 3)).toBe(true)
  })

  it('rejects broken exports', () => {
    expect(() => parseLegacyProgress('{oops')).toThrow(/JSON/)
    expect(() => parseLegacyProgress(JSON.stringify({ schemaVersion: 2 }))).toThrow(
      /версия схемы/,
    )
    expect(() =>
      parseLegacyProgress(
        JSON.stringify({
          schemaVersion: 1,
          app: 'skillforge',
          games: { 'legacy-maze': { levels: {} } },
        }),
      ),
    ).not.toThrow()

    const base = {
      schemaVersion: 1,
      app: 'skillforge',
      exportedAt: '2026-12-12T10:00:00.000Z',
      player: { alias: 'player', createdAt: '2026-12-01T10:00:00.000Z' },
      games: {
        'legacy-maze': {
          version: '1.0.0',
          levels: {
            '13': { status: 'completed', stars: 3, bestScore: 90, attempts: 1 },
          },
          achievements: [],
        },
      },
    }
    expect(() => parseLegacyProgress(JSON.stringify(base))).toThrow(/Неизвестный уровень/)

    const badStars = {
      ...base,
      games: {
        'legacy-maze': {
          ...base.games['legacy-maze'],
          levels: {
            '1': { status: 'completed', stars: 4, bestScore: 90, attempts: 1 },
          },
        },
      },
    }
    expect(() => parseLegacyProgress(JSON.stringify(badStars))).toThrow(/звёзды/)

    const completedWithoutStars = {
      ...base,
      games: {
        'legacy-maze': {
          ...base.games['legacy-maze'],
          levels: {
            '1': { status: 'completed', stars: 0, bestScore: 0, attempts: 1 },
          },
        },
      },
    }
    expect(() => parseLegacyProgress(JSON.stringify(completedWithoutStars))).toThrow(
      /хотя бы одну звезду/,
    )
  })

  it('grants chapter, boss and perfect achievements', () => {
    let progress = createLegacyProgress()
    for (const level of legacyLevels) {
      const result = evaluateLevel(level, strongChoices(level))
      progress = recordLegacyAttempt(
        progress,
        level.id,
        result,
        '2026-12-12T10:00:00.000Z',
      )
    }
    expect(getLegacyCompletedCount(progress)).toBe(LEGACY_TOTAL_LEVELS)
    expect(getLegacyTotalStars(progress)).toBe(36)
    expect(progress.games['legacy-maze'].achievements).toEqual(
      expect.arrayContaining([
        'first-cutover',
        'audit-closed',
        'migration-closed',
        'compliance-closed',
        'full-maze',
        'clean-cutover',
        'data-guard',
        'commission-ready',
        'perfect-maze',
      ]),
    )
  })

  it('uses the documented storage key', () => {
    expect(LM_STORAGE_KEY).toBe('skillforge.legacy-maze.v1')
  })
})

import { describe, expect, it } from 'vitest'
import {
  ZD_CHAPTERS,
  ZD_TOTAL_LEVELS,
  ZD_TOTAL_STARS,
  zeroDayLevels,
} from '../../src/games/zero-day/levels'
import {
  applyEffects,
  evaluateLevel,
  metricsForChoices,
  riskIndex,
} from '../../src/games/zero-day/engine'
import {
  ZD_GAME_ID,
  ZD_STORAGE_KEY,
  createZeroDayProgress,
  getZeroDayChapterCompleted,
  getZeroDayChapterStars,
  getZeroDayCompletedCount,
  getZeroDayLevelProgress,
  getZeroDayNextLevel,
  getZeroDayTotalStars,
  isZeroDayLevelUnlocked,
  mergeZeroDayProgress,
  parseZeroDayProgress,
  recordZeroDayAttempt,
  serializeZeroDayProgress,
} from '../../src/games/zero-day/progress'
import {
  METRIC_KEYS,
  ROLE_IDS,
  type Choice,
  type Quality,
  type RoleId,
  type ZeroDayLevel,
} from '../../src/games/zero-day/types'

function choicesFor(level: ZeroDayLevel, quality: Quality): Choice[] {
  return level.decisions.map((decision) => {
    const option = decision.options.find((item) => item.quality === quality)
    if (!option) throw new Error(`Level ${level.id} has no ${quality} option`)
    return { decisionId: decision.id, optionId: option.id }
  })
}

function bestRoles(level: ZeroDayLevel): RoleId[] {
  const roles = new Set<RoleId>()
  for (const decision of level.decisions) {
    const option = decision.options.find((item) => item.quality === 'best')
    if (option?.requiresRole) roles.add(option.requiresRole)
  }
  return [...roles]
}

function bestResult(level: ZeroDayLevel) {
  return evaluateLevel(level, choicesFor(level, 'best'), bestRoles(level))
}

describe('zero day levels', () => {
  it('has 12 incidents and 3 chapters of 4', () => {
    expect(ZD_TOTAL_LEVELS).toBe(12)
    expect(ZD_CHAPTERS).toHaveLength(3)
    expect(zeroDayLevels).toHaveLength(12)
    for (const chapter of ZD_CHAPTERS) {
      expect(zeroDayLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(zeroDayLevels.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    expect(
      zeroDayLevels.reduce((sum, level) => sum + level.decisions.length, 0),
    ).toBe(49)
  })

  it('gives every incident four roles, 3–5 decisions and three options', () => {
    for (const level of zeroDayLevels) {
      expect(Object.keys(level.roles).sort()).toEqual([...ROLE_IDS].sort())
      expect(level.decisions.length).toBeGreaterThanOrEqual(3)
      expect(level.decisions.length).toBeLessThanOrEqual(5)
      expect(level.roleSlots).toBeGreaterThanOrEqual(1)
      expect(level.roleSlots).toBeLessThanOrEqual(4)
      expect(level.timeBudget).toBeGreaterThan(0)
      expect(level.brief.length).toBeGreaterThan(80)
      expect(level.debrief.length).toBeGreaterThan(30)

      for (const key of METRIC_KEYS) {
        expect(level.initialMetrics[key]).toBeGreaterThanOrEqual(0)
        expect(level.initialMetrics[key]).toBeLessThanOrEqual(100)
      }

      const decisionIds = new Set<string>()
      for (const decision of level.decisions) {
        expect(decisionIds.has(decision.id)).toBe(false)
        decisionIds.add(decision.id)
        expect(decision.options).toHaveLength(3)
        expect(decision.options.filter((option) => option.quality === 'best')).toHaveLength(1)
        expect(decision.options.some((option) => !option.requiresRole)).toBe(true)

        const optionIds = new Set<string>()
        for (const option of decision.options) {
          expect(optionIds.has(option.id)).toBe(false)
          optionIds.add(option.id)
          expect(option.minutes).toBeGreaterThanOrEqual(0)
          expect(Object.keys(option.effects).length).toBeGreaterThan(0)
          for (const key of Object.keys(option.effects)) {
            expect(METRIC_KEYS.includes(key as (typeof METRIC_KEYS)[number])).toBe(true)
          }
          if (option.requiresRole) {
            expect(ROLE_IDS.includes(option.requiresRole)).toBe(true)
          }
          for (const tag of option.tags ?? []) {
            expect(['communication', 'compliance']).toContain(tag)
          }
        }
      }

      const requiredRoles = bestRoles(level)
      expect(requiredRoles.length).toBeGreaterThan(0)
      expect(requiredRoles.length).toBeLessThanOrEqual(level.roleSlots)

      const allOptions = level.decisions.flatMap((decision) => decision.options)
      expect(
        allOptions.some((option) => option.tags?.includes('communication')),
      ).toBe(true)
      expect(
        allOptions.some((option) => option.tags?.includes('compliance')),
      ).toBe(true)
    }
  })

  it('marks only the last level as the boss', () => {
    expect(zeroDayLevels[11].boss).toBe(true)
    expect(zeroDayLevels[11].decisions).toHaveLength(5)
    expect(zeroDayLevels.slice(0, 11).every((level) => !level.boss)).toBe(true)
  })

  it('has a strong path with three stars inside the time budget', () => {
    for (const level of zeroDayLevels) {
      const result = bestResult(level)
      expect(result.correct).toBe(level.decisions.length)
      expect(result.overtime).toBe(0)
      expect(result.roleCoverage).toBe(100)
      expect(result.score).toBeGreaterThanOrEqual(85)
      expect(result.stars).toBe(3)
      expect(result.outcomeKey).toBe('controlled')
      expect(result.outcomeText).toBe(level.outcomes.controlled)
    }
  })

  it('has a weak path that fails and ends with more risk', () => {
    for (const level of zeroDayLevels) {
      const best = bestResult(level)
      const bad = evaluateLevel(level, choicesFor(level, 'bad'), [])
      expect(bad.stars).toBe(0)
      expect(bad.score).toBeLessThan(45)
      expect(bad.outcomeKey).not.toBe('controlled')
      expect(bad.risk).toBeGreaterThan(best.risk)
    }
  })
})

describe('zero day engine', () => {
  it('clamps risk metrics to 0–100', () => {
    const level = zeroDayLevels[0]
    const high = applyEffects(level.initialMetrics, { severity: 500, dataLoss: 500 })
    expect(high.severity).toBe(100)
    expect(high.dataLoss).toBe(100)
    const low = applyEffects(level.initialMetrics, { severity: -500, dataLoss: -500 })
    expect(low.severity).toBe(0)
    expect(low.dataLoss).toBe(0)
  })

  it('is deterministic and matches the metric path', () => {
    const level = zeroDayLevels[11]
    const choices = choicesFor(level, 'best')
    const roles = bestRoles(level)
    const first = evaluateLevel(level, choices, roles)
    const second = evaluateLevel(level, choices, roles)
    expect(first).toEqual(second)
    expect(first.metrics).toEqual(metricsForChoices(level, choices))
    expect(first.decisionsTotal).toBe(5)
  })

  it('rewards role coverage', () => {
    const level = zeroDayLevels[0]
    const choices = choicesFor(level, 'best')
    const withoutRoles = evaluateLevel(level, choices, [])
    const withRoles = evaluateLevel(level, choices, bestRoles(level))
    expect(withoutRoles.roleCoverage).toBe(0)
    expect(withRoles.roleCoverage).toBe(100)
    expect(withRoles.score).toBeGreaterThan(withoutRoles.score)
  })

  it('penalizes time over the budget', () => {
    const level = zeroDayLevels[0]
    const choices: Choice[] = [
      { decisionId: 'd1', optionId: 'd1b' },
      { decisionId: 'd2', optionId: 'd2a' },
      { decisionId: 'd3', optionId: 'd3b' },
      { decisionId: 'd4', optionId: 'd4a' },
    ]
    const overtime = evaluateLevel(level, choices, ['soc', 'comms'])
    const relaxed = evaluateLevel({ ...level, timeBudget: 1000 }, choices, ['soc', 'comms'])
    expect(overtime.overtime).toBeGreaterThan(0)
    expect(overtime.score).toBeLessThan(relaxed.score)
    expect(overtime.dimensions.some((dimension) => dimension.key === 'outcome')).toBe(true)
  })

  it('reports the final risk index', () => {
    const level = zeroDayLevels[0]
    const result = bestResult(level)
    expect(result.risk).toBe(riskIndex(result.metrics))
    expect(result.outcomeKey).toBe('controlled')
    expect(result.outcomeText).toBe(level.outcomes.controlled)
  })
})

describe('zero day progress', () => {
  it('uses the required storage key and game slice', () => {
    expect(ZD_STORAGE_KEY).toBe('skillforge.zero-day.v1')
    expect(ZD_GAME_ID).toBe('zero-day')
  })

  it('starts with level 1 unlocked and nothing completed', () => {
    const progress = createZeroDayProgress()
    expect(isZeroDayLevelUnlocked(progress, 1)).toBe(true)
    expect(isZeroDayLevelUnlocked(progress, 2)).toBe(false)
    expect(getZeroDayLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getZeroDayLevelProgress(progress, 2).status).toBe('locked')
    expect(getZeroDayCompletedCount(progress)).toBe(0)
    expect(getZeroDayNextLevel(progress)).toBe(1)
  })

  it('records a completion, keeps the best score and unlocks the next level', () => {
    const level = zeroDayLevels[0]
    const result = bestResult(level)
    let progress = recordZeroDayAttempt(createZeroDayProgress(), 1, result)
    expect(getZeroDayLevelProgress(progress, 1).status).toBe('completed')
    expect(getZeroDayLevelProgress(progress, 1).stars).toBe(3)
    expect(getZeroDayLevelProgress(progress, 1).bestScore).toBe(result.score)
    expect(getZeroDayLevelProgress(progress, 1).attempts).toBe(1)
    expect(isZeroDayLevelUnlocked(progress, 2)).toBe(true)
    expect(getZeroDayNextLevel(progress)).toBe(2)
    expect(getZeroDayTotalStars(progress)).toBe(3)
    expect(progress.games['zero-day'].achievements).toContain('first-alert')
    expect(progress.games['zero-day'].achievements).toContain('clean-exit')

    const weak = evaluateLevel(level, choicesFor(level, 'ok'), [])
    progress = recordZeroDayAttempt(progress, 1, weak)
    expect(getZeroDayLevelProgress(progress, 1).attempts).toBe(2)
    expect(getZeroDayLevelProgress(progress, 1).stars).toBe(3)
    expect(getZeroDayLevelProgress(progress, 1).bestScore).toBe(result.score)
  })

  it('does not complete a level on a zero-star attempt', () => {
    const level = zeroDayLevels[0]
    const weak = evaluateLevel(level, choicesFor(level, 'bad'), [])
    const progress = recordZeroDayAttempt(createZeroDayProgress(), 1, weak)
    expect(getZeroDayLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getZeroDayLevelProgress(progress, 1).attempts).toBe(1)
    expect(isZeroDayLevelUnlocked(progress, 2)).toBe(false)
    expect(getZeroDayNextLevel(progress)).toBe(1)
  })

  it('tracks chapter completion and stars', () => {
    let progress = createZeroDayProgress()
    for (const level of zeroDayLevels.slice(0, 4)) {
      progress = recordZeroDayAttempt(progress, level.id, bestResult(level))
    }
    expect(getZeroDayChapterCompleted(progress, 1)).toBe(4)
    expect(getZeroDayChapterStars(progress, 1)).toBe(12)
    expect(getZeroDayChapterCompleted(progress, 2)).toBe(0)
    expect(progress.games['zero-day'].achievements).toContain('detection-closed')
  })

  it('completes the full shift and awards the perfect achievement', () => {
    let progress = createZeroDayProgress()
    for (const level of zeroDayLevels) {
      progress = recordZeroDayAttempt(progress, level.id, bestResult(level))
    }
    expect(getZeroDayCompletedCount(progress)).toBe(ZD_TOTAL_LEVELS)
    expect(getZeroDayTotalStars(progress)).toBe(ZD_TOTAL_STARS)
    expect(progress.games['zero-day'].achievements).toEqual(
      expect.arrayContaining([
        'full-shift',
        'perfect-shift',
        'consequences-closed',
        'data-guard',
      ]),
    )
  })

  it('round-trips export and import, including a UTF-8 BOM', () => {
    const level = zeroDayLevels[0]
    const result = bestResult(level)
    const progress = recordZeroDayAttempt(createZeroDayProgress(), 1, result)
    const text = serializeZeroDayProgress(progress)
    const imported = parseZeroDayProgress(text)
    expect(imported.games['zero-day'].levels['1'].stars).toBe(3)
    expect(imported.games['zero-day'].levels['1'].bestScore).toBe(result.score)
    expect(imported.games['zero-day'].achievements).toContain('first-alert')

    const withBom = parseZeroDayProgress(`\uFEFF${text}`)
    expect(withBom.games['zero-day'].levels['1'].attempts).toBe(1)
  })

  it('merges best results and achievements', () => {
    const level1 = zeroDayLevels[0]
    const level2 = zeroDayLevels[1]
    const strong = recordZeroDayAttempt(
      createZeroDayProgress(),
      1,
      bestResult(level1),
    )
    let incoming = recordZeroDayAttempt(
      createZeroDayProgress(),
      1,
      evaluateLevel(level1, choicesFor(level1, 'bad'), []),
    )
    incoming = recordZeroDayAttempt(
      incoming,
      1,
      evaluateLevel(level1, choicesFor(level1, 'ok'), []),
    )
    incoming = recordZeroDayAttempt(incoming, 2, bestResult(level2))
    const merged = mergeZeroDayProgress(strong, incoming)
    expect(merged.games['zero-day'].levels['1'].stars).toBe(3)
    expect(merged.games['zero-day'].levels['1'].bestScore).toBe(
      strong.games['zero-day'].levels['1'].bestScore,
    )
    expect(merged.games['zero-day'].levels['1'].attempts).toBe(2)
    expect(merged.games['zero-day'].levels['2'].status).toBe('completed')
    expect(merged.games['zero-day'].achievements).toContain('first-alert')
  })

  it('rejects unsupported, broken and foreign files', () => {
    const text = serializeZeroDayProgress(createZeroDayProgress())
    const raw = JSON.parse(text) as Record<string, unknown>
    raw.schemaVersion = 2
    expect(() => parseZeroDayProgress(JSON.stringify(raw))).toThrow(/версия/i)

    expect(() => parseZeroDayProgress('{')).toThrow(/JSON/i)

    const foreign = JSON.parse(text) as { games: Record<string, unknown> }
    foreign.games = {}
    expect(() => parseZeroDayProgress(JSON.stringify(foreign))).toThrow(/Zero Day/i)

    const badStars = JSON.parse(text) as {
      games: { 'zero-day': { levels: Record<string, { stars: number }> } }
    }
    badStars.games['zero-day'].levels['1'] = {
      status: 'completed',
      stars: 5,
      bestScore: 90,
      attempts: 1,
      completedAt: null,
    } as never
    expect(() => parseZeroDayProgress(JSON.stringify(badStars))).toThrow(/звёзды/i)

    const badLevel = JSON.parse(text) as {
      games: { 'zero-day': { levels: Record<string, unknown> } }
    }
    badLevel.games['zero-day'].levels['13'] = {
      status: 'completed',
      stars: 1,
      bestScore: 50,
      attempts: 1,
    }
    expect(() => parseZeroDayProgress(JSON.stringify(badLevel))).toThrow(/Неизвестный уровень/i)
  })
})

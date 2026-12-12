import { describe, expect, it } from 'vitest'
import {
  createInitialProgress,
  getCompletedCount,
  getLevelProgress,
  getNextLevel,
  getTotalStars,
  isLevelUnlocked,
  mergeProgress,
  parseImportedProgress,
  recordCompletion,
  serializeProgress,
} from '../../src/progress'
import type { ScoreResult } from '../../src/types'

const perfect: ScoreResult = {
  correct: true,
  score: 90,
  stars: 3,
  relevantChecks: 2,
  wrongChecks: 0,
  followUpCorrect: null,
}

describe('progress', () => {
  it('starts with level 1 unlocked and level 2 locked', () => {
    const progress = createInitialProgress()
    expect(isLevelUnlocked(progress, 1)).toBe(true)
    expect(isLevelUnlocked(progress, 2)).toBe(false)
    expect(getLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getLevelProgress(progress, 2).status).toBe('locked')
  })

  it('completes a level and unlocks the next one', () => {
    let progress = createInitialProgress()
    progress = recordCompletion(progress, 1, perfect, 60_000)
    expect(getCompletedCount(progress)).toBe(1)
    expect(getTotalStars(progress)).toBe(3)
    expect(isLevelUnlocked(progress, 2)).toBe(true)
    expect(getNextLevel(progress)).toBe(2)
    expect(getLevelProgress(progress, 1).bestScore).toBe(90)
  })

  it('does not downgrade a better result', () => {
    let progress = createInitialProgress()
    progress = recordCompletion(progress, 1, perfect, 60_000)
    progress = recordCompletion(progress, 1, { ...perfect, score: 70, stars: 2 }, 30_000)
    expect(getLevelProgress(progress, 1).bestScore).toBe(90)
    expect(getLevelProgress(progress, 1).stars).toBe(3)
    expect(getLevelProgress(progress, 1).attempts).toBe(2)
  })

  it('round-trips export and import', () => {
    let progress = createInitialProgress()
    progress = recordCompletion(progress, 1, perfect, 60_000)
    const imported = parseImportedProgress(serializeProgress(progress))
    expect(imported.games['signal-noise'].levels['1'].bestScore).toBe(90)
    expect(imported.games['signal-noise'].levels['1'].stars).toBe(3)
  })

  it('accepts a UTF-8 BOM', () => {
    const progress = createInitialProgress()
    const imported = parseImportedProgress(`\uFEFF${serializeProgress(progress)}`)
    expect(imported.schemaVersion).toBe(1)
  })

  it('merges by keeping the best score and stars', () => {
    const current = recordCompletion(createInitialProgress(), 1, perfect, 60_000)
    const incoming = recordCompletion(
      createInitialProgress(),
      1,
      { ...perfect, score: 70, stars: 2 },
      30_000,
    )
    const merged = mergeProgress(current, incoming)
    expect(merged.games['signal-noise'].levels['1'].bestScore).toBe(90)
    expect(merged.games['signal-noise'].levels['1'].stars).toBe(3)
  })

  it('rejects an unsupported schema', () => {
    const progress = createInitialProgress()
    const raw = JSON.parse(serializeProgress(progress))
    raw.schemaVersion = 2
    expect(() => parseImportedProgress(JSON.stringify(raw))).toThrow(/версия/i)
  })

  it('rejects broken JSON', () => {
    expect(() => parseImportedProgress('{')).toThrow(/JSON/i)
  })
})

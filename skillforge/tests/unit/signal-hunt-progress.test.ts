import { describe, expect, it } from 'vitest'
import {
  MAX_STARS,
  SIGNAL_GAME_ID,
  SIGNAL_SCHEMA_VERSION,
  SIGNAL_STORAGE_KEY,
  createSignalProgress,
  getSignalChapterStars,
  getSignalCompletedCount,
  getSignalLevelView,
  getSignalNextLevel,
  getSignalTotalBestScore,
  getSignalTotalStars,
  isSignalLevelUnlocked,
  loadSignalProgress,
  mergeSignalProgress,
  parseSignalProgress,
  recordSignalResult,
  resetSignalProgress,
  saveSignalProgress,
  serializeSignalProgress,
} from '../../src/arcade/signal-hunt-progress'

const NOW = '2026-12-13T10:00:00.000Z'

function played() {
  let progress = createSignalProgress(NOW)
  progress = recordSignalResult(progress, 1, 2, 812, NOW)
  progress = recordSignalResult(progress, 2, 1, 540, NOW)
  return progress
}

describe('signal hunt progress', () => {
  it('uses the documented storage key and schema', () => {
    expect(SIGNAL_STORAGE_KEY).toBe('skillforge.signal-hunt.v1')
    const progress = createSignalProgress(NOW)
    expect(progress.schemaVersion).toBe(SIGNAL_SCHEMA_VERSION)
    expect(progress.game).toBe(SIGNAL_GAME_ID)
    expect(progress.levels).toEqual({})
    expect(MAX_STARS).toBe(36)
  })

  it('unlocks level one, then one level per completed predecessor', () => {
    const progress = createSignalProgress(NOW)
    expect(isSignalLevelUnlocked(progress, 1)).toBe(true)
    expect(isSignalLevelUnlocked(progress, 2)).toBe(false)
    expect(isSignalLevelUnlocked(progress, 12)).toBe(false)
    expect(isSignalLevelUnlocked(progress, 0)).toBe(false)

    const afterOne = recordSignalResult(progress, 1, 1, 500, NOW)
    expect(isSignalLevelUnlocked(afterOne, 2)).toBe(true)
    expect(isSignalLevelUnlocked(afterOne, 3)).toBe(false)
    expect(getSignalNextLevel(afterOne)).toBe(2)
  })

  it('keeps best stars, best score and the attempt count', () => {
    const first = played()
    expect(getSignalLevelView(first, 1)).toMatchObject({
      stars: 2,
      bestScore: 812,
      attempts: 1,
      completed: true,
      unlocked: true,
    })

    const worse = recordSignalResult(first, 1, 1, 400, NOW)
    expect(getSignalLevelView(worse, 1)).toMatchObject({
      stars: 2,
      bestScore: 812,
      attempts: 2,
    })

    const better = recordSignalResult(worse, 1, 3, 1200, NOW)
    expect(getSignalLevelView(better, 1)).toMatchObject({
      stars: 3,
      bestScore: 1200,
      attempts: 3,
      completedAt: NOW,
    })
  })

  it('counts stars, completions and best scores', () => {
    const progress = played()
    expect(getSignalCompletedCount(progress)).toBe(2)
    expect(getSignalTotalStars(progress)).toBe(3)
    expect(getSignalTotalBestScore(progress)).toBe(1352)
    expect(getSignalChapterStars(progress, 1)).toBe(3)
    expect(getSignalChapterStars(progress, 2)).toBe(0)
    expect(getSignalNextLevel(progress)).toBe(3)
  })

  it('returns the boss as the default next level after a full arc', () => {
    let progress = createSignalProgress(NOW)
    for (let id = 1; id <= 12; id += 1) {
      progress = recordSignalResult(progress, id, 3, 900, NOW)
    }
    expect(getSignalCompletedCount(progress)).toBe(12)
    expect(getSignalTotalStars(progress)).toBe(36)
    expect(getSignalNextLevel(progress)).toBe(12)
    expect(isSignalLevelUnlocked(progress, 12)).toBe(true)
  })

  it('ignores invalid level ids instead of corrupting the save', () => {
    const progress = createSignalProgress(NOW)
    expect(recordSignalResult(progress, 0, 3, 900, NOW)).toBe(progress)
    expect(recordSignalResult(progress, 13, 3, 900, NOW)).toBe(progress)
    expect(recordSignalResult(progress, 1.5, 3, 900, NOW)).toBe(progress)
  })

  it('serializes a valid schema and parses it back', () => {
    const progress = played()
    const text = serializeSignalProgress(progress)
    const parsed = parseSignalProgress(text)
    expect(parsed.levels).toEqual(progress.levels)
    expect(parsed.game).toBe(SIGNAL_GAME_ID)
    expect(parsed.exportedAt).not.toBe('')
  })

  it('accepts a UTF-8 BOM on import', () => {
    const text = `\uFEFF${serializeSignalProgress(played())}`
    const parsed = parseSignalProgress(text)
    expect(getSignalTotalStars(parsed)).toBe(3)
  })

  it('rejects broken JSON, foreign games and bad values', () => {
    expect(() => parseSignalProgress('{')).toThrow('JSON')
    expect(() =>
      parseSignalProgress(JSON.stringify({ ...createSignalProgress(NOW), game: 'zero-day' })),
    ).toThrow('Signal Hunt')
    expect(() =>
      parseSignalProgress(
        JSON.stringify({ ...createSignalProgress(NOW), schemaVersion: 2 }),
      ),
    ).toThrow('схемы')
    expect(() =>
      parseSignalProgress(
        JSON.stringify({
          ...createSignalProgress(NOW),
          levels: { 1: { stars: 4, bestScore: 10, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('звёзды')
    expect(() =>
      parseSignalProgress(
        JSON.stringify({
          ...createSignalProgress(NOW),
          levels: { 1: { stars: 1, bestScore: -10, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('счёт')
    expect(() =>
      parseSignalProgress(
        JSON.stringify({
          ...createSignalProgress(NOW),
          levels: { 14: { stars: 1, bestScore: 10, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('уровень')
    expect(() =>
      parseSignalProgress(
        JSON.stringify({
          ...createSignalProgress(NOW),
          levels: {
            1: { stars: 1, bestScore: 10, attempts: 1, completedAt: null },
            3: { stars: 1, bestScore: 10, attempts: 1, completedAt: null },
          },
        }),
      ),
    ).toThrow('последователен')
  })

  it('merges by best result and never downgrades', () => {
    const current = played()
    const incoming = createSignalProgress(NOW)
    incoming.levels['1'] = { stars: 3, bestScore: 1000, attempts: 5, completedAt: NOW }
    incoming.levels['3'] = { stars: 2, bestScore: 700, attempts: 2, completedAt: NOW }

    const merged = mergeSignalProgress(current, incoming)
    expect(getSignalLevelView(merged, 1)).toMatchObject({
      stars: 3,
      bestScore: 1000,
      attempts: 5,
    })
    expect(getSignalLevelView(merged, 2)).toMatchObject({ stars: 1, bestScore: 540 })
    expect(getSignalLevelView(merged, 3)).toMatchObject({ stars: 2, bestScore: 700 })
    expect(getSignalTotalStars(merged)).toBe(6)
  })

  it('replaces a save when the caller wants a clean slate', () => {
    const incoming = createSignalProgress(NOW)
    incoming.levels['1'] = { stars: 1, bestScore: 480, attempts: 1, completedAt: NOW }
    // Replace is just "use the parsed file"; merge is opt-in.
    expect(getSignalTotalStars(incoming)).toBe(1)
    expect(getSignalCompletedCount(incoming)).toBe(1)
    const replaced = parseSignalProgress(serializeSignalProgress(incoming))
    expect(getSignalTotalStars(replaced)).toBe(1)
    expect(getSignalLevelView(replaced, 2)).toMatchObject({ stars: 0, bestScore: 0, attempts: 0 })
    expect(getSignalCompletedCount(mergeSignalProgress(played(), incoming))).toBe(2)
  })

  it('loads, saves and resets through localStorage when available', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
    }
    const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { localStorage: storage },
    })
    try {
      expect(getSignalTotalStars(loadSignalProgress())).toBe(0)
      saveSignalProgress(played())
      expect(store.get(SIGNAL_STORAGE_KEY)).toBeTruthy()
      expect(getSignalTotalStars(loadSignalProgress())).toBe(3)
      expect(getSignalTotalStars(resetSignalProgress())).toBe(0)
      expect(store.get(SIGNAL_STORAGE_KEY)).toBeTruthy()
    } finally {
      if (original) Object.defineProperty(globalThis, 'window', original)
      else delete (globalThis as { window?: unknown }).window
    }
  })
})

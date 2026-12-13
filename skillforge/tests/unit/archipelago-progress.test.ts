import { describe, expect, it } from 'vitest'
import {
  ARCH_GAME_ID,
  ARCH_MAX_STARS,
  ARCH_SCHEMA_VERSION,
  ARCH_STORAGE_KEY,
  ARCH_TOTAL_LEVELS,
  createArchProgress,
  getArchChapterStars,
  getArchCompletedCount,
  getArchLevelView,
  getArchNextLevel,
  getArchTotalBestSla,
  getArchTotalStars,
  isArchLevelUnlocked,
  loadArchProgress,
  mergeArchProgress,
  parseArchProgress,
  recordArchResult,
  resetArchProgress,
  saveArchProgress,
  serializeArchProgress,
} from '../../src/arcade/archipelago-progress'

const NOW = '2026-12-13T10:00:00.000Z'

function played() {
  let progress = createArchProgress(NOW)
  progress = recordArchResult(progress, 1, 2, 987, NOW)
  progress = recordArchResult(progress, 2, 1, 921, NOW)
  return progress
}

describe('archipelago progress', () => {
  it('uses the documented storage key and schema', () => {
    expect(ARCH_STORAGE_KEY).toBe('skillforge.archipelago-arcade.v1')
    const progress = createArchProgress(NOW)
    expect(progress.schemaVersion).toBe(ARCH_SCHEMA_VERSION)
    expect(progress.game).toBe(ARCH_GAME_ID)
    expect(progress.levels).toEqual({})
    expect(ARCH_TOTAL_LEVELS).toBe(12)
    expect(ARCH_MAX_STARS).toBe(36)
  })

  it('unlocks level one, then one level per completed predecessor', () => {
    const progress = createArchProgress(NOW)
    expect(isArchLevelUnlocked(progress, 1)).toBe(true)
    expect(isArchLevelUnlocked(progress, 2)).toBe(false)
    expect(isArchLevelUnlocked(progress, 12)).toBe(false)
    expect(isArchLevelUnlocked(progress, 0)).toBe(false)

    const afterOne = recordArchResult(progress, 1, 1, 950, NOW)
    expect(isArchLevelUnlocked(afterOne, 2)).toBe(true)
    expect(isArchLevelUnlocked(afterOne, 3)).toBe(false)
    expect(getArchNextLevel(afterOne)).toBe(2)
  })

  it('keeps best stars, best SLA and the attempt count', () => {
    const first = played()
    expect(getArchLevelView(first, 1)).toMatchObject({
      stars: 2,
      bestSla: 987,
      attempts: 1,
      completed: true,
      unlocked: true,
    })

    const worse = recordArchResult(first, 1, 1, 900, NOW)
    expect(getArchLevelView(worse, 1)).toMatchObject({
      stars: 2,
      bestSla: 987,
      attempts: 2,
    })

    const better = recordArchResult(worse, 1, 3, 1000, NOW)
    expect(getArchLevelView(better, 1)).toMatchObject({
      stars: 3,
      bestSla: 1000,
      attempts: 3,
      completedAt: NOW,
    })
  })

  it('records failed runs as attempts without stars', () => {
    const failed = recordArchResult(createArchProgress(NOW), 1, 0, 610, NOW)
    expect(getArchLevelView(failed, 1)).toMatchObject({
      stars: 0,
      bestSla: 610,
      attempts: 1,
      completed: false,
      unlocked: true,
    })
    expect(getArchNextLevel(failed)).toBe(1)
  })

  it('counts stars, completions and best SLA', () => {
    const progress = played()
    expect(getArchCompletedCount(progress)).toBe(2)
    expect(getArchTotalStars(progress)).toBe(3)
    expect(getArchTotalBestSla(progress)).toBe(1908)
    expect(getArchChapterStars(progress, 1)).toBe(3)
    expect(getArchChapterStars(progress, 2)).toBe(0)
    expect(getArchNextLevel(progress)).toBe(3)
  })

  it('returns the boss as the default next level after a full arc', () => {
    let progress = createArchProgress(NOW)
    for (let id = 1; id <= 12; id += 1) {
      progress = recordArchResult(progress, id, 3, 1000, NOW)
    }
    expect(getArchCompletedCount(progress)).toBe(12)
    expect(getArchTotalStars(progress)).toBe(36)
    expect(getArchNextLevel(progress)).toBe(12)
    expect(isArchLevelUnlocked(progress, 12)).toBe(true)
  })

  it('ignores invalid level ids instead of corrupting the save', () => {
    const progress = createArchProgress(NOW)
    expect(recordArchResult(progress, 0, 3, 1000, NOW)).toBe(progress)
    expect(recordArchResult(progress, 13, 3, 1000, NOW)).toBe(progress)
    expect(recordArchResult(progress, 1.5, 3, 1000, NOW)).toBe(progress)
  })

  it('serializes a valid schema and parses it back', () => {
    const progress = played()
    const text = serializeArchProgress(progress)
    const parsed = parseArchProgress(text)
    expect(parsed.levels).toEqual(progress.levels)
    expect(parsed.game).toBe(ARCH_GAME_ID)
    expect(parsed.exportedAt).not.toBe('')
  })

  it('accepts a UTF-8 BOM on import', () => {
    const text = `\uFEFF${serializeArchProgress(played())}`
    const parsed = parseArchProgress(text)
    expect(getArchTotalStars(parsed)).toBe(3)
  })

  it('rejects broken JSON, foreign games and bad values', () => {
    expect(() => parseArchProgress('{')).toThrow('JSON')
    expect(() =>
      parseArchProgress(JSON.stringify({ ...createArchProgress(NOW), game: 'zero-day' })),
    ).toThrow('Archipelago')
    expect(() =>
      parseArchProgress(
        JSON.stringify({ ...createArchProgress(NOW), schemaVersion: 2 }),
      ),
    ).toThrow('schema')
    expect(() =>
      parseArchProgress(
        JSON.stringify({
          ...createArchProgress(NOW),
          levels: { 1: { stars: 4, bestSla: 1000, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('stars')
    expect(() =>
      parseArchProgress(
        JSON.stringify({
          ...createArchProgress(NOW),
          levels: { 1: { stars: 1, bestSla: -10, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('SLA')
    expect(() =>
      parseArchProgress(
        JSON.stringify({
          ...createArchProgress(NOW),
          levels: { 13: { stars: 1, bestSla: 900, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('level')
    expect(() =>
      parseArchProgress(
        JSON.stringify({
          ...createArchProgress(NOW),
          levels: {
            1: { stars: 1, bestSla: 900, attempts: 1, completedAt: null },
            3: { stars: 1, bestSla: 900, attempts: 1, completedAt: null },
          },
        }),
      ),
    ).toThrow('sequential')
  })

  it('merges by best result and never downgrades', () => {
    const current = played()
    const incoming = createArchProgress(NOW)
    incoming.levels['1'] = { stars: 3, bestSla: 1000, attempts: 5, completedAt: NOW }
    incoming.levels['3'] = { stars: 2, bestSla: 940, attempts: 2, completedAt: NOW }

    const merged = mergeArchProgress(current, incoming)
    expect(getArchLevelView(merged, 1)).toMatchObject({
      stars: 3,
      bestSla: 1000,
      attempts: 5,
    })
    expect(getArchLevelView(merged, 2)).toMatchObject({ stars: 1, bestSla: 921 })
    expect(getArchLevelView(merged, 3)).toMatchObject({ stars: 2, bestSla: 940 })
    expect(getArchTotalStars(merged)).toBe(6)
  })

  it('replaces a save when the caller wants a clean slate', () => {
    const incoming = createArchProgress(NOW)
    incoming.levels['1'] = { stars: 1, bestSla: 880, attempts: 1, completedAt: NOW }
    expect(getArchTotalStars(incoming)).toBe(1)
    expect(getArchCompletedCount(incoming)).toBe(1)
    const replaced = parseArchProgress(serializeArchProgress(incoming))
    expect(getArchTotalStars(replaced)).toBe(1)
    expect(getArchLevelView(replaced, 2)).toMatchObject({
      stars: 0,
      bestSla: 0,
      attempts: 0,
    })
    expect(getArchCompletedCount(mergeArchProgress(played(), incoming))).toBe(2)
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
      expect(getArchTotalStars(loadArchProgress())).toBe(0)
      saveArchProgress(played())
      expect(store.get(ARCH_STORAGE_KEY)).toBeTruthy()
      expect(getArchTotalStars(loadArchProgress())).toBe(3)
      expect(getArchTotalStars(resetArchProgress())).toBe(0)
      expect(store.get(ARCH_STORAGE_KEY)).toBeTruthy()
    } finally {
      if (original) Object.defineProperty(globalThis, 'window', original)
      else delete (globalThis as { window?: unknown }).window
    }
  })
})

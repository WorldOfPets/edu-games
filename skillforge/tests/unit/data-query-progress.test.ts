import { describe, expect, it } from 'vitest'
import {
  DQ_GAME_ID,
  DQ_MAX_STARS,
  DQ_SCHEMA_VERSION,
  DQ_STORAGE_KEY,
  applyDqImport,
  createDqProgress,
  getDqChapterStars,
  getDqCompletedCount,
  getDqLevelView,
  getDqNextLevel,
  getDqTotalBestScore,
  getDqTotalStars,
  isDqLevelUnlocked,
  loadDqProgress,
  mergeDqProgress,
  parseDqProgress,
  recordDqResult,
  resetDqProgress,
  saveDqProgress,
  serializeDqProgress,
} from '../../src/arcade/data-query-progress'

const NOW = '2026-12-13T10:00:00.000Z'

function played() {
  let progress = createDqProgress(NOW)
  progress = recordDqResult(progress, 1, 2, 812, NOW)
  progress = recordDqResult(progress, 2, 1, 540, NOW)
  return progress
}

describe('data query progress', () => {
  it('uses the documented storage key and schema', () => {
    expect(DQ_STORAGE_KEY).toBe('skillforge.data-query-arcade.v1')
    const progress = createDqProgress(NOW)
    expect(progress.schemaVersion).toBe(DQ_SCHEMA_VERSION)
    expect(progress.game).toBe(DQ_GAME_ID)
    expect(progress.levels).toEqual({})
    expect(DQ_MAX_STARS).toBe(36)
  })

  it('unlocks level one, then one level per completed predecessor', () => {
    const progress = createDqProgress(NOW)
    expect(isDqLevelUnlocked(progress, 1)).toBe(true)
    expect(isDqLevelUnlocked(progress, 2)).toBe(false)
    expect(isDqLevelUnlocked(progress, 12)).toBe(false)
    expect(isDqLevelUnlocked(progress, 0)).toBe(false)

    const afterOne = recordDqResult(progress, 1, 1, 500, NOW)
    expect(isDqLevelUnlocked(afterOne, 2)).toBe(true)
    expect(isDqLevelUnlocked(afterOne, 3)).toBe(false)
    expect(getDqNextLevel(afterOne)).toBe(2)
  })

  it('keeps best stars, best score and the attempt count', () => {
    const first = played()
    expect(getDqLevelView(first, 1)).toMatchObject({
      stars: 2,
      bestScore: 812,
      attempts: 1,
      completed: true,
      unlocked: true,
    })

    const worse = recordDqResult(first, 1, 1, 400, NOW)
    expect(getDqLevelView(worse, 1)).toMatchObject({
      stars: 2,
      bestScore: 812,
      attempts: 2,
    })

    const better = recordDqResult(worse, 1, 3, 1200, NOW)
    expect(getDqLevelView(better, 1)).toMatchObject({
      stars: 3,
      bestScore: 1200,
      attempts: 3,
      completedAt: NOW,
    })
  })

  it('counts stars, completions, best scores and chapter totals', () => {
    const progress = played()
    expect(getDqCompletedCount(progress)).toBe(2)
    expect(getDqTotalStars(progress)).toBe(3)
    expect(getDqTotalBestScore(progress)).toBe(1352)
    expect(getDqChapterStars(progress, 1)).toBe(3)
    expect(getDqChapterStars(progress, 2)).toBe(0)
    expect(getDqNextLevel(progress)).toBe(3)
  })

  it('returns the boss as the default next level after a full arc', () => {
    let progress = createDqProgress(NOW)
    for (let id = 1; id <= 12; id += 1) {
      progress = recordDqResult(progress, id, 3, 900, NOW)
    }
    expect(getDqCompletedCount(progress)).toBe(12)
    expect(getDqTotalStars(progress)).toBe(36)
    expect(getDqNextLevel(progress)).toBe(12)
    expect(isDqLevelUnlocked(progress, 12)).toBe(true)
  })

  it('ignores invalid or locked level ids instead of corrupting the save', () => {
    const progress = createDqProgress(NOW)
    expect(recordDqResult(progress, 0, 3, 900, NOW)).toBe(progress)
    expect(recordDqResult(progress, 13, 3, 900, NOW)).toBe(progress)
    expect(recordDqResult(progress, 1.5, 3, 900, NOW)).toBe(progress)
    expect(recordDqResult(progress, 2, 3, 900, NOW)).toBe(progress)
  })

  it('serializes with a UTF-8 BOM by default and parses it back', () => {
    const progress = played()
    const text = serializeDqProgress(progress)
    expect(text.charCodeAt(0)).toBe(0xfeff)
    const parsed = parseDqProgress(text)
    expect(parsed.levels).toEqual(progress.levels)
    expect(parsed.game).toBe(DQ_GAME_ID)
    expect(serializeDqProgress(progress, false).charCodeAt(0)).not.toBe(0xfeff)
  })

  it('accepts a file without a BOM as well', () => {
    const parsed = parseDqProgress(serializeDqProgress(played(), false))
    expect(getDqTotalStars(parsed)).toBe(3)
  })

  it('rejects broken JSON, foreign games and bad values', () => {
    expect(() => parseDqProgress('{')).toThrow('JSON')
    expect(() =>
      parseDqProgress(JSON.stringify({ ...createDqProgress(NOW), game: 'signal-hunt' })),
    ).toThrow('Data Detective')
    expect(() =>
      parseDqProgress(JSON.stringify({ ...createDqProgress(NOW), schemaVersion: 2 })),
    ).toThrow('schema')
    expect(() =>
      parseDqProgress(
        JSON.stringify({
          ...createDqProgress(NOW),
          levels: { 1: { stars: 4, bestScore: 10, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('star')
    expect(() =>
      parseDqProgress(
        JSON.stringify({
          ...createDqProgress(NOW),
          levels: { 1: { stars: 1, bestScore: -10, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('score')
    expect(() =>
      parseDqProgress(
        JSON.stringify({
          ...createDqProgress(NOW),
          levels: { 14: { stars: 1, bestScore: 10, attempts: 1, completedAt: null } },
        }),
      ),
    ).toThrow('level')
    expect(() =>
      parseDqProgress(
        JSON.stringify({
          ...createDqProgress(NOW),
          levels: {
            1: { stars: 1, bestScore: 10, attempts: 1, completedAt: null },
            3: { stars: 1, bestScore: 10, attempts: 1, completedAt: null },
          },
        }),
      ),
    ).toThrow('sequential')
  })

  it('merges by best result and never downgrades', () => {
    const current = played()
    const incoming = createDqProgress(NOW)
    incoming.levels['1'] = { stars: 3, bestScore: 1000, attempts: 5, completedAt: NOW }
    incoming.levels['3'] = { stars: 2, bestScore: 700, attempts: 2, completedAt: NOW }

    const merged = mergeDqProgress(current, incoming)
    expect(getDqLevelView(merged, 1)).toMatchObject({
      stars: 3,
      bestScore: 1000,
      attempts: 5,
    })
    expect(getDqLevelView(merged, 2)).toMatchObject({ stars: 1, bestScore: 540 })
    expect(getDqLevelView(merged, 3)).toMatchObject({ stars: 2, bestScore: 700 })
    expect(getDqTotalStars(merged)).toBe(6)
  })

  it('replaces a save when the caller wants a clean slate', () => {
    const incoming = createDqProgress(NOW)
    incoming.levels['1'] = { stars: 1, bestScore: 480, attempts: 1, completedAt: NOW }

    const replaced = applyDqImport(played(), incoming, 'replace')
    expect(getDqTotalStars(replaced)).toBe(1)
    expect(getDqCompletedCount(replaced)).toBe(1)
    expect(getDqLevelView(replaced, 2)).toMatchObject({ stars: 0, bestScore: 0 })
    expect(getDqCompletedCount(applyDqImport(played(), incoming, 'merge'))).toBe(2)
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
      expect(getDqTotalStars(loadDqProgress())).toBe(0)
      saveDqProgress(played())
      expect(store.get(DQ_STORAGE_KEY)).toBeTruthy()
      expect(store.get(DQ_STORAGE_KEY)?.charCodeAt(0)).not.toBe(0xfeff)
      expect(getDqTotalStars(loadDqProgress())).toBe(3)
      expect(getDqTotalStars(resetDqProgress())).toBe(0)
      expect(store.get(DQ_STORAGE_KEY)).toBeTruthy()
    } finally {
      if (original) Object.defineProperty(globalThis, 'window', original)
      else delete (globalThis as { window?: unknown }).window
    }
  })
})

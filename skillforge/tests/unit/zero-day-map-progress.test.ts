import { describe, expect, it } from 'vitest'
import {
  ZDM_ACHIEVEMENTS,
  ZDM_EXPORT_FILE,
  ZDM_GAME_ID,
  ZDM_MAX_STARS,
  ZDM_STORAGE_KEY,
  applyImport,
  boardUnlocked,
  chapterCompleted,
  chapterStars,
  completedCount,
  createProgress,
  getLevelProgress,
  isLevelUnlocked,
  loadProgress,
  mergeProgress,
  nextLevel,
  parseProgress,
  recordResult,
  resetProgress,
  saveProgress,
  serializeProgress,
  totalScore,
  totalStars,
  type StorageLike,
  type ZdmProgress,
} from '../../src/arcade/zero-day-map-progress'
import { LEVELS } from '../../src/arcade/zero-day-map'

function win(progress: ZdmProgress, level: number, stars = 3, score = 100) {
  return recordResult(progress, level, { won: true, stars, score })
}

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe('progress basics', () => {
  it('starts empty with level 1 unlocked and nothing completed', () => {
    const progress = createProgress()
    expect(progress.app).toBe('skillforge')
    expect(progress.games[ZDM_GAME_ID].version).toBe('1.0.0')
    expect(ZDM_STORAGE_KEY).toBe('skillforge.zero-day-map.v1')
    expect(ZDM_MAX_STARS).toBe(36)
    expect(completedCount(progress)).toBe(0)
    expect(totalStars(progress)).toBe(0)
    expect(totalScore(progress)).toBe(0)
    expect(isLevelUnlocked(progress, 1)).toBe(true)
    expect(isLevelUnlocked(progress, 2)).toBe(false)
    expect(getLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getLevelProgress(progress, 2).status).toBe('locked')
    expect(nextLevel(progress)).toBe(1)
    expect(boardUnlocked(progress)).toBe(false)
  })

  it('records stars, best score, attempts and unlocks the next incident', () => {
    let progress = createProgress()
    progress = recordResult(progress, 1, { won: true, stars: 3, score: 100 })
    expect(getLevelProgress(progress, 1)).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
    })
    expect(getLevelProgress(progress, 1).completedAt).not.toBeNull()
    expect(isLevelUnlocked(progress, 2)).toBe(true)
    expect(nextLevel(progress)).toBe(2)
    expect(totalStars(progress)).toBe(3)
    expect(totalScore(progress)).toBe(100)
    expect(progress.games[ZDM_GAME_ID].achievements).toContain('first-incident')
  })

  it('never downgrades a better result but counts attempts', () => {
    let progress = win(createProgress(), 1, 3, 100)
    progress = recordResult(progress, 1, { won: true, stars: 1, score: 64 })
    const level = getLevelProgress(progress, 1)
    expect(level.stars).toBe(3)
    expect(level.bestScore).toBe(100)
    expect(level.attempts).toBe(2)
  })

  it('records a loss as an attempt without unlocking', () => {
    let progress = win(createProgress(), 1)
    progress = recordResult(progress, 2, { won: false, stars: 0, score: 0 })
    const level = getLevelProgress(progress, 2)
    expect(level.status).toBe('unlocked')
    expect(level.stars).toBe(0)
    expect(level.attempts).toBe(1)
    expect(isLevelUnlocked(progress, 3)).toBe(false)
  })

  it('ignores results for locked incidents', () => {
    const progress = createProgress()
    const next = recordResult(progress, 5, { won: true, stars: 3, score: 100 })
    expect(next).toBe(progress)
    expect(completedCount(next)).toBe(0)
  })

  it('counts chapter stars and completions', () => {
    let progress = createProgress()
    for (let id = 1; id <= 4; id += 1) progress = win(progress, id, 2, 80)
    expect(chapterCompleted(progress, 1)).toBe(4)
    expect(chapterStars(progress, 1)).toBe(8)
    expect(chapterCompleted(progress, 2)).toBe(0)
    expect(progress.games[ZDM_GAME_ID].achievements).toContain('detect-closed')
  })
})

describe('export and import', () => {
  it('exports with a UTF-8 BOM and round-trips', () => {
    let progress = win(createProgress(), 1, 2, 80)
    const text = serializeProgress(progress)
    expect(text.startsWith('\uFEFF')).toBe(true)
    const parsed = parseProgress(text)
    expect(getLevelProgress(parsed, 1)).toMatchObject({
      status: 'completed',
      stars: 2,
      bestScore: 80,
    })
    expect(parsed.games[ZDM_GAME_ID].levels['1'].attempts).toBe(1)
  })

  it('accepts a file without a BOM', () => {
    const progress = win(createProgress(), 1)
    const text = serializeProgress(progress, false)
    expect(text.startsWith('\uFEFF')).toBe(false)
    expect(totalStars(parseProgress(text))).toBe(3)
  })

  it('rejects broken JSON and foreign files', () => {
    expect(() => parseProgress('{')).toThrow()
    expect(() => parseProgress('[]')).toThrow()
    expect(() => parseProgress(JSON.stringify({ schemaVersion: 2, app: 'skillforge' }))).toThrow()
    expect(() => parseProgress(JSON.stringify({ schemaVersion: 1, app: 'other' }))).toThrow()
    expect(() =>
      parseProgress(JSON.stringify({ schemaVersion: 1, app: 'skillforge', games: {} })),
    ).toThrow()
    expect(() =>
      parseProgress(
        JSON.stringify({ schemaVersion: 1, app: 'skillforge', games: { 'zero-day': {} } }),
      ),
    ).toThrow()
  })

  function mutate(source: ZdmProgress, change: (data: Record<string, unknown>) => void) {
    const data = JSON.parse(serializeProgress(source, false)) as Record<string, unknown>
    change(data)
    return JSON.stringify(data)
  }

  it('validates every stored field', () => {
    const progress = win(createProgress(), 1)
    const cases: ((data: Record<string, unknown>) => void)[] = [
      (data) => {
        const games = data.games as Record<string, { levels: Record<string, unknown> }>
        games[ZDM_GAME_ID].levels['13'] = games[ZDM_GAME_ID].levels['1']
      },
      (data) => {
        const games = data.games as Record<string, { levels: Record<string, Record<string, unknown>> }>
        games[ZDM_GAME_ID].levels['1'].stars = 4
      },
      (data) => {
        const games = data.games as Record<string, { levels: Record<string, Record<string, unknown>> }>
        games[ZDM_GAME_ID].levels['1'].bestScore = 101
      },
      (data) => {
        const games = data.games as Record<string, { levels: Record<string, Record<string, unknown>> }>
        games[ZDM_GAME_ID].levels['1'].attempts = -1
      },
      (data) => {
        const games = data.games as Record<string, { levels: Record<string, Record<string, unknown>> }>
        games[ZDM_GAME_ID].levels['1'].status = 'done'
      },
      (data) => {
        const games = data.games as Record<string, { levels: Record<string, Record<string, unknown>> }>
        games[ZDM_GAME_ID].levels['1'].completedAt = 7
      },
    ]
    for (const change of cases) {
      expect(() => parseProgress(mutate(progress, change))).toThrow()
    }
  })

  it('merges the best stars and score and keeps completions', () => {
    const current = win(createProgress(), 1, 2, 75)
    const incoming = win(win(createProgress(), 1, 3, 90), 2, 1, 65)
    const merged = mergeProgress(current, incoming)
    expect(getLevelProgress(merged, 1)).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 90,
      attempts: 1,
    })
    expect(getLevelProgress(merged, 2).status).toBe('completed')
    expect(totalStars(merged)).toBe(4)
    expect(totalScore(merged)).toBe(155)
  })

  it('supports replace as well as merge', () => {
    const current = win(createProgress(), 1, 3, 100)
    const incoming = win(win(createProgress(), 1, 1, 60), 2, 2, 80)
    const replaced = applyImport(current, incoming, 'replace')
    expect(getLevelProgress(replaced, 1)).toMatchObject({ stars: 1, bestScore: 60 })
    expect(getLevelProgress(replaced, 2).status).toBe('completed')

    const merged = applyImport(current, incoming, 'merge')
    expect(getLevelProgress(merged, 1)).toMatchObject({ stars: 3, bestScore: 100 })
    expect(getLevelProgress(merged, 2).status).toBe('completed')
  })

  it('keeps a completed incident playable even with a gap in the chain', () => {
    let base = createProgress()
    for (let id = 1; id <= 3; id += 1) base = win(base, id)
    const slice = base.games[ZDM_GAME_ID]
    const incoming: ZdmProgress = {
      ...base,
      games: {
        [ZDM_GAME_ID]: {
          ...slice,
          levels: { '3': slice.levels['3'] },
        },
      },
    }
    const merged = mergeProgress(createProgress(), incoming)
    expect(isLevelUnlocked(merged, 3)).toBe(true)
    expect(nextLevel(merged)).toBe(1)
  })
})

describe('board and storage', () => {
  it('unlocks the final board after twelve wins', () => {
    let progress = createProgress()
    for (const level of LEVELS) progress = win(progress, level.id, 3, 100)
    expect(completedCount(progress)).toBe(12)
    expect(totalStars(progress)).toBe(36)
    expect(totalScore(progress)).toBe(1200)
    expect(boardUnlocked(progress)).toBe(true)
    expect(nextLevel(progress)).toBe(12)
    expect(progress.games[ZDM_GAME_ID].achievements).toEqual(
      expect.arrayContaining([
        'first-incident',
        'detect-closed',
        'response-closed',
        'consequences-closed',
        'board-cleared',
        'perfect-map',
      ]),
    )
    for (const achievement of progress.games[ZDM_GAME_ID].achievements) {
      expect(ZDM_ACHIEVEMENTS[achievement]).toBeTruthy()
    }
  })

  it('saves, loads and resets through a storage adapter', () => {
    const storage = memoryStorage()
    expect(loadProgress(storage).games[ZDM_GAME_ID].levels).toEqual({})

    const progress = win(createProgress(), 1, 2, 88)
    saveProgress(progress, storage)
    expect(storage.data.has(ZDM_STORAGE_KEY)).toBe(true)

    const loaded = loadProgress(storage)
    expect(getLevelProgress(loaded, 1)).toMatchObject({ stars: 2, bestScore: 88 })

    const reset = resetProgress(storage)
    expect(completedCount(reset)).toBe(0)
    expect(completedCount(loadProgress(storage))).toBe(0)
    expect(storage.data.get(ZDM_STORAGE_KEY)).toContain('"levels": {}')
  })

  it('falls back to a fresh campaign when storage is corrupt', () => {
    const storage = memoryStorage()
    storage.data.set(ZDM_STORAGE_KEY, '{oops')
    expect(completedCount(loadProgress(storage))).toBe(0)
  })

  it('ships a stable export filename', () => {
    expect(ZDM_EXPORT_FILE).toBe('skillforge-zero-day-map-progress.json')
  })
})

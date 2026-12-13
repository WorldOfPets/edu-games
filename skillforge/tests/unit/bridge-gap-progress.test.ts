import { describe, expect, it } from 'vitest'
import {
  BRIDGE_EXPORT_FILE,
  BRIDGE_GAME_ID,
  BRIDGE_MAX_SCORE,
  BRIDGE_SCHEMA_VERSION,
  BRIDGE_STORAGE_KEY,
  MAX_STARS,
  createBridgeProgress,
  getBridgeChapterCompleted,
  getBridgeChapterStars,
  getBridgeCompletedCount,
  getBridgeLevelView,
  getBridgeNextLevel,
  getBridgeTotalBestScore,
  getBridgeTotalStars,
  isBridgeLevelUnlocked,
  loadBridgeProgress,
  mergeBridgeProgress,
  parseBridgeProgress,
  recordBridgeResult,
  replaceBridgeProgress,
  resetBridgeProgress,
  saveBridgeProgress,
  serializeBridgeProgress,
} from '../../src/arcade/bridge-gap-progress'
import type { BridgeProgress, StorageLike } from '../../src/arcade/bridge-gap-progress'

const NOW = '2026-12-13T10:00:00.000Z'

function played(): BridgeProgress {
  let progress = createBridgeProgress(NOW)
  progress = recordBridgeResult(progress, 1, 2, 812, NOW)
  progress = recordBridgeResult(progress, 2, 1, 540, NOW)
  return progress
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

function sampleJson(): Record<string, unknown> {
  return JSON.parse(serializeBridgeProgress(played(), false)) as Record<string, unknown>
}

describe('bridge the gap arcade progress', () => {
  it('uses the documented key, game id and schema', () => {
    expect(BRIDGE_STORAGE_KEY).toBe('skillforge.bridge-gap-arcade.v1')
    expect(BRIDGE_GAME_ID).toBe('bridge-gap-arcade')
    expect(BRIDGE_SCHEMA_VERSION).toBe(1)
    expect(BRIDGE_EXPORT_FILE).toBe('skillforge-bridge-gap-arcade-progress.json')
    expect(MAX_STARS).toBe(36)
    const progress = createBridgeProgress(NOW)
    expect(progress.schemaVersion).toBe(1)
    expect(progress.game).toBe(BRIDGE_GAME_ID)
    expect(progress.exportedAt).toBe(NOW)
    expect(progress.levels).toEqual({})
  })

  it('unlocks level one, then one level per completed predecessor', () => {
    const progress = createBridgeProgress(NOW)
    expect(isBridgeLevelUnlocked(progress, 1)).toBe(true)
    expect(isBridgeLevelUnlocked(progress, 2)).toBe(false)
    expect(isBridgeLevelUnlocked(progress, 12)).toBe(false)
    expect(isBridgeLevelUnlocked(progress, 0)).toBe(false)
    expect(isBridgeLevelUnlocked(progress, 13)).toBe(false)

    const afterOne = recordBridgeResult(progress, 1, 1, 500, NOW)
    expect(isBridgeLevelUnlocked(afterOne, 2)).toBe(true)
    expect(isBridgeLevelUnlocked(afterOne, 3)).toBe(false)
    expect(getBridgeNextLevel(afterOne)).toBe(2)
    expect(recordBridgeResult(progress, 2, 3, 900, NOW)).toBe(progress)
  })

  it('keeps best stars, best score, attempts and completion date', () => {
    const first = played()
    expect(getBridgeLevelView(first, 1)).toMatchObject({
      stars: 2,
      bestScore: 812,
      attempts: 1,
      completedAt: NOW,
      completed: true,
      unlocked: true,
    })

    const worse = recordBridgeResult(first, 1, 1, 400, NOW)
    expect(getBridgeLevelView(worse, 1)).toMatchObject({
      stars: 2,
      bestScore: 812,
      attempts: 2,
      completedAt: NOW,
    })

    const better = recordBridgeResult(worse, 1, 3, 1200, NOW)
    expect(getBridgeLevelView(better, 1)).toMatchObject({
      stars: 3,
      bestScore: 1200,
      attempts: 3,
      completedAt: NOW,
    })
  })

  it('derives totals, chapter counts and the next level', () => {
    let progress = createBridgeProgress(NOW)
    for (let id = 1; id <= 5; id += 1) {
      progress = recordBridgeResult(progress, id, id === 4 ? 2 : 3, 800 + id, NOW)
    }
    expect(getBridgeCompletedCount(progress)).toBe(5)
    expect(getBridgeTotalStars(progress)).toBe(14)
    expect(getBridgeTotalBestScore(progress)).toBe(4015)
    expect(getBridgeChapterCompleted(progress, 1)).toBe(4)
    expect(getBridgeChapterCompleted(progress, 2)).toBe(1)
    expect(getBridgeChapterStars(progress, 1)).toBe(11)
    expect(getBridgeChapterStars(progress, 2)).toBe(3)
    expect(getBridgeNextLevel(progress)).toBe(6)
  })

  it('serializes with a UTF-8 BOM and parses it back', () => {
    const progress = played()
    const serialized = serializeBridgeProgress(progress)
    expect(serialized.charCodeAt(0)).toBe(0xfeff)
    expect(serialized).toContain('"game": "bridge-gap-arcade"')
    const imported = parseBridgeProgress(serialized)
    expect(imported.levels['1'].stars).toBe(2)
    expect(imported.levels['1'].bestScore).toBe(812)
    expect(imported.levels['2'].stars).toBe(1)
    expect(imported.levels['2'].attempts).toBe(1)
  })

  it('accepts stored JSON without a BOM and strips a BOM on import', () => {
    const text = serializeBridgeProgress(played(), false)
    expect(parseBridgeProgress(text).levels['2'].bestScore).toBe(540)
    expect(parseBridgeProgress(`\uFEFF${text}`).levels['1'].stars).toBe(2)
  })

  it('merges best results and never downgrades', () => {
    let current = createBridgeProgress(NOW)
    current = recordBridgeResult(current, 1, 3, 920, NOW)
    let incoming = createBridgeProgress(NOW)
    incoming = recordBridgeResult(incoming, 1, 1, 700, NOW)
    for (let id = 2; id <= 5; id += 1) {
      incoming = recordBridgeResult(incoming, id, 2, 800, NOW)
    }
    const merged = mergeBridgeProgress(current, incoming)
    expect(merged.levels['1'].stars).toBe(3)
    expect(merged.levels['1'].bestScore).toBe(920)
    expect(merged.levels['5'].stars).toBe(2)
    expect(getBridgeCompletedCount(merged)).toBe(5)
  })

  it('replace uses only the imported levels', () => {
    let current = createBridgeProgress(NOW)
    current = recordBridgeResult(current, 1, 3, 900, NOW)
    let incoming = createBridgeProgress(NOW)
    incoming = recordBridgeResult(incoming, 1, 1, 600, NOW)
    const replaced = replaceBridgeProgress(incoming)
    expect(replaced.levels['1'].stars).toBe(1)
    expect(replaced.levels['1'].bestScore).toBe(600)
    expect(replaced.levels['2']).toBeUndefined()
  })

  it('loads and saves through an injected storage', () => {
    const storage = storageWith('')
    const empty = loadBridgeProgress(storage)
    expect(empty.levels).toEqual({})
    const next = recordBridgeResult(empty, 1, 2, 700, NOW)
    expect(saveBridgeProgress(next, storage)).toBe(true)
    expect(loadBridgeProgress(storage).levels['1'].stars).toBe(2)
  })

  it('falls back to an empty progress on broken storage', () => {
    expect(loadBridgeProgress(storageWith('{')).levels).toEqual({})
    expect(loadBridgeProgress(storageWith('null')).levels).toEqual({})
    expect(loadBridgeProgress(null).levels).toEqual({})
  })

  it('resets to an empty progress and writes it to storage', () => {
    const storage = storageWith(JSON.stringify(played()))
    const next = resetBridgeProgress(storage)
    expect(next.levels).toEqual({})
    expect(loadBridgeProgress(storage).levels).toEqual({})
  })

  it('rejects broken JSON, unsupported schema, foreign app and game', () => {
    expect(() => parseBridgeProgress('{')).toThrow(/JSON/i)

    const schema = sampleJson()
    schema.schemaVersion = 2
    expect(() => parseBridgeProgress(JSON.stringify(schema))).toThrow(/версия/i)

    const app = sampleJson()
    app.app = 'other'
    expect(() => parseBridgeProgress(JSON.stringify(app))).toThrow(/SkillForge/i)

    const game = sampleJson()
    game.game = 'signal-hunt'
    expect(() => parseBridgeProgress(JSON.stringify(game))).toThrow(/Bridge the Gap/i)
  })

  it('rejects invalid level keys and fields', () => {
    const invalidKey = sampleJson()
    ;(invalidKey.levels as Record<string, unknown>)['13'] = {
      stars: 3,
      bestScore: 100,
      attempts: 1,
      completedAt: NOW,
    }
    expect(() => parseBridgeProgress(JSON.stringify(invalidKey))).toThrow(/уровень/i)

    const invalidStars = sampleJson()
    ;(invalidStars.levels as Record<string, Record<string, unknown>>)['1'].stars = 4
    expect(() => parseBridgeProgress(JSON.stringify(invalidStars))).toThrow(/звёзды/i)

    const invalidScore = sampleJson()
    ;(invalidScore.levels as Record<string, Record<string, unknown>>)['1'].bestScore = -1
    expect(() => parseBridgeProgress(JSON.stringify(invalidScore))).toThrow(/счёт/i)

    const invalidAttempts = sampleJson()
    ;(invalidAttempts.levels as Record<string, Record<string, unknown>>)['1'].attempts = 1.5
    expect(() => parseBridgeProgress(JSON.stringify(invalidAttempts))).toThrow(/попытки/i)

    const invalidDate = sampleJson()
    ;(invalidDate.levels as Record<string, Record<string, unknown>>)['1'].completedAt = 'nope'
    expect(() => parseBridgeProgress(JSON.stringify(invalidDate))).toThrow(/дата/i)

    const nonSequential = sampleJson()
    ;(nonSequential.levels as Record<string, Record<string, unknown>>)['6'] = {
      stars: 1,
      bestScore: 100,
      attempts: 1,
      completedAt: NOW,
    }
    expect(() => parseBridgeProgress(JSON.stringify(nonSequential))).toThrow(/последователен/i)

    expect(BRIDGE_MAX_SCORE).toBe(10_000)
  })
})

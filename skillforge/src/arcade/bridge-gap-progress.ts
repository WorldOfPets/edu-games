/**
 * Bridge the Gap Arcade — local campaign progress.
 *
 * Key `skillforge.bridge-gap-arcade.v1`. Stars, best score, attempts and the
 * derived unlock chain. Export carries a UTF-8 BOM; import accepts a file with
 * or without it, validates every field, and supports merge or replace.
 */
import { MAX_STARS, TOTAL_LEVELS } from './bridge-gap-arcade'

export const BRIDGE_STORAGE_KEY = 'skillforge.bridge-gap-arcade.v1'
export const BRIDGE_GAME_ID = 'bridge-gap-arcade'
export const BRIDGE_SCHEMA_VERSION = 1
export const BRIDGE_EXPORT_FILE = 'skillforge-bridge-gap-arcade-progress.json'
export const BRIDGE_MAX_SCORE = 10_000
export const BRIDGE_MAX_IMPORT_BYTES = 1_000_000

export type BridgeStars = 0 | 1 | 2 | 3

export type BridgeLevelRecord = {
  stars: BridgeStars
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type BridgeProgress = {
  schemaVersion: typeof BRIDGE_SCHEMA_VERSION
  app: 'skillforge'
  game: typeof BRIDGE_GAME_ID
  exportedAt: string
  levels: Record<string, BridgeLevelRecord>
}

export type BridgeLevelView = BridgeLevelRecord & {
  id: number
  unlocked: boolean
  completed: boolean
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const EMPTY_RECORD: BridgeLevelRecord = {
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

export function isValidBridgeLevelId(levelId: number): boolean {
  return Number.isInteger(levelId) && levelId >= 1 && levelId <= TOTAL_LEVELS
}

function levelKey(levelId: number): string {
  return String(levelId)
}

export function createBridgeProgress(now: string = new Date().toISOString()): BridgeProgress {
  return {
    schemaVersion: BRIDGE_SCHEMA_VERSION,
    app: 'skillforge',
    game: BRIDGE_GAME_ID,
    exportedAt: now,
    levels: {},
  }
}

export function getStoredBridgeLevel(
  progress: BridgeProgress,
  levelId: number,
): BridgeLevelRecord | undefined {
  return progress.levels[levelKey(levelId)]
}

export function isBridgeLevelUnlocked(progress: BridgeProgress, levelId: number): boolean {
  if (!isValidBridgeLevelId(levelId)) return false
  if (levelId === 1) return true
  if ((getStoredBridgeLevel(progress, levelId)?.stars ?? 0) > 0) return true
  return (getStoredBridgeLevel(progress, levelId - 1)?.stars ?? 0) > 0
}

export function getBridgeLevelView(progress: BridgeProgress, levelId: number): BridgeLevelView {
  const stored = getStoredBridgeLevel(progress, levelId) ?? EMPTY_RECORD
  return {
    id: levelId,
    ...stored,
    unlocked: isBridgeLevelUnlocked(progress, levelId),
    completed: stored.stars > 0,
  }
}

export function getBridgeCompletedCount(progress: BridgeProgress): number {
  return Object.values(progress.levels).filter((level) => level.stars > 0).length
}

export function getBridgeTotalStars(progress: BridgeProgress): number {
  return Object.values(progress.levels).reduce((total, level) => total + level.stars, 0)
}

export function getBridgeTotalBestScore(progress: BridgeProgress): number {
  return Object.values(progress.levels).reduce((total, level) => total + level.bestScore, 0)
}

/** First unlocked level without a star; the boss when the arc is complete. */
export function getBridgeNextLevel(progress: BridgeProgress): number {
  for (let levelId = 1; levelId <= TOTAL_LEVELS; levelId += 1) {
    if (isBridgeLevelUnlocked(progress, levelId) && !getBridgeLevelView(progress, levelId).completed) {
      return levelId
    }
  }
  return TOTAL_LEVELS
}

export function getBridgeChapterStars(progress: BridgeProgress, chapter: number): number {
  let total = 0
  for (let levelId = 1; levelId <= TOTAL_LEVELS; levelId += 1) {
    if (Math.ceil(levelId / 4) !== chapter) continue
    total += getStoredBridgeLevel(progress, levelId)?.stars ?? 0
  }
  return total
}

export function getBridgeChapterCompleted(progress: BridgeProgress, chapter: number): number {
  let total = 0
  for (let levelId = 1; levelId <= TOTAL_LEVELS; levelId += 1) {
    if (Math.ceil(levelId / 4) !== chapter) continue
    if ((getStoredBridgeLevel(progress, levelId)?.stars ?? 0) > 0) total += 1
  }
  return total
}

/** Record a finished level. Best stars and best score only ever grow. */
export function recordBridgeResult(
  progress: BridgeProgress,
  levelId: number,
  stars: number,
  score: number,
  now: string = new Date().toISOString(),
): BridgeProgress {
  if (!isValidBridgeLevelId(levelId)) return progress
  if (!isBridgeLevelUnlocked(progress, levelId)) return progress
  const previous = getStoredBridgeLevel(progress, levelId) ?? EMPTY_RECORD
  const safeStars = Math.max(0, Math.min(3, Math.round(stars))) as BridgeStars
  const safeScore = Number.isFinite(score)
    ? Math.max(0, Math.min(BRIDGE_MAX_SCORE, Math.round(score)))
    : 0
  const bestStars = Math.max(previous.stars, safeStars) as BridgeStars
  const next: BridgeLevelRecord = {
    stars: bestStars,
    bestScore: Math.max(previous.bestScore, safeScore),
    attempts: previous.attempts + 1,
    completedAt: previous.completedAt ?? (bestStars > 0 ? now : null),
  }

  return {
    ...progress,
    exportedAt: now,
    levels: {
      ...progress.levels,
      [levelKey(levelId)]: next,
    },
  }
}

/** Export text carries a UTF-8 BOM so spreadsheet and editor tools agree. */
export function serializeBridgeProgress(progress: BridgeProgress, bom = true): string {
  const clean: BridgeProgress = {
    schemaVersion: BRIDGE_SCHEMA_VERSION,
    app: 'skillforge',
    game: BRIDGE_GAME_ID,
    exportedAt: new Date().toISOString(),
    levels: progress.levels,
  }
  const text = `${JSON.stringify(clean, null, 2)}\n`
  return bom ? `\uFEFF${text}` : text
}

function parseLevels(raw: unknown): Record<string, BridgeLevelRecord> {
  if (!isRecord(raw)) throw new Error('В файле нет объекта levels.')
  const levels: Record<string, BridgeLevelRecord> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!isValidBridgeLevelId(levelId) || String(levelId) !== key) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    if (!isInt(value.stars, 0, 3)) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }
    if (!isInt(value.bestScore, 0, BRIDGE_MAX_SCORE)) {
      throw new Error(`Некорректный счёт на уровне ${key}.`)
    }
    if (!isInt(value.attempts, 0, 999_999)) {
      throw new Error(`Некорректные попытки на уровне ${key}.`)
    }

    const completedAt = value.completedAt ?? null
    if (completedAt !== null && typeof completedAt !== 'string') {
      throw new Error(`Некорректная дата на уровне ${key}.`)
    }
    if (typeof completedAt === 'string' && Number.isNaN(Date.parse(completedAt))) {
      throw new Error(`Некорректная дата на уровне ${key}.`)
    }

    levels[key] = {
      stars: value.stars as BridgeStars,
      bestScore: value.bestScore,
      attempts: value.attempts,
      completedAt,
    }
  }

  return levels
}

function assertSequential(levels: Record<string, BridgeLevelRecord>): void {
  let unlocked = true
  for (let levelId = 1; levelId <= TOTAL_LEVELS; levelId += 1) {
    const record = levels[String(levelId)]
    if (record && record.stars > 0 && !unlocked) {
      throw new Error('Прогресс уровней не последователен.')
    }
    unlocked = (record?.stars ?? 0) > 0
  }
}

/** Parse an exported file. A UTF-8 BOM is accepted and ignored. */
export function parseBridgeProgress(text: string): BridgeProgress {
  if (typeof text !== 'string') throw new Error('Импорт должен быть текстом.')
  const bytes = new TextEncoder().encode(text).length
  if (bytes > BRIDGE_MAX_IMPORT_BYTES) throw new Error('Файл больше 1 МБ.')

  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, '').trim())
  } catch {
    throw new Error('Файл не является корректным JSON.')
  }

  if (!isRecord(data)) throw new Error('Корень файла должен быть объектом.')
  if (data.schemaVersion !== BRIDGE_SCHEMA_VERSION) {
    throw new Error('Неподдерживаемая версия схемы прогресса.')
  }
  if (data.app !== 'skillforge') throw new Error('Это не файл прогресса SkillForge.')
  if (data.game !== BRIDGE_GAME_ID) throw new Error('В файле нет прогресса Bridge the Gap Arcade.')

  const levels = parseLevels(data.levels)
  assertSequential(levels)

  return {
    schemaVersion: BRIDGE_SCHEMA_VERSION,
    app: 'skillforge',
    game: BRIDGE_GAME_ID,
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    levels,
  }
}

export function mergeBridgeProgress(
  current: BridgeProgress,
  incoming: BridgeProgress,
): BridgeProgress {
  const levels: Record<string, BridgeLevelRecord> = { ...current.levels }

  for (const [key, next] of Object.entries(incoming.levels)) {
    const previous = levels[key]
    if (!previous) {
      levels[key] = next
      continue
    }
    levels[key] = {
      stars: Math.max(previous.stars, next.stars) as BridgeStars,
      bestScore: Math.max(previous.bestScore, next.bestScore),
      attempts: Math.max(previous.attempts, next.attempts),
      completedAt: previous.completedAt ?? next.completedAt,
    }
  }

  return {
    ...current,
    exportedAt: new Date().toISOString(),
    levels,
  }
}

/** Replace keeps only the imported levels and never inherits local stars. */
export function replaceBridgeProgress(incoming: BridgeProgress): BridgeProgress {
  return {
    ...createBridgeProgress(),
    levels: { ...incoming.levels },
  }
}

function windowStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadBridgeProgress(
  storage: StorageLike | null = windowStorage(),
): BridgeProgress {
  if (!storage) return createBridgeProgress()
  let raw: string | null = null
  try {
    raw = storage.getItem(BRIDGE_STORAGE_KEY)
  } catch {
    return createBridgeProgress()
  }
  if (!raw) return createBridgeProgress()
  try {
    return parseBridgeProgress(raw)
  } catch {
    return createBridgeProgress()
  }
}

export function saveBridgeProgress(
  progress: BridgeProgress,
  storage: StorageLike | null = windowStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(BRIDGE_STORAGE_KEY, JSON.stringify(progress))
    return true
  } catch {
    return false
  }
}

export function resetBridgeProgress(
  storage: StorageLike | null = windowStorage(),
): BridgeProgress {
  const next = createBridgeProgress()
  saveBridgeProgress(next, storage)
  return next
}

export function downloadBridgeProgress(progress: BridgeProgress): void {
  if (typeof window === 'undefined') return
  const blob = new Blob([serializeBridgeProgress(progress)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = BRIDGE_EXPORT_FILE
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export { MAX_STARS }

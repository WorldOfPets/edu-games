/**
 * Data Detective arcade — local campaign progress.
 *
 * Key `skillforge.data-query-arcade.v1`. Stars, best score and a derived
 * unlock chain. JSON export carries a UTF-8 BOM; import accepts a file with or
 * without it, validates every field and supports merge or replace.
 */
import { LEVELS, MAX_STARS, TOTAL_LEVELS } from './data-query-model'
import type { ChapterId } from './data-query-model'

export const DQ_STORAGE_KEY = 'skillforge.data-query-arcade.v1'
export const DQ_GAME_ID = 'data-query-arcade'
export const DQ_SCHEMA_VERSION = 1
export const DQ_EXPORT_FILE = 'skillforge-data-query-arcade-progress.json'
export const DQ_MAX_STARS = MAX_STARS

export type DqStars = 0 | 1 | 2 | 3

export type DqLevelRecord = {
  stars: DqStars
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type DqProgress = {
  schemaVersion: typeof DQ_SCHEMA_VERSION
  app: 'skillforge'
  game: typeof DQ_GAME_ID
  exportedAt: string
  levels: Record<string, DqLevelRecord>
}

export type DqLevelView = DqLevelRecord & {
  id: number
  unlocked: boolean
  completed: boolean
}

export type DqImportMode = 'merge' | 'replace'

export type DqStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const EMPTY_RECORD: DqLevelRecord = {
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function levelKey(levelId: number): string {
  return String(levelId)
}

export function createDqProgress(now: string = new Date().toISOString()): DqProgress {
  return {
    schemaVersion: DQ_SCHEMA_VERSION,
    app: 'skillforge',
    game: DQ_GAME_ID,
    exportedAt: now,
    levels: {},
  }
}

export function isValidDqLevelId(levelId: number): boolean {
  return Number.isInteger(levelId) && levelId >= 1 && levelId <= TOTAL_LEVELS
}

export function getDqStoredLevel(
  progress: DqProgress,
  levelId: number,
): DqLevelRecord | undefined {
  return progress.levels[levelKey(levelId)]
}

export function isDqLevelUnlocked(progress: DqProgress, levelId: number): boolean {
  if (!isValidDqLevelId(levelId)) return false
  if (levelId === 1) return true
  return (getDqStoredLevel(progress, levelId - 1)?.stars ?? 0) > 0
}

export function getDqLevelView(progress: DqProgress, levelId: number): DqLevelView {
  const stored = getDqStoredLevel(progress, levelId) ?? EMPTY_RECORD
  return {
    id: levelId,
    ...stored,
    unlocked: isDqLevelUnlocked(progress, levelId),
    completed: stored.stars > 0,
  }
}

export function getDqCompletedCount(progress: DqProgress): number {
  return LEVELS.filter((level) => (getDqStoredLevel(progress, level.id)?.stars ?? 0) > 0)
    .length
}

export function getDqTotalStars(progress: DqProgress): number {
  return LEVELS.reduce(
    (total, level) => total + (getDqStoredLevel(progress, level.id)?.stars ?? 0),
    0,
  )
}

export function getDqTotalBestScore(progress: DqProgress): number {
  return LEVELS.reduce(
    (total, level) => total + (getDqStoredLevel(progress, level.id)?.bestScore ?? 0),
    0,
  )
}

/** First unlocked level without a star; the boss when the arc is complete. */
export function getDqNextLevel(progress: DqProgress): number {
  for (const level of LEVELS) {
    if (
      isDqLevelUnlocked(progress, level.id) &&
      !getDqLevelView(progress, level.id).completed
    ) {
      return level.id
    }
  }
  return TOTAL_LEVELS
}

export function getDqChapterStars(progress: DqProgress, chapter: ChapterId): number {
  return LEVELS.filter((level) => level.chapter === chapter).reduce(
    (total, level) => total + (getDqStoredLevel(progress, level.id)?.stars ?? 0),
    0,
  )
}

/** Record a finished level. Best stars and best score only ever grow. */
export function recordDqResult(
  progress: DqProgress,
  levelId: number,
  stars: number,
  score: number,
  now: string = new Date().toISOString(),
): DqProgress {
  if (!isValidDqLevelId(levelId)) return progress
  if (!isDqLevelUnlocked(progress, levelId)) return progress
  const previous = getDqStoredLevel(progress, levelId) ?? EMPTY_RECORD
  const safeStars = Math.max(0, Math.min(3, Math.round(stars))) as DqStars
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0
  const nextStars = Math.max(previous.stars, safeStars) as DqStars
  const next: DqLevelRecord = {
    stars: nextStars,
    bestScore: Math.max(previous.bestScore, safeScore),
    attempts: previous.attempts + 1,
    completedAt: previous.completedAt ?? (nextStars > 0 ? now : null),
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

export function serializeDqProgress(progress: DqProgress, bom = true): string {
  const text = JSON.stringify(
    {
      schemaVersion: DQ_SCHEMA_VERSION,
      app: 'skillforge' as const,
      game: DQ_GAME_ID,
      exportedAt: new Date().toISOString(),
      levels: progress.levels,
    },
    null,
    2,
  )
  return bom ? `\uFEFF${text}` : text
}

function parseLevels(raw: unknown): Record<string, DqLevelRecord> {
  if (!isRecord(raw)) throw new Error('The file has no levels object.')
  const levels: Record<string, DqLevelRecord> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!isValidDqLevelId(levelId) || String(levelId) !== key) {
      throw new Error(`Unknown level: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Level ${key} is damaged.`)

    const stars = value.stars
    const bestScore = value.bestScore
    const attempts = value.attempts
    const completedAt = value.completedAt ?? null

    if (!Number.isInteger(stars) || (stars as number) < 0 || (stars as number) > 3) {
      throw new Error(`Bad star count on level ${key}.`)
    }
    if (
      typeof bestScore !== 'number' ||
      !Number.isInteger(bestScore) ||
      bestScore < 0 ||
      bestScore > 1_000_000
    ) {
      throw new Error(`Bad score on level ${key}.`)
    }
    if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Bad attempt count on level ${key}.`)
    }
    if (completedAt !== null && typeof completedAt !== 'string') {
      throw new Error(`Bad date on level ${key}.`)
    }

    levels[key] = {
      stars: stars as DqStars,
      bestScore,
      attempts,
      completedAt,
    }
  }

  return levels
}

function assertSequential(levels: Record<string, DqLevelRecord>): void {
  let unlocked = true
  for (let id = 1; id <= TOTAL_LEVELS; id += 1) {
    const record = levels[String(id)]
    if (record && record.stars > 0 && !unlocked) {
      throw new Error('Progress is not sequential.')
    }
    unlocked = (record?.stars ?? 0) > 0
  }
}

/** Parse an exported file. A UTF-8 BOM is accepted and ignored. */
export function parseDqProgress(text: string): DqProgress {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('The file is not valid JSON.')
  }

  if (!isRecord(data)) throw new Error('The file root must be an object.')
  if (data.schemaVersion !== DQ_SCHEMA_VERSION) {
    throw new Error('Unsupported progress schema version.')
  }
  if (data.app !== 'skillforge') throw new Error('This is not a SkillForge progress file.')
  if (data.game !== DQ_GAME_ID) throw new Error('This file has no Data Detective progress.')

  const levels = parseLevels(data.levels)
  assertSequential(levels)

  return {
    schemaVersion: DQ_SCHEMA_VERSION,
    app: 'skillforge',
    game: DQ_GAME_ID,
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    levels,
  }
}

export function mergeDqProgress(current: DqProgress, incoming: DqProgress): DqProgress {
  const levels: Record<string, DqLevelRecord> = { ...current.levels }

  for (const [key, next] of Object.entries(incoming.levels)) {
    const previous = levels[key]
    if (!previous) {
      levels[key] = { ...next }
      continue
    }
    levels[key] = {
      stars: Math.max(previous.stars, next.stars) as DqStars,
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

export function applyDqImport(
  current: DqProgress,
  incoming: DqProgress,
  mode: DqImportMode,
): DqProgress {
  return mode === 'replace' ? incoming : mergeDqProgress(current, incoming)
}

function defaultStorage(): DqStorage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadDqProgress(storage: DqStorage | null = defaultStorage()): DqProgress {
  if (!storage) return createDqProgress()
  try {
    const raw = storage.getItem(DQ_STORAGE_KEY)
    if (!raw) return createDqProgress()
    return parseDqProgress(raw)
  } catch {
    return createDqProgress()
  }
}

export function saveDqProgress(
  progress: DqProgress,
  storage: DqStorage | null = defaultStorage(),
): void {
  if (!storage) return
  try {
    storage.setItem(DQ_STORAGE_KEY, serializeDqProgress(progress, false))
  } catch {
    // Play continues without storage when localStorage is full or disabled.
  }
}

export function resetDqProgress(storage: DqStorage | null = defaultStorage()): DqProgress {
  const next = createDqProgress()
  if (storage) {
    try {
      storage.removeItem(DQ_STORAGE_KEY)
    } catch {
      // Ignore locked storage.
    }
  }
  saveDqProgress(next, storage)
  return next
}

export function downloadDqProgress(progress: DqProgress): void {
  if (typeof window === 'undefined') return
  const blob = new Blob([serializeDqProgress(progress)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = DQ_EXPORT_FILE
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export { MAX_STARS }

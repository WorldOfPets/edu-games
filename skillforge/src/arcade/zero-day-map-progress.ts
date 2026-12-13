/**
 * Zero Day: Crisis Map — local campaign progress.
 *
 * Key `skillforge.zero-day-map.v1`. Stars, best score and derived unlock chain.
 * JSON export carries a UTF-8 BOM; import accepts a file with or without it,
 * validates every field and supports merge or replace.
 */
import { CHAPTERS, LEVELS, LEVEL_COUNT } from './zero-day-map'
import type { ChapterId } from './zero-day-map'

export const ZDM_STORAGE_KEY = 'skillforge.zero-day-map.v1'
export const ZDM_GAME_ID = 'zero-day-map'
export const ZDM_GAME_VERSION = '1.0.0'
export const ZDM_SCHEMA_VERSION = 1
export const ZDM_EXPORT_FILE = 'skillforge-zero-day-map-progress.json'
export const ZDM_MAX_STARS = LEVEL_COUNT * 3

export type ZdmStatus = 'locked' | 'unlocked' | 'completed'

export type ZdmLevelProgress = {
  status: ZdmStatus
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type ZdmProgress = {
  schemaVersion: typeof ZDM_SCHEMA_VERSION
  app: 'skillforge'
  exportedAt: string
  player: { alias: string; createdAt: string }
  games: {
    [ZDM_GAME_ID]: {
      version: string
      levels: Record<string, ZdmLevelProgress>
      achievements: string[]
    }
  }
}

export type ZdmResult = {
  won: boolean
  stars: number
  score: number
}

export type ZdmImportMode = 'merge' | 'replace'

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const ZDM_ACHIEVEMENTS: Record<string, string> = {
  'first-incident': 'Первый инцидент',
  'detect-closed': 'Глава обнаружения',
  'response-closed': 'Глава реакции',
  'consequences-closed': 'Глава последствий',
  'board-cleared': 'Совет',
  'perfect-map': 'Карта без пятен',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clampStars(value: number): 0 | 1 | 2 | 3 {
  if (value >= 3) return 3
  if (value <= 0) return 0
  return value >= 2 ? 2 : 1
}

function emptyLevel(status: ZdmStatus = 'locked'): ZdmLevelProgress {
  return {
    status,
    stars: 0,
    bestScore: 0,
    attempts: 0,
    completedAt: null,
  }
}

export function createProgress(): ZdmProgress {
  const now = new Date().toISOString()
  return {
    schemaVersion: ZDM_SCHEMA_VERSION,
    app: 'skillforge',
    exportedAt: now,
    player: { alias: 'player', createdAt: now },
    games: {
      [ZDM_GAME_ID]: {
        version: ZDM_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function storedLevel(
  progress: ZdmProgress,
  levelId: number,
): ZdmLevelProgress | undefined {
  return progress.games[ZDM_GAME_ID].levels[String(levelId)]
}

export function isLevelUnlocked(progress: ZdmProgress, levelId: number): boolean {
  if (levelId <= 1) return true
  if (levelId > LEVEL_COUNT) return false
  if (storedLevel(progress, levelId)?.status === 'completed') return true
  return storedLevel(progress, levelId - 1)?.status === 'completed'
}

export function getLevelProgress(
  progress: ZdmProgress,
  levelId: number,
): ZdmLevelProgress {
  const stored = storedLevel(progress, levelId)
  const unlocked = isLevelUnlocked(progress, levelId)
  if (!stored) return emptyLevel(unlocked ? 'unlocked' : 'locked')
  if (stored.status === 'completed') return stored
  const status: ZdmStatus = unlocked ? 'unlocked' : 'locked'
  return stored.status === status ? stored : { ...stored, status }
}

export function completedCount(progress: ZdmProgress): number {
  return Object.values(progress.games[ZDM_GAME_ID].levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function totalStars(progress: ZdmProgress): number {
  return Object.values(progress.games[ZDM_GAME_ID].levels).reduce(
    (sum, level) => sum + level.stars,
    0,
  )
}

export function totalScore(progress: ZdmProgress): number {
  return Object.values(progress.games[ZDM_GAME_ID].levels).reduce(
    (sum, level) => sum + level.bestScore,
    0,
  )
}

export function nextLevel(progress: ZdmProgress): number {
  for (let id = 1; id <= LEVEL_COUNT; id += 1) {
    if (isLevelUnlocked(progress, id) && getLevelProgress(progress, id).status !== 'completed') {
      return id
    }
  }
  return LEVEL_COUNT
}

export function chapterCompleted(progress: ZdmProgress, chapter: ChapterId): number {
  return LEVELS.filter((level) => level.chapter === chapter).filter(
    (level) => getLevelProgress(progress, level.id).status === 'completed',
  ).length
}

export function chapterStars(progress: ZdmProgress, chapter: ChapterId): number {
  return LEVELS.filter((level) => level.chapter === chapter).reduce(
    (sum, level) => sum + getLevelProgress(progress, level.id).stars,
    0,
  )
}

export function boardUnlocked(progress: ZdmProgress): boolean {
  return getLevelProgress(progress, LEVEL_COUNT).status === 'completed'
}

function collectAchievements(progress: ZdmProgress): string[] {
  const achievements = new Set(progress.games[ZDM_GAME_ID].achievements)
  const completed = completedCount(progress)
  const stars = totalStars(progress)

  if (completed >= 1) achievements.add('first-incident')
  if (chapterCompleted(progress, 1) === 4) achievements.add('detect-closed')
  if (chapterCompleted(progress, 2) === 4) achievements.add('response-closed')
  if (chapterCompleted(progress, 3) === 4) achievements.add('consequences-closed')
  if (boardUnlocked(progress)) achievements.add('board-cleared')
  if (stars >= ZDM_MAX_STARS) achievements.add('perfect-map')

  return [...achievements]
}

export function recordResult(
  progress: ZdmProgress,
  levelId: number,
  result: ZdmResult,
): ZdmProgress {
  if (levelId < 1 || levelId > LEVEL_COUNT) return progress
  if (!isLevelUnlocked(progress, levelId)) return progress

  const current = storedLevel(progress, levelId)
  const stars = clampStars(Math.max(current?.stars ?? 0, result.won ? result.stars : 0))
  const won = result.won || current?.status === 'completed'
  const next: ZdmLevelProgress = {
    status: won ? 'completed' : 'unlocked',
    stars: won ? stars : (current?.stars ?? 0),
    bestScore: Math.max(current?.bestScore ?? 0, result.won ? result.score : 0),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt:
      current?.completedAt ?? (won ? new Date().toISOString() : null),
  }

  const updated: ZdmProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      [ZDM_GAME_ID]: {
        ...progress.games[ZDM_GAME_ID],
        levels: {
          ...progress.games[ZDM_GAME_ID].levels,
          [String(levelId)]: next,
        },
      },
    },
  }
  updated.games[ZDM_GAME_ID].achievements = collectAchievements(updated)
  return updated
}

export function serializeProgress(progress: ZdmProgress, bom = true): string {
  const text = JSON.stringify(
    {
      ...progress,
      schemaVersion: ZDM_SCHEMA_VERSION,
      app: 'skillforge',
      exportedAt: new Date().toISOString(),
    },
    null,
    2,
  )
  return bom ? `\uFEFF${text}` : text
}

function parseLevels(raw: unknown): Record<string, ZdmLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет объекта levels.')
  const levels: Record<string, ZdmLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > LEVEL_COUNT) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const status = value.status
    if (status !== 'locked' && status !== 'unlocked' && status !== 'completed') {
      throw new Error(`Неизвестный статус уровня ${key}.`)
    }

    const stars = Number(value.stars ?? 0)
    const bestScore = Number(value.bestScore ?? 0)
    const attempts = Number(value.attempts ?? 0)

    if (!Number.isInteger(stars) || stars < 0 || stars > 3) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }
    if (!Number.isInteger(bestScore) || bestScore < 0 || bestScore > 100) {
      throw new Error(`Некорректный score на уровне ${key}.`)
    }
    if (!Number.isInteger(attempts) || attempts < 0 || attempts > 9999) {
      throw new Error(`Некорректные attempts на уровне ${key}.`)
    }
    if (value.completedAt !== null && typeof value.completedAt !== 'string') {
      throw new Error(`Некорректная дата уровня ${key}.`)
    }

    levels[String(levelId)] = {
      status,
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt: (value.completedAt as string | null) ?? null,
    }
  }

  return levels
}

export function parseProgress(text: string): ZdmProgress {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Файл не является корректным JSON.')
  }

  if (!isRecord(data)) throw new Error('Корень файла должен быть объектом.')
  if (data.schemaVersion !== ZDM_SCHEMA_VERSION) {
    throw new Error('Неподдерживаемая версия схемы прогресса.')
  }
  if (data.app !== 'skillforge') {
    throw new Error('Это не файл прогресса SkillForge.')
  }
  if (!isRecord(data.games)) throw new Error('В файле нет объекта games.')
  if (!isRecord(data.games[ZDM_GAME_ID])) {
    throw new Error('В файле нет прогресса Zero Day: Crisis Map.')
  }

  const slice = data.games[ZDM_GAME_ID] as Record<string, unknown>
  const levels = parseLevels(slice.levels)
  const achievements = Array.isArray(slice.achievements)
    ? [
        ...new Set(
          slice.achievements.filter(
            (item): item is string => typeof item === 'string' && item in ZDM_ACHIEVEMENTS,
          ),
        ),
      ]
    : []

  const player = isRecord(data.player) ? data.player : {}
  const alias =
    typeof player.alias === 'string' && player.alias.trim()
      ? player.alias.slice(0, 40)
      : 'player'
  const createdAt =
    typeof player.createdAt === 'string' ? player.createdAt : new Date().toISOString()

  const progress: ZdmProgress = {
    schemaVersion: ZDM_SCHEMA_VERSION,
    app: 'skillforge',
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player: { alias, createdAt },
    games: {
      [ZDM_GAME_ID]: {
        version:
          typeof slice.version === 'string' ? slice.version : ZDM_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }
  progress.games[ZDM_GAME_ID].achievements = collectAchievements(progress)
  return progress
}

export function mergeProgress(current: ZdmProgress, incoming: ZdmProgress): ZdmProgress {
  const a = current.games[ZDM_GAME_ID]
  const b = incoming.games[ZDM_GAME_ID]
  const levels: Record<string, ZdmLevelProgress> = { ...a.levels }

  for (const [key, next] of Object.entries(b.levels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = { ...next }
      continue
    }
    const completed = prev.status === 'completed' || next.status === 'completed'
    levels[key] = {
      status: completed ? 'completed' : prev.status,
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
    }
  }

  const merged: ZdmProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [ZDM_GAME_ID]: {
        version: ZDM_GAME_VERSION,
        levels,
        achievements: [...new Set([...a.achievements, ...b.achievements])],
      },
    },
  }
  merged.games[ZDM_GAME_ID].achievements = collectAchievements(merged)
  return merged
}

export function applyImport(
  current: ZdmProgress,
  incoming: ZdmProgress,
  mode: ZdmImportMode,
): ZdmProgress {
  return mode === 'replace' ? incoming : mergeProgress(current, incoming)
}

function defaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadProgress(storage: StorageLike | null = defaultStorage()): ZdmProgress {
  if (!storage) return createProgress()
  try {
    const raw = storage.getItem(ZDM_STORAGE_KEY)
    if (!raw) return createProgress()
    return parseProgress(raw)
  } catch {
    return createProgress()
  }
}

export function saveProgress(
  progress: ZdmProgress,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return
  try {
    storage.setItem(ZDM_STORAGE_KEY, serializeProgress(progress, false))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetProgress(storage: StorageLike | null = defaultStorage()): ZdmProgress {
  const next = createProgress()
  if (storage) {
    try {
      storage.removeItem(ZDM_STORAGE_KEY)
    } catch {
      // Ignore a locked storage.
    }
  }
  saveProgress(next, storage)
  return next
}

export function chapterMeta(chapter: ChapterId) {
  return CHAPTERS.find((entry) => entry.id === chapter) ?? CHAPTERS[0]
}

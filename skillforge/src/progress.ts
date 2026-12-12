import type {
  GameProgress,
  LevelProgress,
  Progress,
  ScoreResult,
} from './types'
import { TOTAL_LEVELS, levels } from './levels'

export const STORAGE_KEY = 'skillforge.progress.v1'
export const GAME_ID = 'signal-noise'
export const GAME_VERSION = '1.0.0'

const emptyLevel = (): LevelProgress => ({
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  timeMs: 0,
  completedAt: null,
})

export function createInitialProgress(): Progress {
  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: new Date().toISOString(),
    player: {
      alias: 'player',
      createdAt: new Date().toISOString(),
    },
    games: {
      [GAME_ID]: {
        version: GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getGame(progress: Progress): GameProgress {
  return progress.games[GAME_ID]
}

export function getStoredLevel(progress: Progress, levelId: number): LevelProgress | undefined {
  return getGame(progress).levels[String(levelId)]
}

export function isLevelUnlocked(progress: Progress, levelId: number): boolean {
  if (levelId === 1) return true
  return getStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getLevelProgress(progress: Progress, levelId: number): LevelProgress {
  const stored = getStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getCompletedCount(progress: Progress): number {
  return Object.values(getGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getTotalStars(progress: Progress): number {
  return Object.values(getGame(progress).levels).reduce(
    (sum, level) => sum + level.stars,
    0,
  )
}

export function getNextLevel(progress: Progress): number {
  for (let id = 1; id <= TOTAL_LEVELS; id += 1) {
    if (isLevelUnlocked(progress, id) && getLevelProgress(progress, id).status !== 'completed') {
      return id
    }
  }
  return TOTAL_LEVELS
}

export function getChapterStars(progress: Progress, chapter: 1 | 2 | 3): number {
  return levels
    .filter((level) => level.chapter === chapter)
    .reduce((sum, level) => sum + getLevelProgress(progress, level.id).stars, 0)
}

export function getChapterCompleted(progress: Progress, chapter: 1 | 2 | 3): number {
  return levels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getLevelProgress(progress, level.id).status === 'completed').length
}

function addAchievements(progress: Progress): string[] {
  const game = getGame(progress)
  const achievements = new Set(game.achievements)
  const completed = getCompletedCount(progress)
  const stars = getTotalStars(progress)

  if (completed >= 1) achievements.add('first-analysis')
  if (completed >= 4) achievements.add('metrics-skeptic')
  if (completed >= 8) achievements.add('bias-hunter')
  if (completed >= TOTAL_LEVELS) achievements.add('board-ready')
  if (stars >= TOTAL_LEVELS * 3) achievements.add('perfect-signal')

  return [...achievements]
}

export function recordCompletion(
  progress: Progress,
  levelId: number,
  result: ScoreResult,
  timeMs: number,
): Progress {
  const game = getGame(progress)
  const current = getStoredLevel(progress, levelId)
  const next: LevelProgress = {
    status: 'completed',
    stars: Math.max(current?.stars ?? 0, result.stars) as 0 | 1 | 2 | 3,
    bestScore: Math.max(current?.bestScore ?? 0, result.score),
    attempts: (current?.attempts ?? 0) + 1,
    timeMs: current?.timeMs ? Math.min(current.timeMs, timeMs) : timeMs,
    completedAt: current?.completedAt ?? new Date().toISOString(),
  }

  const updated: Progress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  const gameWithAchievements = getGame(updated)
  updated.games[GAME_ID] = {
    ...gameWithAchievements,
    achievements: addAchievements(updated),
  }

  return updated
}

export function serializeProgress(progress: Progress): string {
  return JSON.stringify(
    {
      ...progress,
      schemaVersion: 1,
      app: 'skillforge',
      exportedAt: new Date().toISOString(),
    },
    null,
    2,
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseLevels(raw: unknown): Record<string, LevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, LevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const stars = Number(value.stars ?? 0)
    const bestScore = Number(value.bestScore ?? 0)
    const attempts = Number(value.attempts ?? 0)
    const timeMs = Number(value.timeMs ?? 0)

    if (![0, 1, 2, 3].includes(stars)) throw new Error(`Некорректные звёзды на уровне ${key}.`)
    if (bestScore < 0 || bestScore > 100) throw new Error(`Некорректный score на уровне ${key}.`)
    if (attempts < 0) throw new Error(`Некорректные attempts на уровне ${key}.`)
    if (timeMs < 0) throw new Error(`Некорректное время на уровне ${key}.`)

    result[key] = {
      status: value.status === 'completed' ? 'completed' : 'unlocked',
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      timeMs,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    }
  }

  return result
}

export function parseImportedProgress(text: string): Progress {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Файл не является корректным JSON.')
  }

  if (!isRecord(data)) throw new Error('Корень файла должен быть объектом.')
  if (data.schemaVersion !== 1) throw new Error('Неподдерживаемая версия схемы прогресса.')
  if (data.app !== 'skillforge') throw new Error('Это не файл прогресса SkillForge.')
  if (!isRecord(data.games)) throw new Error('В файле нет объекта games.')

  const rawGame = data.games[GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса игры Signal / Noise.')

  const levels = parseLevels(rawGame.levels)
  const achievements = Array.isArray(rawGame.achievements)
    ? rawGame.achievements.filter((item): item is string => typeof item === 'string')
    : []

  const player = isRecord(data.player)
    ? {
        alias:
          typeof data.player.alias === 'string' && data.player.alias.trim()
            ? data.player.alias.slice(0, 40)
            : 'player',
        createdAt:
          typeof data.player.createdAt === 'string'
            ? data.player.createdAt
            : new Date().toISOString(),
      }
    : { alias: 'player', createdAt: new Date().toISOString() }

  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player,
    games: {
      [GAME_ID]: {
        version: GAME_VERSION,
        levels,
        achievements,
      },
    },
  }
}

export function mergeProgress(current: Progress, incoming: Progress): Progress {
  const currentLevels = getGame(current).levels
  const incomingLevels = getGame(incoming).levels
  const levels: Record<string, LevelProgress> = { ...currentLevels }

  for (const [key, next] of Object.entries(incomingLevels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = next
      continue
    }

    levels[key] = {
      status:
        prev.status === 'completed' || next.status === 'completed'
          ? 'completed'
          : next.status,
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      attempts: Math.max(prev.attempts, next.attempts),
      timeMs:
        prev.timeMs > 0 && next.timeMs > 0
          ? Math.min(prev.timeMs, next.timeMs)
          : prev.timeMs || next.timeMs,
      completedAt: prev.completedAt ?? next.completedAt,
    }
  }

  return {
    ...current,
    exportedAt: new Date().toISOString(),
    player: {
      alias: current.player.alias || incoming.player.alias,
      createdAt: current.player.createdAt || incoming.player.createdAt,
    },
    games: {
      [GAME_ID]: {
        version: GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getGame(current).achievements,
            ...getGame(incoming).achievements,
          ]),
        ],
      },
    },
  }
}

export function loadProgress(): Progress {
  if (typeof window === 'undefined') return createInitialProgress()
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return createInitialProgress()
    return parseImportedProgress(raw)
  } catch {
    return createInitialProgress()
  }
}

export function saveProgress(progress: Progress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeProgress(progress))
  } catch {
    // Storage may be unavailable or full; the game remains playable in memory.
  }
}

export function resetProgress(): Progress {
  const next = createInitialProgress()
  saveProgress(next)
  return next
}

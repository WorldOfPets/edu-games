import type {
  DataDetectiveGameProgress,
  DataDetectiveProgress,
  LevelProgress,
  LevelStatus,
  RunOutcome,
} from './types'
import { DATA_DETECTIVE_TOTAL_LEVELS, dataDetectiveLevels } from './levels'

export const DATA_DETECTIVE_STORAGE_KEY = 'skillforge.data-detective.v1'
export const DATA_DETECTIVE_GAME_ID = 'data-detective'
export const DATA_DETECTIVE_GAME_VERSION = '1.0.0'

const EMPTY_LEVEL: LevelProgress = {
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

export function createDataDetectiveProgress(): DataDetectiveProgress {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: now,
    player: {
      alias: 'player',
      createdAt: now,
    },
    games: {
      [DATA_DETECTIVE_GAME_ID]: {
        version: DATA_DETECTIVE_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getDataDetectiveGame(
  progress: DataDetectiveProgress,
): DataDetectiveGameProgress {
  return progress.games[DATA_DETECTIVE_GAME_ID]
}

export function getDataDetectiveStoredLevel(
  progress: DataDetectiveProgress,
  levelId: number,
): LevelProgress | undefined {
  return getDataDetectiveGame(progress).levels[String(levelId)]
}

export function isDataDetectiveLevelUnlocked(
  progress: DataDetectiveProgress,
  levelId: number,
): boolean {
  if (levelId === 1) return true
  if (levelId < 1 || levelId > DATA_DETECTIVE_TOTAL_LEVELS) return false
  return getDataDetectiveStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getDataDetectiveLevelProgress(
  progress: DataDetectiveProgress,
  levelId: number,
): LevelProgress {
  const stored = getDataDetectiveStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...EMPTY_LEVEL,
    status: isDataDetectiveLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getDataDetectiveCompletedCount(progress: DataDetectiveProgress): number {
  return Object.values(getDataDetectiveGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getDataDetectiveTotalStars(progress: DataDetectiveProgress): number {
  return Object.values(getDataDetectiveGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getDataDetectiveNextLevel(progress: DataDetectiveProgress): number {
  for (let id = 1; id <= DATA_DETECTIVE_TOTAL_LEVELS; id += 1) {
    if (
      isDataDetectiveLevelUnlocked(progress, id) &&
      getDataDetectiveLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return DATA_DETECTIVE_TOTAL_LEVELS
}

export function getDataDetectiveChapterCompleted(
  progress: DataDetectiveProgress,
  chapter: 1 | 2 | 3,
): number {
  return dataDetectiveLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getDataDetectiveLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getDataDetectiveChapterStars(
  progress: DataDetectiveProgress,
  chapter: 1 | 2 | 3,
): number {
  return dataDetectiveLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getDataDetectiveLevelProgress(progress, level.id).stars, 0)
}

function addAchievements(progress: DataDetectiveProgress): string[] {
  const achievements = new Set(getDataDetectiveGame(progress).achievements)
  const completed = getDataDetectiveCompletedCount(progress)
  const stars = getDataDetectiveTotalStars(progress)

  if (completed >= 1) achievements.add('first-query')
  if (getDataDetectiveChapterCompleted(progress, 1) === 4) {
    achievements.add('sql-basics')
  }
  if (getDataDetectiveChapterCompleted(progress, 2) === 4) {
    achievements.add('clean-data')
  }
  if (getDataDetectiveChapterCompleted(progress, 3) === 4) {
    achievements.add('case-closed')
  }
  if (getDataDetectiveStoredLevel(progress, 5)?.status === 'completed') {
    achievements.add('null-hunter')
  }
  if (getDataDetectiveStoredLevel(progress, 6)?.status === 'completed') {
    achievements.add('duplicate-hunter')
  }
  if (getDataDetectiveStoredLevel(progress, 7)?.status === 'completed') {
    achievements.add('outlier-hunter')
  }
  if (getDataDetectiveStoredLevel(progress, 8)?.status === 'completed') {
    achievements.add('log-reader')
  }
  if (getDataDetectiveStoredLevel(progress, 9)?.status === 'completed') {
    achievements.add('ring-breaker')
  }
  if (getDataDetectiveStoredLevel(progress, 10)?.status === 'completed') {
    achievements.add('leak-stopper')
  }
  if (getDataDetectiveStoredLevel(progress, 12)?.status === 'completed') {
    achievements.add('court-ready')
  }
  if (stars >= 24) achievements.add('three-star-detective')
  if (stars >= DATA_DETECTIVE_TOTAL_LEVELS * 3) achievements.add('perfect-dossier')

  return [...achievements]
}

export function recordDataDetectiveRun(
  progress: DataDetectiveProgress,
  levelId: number,
  outcome: RunOutcome,
): DataDetectiveProgress {
  const game = getDataDetectiveGame(progress)
  const current = getDataDetectiveStoredLevel(progress, levelId)
  const now = new Date().toISOString()
  const completed = current?.status === 'completed' || outcome.passed
  const status: LevelStatus = completed ? 'completed' : 'in_progress'
  const stars = outcome.passed
    ? (Math.max(current?.stars ?? 0, outcome.stars) as 0 | 1 | 2 | 3)
    : (current?.stars ?? 0)
  const bestScore = outcome.passed
    ? Math.max(current?.bestScore ?? 0, outcome.score)
    : (current?.bestScore ?? 0)

  const next: LevelProgress = {
    status,
    stars,
    bestScore,
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? (outcome.passed ? now : null),
  }

  const updated: DataDetectiveProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [DATA_DETECTIVE_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[DATA_DETECTIVE_GAME_ID] = {
    ...updated.games[DATA_DETECTIVE_GAME_ID],
    achievements: addAchievements(updated),
  }

  return updated
}

export function serializeDataDetectiveProgress(progress: DataDetectiveProgress): string {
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
    if (!/^(?:[1-9]|1[0-2])$/.test(key)) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > DATA_DETECTIVE_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const status = value.status
    if (
      status !== 'locked' &&
      status !== 'unlocked' &&
      status !== 'in_progress' &&
      status !== 'completed'
    ) {
      throw new Error(`Некорректный статус уровня ${key}.`)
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
    if (!Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные attempts на уровне ${key}.`)
    }

    result[key] = {
      status,
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    }
  }

  return result
}

export function parseDataDetectiveProgress(text: string): DataDetectiveProgress {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Файл не является корректным JSON.')
  }

  if (!isRecord(data)) throw new Error('Корень файла должен быть объектом.')
  if (data.schemaVersion !== 1) {
    throw new Error('Неподдерживаемая версия схемы прогресса.')
  }
  if (data.app !== 'skillforge') {
    throw new Error('Это не файл прогресса SkillForge.')
  }
  if (!isRecord(data.games)) throw new Error('В файле нет объекта games.')
  const rawGame = data.games[DATA_DETECTIVE_GAME_ID]
  if (!isRecord(rawGame)) {
    throw new Error('В файле нет прогресса Data Detective.')
  }

  const achievements = Array.isArray(rawGame.achievements)
    ? [
        ...new Set(
          rawGame.achievements.filter(
            (item): item is string => typeof item === 'string' && item.length > 0,
          ),
        ),
      ]
    : []

  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player: isRecord(data.player)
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
      : { alias: 'player', createdAt: new Date().toISOString() },
    games: {
      [DATA_DETECTIVE_GAME_ID]: {
        version: DATA_DETECTIVE_GAME_VERSION,
        levels: parseLevels(rawGame.levels),
        achievements,
      },
    },
  }
}

export function mergeDataDetectiveProgress(
  current: DataDetectiveProgress,
  incoming: DataDetectiveProgress,
): DataDetectiveProgress {
  const currentLevels = getDataDetectiveGame(current).levels
  const incomingLevels = getDataDetectiveGame(incoming).levels
  const levels: Record<string, LevelProgress> = { ...currentLevels }

  for (const [key, next] of Object.entries(incomingLevels)) {
    const previous = levels[key]
    if (!previous) {
      levels[key] = next
      continue
    }
    levels[key] = {
      status:
        previous.status === 'completed' || next.status === 'completed'
          ? 'completed'
          : previous.status === 'in_progress' || next.status === 'in_progress'
            ? 'in_progress'
            : 'unlocked',
      stars: Math.max(previous.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(previous.bestScore, next.bestScore),
      attempts: Math.max(previous.attempts, next.attempts),
      completedAt: previous.completedAt ?? next.completedAt ?? null,
    }
  }

  const merged: DataDetectiveProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [DATA_DETECTIVE_GAME_ID]: {
        version: DATA_DETECTIVE_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getDataDetectiveGame(current).achievements,
            ...getDataDetectiveGame(incoming).achievements,
          ]),
        ],
      },
    },
  }
  merged.games[DATA_DETECTIVE_GAME_ID] = {
    ...merged.games[DATA_DETECTIVE_GAME_ID],
    achievements: addAchievements(merged),
  }
  return merged
}

export function loadDataDetectiveProgress(): DataDetectiveProgress {
  if (typeof window === 'undefined') return createDataDetectiveProgress()
  try {
    const raw = window.localStorage.getItem(DATA_DETECTIVE_STORAGE_KEY)
    if (!raw) return createDataDetectiveProgress()
    return parseDataDetectiveProgress(raw)
  } catch {
    return createDataDetectiveProgress()
  }
}

export function saveDataDetectiveProgress(progress: DataDetectiveProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      DATA_DETECTIVE_STORAGE_KEY,
      serializeDataDetectiveProgress(progress),
    )
  } catch {
    // The game remains playable without storage.
  }
}

export function resetDataDetectiveProgress(): DataDetectiveProgress {
  const next = createDataDetectiveProgress()
  saveDataDetectiveProgress(next)
  return next
}

export const DATA_DETECTIVE_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-query': 'Первый запрос',
  'sql-basics': 'SQL-база',
  'clean-data': 'Чистые данные',
  'case-closed': 'Дело закрыто',
  'null-hunter': 'Охотник за NULL',
  'duplicate-hunter': 'Ловец дублей',
  'outlier-hunter': 'Ловец выбросов',
  'log-reader': 'Читатель логов',
  'ring-breaker': 'Кольцо раскрыто',
  'leak-stopper': 'Утечка остановлена',
  'court-ready': 'Готов к суду',
  'three-star-detective': 'Детектив на три звезды',
  'perfect-dossier': 'Идеальное досье',
}

import type {
  TinyGameProgress,
  TinyLevelProgress,
  TinyProgress,
} from './types'
import { TINY_TOTAL_LEVELS, tinyLevels } from './levels'

export const TINY_STORAGE_KEY = 'skillforge.tiny-machine.v1'
export const TINY_GAME_ID = 'tiny-machine'
export const TINY_GAME_VERSION = '1.0.0'

export type TinyAchievement = { id: string; title: string; detail: string }

export const TINY_ACHIEVEMENTS: TinyAchievement[] = [
  { id: 'first-shift', title: 'Первая смена', detail: 'Пройди первый уровень' },
  { id: 'floor-team', title: 'Бригада', detail: 'Закрой главу 1' },
  { id: 'logic-ready', title: 'Логик', detail: 'Закрой главу 2' },
  { id: 'two-robots', title: 'Напарники', detail: 'Пройди уровень с двумя роботами' },
  { id: 'shift-master', title: 'Мастер смены', detail: 'Пройди все 12 уровней' },
  { id: 'three-star-shift', title: 'Идеальная смена', detail: 'Собери 36 звёзд' },
  { id: 'perfect-boss', title: 'Финальный такт', detail: 'Пройди босса на 3 звезды' },
]

export type TinyRunRecord = {
  won: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  steps: number | null
}

const emptyLevel = (): TinyLevelProgress => ({
  status: 'locked',
  stars: 0,
  bestScore: 0,
  bestSteps: null,
  attempts: 0,
  completedAt: null,
})

export function createTinyProgress(): TinyProgress {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: now,
    player: { alias: 'player', createdAt: now },
    games: {
      [TINY_GAME_ID]: {
        version: TINY_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getTinyGame(progress: TinyProgress): TinyGameProgress {
  return progress.games[TINY_GAME_ID]
}

export function getTinyStoredLevel(
  progress: TinyProgress,
  levelId: number,
): TinyLevelProgress | undefined {
  return getTinyGame(progress).levels[String(levelId)]
}

export function isTinyLevelUnlocked(progress: TinyProgress, levelId: number): boolean {
  if (levelId < 1 || levelId > TINY_TOTAL_LEVELS) return false
  if (levelId === 1) return true
  return getTinyStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getTinyLevelProgress(
  progress: TinyProgress,
  levelId: number,
): TinyLevelProgress {
  const stored = getTinyStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isTinyLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getTinyCompletedCount(progress: TinyProgress): number {
  return Object.values(getTinyGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getTinyTotalStars(progress: TinyProgress): number {
  return Object.values(getTinyGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getTinyNextLevel(progress: TinyProgress): number {
  for (let id = 1; id <= TINY_TOTAL_LEVELS; id += 1) {
    if (isTinyLevelUnlocked(progress, id) && getTinyLevelProgress(progress, id).status !== 'completed') {
      return id
    }
  }
  return TINY_TOTAL_LEVELS
}

export function getTinyChapterStars(progress: TinyProgress, chapter: 1 | 2 | 3): number {
  return tinyLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getTinyLevelProgress(progress, level.id).stars, 0)
}

export function getTinyChapterCompleted(progress: TinyProgress, chapter: 1 | 2 | 3): number {
  return tinyLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getTinyLevelProgress(progress, level.id).status === 'completed').length
}

function nextAchievements(progress: TinyProgress): string[] {
  const unlocked = new Set(getTinyGame(progress).achievements)
  const completed = getTinyCompletedCount(progress)
  const stars = getTinyTotalStars(progress)
  const boss = getTinyStoredLevel(progress, TINY_TOTAL_LEVELS)

  if (completed >= 1) unlocked.add('first-shift')
  if (getTinyChapterCompleted(progress, 1) === 4) unlocked.add('floor-team')
  if (getTinyChapterCompleted(progress, 2) === 4) unlocked.add('logic-ready')
  if (getTinyStoredLevel(progress, 9)?.status === 'completed') unlocked.add('two-robots')
  if (completed === TINY_TOTAL_LEVELS) unlocked.add('shift-master')
  if (stars === TINY_TOTAL_LEVELS * 3) unlocked.add('three-star-shift')
  if (boss?.status === 'completed' && boss.stars === 3) unlocked.add('perfect-boss')

  return [...unlocked]
}

export function recordTinyRun(
  progress: TinyProgress,
  levelId: number,
  record: TinyRunRecord,
): TinyProgress {
  if (!Number.isInteger(levelId) || levelId < 1 || levelId > TINY_TOTAL_LEVELS) {
    return progress
  }
  if (!isTinyLevelUnlocked(progress, levelId)) return progress

  const game = getTinyGame(progress)
  const current = getTinyStoredLevel(progress, levelId)
  const now = new Date().toISOString()
  const next: TinyLevelProgress = {
    status: record.won || current?.status === 'completed' ? 'completed' : 'unlocked',
    stars: Math.max(current?.stars ?? 0, record.won ? record.stars : 0) as 0 | 1 | 2 | 3,
    bestScore: Math.max(current?.bestScore ?? 0, record.won ? record.score : 0),
    bestSteps:
      record.won && record.steps !== null
        ? Math.min(current?.bestSteps ?? Number.POSITIVE_INFINITY, record.steps)
        : (current?.bestSteps ?? null),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt:
      current?.completedAt ?? (record.won ? now : null),
  }

  const updated: TinyProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [TINY_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[TINY_GAME_ID] = {
    ...updated.games[TINY_GAME_ID],
    achievements: nextAchievements(updated),
  }

  return updated
}

export function serializeTinyProgress(progress: TinyProgress): string {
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

function parseLevels(raw: unknown): Record<string, TinyLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет объекта levels.')
  const result: Record<string, TinyLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > TINY_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const stars = Number(value.stars ?? 0)
    const bestScore = Number(value.bestScore ?? 0)
    const attempts = Number(value.attempts ?? 0)
    const bestStepsRaw = value.bestSteps
    const filled = value.status === 'completed'

    if (![0, 1, 2, 3].includes(stars)) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }
    if (!Number.isFinite(bestScore) || bestScore < 0 || bestScore > 100) {
      throw new Error(`Некорректный score на уровне ${key}.`)
    }
    if (!Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные attempts на уровне ${key}.`)
    }
    if (
      bestStepsRaw !== undefined &&
      bestStepsRaw !== null &&
      (!Number.isInteger(Number(bestStepsRaw)) || Number(bestStepsRaw) < 1)
    ) {
      throw new Error(`Некорректные bestSteps на уровне ${key}.`)
    }

    result[key] = {
      status: filled ? 'completed' : value.status === 'locked' ? 'locked' : 'unlocked',
      stars: stars as 0 | 1 | 2 | 3,
      bestScore: Math.round(bestScore),
      bestSteps: bestStepsRaw === undefined || bestStepsRaw === null ? null : Number(bestStepsRaw),
      attempts,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    }
  }

  return result
}

export function parseTinyProgress(text: string): TinyProgress {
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
  const rawGame = data.games[TINY_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Tiny Machine.')

  const levels = parseLevels(rawGame.levels)
  const achievements = Array.isArray(rawGame.achievements)
    ? rawGame.achievements.filter((item): item is string => typeof item === 'string')
    : []

  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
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
      [TINY_GAME_ID]: {
        version: TINY_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }
}

export function mergeTinyProgress(
  current: TinyProgress,
  incoming: TinyProgress,
): TinyProgress {
  const currentLevels = getTinyGame(current).levels
  const incomingLevels = getTinyGame(incoming).levels
  const levels: Record<string, TinyLevelProgress> = { ...currentLevels }

  for (const [key, next] of Object.entries(incomingLevels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = next
      continue
    }
    const bestSteps =
      prev.bestSteps === null
        ? next.bestSteps
        : next.bestSteps === null
          ? prev.bestSteps
          : Math.min(prev.bestSteps, next.bestSteps)
    levels[key] = {
      status:
        prev.status === 'completed' || next.status === 'completed'
          ? 'completed'
          : prev.status === 'unlocked' || next.status === 'unlocked'
            ? 'unlocked'
            : 'locked',
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      bestSteps,
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
    }
  }

  const merged: TinyProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [TINY_GAME_ID]: {
        version: TINY_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([...getTinyGame(current).achievements, ...getTinyGame(incoming).achievements]),
        ],
      },
    },
  }

  merged.games[TINY_GAME_ID] = {
    ...merged.games[TINY_GAME_ID],
    achievements: nextAchievements(merged),
  }

  return merged
}

export function loadTinyProgress(): TinyProgress {
  if (typeof window === 'undefined') return createTinyProgress()
  try {
    const raw = window.localStorage.getItem(TINY_STORAGE_KEY)
    if (!raw) return createTinyProgress()
    return parseTinyProgress(raw)
  } catch {
    return createTinyProgress()
  }
}

export function saveTinyProgress(progress: TinyProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(TINY_STORAGE_KEY, serializeTinyProgress(progress))
  } catch {
    // The game stays playable without storage.
  }
}

export function resetTinyProgress(): TinyProgress {
  const next = createTinyProgress()
  saveTinyProgress(next)
  return next
}

import { ZD_TOTAL_LEVELS, ZD_TOTAL_STARS, zeroDayLevels } from './levels'
import type {
  OutcomeKey,
  ZeroDayGameProgress,
  ZeroDayLevelProgress,
  ZeroDayProgress,
  ZeroDayResult,
} from './types'

export const ZD_STORAGE_KEY = 'skillforge.zero-day.v1'
export const ZD_GAME_ID = 'zero-day'
export const ZD_GAME_VERSION = '1.0.0'

export const ZD_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-alert': 'Первый инцидент',
  'detection-closed': 'Глава обнаружения',
  'response-closed': 'Глава реакции',
  'consequences-closed': 'Глава последствий',
  'full-shift': 'Полная смена',
  'clean-exit': 'Чистый выход',
  'data-guard': 'Хранитель данных',
  'perfect-shift': 'Идеальная смена',
}

const OUTCOME_KEYS: OutcomeKey[] = ['controlled', 'limited', 'costly', 'crisis']

function emptyLevel(): ZeroDayLevelProgress {
  return {
    status: 'locked',
    stars: 0,
    bestScore: 0,
    attempts: 0,
    completedAt: null,
  }
}

export function createZeroDayProgress(): ZeroDayProgress {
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
      [ZD_GAME_ID]: {
        version: ZD_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getZeroDayGame(progress: ZeroDayProgress): ZeroDayGameProgress {
  return progress.games[ZD_GAME_ID]
}

export function getZeroDayStoredLevel(
  progress: ZeroDayProgress,
  levelId: number,
): ZeroDayLevelProgress | undefined {
  return getZeroDayGame(progress).levels[String(levelId)]
}

export function isZeroDayLevelUnlocked(
  progress: ZeroDayProgress,
  levelId: number,
): boolean {
  if (levelId === 1) return true
  return getZeroDayStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getZeroDayLevelProgress(
  progress: ZeroDayProgress,
  levelId: number,
): ZeroDayLevelProgress {
  const stored = getZeroDayStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isZeroDayLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getZeroDayCompletedCount(progress: ZeroDayProgress): number {
  return Object.values(getZeroDayGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getZeroDayTotalStars(progress: ZeroDayProgress): number {
  return Object.values(getZeroDayGame(progress).levels).reduce(
    (sum, level) => sum + level.stars,
    0,
  )
}

export function getZeroDayNextLevel(progress: ZeroDayProgress): number {
  for (let id = 1; id <= ZD_TOTAL_LEVELS; id += 1) {
    if (
      isZeroDayLevelUnlocked(progress, id) &&
      getZeroDayLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return ZD_TOTAL_LEVELS
}

export function getZeroDayChapterCompleted(
  progress: ZeroDayProgress,
  chapter: 1 | 2 | 3,
): number {
  return zeroDayLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getZeroDayLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getZeroDayChapterStars(
  progress: ZeroDayProgress,
  chapter: 1 | 2 | 3,
): number {
  return zeroDayLevels
    .filter((level) => level.chapter === chapter)
    .reduce((sum, level) => sum + getZeroDayLevelProgress(progress, level.id).stars, 0)
}

function collectAchievements(progress: ZeroDayProgress): string[] {
  const game = getZeroDayGame(progress)
  const achievements = new Set(game.achievements)
  const completed = getZeroDayCompletedCount(progress)
  const stars = getZeroDayTotalStars(progress)
  const levels = game.levels

  if (completed >= 1) achievements.add('first-alert')
  if ([1, 2, 3, 4].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('detection-closed')
  }
  if ([5, 6, 7, 8].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('response-closed')
  }
  if ([9, 10, 11, 12].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('consequences-closed')
  }
  if (completed >= ZD_TOTAL_LEVELS) achievements.add('full-shift')
  if (Object.values(levels).some((level) => level.bestScore >= 90)) {
    achievements.add('clean-exit')
  }
  if (
    Object.values(levels).some(
      (level) =>
        level.status === 'completed' && (level.state?.compliance ?? 0) >= 90,
    )
  ) {
    achievements.add('data-guard')
  }
  if (stars >= ZD_TOTAL_STARS) achievements.add('perfect-shift')

  return [...achievements]
}

export function recordZeroDayAttempt(
  progress: ZeroDayProgress,
  levelId: number,
  result: ZeroDayResult,
): ZeroDayProgress {
  const game = getZeroDayGame(progress)
  const current = getZeroDayStoredLevel(progress, levelId)
  const nextStars = Math.max(current?.stars ?? 0, result.stars) as 0 | 1 | 2 | 3
  const completed = nextStars > 0 || current?.status === 'completed'
  const isBest = result.score >= (current?.bestScore ?? -1)

  const nextLevel: ZeroDayLevelProgress = {
    status: completed ? 'completed' : 'unlocked',
    stars: nextStars,
    bestScore: Math.max(current?.bestScore ?? 0, result.score),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? (completed ? new Date().toISOString() : null),
    state: {
      compliance: Math.max(current?.state?.compliance ?? 0, result.compliance),
      outcome: isBest
        ? result.outcomeKey
        : current?.state?.outcome ?? result.outcomeKey,
    },
  }

  const updated: ZeroDayProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [ZD_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: nextLevel,
        },
      },
    },
  }

  updated.games[ZD_GAME_ID] = {
    ...updated.games[ZD_GAME_ID],
    achievements: collectAchievements(updated),
  }

  return updated
}

export function serializeZeroDayProgress(progress: ZeroDayProgress): string {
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

function parseLevels(raw: unknown): Record<string, ZeroDayLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, ZeroDayLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > ZD_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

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

    const level: ZeroDayLevelProgress = {
      status: value.status === 'completed' ? 'completed' : 'unlocked',
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    }

    if (isRecord(value.state)) {
      const compliance = Number(value.state.compliance ?? 0)
      const outcome = value.state.outcome
      if (
        Number.isInteger(compliance) &&
        compliance >= 0 &&
        compliance <= 100 &&
        typeof outcome === 'string' &&
        OUTCOME_KEYS.includes(outcome as OutcomeKey)
      ) {
        level.state = {
          compliance,
          outcome: outcome as OutcomeKey,
        }
      }
    }

    result[key] = level
  }

  return result
}

export function parseZeroDayProgress(text: string): ZeroDayProgress {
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

  const rawGame = data.games[ZD_GAME_ID]
  if (!isRecord(rawGame)) {
    throw new Error('В файле нет прогресса Zero Day: Office.')
  }

  const levels = parseLevels(rawGame.levels)
  const achievements = Array.isArray(rawGame.achievements)
    ? [
        ...new Set(
          rawGame.achievements.filter(
            (item): item is string => typeof item === 'string',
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
    typeof player.createdAt === 'string'
      ? player.createdAt
      : new Date().toISOString()

  const progress: ZeroDayProgress = {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player: { alias, createdAt },
    games: {
      [ZD_GAME_ID]: {
        version: ZD_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  progress.games[ZD_GAME_ID].achievements = collectAchievements(progress)
  return progress
}

export function mergeZeroDayProgress(
  current: ZeroDayProgress,
  incoming: ZeroDayProgress,
): ZeroDayProgress {
  const currentGame = getZeroDayGame(current)
  const incomingGame = getZeroDayGame(incoming)
  const levels: Record<string, ZeroDayLevelProgress> = { ...currentGame.levels }

  for (const [key, next] of Object.entries(incomingGame.levels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = next
      continue
    }
    const best = prev.bestScore >= next.bestScore ? prev : next
    levels[key] = {
      status:
        prev.status === 'completed' || next.status === 'completed'
          ? 'completed'
          : 'unlocked',
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
      state: {
        compliance: Math.max(
          prev.state?.compliance ?? 0,
          next.state?.compliance ?? 0,
        ),
        outcome: best.state?.outcome ?? next.state?.outcome ?? prev.state?.outcome ?? 'controlled',
      },
    }
  }

  const merged: ZeroDayProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [ZD_GAME_ID]: {
        version: ZD_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([...currentGame.achievements, ...incomingGame.achievements]),
        ],
      },
    },
  }

  merged.games[ZD_GAME_ID].achievements = collectAchievements(merged)
  return merged
}

export function loadZeroDayProgress(): ZeroDayProgress {
  if (typeof window === 'undefined') return createZeroDayProgress()
  try {
    const raw = window.localStorage.getItem(ZD_STORAGE_KEY)
    if (!raw) return createZeroDayProgress()
    return parseZeroDayProgress(raw)
  } catch {
    return createZeroDayProgress()
  }
}

export function saveZeroDayProgress(progress: ZeroDayProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ZD_STORAGE_KEY, serializeZeroDayProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetZeroDayProgress(): ZeroDayProgress {
  const next = createZeroDayProgress()
  saveZeroDayProgress(next)
  return next
}

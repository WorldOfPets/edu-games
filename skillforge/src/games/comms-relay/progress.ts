import { COMMS_TOTAL_LEVELS, COMMS_TOTAL_STARS, commsRelayLevels } from './levels'
import type {
  RelayGameProgress,
  RelayLevelProgress,
  RelayProgress,
  RelayResult,
} from './types'

export const COMMS_STORAGE_KEY = 'skillforge.comms-relay.v1'
export const COMMS_GAME_ID = 'comms-relay'
export const COMMS_GAME_VERSION = '1.0.0'

export const COMMS_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-signal': 'Первый эфир',
  'chapter-tuning': 'Глава настройки',
  'chapter-talks': 'Глава переговоров',
  'chapter-silence': 'Глава тишины',
  'full-network': 'Вся сеть',
  'clean-line': 'Чистая линия',
  'silent-shift': 'Тихая смена',
  'through-noise': 'Сквозь шум',
  'perfect-line': 'Идеальная сеть',
  'boss-cleared': 'Тишина в эфире',
}

function emptyLevel(): RelayLevelProgress {
  return {
    status: 'locked',
    stars: 0,
    bestScore: 0,
    attempts: 0,
    completedAt: null,
  }
}

export function createRelayProgress(): RelayProgress {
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
      [COMMS_GAME_ID]: {
        version: COMMS_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getRelayGame(progress: RelayProgress): RelayGameProgress {
  return progress.games[COMMS_GAME_ID]
}

export function getStoredRelayLevel(
  progress: RelayProgress,
  levelId: number,
): RelayLevelProgress | undefined {
  return getRelayGame(progress).levels[String(levelId)]
}

export function isRelayLevelUnlocked(progress: RelayProgress, levelId: number): boolean {
  if (levelId === 1) return true
  return getStoredRelayLevel(progress, levelId - 1)?.status === 'completed'
}

export function getRelayLevelProgress(
  progress: RelayProgress,
  levelId: number,
): RelayLevelProgress {
  const stored = getStoredRelayLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isRelayLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getRelayCompletedCount(progress: RelayProgress): number {
  return Object.values(getRelayGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getRelayTotalStars(progress: RelayProgress): number {
  return Object.values(getRelayGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getRelayNextLevel(progress: RelayProgress): number {
  for (let id = 1; id <= COMMS_TOTAL_LEVELS; id += 1) {
    if (
      isRelayLevelUnlocked(progress, id) &&
      getRelayLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return COMMS_TOTAL_LEVELS
}

export function getRelayChapterCompleted(
  progress: RelayProgress,
  chapter: 1 | 2 | 3,
): number {
  return commsRelayLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getRelayLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getRelayChapterStars(
  progress: RelayProgress,
  chapter: 1 | 2 | 3,
): number {
  return commsRelayLevels
    .filter((level) => level.chapter === chapter)
    .reduce(
      (total, level) => total + getRelayLevelProgress(progress, level.id).stars,
      0,
    )
}

export function collectRelayAchievements(
  progress: RelayProgress,
  latest?: RelayResult,
): string[] {
  const game = getRelayGame(progress)
  const achievements = new Set(game.achievements)
  const levels = game.levels
  const completed = getRelayCompletedCount(progress)
  const stars = getRelayTotalStars(progress)

  if (completed >= 1) achievements.add('first-signal')
  if ([1, 2, 3, 4].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('chapter-tuning')
  }
  if ([5, 6, 7, 8].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('chapter-talks')
  }
  if ([9, 10, 11, 12].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('chapter-silence')
  }
  if (completed >= COMMS_TOTAL_LEVELS) achievements.add('full-network')
  if (Object.values(levels).some((level) => level.bestScore >= 90)) {
    achievements.add('clean-line')
  }
  if (levels['12']?.status === 'completed') achievements.add('boss-cleared')
  if (stars >= COMMS_TOTAL_STARS) achievements.add('perfect-line')

  if (latest?.passed && latest.chatter === 0) achievements.add('silent-shift')
  if (latest?.passed && latest.trapsSprung > 0) achievements.add('through-noise')
  if (latest?.passed && latest.score >= 90) achievements.add('clean-line')

  return [...achievements]
}

export function recordRelayAttempt(
  progress: RelayProgress,
  levelId: number,
  result: RelayResult,
): RelayProgress {
  const game = getRelayGame(progress)
  const current = getStoredRelayLevel(progress, levelId)
  const now = new Date().toISOString()
  const passed = result.passed
  const completed = passed || current?.status === 'completed'
  const nextLevel: RelayLevelProgress = {
    status: completed ? 'completed' : 'unlocked',
    stars: Math.max(current?.stars ?? 0, result.stars) as 0 | 1 | 2 | 3,
    bestScore: passed
      ? Math.max(current?.bestScore ?? 0, result.score)
      : (current?.bestScore ?? 0),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? (passed ? now : null),
  }

  const updated: RelayProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [COMMS_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: nextLevel,
        },
      },
    },
  }

  updated.games[COMMS_GAME_ID] = {
    ...updated.games[COMMS_GAME_ID],
    achievements: collectRelayAchievements(updated, result),
  }

  return updated
}

export function serializeRelayProgress(progress: RelayProgress): string {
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

function parseLevels(raw: unknown): Record<string, RelayLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const levels: Record<string, RelayLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > COMMS_TOTAL_LEVELS) {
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
      throw new Error(`Некорректный счёт на уровне ${key}.`)
    }
    if (!Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные попытки на уровне ${key}.`)
    }

    levels[key] = {
      status: value.status === 'completed' ? 'completed' : 'unlocked',
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt:
        typeof value.completedAt === 'string' ? value.completedAt : null,
    }
  }

  return levels
}

export function parseRelayProgress(text: string): RelayProgress {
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

  const rawGame = data.games[COMMS_GAME_ID]
  if (!isRecord(rawGame)) {
    throw new Error('В файле нет прогресса Comms Relay.')
  }

  const levels = parseLevels(rawGame.levels)
  const achievements = Array.isArray(rawGame.achievements)
    ? [
        ...new Set(
          rawGame.achievements.filter(
            (item): item is string =>
              typeof item === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item),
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

  const progress: RelayProgress = {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player: { alias, createdAt },
    games: {
      [COMMS_GAME_ID]: {
        version: COMMS_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  progress.games[COMMS_GAME_ID].achievements = collectRelayAchievements(progress)
  return progress
}

export function mergeRelayProgress(
  current: RelayProgress,
  incoming: RelayProgress,
): RelayProgress {
  const currentGame = getRelayGame(current)
  const incomingGame = getRelayGame(incoming)
  const levels: Record<string, RelayLevelProgress> = { ...currentGame.levels }

  for (const [key, next] of Object.entries(incomingGame.levels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = next
      continue
    }
    levels[key] = {
      status:
        prev.status === 'completed' || next.status === 'completed'
          ? 'completed'
          : 'unlocked',
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
    }
  }

  const merged: RelayProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [COMMS_GAME_ID]: {
        version: COMMS_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...currentGame.achievements,
            ...incomingGame.achievements,
          ]),
        ],
      },
    },
  }

  merged.games[COMMS_GAME_ID].achievements = collectRelayAchievements(merged)
  return merged
}

export function loadRelayProgress(): RelayProgress {
  if (typeof window === 'undefined') return createRelayProgress()
  try {
    const raw = window.localStorage.getItem(COMMS_STORAGE_KEY)
    if (!raw) return createRelayProgress()
    return parseRelayProgress(raw)
  } catch {
    return createRelayProgress()
  }
}

export function saveRelayProgress(progress: RelayProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(COMMS_STORAGE_KEY, serializeRelayProgress(progress))
  } catch {
    // The shift remains playable without storage.
  }
}

export function resetRelayProgress(): RelayProgress {
  const next = createRelayProgress()
  saveRelayProgress(next)
  return next
}

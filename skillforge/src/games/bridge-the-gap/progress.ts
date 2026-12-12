import type {
  BridgeGameProgress,
  BridgeLevelProgress,
  BridgeProgress,
} from './types'
import { BTG_TOTAL_LEVELS, bridgeLevels } from './levels'

export const BTG_STORAGE_KEY = 'skillforge.bridge-the-gap.v1'
export const BTG_GAME_ID = 'bridge-the-gap'
export const BTG_GAME_VERSION = '1.0.0'

export const BTG_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-bridge': 'Первый мост',
  'four-audiences': 'Четыре языка',
  formats: 'Форматы освоены',
  'hard-talks': 'Сложный разговор',
  'perfect-bridge': 'Идеальный пересказ',
}

const emptyLevel = (): BridgeLevelProgress => ({
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
})

export function createBridgeProgress(): BridgeProgress {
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
      [BTG_GAME_ID]: {
        version: BTG_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getBridgeGame(progress: BridgeProgress): BridgeGameProgress {
  return progress.games[BTG_GAME_ID]
}

export function getBridgeStoredLevel(
  progress: BridgeProgress,
  levelId: number,
): BridgeLevelProgress | undefined {
  return getBridgeGame(progress).levels[String(levelId)]
}

export function isBridgeLevelUnlocked(
  progress: BridgeProgress,
  levelId: number,
): boolean {
  if (levelId < 1 || levelId > BTG_TOTAL_LEVELS) return false
  if (levelId === 1) return true
  if (getBridgeStoredLevel(progress, levelId)?.status === 'completed') return true
  return getBridgeStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getBridgeLevelProgress(
  progress: BridgeProgress,
  levelId: number,
): BridgeLevelProgress {
  const stored = getBridgeStoredLevel(progress, levelId)
  const unlocked = isBridgeLevelUnlocked(progress, levelId)
  if (!stored) {
    return {
      ...emptyLevel(),
      status: unlocked ? 'unlocked' : 'locked',
    }
  }
  if (stored.status === 'completed') return stored
  return {
    ...stored,
    status: unlocked ? 'unlocked' : 'locked',
  }
}

export function getBridgeCompletedCount(progress: BridgeProgress): number {
  return Object.values(getBridgeGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getBridgeTotalStars(progress: BridgeProgress): number {
  return Object.values(getBridgeGame(progress).levels).reduce(
    (sum, level) => (level.status === 'completed' ? sum + level.stars : sum),
    0,
  )
}

export function getBridgeNextLevel(progress: BridgeProgress): number {
  for (let id = 1; id <= BTG_TOTAL_LEVELS; id += 1) {
    if (
      isBridgeLevelUnlocked(progress, id) &&
      getBridgeLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return BTG_TOTAL_LEVELS
}

export function getBridgeChapterCompleted(
  progress: BridgeProgress,
  chapter: 1 | 2 | 3,
): number {
  return bridgeLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getBridgeLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getBridgeChapterStars(
  progress: BridgeProgress,
  chapter: 1 | 2 | 3,
): number {
  return bridgeLevels
    .filter((level) => level.chapter === chapter)
    .reduce((sum, level) => {
      const state = getBridgeLevelProgress(progress, level.id)
      return state.status === 'completed' ? sum + state.stars : sum
    }, 0)
}

function collectAchievements(progress: BridgeProgress): string[] {
  const achievements = new Set(getBridgeGame(progress).achievements)
  const levels = getBridgeGame(progress).levels
  const completed = getBridgeCompletedCount(progress)
  const stars = getBridgeTotalStars(progress)
  const chapterDone = (ids: number[]): boolean =>
    ids.every((id) => levels[String(id)]?.status === 'completed')

  if (completed >= 1) achievements.add('first-bridge')
  if (chapterDone([1, 2, 3, 4])) achievements.add('four-audiences')
  if (chapterDone([5, 6, 7, 8])) achievements.add('formats')
  if (chapterDone([9, 10, 11, 12])) achievements.add('hard-talks')
  if (stars >= BTG_TOTAL_LEVELS * 3) achievements.add('perfect-bridge')

  return [...achievements]
}

export function recordBridgeCompletion(
  progress: BridgeProgress,
  levelId: number,
  stars: 0 | 1 | 2 | 3,
  score: number,
): BridgeProgress {
  if (levelId < 1 || levelId > BTG_TOTAL_LEVELS || stars < 1) return progress

  const game = getBridgeGame(progress)
  const current = getBridgeStoredLevel(progress, levelId)
  const next: BridgeLevelProgress = {
    status: 'completed',
    stars: Math.max(current?.stars ?? 0, stars) as 0 | 1 | 2 | 3,
    bestScore: Math.max(
      current?.bestScore ?? 0,
      Math.max(0, Math.min(100, Math.round(score))),
    ),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? new Date().toISOString(),
  }

  const updated: BridgeProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [BTG_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[BTG_GAME_ID] = {
    ...updated.games[BTG_GAME_ID],
    achievements: collectAchievements(updated),
  }

  return updated
}

export function serializeBridgeProgress(progress: BridgeProgress): string {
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

function parseLevels(raw: unknown): Record<string, BridgeLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, BridgeLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    if (!/^(?:[1-9]|1[0-2])$/.test(key)) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > BTG_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const status = value.status
    if (status !== 'completed' && status !== 'unlocked' && status !== 'locked') {
      throw new Error(`Некорректный статус на уровне ${key}.`)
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

export function parseBridgeProgress(text: string): BridgeProgress {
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
  const rawGame = data.games[BTG_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Bridge the Gap.')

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

  const parsed: BridgeProgress = {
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
      [BTG_GAME_ID]: {
        version: BTG_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  parsed.games[BTG_GAME_ID] = {
    ...parsed.games[BTG_GAME_ID],
    achievements: collectAchievements(parsed),
  }

  return parsed
}

export function mergeBridgeProgress(
  current: BridgeProgress,
  incoming: BridgeProgress,
): BridgeProgress {
  const currentLevels = getBridgeGame(current).levels
  const incomingLevels = getBridgeGame(incoming).levels
  const levels: Record<string, BridgeLevelProgress> = { ...currentLevels }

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
          : 'unlocked',
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
    }
  }

  const merged: BridgeProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [BTG_GAME_ID]: {
        version: BTG_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getBridgeGame(current).achievements,
            ...getBridgeGame(incoming).achievements,
          ]),
        ],
      },
    },
  }

  merged.games[BTG_GAME_ID] = {
    ...merged.games[BTG_GAME_ID],
    achievements: collectAchievements(merged),
  }

  return merged
}

export function loadBridgeProgress(): BridgeProgress {
  if (typeof window === 'undefined') return createBridgeProgress()
  try {
    const raw = window.localStorage.getItem(BTG_STORAGE_KEY)
    if (!raw) return createBridgeProgress()
    return parseBridgeProgress(raw)
  } catch {
    return createBridgeProgress()
  }
}

export function saveBridgeProgress(progress: BridgeProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BTG_STORAGE_KEY, serializeBridgeProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetBridgeProgress(): BridgeProgress {
  const next = createBridgeProgress()
  saveBridgeProgress(next)
  return next
}

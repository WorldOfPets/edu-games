import type {
  ArchGameProgress,
  ArchProgress,
  LevelProgress,
  LevelStatus,
  RunOutcome,
} from './types'
import { ARCH_TOTAL_LEVELS, archipelagoLevels } from './levels'

export const ARCH_STORAGE_KEY = 'skillforge.archipelago.v1'
export const ARCH_GAME_ID = 'archipelago'
export const ARCH_GAME_VERSION = '1.0.0'

const EMPTY_LEVEL: LevelProgress = {
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

const NEUTRAL_OUTCOME: RunOutcome = {
  passed: false,
  stars: 0,
  score: 0,
  timeMs: 0,
  costRatio: 1,
}

export function createArchProgress(): ArchProgress {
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
      [ARCH_GAME_ID]: {
        version: ARCH_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getArchGame(progress: ArchProgress): ArchGameProgress {
  return progress.games[ARCH_GAME_ID]
}

export function getStoredLevel(
  progress: ArchProgress,
  levelId: number,
): LevelProgress | undefined {
  return getArchGame(progress).levels[String(levelId)]
}

export function isArchLevelUnlocked(progress: ArchProgress, levelId: number): boolean {
  if (levelId === 1) return true
  return getStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getArchLevelProgress(
  progress: ArchProgress,
  levelId: number,
): LevelProgress {
  const stored = getStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...EMPTY_LEVEL,
    status: isArchLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getArchCompletedCount(progress: ArchProgress): number {
  return Object.values(getArchGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getArchTotalStars(progress: ArchProgress): number {
  return Object.values(getArchGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getArchNextLevel(progress: ArchProgress): number {
  for (let id = 1; id <= ARCH_TOTAL_LEVELS; id += 1) {
    if (
      isArchLevelUnlocked(progress, id) &&
      getArchLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return ARCH_TOTAL_LEVELS
}

export function getArchChapterCompleted(progress: ArchProgress, chapter: 1 | 2 | 3): number {
  return archipelagoLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getArchLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getArchChapterStars(progress: ArchProgress, chapter: 1 | 2 | 3): number {
  return archipelagoLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getArchLevelProgress(progress, level.id).stars, 0)
}

function addAchievements(progress: ArchProgress, outcome: RunOutcome): string[] {
  const achievements = new Set(getArchGame(progress).achievements)
  const completed = getArchCompletedCount(progress)
  const stars = getArchTotalStars(progress)

  if (completed >= 1) achievements.add('first-landing')
  if (completed >= 4) achievements.add('island-hopper')
  if (completed >= 8) achievements.add('storm-tested')
  if (completed >= ARCH_TOTAL_LEVELS) achievements.add('archipelago-master')
  if (stars >= 24) achievements.add('three-star-fleet')
  if (stars >= ARCH_TOTAL_LEVELS * 3) achievements.add('perfect-archipelago')
  if (outcome.passed && outcome.costRatio <= 0.8) achievements.add('budget-keeper')
  if (getStoredLevel(progress, ARCH_TOTAL_LEVELS)?.status === 'completed') {
    achievements.add('boss-solver')
  }

  return [...achievements]
}

export function recordArchRun(
  progress: ArchProgress,
  levelId: number,
  outcome: RunOutcome,
): ArchProgress {
  const game = getArchGame(progress)
  const current = getStoredLevel(progress, levelId)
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
    timeMs: (current?.timeMs ?? 0) + Math.max(0, outcome.timeMs),
    completedAt: current?.completedAt ?? (outcome.passed ? now : null),
  }

  const updated: ArchProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [ARCH_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[ARCH_GAME_ID] = {
    ...updated.games[ARCH_GAME_ID],
    achievements: addAchievements(updated, outcome),
  }

  return updated
}

export function serializeArchProgress(progress: ArchProgress): string {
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

    const level: LevelProgress = {
      status,
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    }

    if (
      typeof value.timeMs === 'number' &&
      Number.isFinite(value.timeMs) &&
      value.timeMs >= 0
    ) {
      level.timeMs = Math.round(value.timeMs)
    }

    result[key] = level
  }

  return result
}

export function parseArchProgress(text: string): ArchProgress {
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
  const rawGame = data.games[ARCH_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Archipelago.')

  const achievements = Array.isArray(rawGame.achievements)
    ? [
        ...new Set(
          rawGame.achievements.filter(
            (item): item is string =>
              typeof item === 'string' &&
              /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item),
          ),
        ),
      ]
    : []

  const parsed: ArchProgress = {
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
      [ARCH_GAME_ID]: {
        version: ARCH_GAME_VERSION,
        levels: parseLevels(rawGame.levels),
        achievements,
      },
    },
  }

  parsed.games[ARCH_GAME_ID] = {
    ...parsed.games[ARCH_GAME_ID],
    achievements: addAchievements(parsed, NEUTRAL_OUTCOME),
  }

  return parsed
}

export function mergeArchProgress(
  current: ArchProgress,
  incoming: ArchProgress,
): ArchProgress {
  const currentLevels = getArchGame(current).levels
  const incomingLevels = getArchGame(incoming).levels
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
      timeMs: Math.max(previous.timeMs ?? 0, next.timeMs ?? 0),
      completedAt: previous.completedAt ?? next.completedAt ?? null,
    }
  }

  const merged: ArchProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [ARCH_GAME_ID]: {
        version: ARCH_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getArchGame(current).achievements,
            ...getArchGame(incoming).achievements,
          ]),
        ],
      },
    },
  }
  merged.games[ARCH_GAME_ID] = {
    ...merged.games[ARCH_GAME_ID],
    achievements: addAchievements(merged, NEUTRAL_OUTCOME),
  }
  return merged
}

export function loadArchProgress(): ArchProgress {
  if (typeof window === 'undefined') return createArchProgress()
  try {
    const raw = window.localStorage.getItem(ARCH_STORAGE_KEY)
    if (!raw) return createArchProgress()
    return parseArchProgress(raw)
  } catch {
    return createArchProgress()
  }
}

export function saveArchProgress(progress: ArchProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ARCH_STORAGE_KEY, serializeArchProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetArchProgress(): ArchProgress {
  const next = createArchProgress()
  saveArchProgress(next)
  return next
}

export const ARCH_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-landing': 'Первая высадка',
  'island-hopper': 'Между островами',
  'storm-tested': 'Проверен штормом',
  'archipelago-master': 'Хозяин архипелага',
  'three-star-fleet': 'Флот на три звезды',
  'perfect-archipelago': 'Идеальный архипелаг',
  'budget-keeper': 'В рамках сметы',
  'boss-solver': 'Чёрная пятница пережита',
}

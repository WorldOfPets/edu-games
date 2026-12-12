import type {
  CivicGameProgress,
  CivicProgress,
  CivicRunOutcome,
  LevelProgress,
  LevelStatus,
} from './types'
import { CIVIC_TOTAL_LEVELS, CIVIC_TOTAL_STARS, civicLevels } from './levels'

export const CIVIC_STORAGE_KEY = 'skillforge.civic-stack.v1'
export const CIVIC_GAME_ID = 'civic-stack'
export const CIVIC_GAME_VERSION = '1.0.0'

const EMPTY_LEVEL: LevelProgress = {
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

const NEUTRAL_OUTCOME: CivicRunOutcome = {
  passed: false,
  stars: 0,
  score: 0,
  timeMs: 0,
  costRatio: 1,
  peakQueue: 99,
}

export function createCivicProgress(): CivicProgress {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: now,
    player: { alias: 'player', createdAt: now },
    games: {
      [CIVIC_GAME_ID]: {
        version: CIVIC_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getCivicGame(progress: CivicProgress): CivicGameProgress {
  return progress.games[CIVIC_GAME_ID]
}

function getStoredLevel(
  progress: CivicProgress,
  levelId: number,
): LevelProgress | undefined {
  return getCivicGame(progress).levels[String(levelId)]
}

export function isCivicLevelUnlocked(progress: CivicProgress, levelId: number): boolean {
  if (levelId === 1) return true
  if (levelId < 1 || levelId > CIVIC_TOTAL_LEVELS) return false
  return getStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getCivicLevelProgress(
  progress: CivicProgress,
  levelId: number,
): LevelProgress {
  const stored = getStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...EMPTY_LEVEL,
    status: isCivicLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getCivicCompletedCount(progress: CivicProgress): number {
  return Object.values(getCivicGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getCivicTotalStars(progress: CivicProgress): number {
  return Object.values(getCivicGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getCivicNextLevel(progress: CivicProgress): number {
  for (let id = 1; id <= CIVIC_TOTAL_LEVELS; id += 1) {
    if (
      isCivicLevelUnlocked(progress, id) &&
      getCivicLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return CIVIC_TOTAL_LEVELS
}

export function getCivicChapterCompleted(
  progress: CivicProgress,
  chapter: 1 | 2 | 3,
): number {
  return civicLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getCivicLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getCivicChapterStars(
  progress: CivicProgress,
  chapter: 1 | 2 | 3,
): number {
  return civicLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getCivicLevelProgress(progress, level.id).stars, 0)
}

function addAchievements(
  progress: CivicProgress,
  outcome: CivicRunOutcome,
): string[] {
  const achievements = new Set(getCivicGame(progress).achievements)
  const completed = getCivicCompletedCount(progress)
  const stars = getCivicTotalStars(progress)

  if (completed >= 1) achievements.add('first-key')
  if (completed >= 4) achievements.add('chapter-one')
  if (completed >= 8) achievements.add('load-tested')
  if (getStoredLevel(progress, 9)?.status === 'completed') {
    achievements.add('incident-ready')
  }
  if (completed >= CIVIC_TOTAL_LEVELS) achievements.add('city-architect')
  if (stars >= 24) achievements.add('star-grid')
  if (stars >= CIVIC_TOTAL_STARS) achievements.add('perfect-city')
  if (outcome.passed && outcome.costRatio <= 0.8) achievements.add('budget-keeper')
  if (outcome.passed && outcome.peakQueue <= 0) achievements.add('no-queue')
  if (getStoredLevel(progress, CIVIC_TOTAL_LEVELS)?.status === 'completed') {
    achievements.add('boss-solver')
  }

  return [...achievements]
}

export function recordCivicRun(
  progress: CivicProgress,
  levelId: number,
  outcome: CivicRunOutcome,
): CivicProgress {
  if (levelId < 1 || levelId > CIVIC_TOTAL_LEVELS) return progress
  const game = getCivicGame(progress)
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
    timeMs: (current?.timeMs ?? 0) + Math.max(0, Math.round(outcome.timeMs)),
    completedAt: current?.completedAt ?? (outcome.passed ? now : null),
  }

  const updated: CivicProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [CIVIC_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[CIVIC_GAME_ID] = {
    ...updated.games[CIVIC_GAME_ID],
    achievements: addAchievements(updated, outcome),
  }

  return updated
}

export function serializeCivicProgress(progress: CivicProgress): string {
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

export function parseCivicProgress(text: string): CivicProgress {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Файл не является корректным JSON.')
  }

  if (!isRecord(data)) throw new Error('Корень файла должен быть объектом.')
  if (data.schemaVersion !== 1) throw new Error('Неподдерживаемая версия схемы прогресса.')
  if (data.app !== 'skillforge') throw new Error('Это не файл прогресса SkillForge.')
  if (typeof data.exportedAt !== 'string') throw new Error('В файле нет даты экспорта.')
  if (!isRecord(data.player)) throw new Error('В файле нет данных игрока.')
  if (!isRecord(data.games)) throw new Error('В файле нет объекта games.')
  const rawGame = data.games[CIVIC_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Civic Stack.')
  if (typeof rawGame.version !== 'string') {
    throw new Error('В файле нет версии игры.')
  }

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

  const parsed: CivicProgress = {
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
      [CIVIC_GAME_ID]: {
        version: CIVIC_GAME_VERSION,
        levels: parseLevels(rawGame.levels),
        achievements,
      },
    },
  }

  parsed.games[CIVIC_GAME_ID] = {
    ...parsed.games[CIVIC_GAME_ID],
    achievements: addAchievements(parsed, NEUTRAL_OUTCOME),
  }

  return parsed
}

export function mergeCivicProgress(
  current: CivicProgress,
  incoming: CivicProgress,
): CivicProgress {
  const currentLevels = getCivicGame(current).levels
  const incomingLevels = getCivicGame(incoming).levels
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

  const merged: CivicProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [CIVIC_GAME_ID]: {
        version: CIVIC_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getCivicGame(current).achievements,
            ...getCivicGame(incoming).achievements,
          ]),
        ],
      },
    },
  }
  merged.games[CIVIC_GAME_ID] = {
    ...merged.games[CIVIC_GAME_ID],
    achievements: addAchievements(merged, NEUTRAL_OUTCOME),
  }
  return merged
}

export function loadCivicProgress(): CivicProgress {
  if (typeof window === 'undefined') return createCivicProgress()
  try {
    const raw = window.localStorage.getItem(CIVIC_STORAGE_KEY)
    if (!raw) return createCivicProgress()
    return parseCivicProgress(raw)
  } catch {
    return createCivicProgress()
  }
}

export function saveCivicProgress(progress: CivicProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CIVIC_STORAGE_KEY, serializeCivicProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetCivicProgress(): CivicProgress {
  const next = createCivicProgress()
  saveCivicProgress(next)
  return next
}

export const CIVIC_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-key': 'Первый ключ',
  'chapter-one': 'Первый контур',
  'load-tested': 'Проверен нагрузкой',
  'incident-ready': 'Готов к инциденту',
  'city-architect': 'Архитектор города',
  'star-grid': 'Сетка на 24 звезды',
  'perfect-city': 'Идеальный город',
  'budget-keeper': 'В рамках сметы',
  'no-queue': 'Без очереди',
  'boss-solver': 'Город без сервисов поднят',
}

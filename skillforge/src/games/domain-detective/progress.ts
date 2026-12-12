import type {
  DomainGameProgress,
  DomainProgress,
  LevelProgress,
  LevelStatus,
  RunOutcome,
} from './types'
import { domainDetectiveLevels, DOMAIN_DETECTIVE_TOTAL_LEVELS } from './levels'

export const DOMAIN_DETECTIVE_STORAGE_KEY = 'skillforge.domain-detective.v1'
export const DOMAIN_DETECTIVE_GAME_ID = 'domain-detective'
export const DOMAIN_DETECTIVE_GAME_VERSION = '1.0.0'

const EMPTY_LEVEL: LevelProgress = {
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

export const DOMAIN_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-case': 'Первое дело',
  'ring-breaker': 'Кольцо раскрыто',
  'structuring': 'Порог замечен',
  'churn-cohort': 'Когорта оттока',
  'watchlist-guard': 'Список без ошибок',
  'clean-case': 'Ни одного ложного следа',
  'sharp-eye': 'Точный глаз',
  'audit-ready': 'Готов к аудиту',
  'perfect-dossier': 'Идеальное досье',
}

export function createDomainProgress(): DomainProgress {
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
      [DOMAIN_DETECTIVE_GAME_ID]: {
        version: DOMAIN_DETECTIVE_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getDomainGame(progress: DomainProgress): DomainGameProgress {
  return progress.games[DOMAIN_DETECTIVE_GAME_ID]
}

export function getDomainStoredLevel(
  progress: DomainProgress,
  levelId: number,
): LevelProgress | undefined {
  return getDomainGame(progress).levels[String(levelId)]
}

export function isDomainLevelUnlocked(progress: DomainProgress, levelId: number): boolean {
  if (levelId < 1 || levelId > DOMAIN_DETECTIVE_TOTAL_LEVELS) return false
  if (levelId === 1) return true
  return getDomainStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getDomainLevelProgress(
  progress: DomainProgress,
  levelId: number,
): LevelProgress {
  const stored = getDomainStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...EMPTY_LEVEL,
    status: isDomainLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getDomainCompletedCount(progress: DomainProgress): number {
  return Object.values(getDomainGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getDomainTotalStars(progress: DomainProgress): number {
  return Object.values(getDomainGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getDomainNextLevel(progress: DomainProgress): number {
  for (let id = 1; id <= DOMAIN_DETECTIVE_TOTAL_LEVELS; id += 1) {
    if (
      isDomainLevelUnlocked(progress, id) &&
      getDomainLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return DOMAIN_DETECTIVE_TOTAL_LEVELS
}

export function getDomainChapterCompleted(
  progress: DomainProgress,
  chapter: 1 | 2 | 3,
): number {
  return domainDetectiveLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getDomainLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getDomainChapterStars(
  progress: DomainProgress,
  chapter: 1 | 2 | 3,
): number {
  return domainDetectiveLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getDomainLevelProgress(progress, level.id).stars, 0)
}

function addAchievements(progress: DomainProgress): string[] {
  const achievements = new Set(getDomainGame(progress).achievements)
  const completed = getDomainCompletedCount(progress)
  const stars = getDomainTotalStars(progress)
  const level = (id: number) => getDomainStoredLevel(progress, id)

  if (completed >= 1) achievements.add('first-case')
  if (level(2)?.status === 'completed') achievements.add('ring-breaker')
  if (level(3)?.status === 'completed') achievements.add('structuring')
  if (getDomainChapterCompleted(progress, 2) === 4) achievements.add('churn-cohort')
  if (level(9)?.status === 'completed') achievements.add('watchlist-guard')
  if (Object.values(getDomainGame(progress).levels).some((item) => item.stars === 3)) {
    achievements.add('clean-case')
  }
  if (stars >= 24) achievements.add('sharp-eye')
  if (level(12)?.status === 'completed') achievements.add('audit-ready')
  if (stars >= DOMAIN_DETECTIVE_TOTAL_LEVELS * 3) achievements.add('perfect-dossier')

  return [...achievements]
}

export function recordDomainRun(
  progress: DomainProgress,
  levelId: number,
  outcome: RunOutcome,
): DomainProgress {
  if (levelId < 1 || levelId > DOMAIN_DETECTIVE_TOTAL_LEVELS) return progress
  const game = getDomainGame(progress)
  const current = getDomainStoredLevel(progress, levelId)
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

  const updated: DomainProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [DOMAIN_DETECTIVE_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[DOMAIN_DETECTIVE_GAME_ID] = {
    ...updated.games[DOMAIN_DETECTIVE_GAME_ID],
    achievements: addAchievements(updated),
  }

  return updated
}

export function serializeDomainProgress(progress: DomainProgress): string {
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
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > DOMAIN_DETECTIVE_TOTAL_LEVELS) {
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

    const stars = value.stars ?? 0
    const bestScore = value.bestScore ?? 0
    const attempts = value.attempts ?? 0
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 0 || stars > 3) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }
    if (
      typeof bestScore !== 'number' ||
      !Number.isInteger(bestScore) ||
      bestScore < 0 ||
      bestScore > 100
    ) {
      throw new Error(`Некорректный score на уровне ${key}.`)
    }
    if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные attempts на уровне ${key}.`)
    }
    if (value.completedAt !== undefined && value.completedAt !== null && typeof value.completedAt !== 'string') {
      throw new Error(`Некорректная дата завершения на уровне ${key}.`)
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

export function parseDomainProgress(text: string): DomainProgress {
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
  const rawGame = data.games[DOMAIN_DETECTIVE_GAME_ID]
  if (!isRecord(rawGame)) {
    throw new Error('В файле нет прогресса Domain Detective.')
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
      [DOMAIN_DETECTIVE_GAME_ID]: {
        version: DOMAIN_DETECTIVE_GAME_VERSION,
        levels: parseLevels(rawGame.levels),
        achievements,
      },
    },
  }
}

export function mergeDomainProgress(
  current: DomainProgress,
  incoming: DomainProgress,
): DomainProgress {
  const currentLevels = getDomainGame(current).levels
  const incomingLevels = getDomainGame(incoming).levels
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
      completedAt:
        [previous.completedAt, next.completedAt]
          .filter((value): value is string => typeof value === 'string')
          .sort()[0] ?? null,
    }
  }

  const merged: DomainProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [DOMAIN_DETECTIVE_GAME_ID]: {
        version: DOMAIN_DETECTIVE_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getDomainGame(current).achievements,
            ...getDomainGame(incoming).achievements,
          ]),
        ],
      },
    },
  }
  merged.games[DOMAIN_DETECTIVE_GAME_ID] = {
    ...merged.games[DOMAIN_DETECTIVE_GAME_ID],
    achievements: addAchievements(merged),
  }
  return merged
}

export function loadDomainProgress(): DomainProgress {
  if (typeof window === 'undefined') return createDomainProgress()
  try {
    const raw = window.localStorage.getItem(DOMAIN_DETECTIVE_STORAGE_KEY)
    if (!raw) return createDomainProgress()
    return parseDomainProgress(raw)
  } catch {
    return createDomainProgress()
  }
}

export function saveDomainProgress(progress: DomainProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      DOMAIN_DETECTIVE_STORAGE_KEY,
      serializeDomainProgress(progress),
    )
  } catch {
    // The game remains playable without storage.
  }
}

export function resetDomainProgress(): DomainProgress {
  const next = createDomainProgress()
  saveDomainProgress(next)
  return next
}

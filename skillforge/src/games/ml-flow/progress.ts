import type {
  LevelProgress,
  LevelStatus,
  MlFlowGameProgress,
  MlFlowProgress,
  RunOutcome,
} from './types'
import { ML_FLOW_TOTAL_LEVELS, mlFlowLevels } from './levels'

export const ML_FLOW_STORAGE_KEY = 'skillforge.ml-flow.v1'
export const ML_FLOW_GAME_ID = 'ml-flow'
export const ML_FLOW_GAME_VERSION = '1.0.0'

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
  costRatio: 1,
}

export function createMlFlowProgress(): MlFlowProgress {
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
      [ML_FLOW_GAME_ID]: {
        version: ML_FLOW_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getMlFlowGame(progress: MlFlowProgress): MlFlowGameProgress {
  return progress.games[ML_FLOW_GAME_ID]
}

export function getMlFlowStoredLevel(
  progress: MlFlowProgress,
  levelId: number,
): LevelProgress | undefined {
  return getMlFlowGame(progress).levels[String(levelId)]
}

export function isMlFlowLevelUnlocked(progress: MlFlowProgress, levelId: number): boolean {
  if (levelId === 1) return true
  return getMlFlowStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getMlFlowLevelProgress(
  progress: MlFlowProgress,
  levelId: number,
): LevelProgress {
  const stored = getMlFlowStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...EMPTY_LEVEL,
    status: isMlFlowLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getMlFlowCompletedCount(progress: MlFlowProgress): number {
  return Object.values(getMlFlowGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getMlFlowTotalStars(progress: MlFlowProgress): number {
  return Object.values(getMlFlowGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getMlFlowNextLevel(progress: MlFlowProgress): number {
  for (let id = 1; id <= ML_FLOW_TOTAL_LEVELS; id += 1) {
    if (
      isMlFlowLevelUnlocked(progress, id) &&
      getMlFlowLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return ML_FLOW_TOTAL_LEVELS
}

export function getMlFlowChapterCompleted(
  progress: MlFlowProgress,
  chapter: 1 | 2 | 3,
): number {
  return mlFlowLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getMlFlowLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getMlFlowChapterStars(
  progress: MlFlowProgress,
  chapter: 1 | 2 | 3,
): number {
  return mlFlowLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getMlFlowLevelProgress(progress, level.id).stars, 0)
}

function addAchievements(progress: MlFlowProgress, outcome: RunOutcome): string[] {
  const achievements = new Set(getMlFlowGame(progress).achievements)
  const completed = getMlFlowCompletedCount(progress)
  const stars = getMlFlowTotalStars(progress)

  if (completed >= 1) achievements.add('first-pipeline')
  if (getMlFlowChapterCompleted(progress, 1) === 4) achievements.add('data-hygiene')
  if (getMlFlowChapterCompleted(progress, 2) === 4) achievements.add('model-tuner')
  if (getMlFlowChapterCompleted(progress, 3) === 4) achievements.add('prod-ready')
  if (completed >= ML_FLOW_TOTAL_LEVELS) achievements.add('boss-solver')
  if (stars >= 24) achievements.add('three-star-pipeline')
  if (stars >= ML_FLOW_TOTAL_LEVELS * 3) achievements.add('perfect-flow')
  if (outcome.passed && outcome.costRatio <= 0.75) achievements.add('budget-keeper')
  if (getMlFlowStoredLevel(progress, 2)?.status === 'completed') {
    achievements.add('leak-hunter')
  }
  if (getMlFlowStoredLevel(progress, 9)?.status === 'completed') {
    achievements.add('drift-ready')
  }

  return [...achievements]
}

export function recordMlFlowRun(
  progress: MlFlowProgress,
  levelId: number,
  outcome: RunOutcome,
): MlFlowProgress {
  const game = getMlFlowGame(progress)
  const current = getMlFlowStoredLevel(progress, levelId)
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

  const updated: MlFlowProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [ML_FLOW_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[ML_FLOW_GAME_ID] = {
    ...updated.games[ML_FLOW_GAME_ID],
    achievements: addAchievements(updated, outcome),
  }

  return updated
}

export function serializeMlFlowProgress(progress: MlFlowProgress): string {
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
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > ML_FLOW_TOTAL_LEVELS) {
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

export function parseMlFlowProgress(text: string): MlFlowProgress {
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
  const rawGame = data.games[ML_FLOW_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса ML Flow.')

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
      [ML_FLOW_GAME_ID]: {
        version: ML_FLOW_GAME_VERSION,
        levels: parseLevels(rawGame.levels),
        achievements,
      },
    },
  }
}

export function mergeMlFlowProgress(
  current: MlFlowProgress,
  incoming: MlFlowProgress,
): MlFlowProgress {
  const currentLevels = getMlFlowGame(current).levels
  const incomingLevels = getMlFlowGame(incoming).levels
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

  const merged: MlFlowProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [ML_FLOW_GAME_ID]: {
        version: ML_FLOW_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getMlFlowGame(current).achievements,
            ...getMlFlowGame(incoming).achievements,
          ]),
        ],
      },
    },
  }
  merged.games[ML_FLOW_GAME_ID] = {
    ...merged.games[ML_FLOW_GAME_ID],
    achievements: addAchievements(merged, NEUTRAL_OUTCOME),
  }
  return merged
}

export function loadMlFlowProgress(): MlFlowProgress {
  if (typeof window === 'undefined') return createMlFlowProgress()
  try {
    const raw = window.localStorage.getItem(ML_FLOW_STORAGE_KEY)
    if (!raw) return createMlFlowProgress()
    return parseMlFlowProgress(raw)
  } catch {
    return createMlFlowProgress()
  }
}

export function saveMlFlowProgress(progress: MlFlowProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ML_FLOW_STORAGE_KEY, serializeMlFlowProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetMlFlowProgress(): MlFlowProgress {
  const next = createMlFlowProgress()
  saveMlFlowProgress(next)
  return next
}

export const ML_FLOW_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-pipeline': 'Первый пайплайн',
  'data-hygiene': 'Чистые данные',
  'model-tuner': 'Модель настроена',
  'prod-ready': 'Готово к проду',
  'boss-solver': 'Скор запущен',
  'leak-hunter': 'Охотник за утечками',
  'drift-ready': 'Дрифт под контролем',
  'budget-keeper': 'В рамках сметы',
  'three-star-pipeline': 'Пайплайн на три звезды',
  'perfect-flow': 'Идеальный ML Flow',
}

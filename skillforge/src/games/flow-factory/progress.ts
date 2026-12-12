import type {
  FlowGameProgress,
  FlowProgress,
  LevelProgress,
  LevelStatus,
  RunOutcome,
} from './types'
import { FF_TOTAL_LEVELS, flowFactoryLevels } from './levels'

export const FLOW_STORAGE_KEY = 'skillforge.flow-factory.v1'
export const FLOW_GAME_ID = 'flow-factory'
export const FLOW_GAME_VERSION = '1.0.0'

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
  eventLoss: 0,
}

export function createFlowProgress(): FlowProgress {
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
      [FLOW_GAME_ID]: {
        version: FLOW_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getFlowGame(progress: FlowProgress): FlowGameProgress {
  return progress.games[FLOW_GAME_ID]
}

export function getStoredFlowLevel(
  progress: FlowProgress,
  levelId: number,
): LevelProgress | undefined {
  return getFlowGame(progress).levels[String(levelId)]
}

export function isFlowLevelUnlocked(progress: FlowProgress, levelId: number): boolean {
  if (levelId === 1) return true
  return getStoredFlowLevel(progress, levelId - 1)?.status === 'completed'
}

export function getFlowLevelProgress(
  progress: FlowProgress,
  levelId: number,
): LevelProgress {
  const stored = getStoredFlowLevel(progress, levelId)
  if (stored) return stored
  return {
    ...EMPTY_LEVEL,
    status: isFlowLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getFlowCompletedCount(progress: FlowProgress): number {
  return Object.values(getFlowGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getFlowTotalStars(progress: FlowProgress): number {
  return Object.values(getFlowGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getFlowNextLevel(progress: FlowProgress): number {
  for (let id = 1; id <= FF_TOTAL_LEVELS; id += 1) {
    if (
      isFlowLevelUnlocked(progress, id) &&
      getFlowLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return FF_TOTAL_LEVELS
}

export function getFlowChapterCompleted(
  progress: FlowProgress,
  chapter: 1 | 2 | 3,
): number {
  return flowFactoryLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getFlowLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getFlowChapterStars(
  progress: FlowProgress,
  chapter: 1 | 2 | 3,
): number {
  return flowFactoryLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getFlowLevelProgress(progress, level.id).stars, 0)
}

function addAchievements(progress: FlowProgress, outcome: RunOutcome): string[] {
  const achievements = new Set(getFlowGame(progress).achievements)
  const completed = getFlowCompletedCount(progress)
  const stars = getFlowTotalStars(progress)

  if (completed >= 1) achievements.add('first-shift')
  if (completed >= 4) achievements.add('line-runner')
  if (completed >= 8) achievements.add('bottleneck-hunter')
  if (completed >= FF_TOTAL_LEVELS) achievements.add('factory-master')
  if (stars >= 24) achievements.add('three-star-line')
  if (stars >= FF_TOTAL_LEVELS * 3) achievements.add('perfect-factory')
  if (outcome.passed && outcome.costRatio <= 0.9) achievements.add('lean-line')
  if (outcome.passed && outcome.eventLoss <= 1) achievements.add('no-stops')
  if (getStoredFlowLevel(progress, FF_TOTAL_LEVELS)?.status === 'completed') {
    achievements.add('mega-shift')
  }

  return [...achievements]
}

export function recordFlowRun(
  progress: FlowProgress,
  levelId: number,
  outcome: RunOutcome,
): FlowProgress {
  const game = getFlowGame(progress)
  const current = getStoredFlowLevel(progress, levelId)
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

  const updated: FlowProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [FLOW_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[FLOW_GAME_ID] = {
    ...updated.games[FLOW_GAME_ID],
    achievements: addAchievements(updated, outcome),
  }

  return updated
}

export function serializeFlowProgress(progress: FlowProgress): string {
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

export function parseFlowProgress(text: string): FlowProgress {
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
  const rawGame = data.games[FLOW_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Flow Factory.')

  const achievements = Array.isArray(rawGame.achievements)
    ? [
        ...new Set(
          rawGame.achievements.filter(
            (item): item is string => typeof item === 'string' && item.length > 0,
          ),
        ),
      ]
    : []

  const parsed: FlowProgress = {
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
      [FLOW_GAME_ID]: {
        version: FLOW_GAME_VERSION,
        levels: parseLevels(rawGame.levels),
        achievements,
      },
    },
  }

  parsed.games[FLOW_GAME_ID] = {
    ...parsed.games[FLOW_GAME_ID],
    achievements: addAchievements(parsed, NEUTRAL_OUTCOME),
  }

  return parsed
}

export function mergeFlowProgress(
  current: FlowProgress,
  incoming: FlowProgress,
): FlowProgress {
  const currentLevels = getFlowGame(current).levels
  const incomingLevels = getFlowGame(incoming).levels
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

  const merged: FlowProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [FLOW_GAME_ID]: {
        version: FLOW_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getFlowGame(current).achievements,
            ...getFlowGame(incoming).achievements,
          ]),
        ],
      },
    },
  }
  merged.games[FLOW_GAME_ID] = {
    ...merged.games[FLOW_GAME_ID],
    achievements: addAchievements(merged, NEUTRAL_OUTCOME),
  }
  return merged
}

export function loadFlowProgress(): FlowProgress {
  if (typeof window === 'undefined') return createFlowProgress()
  try {
    const raw = window.localStorage.getItem(FLOW_STORAGE_KEY)
    if (!raw) return createFlowProgress()
    return parseFlowProgress(raw)
  } catch {
    return createFlowProgress()
  }
}

export function saveFlowProgress(progress: FlowProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(FLOW_STORAGE_KEY, serializeFlowProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetFlowProgress(): FlowProgress {
  const next = createFlowProgress()
  saveFlowProgress(next)
  return next
}

export const FLOW_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-shift': 'Первая смена',
  'line-runner': 'Четыре линии',
  'bottleneck-hunter': 'Охотник за узкими местами',
  'factory-master': 'Хозяин мегафабрики',
  'three-star-line': 'Линия на три звезды',
  'perfect-factory': 'Идеальная фабрика',
  'lean-line': 'Бережливая смена',
  'no-stops': 'Смена без простоев',
  'mega-shift': 'Мегафабрика запущена',
}

import type {
  Achievement,
  LevelProgress,
  LogicGameProgress,
  LogicProgress,
} from './types'
import { LOGIC_TOTAL_LEVELS } from './levels'

export const LOGIC_STORAGE_KEY = 'skillforge.logic-gate-lab.v1'
export const LOGIC_GAME_ID = 'logic-gate-lab'
export const LOGIC_GAME_VERSION = '1.0.0'
export const LOGIC_MAX_STARS = LOGIC_TOTAL_LEVELS * 3

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-light', label: 'Первый сигнал', description: 'Собери и проверь первую схему.' },
  { id: 'nand-whisperer', label: 'Шёпот NAND', description: 'Возьми три звезды на первом опыте.' },
  { id: 'half-adder', label: 'Полусумматор', description: 'Пройди четвёртый опыт.' },
  { id: 'full-adder', label: 'Полный сумматор', description: 'Пройди пятый опыт.' },
  { id: 'memory', label: 'Память', description: 'Пройди опыт с чтением RAM.' },
  { id: 'decoder', label: 'Дешифратор', description: 'Пройди девятый опыт.' },
  { id: 'alu', label: 'АЛУ', description: 'Пройди одиннадцатый опыт.' },
  { id: 'processor', label: 'Мини-процессор', description: 'Собери финальную машину.' },
  { id: 'efficient', label: 'Экономный монтаж', description: 'Собери 8 схем не больше чем за par.' },
  { id: 'perfect', label: 'Идеальный монтаж', description: 'Собери все 36 звёзд.' },
]

const ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map((achievement) => achievement.id))

function emptyLevel(): LevelProgress {
  return {
    status: 'locked',
    stars: 0,
    bestScore: 0,
    bestGates: null,
    attempts: 0,
    completedAt: null,
  }
}

export function createLogicProgress(): LogicProgress {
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
      [LOGIC_GAME_ID]: {
        version: LOGIC_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getLogicGame(progress: LogicProgress): LogicGameProgress {
  return progress.games[LOGIC_GAME_ID]
}

export function getStoredLevel(
  progress: LogicProgress,
  levelId: number,
): LevelProgress | undefined {
  return getLogicGame(progress).levels[String(levelId)]
}

export function isLogicLevelUnlocked(progress: LogicProgress, levelId: number): boolean {
  if (levelId < 1 || levelId > LOGIC_TOTAL_LEVELS) return false
  if (levelId === 1) return true
  return getStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getLogicLevelProgress(
  progress: LogicProgress,
  levelId: number,
): LevelProgress {
  const stored = getStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isLogicLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getLogicCompletedCount(progress: LogicProgress): number {
  return Object.values(getLogicGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getLogicTotalStars(progress: LogicProgress): number {
  return Object.values(getLogicGame(progress).levels).reduce(
    (sum, level) => sum + level.stars,
    0,
  )
}

export function getLogicNextLevel(progress: LogicProgress): number {
  for (let id = 1; id <= LOGIC_TOTAL_LEVELS; id += 1) {
    if (
      isLogicLevelUnlocked(progress, id) &&
      getLogicLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return LOGIC_TOTAL_LEVELS
}

export function getLogicChapterCompleted(
  progress: LogicProgress,
  chapter: 1 | 2 | 3,
): number {
  const start = (chapter - 1) * 4 + 1
  const end = start + 3
  let completed = 0
  for (let id = start; id <= end; id += 1) {
    if (getLogicLevelProgress(progress, id).status === 'completed') completed += 1
  }
  return completed
}

export function getLogicChapterStars(
  progress: LogicProgress,
  chapter: 1 | 2 | 3,
): number {
  const start = (chapter - 1) * 4 + 1
  const end = start + 3
  let stars = 0
  for (let id = start; id <= end; id += 1) {
    stars += getLogicLevelProgress(progress, id).stars
  }
  return stars
}

function computeAchievements(progress: LogicProgress): string[] {
  const unlocked = new Set<string>()
  const completed = getLogicCompletedCount(progress)
  const stars = getLogicTotalStars(progress)
  const completedIds = new Set(
    Object.entries(getLogicGame(progress).levels)
      .filter(([, level]) => level.status === 'completed')
      .map(([id]) => Number(id)),
  )
  const perfectLevels = Object.values(getLogicGame(progress).levels).filter(
    (level) => level.stars === 3,
  ).length

  if (completed >= 1) unlocked.add('first-light')
  if (getLogicLevelProgress(progress, 1).stars === 3) unlocked.add('nand-whisperer')
  if (completedIds.has(4)) unlocked.add('half-adder')
  if (completedIds.has(5)) unlocked.add('full-adder')
  if (completedIds.has(8)) unlocked.add('memory')
  if (completedIds.has(9)) unlocked.add('decoder')
  if (completedIds.has(11)) unlocked.add('alu')
  if (completedIds.has(12)) unlocked.add('processor')
  if (perfectLevels >= 8) unlocked.add('efficient')
  if (stars >= LOGIC_MAX_STARS) unlocked.add('perfect')

  return ACHIEVEMENTS.filter((achievement) => unlocked.has(achievement.id)).map(
    (achievement) => achievement.id,
  )
}

export function getAchievement(achievementId: string): Achievement | undefined {
  return ACHIEVEMENTS.find((achievement) => achievement.id === achievementId)
}

export function recordLogicCompletion(
  progress: LogicProgress,
  levelId: number,
  stars: 0 | 1 | 2 | 3,
  score: number,
  gates: number,
): LogicProgress {
  const game = getLogicGame(progress)
  const current = getStoredLevel(progress, levelId)
  const next: LevelProgress = {
    status: 'completed',
    stars: Math.max(current?.stars ?? 0, stars) as 0 | 1 | 2 | 3,
    bestScore: Math.max(current?.bestScore ?? 0, Math.max(0, Math.min(100, score))),
    bestGates:
      current?.bestGates === null || current?.bestGates === undefined
        ? Math.max(0, gates)
        : Math.min(current.bestGates, Math.max(0, gates)),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? new Date().toISOString(),
  }

  const updated: LogicProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [LOGIC_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[LOGIC_GAME_ID] = {
    ...updated.games[LOGIC_GAME_ID],
    achievements: [
      ...new Set([
        ...getLogicGame(updated).achievements,
        ...computeAchievements(updated),
      ]),
    ].filter((id) => ACHIEVEMENT_IDS.has(id)),
  }

  return updated
}

export function serializeLogicProgress(progress: LogicProgress): string {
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
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > LOGIC_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const status = value.status
    if (status !== 'locked' && status !== 'unlocked' && status !== 'completed') {
      throw new Error(`Некорректный статус уровня ${key}.`)
    }

    const stars = value.stars
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 0 || stars > 3) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }

    const bestScore = value.bestScore
    if (
      typeof bestScore !== 'number' ||
      !Number.isInteger(bestScore) ||
      bestScore < 0 ||
      bestScore > 100
    ) {
      throw new Error(`Некорректный score на уровне ${key}.`)
    }

    let bestGates: number | null = null
    if (value.bestGates !== null && value.bestGates !== undefined) {
      const rawGates = value.bestGates
      if (
        typeof rawGates !== 'number' ||
        !Number.isInteger(rawGates) ||
        rawGates < 0 ||
        rawGates > 20
      ) {
        throw new Error(`Некорректное число вентилей на уровне ${key}.`)
      }
      bestGates = rawGates
    }

    const attempts = value.attempts
    if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные attempts на уровне ${key}.`)
    }

    const completedAt = value.completedAt
    if (completedAt !== null && completedAt !== undefined && typeof completedAt !== 'string') {
      throw new Error(`Некорректная дата на уровне ${key}.`)
    }

    result[key] = {
      status,
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      bestGates,
      attempts,
      completedAt: typeof completedAt === 'string' ? completedAt : null,
    }
  }

  return result
}

export function parseLogicProgress(text: string): LogicProgress {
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

  const rawGame = data.games[LOGIC_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Logic Gate Lab.')

  const levels = parseLevels(rawGame.levels)
  const achievements = Array.isArray(rawGame.achievements)
    ? rawGame.achievements.filter(
        (item): item is string => typeof item === 'string' && ACHIEVEMENT_IDS.has(item),
      )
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
      [LOGIC_GAME_ID]: {
        version: LOGIC_GAME_VERSION,
        levels,
        achievements: [...new Set(achievements)],
      },
    },
  }
}

export function mergeLogicProgress(
  current: LogicProgress,
  incoming: LogicProgress,
): LogicProgress {
  const currentLevels = getLogicGame(current).levels
  const incomingLevels = getLogicGame(incoming).levels
  const levels: Record<string, LevelProgress> = { ...currentLevels }

  for (const [key, next] of Object.entries(incomingLevels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = next
      continue
    }
    const prevGates = prev.bestGates
    const nextGates = next.bestGates
    levels[key] = {
      status:
        prev.status === 'completed' || next.status === 'completed'
          ? 'completed'
          : 'unlocked',
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      bestGates:
        prevGates === null
          ? nextGates
          : nextGates === null
            ? prevGates
            : Math.min(prevGates, nextGates),
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
    }
  }

  const merged: LogicProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [LOGIC_GAME_ID]: {
        version: LOGIC_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getLogicGame(current).achievements,
            ...getLogicGame(incoming).achievements,
          ]),
        ].filter((id) => ACHIEVEMENT_IDS.has(id)),
      },
    },
  }

  merged.games[LOGIC_GAME_ID] = {
    ...merged.games[LOGIC_GAME_ID],
    achievements: [
      ...new Set([
        ...getLogicGame(merged).achievements,
        ...computeAchievements(merged),
      ]),
    ].filter((id) => ACHIEVEMENT_IDS.has(id)),
  }

  return merged
}

export function loadLogicProgress(): LogicProgress {
  if (typeof window === 'undefined') return createLogicProgress()
  try {
    const raw = window.localStorage.getItem(LOGIC_STORAGE_KEY)
    if (!raw) return createLogicProgress()
    return parseLogicProgress(raw)
  } catch {
    return createLogicProgress()
  }
}

export function saveLogicProgress(progress: LogicProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOGIC_STORAGE_KEY, serializeLogicProgress(progress))
  } catch {
    // Storage can be unavailable; the game still works for this session.
  }
}

export function resetLogicProgress(): LogicProgress {
  const next = createLogicProgress()
  saveLogicProgress(next)
  return next
}

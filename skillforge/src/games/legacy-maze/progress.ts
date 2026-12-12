import { outcomeForStars } from './engine'
import {
  LEGACY_TOTAL_LEVELS,
  LEGACY_TOTAL_STARS,
  legacyLevels,
} from './levels'
import type {
  Chapter,
  LegacyGameProgress,
  LegacyProgress,
  LevelProgress,
  LevelResult,
} from './types'

export const LM_STORAGE_KEY = 'skillforge.legacy-maze.v1'
export const LM_GAME_ID = 'legacy-maze'
export const LM_GAME_VERSION = '1.0.0'

export const LM_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-cutover': 'Первый перенос',
  'audit-closed': 'Аудит закрыт',
  'migration-closed': 'Миграция закрыта',
  'compliance-closed': 'Соответствие закрыто',
  'full-maze': 'Весь лабиринт',
  'clean-cutover': 'Чистый переезд',
  'data-guard': 'Хранитель данных',
  'commission-ready': 'Госкомиссия: три звезды',
  'perfect-maze': 'Идеальный лабиринт',
}

const OUTCOMES: NonNullable<LevelProgress['state']>['outcome'][] = [
  'stable',
  'contained',
  'fragile',
  'failed',
]

function emptyLevel(): LevelProgress {
  return {
    status: 'locked',
    stars: 0,
    bestScore: 0,
    attempts: 0,
    completedAt: null,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isIntegerInRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max
}

export function createLegacyProgress(): LegacyProgress {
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
      [LM_GAME_ID]: {
        version: LM_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getLegacyGame(progress: LegacyProgress): LegacyGameProgress {
  return progress.games[LM_GAME_ID]
}

export function getLegacyStoredLevel(
  progress: LegacyProgress,
  levelId: number,
): LevelProgress | undefined {
  return getLegacyGame(progress).levels[String(levelId)]
}

export function getLegacyStoredLevels(progress: LegacyProgress): LevelProgress[] {
  return Object.values(getLegacyGame(progress).levels)
}

export function isLegacyLevelUnlocked(progress: LegacyProgress, levelId: number): boolean {
  if (levelId <= 1) return true
  if (getLegacyStoredLevel(progress, levelId)?.status === 'completed') return true
  return getLegacyStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getLegacyLevelProgress(
  progress: LegacyProgress,
  levelId: number,
): LevelProgress {
  const stored = getLegacyStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isLegacyLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getLegacyCompletedCount(progress: LegacyProgress): number {
  return getLegacyStoredLevels(progress).filter((level) => level.status === 'completed')
    .length
}

export function getLegacyTotalStars(progress: LegacyProgress): number {
  return getLegacyStoredLevels(progress).reduce((sum, level) => sum + level.stars, 0)
}

export function getLegacyNextLevel(progress: LegacyProgress): number {
  for (let id = 1; id <= LEGACY_TOTAL_LEVELS; id += 1) {
    if (isLegacyLevelUnlocked(progress, id) && getLegacyLevelProgress(progress, id).status !== 'completed') {
      return id
    }
  }
  return LEGACY_TOTAL_LEVELS
}

export function getLegacyChapterCompleted(
  progress: LegacyProgress,
  chapter: Chapter,
): number {
  return legacyLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getLegacyLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getLegacyChapterStars(progress: LegacyProgress, chapter: Chapter): number {
  return legacyLevels
    .filter((level) => level.chapter === chapter)
    .reduce((sum, level) => sum + getLegacyLevelProgress(progress, level.id).stars, 0)
}

function collectAchievements(progress: LegacyProgress): string[] {
  const game = getLegacyGame(progress)
  const achievements = new Set(game.achievements)
  const levels = game.levels
  const completed = getLegacyCompletedCount(progress)
  const stars = getLegacyTotalStars(progress)
  const all = (ids: number[]) =>
    ids.every((id) => levels[String(id)]?.status === 'completed')

  if (completed >= 1) achievements.add('first-cutover')
  if (all([1, 2, 3, 4])) achievements.add('audit-closed')
  if (all([5, 6, 7, 8])) achievements.add('migration-closed')
  if (all([9, 10, 11, 12])) achievements.add('compliance-closed')
  if (completed >= LEGACY_TOTAL_LEVELS) achievements.add('full-maze')
  if (getLegacyStoredLevels(progress).some((level) => level.bestScore >= 90)) {
    achievements.add('clean-cutover')
  }
  if (getLegacyStoredLevels(progress).some((level) => (level.state?.compliance ?? 0) >= 60)) {
    achievements.add('data-guard')
  }
  if ((levels['12']?.stars ?? 0) >= 3) achievements.add('commission-ready')
  if (stars >= LEGACY_TOTAL_STARS) achievements.add('perfect-maze')

  return [...achievements]
}

export function recordLegacyAttempt(
  progress: LegacyProgress,
  levelId: number,
  result: LevelResult,
  now: string = new Date().toISOString(),
): LegacyProgress {
  if (!isIntegerInRange(levelId, 1, LEGACY_TOTAL_LEVELS)) return progress
  const game = getLegacyGame(progress)
  const current = getLegacyStoredLevel(progress, levelId)
  const nextStars = Math.max(current?.stars ?? 0, result.stars) as 0 | 1 | 2 | 3
  const completed = nextStars > 0 || current?.status === 'completed'
  const isBest = result.score >= (current?.bestScore ?? -1)
  const nextOutcome = outcomeForStars(result.stars)
  const bestOutcome = isBest
    ? nextOutcome
    : (current?.state?.outcome ?? nextOutcome)

  const nextLevel: LevelProgress = {
    status: completed ? 'completed' : 'unlocked',
    stars: nextStars,
    bestScore: Math.max(current?.bestScore ?? 0, result.score),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? (completed ? now : null),
    state: {
      compliance: Math.max(current?.state?.compliance ?? 0, result.compliance),
      outcome: bestOutcome,
    },
  }

  const updated: LegacyProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [LM_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: nextLevel,
        },
      },
    },
  }
  updated.games[LM_GAME_ID].achievements = collectAchievements(updated)
  return updated
}

export function serializeLegacyProgress(progress: LegacyProgress): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      app: 'skillforge',
      exportedAt: new Date().toISOString(),
      player: {
        alias: progress.player.alias,
        createdAt: progress.player.createdAt,
      },
      games: {
        [LM_GAME_ID]: {
          version: LM_GAME_VERSION,
          levels: progress.games[LM_GAME_ID].levels,
          achievements: progress.games[LM_GAME_ID].achievements,
        },
      },
    },
    null,
    2,
  )
}

function parseLevels(raw: unknown): Record<string, LevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, LevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!isIntegerInRange(levelId, 1, LEGACY_TOTAL_LEVELS)) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const stars = Number(value.stars ?? 0)
    const bestScore = Number(value.bestScore ?? 0)
    const attempts = Number(value.attempts ?? 0)

    if (!isIntegerInRange(stars, 0, 3)) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }
    if (!isIntegerInRange(bestScore, 0, 100)) {
      throw new Error(`Некорректный score на уровне ${key}.`)
    }
    if (!Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные attempts на уровне ${key}.`)
    }
    if (value.status === 'completed' && stars === 0) {
      throw new Error(`Завершённый уровень ${key} должен иметь хотя бы одну звезду.`)
    }

    const level: LevelProgress = {
      status: stars > 0 ? 'completed' : 'unlocked',
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt:
        typeof value.completedAt === 'string' && !Number.isNaN(Date.parse(value.completedAt))
          ? value.completedAt
          : null,
    }

    if (isRecord(value.state)) {
      const compliance = Number(value.state.compliance ?? 0)
      const outcome = value.state.outcome
      if (
        Number.isInteger(compliance) &&
        compliance >= 0 &&
        compliance <= 100 &&
        typeof outcome === 'string' &&
        OUTCOMES.includes(outcome as NonNullable<LevelProgress['state']>['outcome'])
      ) {
        level.state = {
          compliance,
          outcome: outcome as NonNullable<LevelProgress['state']>['outcome'],
        }
      }
    }

    result[key] = level
  }

  return result
}

export function parseLegacyProgress(text: string): LegacyProgress {
  const clean = text.startsWith('\uFEFF') ? text.slice(1) : text
  let data: unknown
  try {
    data = JSON.parse(clean)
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

  const rawGame = data.games[LM_GAME_ID]
  if (!isRecord(rawGame)) {
    throw new Error('В файле нет прогресса Legacy Maze.')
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
    typeof player.createdAt === 'string' && !Number.isNaN(Date.parse(player.createdAt))
      ? player.createdAt
      : new Date().toISOString()

  const progress: LegacyProgress = {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player: { alias, createdAt },
    games: {
      [LM_GAME_ID]: {
        version: LM_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  progress.games[LM_GAME_ID].achievements = collectAchievements(progress)
  return progress
}

export function mergeLegacyProgress(
  current: LegacyProgress,
  incoming: LegacyProgress,
): LegacyProgress {
  const currentGame = getLegacyGame(current)
  const incomingGame = getLegacyGame(incoming)
  const levels: Record<string, LevelProgress> = { ...currentGame.levels }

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
        outcome:
          best.state?.outcome ??
          next.state?.outcome ??
          prev.state?.outcome ??
          'failed',
      },
    }
  }

  const merged: LegacyProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [LM_GAME_ID]: {
        version: LM_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([...currentGame.achievements, ...incomingGame.achievements]),
        ],
      },
    },
  }

  merged.games[LM_GAME_ID].achievements = collectAchievements(merged)
  return merged
}

export function loadLegacyProgress(): LegacyProgress {
  if (typeof window === 'undefined') return createLegacyProgress()
  try {
    const raw = window.localStorage.getItem(LM_STORAGE_KEY)
    if (!raw) return createLegacyProgress()
    return parseLegacyProgress(raw)
  } catch {
    return createLegacyProgress()
  }
}

export function saveLegacyProgress(progress: LegacyProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LM_STORAGE_KEY, serializeLegacyProgress(progress))
  } catch {
    // The game stays playable when storage is unavailable.
  }
}

export function resetLegacyProgress(): LegacyProgress {
  const next = createLegacyProgress()
  saveLegacyProgress(next)
  return next
}

import { CB_TOTAL_LEVELS, CB_TOTAL_STARS, crisisBridgeLevels } from './levels'
import type {
  CrisisGameProgress,
  CrisisLevelProgress,
  CrisisProgress,
  CrisisResult,
  OutcomeKey,
} from './types'

export const CB_STORAGE_KEY = 'skillforge.crisis-bridge.v1'
export const CB_GAME_ID = 'crisis-bridge'
export const CB_GAME_VERSION = '1.0.0'

export const CB_ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-bridge': 'Первый мост',
  'signal-closed': 'Глава сигнала',
  'bridge-closed': 'Глава моста',
  'fire-closed': 'Глава огня',
  'full-night': 'Полная ночь',
  'clean-bridge': 'Чистый мост',
  'quiet-bridge': 'Без шума',
  'calm-voice': 'Ровный голос',
  'perfect-bridge': 'Идеальный мост',
  'boss-cleared': 'Три часа ночи',
}

const OUTCOME_KEYS: OutcomeKey[] = ['bridged', 'contained', 'costly', 'failed']

function emptyLevel(): CrisisLevelProgress {
  return {
    status: 'locked',
    stars: 0,
    bestScore: 0,
    attempts: 0,
    completedAt: null,
  }
}

export function createCrisisProgress(): CrisisProgress {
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
      [CB_GAME_ID]: {
        version: CB_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getCrisisGame(progress: CrisisProgress): CrisisGameProgress {
  return progress.games[CB_GAME_ID]
}

export function getCrisisStoredLevel(
  progress: CrisisProgress,
  levelId: number,
): CrisisLevelProgress | undefined {
  return getCrisisGame(progress).levels[String(levelId)]
}

export function isCrisisLevelUnlocked(progress: CrisisProgress, levelId: number): boolean {
  if (levelId === 1) return true
  return getCrisisStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getCrisisLevelProgress(
  progress: CrisisProgress,
  levelId: number,
): CrisisLevelProgress {
  const stored = getCrisisStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isCrisisLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getCrisisCompletedCount(progress: CrisisProgress): number {
  return Object.values(getCrisisGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getCrisisTotalStars(progress: CrisisProgress): number {
  return Object.values(getCrisisGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getCrisisNextLevel(progress: CrisisProgress): number {
  for (let id = 1; id <= CB_TOTAL_LEVELS; id += 1) {
    if (
      isCrisisLevelUnlocked(progress, id) &&
      getCrisisLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return CB_TOTAL_LEVELS
}

export function getCrisisChapterCompleted(
  progress: CrisisProgress,
  chapter: 1 | 2 | 3,
): number {
  return crisisBridgeLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getCrisisLevelProgress(progress, level.id).status === 'completed')
    .length
}

export function getCrisisChapterStars(progress: CrisisProgress, chapter: 1 | 2 | 3): number {
  return crisisBridgeLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getCrisisLevelProgress(progress, level.id).stars, 0)
}

function collectAchievements(
  progress: CrisisProgress,
  latest?: CrisisResult,
): string[] {
  const game = getCrisisGame(progress)
  const achievements = new Set(game.achievements)
  const levels = game.levels
  const completed = getCrisisCompletedCount(progress)
  const stars = getCrisisTotalStars(progress)

  if (completed >= 1) achievements.add('first-bridge')
  if ([1, 2, 3, 4].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('signal-closed')
  }
  if ([5, 6, 7, 8].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('bridge-closed')
  }
  if ([9, 10, 11, 12].every((id) => levels[String(id)]?.status === 'completed')) {
    achievements.add('fire-closed')
  }
  if (completed >= CB_TOTAL_LEVELS) achievements.add('full-night')
  if (Object.values(levels).some((level) => level.bestScore >= 90)) {
    achievements.add('clean-bridge')
  }
  if (levels['12']?.status === 'completed') achievements.add('boss-cleared')
  if (stars >= CB_TOTAL_STARS) achievements.add('perfect-bridge')

  if (latest?.passed && latest.usefulHandoffs >= 2) {
    if (latest.noiseHandoffs + latest.harmfulHandoffs === 0) achievements.add('quiet-bridge')
    if (latest.communication >= 90) achievements.add('calm-voice')
  }

  return [...achievements]
}

export function recordCrisisAttempt(
  progress: CrisisProgress,
  levelId: number,
  result: CrisisResult,
): CrisisProgress {
  const game = getCrisisGame(progress)
  const current = getCrisisStoredLevel(progress, levelId)
  const now = new Date().toISOString()
  const passed = result.passed && result.stars > 0
  const completed = passed || current?.status === 'completed'
  const nextStars = Math.max(current?.stars ?? 0, result.stars) as 0 | 1 | 2 | 3
  const nextScore = passed
    ? Math.max(current?.bestScore ?? 0, result.score)
    : (current?.bestScore ?? 0)
  const bestState =
    passed && result.score >= (current?.bestScore ?? -1)
      ? {
          health: result.metrics.health,
          bridge: result.bridgeAccuracy,
          outcome: result.outcomeKey,
        }
      : current?.state

  const nextLevel: CrisisLevelProgress = {
    status: completed ? 'completed' : 'unlocked',
    stars: nextStars,
    bestScore: nextScore,
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? (passed ? now : null),
    ...(bestState ? { state: bestState } : {}),
  }

  const updated: CrisisProgress = {
    ...progress,
    exportedAt: now,
    games: {
      ...progress.games,
      [CB_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: nextLevel,
        },
      },
    },
  }

  updated.games[CB_GAME_ID] = {
    ...updated.games[CB_GAME_ID],
    achievements: collectAchievements(updated, result),
  }

  return updated
}

export function serializeCrisisProgress(progress: CrisisProgress): string {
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

function parseState(raw: unknown, key: string): CrisisLevelProgress['state'] {
  if (raw === undefined) return undefined
  if (!isRecord(raw)) throw new Error(`Повреждено состояние уровня ${key}.`)
  const health = Number(raw.health ?? 0)
  const bridge = Number(raw.bridge ?? 0)
  const outcome = raw.outcome
  if (!Number.isInteger(health) || health < 0 || health > 100) {
    throw new Error(`Некорректное здоровье сервиса на уровне ${key}.`)
  }
  if (!Number.isInteger(bridge) || bridge < 0 || bridge > 100) {
    throw new Error(`Некорректная точность моста на уровне ${key}.`)
  }
  if (typeof outcome !== 'string' || !OUTCOME_KEYS.includes(outcome as OutcomeKey)) {
    throw new Error(`Некорректный исход на уровне ${key}.`)
  }
  return { health, bridge, outcome: outcome as OutcomeKey }
}

function parseLevels(raw: unknown): Record<string, CrisisLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const levels: Record<string, CrisisLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > CB_TOTAL_LEVELS) {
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

    const level: CrisisLevelProgress = {
      status: value.status === 'completed' ? 'completed' : 'unlocked',
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    }

    const state = parseState(value.state, key)
    if (state) level.state = state
    levels[key] = level
  }

  return levels
}

export function parseCrisisProgress(text: string): CrisisProgress {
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

  const rawGame = data.games[CB_GAME_ID]
  if (!isRecord(rawGame)) {
    throw new Error('В файле нет прогресса Crisis Bridge.')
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

  const progress: CrisisProgress = {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player: { alias, createdAt },
    games: {
      [CB_GAME_ID]: {
        version: CB_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  progress.games[CB_GAME_ID].achievements = collectAchievements(progress)
  return progress
}

export function mergeCrisisProgress(
  current: CrisisProgress,
  incoming: CrisisProgress,
): CrisisProgress {
  const currentGame = getCrisisGame(current)
  const incomingGame = getCrisisGame(incoming)
  const levels: Record<string, CrisisLevelProgress> = { ...currentGame.levels }

  for (const [key, next] of Object.entries(incomingGame.levels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = next
      continue
    }
    const state =
      next.bestScore >= prev.bestScore
        ? next.state ?? prev.state
        : prev.state ?? next.state
    levels[key] = {
      status:
        prev.status === 'completed' || next.status === 'completed'
          ? 'completed'
          : 'unlocked',
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
      ...(state ? { state } : {}),
    }
  }

  const merged: CrisisProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [CB_GAME_ID]: {
        version: CB_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([...currentGame.achievements, ...incomingGame.achievements]),
        ],
      },
    },
  }

  merged.games[CB_GAME_ID].achievements = collectAchievements(merged)
  return merged
}

export function loadCrisisProgress(): CrisisProgress {
  if (typeof window === 'undefined') return createCrisisProgress()
  try {
    const raw = window.localStorage.getItem(CB_STORAGE_KEY)
    if (!raw) return createCrisisProgress()
    return parseCrisisProgress(raw)
  } catch {
    return createCrisisProgress()
  }
}

export function saveCrisisProgress(progress: CrisisProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CB_STORAGE_KEY, serializeCrisisProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetCrisisProgress(): CrisisProgress {
  const next = createCrisisProgress()
  saveCrisisProgress(next)
  return next
}

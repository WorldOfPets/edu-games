import { COMPLIANCE_LEVELS, COMPLIANCE_TOTAL_LEVELS } from './levels'
import type {
  ComplianceGameProgress,
  ComplianceLevelProgress,
  ComplianceProgress,
  ComplianceResultInput,
} from './types'

export const COMPLIANCE_STORAGE_KEY = 'skillforge.compliance-quest.v1'
export const COMPLIANCE_GAME_ID = 'compliance-quest'
export const COMPLIANCE_GAME_VERSION = '1.0.0'

export const COMPLIANCE_ACHIEVEMENTS = [
  { id: 'first-case', label: 'Первое дело', description: 'Завершить первое дело.' },
  { id: 'four-cases', label: 'Четыре папки', description: 'Закрыть четыре дела.' },
  { id: 'audit-ready', label: 'Готов к аудиту', description: 'Закрыть восемь дел.' },
  { id: 'all-cases', label: 'Полный шкаф', description: 'Закрыть все двенадцать дел.' },
  { id: 'clean-pack', label: 'Чистый пакет', description: 'Собрать 36 звёзд.' },
] as const

const emptyLevel = (): ComplianceLevelProgress => ({
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
})

export function createComplianceProgress(): ComplianceProgress {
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
      [COMPLIANCE_GAME_ID]: {
        version: COMPLIANCE_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getComplianceGame(progress: ComplianceProgress): ComplianceGameProgress {
  return progress.games[COMPLIANCE_GAME_ID]
}

export function getStoredLevel(
  progress: ComplianceProgress,
  levelId: number,
): ComplianceLevelProgress | undefined {
  return getComplianceGame(progress).levels[String(levelId)]
}

export function isComplianceLevelUnlocked(
  progress: ComplianceProgress,
  levelId: number,
): boolean {
  if (levelId === 1) return true
  return getStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getComplianceLevelProgress(
  progress: ComplianceProgress,
  levelId: number,
): ComplianceLevelProgress {
  const stored = getStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isComplianceLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getCompletedCount(progress: ComplianceProgress): number {
  return Object.values(getComplianceGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getTotalStars(progress: ComplianceProgress): number {
  return Object.values(getComplianceGame(progress).levels).reduce(
    (sum, level) => sum + level.stars,
    0,
  )
}

export function getNextLevel(progress: ComplianceProgress): number {
  for (let id = 1; id <= COMPLIANCE_TOTAL_LEVELS; id += 1) {
    if (
      isComplianceLevelUnlocked(progress, id) &&
      getComplianceLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return COMPLIANCE_TOTAL_LEVELS
}

export function getChapterCompleted(
  progress: ComplianceProgress,
  chapter: 1 | 2 | 3,
): number {
  return COMPLIANCE_LEVELS.filter((level) => level.chapter === chapter).filter(
    (level) => getComplianceLevelProgress(progress, level.id).status === 'completed',
  ).length
}

export function getChapterStars(progress: ComplianceProgress, chapter: 1 | 2 | 3): number {
  return COMPLIANCE_LEVELS.filter((level) => level.chapter === chapter).reduce(
    (sum, level) => sum + getComplianceLevelProgress(progress, level.id).stars,
    0,
  )
}

function addAchievements(progress: ComplianceProgress): string[] {
  const achievements = new Set(getComplianceGame(progress).achievements)
  const completed = getCompletedCount(progress)
  const stars = getTotalStars(progress)

  if (completed >= 1) achievements.add('first-case')
  if (completed >= 4) achievements.add('four-cases')
  if (completed >= 8) achievements.add('audit-ready')
  if (completed >= COMPLIANCE_TOTAL_LEVELS) achievements.add('all-cases')
  if (stars >= COMPLIANCE_TOTAL_LEVELS * 3) achievements.add('clean-pack')

  return [...achievements]
}

export function recordLevelResult(
  progress: ComplianceProgress,
  levelId: number,
  result: ComplianceResultInput,
): ComplianceProgress {
  const game = getComplianceGame(progress)
  const current = getStoredLevel(progress, levelId)
  const score = Math.max(0, Math.min(100, Math.round(result.score)))
  const stars = Math.max(0, Math.min(3, Math.round(result.stars))) as 0 | 1 | 2 | 3
  const next: ComplianceLevelProgress = {
    status: result.passed || current?.status === 'completed' ? 'completed' : 'unlocked',
    stars: result.passed ? (Math.max(current?.stars ?? 0, stars) as 0 | 1 | 2 | 3) : (current?.stars ?? 0),
    bestScore: Math.max(current?.bestScore ?? 0, score),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: result.passed ? (current?.completedAt ?? new Date().toISOString()) : (current?.completedAt ?? null),
  }

  const updated: ComplianceProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [COMPLIANCE_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[COMPLIANCE_GAME_ID] = {
    ...updated.games[COMPLIANCE_GAME_ID],
    achievements: addAchievements(updated),
  }

  return updated
}

export function serializeComplianceProgress(progress: ComplianceProgress): string {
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

function parseLevels(raw: unknown): Record<string, ComplianceLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, ComplianceLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > COMPLIANCE_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const stars = Number(value.stars ?? 0)
    const bestScore = Number(value.bestScore ?? 0)
    const attempts = Number(value.attempts ?? 0)
    if (!Number.isInteger(stars) || stars < 0 || stars > 3) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }
    if (!Number.isFinite(bestScore) || bestScore < 0 || bestScore > 100) {
      throw new Error(`Некорректный score на уровне ${key}.`)
    }
    if (!Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные attempts на уровне ${key}.`)
    }

    result[key] = {
      status: value.status === 'completed' ? 'completed' : 'unlocked',
      stars: stars as 0 | 1 | 2 | 3,
      bestScore,
      attempts,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : null,
    }
  }

  return result
}

export function parseComplianceProgress(text: string): ComplianceProgress {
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
  const rawGame = data.games[COMPLIANCE_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Compliance Quest.')

  const levels = parseLevels(rawGame.levels)
  const achievements = Array.isArray(rawGame.achievements)
    ? rawGame.achievements.filter((item): item is string => typeof item === 'string')
    : []

  const parsed: ComplianceProgress = {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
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
      [COMPLIANCE_GAME_ID]: {
        version: COMPLIANCE_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  return {
    ...parsed,
    games: {
      [COMPLIANCE_GAME_ID]: {
        ...getComplianceGame(parsed),
        achievements: addAchievements(parsed),
      },
    },
  }
}

export function mergeComplianceProgress(
  current: ComplianceProgress,
  incoming: ComplianceProgress,
): ComplianceProgress {
  const currentLevels = getComplianceGame(current).levels
  const incomingLevels = getComplianceGame(incoming).levels
  const levels: Record<string, ComplianceLevelProgress> = { ...currentLevels }

  for (const [key, next] of Object.entries(incomingLevels)) {
    const prev = levels[key]
    if (!prev) {
      levels[key] = next
      continue
    }
    levels[key] = {
      status:
        prev.status === 'completed' || next.status === 'completed' ? 'completed' : 'unlocked',
      stars: Math.max(prev.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(prev.bestScore, next.bestScore),
      attempts: Math.max(prev.attempts, next.attempts),
      completedAt: prev.completedAt ?? next.completedAt,
    }
  }

  const merged: ComplianceProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [COMPLIANCE_GAME_ID]: {
        version: COMPLIANCE_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getComplianceGame(current).achievements,
            ...getComplianceGame(incoming).achievements,
          ]),
        ],
      },
    },
  }

  return {
    ...merged,
    games: {
      [COMPLIANCE_GAME_ID]: {
        ...getComplianceGame(merged),
        achievements: addAchievements(merged),
      },
    },
  }
}

export function loadComplianceProgress(): ComplianceProgress {
  if (typeof window === 'undefined') return createComplianceProgress()
  try {
    const raw = window.localStorage.getItem(COMPLIANCE_STORAGE_KEY)
    if (!raw) return createComplianceProgress()
    return parseComplianceProgress(raw)
  } catch {
    return createComplianceProgress()
  }
}

export function saveComplianceProgress(progress: ComplianceProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(COMPLIANCE_STORAGE_KEY, serializeComplianceProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

import type {
  PromptGameProgress,
  PromptLevelProgress,
  PromptProgress,
} from './types'
import { PROMPT_TOTAL_LEVELS, promptLevels } from './levels'

export const PROMPT_STORAGE_KEY = 'skillforge.prompt-forge.v1'
export const PROMPT_GAME_ID = 'prompt-forge'
export const PROMPT_GAME_VERSION = '1.0.0'

const emptyLevel = (): PromptLevelProgress => ({
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
})

export function createPromptProgress(): PromptProgress {
  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: new Date().toISOString(),
    player: {
      alias: 'player',
      createdAt: new Date().toISOString(),
    },
    games: {
      [PROMPT_GAME_ID]: {
        version: PROMPT_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getPromptGame(progress: PromptProgress): PromptGameProgress {
  return progress.games[PROMPT_GAME_ID]
}

export function getPromptStoredLevel(
  progress: PromptProgress,
  levelId: number,
): PromptLevelProgress | undefined {
  return getPromptGame(progress).levels[String(levelId)]
}

export function isPromptLevelUnlocked(progress: PromptProgress, levelId: number): boolean {
  if (levelId === 1) return true
  return getPromptStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getPromptLevelProgress(
  progress: PromptProgress,
  levelId: number,
): PromptLevelProgress {
  const stored = getPromptStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...emptyLevel(),
    status: isPromptLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getPromptCompletedCount(progress: PromptProgress): number {
  return Object.values(getPromptGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getPromptTotalStars(progress: PromptProgress): number {
  return Object.values(getPromptGame(progress).levels).reduce(
    (sum, level) => sum + level.stars,
    0,
  )
}

export function getPromptNextLevel(progress: PromptProgress): number {
  for (let id = 1; id <= PROMPT_TOTAL_LEVELS; id += 1) {
    if (
      isPromptLevelUnlocked(progress, id) &&
      getPromptLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return PROMPT_TOTAL_LEVELS
}

export function getPromptChapterCompleted(
  progress: PromptProgress,
  chapter: 1 | 2 | 3,
): number {
  return promptLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getPromptLevelProgress(progress, level.id).status === 'completed').length
}

export function getPromptChapterStars(
  progress: PromptProgress,
  chapter: 1 | 2 | 3,
): number {
  return promptLevels
    .filter((level) => level.chapter === chapter)
    .reduce((sum, level) => sum + getPromptLevelProgress(progress, level.id).stars, 0)
}

function addPromptAchievements(progress: PromptProgress): string[] {
  const achievements = new Set(getPromptGame(progress).achievements)
  const completed = getPromptCompletedCount(progress)
  const stars = getPromptTotalStars(progress)

  if (completed >= 1) achievements.add('first-agent')
  if (completed >= 4) achievements.add('prompt-basics')
  if (completed >= 8) achievements.add('tool-ready')
  if (completed >= PROMPT_TOTAL_LEVELS) achievements.add('red-team-ready')
  if (stars >= PROMPT_TOTAL_LEVELS * 3) achievements.add('perfect-agent')

  return [...achievements]
}

export function recordPromptCompletion(
  progress: PromptProgress,
  levelId: number,
  stars: 0 | 1 | 2 | 3,
  score: number,
): PromptProgress {
  const game = getPromptGame(progress)
  const current = getPromptStoredLevel(progress, levelId)
  const next: PromptLevelProgress = {
    status: 'completed',
    stars: Math.max(current?.stars ?? 0, stars) as 0 | 1 | 2 | 3,
    bestScore: Math.max(current?.bestScore ?? 0, score),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? new Date().toISOString(),
  }

  const updated: PromptProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [PROMPT_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[PROMPT_GAME_ID] = {
    ...updated.games[PROMPT_GAME_ID],
    achievements: addPromptAchievements(updated),
  }

  return updated
}

export function serializePromptProgress(progress: PromptProgress): string {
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

function parseLevels(raw: unknown): Record<string, PromptLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, PromptLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > PROMPT_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const stars = Number(value.stars ?? 0)
    const bestScore = Number(value.bestScore ?? 0)
    const attempts = Number(value.attempts ?? 0)
    if (![0, 1, 2, 3].includes(stars)) throw new Error(`Некорректные звёзды на уровне ${key}.`)
    if (bestScore < 0 || bestScore > 100) throw new Error(`Некорректный score на уровне ${key}.`)
    if (attempts < 0) throw new Error(`Некорректные attempts на уровне ${key}.`)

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

export function parsePromptProgress(text: string): PromptProgress {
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
  const rawGame = data.games[PROMPT_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Prompt Forge.')

  const levels = parseLevels(rawGame.levels)
  const achievements = Array.isArray(rawGame.achievements)
    ? rawGame.achievements.filter((item): item is string => typeof item === 'string')
    : []

  return {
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
      [PROMPT_GAME_ID]: {
        version: PROMPT_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }
}

export function mergePromptProgress(
  current: PromptProgress,
  incoming: PromptProgress,
): PromptProgress {
  const currentLevels = getPromptGame(current).levels
  const incomingLevels = getPromptGame(incoming).levels
  const levels: Record<string, PromptLevelProgress> = { ...currentLevels }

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

  return {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [PROMPT_GAME_ID]: {
        version: PROMPT_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([...getPromptGame(current).achievements, ...getPromptGame(incoming).achievements]),
        ],
      },
    },
  }
}

export function loadPromptProgress(): PromptProgress {
  if (typeof window === 'undefined') return createPromptProgress()
  try {
    const raw = window.localStorage.getItem(PROMPT_STORAGE_KEY)
    if (!raw) return createPromptProgress()
    return parsePromptProgress(raw)
  } catch {
    return createPromptProgress()
  }
}

export function savePromptProgress(progress: PromptProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PROMPT_STORAGE_KEY, serializePromptProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetPromptProgress(): PromptProgress {
  const next = createPromptProgress()
  savePromptProgress(next)
  return next
}

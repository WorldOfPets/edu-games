import type {
  LevelProgress,
  LevelStatus,
  RunOutcome,
  VimQuestGameProgress,
  VimQuestProgress,
} from './types'
import { VIM_QUEST_TOTAL_LEVELS, vimQuestLevels } from './levels'

export const VIM_QUEST_STORAGE_KEY = 'skillforge.vim-quest.v1'
export const VIM_QUEST_GAME_ID = 'vim-quest'
export const VIM_QUEST_GAME_VERSION = '1.0.0'

export const VIM_QUEST_ACHIEVEMENTS: Record<string, string> = {
  'first-command': 'Первая команда',
  'motion-master': 'Движение без мыши',
  'text-surgeon': 'Текстовый хирург',
  'register-keeper': 'Регистры под контролем',
  'search-hunter': 'Нашёл без глаз',
  'macro-cook': 'Макрос на кухне',
  'conflict-resolver': 'Конфликт погашен',
  'prod-ready': 'Прод не упал',
  'perfect-quest': '36 звёзд',
}

const EMPTY_LEVEL: LevelProgress = {
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createVimQuestProgress(): VimQuestProgress {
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
      [VIM_QUEST_GAME_ID]: {
        version: VIM_QUEST_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getVimQuestGame(progress: VimQuestProgress): VimQuestGameProgress {
  return progress.games[VIM_QUEST_GAME_ID]
}

export function getVimQuestStoredLevel(
  progress: VimQuestProgress,
  levelId: number,
): LevelProgress | undefined {
  return getVimQuestGame(progress).levels[String(levelId)]
}

export function isVimQuestLevelUnlocked(progress: VimQuestProgress, levelId: number): boolean {
  if (levelId === 1) return true
  if (levelId < 1 || levelId > VIM_QUEST_TOTAL_LEVELS) return false
  return getVimQuestStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getVimQuestLevelProgress(
  progress: VimQuestProgress,
  levelId: number,
): LevelProgress {
  const stored = getVimQuestStoredLevel(progress, levelId)
  if (stored) return stored
  return {
    ...EMPTY_LEVEL,
    status: isVimQuestLevelUnlocked(progress, levelId) ? 'unlocked' : 'locked',
  }
}

export function getVimQuestCompletedCount(progress: VimQuestProgress): number {
  return Object.values(getVimQuestGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getVimQuestTotalStars(progress: VimQuestProgress): number {
  return Object.values(getVimQuestGame(progress).levels).reduce(
    (total, level) => total + level.stars,
    0,
  )
}

export function getVimQuestNextLevel(progress: VimQuestProgress): number {
  for (let id = 1; id <= VIM_QUEST_TOTAL_LEVELS; id += 1) {
    if (
      isVimQuestLevelUnlocked(progress, id) &&
      getVimQuestLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return VIM_QUEST_TOTAL_LEVELS
}

export function getVimQuestChapterCompleted(
  progress: VimQuestProgress,
  chapter: 1 | 2 | 3,
): number {
  return vimQuestLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getVimQuestLevelProgress(progress, level.id).status === 'completed').length
}

export function getVimQuestChapterStars(
  progress: VimQuestProgress,
  chapter: 1 | 2 | 3,
): number {
  return vimQuestLevels
    .filter((level) => level.chapter === chapter)
    .reduce((total, level) => total + getVimQuestLevelProgress(progress, level.id).stars, 0)
}

function collectAchievements(progress: VimQuestProgress): string[] {
  const achievements = new Set(getVimQuestGame(progress).achievements)
  const completed = getVimQuestCompletedCount(progress)
  const stars = getVimQuestTotalStars(progress)

  if (completed >= 1) achievements.add('first-command')
  if (getVimQuestChapterCompleted(progress, 1) >= 4) achievements.add('motion-master')
  if (getVimQuestChapterCompleted(progress, 2) >= 4) achievements.add('text-surgeon')
  if (getVimQuestLevelProgress(progress, 7).status === 'completed') achievements.add('register-keeper')
  if (getVimQuestLevelProgress(progress, 8).status === 'completed') achievements.add('search-hunter')
  if (getVimQuestLevelProgress(progress, 9).status === 'completed') achievements.add('macro-cook')
  if (getVimQuestLevelProgress(progress, 11).status === 'completed') achievements.add('conflict-resolver')
  if (getVimQuestLevelProgress(progress, 12).status === 'completed') achievements.add('prod-ready')
  if (stars >= VIM_QUEST_TOTAL_LEVELS * 3) achievements.add('perfect-quest')

  return [...achievements].filter((id) => id in VIM_QUEST_ACHIEVEMENTS)
}

export function recordVimQuestRun(
  progress: VimQuestProgress,
  levelId: number,
  outcome: RunOutcome,
): VimQuestProgress {
  const game = getVimQuestGame(progress)
  const current = getVimQuestStoredLevel(progress, levelId)
  const passed = outcome.passed
  const next: LevelProgress = {
    status: passed
      ? 'completed'
      : current?.status === 'completed'
        ? 'completed'
        : 'unlocked',
    stars: Math.max(current?.stars ?? 0, passed ? outcome.stars : 0) as 0 | 1 | 2 | 3,
    bestScore: Math.max(current?.bestScore ?? 0, outcome.score),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? (passed ? new Date().toISOString() : null),
  }

  const updated: VimQuestProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [VIM_QUEST_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[VIM_QUEST_GAME_ID] = {
    ...updated.games[VIM_QUEST_GAME_ID],
    achievements: collectAchievements(updated),
  }

  return updated
}

export function serializeVimQuestProgress(progress: VimQuestProgress): string {
  const payload = JSON.stringify(
    {
      ...progress,
      schemaVersion: 1,
      app: 'skillforge',
      exportedAt: new Date().toISOString(),
    },
    null,
    2,
  )
  return `\uFEFF${payload}`
}

function parseLevel(raw: unknown, key: string): LevelProgress {
  if (!isRecord(raw)) throw new Error(`Уровень ${key} повреждён.`)
  const stars = Number(raw.stars ?? 0)
  const bestScore = Number(raw.bestScore ?? 0)
  const attempts = Number(raw.attempts ?? 0)
  if (!Number.isInteger(stars) || stars < 0 || stars > 3) {
    throw new Error(`Некорректные звёзды на уровне ${key}.`)
  }
  if (!Number.isInteger(bestScore) || bestScore < 0 || bestScore > 100) {
    throw new Error(`Некорректный score на уровне ${key}.`)
  }
  if (!Number.isInteger(attempts) || attempts < 0) {
    throw new Error(`Некорректные attempts на уровне ${key}.`)
  }
  const status: LevelStatus =
    raw.status === 'completed'
      ? 'completed'
      : raw.status === 'locked'
        ? 'locked'
        : 'unlocked'
  return {
    status,
    stars: stars as 0 | 1 | 2 | 3,
    bestScore,
    attempts,
    completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : null,
  }
}

function parseLevels(raw: unknown): Record<string, LevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const levels: Record<string, LevelProgress> = {}
  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > VIM_QUEST_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    levels[key] = parseLevel(value, key)
  }
  return levels
}

export function parseVimQuestProgress(text: string): VimQuestProgress {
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
  const rawGame = data.games[VIM_QUEST_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Vim Quest.')

  const levels = parseLevels(rawGame.levels)
  const rawAchievements = Array.isArray(rawGame.achievements) ? rawGame.achievements : []
  const achievements = [
    ...new Set(rawAchievements.filter((item): item is string => typeof item === 'string')),
  ]

  return {
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    player: isRecord(data.player)
      ? {
          alias:
            typeof data.player.alias === 'string' && data.player.alias.trim()
              ? data.player.alias.trim().slice(0, 40)
              : 'player',
          createdAt:
            typeof data.player.createdAt === 'string'
              ? data.player.createdAt
              : new Date().toISOString(),
        }
      : { alias: 'player', createdAt: new Date().toISOString() },
    games: {
      [VIM_QUEST_GAME_ID]: {
        version: VIM_QUEST_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }
}

export function mergeVimQuestProgress(
  current: VimQuestProgress,
  incoming: VimQuestProgress,
): VimQuestProgress {
  const currentGame = getVimQuestGame(current)
  const incomingGame = getVimQuestGame(incoming)
  const levels: Record<string, LevelProgress> = { ...currentGame.levels }

  for (const [key, next] of Object.entries(incomingGame.levels)) {
    const previous = levels[key]
    if (!previous) {
      levels[key] = { ...next, status: next.status === 'locked' ? 'unlocked' : next.status }
      continue
    }
    const completed = previous.status === 'completed' || next.status === 'completed'
    levels[key] = {
      status: completed ? 'completed' : previous.status === 'locked' ? next.status : previous.status,
      stars: Math.max(previous.stars, next.stars) as 0 | 1 | 2 | 3,
      bestScore: Math.max(previous.bestScore, next.bestScore),
      attempts: Math.max(previous.attempts, next.attempts),
      completedAt: previous.completedAt ?? next.completedAt,
    }
  }

  return {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [VIM_QUEST_GAME_ID]: {
        version: VIM_QUEST_GAME_VERSION,
        levels,
        achievements: [...new Set([...currentGame.achievements, ...incomingGame.achievements])],
      },
    },
  }
}

function mergedWithAchievements(progress: VimQuestProgress): VimQuestProgress {
  return {
    ...progress,
    games: {
      [VIM_QUEST_GAME_ID]: {
        ...getVimQuestGame(progress),
        achievements: collectAchievements(progress),
      },
    },
  }
}

export function loadVimQuestProgress(): VimQuestProgress {
  if (typeof window === 'undefined') return createVimQuestProgress()
  try {
    const raw = window.localStorage.getItem(VIM_QUEST_STORAGE_KEY)
    if (!raw) return createVimQuestProgress()
    return parseVimQuestProgress(raw)
  } catch {
    return createVimQuestProgress()
  }
}

export function saveVimQuestProgress(progress: VimQuestProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(VIM_QUEST_STORAGE_KEY, serializeVimQuestProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetVimQuestProgress(): VimQuestProgress {
  const next = createVimQuestProgress()
  saveVimQuestProgress(next)
  return next
}

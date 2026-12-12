import type {
  LearningGameProgress,
  LearningLevelProgress,
  LearningProgress,
} from './types'
import { LEARNING_TOTAL_LEVELS, learningLevels } from './levels'

export const LEARNING_STORAGE_KEY = 'skillforge.learning-loop.v1'
export const LEARNING_GAME_ID = 'learning-loop'
export const LEARNING_GAME_VERSION = '1.0.0'

export type LearningAchievement = {
  id: string
  title: string
  detail: string
}

export const LEARNING_ACHIEVEMENTS: LearningAchievement[] = [
  { id: 'first-week', title: 'Первая неделя', detail: 'Проживи первую неделю и забери звезду' },
  { id: 'goal-setter', title: 'Цель и время', detail: 'Закрой главу 1' },
  { id: 'loop-builder', title: 'Петля собрана', detail: 'Закрой главу 2' },
  { id: 'calm-finish', title: 'Без выгорания', detail: 'Пройди восемь недель' },
  { id: 'exam-passed', title: 'Экзамен сдан', detail: 'Пройди 12-недельный экзамен' },
  { id: 'semester', title: 'Семестр', detail: 'Пройди все 12 недель' },
  { id: 'three-star-exam', title: 'Чистая защита', detail: 'Сдай экзамен на три звезды' },
  { id: 'perfect-loop', title: 'Идеальная петля', detail: 'Собери 36 звёзд' },
]

function emptyLevel(): LearningLevelProgress {
  return {
    status: 'locked',
    stars: 0,
    bestScore: 0,
    attempts: 0,
    completedAt: null,
  }
}

export function createLearningProgress(): LearningProgress {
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
      [LEARNING_GAME_ID]: {
        version: LEARNING_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getLearningGame(progress: LearningProgress): LearningGameProgress {
  return progress.games[LEARNING_GAME_ID]
}

export function getLearningStoredLevel(
  progress: LearningProgress,
  levelId: number,
): LearningLevelProgress | undefined {
  return getLearningGame(progress).levels[String(levelId)]
}

export function isLearningLevelUnlocked(progress: LearningProgress, levelId: number): boolean {
  if (levelId < 1 || levelId > LEARNING_TOTAL_LEVELS) return false
  if (levelId === 1) return true
  return getLearningStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getLearningLevelProgress(
  progress: LearningProgress,
  levelId: number,
): LearningLevelProgress {
  const stored = getLearningStoredLevel(progress, levelId)
  const unlocked = isLearningLevelUnlocked(progress, levelId)
  if (!stored) {
    return { ...emptyLevel(), status: unlocked ? 'unlocked' : 'locked' }
  }
  if (stored.status === 'completed') return stored
  return { ...stored, status: unlocked ? 'unlocked' : 'locked' }
}

export function getLearningCompletedCount(progress: LearningProgress): number {
  return Object.values(getLearningGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getLearningTotalStars(progress: LearningProgress): number {
  return Object.values(getLearningGame(progress).levels).reduce(
    (sum, level) => (level.status === 'completed' ? sum + level.stars : sum),
    0,
  )
}

export function getLearningNextLevel(progress: LearningProgress): number {
  for (let id = 1; id <= LEARNING_TOTAL_LEVELS; id += 1) {
    if (
      isLearningLevelUnlocked(progress, id) &&
      getLearningLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return LEARNING_TOTAL_LEVELS
}

export function getLearningChapterCompleted(
  progress: LearningProgress,
  chapter: 1 | 2 | 3,
): number {
  return learningLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getLearningLevelProgress(progress, level.id).status === 'completed').length
}

export function getLearningChapterStars(
  progress: LearningProgress,
  chapter: 1 | 2 | 3,
): number {
  return learningLevels
    .filter((level) => level.chapter === chapter)
    .reduce((sum, level) => {
      const state = getLearningLevelProgress(progress, level.id)
      return state.status === 'completed' ? sum + state.stars : sum
    }, 0)
}

export function getLearningStreak(progress: LearningProgress): number {
  let streak = 0
  for (let id = 1; id <= LEARNING_TOTAL_LEVELS; id += 1) {
    if (getLearningLevelProgress(progress, id).status !== 'completed') break
    streak += 1
  }
  return streak
}

export function addLearningAchievements(progress: LearningProgress): string[] {
  const achievements = new Set(getLearningGame(progress).achievements)
  const completed = getLearningCompletedCount(progress)
  const stars = getLearningTotalStars(progress)
  const chapters = [1, 2, 3] as const

  if (completed >= 1) achievements.add('first-week')
  if (chapters.every((chapter) => getLearningChapterCompleted(progress, chapter) === 4)) {
    achievements.add('semester')
  }
  if (getLearningChapterCompleted(progress, 1) === 4) achievements.add('goal-setter')
  if (getLearningChapterCompleted(progress, 2) === 4) achievements.add('loop-builder')
  if (completed >= 8) achievements.add('calm-finish')
  const boss = getLearningLevelProgress(progress, 12)
  if (boss.status === 'completed') achievements.add('exam-passed')
  if (boss.status === 'completed' && boss.stars === 3) achievements.add('three-star-exam')
  if (stars >= LEARNING_TOTAL_LEVELS * 3) achievements.add('perfect-loop')

  return [...achievements]
}

export function recordLearningAttempt(
  progress: LearningProgress,
  levelId: number,
  stars: 0 | 1 | 2 | 3,
  score: number,
): LearningProgress {
  if (levelId < 1 || levelId > LEARNING_TOTAL_LEVELS) return progress

  const game = getLearningGame(progress)
  const current = getLearningStoredLevel(progress, levelId)
  const cleanStars = (stars > 0 ? Math.min(3, Math.round(stars)) : 0) as 0 | 1 | 2 | 3
  const cleanScore = Math.max(0, Math.min(100, Math.round(score)))
  const next: LearningLevelProgress = {
    status: cleanStars > 0 || current?.status === 'completed' ? 'completed' : 'unlocked',
    stars: Math.max(current?.stars ?? 0, cleanStars) as 0 | 1 | 2 | 3,
    bestScore: Math.max(current?.bestScore ?? 0, cleanStars > 0 ? cleanScore : 0),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt:
      current?.completedAt ?? (cleanStars > 0 ? new Date().toISOString() : null),
  }

  const updated: LearningProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [LEARNING_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[LEARNING_GAME_ID] = {
    ...updated.games[LEARNING_GAME_ID],
    achievements: addLearningAchievements(updated),
  }

  return updated
}

export function serializeLearningProgress(progress: LearningProgress): string {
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

function parseLevels(raw: unknown): Record<string, LearningLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, LearningLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    if (!/^(?:[1-9]|1[0-2])$/.test(key)) {
      throw new Error(`Неизвестная неделя: ${key}.`)
    }
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > LEARNING_TOTAL_LEVELS) {
      throw new Error(`Неизвестная неделя: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Неделя ${key} повреждена.`)

    const status = value.status
    if (status !== 'completed' && status !== 'unlocked' && status !== 'locked') {
      throw new Error(`Некорректный статус недели ${key}.`)
    }
    const stars = Number(value.stars ?? 0)
    const bestScore = Number(value.bestScore ?? 0)
    const attempts = Number(value.attempts ?? 0)
    if (!Number.isInteger(stars) || stars < 0 || stars > 3) {
      throw new Error(`Некорректные звёзды на неделе ${key}.`)
    }
    if (!Number.isInteger(bestScore) || bestScore < 0 || bestScore > 100) {
      throw new Error(`Некорректный score на неделе ${key}.`)
    }
    if (!Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные attempts на неделе ${key}.`)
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

export function parseLearningProgress(text: string): LearningProgress {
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
  const rawGame = data.games[LEARNING_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Learning Loop.')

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

  const parsed: LearningProgress = {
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
      [LEARNING_GAME_ID]: {
        version: LEARNING_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  parsed.games[LEARNING_GAME_ID] = {
    ...parsed.games[LEARNING_GAME_ID],
    achievements: addLearningAchievements(parsed),
  }

  return parsed
}

export function mergeLearningProgress(
  current: LearningProgress,
  incoming: LearningProgress,
): LearningProgress {
  const currentLevels = getLearningGame(current).levels
  const incomingLevels = getLearningGame(incoming).levels
  const levels: Record<string, LearningLevelProgress> = { ...currentLevels }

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

  const merged: LearningProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [LEARNING_GAME_ID]: {
        version: LEARNING_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([
            ...getLearningGame(current).achievements,
            ...getLearningGame(incoming).achievements,
          ]),
        ],
      },
    },
  }

  merged.games[LEARNING_GAME_ID] = {
    ...merged.games[LEARNING_GAME_ID],
    achievements: addLearningAchievements(merged),
  }

  return merged
}

export function loadLearningProgress(): LearningProgress {
  if (typeof window === 'undefined') return createLearningProgress()
  try {
    const raw = window.localStorage.getItem(LEARNING_STORAGE_KEY)
    if (!raw) return createLearningProgress()
    return parseLearningProgress(raw)
  } catch {
    return createLearningProgress()
  }
}

export function saveLearningProgress(progress: LearningProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LEARNING_STORAGE_KEY, serializeLearningProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetLearningProgress(): LearningProgress {
  const next = createLearningProgress()
  saveLearningProgress(next)
  return next
}

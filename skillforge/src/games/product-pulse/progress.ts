import type {
  ProductGameProgress,
  ProductLevelProgress,
  ProductProgress,
} from './types'
import { PRODUCT_TOTAL_LEVELS, productLevels } from './levels'

export const PRODUCT_STORAGE_KEY = 'skillforge.product-pulse.v1'
export const PRODUCT_GAME_ID = 'product-pulse'
export const PRODUCT_GAME_VERSION = '1.0.0'

const emptyLevel = (): ProductLevelProgress => ({
  status: 'locked',
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
})

export function createProductProgress(): ProductProgress {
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
      [PRODUCT_GAME_ID]: {
        version: PRODUCT_GAME_VERSION,
        levels: {},
        achievements: [],
      },
    },
  }
}

export function getProductGame(progress: ProductProgress): ProductGameProgress {
  return progress.games[PRODUCT_GAME_ID]
}

export function getProductStoredLevel(
  progress: ProductProgress,
  levelId: number,
): ProductLevelProgress | undefined {
  return getProductGame(progress).levels[String(levelId)]
}

export function isProductLevelUnlocked(progress: ProductProgress, levelId: number): boolean {
  if (levelId === 1) return true
  if (levelId < 1 || levelId > PRODUCT_TOTAL_LEVELS) return false
  return getProductStoredLevel(progress, levelId - 1)?.status === 'completed'
}

export function getProductLevelProgress(
  progress: ProductProgress,
  levelId: number,
): ProductLevelProgress {
  const stored = getProductStoredLevel(progress, levelId)
  const unlocked = isProductLevelUnlocked(progress, levelId)
  if (!stored) {
    return {
      ...emptyLevel(),
      status: unlocked ? 'unlocked' : 'locked',
    }
  }
  if (stored.status === 'completed') return stored
  return {
    ...stored,
    status: unlocked ? 'unlocked' : 'locked',
  }
}

export function getProductCompletedCount(progress: ProductProgress): number {
  return Object.values(getProductGame(progress).levels).filter(
    (level) => level.status === 'completed',
  ).length
}

export function getProductTotalStars(progress: ProductProgress): number {
  return Object.values(getProductGame(progress).levels).reduce(
    (sum, level) => (level.status === 'completed' ? sum + level.stars : sum),
    0,
  )
}

export function getProductNextLevel(progress: ProductProgress): number {
  for (let id = 1; id <= PRODUCT_TOTAL_LEVELS; id += 1) {
    if (
      isProductLevelUnlocked(progress, id) &&
      getProductLevelProgress(progress, id).status !== 'completed'
    ) {
      return id
    }
  }
  return PRODUCT_TOTAL_LEVELS
}

export function getProductChapterCompleted(
  progress: ProductProgress,
  chapter: 1 | 2 | 3,
): number {
  return productLevels
    .filter((level) => level.chapter === chapter)
    .filter((level) => getProductLevelProgress(progress, level.id).status === 'completed').length
}

export function getProductChapterStars(
  progress: ProductProgress,
  chapter: 1 | 2 | 3,
): number {
  return productLevels
    .filter((level) => level.chapter === chapter)
    .reduce((sum, level) => {
      const state = getProductLevelProgress(progress, level.id)
      return state.status === 'completed' ? sum + state.stars : sum
    }, 0)
}

function addProductAchievements(progress: ProductProgress): string[] {
  const achievements = new Set(getProductGame(progress).achievements)
  const completed = getProductCompletedCount(progress)
  const stars = getProductTotalStars(progress)

  if (completed >= 1) achievements.add('first-decision')
  if (completed >= 4) achievements.add('discovery-loop')
  if (completed >= 8) achievements.add('delivery-shipped')
  if (completed >= PRODUCT_TOTAL_LEVELS) achievements.add('board-ready')
  if (stars >= PRODUCT_TOTAL_LEVELS * 3) achievements.add('perfect-pulse')

  return [...achievements]
}

export function recordProductCompletion(
  progress: ProductProgress,
  levelId: number,
  stars: 0 | 1 | 2 | 3,
  score: number,
): ProductProgress {
  if (levelId < 1 || levelId > PRODUCT_TOTAL_LEVELS || stars < 1) return progress

  const game = getProductGame(progress)
  const current = getProductStoredLevel(progress, levelId)
  const next: ProductLevelProgress = {
    status: 'completed',
    stars: Math.max(current?.stars ?? 0, stars) as 0 | 1 | 2 | 3,
    bestScore: Math.max(current?.bestScore ?? 0, Math.max(0, Math.min(100, Math.round(score)))),
    attempts: (current?.attempts ?? 0) + 1,
    completedAt: current?.completedAt ?? new Date().toISOString(),
  }

  const updated: ProductProgress = {
    ...progress,
    exportedAt: new Date().toISOString(),
    games: {
      ...progress.games,
      [PRODUCT_GAME_ID]: {
        ...game,
        levels: {
          ...game.levels,
          [String(levelId)]: next,
        },
      },
    },
  }

  updated.games[PRODUCT_GAME_ID] = {
    ...updated.games[PRODUCT_GAME_ID],
    achievements: addProductAchievements(updated),
  }

  return updated
}

export function serializeProductProgress(progress: ProductProgress): string {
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

function parseLevels(raw: unknown): Record<string, ProductLevelProgress> {
  if (!isRecord(raw)) throw new Error('В файле нет корректного объекта levels.')
  const result: Record<string, ProductLevelProgress> = {}

  for (const [key, value] of Object.entries(raw)) {
    if (!/^(?:[1-9]|1[0-2])$/.test(key)) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    const levelId = Number(key)
    if (!Number.isInteger(levelId) || levelId < 1 || levelId > PRODUCT_TOTAL_LEVELS) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const status = value.status
    if (status !== 'completed' && status !== 'unlocked' && status !== 'locked') {
      throw new Error(`Некорректный статус на уровне ${key}.`)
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

export function parseProductProgress(text: string): ProductProgress {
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
  const rawGame = data.games[PRODUCT_GAME_ID]
  if (!isRecord(rawGame)) throw new Error('В файле нет прогресса Product Pulse.')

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

  const parsed: ProductProgress = {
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
      [PRODUCT_GAME_ID]: {
        version: PRODUCT_GAME_VERSION,
        levels,
        achievements,
      },
    },
  }

  parsed.games[PRODUCT_GAME_ID] = {
    ...parsed.games[PRODUCT_GAME_ID],
    achievements: addProductAchievements(parsed),
  }

  return parsed
}

export function mergeProductProgress(
  current: ProductProgress,
  incoming: ProductProgress,
): ProductProgress {
  const currentLevels = getProductGame(current).levels
  const incomingLevels = getProductGame(incoming).levels
  const levels: Record<string, ProductLevelProgress> = { ...currentLevels }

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

  const merged: ProductProgress = {
    ...current,
    exportedAt: new Date().toISOString(),
    games: {
      [PRODUCT_GAME_ID]: {
        version: PRODUCT_GAME_VERSION,
        levels,
        achievements: [
          ...new Set([...getProductGame(current).achievements, ...getProductGame(incoming).achievements]),
        ],
      },
    },
  }

  merged.games[PRODUCT_GAME_ID] = {
    ...merged.games[PRODUCT_GAME_ID],
    achievements: addProductAchievements(merged),
  }

  return merged
}

export function loadProductProgress(): ProductProgress {
  if (typeof window === 'undefined') return createProductProgress()
  try {
    const raw = window.localStorage.getItem(PRODUCT_STORAGE_KEY)
    if (!raw) return createProductProgress()
    return parseProductProgress(raw)
  } catch {
    return createProductProgress()
  }
}

export function saveProductProgress(progress: ProductProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PRODUCT_STORAGE_KEY, serializeProductProgress(progress))
  } catch {
    // The game remains playable without storage.
  }
}

export function resetProductProgress(): ProductProgress {
  const next = createProductProgress()
  saveProductProgress(next)
  return next
}

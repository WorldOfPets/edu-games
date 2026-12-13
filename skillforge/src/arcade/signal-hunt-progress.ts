import { LEVELS, TOTAL_LEVELS, MAX_STARS } from './signal-hunt'

export const SIGNAL_STORAGE_KEY = 'skillforge.signal-hunt.v1'
export const SIGNAL_GAME_ID = 'signal-hunt'
export const SIGNAL_EXPORT_FILE = 'skillforge-signal-hunt-progress.json'
export const SIGNAL_SCHEMA_VERSION = 1

export type SignalStars = 0 | 1 | 2 | 3

export type SignalLevelRecord = {
  stars: SignalStars
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type SignalProgress = {
  schemaVersion: typeof SIGNAL_SCHEMA_VERSION
  app: 'skillforge'
  game: typeof SIGNAL_GAME_ID
  exportedAt: string
  levels: Record<string, SignalLevelRecord>
}

export type SignalLevelView = SignalLevelRecord & {
  id: number
  unlocked: boolean
  completed: boolean
}

const EMPTY_RECORD: SignalLevelRecord = {
  stars: 0,
  bestScore: 0,
  attempts: 0,
  completedAt: null,
}

export function createSignalProgress(now: string = new Date().toISOString()): SignalProgress {
  return {
    schemaVersion: SIGNAL_SCHEMA_VERSION,
    app: 'skillforge',
    game: SIGNAL_GAME_ID,
    exportedAt: now,
    levels: {},
  }
}

export function isValidSignalLevelId(levelId: number): boolean {
  return Number.isInteger(levelId) && levelId >= 1 && levelId <= TOTAL_LEVELS
}

function levelKey(levelId: number): string {
  return String(levelId)
}

export function getStoredSignalLevel(
  progress: SignalProgress,
  levelId: number,
): SignalLevelRecord | undefined {
  return progress.levels[levelKey(levelId)]
}

export function isSignalLevelUnlocked(progress: SignalProgress, levelId: number): boolean {
  if (!isValidSignalLevelId(levelId)) return false
  if (levelId === 1) return true
  return (getStoredSignalLevel(progress, levelId - 1)?.stars ?? 0) > 0
}

export function getSignalLevelView(progress: SignalProgress, levelId: number): SignalLevelView {
  const stored = getStoredSignalLevel(progress, levelId) ?? EMPTY_RECORD
  return {
    id: levelId,
    ...stored,
    unlocked: isSignalLevelUnlocked(progress, levelId),
    completed: stored.stars > 0,
  }
}

export function getSignalCompletedCount(progress: SignalProgress): number {
  return LEVELS.filter((level) => (getStoredSignalLevel(progress, level.id)?.stars ?? 0) > 0)
    .length
}

export function getSignalTotalStars(progress: SignalProgress): number {
  return LEVELS.reduce(
    (total, level) => total + (getStoredSignalLevel(progress, level.id)?.stars ?? 0),
    0,
  )
}

export function getSignalTotalBestScore(progress: SignalProgress): number {
  return LEVELS.reduce(
    (total, level) => total + (getStoredSignalLevel(progress, level.id)?.bestScore ?? 0),
    0,
  )
}

/** First unlocked level without a star; the boss when the arc is complete. */
export function getSignalNextLevel(progress: SignalProgress): number {
  for (const level of LEVELS) {
    if (isSignalLevelUnlocked(progress, level.id) && !getSignalLevelView(progress, level.id).completed) {
      return level.id
    }
  }
  return TOTAL_LEVELS
}

export function getSignalChapterStars(progress: SignalProgress, chapter: number): number {
  return LEVELS.filter((level) => level.chapter === chapter).reduce(
    (total, level) => total + (getStoredSignalLevel(progress, level.id)?.stars ?? 0),
    0,
  )
}

/** Record a finished level. Best stars and best score only ever grow. */
export function recordSignalResult(
  progress: SignalProgress,
  levelId: number,
  stars: number,
  score: number,
  now: string = new Date().toISOString(),
): SignalProgress {
  if (!isValidSignalLevelId(levelId)) return progress
  const previous = getStoredSignalLevel(progress, levelId) ?? EMPTY_RECORD
  const safeStars = Math.max(0, Math.min(3, Math.round(stars))) as SignalStars
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0
  const next: SignalLevelRecord = {
    stars: Math.max(previous.stars, safeStars) as SignalStars,
    bestScore: Math.max(previous.bestScore, safeScore),
    attempts: previous.attempts + 1,
    completedAt:
      previous.completedAt ?? (Math.max(previous.stars, safeStars) > 0 ? now : null),
  }

  return {
    ...progress,
    exportedAt: now,
    levels: {
      ...progress.levels,
      [levelKey(levelId)]: next,
    },
  }
}

export function serializeSignalProgress(progress: SignalProgress): string {
  const clean: SignalProgress = {
    schemaVersion: SIGNAL_SCHEMA_VERSION,
    app: 'skillforge',
    game: SIGNAL_GAME_ID,
    exportedAt: new Date().toISOString(),
    levels: progress.levels,
  }
  return JSON.stringify(clean, null, 2)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseLevels(raw: unknown): Record<string, SignalLevelRecord> {
  if (!isRecord(raw)) throw new Error('В файле нет объекта levels.')
  const levels: Record<string, SignalLevelRecord> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!isValidSignalLevelId(levelId) || String(levelId) !== key) {
      throw new Error(`Неизвестный уровень: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Уровень ${key} повреждён.`)

    const stars = value.stars
    const bestScore = value.bestScore
    const attempts = value.attempts
    const completedAt = value.completedAt ?? null

    if (!Number.isInteger(stars) || (stars as number) < 0 || (stars as number) > 3) {
      throw new Error(`Некорректные звёзды на уровне ${key}.`)
    }
    if (
      typeof bestScore !== 'number' ||
      !Number.isInteger(bestScore) ||
      bestScore < 0 ||
      bestScore > 1_000_000
    ) {
      throw new Error(`Некорректный счёт на уровне ${key}.`)
    }
    if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Некорректные попытки на уровне ${key}.`)
    }
    if (completedAt !== null && typeof completedAt !== 'string') {
      throw new Error(`Некорректная дата на уровне ${key}.`)
    }

    levels[key] = {
      stars: stars as SignalStars,
      bestScore,
      attempts,
      completedAt,
    }
  }

  return levels
}

function assertSequential(levels: Record<string, SignalLevelRecord>): void {
  let unlocked = true
  for (let id = 1; id <= TOTAL_LEVELS; id += 1) {
    const record = levels[String(id)]
    if (record && record.stars > 0 && !unlocked) {
      throw new Error('Прогресс уровней не последователен.')
    }
    unlocked = (record?.stars ?? 0) > 0
  }
}

/** Parse an exported file. A UTF-8 BOM is accepted and ignored. */
export function parseSignalProgress(text: string): SignalProgress {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Файл не является корректным JSON.')
  }

  if (!isRecord(data)) throw new Error('Корень файла должен быть объектом.')
  if (data.schemaVersion !== SIGNAL_SCHEMA_VERSION) {
    throw new Error('Неподдерживаемая версия схемы прогресса.')
  }
  if (data.app !== 'skillforge') throw new Error('Это не файл прогресса SkillForge.')
  if (data.game !== SIGNAL_GAME_ID) throw new Error('В файле нет прогресса Signal Hunt.')

  const levels = parseLevels(data.levels)
  assertSequential(levels)

  return {
    schemaVersion: SIGNAL_SCHEMA_VERSION,
    app: 'skillforge',
    game: SIGNAL_GAME_ID,
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    levels,
  }
}
export function mergeSignalProgress(
  current: SignalProgress,
  incoming: SignalProgress,
): SignalProgress {
  const levels: Record<string, SignalLevelRecord> = { ...current.levels }

  for (const [key, next] of Object.entries(incoming.levels)) {
    const previous = levels[key]
    if (!previous) {
      levels[key] = next
      continue
    }
    levels[key] = {
      stars: Math.max(previous.stars, next.stars) as SignalStars,
      bestScore: Math.max(previous.bestScore, next.bestScore),
      attempts: Math.max(previous.attempts, next.attempts),
      completedAt: previous.completedAt ?? next.completedAt,
    }
  }

  return {
    ...current,
    exportedAt: new Date().toISOString(),
    levels,
  }
}

export function loadSignalProgress(): SignalProgress {
  if (typeof window === 'undefined') return createSignalProgress()
  try {
    const raw = window.localStorage.getItem(SIGNAL_STORAGE_KEY)
    if (!raw) return createSignalProgress()
    return parseSignalProgress(raw)
  } catch {
    return createSignalProgress()
  }
}

export function saveSignalProgress(progress: SignalProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SIGNAL_STORAGE_KEY, JSON.stringify(progress))
  } catch {
    // Play continues without storage when localStorage is full or disabled.
  }
}

export function resetSignalProgress(): SignalProgress {
  const next = createSignalProgress()
  saveSignalProgress(next)
  return next
}

export function downloadSignalProgress(progress: SignalProgress): void {
  if (typeof window === 'undefined') return
  const blob = new Blob([serializeSignalProgress(progress)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = SIGNAL_EXPORT_FILE
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export { MAX_STARS }

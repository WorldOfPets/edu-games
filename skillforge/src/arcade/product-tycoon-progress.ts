import { TYCOON_LEVELS } from './product-tycoon-model'

export const PROGRESS_KEY = 'skillforge.product-tycoon.arcade.v1'
export const PROGRESS_SCHEMA_VERSION = 1
export const PROGRESS_APP = 'skillforge'
export const PROGRESS_GAME = 'product-tycoon-arcade'
export const MAX_IMPORT_BYTES = 1_000_000

export type ProgressStars = 0 | 1 | 2 | 3

export type TycoonLevelRecord = {
  stars: ProgressStars
  bestScore: number
  attempts: number
  completedAt?: string
}

export type TycoonProgress = {
  schemaVersion: 1
  app: 'skillforge'
  game: 'product-tycoon-arcade'
  exportedAt?: string
  levels: Record<string, TycoonLevelRecord>
}

export type ProgressImportErrorCode = 'SIZE' | 'JSON' | 'SCHEMA' | 'APP' | 'GAME' | 'LEVELS' | 'LEVEL'

export class ProgressImportError extends Error {
  readonly code: ProgressImportErrorCode

  constructor(code: ProgressImportErrorCode, message: string) {
    super(message)
    this.name = 'ProgressImportError'
    this.code = code
  }
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const LEVEL_IDS = new Set(TYCOON_LEVELS.map((level) => level.id))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function readStars(value: unknown): ProgressStars | null {
  return isInt(value, 0, 3) ? (value as ProgressStars) : null
}

function normalizeRecord(raw: unknown): TycoonLevelRecord | null {
  if (!isRecord(raw)) return null
  const stars = readStars(raw.stars)
  if (stars === null) return null
  if (!isInt(raw.bestScore, 0, 100)) return null
  if (!isInt(raw.attempts, 0, 999_999)) return null
  let completedAt: string | undefined
  if (raw.completedAt !== undefined) {
    if (typeof raw.completedAt !== 'string' || Number.isNaN(Date.parse(raw.completedAt))) {
      return null
    }
    completedAt = raw.completedAt
  }
  return {
    stars,
    bestScore: raw.bestScore,
    attempts: raw.attempts,
    ...(completedAt ? { completedAt } : {}),
  }
}

function normalizeLevels(raw: unknown, strict: boolean): Record<string, TycoonLevelRecord> {
  if (!isRecord(raw)) {
    if (strict) throw new ProgressImportError('LEVELS', 'Поле levels отсутствует.')
    return {}
  }
  const levels: Record<string, TycoonLevelRecord> = {}
  for (const [key, value] of Object.entries(raw)) {
    const id = Number(key)
    if (!LEVEL_IDS.has(id) || !/^(?:[1-9]|1[0-2])$/.test(key)) continue
    const record = normalizeRecord(value)
    if (!record) {
      if (strict) {
        throw new ProgressImportError('LEVEL', `Некорректная запись уровня ${key}.`)
      }
      continue
    }
    levels[key] = record
  }
  return levels
}

function validateProgressObject(value: unknown): TycoonProgress {
  if (!isRecord(value)) {
    throw new ProgressImportError('SCHEMA', 'Прогресс должен быть JSON-объектом.')
  }
  if (value.schemaVersion !== PROGRESS_SCHEMA_VERSION) {
    throw new ProgressImportError('SCHEMA', 'Неподдерживаемая версия схемы прогресса.')
  }
  if (value.app !== PROGRESS_APP) {
    throw new ProgressImportError('APP', 'Файл принадлежит другому приложению.')
  }
  if (value.game !== PROGRESS_GAME) {
    throw new ProgressImportError('GAME', 'Файл принадлежит другой игре.')
  }
  const levels = normalizeLevels(value.levels, true)
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    app: PROGRESS_APP,
    game: PROGRESS_GAME,
    ...(typeof value.exportedAt === 'string' ? { exportedAt: value.exportedAt } : {}),
    levels,
  }
}

function migrateLegacyStars(value: Record<string, unknown>): TycoonProgress | null {
  const entries = Object.entries(value).filter(([key]) => /^\d+$/.test(key))
  if (entries.length === 0) return null
  const levels: Record<string, TycoonLevelRecord> = {}
  for (const [key, starsValue] of entries) {
    const id = Number(key)
    if (!LEVEL_IDS.has(id)) continue
    const stars = readStars(starsValue)
    if (stars === null) return null
    levels[key] = {
      stars,
      bestScore: 0,
      attempts: stars > 0 ? 1 : 0,
    }
  }
  if (Object.keys(levels).length === 0) return null
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    app: PROGRESS_APP,
    game: PROGRESS_GAME,
    levels,
  }
}

function detectLegacy(value: Record<string, unknown>): boolean {
  if ('schemaVersion' in value || 'levels' in value) return false
  return Object.entries(value).some(([key, stars]) => /^\d+$/.test(key) && readStars(stars) !== null)
}

export function createEmptyProgress(): TycoonProgress {
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    app: PROGRESS_APP,
    game: PROGRESS_GAME,
    levels: {},
  }
}

export function getLevelRecord(
  progress: TycoonProgress,
  levelId: number,
): TycoonLevelRecord | undefined {
  return progress.levels[String(levelId)]
}

export function completedCount(progress: TycoonProgress): number {
  return TYCOON_LEVELS.filter((level) => (getLevelRecord(progress, level.id)?.stars ?? 0) > 0)
    .length
}

export function totalStars(progress: TycoonProgress): number {
  return TYCOON_LEVELS.reduce(
    (sum, level) => sum + (getLevelRecord(progress, level.id)?.stars ?? 0),
    0,
  )
}

export function totalBestScore(progress: TycoonProgress): number {
  return TYCOON_LEVELS.reduce(
    (sum, level) => sum + (getLevelRecord(progress, level.id)?.bestScore ?? 0),
    0,
  )
}

export function isLevelUnlocked(progress: TycoonProgress, levelId: number): boolean {
  const level = TYCOON_LEVELS.find((entry) => entry.id === levelId)
  if (!level) return false
  if (level.id === 1) return true
  if ((getLevelRecord(progress, level.id)?.stars ?? 0) > 0) return true
  return (getLevelRecord(progress, level.id - 1)?.stars ?? 0) > 0
}

export function currentLevelId(progress: TycoonProgress): number {
  const next = TYCOON_LEVELS.find(
    (level) => isLevelUnlocked(progress, level.id) && (getLevelRecord(progress, level.id)?.stars ?? 0) === 0,
  )
  return next?.id ?? TYCOON_LEVELS[TYCOON_LEVELS.length - 1].id
}

export function recordResult(
  progress: TycoonProgress,
  levelId: number,
  stars: number,
  score: number,
  now: Date = new Date(),
): TycoonProgress {
  if (!LEVEL_IDS.has(levelId)) return progress
  const safeStars = Math.max(0, Math.min(3, Math.round(stars))) as ProgressStars
  const safeScore = Math.max(0, Math.min(100, Math.round(score)))
  const key = String(levelId)
  const previous = progress.levels[key]
  const completedAt = previous?.completedAt ?? (safeStars > 0 ? now.toISOString() : undefined)
  const next: TycoonLevelRecord = {
    stars: Math.max(previous?.stars ?? 0, safeStars) as ProgressStars,
    bestScore: Math.max(previous?.bestScore ?? 0, safeScore),
    attempts: (previous?.attempts ?? 0) + 1,
    ...(completedAt ? { completedAt } : {}),
  }
  return {
    ...progress,
    levels: { ...progress.levels, [key]: next },
  }
}

export function mergeProgress(current: TycoonProgress, incoming: TycoonProgress): TycoonProgress {
  const levels: Record<string, TycoonLevelRecord> = { ...current.levels }
  for (const [key, record] of Object.entries(incoming.levels)) {
    const previous = levels[key]
    if (!previous) {
      levels[key] = record
      continue
    }
    levels[key] = {
      stars: Math.max(previous.stars, record.stars) as ProgressStars,
      bestScore: Math.max(previous.bestScore, record.bestScore),
      attempts: Math.max(previous.attempts, record.attempts),
      ...(previous.completedAt ?? record.completedAt
        ? { completedAt: previous.completedAt ?? record.completedAt }
        : {}),
    }
  }
  return { ...current, levels }
}

export function replaceProgress(incoming: TycoonProgress): TycoonProgress {
  return {
    ...createEmptyProgress(),
    levels: { ...incoming.levels },
  }
}

export function serializeProgress(progress: TycoonProgress, now: Date = new Date()): string {
  const payload: TycoonProgress = { ...progress, exportedAt: now.toISOString() }
  return `${JSON.stringify(payload, null, 2)}\n`
}

export function parseImportedProgress(text: string): TycoonProgress {
  if (typeof text !== 'string') {
    throw new ProgressImportError('JSON', 'Импорт должен быть текстом.')
  }
  const bytes = new TextEncoder().encode(text).length
  if (bytes > MAX_IMPORT_BYTES) {
    throw new ProgressImportError('SIZE', 'Файл больше 1 МБ.')
  }
  const cleaned = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).trim()
  if (!cleaned) throw new ProgressImportError('JSON', 'Пустой файл.')
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    throw new ProgressImportError('JSON', 'Файл не является JSON.')
  }
  if (!isRecord(parsed)) {
    throw new ProgressImportError('SCHEMA', 'Прогресс должен быть JSON-объектом.')
  }
  if (detectLegacy(parsed)) {
    const migrated = migrateLegacyStars(parsed)
    if (!migrated) throw new ProgressImportError('SCHEMA', 'Старый прогресс не распознан.')
    return migrated
  }
  return validateProgressObject(parsed)
}

function windowStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadProgress(storage: StorageLike | null = windowStorage()): TycoonProgress {
  if (!storage) return createEmptyProgress()
  let raw: string | null = null
  try {
    raw = storage.getItem(PROGRESS_KEY)
  } catch {
    return createEmptyProgress()
  }
  if (!raw) return createEmptyProgress()
  try {
    const cleaned = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
    const parsed: unknown = JSON.parse(cleaned)
    if (!isRecord(parsed)) return createEmptyProgress()
    if (detectLegacy(parsed)) return migrateLegacyStars(parsed) ?? createEmptyProgress()
    return validateProgressObject(parsed)
  } catch {
    return createEmptyProgress()
  }
}

export function saveProgress(
  progress: TycoonProgress,
  storage: StorageLike | null = windowStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(progress))
    return true
  } catch {
    return false
  }
}

import { LEVELS } from './archipelago-arcade'

export const ARCH_STORAGE_KEY = 'skillforge.archipelago-arcade.v1'
export const ARCH_GAME_ID = 'archipelago-arcade'
export const ARCH_EXPORT_FILE = 'skillforge-archipelago-arcade-progress.json'
export const ARCH_SCHEMA_VERSION = 1

export const ARCH_TOTAL_LEVELS = LEVELS.length
export const ARCH_MAX_STARS = ARCH_TOTAL_LEVELS * 3

export type ArchStars = 0 | 1 | 2 | 3

export type ArchLevelRecord = {
  stars: ArchStars
  /** Best SLA in per-mille: 1000 is 100%. */
  bestSla: number
  attempts: number
  completedAt: string | null
}

export type ArchProgress = {
  schemaVersion: typeof ARCH_SCHEMA_VERSION
  app: 'skillforge'
  game: typeof ARCH_GAME_ID
  exportedAt: string
  levels: Record<string, ArchLevelRecord>
}

export type ArchLevelView = ArchLevelRecord & {
  id: number
  unlocked: boolean
  completed: boolean
}

const EMPTY_RECORD: ArchLevelRecord = {
  stars: 0,
  bestSla: 0,
  attempts: 0,
  completedAt: null,
}

export function createArchProgress(now: string = new Date().toISOString()): ArchProgress {
  return {
    schemaVersion: ARCH_SCHEMA_VERSION,
    app: 'skillforge',
    game: ARCH_GAME_ID,
    exportedAt: now,
    levels: {},
  }
}

export function isValidArchLevelId(levelId: number): boolean {
  return Number.isInteger(levelId) && levelId >= 1 && levelId <= ARCH_TOTAL_LEVELS
}

function levelKey(levelId: number): string {
  return String(levelId)
}

export function getStoredArchLevel(
  progress: ArchProgress,
  levelId: number,
): ArchLevelRecord | undefined {
  return progress.levels[levelKey(levelId)]
}

export function isArchLevelUnlocked(progress: ArchProgress, levelId: number): boolean {
  if (!isValidArchLevelId(levelId)) return false
  if (levelId === 1) return true
  return (getStoredArchLevel(progress, levelId - 1)?.stars ?? 0) > 0
}

export function getArchLevelView(progress: ArchProgress, levelId: number): ArchLevelView {
  const stored = getStoredArchLevel(progress, levelId) ?? EMPTY_RECORD
  return {
    id: levelId,
    ...stored,
    unlocked: isArchLevelUnlocked(progress, levelId),
    completed: stored.stars > 0,
  }
}

export function getArchCompletedCount(progress: ArchProgress): number {
  return LEVELS.filter((level) => (getStoredArchLevel(progress, level.id)?.stars ?? 0) > 0)
    .length
}

export function getArchTotalStars(progress: ArchProgress): number {
  return LEVELS.reduce(
    (total, level) => total + (getStoredArchLevel(progress, level.id)?.stars ?? 0),
    0,
  )
}

export function getArchTotalBestSla(progress: ArchProgress): number {
  return LEVELS.reduce(
    (total, level) => total + (getStoredArchLevel(progress, level.id)?.bestSla ?? 0),
    0,
  )
}

/** First unlocked level without a star; the boss when the arc is complete. */
export function getArchNextLevel(progress: ArchProgress): number {
  for (const level of LEVELS) {
    if (
      isArchLevelUnlocked(progress, level.id) &&
      !getArchLevelView(progress, level.id).completed
    ) {
      return level.id
    }
  }
  return ARCH_TOTAL_LEVELS
}

export function getArchChapterStars(progress: ArchProgress, chapter: number): number {
  return LEVELS.filter((level) => level.chapter === chapter).reduce(
    (total, level) => total + (getStoredArchLevel(progress, level.id)?.stars ?? 0),
    0,
  )
}

/** Record a finished run. Best stars and best SLA only ever grow. */
export function recordArchResult(
  progress: ArchProgress,
  levelId: number,
  stars: number,
  slaPermille: number,
  now: string = new Date().toISOString(),
): ArchProgress {
  if (!isValidArchLevelId(levelId)) return progress
  const previous = getStoredArchLevel(progress, levelId) ?? EMPTY_RECORD
  const safeStars = Math.max(0, Math.min(3, Math.round(stars))) as ArchStars
  const safeSla = Number.isFinite(slaPermille)
    ? Math.max(0, Math.min(1000, Math.round(slaPermille)))
    : 0
  const next: ArchLevelRecord = {
    stars: Math.max(previous.stars, safeStars) as ArchStars,
    bestSla: Math.max(previous.bestSla, safeSla),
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

export function serializeArchProgress(progress: ArchProgress): string {
  const clean: ArchProgress = {
    schemaVersion: ARCH_SCHEMA_VERSION,
    app: 'skillforge',
    game: ARCH_GAME_ID,
    exportedAt: new Date().toISOString(),
    levels: progress.levels,
  }
  return JSON.stringify(clean, null, 2)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseLevels(raw: unknown): Record<string, ArchLevelRecord> {
  if (!isRecord(raw)) throw new Error('The file has no levels object.')
  const levels: Record<string, ArchLevelRecord> = {}

  for (const [key, value] of Object.entries(raw)) {
    const levelId = Number(key)
    if (!isValidArchLevelId(levelId) || String(levelId) !== key) {
      throw new Error(`Unknown level: ${key}.`)
    }
    if (!isRecord(value)) throw new Error(`Level ${key} is damaged.`)

    const stars = value.stars
    const bestSla = value.bestSla
    const attempts = value.attempts
    const completedAt = value.completedAt ?? null

    if (!Number.isInteger(stars) || (stars as number) < 0 || (stars as number) > 3) {
      throw new Error(`Bad stars on level ${key}.`)
    }
    if (
      typeof bestSla !== 'number' ||
      !Number.isInteger(bestSla) ||
      bestSla < 0 ||
      bestSla > 1000
    ) {
      throw new Error(`Bad SLA on level ${key}.`)
    }
    if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 0) {
      throw new Error(`Bad attempts on level ${key}.`)
    }
    if (completedAt !== null && typeof completedAt !== 'string') {
      throw new Error(`Bad date on level ${key}.`)
    }

    levels[key] = {
      stars: stars as ArchStars,
      bestSla,
      attempts,
      completedAt,
    }
  }

  return levels
}

function assertSequential(levels: Record<string, ArchLevelRecord>): void {
  let unlocked = true
  for (let id = 1; id <= ARCH_TOTAL_LEVELS; id += 1) {
    const record = levels[String(id)]
    if (record && record.stars > 0 && !unlocked) {
      throw new Error('Level progress is not sequential.')
    }
    unlocked = (record?.stars ?? 0) > 0
  }
}

/** Parse an exported file. A UTF-8 BOM is accepted and ignored. */
export function parseArchProgress(text: string): ArchProgress {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('The file is not valid JSON.')
  }

  if (!isRecord(data)) throw new Error('The file root must be an object.')
  if (data.schemaVersion !== ARCH_SCHEMA_VERSION) {
    throw new Error('Unsupported progress schema version.')
  }
  if (data.app !== 'skillforge') throw new Error('This is not a SkillForge progress file.')
  if (data.game !== ARCH_GAME_ID) {
    throw new Error('The file does not contain Archipelago progress.')
  }

  const levels = parseLevels(data.levels)
  assertSequential(levels)

  return {
    schemaVersion: ARCH_SCHEMA_VERSION,
    app: 'skillforge',
    game: ARCH_GAME_ID,
    exportedAt:
      typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    levels,
  }
}

export function mergeArchProgress(
  current: ArchProgress,
  incoming: ArchProgress,
): ArchProgress {
  const levels: Record<string, ArchLevelRecord> = { ...current.levels }

  for (const [key, next] of Object.entries(incoming.levels)) {
    const previous = levels[key]
    if (!previous) {
      levels[key] = next
      continue
    }
    levels[key] = {
      stars: Math.max(previous.stars, next.stars) as ArchStars,
      bestSla: Math.max(previous.bestSla, next.bestSla),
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

export function loadArchProgress(): ArchProgress {
  if (typeof window === 'undefined') return createArchProgress()
  try {
    const raw = window.localStorage.getItem(ARCH_STORAGE_KEY)
    if (!raw) return createArchProgress()
    return parseArchProgress(raw)
  } catch {
    return createArchProgress()
  }
}

export function saveArchProgress(progress: ArchProgress): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ARCH_STORAGE_KEY, JSON.stringify(progress))
  } catch {
    // Play continues without storage when localStorage is full or disabled.
  }
}

export function resetArchProgress(): ArchProgress {
  const next = createArchProgress()
  saveArchProgress(next)
  return next
}

export function downloadArchProgress(progress: ArchProgress): void {
  if (typeof window === 'undefined') return
  const blob = new Blob([serializeArchProgress(progress)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = ARCH_EXPORT_FILE
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

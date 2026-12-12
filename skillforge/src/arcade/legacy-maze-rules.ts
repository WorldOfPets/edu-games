/**
 * Legacy Maze — arcade cutover rules.
 *
 * Pure, deterministic simulation. No Phaser, no React, no timers.
 * The Phaser scene only animates the cutover this module validates.
 *
 * Content source: src/games/legacy-maze/levels.ts
 *   level 1  «Карта без легенды»      -> AUDIT
 *   level 2  «Связи, которых нет…»    -> HIDDEN LINKS
 *   level 5  «Пилот на живом складе»  -> LIVE PILOT
 *
 * The three legacy systems and their dependency direction come straight
 * from the source level data: Orion (master data) -> Sklad (stock) ->
 * Compass (EDI), with Orion also feeding Compass directly.
 */

export const SYSTEM_IDS = ['orion', 'sklad', 'compass'] as const
export type SystemId = (typeof SYSTEM_IDS)[number]

export type SystemMeta = {
  id: SystemId
  /** Name shown in the world. */
  name: string
  /** Short uppercase name for one-line feedback. */
  latin: string
  /** Two-letter stamp used on tokens and sockets. */
  short: string
  /** Role microcopy. */
  role: string
  /** Phaser accent colour. */
  accent: number
}

export const SYSTEMS: Record<SystemId, SystemMeta> = {
  orion: {
    id: 'orion',
    name: 'ОРИОН',
    latin: 'ORION',
    short: 'OR',
    role: 'ERP · MASTER DATA',
    accent: 0xe0b06a,
  },
  sklad: {
    id: 'sklad',
    name: 'СКЛАД-84',
    latin: 'SKLAD',
    short: 'SK',
    role: 'WMS · STOCK',
    accent: 0x7fd0a0,
  },
  compass: {
    id: 'compass',
    name: 'КОМПАС',
    latin: 'COMPASS',
    short: 'CP',
    role: 'EDI · PARTNERS',
    accent: 0x9bbbd6,
  },
}

export type Dependency = {
  id: string
  before: SystemId
  after: SystemId
  /** Long label for the map / documentation. */
  label: string
  /** Two-word label etched on the arrow. */
  short: string
}

export const DEPENDENCIES: Dependency[] = [
  {
    id: 'orion-sklad',
    before: 'orion',
    after: 'sklad',
    label: 'Master data flows to the warehouse',
    short: 'MASTER DATA',
  },
  {
    id: 'orion-compass',
    before: 'orion',
    after: 'compass',
    label: 'Prices and counterparties flow to EDI',
    short: 'PRICES',
  },
  {
    id: 'sklad-compass',
    before: 'sklad',
    after: 'compass',
    label: 'Stock and status flow to EDI',
    short: 'STOCK',
  },
]

export type LevelRule = {
  id: number
  title: string
  subtitle: string
  /** One phrase shown when the level closes. */
  success: string
  /** One supporting line on the result card. */
  successLine: string
  /** Default prompt under the HUD. */
  hint: string
  seconds: number
  /** Outage added by a wrong cutover. */
  missOutage: number
  /** Outage added by running into the stale level-three link. */
  staleOutage: number
  /** Dependency id hidden by fog at the start of the level. */
  hiddenEdge: string | null
  /** Level three carries a stale write-back that must be severed. */
  staleLink: boolean
  /** Traceability back to src/games/legacy-maze/levels.ts. */
  sourceLevel: number
}

export const LEVELS: LevelRule[] = [
  {
    id: 1,
    title: 'AUDIT',
    subtitle: 'map without a legend',
    success: 'MAP ACCEPTED',
    successLine: 'One map. Three systems. No blind spots.',
    hint: 'Order the waves',
    seconds: 60,
    missOutage: 24,
    staleOutage: 0,
    hiddenEdge: null,
    staleLink: false,
    sourceLevel: 1,
  },
  {
    id: 2,
    title: 'HIDDEN LINKS',
    subtitle: 'links off the schema',
    success: 'CONTOUR TRACED',
    successLine: 'Every dark link is on the map.',
    hint: 'Scan the link',
    seconds: 60,
    missOutage: 27,
    staleOutage: 0,
    hiddenEdge: 'sklad-compass',
    staleLink: false,
    sourceLevel: 2,
  },
  {
    id: 3,
    title: 'LIVE PILOT',
    subtitle: 'pilot on a live warehouse',
    success: 'PILOT PROVEN',
    successLine: '9,000 orders. Zero manual entry.',
    hint: 'Sever the red link',
    seconds: 60,
    missOutage: 30,
    staleOutage: 12,
    hiddenEdge: null,
    staleLink: true,
    sourceLevel: 5,
  },
]

export const LEVEL_SECONDS = LEVELS[0].seconds
export const OUTAGE_LIMIT = 100
export const MAX_STARS = LEVELS.length * 3

export type CutoverFailureKind = 'incomplete' | 'duplicate' | 'dependency'

export type CutoverCheck =
  | { ok: true }
  | {
      ok: false
      kind: CutoverFailureKind
      wave: number
      dependency: Dependency | null
      /** One short sentence for the world and the live region. */
      message: string
    }

/**
 * Checks the order wave by wave. A system may only be cut after every
 * system that feeds it has already been cut. This is the whole game.
 */
export function validateCutover(waves: readonly (SystemId | null)[]): CutoverCheck {
  const seen = new Set<SystemId>()

  for (let wave = 0; wave < SYSTEM_IDS.length; wave += 1) {
    const id = waves[wave] ?? null
    if (!id) {
      return {
        ok: false,
        kind: 'incomplete',
        wave,
        dependency: null,
        message: 'Fill all three waves.',
      }
    }
    if (seen.has(id)) {
      return {
        ok: false,
        kind: 'duplicate',
        wave,
        dependency: null,
        message: `${SYSTEMS[id].latin} is already in a wave.`,
      }
    }
    for (const dependency of DEPENDENCIES) {
      if (dependency.after === id && !seen.has(dependency.before)) {
        return {
          ok: false,
          kind: 'dependency',
          wave,
          dependency,
          message: `${SYSTEMS[id].latin} needs ${SYSTEMS[dependency.before].latin} first.`,
        }
      }
    }
    seen.add(id)
  }

  return { ok: true }
}

export function isCutoverReady(waves: readonly (SystemId | null)[]): boolean {
  return (
    waves.length === SYSTEM_IDS.length &&
    waves.every((id) => id !== null) &&
    new Set(waves).size === SYSTEM_IDS.length
  )
}

export function placedCount(waves: readonly (SystemId | null)[]): number {
  return waves.filter((id): id is SystemId => id !== null).length
}

export function outageAfterMiss(outage: number, level: LevelRule): number {
  return Math.min(OUTAGE_LIMIT, Math.max(0, outage) + level.missOutage)
}

export function outageAfterStale(outage: number, level: LevelRule): number {
  return Math.min(OUTAGE_LIMIT, Math.max(0, outage) + level.staleOutage)
}

export type ScoreInput = {
  solved: boolean
  timeLeftMs: number
  outage: number
  misses: number
}

/**
 * 100 for closing the contour, up to 60 for saved time, up to 100 for
 * a healthy meter, minus 12 per wrong cutover. Max 260.
 */
export function scoreLevel({ solved, timeLeftMs, outage, misses }: ScoreInput): number {
  if (!solved) return 0
  const seconds = Math.max(0, Math.min(LEVEL_SECONDS, Math.ceil(timeLeftMs / 1000)))
  const meter = Math.max(0, 100 - Math.min(OUTAGE_LIMIT, Math.max(0, outage)))
  return Math.max(0, 100 + seconds + meter - Math.max(0, misses) * 12)
}

/** 3 stars for a fast, clean cutover; 2 for a decent one; 1 for a clear. */
export function starsFor(score: number): 0 | 1 | 2 | 3 {
  if (score >= 218) return 3
  if (score >= 180) return 2
  if (score > 0) return 1
  return 0
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function levelForIndex(index: number): LevelRule {
  const safe = Math.max(0, Math.min(LEVELS.length - 1, Math.round(index)))
  return LEVELS[safe]
}

/** The only sequence that survives all three dependencies. */
export const CORRECT_ORDER: SystemId[] = ['orion', 'sklad', 'compass']

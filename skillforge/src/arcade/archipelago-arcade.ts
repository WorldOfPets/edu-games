/**
 * Archipelago — pure rules for the Phaser arcade.
 *
 * One gateway (LINK), one application tier (CORE) and one database (DATA)
 * live on three islands. Replicas add capacity and survive a zone failure.
 * The scene owns animation; this module owns cost, capacity and SLA.
 *
 * Twelve levels form three chapters, one twist each:
 *   1 CURRENTS  — a late surge raises traffic for the last two seconds.
 *   2 TYPHOON   — one island loses a replica when the storm lands.
 *   3 BLACK TIDE— two islands lose a replica at once; the boss adds the surge.
 */

export const LEVEL_SECONDS = 60
export const RUN_SECONDS = 5
export const STORM_START = 3
export const SITE_BONUS = 1.25
export const MIN_REPLICAS = 1
export const MAX_REPLICAS = 3

export type ZoneId = 'basalt' | 'coral' | 'mist'
export type ServiceId = 'edge' | 'app' | 'data'
export type LinkId = 'edgeApp' | 'appData'
export type MissingPart = 'place' | 'link' | null
export type ChapterId = 1 | 2 | 3
export type TwistId = 'calm' | 'surge' | 'storm' | 'double'

export type ZoneDef = {
  id: ZoneId
  letter: 'A' | 'B' | 'C'
  name: string
  bonus: ServiceId
}

export type ServiceDef = {
  id: ServiceId
  label: string
  name: string
  baseCapacity: number
  cost: number
}

export type Slot = {
  zone: ZoneId | null
  replicas: number
}

export type Build = Record<ServiceId, Slot>

export type Links = {
  edgeApp: boolean
  appData: boolean
}

export type LinkDef = {
  id: LinkId
  from: ServiceId
  to: ServiceId
  label: string
}

export type LevelDef = {
  id: number
  chapter: ChapterId
  title: string
  subtitle: string
  traffic: number
  slaTarget: number
  budget: number
  twoStarCost: number
  threeStarCost: number
  /** First island hit by the storm, if any. */
  stormZone: ZoneId | null
  /** Second island hit at the same time. Only chapter three uses it. */
  secondStormZone: ZoneId | null
  /** Traffic multiplier after STORM_START. 1 means no surge. */
  surge: number
  boss: boolean
  seed: number
  brief: string
}

export type ChapterDef = {
  id: ChapterId
  title: string
  twist: Exclude<TwistId, 'calm'>
  tagline: string
}

export type RunResult = {
  passed: boolean
  sla: number
  cost: number
  budget: number
  traffic: number
  surge: number
  lateTraffic: number
  capacityCalm: number
  /** Capacity during the late phase: storm and/or surge. */
  capacityStorm: number
  queueAt: ServiceId | null
  downAt: ServiceId | null
  bottleneck: ServiceId | null
  missing: MissingPart
  reason: string
  stars: 0 | 1 | 2 | 3
}

export const ZONES: readonly ZoneDef[] = [
  { id: 'basalt', letter: 'A', name: 'BASALT', bonus: 'app' },
  { id: 'coral', letter: 'B', name: 'CORAL', bonus: 'data' },
  { id: 'mist', letter: 'C', name: 'MIST', bonus: 'edge' },
]

export const SERVICES: readonly ServiceDef[] = [
  { id: 'edge', label: 'LINK', name: 'Gateway', baseCapacity: 60, cost: 40 },
  { id: 'app', label: 'CORE', name: 'Application', baseCapacity: 80, cost: 80 },
  { id: 'data', label: 'DATA', name: 'Database', baseCapacity: 75, cost: 110 },
]

export const SERVICE_BY_ID: Record<ServiceId, ServiceDef> = {
  edge: SERVICES[0],
  app: SERVICES[1],
  data: SERVICES[2],
}

export const ZONE_BY_ID: Record<ZoneId, ZoneDef> = {
  basalt: ZONES[0],
  coral: ZONES[1],
  mist: ZONES[2],
}

export const SERVICE_IDS: readonly ServiceId[] = ['edge', 'app', 'data']

export const LINK_DEFS: readonly LinkDef[] = [
  { id: 'edgeApp', from: 'edge', to: 'app', label: 'LINK → CORE' },
  { id: 'appData', from: 'app', to: 'data', label: 'CORE → DATA' },
]

export const CHAPTERS: readonly ChapterDef[] = [
  {
    id: 1,
    title: 'CURRENTS',
    twist: 'surge',
    tagline: 'Traffic rises late',
  },
  {
    id: 2,
    title: 'TYPHOON',
    twist: 'storm',
    tagline: 'One island goes dark',
  },
  {
    id: 3,
    title: 'BLACK TIDE',
    twist: 'double',
    tagline: 'Two islands go dark',
  },
]

const level = (
  id: number,
  chapter: ChapterId,
  title: string,
  subtitle: string,
  traffic: number,
  slaTarget: number,
  budget: number,
  twoStarCost: number,
  threeStarCost: number,
  stormZone: ZoneId | null,
  secondStormZone: ZoneId | null,
  surge: number,
  seed: number,
  brief: string,
): LevelDef => ({
  id,
  chapter,
  title,
  subtitle,
  traffic,
  slaTarget,
  budget,
  twoStarCost,
  threeStarCost,
  stormZone,
  secondStormZone,
  surge,
  boss: id === 12,
  seed,
  brief,
})

export const LEVELS: readonly LevelDef[] = [
  level(1, 1, 'STILL WATER', 'Find the high ground', 76, 0.96, 460, 340, 260, null, null, 1, 1041,
    'Place LINK, CORE and DATA on their bonus islands. Hold 96% within $460.'),
  level(2, 1, 'RIP', 'Current picks up late', 88, 0.9, 470, 410, 350, null, null, 1.1, 2210,
    'A surge lifts traffic late. Reinforce LINK. Hold 90% within $470.'),
  level(3, 1, 'CROSSWIND', 'The surge bites harder', 98, 0.92, 520, 450, 380, null, null, 1.2, 3341,
    'Surge hits harder. Two DATA replicas keep the chain fed. Hold 92%.'),
  level(4, 1, 'HIGH TIDE', 'Ride the whole current', 120, 0.95, 610, 520, 460, null, null, 1.15, 4451,
    'Full current. Two replicas per tier. Hold 95% within $610.'),
  level(5, 2, 'TYPHOON', 'One island goes dark', 96, 0.95, 500, 420, 350, 'basalt', null, 1, 5561,
    'A typhoon greys BASALT. Reinforce CORE before it lands. Hold 95%.'),
  level(6, 2, 'LANDFALL', 'The edge takes the hit', 110, 0.96, 560, 530, 500, 'mist', null, 1, 6673,
    'MIST takes the hit. LINK needs three replicas. Hold 96%.'),
  level(7, 2, 'BLACK RAIN', 'DATA is in the eye', 128, 0.97, 650, 610, 570, 'coral', null, 1, 7789,
    'The storm hits DATA. Three database replicas keep 97%.'),
  level(8, 2, 'EYE', 'CORE holds the centre', 150, 0.975, 700, 620, 540, 'basalt', null, 1, 8893,
    'Eye wall on BASALT. CORE carries the load. Hold 97.5%.'),
  level(9, 3, 'TWIN TIDE', 'Two storms, one build', 100, 0.95, 680, 620, 570, 'basalt', 'coral', 1, 9901,
    'Twin storms grey BASALT and CORAL. Hold 95%.'),
  level(10, 3, 'SPLIT', 'A and C go dark', 116, 0.96, 680, 630, 580, 'basalt', 'mist', 1, 10103,
    'Typhoon splits BASALT and MIST. Hold 96%.'),
  level(11, 3, 'RIPTIDE', 'B and C go dark', 132, 0.97, 720, 660, 610, 'coral', 'mist', 1, 11213,
    'CORAL and MIST go dark together. Hold 97%.'),
  level(12, 3, 'NEXUS', 'Boss: storms and surge', 170, 0.98, 800, 740, 690, 'basalt', 'coral', 1.15, 12347,
    'Boss: twin storms and a surge. Every tier at three replicas.'),
]

export function zoneAt(zone: ZoneId): ZoneDef {
  return ZONE_BY_ID[zone]
}

export function serviceAt(service: ServiceId): ServiceDef {
  return SERVICE_BY_ID[service]
}

export function levelAt(index: number): LevelDef {
  return LEVELS[Math.min(LEVELS.length - 1, Math.max(0, index))]
}

export function levelById(id: number): LevelDef | undefined {
  return LEVELS.find((entry) => entry.id === id)
}

export function chapterAt(id: ChapterId): ChapterDef {
  return CHAPTERS[id - 1] ?? CHAPTERS[0]
}

export function isBossLevel(levelDef: LevelDef): boolean {
  return levelDef.boss
}

export function surgeOf(levelDef: LevelDef): number {
  return Math.max(1, levelDef.surge)
}

/** Every island hit in the same late phase. */
export function stormZonesOf(levelDef: LevelDef): ZoneId[] {
  const zones: ZoneId[] = []
  if (levelDef.stormZone !== null) zones.push(levelDef.stormZone)
  if (
    levelDef.secondStormZone !== null &&
    levelDef.secondStormZone !== levelDef.stormZone
  ) {
    zones.push(levelDef.secondStormZone)
  }
  return zones
}

export function isStormZone(levelDef: LevelDef, zone: ZoneId): boolean {
  return stormZonesOf(levelDef).includes(zone)
}

export function lateTrafficOf(levelDef: LevelDef): number {
  return levelDef.traffic * surgeOf(levelDef)
}

/** The newest rule a level asks the player to handle. */
export function twistOf(levelDef: LevelDef): TwistId {
  if (levelDef.secondStormZone !== null) return 'double'
  if (levelDef.stormZone !== null) return 'storm'
  if (surgeOf(levelDef) > 1) return 'surge'
  return 'calm'
}

export function createBuild(replicas?: Partial<Record<ServiceId, number>>): Build {
  return {
    edge: { zone: null, replicas: replicas?.edge ?? MIN_REPLICAS },
    app: { zone: null, replicas: replicas?.app ?? MIN_REPLICAS },
    data: { zone: null, replicas: replicas?.data ?? MIN_REPLICAS },
  }
}

export function cloneBuild(build: Build): Build {
  return {
    edge: { zone: build.edge.zone, replicas: build.edge.replicas },
    app: { zone: build.app.zone, replicas: build.app.replicas },
    data: { zone: build.data.zone, replicas: build.data.replicas },
  }
}

export function emptyLinks(): Links {
  return { edgeApp: false, appData: false }
}

export function allLinks(): Links {
  return { edgeApp: true, appData: true }
}

export function linkForPair(a: ServiceId, b: ServiceId): LinkId | null {
  if ((a === 'edge' && b === 'app') || (a === 'app' && b === 'edge')) return 'edgeApp'
  if ((a === 'app' && b === 'data') || (a === 'data' && b === 'app')) return 'appData'
  return null
}

export function linksReady(links: Links): boolean {
  return links.edgeApp && links.appData
}

export function placementComplete(build: Build): boolean {
  return SERVICE_IDS.every((id) => build[id].zone !== null)
}

export function canRun(build: Build, links: Links): boolean {
  return placementComplete(build) && linksReady(links)
}

export function costOf(build: Build): number {
  return SERVICE_IDS.reduce(
    (total, id) =>
      total + (build[id].zone === null ? 0 : SERVICE_BY_ID[id].cost * build[id].replicas),
    0,
  )
}

export function isSiteBonus(service: ServiceId, zone: ZoneId | null): boolean {
  return zone !== null && ZONE_BY_ID[zone].bonus === service
}

/**
 * Capacity of one tier. A storm removes one replica's worth of capacity from
 * the building whose island is hit; a second copy keeps it alive.
 */
export function capacityFor(
  service: ServiceId,
  slot: Slot,
  stormZones: readonly ZoneId[],
  stormActive: boolean,
): number {
  if (slot.zone === null) return 0
  const copies =
    stormActive && stormZones.includes(slot.zone)
      ? Math.max(0, slot.replicas - 1)
      : slot.replicas
  const bonus = isSiteBonus(service, slot.zone) ? SITE_BONUS : 1
  return copies * SERVICE_BY_ID[service].baseCapacity * bonus
}

export function capacitiesFor(
  build: Build,
  stormZones: readonly ZoneId[],
  stormActive: boolean,
): Record<ServiceId, number> {
  return {
    edge: capacityFor('edge', build.edge, stormZones, stormActive),
    app: capacityFor('app', build.app, stormZones, stormActive),
    data: capacityFor('data', build.data, stormZones, stormActive),
  }
}

function weakestService(capacities: Record<ServiceId, number>): ServiceId {
  return SERVICE_IDS.reduce(
    (weakest, id) => (capacities[id] < capacities[weakest] ? id : weakest),
    'edge' as ServiceId,
  )
}

export function weakestTier(
  build: Build,
  stormZones: readonly ZoneId[],
  stormActive: boolean,
): ServiceId {
  return weakestService(capacitiesFor(build, stormZones, stormActive))
}

export function pathCapacity(
  build: Build,
  links: Links,
  stormZones: readonly ZoneId[],
  stormActive: boolean,
): number {
  if (!canRun(build, links)) return 0
  const capacities = capacitiesFor(build, stormZones, stormActive)
  return Math.min(capacities.edge, capacities.app, capacities.data)
}

export function starsForCost(levelDef: LevelDef, cost: number): 0 | 1 | 2 | 3 {
  if (cost <= levelDef.threeStarCost) return 3
  if (cost <= levelDef.twoStarCost) return 2
  if (cost <= levelDef.budget) return 1
  return 0
}

export function evaluate(build: Build, links: Links, levelDef: LevelDef): RunResult {
  const cost = costOf(build)
  const placed = placementComplete(build)
  const linked = linksReady(links)
  const missing: MissingPart = !placed ? 'place' : !linked ? 'link' : null
  const complete = missing === null
  const stormZones = stormZonesOf(levelDef)
  const calm = capacitiesFor(build, stormZones, false)
  const late = capacitiesFor(build, stormZones, true)
  const capacityCalm = complete ? Math.min(calm.edge, calm.app, calm.data) : 0
  const capacityStorm = complete ? Math.min(late.edge, late.app, late.data) : 0
  const surge = surgeOf(levelDef)
  const lateTraffic = levelDef.traffic * surge
  const hasLatePhase = stormZones.length > 0 || surge > 1
  const calmSeconds = hasLatePhase ? STORM_START : RUN_SECONDS
  const lateSeconds = RUN_SECONDS - calmSeconds
  const calmRatio = complete ? Math.min(1, capacityCalm / levelDef.traffic) : 0
  const lateRatio = complete ? Math.min(1, capacityStorm / lateTraffic) : 0
  const sla =
    (calmRatio * calmSeconds + lateRatio * lateSeconds) / RUN_SECONDS

  const calmBottleneck = weakestService(calm)
  const lateBottleneck = weakestService(late)
  const downId = SERVICE_IDS.find(
    (id) =>
      late[id] === 0 &&
      build[id].zone !== null &&
      stormZones.includes(build[id].zone),
  )
  const queueAt =
    complete && calmRatio < 1
      ? calmBottleneck
      : complete && lateRatio < 1
        ? lateBottleneck
        : null
  const bottleneck = complete ? (queueAt ?? calmBottleneck) : null
  const budgetPass = cost <= levelDef.budget
  const slaPass = sla + 1e-9 >= levelDef.slaTarget
  const passed = complete && budgetPass && slaPass
  const stars = passed ? starsForCost(levelDef, cost) : 0

  let reason = 'SLA held.'
  if (missing === 'place') reason = 'Place three services.'
  else if (missing === 'link') reason = 'Connect the chain.'
  else if (downId) {
    const zone = build[downId].zone
    reason = `${SERVICE_BY_ID[downId].label} down on ${zone ? ZONE_BY_ID[zone].name : 'the storm'}.`
  } else if (!slaPass) {
    if (queueAt === null) {
      reason = 'SLA missed.'
    } else if (surge > 1 && stormZones.length === 0) {
      reason = `${SERVICE_BY_ID[queueAt].label} can't hold the surge.`
    } else {
      reason = `${SERVICE_BY_ID[queueAt].label} is the bottleneck.`
    }
  } else if (!budgetPass) {
    reason = `$${cost} > $${levelDef.budget} budget.`
  }

  return {
    passed,
    sla,
    cost,
    budget: levelDef.budget,
    traffic: levelDef.traffic,
    surge,
    lateTraffic,
    capacityCalm,
    capacityStorm,
    queueAt,
    downAt: downId ?? null,
    bottleneck,
    missing,
    reason,
    stars,
  }
}

export function formatClock(ms: number): string {
  const safe = Math.max(0, ms)
  const total = Math.ceil(safe / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '—'
  const value = Math.round(Math.min(1, Math.max(0, ratio)) * 1000) / 10
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`
}

export function formatCost(cost: number): string {
  return `$${Math.round(cost)}`
}

export function totalStars(stars: readonly number[]): number {
  return stars.reduce((sum, value) => sum + value, 0)
}

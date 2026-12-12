/**
 * Archipelago — pure rules for the Phaser prototype.
 *
 * One gateway (LINK), one application tier (CORE) and one database (DATA)
 * live on three islands. Replicas add capacity and survive a zone failure.
 * The scene owns animation; this module owns cost, capacity and SLA.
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
  title: string
  subtitle: string
  traffic: number
  slaTarget: number
  budget: number
  twoStarCost: number
  threeStarCost: number
  stormZone: ZoneId | null
  seed: number
  brief: string
}

export type RunResult = {
  passed: boolean
  sla: number
  cost: number
  budget: number
  traffic: number
  capacityCalm: number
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

export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    title: 'Still Water',
    subtitle: 'Find the high ground',
    traffic: 76,
    slaTarget: 0.96,
    budget: 460,
    twoStarCost: 340,
    threeStarCost: 260,
    stormZone: null,
    seed: 1041,
    brief: 'Place LINK, CORE and DATA. Hold 96% within $460.',
  },
  {
    id: 2,
    title: 'Typhoon',
    subtitle: 'One island goes dark',
    traffic: 92,
    slaTarget: 0.97,
    budget: 450,
    twoStarCost: 410,
    threeStarCost: 380,
    stormZone: 'basalt',
    seed: 2210,
    brief: 'A storm will grey BASALT. Keep 97% within $450.',
  },
  {
    id: 3,
    title: 'Black Tide',
    subtitle: 'The edge is hit',
    traffic: 152,
    slaTarget: 0.985,
    budget: 600,
    twoStarCost: 560,
    threeStarCost: 520,
    stormZone: 'mist',
    seed: 3341,
    brief: 'Traffic spikes. MIST will fail. Hold 98.5% within $600.',
  },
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
 * the building whose primary island is hit; a second copy keeps it alive.
 */
export function capacityFor(
  service: ServiceId,
  slot: Slot,
  stormZone: ZoneId | null,
  stormActive: boolean,
): number {
  if (slot.zone === null) return 0
  const copies =
    stormActive && stormZone !== null && slot.zone === stormZone
      ? Math.max(0, slot.replicas - 1)
      : slot.replicas
  const bonus = isSiteBonus(service, slot.zone) ? SITE_BONUS : 1
  return copies * SERVICE_BY_ID[service].baseCapacity * bonus
}

export function capacitiesFor(
  build: Build,
  stormZone: ZoneId | null,
  stormActive: boolean,
): Record<ServiceId, number> {
  return {
    edge: capacityFor('edge', build.edge, stormZone, stormActive),
    app: capacityFor('app', build.app, stormZone, stormActive),
    data: capacityFor('data', build.data, stormZone, stormActive),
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
  stormZone: ZoneId | null,
  stormActive: boolean,
): ServiceId {
  return weakestService(capacitiesFor(build, stormZone, stormActive))
}

export function pathCapacity(
  build: Build,
  links: Links,
  stormZone: ZoneId | null,
  stormActive: boolean,
): number {
  if (!canRun(build, links)) return 0
  const capacities = capacitiesFor(build, stormZone, stormActive)
  return Math.min(capacities.edge, capacities.app, capacities.data)
}

export function starsForCost(level: LevelDef, cost: number): 0 | 1 | 2 | 3 {
  if (cost <= level.threeStarCost) return 3
  if (cost <= level.twoStarCost) return 2
  if (cost <= level.budget) return 1
  return 0
}

export function evaluate(build: Build, links: Links, level: LevelDef): RunResult {
  const cost = costOf(build)
  const placed = placementComplete(build)
  const linked = linksReady(links)
  const missing: MissingPart = !placed ? 'place' : !linked ? 'link' : null
  const complete = missing === null
  const calm = capacitiesFor(build, level.stormZone, false)
  const storm = capacitiesFor(build, level.stormZone, true)
  const capacityCalm = complete ? Math.min(calm.edge, calm.app, calm.data) : 0
  const capacityStorm = complete ? Math.min(storm.edge, storm.app, storm.data) : 0

  const calmSeconds = level.stormZone ? STORM_START : RUN_SECONDS
  const stormSeconds = RUN_SECONDS - calmSeconds
  const calmRatio = complete ? Math.min(1, capacityCalm / level.traffic) : 0
  const stormRatio = complete ? Math.min(1, capacityStorm / level.traffic) : 0
  const sla =
    (calmRatio * calmSeconds + stormRatio * stormSeconds) / RUN_SECONDS

  const calmBottleneck = weakestService(calm)
  const stormBottleneck = weakestService(storm)
  const downId = SERVICE_IDS.find(
    (id) => storm[id] === 0 && build[id].zone !== null && build[id].zone === level.stormZone,
  )
  const queueAt =
    complete && calmRatio < 1
      ? calmBottleneck
      : complete && stormRatio < 1
        ? stormBottleneck
        : null
  const bottleneck = complete ? (queueAt ?? calmBottleneck) : null
  const budgetPass = cost <= level.budget
  const slaPass = sla + 1e-9 >= level.slaTarget
  const passed = complete && budgetPass && slaPass
  const stars = passed ? starsForCost(level, cost) : 0

  let reason = 'SLA held.'
  if (missing === 'place') reason = 'Place three services.'
  else if (missing === 'link') reason = 'Connect the chain.'
  else if (downId) {
    const zone = build[downId].zone
    reason = `${SERVICE_BY_ID[downId].label} down on ${zone ? ZONE_BY_ID[zone].name : 'the storm'}.`
  } else if (!slaPass) {
    reason =
      queueAt === null
        ? 'SLA missed.'
        : `${SERVICE_BY_ID[queueAt].label} is the bottleneck.`
  } else if (!budgetPass) {
    reason = `$${cost} > $${level.budget} budget.`
  }

  return {
    passed,
    sla,
    cost,
    budget: level.budget,
    traffic: level.traffic,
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

export type Chapter = 1 | 2 | 3

export type ServiceKind =
  | 'identity'
  | 'payments'
  | 'transport'
  | 'health'
  | 'education'
  | 'emergency'

export type BuildingKind = ServiceKind | 'cache'

export type DistrictId =
  | 'center'
  | 'north'
  | 'river'
  | 'station'
  | 'port'
  | 'industry'

export type District = {
  id: DistrictId
  name: string
  short: string
  note: string
  x: number
  y: number
  width: number
  height: number
}

export type PaletteEntry = {
  kind: BuildingKind
  limit: number
}

export type LevelTarget = {
  coverage: number
  latencyMs: number
  accessibility?: number
  security?: number
  budget: number
}

export type LevelEvent =
  | {
      kind: 'spike'
      atTick: number
      duration: number
      service: ServiceKind
      multiplier: number
      label: string
    }
  | {
      kind: 'isolate'
      atTick: number
      duration: number
      district: DistrictId
      label: string
    }
  | {
      kind: 'brownout'
      atTick: number
      duration: number
      service: ServiceKind
      capacityMultiplier: number
      label: string
    }
  | {
      kind: 'breach'
      atTick: number
      duration: number
      capacityMultiplier: number
      label: string
    }

export type BuildFeature = 'links' | 'boost' | 'access' | 'reserve' | 'secure'

export type DemandEntry = {
  district: DistrictId
  service: ServiceKind
  amount: number
}

export type StartingBuilding = {
  kind: BuildingKind
  district: DistrictId
  boost?: boolean
  accessible?: boolean
  secure?: boolean
  reserve?: boolean
}

export type Level = {
  id: number
  chapter: Chapter
  title: string
  subtitle: string
  brief: string
  objective: string
  mechanic: string
  hint: string
  debrief: string
  features: BuildFeature[]
  palette: PaletteEntry[]
  demand: DemandEntry[]
  target: LevelTarget
  events: LevelEvent[]
  startingBuildings?: StartingBuilding[]
  startingLinks?: Array<[DistrictId, DistrictId]>
}

export type BuildBuilding = {
  id: string
  kind: BuildingKind
  district: DistrictId
  boost: boolean
  accessible: boolean
  secure: boolean
  reserve: boolean
}

export type BuildLink = {
  id: string
  a: DistrictId
  b: DistrictId
}

export type BuildState = {
  buildings: BuildBuilding[]
  links: BuildLink[]
}

export type CheckId = 'coverage' | 'latency' | 'access' | 'security' | 'budget'

export type Check = {
  id: CheckId
  label: string
  value: number
  target: number
  unit: 'percent' | 'ms' | 'credits'
  pass: boolean
  detail: string
}

export type BuildingStat = {
  id: string
  kind: BuildingKind
  district: DistrictId
  served: number
  dropped: number
  peakQueue: number
  latencyMs: number
  accessibleServed: number
  secureServed: number
}

export type DistrictStat = {
  district: DistrictId
  demand: number
  served: number
  dropped: number
  peakQueue: number
  accessibleServed: number
  secureServed: number
  downTicks: number
}

export type TickDistrictState = {
  demand: number
  served: number
  queued: number
  down: boolean
}

export type TickSnapshot = {
  tick: number
  demand: number
  served: number
  dropped: number
  queue: number
  latencyMs: number
  accessibleServed: number
  secureServed: number
  event: string | null
  isolated: DistrictId[]
  districts: Record<DistrictId, TickDistrictState>
}

export type DaySimulation = {
  levelId: number
  ticks: TickSnapshot[]
  buildCost: number
  opsCost: number
  totalCost: number
  budget: number
  demand: number
  served: number
  dropped: number
  coverage: number
  latencyMs: number
  accessibility: number
  security: number
  peakQueue: number
  checks: Check[]
  failures: string[]
  diagnostic: string
  score: number
  stars: 0 | 1 | 2 | 3
  passed: boolean
  buildings: BuildingStat[]
  districts: DistrictStat[]
}

export type CivicRunOutcome = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  timeMs: number
  costRatio: number
  peakQueue: number
}

export type LevelStatus = 'locked' | 'unlocked' | 'in_progress' | 'completed'

export type LevelProgress = {
  status: LevelStatus
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  timeMs?: number
  completedAt?: string | null
}

export type CivicGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type CivicProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'civic-stack': CivicGameProgress
  }
}

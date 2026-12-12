export type Chapter = 1 | 2 | 3

export type DecisionKind =
  | 'machines'
  | 'buffer'
  | 'staffing'
  | 'energy'
  | 'routing'
  | 'automation'

export type EventKind = 'failure' | 'energy' | 'supplier' | 'quality'

export type Station = {
  id: string
  name: string
  short: string
  role: string
  baseRate: number
  energyKw: number
  staff: number
}

export type OptionEffect = {
  costPerHour: number
  energyKw: number
  capacityMultiplier: number
  stationId?: string
  stationMultiplier: number
  bufferCapacity: number | null
  yieldBonus: number
  recoveryBonus: number
  energyProtection: number
  disruptionProtection: number
  supplyProtection: number
  staff: number
}

export type DecisionOption = {
  id: string
  label: string
  summary: string
  effect: OptionEffect
}

export type Decision = {
  id: string
  kind: DecisionKind
  label: string
  question: string
  hint: string
  options: DecisionOption[]
}

export type LevelTarget = {
  throughput: number
  budget: number
  maxScrap: number
  maxWip: number
  maxEventLoss: number
}

export type EventResponseEffect = {
  cost: number
  durationDelta: number
  capacityProtection: number
  energyProtection: number
  supplyProtection: number
  scrapPenalty: number
}

export type EventResponse = {
  id: string
  label: string
  summary: string
  feedback: string
  effect: EventResponseEffect
}

export type FactoryEvent = {
  id: string
  atTick: number
  durationTicks: number
  kind: EventKind
  title: string
  detail: string
  stationId?: string
  severity: number
  priceMultiplier: number
  supplyMultiplier: number
  scrapPenalty: number
  responses: EventResponse[]
  lesson: string
}

export type Level = {
  id: number
  chapter: Chapter
  title: string
  subtitle: string
  objective: string
  brief: string
  constraints: string[]
  stations: Station[]
  target: LevelTarget
  baseCostPerHour: number
  baseBuffer: number
  energyPrice: number
  baseScrap: number
  decisions: Decision[]
  events: FactoryEvent[]
  hint: string
  debrief: string
}

export type Build = Record<string, string>

export type EventResponses = Record<string, string>

export type CheckId = 'throughput' | 'cost' | 'scrap' | 'resilience'

export type FactoryCheck = {
  id: CheckId
  label: string
  value: number
  target: number
  unit: 'ед./ч' | '₽/ч' | '%' | 'ед.'
  pass: boolean
}

export type ScoreBreakdown = {
  throughput: number
  efficiency: number
  resilience: number
  cost: number
}

export type StationResult = {
  id: string
  name: string
  short: string
  role: string
  capacityPerHour: number
  processed: number
  utilization: number
  avgQueue: number
  maxQueue: number
  blockedTicks: number
  starvedTicks: number
}

export type EventStatus = 'passed' | 'degraded' | 'failed'

export type EventResult = {
  id: string
  title: string
  kind: EventKind
  atTick: number
  durationTicks: number
  responseLabel: string
  responseFeedback: string
  status: EventStatus
  lossUnits: number
  cost: number
  detail: string
}

export type TickPoint = {
  tick: number
  output: number
  good: number
  wip: number
  priceFactor: number
}

export type Simulation = {
  levelId: number
  configured: boolean
  finished: boolean
  pendingEventId: string | null
  elapsedTicks: number
  throughput: number
  outputUnits: number
  scrapRate: number
  wipAvg: number
  wipMax: number
  costPerHour: number
  operatingCost: number
  energyKwh: number
  energyCost: number
  responseCost: number
  staff: number
  energyKw: number
  bufferCapacity: number
  bottleneckId: string
  bottleneckName: string
  stations: StationResult[]
  events: EventResult[]
  checks: FactoryCheck[]
  score: number
  stars: 0 | 1 | 2 | 3
  breakdown: ScoreBreakdown
  failures: string[]
  timeline: TickPoint[]
}

export type LinePreview = {
  configured: boolean
  capacityPerHour: number
  bottleneckId: string
  bottleneckName: string
  costPerHour: number
  operatingCost: number
  energyCost: number
  energyKw: number
  staff: number
  bufferCapacity: number
  stations: Array<{
    id: string
    name: string
    short: string
    capacityPerHour: number
  }>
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

export type FlowGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type FlowProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'flow-factory': FlowGameProgress
  }
}

export type RunOutcome = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  timeMs: number
  costRatio: number
  eventLoss: number
}

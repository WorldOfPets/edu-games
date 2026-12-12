import type {
  Build,
  Decision,
  DecisionOption,
  DemandPoint,
  EventResult,
  Level,
  LevelEvent,
  ScoreBreakdown,
  Simulation,
  SlaCheck,
} from './types'

type SelectedOption = {
  decision: Decision
  option: DecisionOption
}

const EPSILON = 1e-9

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function selectedOptions(level: Level, build: Build): SelectedOption[] {
  const selected: SelectedOption[] = []
  for (const decision of level.decisions) {
    const option = decision.options.find((candidate) => candidate.id === build[decision.id])
    if (option) selected.push({ decision, option })
  }
  return selected
}

export function isBuildComplete(level: Level, build: Build): boolean {
  return level.decisions.every((decision) =>
    decision.options.some((option) => option.id === build[decision.id]),
  )
}

export function estimateCost(level: Level, build: Build): number {
  return selectedOptions(level, build).reduce(
    (total, selected) => total + selected.option.effect.costMonthly,
    level.workload.baseCostMonthly,
  )
}

function layerZones(selected: SelectedOption[], layer: Decision['layer']): number {
  const values = selected
    .filter((item) => item.decision.layer === layer)
    .map((item) => item.option.effect.zones)
  return values.length > 0 ? Math.max(...values) : 1
}

function eventMax(events: LevelEvent[], pick: (event: LevelEvent) => number | undefined): number {
  return Math.max(0, ...events.map((event) => pick(event) ?? 0))
}

function eventPeakMultiplier(events: LevelEvent[]): number {
  return Math.max(1, ...events.map((event) => event.trafficMultiplier ?? 1))
}

function eventResultStatus(
  event: LevelEvent,
  context: {
    successRate: number
    p95Ms: number
    zones: number
    cacheHitRate: number
    effectiveCacheHit: number
    protection: number
    queueBuffer: boolean
    failoverSeconds: number
    rpoSeconds: number | null
    targetRpo: number | undefined
    consistent: boolean
    oncall: boolean
    target: Level['target']
  },
): EventResult {
  const { target } = context
  let status: EventResult['status'] = 'passed'

  switch (event.kind) {
    case 'spike': {
      const successPass = context.successRate + EPSILON >= target.successRate
      const latencyPass = context.p95Ms <= target.p95Ms
      if (successPass && latencyPass) status = 'passed'
      else if (successPass || context.successRate >= target.successRate * 0.97) status = 'degraded'
      else status = 'failed'
      break
    }
    case 'zone': {
      const required = event.requiresZones ?? 2
      status =
        context.zones >= required && context.successRate + EPSILON >= target.successRate
          ? 'passed'
          : context.zones >= required
            ? 'degraded'
            : 'failed'
      break
    }
    case 'cache': {
      const protectedEnough = context.protection >= 0.5
      const hitEnough = context.effectiveCacheHit >= 0.35
      status = context.cacheHitRate > 0 && (protectedEnough || hitEnough) ? 'passed' : 'failed'
      break
    }
    case 'queue': {
      status = context.queueBuffer ? 'passed' : 'failed'
      break
    }
    case 'failover': {
      const budget = event.failoverBudgetSeconds ?? 60
      status =
        context.failoverSeconds <= budget
          ? 'passed'
          : context.failoverSeconds <= budget * 2
            ? 'degraded'
            : 'failed'
      break
    }
    case 'backup': {
      if (context.rpoSeconds === null) status = 'failed'
      else if (context.rpoSeconds <= (context.targetRpo ?? 3600)) status = 'passed'
      else status = 'degraded'
      break
    }
    case 'consistency': {
      status = context.consistent ? 'passed' : 'failed'
      break
    }
    case 'oncall': {
      status = context.oncall ? 'passed' : 'failed'
      break
    }
    case 'latency': {
      status = context.p95Ms <= target.p95Ms ? 'passed' : 'degraded'
      break
    }
  }

  return {
    id: event.id,
    title: event.title,
    time: event.time,
    status,
    detail: status === 'passed' ? event.message : event.failure,
  }
}

function emptySimulation(level: Level): Simulation {
  return {
    levelId: level.id,
    complete: false,
    peakRps: 0,
    capacityRps: 0,
    servedRps: 0,
    droppedRps: 0,
    successRate: 0,
    p95Ms: 0,
    availability: 0,
    monthlyCost: estimateCost(level, {}),
    zones: 1,
    failoverSeconds: 0,
    rtoSeconds: 0,
    rpoSeconds: null,
    cacheHitRate: 0,
    complexity: level.workload.baseComplexity,
    checks: [],
    events: [],
    score: 0,
    stars: 0,
    breakdown: { sla: 0, economy: 0, resilience: 0, simplicity: 0 },
    failures: ['Не все решения приняты.'],
  }
}

export function simulateLevel(level: Level, build: Build): Simulation {
  if (!isBuildComplete(level, build)) return emptySimulation(level)

  const selected = selectedOptions(level, build)
  const { workload, target, events } = level

  const appCapacity =
    workload.baseCapacityRps +
    sum(selected.map((item) => item.option.effect.capacityRps))
  const dbCapacity = sum(selected.map((item) => item.option.effect.dbCapacityRps))
  const cacheHitRate = clamp(
    sum(selected.map((item) => item.option.effect.cacheHitRate)),
    0,
    0.85,
  )
  const protection = Math.max(
    0,
    ...selected.map((item) => item.option.effect.cacheDropProtection),
  )
  const successPenalty = sum(
    selected.map((item) => item.option.effect.successPenalty),
  )
  const queueBuffer = selected.some((item) => item.option.effect.queueBuffer)
  const dataSelection = selected.find(
    (item) => item.decision.layer === 'data' && item.option.effect.dbCapacityRps > 0,
  )
  const consistent = selected.some(
    (item) => item.decision.layer === 'data' && item.option.effect.consistent,
  )
  const oncall = selected.some((item) => item.option.effect.oncall)
  const observability = Math.max(
    0,
    ...selected.map((item) => item.option.effect.observability),
  )
  const drReduction = Math.max(
    0,
    ...selected.map((item) => item.option.effect.drReductionSeconds),
  )

  const baseFailover = dataSelection?.option.effect.failoverSeconds ?? 900
  const opsFailoverDelta = sum(
    selected
      .filter((item) => item.decision.layer === 'ops')
      .map((item) => item.option.effect.failoverSeconds),
  )
  const failoverSeconds = Math.max(0, baseFailover + opsFailoverDelta)

  const backupOptions = selected.filter((item) => item.option.effect.backups)
  const rpoSeconds =
    backupOptions.length > 0
      ? Math.min(...backupOptions.map((item) => item.option.effect.rpoSeconds))
      : null

  const computeZones = layerZones(selected, 'compute')
  const dataZones = layerZones(selected, 'data')
  const cacheProviders = selected.filter(
    (item) => item.option.effect.cacheHitRate > 0,
  )
  const cacheZones =
    cacheHitRate > 0 && cacheProviders.length > 0
      ? Math.max(...cacheProviders.map((item) => item.option.effect.zones))
      : Number.POSITIVE_INFINITY
  const queueProviders = selected.filter((item) => item.option.effect.queueBuffer)
  const queueZones =
    queueBuffer && queueProviders.length > 0
      ? Math.max(...queueProviders.map((item) => item.option.effect.zones))
      : Number.POSITIVE_INFINITY
  const zones = Math.max(1, Math.min(computeZones, dataZones, cacheZones, queueZones))

  const trafficMultiplier = eventPeakMultiplier(events)
  const queueEvent = events.find((event) => event.requiresQueue)
  const missingQueue = Boolean(queueEvent) && !queueBuffer
  const queuePenalty = missingQueue ? (queueEvent?.queuePenalty ?? 0.2) : 0
  const peakRps = Math.round(workload.trafficRps * trafficMultiplier * (1 + queuePenalty))

  const cacheDrop = Math.max(0, ...events.map((event) => event.cacheDrop ?? 0))
  const effectiveCacheHit = Math.max(0, cacheHitRate - cacheDrop * (1 - protection))
  const dbSupportedRps = dbCapacity / Math.max(0.2, 1 - effectiveCacheHit)
  const capacityLoss = eventMax(events, (event) => event.capacityLoss)
  const capacityBeforeLoss = Math.min(appCapacity, dbCapacity > 0 ? dbSupportedRps : 0)
  const lostFraction = capacityLoss > 0 ? Math.min(0.9, capacityLoss / zones) : 0
  const capacityRps = Math.round(capacityBeforeLoss * (1 - lostFraction))

  const queueCushion = queueBuffer ? 0.06 : 0
  const successRate = clamp(
    capacityRps / Math.max(1, peakRps) + queueCushion - successPenalty,
    0,
    1,
  )
  const servedRps = Math.round(peakRps * successRate)
  const droppedRps = Math.max(0, peakRps - servedRps)

  const util = peakRps / Math.max(1, capacityRps)
  const loadPenalty =
    180 * Math.pow(Math.min(util, 1.6), 4) + (util > 1 ? 250 * (util - 1) : 0)
  const latencyBase =
    workload.baseLatencyMs + sum(selected.map((item) => item.option.effect.latencyMs))
  const eventLatency = eventMax(events, (event) => event.latencyPenaltyMs)
  const cachePenalty =
    effectiveCacheHit < 0.32 && cacheDrop > 0
      ? eventMax(events, (event) => event.cachePenaltyMs)
      : 0
  const failoverEvent = events.find((event) => event.requiresFailover)
  const failoverMiss = failoverEvent
    ? failoverSeconds > (failoverEvent.failoverBudgetSeconds ?? 60)
    : false
  const failoverPenalty = failoverMiss ? (failoverEvent?.failoverLatencyMs ?? 400) : 0
  const p95Ms = Math.round(
    latencyBase +
      loadPenalty +
      eventLatency +
      cachePenalty +
      (queueBuffer ? 20 : 0) +
      failoverPenalty,
  )

  const requiredZones = eventMax(events, (event) => event.requiresZones)
  const inconsistent =
    events.some((event) => event.requiresConsistency) && dataSelection
      ? !consistent
      : false
  const missingOncall = events.some((event) => event.requiresOncall) && !oncall
  const zoneBonus = zones >= 3 ? 0.0008 : zones >= 2 ? 0.0004 : 0

  let availability =
    workload.baseAvailability +
    sum(selected.map((item) => item.option.effect.availability)) +
    zoneBonus
  if (failoverMiss) availability -= 0.004
  if (requiredZones > zones) availability -= 0.002 * (requiredZones - zones)
  if (missingQueue) availability -= 0.001
  if (inconsistent) availability -= 0.002
  if (missingOncall) availability -= 0.004
  availability = clamp(availability, 0.9, 0.9999)

  const monthlyCost = estimateCost(level, build)
  const complexity =
    workload.baseComplexity + sum(selected.map((item) => item.option.effect.complexity))
  const rtoSeconds = Math.max(30, failoverSeconds + 120 - drReduction)

  const checks: SlaCheck[] = [
    {
      id: 'success',
      label: 'Успешные запросы',
      value: Number((successRate * 100).toFixed(2)),
      target: Number((target.successRate * 100).toFixed(2)),
      unit: '%',
      pass: successRate + EPSILON >= target.successRate,
    },
    {
      id: 'latency',
      label: 'p95 latency',
      value: p95Ms,
      target: target.p95Ms,
      unit: 'ms',
      pass: p95Ms <= target.p95Ms,
    },
    {
      id: 'availability',
      label: 'Доступность',
      value: Number((availability * 100).toFixed(2)),
      target: Number((target.availability * 100).toFixed(2)),
      unit: '%',
      pass: availability + EPSILON >= target.availability,
    },
  ]

  if (target.rtoSeconds !== undefined) {
    checks.push({
      id: 'rto',
      label: 'Восстановление (RTO)',
      value: rtoSeconds,
      target: target.rtoSeconds,
      unit: 's',
      pass: rtoSeconds <= target.rtoSeconds,
    })
  }

  if (target.rpoSeconds !== undefined) {
    checks.push({
      id: 'rpo',
      label: 'Потеря данных (RPO)',
      value: rpoSeconds,
      target: target.rpoSeconds,
      unit: 's',
      pass: rpoSeconds !== null && rpoSeconds <= target.rpoSeconds,
    })
  }

  const eventResults = events.map((event) =>
    eventResultStatus(event, {
      successRate,
      p95Ms,
      zones,
      cacheHitRate,
      effectiveCacheHit,
      protection,
      queueBuffer,
      failoverSeconds,
      rpoSeconds,
      targetRpo: target.rpoSeconds,
      consistent,
      oncall,
      target,
    }),
  )

  const slaPass = checks.every((check) => check.pass)
  const failures = checks.filter((check) => !check.pass).map((check) => check.label)

  const successScore =
    30 *
    Math.pow(Math.min(1, successRate / Math.max(0.001, target.successRate)), 6)
  const latencyScore =
    p95Ms <= target.p95Ms ? 12 : 12 * Math.pow(target.p95Ms / Math.max(1, p95Ms), 2)
  const availabilityScore =
    availability + EPSILON >= target.availability
      ? 8
      : 8 * Math.min(1, availability / target.availability)
  const slaScore = successScore + latencyScore + availabilityScore

  const costRatio = monthlyCost / target.budget
  const economyScore =
    costRatio <= 1 ? 20 : 20 * Math.max(0, 1 - (costRatio - 1) * 5)

  const resilienceScore = Math.min(
    18,
    zones * 4 +
      (failoverSeconds <= 90 ? 3 : 0) +
      (queueBuffer ? 3 : 0) +
      (backupOptions.length > 0 ? 2 : 0) +
      Math.min(4, observability * 2),
  )

  const simplicityScore =
    complexity <= target.maxComplexity
      ? 12
      : Math.max(0, 12 - (complexity - target.maxComplexity) * 4)

  const breakdown: ScoreBreakdown = {
    sla: Number(slaScore.toFixed(1)),
    economy: Number(economyScore.toFixed(1)),
    resilience: resilienceScore,
    simplicity: simplicityScore,
  }

  const rawScore = Math.round(slaScore + economyScore + resilienceScore + simplicityScore)
  const score = slaPass ? rawScore : Math.min(45, rawScore)
  const stars: Simulation['stars'] = !slaPass ? 0 : score >= 88 ? 3 : score >= 72 ? 2 : 1

  return {
    levelId: level.id,
    complete: true,
    peakRps,
    capacityRps,
    servedRps,
    droppedRps,
    successRate: Number((successRate * 100).toFixed(2)),
    p95Ms,
    availability: Number((availability * 100).toFixed(2)),
    monthlyCost,
    zones,
    failoverSeconds,
    rtoSeconds,
    rpoSeconds,
    cacheHitRate: Number((effectiveCacheHit * 100).toFixed(1)),
    complexity,
    checks,
    events: eventResults,
    score,
    stars,
    breakdown,
    failures,
  }
}

export function demandProfile(level: Level): DemandPoint[] {
  const points: DemandPoint[] = []
  let state = (level.workload.seed >>> 0) || 1

  for (let index = 0; index < 12; index += 1) {
    const hour = index * 2
    const distance = Math.min(
      Math.abs(hour - level.workload.peakHour),
      24 - Math.abs(hour - level.workload.peakHour),
    )
    const shape = 0.6 + 0.4 * Math.cos((distance / 12) * Math.PI)
    state = (state * 1664525 + 1013904223) >>> 0
    const jitter = (state / 4294967296 - 0.5) * 0.08
    const rps = Math.round(
      level.workload.trafficRps * Math.min(1, Math.max(0.35, shape + jitter)),
    )
    points.push({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      rps,
    })
  }

  return points
}

export function starsForScore(score: number): 1 | 2 | 3 {
  if (score >= 88) return 3
  if (score >= 72) return 2
  return 1
}

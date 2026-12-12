import type {
  Build,
  EventResponse,
  EventResponses,
  FactoryEvent,
  Level,
  LinePreview,
  Simulation,
  Station,
  StationResult,
  TickPoint,
} from './types'

const EPSILON = 1e-9
const WARMUP_TICKS = 12
export const FLOW_TICK_COUNT = 60
export const FLOW_SCORE_MAX = {
  throughput: 35,
  efficiency: 20,
  resilience: 20,
  cost: 25,
} as const

type SelectedOption = {
  decisionId: string
  option: Level['decisions'][number]['options'][number]
}

type BuildStats = {
  configured: boolean
  selected: SelectedOption[]
  costPerHour: number
  energyKw: number
  capacityMultiplier: number
  stationMultipliers: Record<string, number>
  bufferCapacity: number
  yieldBonus: number
  recoveryBonus: number
  energyProtection: number
  disruptionProtection: number
  supplyProtection: number
  staff: number
  baseScrap: number
  stationCapacities: Record<string, number>
  totalStationEnergyKw: number
  totalEnergyKw: number
  energyCost: number
  operatingCost: number
  estimatedCost: number
  bottleneck: Station
  bottleneckCapacity: number
}

type StationTotals = {
  processed: number
  capacity: number
  queueSum: number
  maxQueue: number
  blockedTicks: number
  starvedTicks: number
}

type RunResult = {
  finished: boolean
  pendingEventId: string | null
  elapsedTicks: number
  outputUnits: number
  goodUnits: number
  scrapRate: number
  wipAvg: number
  wipMax: number
  energyCost: number
  energyKwh: number
  responseCost: number
  totals: StationTotals[]
  timeline: TickPoint[]
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function round(value: number, digits = 0): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function pickOption(level: Level, build: Build, decisionId: string) {
  const decision = level.decisions.find((item) => item.id === decisionId)
  if (!decision) return undefined
  return decision.options.find((option) => option.id === build[decisionId])
}

export function isBuildComplete(level: Level, build: Build): boolean {
  return level.decisions.every((decision) =>
    decision.options.some((option) => option.id === build[decision.id]),
  )
}

export function responseFor(
  event: FactoryEvent,
  responses: EventResponses,
): EventResponse | undefined {
  const id = responses[event.id]
  if (!id) return undefined
  return event.responses.find((response) => response.id === id)
}

export function effectiveDuration(
  event: FactoryEvent,
  recoveryBonus: number,
  response: EventResponse | undefined,
): number {
  return Math.max(
    0,
    event.durationTicks + (response?.effect.durationDelta ?? 0) - recoveryBonus,
  )
}

function combinedProtection(buildProtection: number, responseProtection: number): number {
  return clamp(1 - (1 - buildProtection) * (1 - responseProtection), 0, 0.95)
}

function buildStats(level: Level, build: Build): BuildStats {
  let costPerHour = 0
  let energyKw = 0
  let capacityMultiplier = 0
  let bufferCapacity = level.baseBuffer
  let yieldBonus = 0
  let recoveryBonus = 0
  let energyProtection = 0
  let disruptionProtection = 0
  let supplyProtection = 0
  let staff = 0

  const selected: SelectedOption[] = []
  const stationMultipliers: Record<string, number> = {}
  for (const station of level.stations) stationMultipliers[station.id] = 1

  for (const decision of level.decisions) {
    const option = pickOption(level, build, decision.id)
    if (!option) continue
    selected.push({ decisionId: decision.id, option })
    const effect = option.effect
    costPerHour += effect.costPerHour
    energyKw += effect.energyKw
    capacityMultiplier += effect.capacityMultiplier
    if (effect.stationId) {
      stationMultipliers[effect.stationId] =
        (stationMultipliers[effect.stationId] ?? 1) * effect.stationMultiplier
    }
    if (effect.bufferCapacity !== null) bufferCapacity = effect.bufferCapacity
    yieldBonus += effect.yieldBonus
    recoveryBonus += effect.recoveryBonus
    energyProtection = Math.max(energyProtection, effect.energyProtection)
    disruptionProtection = Math.max(disruptionProtection, effect.disruptionProtection)
    supplyProtection = Math.max(supplyProtection, effect.supplyProtection)
    staff += effect.staff
  }

  const stationCapacities: Record<string, number> = {}
  for (const station of level.stations) {
    stationCapacities[station.id] = round(
      station.baseRate * (1 + capacityMultiplier) * (stationMultipliers[station.id] ?? 1),
      2,
    )
  }

  const bottleneck = level.stations.reduce((slowest, station) =>
    stationCapacities[station.id] < stationCapacities[slowest.id] ? station : slowest,
  )
  const totalStationEnergyKw = level.stations.reduce(
    (total, station) => total + station.energyKw,
    0,
  )
  const totalEnergyKw = Math.max(0, totalStationEnergyKw + energyKw)
  const energyCost = totalEnergyKw * level.energyPrice
  const operatingCost = level.baseCostPerHour + costPerHour
  const configured = isBuildComplete(level, build)

  return {
    configured,
    selected,
    costPerHour,
    energyKw,
    capacityMultiplier,
    stationMultipliers,
    bufferCapacity,
    yieldBonus,
    recoveryBonus,
    energyProtection,
    disruptionProtection,
    supplyProtection,
    staff,
    baseScrap: clamp(level.baseScrap - yieldBonus, 0.002, 0.2),
    stationCapacities,
    totalStationEnergyKw,
    totalEnergyKw,
    energyCost,
    operatingCost,
    estimatedCost: operatingCost + energyCost,
    bottleneck,
    bottleneckCapacity: stationCapacities[bottleneck.id],
  }
}

export function estimateCost(level: Level, build: Build): number {
  return round(buildStats(level, build).estimatedCost)
}

export function previewLine(level: Level, build: Build): LinePreview {
  const stats = buildStats(level, build)
  return {
    configured: stats.configured,
    capacityPerHour: stats.bottleneckCapacity,
    bottleneckId: stats.bottleneck.id,
    bottleneckName: stats.bottleneck.name,
    costPerHour: round(stats.estimatedCost),
    operatingCost: round(stats.operatingCost),
    energyCost: round(stats.energyCost),
    energyKw: round(stats.totalEnergyKw),
    staff:
      level.stations.reduce((total, station) => total + station.staff, 0) + stats.staff,
    bufferCapacity: stats.bufferCapacity,
    stations: level.stations.map((station) => ({
      id: station.id,
      name: station.name,
      short: station.short,
      capacityPerHour: stats.stationCapacities[station.id],
    })),
  }
}

function runLine(
  level: Level,
  stats: BuildStats,
  events: FactoryEvent[],
  responses: EventResponses,
  pauseAtPending: boolean,
): RunResult {
  const buffers = level.stations.slice(0, -1).map(() => 0)
  const totals: StationTotals[] = level.stations.map(() => ({
    processed: 0,
    capacity: 0,
    queueSum: 0,
    maxQueue: 0,
    blockedTicks: 0,
    starvedTicks: 0,
  }))
  const timeline: TickPoint[] = []
  let outputUnits = 0
  let goodUnits = 0
  let wipSum = 0
  let wipMax = 0
  let energyCost = 0
  let energyKwh = 0
  let elapsedTicks = 0
  const responseCost = events.reduce(
    (total, request) => total + (responseFor(request, responses)?.effect.cost ?? 0),
    0,
  )

  function finish(pendingEventId: string | null): RunResult {
    const finishedUnits = outputUnits
    const scrapRate =
      finishedUnits > EPSILON ? (finishedUnits - goodUnits) / finishedUnits : 0
    return {
      finished: pendingEventId === null && elapsedTicks >= FLOW_TICK_COUNT,
      pendingEventId,
      elapsedTicks,
      outputUnits: round(outputUnits, 2),
      goodUnits: round(goodUnits, 2),
      scrapRate: round(scrapRate, 4),
      wipAvg: round(elapsedTicks > 0 ? wipSum / elapsedTicks : 0, 2),
      wipMax: round(wipMax, 2),
      energyCost: round(energyCost, 2),
      energyKwh: round(energyKwh, 2),
      responseCost,
      totals,
      timeline,
    }
  }

  for (let tick = -WARMUP_TICKS; tick < FLOW_TICK_COUNT; tick += 1) {
    const measured = tick >= 0
    if (measured && pauseAtPending) {
      const pending = events.find(
        (request) => request.atTick === tick && !responseFor(request, responses),
      )
      if (pending) return finish(pending.id)
    }

    let priceFactor = 1
    let lineFactor = 1
    let supplyFactor = 1
    let scrapExtra = 0
    const stationFactors: Record<string, number> = {}

    for (const request of events) {
      if (tick < request.atTick) continue
      const response = responseFor(request, responses)
      const duration = effectiveDuration(request, stats.recoveryBonus, response)
      if (duration <= 0 || tick >= request.atTick + duration) continue
      const capacityProtection = combinedProtection(
        stats.disruptionProtection,
        response?.effect.capacityProtection ?? 0,
      )
      const energyProtection = combinedProtection(
        stats.energyProtection,
        response?.effect.energyProtection ?? 0,
      )
      const energyCapacityProtection = combinedProtection(
        stats.energyProtection,
        response?.effect.capacityProtection ?? 0,
      )
      const supplyProtection = combinedProtection(
        stats.supplyProtection,
        response?.effect.supplyProtection ?? 0,
      )

      scrapExtra += (response?.effect.scrapPenalty ?? 0) + request.scrapPenalty

      if (request.kind === 'failure' && request.stationId) {
        stationFactors[request.stationId] =
          (stationFactors[request.stationId] ?? 1) *
          (1 - request.severity * (1 - capacityProtection))
      } else if (request.kind === 'energy') {
        priceFactor *= 1 + (request.priceMultiplier - 1) * (1 - energyProtection)
        lineFactor *= 1 - request.severity * (1 - energyCapacityProtection)
      } else if (request.kind === 'supplier') {
        supplyFactor *=
          request.supplyMultiplier + (1 - request.supplyMultiplier) * supplyProtection
      }
    }

    scrapExtra = Math.max(-stats.baseScrap, scrapExtra)
    const scrapNow = clamp(stats.baseScrap + scrapExtra, 0.002, 0.35)
    const lastIndex = level.stations.length - 1
    let tickOutput = 0

    for (let index = lastIndex; index >= 0; index -= 1) {
      const station = level.stations[index]
      const nominal = stats.stationCapacities[station.id] / 60
      const stationFactor = stationFactors[station.id] ?? 1
      const supply = index === 0 ? Math.max(0, Math.min(1, supplyFactor)) : 1
      const capacity = nominal * lineFactor * stationFactor * supply
      const input = index === 0 ? Number.POSITIVE_INFINITY : buffers[index - 1]
      const space =
        index === lastIndex
          ? Number.POSITIVE_INFINITY
          : Math.max(0, stats.bufferCapacity - buffers[index])
      const processed = Math.max(0, Math.min(capacity, input, space))

      if (measured) totals[index].processed += processed
      if (measured) {
        totals[index].capacity += nominal
        if (index > 0) {
          const queue = buffers[index - 1]
          totals[index].queueSum += queue
          totals[index].maxQueue = Math.max(totals[index].maxQueue, queue)
        }
        if (processed + EPSILON < capacity) {
          if (space + EPSILON < capacity) totals[index].blockedTicks += 1
          if (input + EPSILON < capacity) totals[index].starvedTicks += 1
        }
      }

      if (index > 0) buffers[index - 1] = Math.max(0, buffers[index - 1] - processed)
      if (index < lastIndex) buffers[index] += processed
      else tickOutput = processed
    }

    const good = tickOutput * (1 - scrapNow)
    if (measured) {
      outputUnits += tickOutput
      goodUnits += good
      const wip = buffers.reduce((total, value) => total + value, 0)
      wipSum += wip
      wipMax = Math.max(wipMax, wip)
      elapsedTicks += 1
      energyCost += (stats.totalEnergyKw * level.energyPrice * priceFactor) / 60
      energyKwh += stats.totalEnergyKw / 60
      timeline.push({
        tick,
        output: round(tickOutput, 2),
        good: round(good, 2),
        wip: round(wip, 2),
        priceFactor: round(priceFactor, 2),
      })
    }
  }

  return finish(null)
}

function stationResults(level: Level, stats: BuildStats, run: RunResult): StationResult[] {
  return level.stations.map((station, index) => {
    const total = run.totals[index]
    const capacity = total?.capacity ?? 0
    return {
      id: station.id,
      name: station.name,
      short: station.short,
      role: station.role,
      capacityPerHour: stats.stationCapacities[station.id],
      processed: round(total?.processed ?? 0, 1),
      utilization:
        capacity > EPSILON ? round(((total?.processed ?? 0) / capacity) * 100, 1) : 0,
      avgQueue: round(
        run.elapsedTicks > 0 ? (total?.queueSum ?? 0) / run.elapsedTicks : 0,
        1,
      ),
      maxQueue: round(total?.maxQueue ?? 0, 1),
      blockedTicks: total?.blockedTicks ?? 0,
      starvedTicks: total?.starvedTicks ?? 0,
    }
  })
}

function baseSimulation(level: Level, stats: BuildStats): Simulation {
  return {
    levelId: level.id,
    configured: stats.configured,
    finished: false,
    pendingEventId: null,
    elapsedTicks: 0,
    throughput: 0,
    outputUnits: 0,
    scrapRate: 0,
    wipAvg: 0,
    wipMax: 0,
    costPerHour: round(stats.estimatedCost),
    operatingCost: round(stats.operatingCost),
    energyKwh: 0,
    energyCost: 0,
    responseCost: 0,
    staff:
      level.stations.reduce((total, station) => total + station.staff, 0) + stats.staff,
    energyKw: round(stats.totalEnergyKw),
    bufferCapacity: stats.bufferCapacity,
    bottleneckId: stats.bottleneck.id,
    bottleneckName: stats.bottleneck.name,
    stations: level.stations.map((station) => ({
      id: station.id,
      name: station.name,
      short: station.short,
      role: station.role,
      capacityPerHour: stats.stationCapacities[station.id],
      processed: 0,
      utilization: 0,
      avgQueue: 0,
      maxQueue: 0,
      blockedTicks: 0,
      starvedTicks: 0,
    })),
    events: [],
    checks: [],
    score: 0,
    stars: 0,
    breakdown: { throughput: 0, efficiency: 0, resilience: 0, cost: 0 },
    failures: stats.configured ? [] : ['Не все решения приняты.'],
    timeline: [],
  }
}

function partialSimulation(
  level: Level,
  stats: BuildStats,
  run: RunResult,
): Simulation {
  const elapsed = Math.max(1, run.elapsedTicks)
  const runRate = (run.goodUnits / elapsed) * 60
  return {
    ...baseSimulation(level, stats),
    pendingEventId: run.pendingEventId,
    elapsedTicks: run.elapsedTicks,
    throughput: round(runRate, 1),
    outputUnits: run.outputUnits,
    scrapRate: round(run.scrapRate * 100, 1),
    wipAvg: run.wipAvg,
    wipMax: run.wipMax,
    costPerHour: round(
      stats.operatingCost + (run.energyCost * 60) / elapsed + run.responseCost,
    ),
    energyKwh: run.energyKwh,
    energyCost: round(run.energyCost),
    responseCost: round(run.responseCost),
    stations: stationResults(level, stats, run),
    timeline: run.timeline,
  }
}

export function starsForScore(score: number): 1 | 2 | 3 {
  if (score >= 88) return 3
  if (score >= 72) return 2
  return 1
}

export function simulateLevel(
  level: Level,
  build: Build,
  responses: EventResponses = {},
): Simulation {
  const stats = buildStats(level, build)
  if (!stats.configured) return baseSimulation(level, stats)

  const run = runLine(level, stats, level.events, responses, true)
  if (run.pendingEventId) return partialSimulation(level, stats, run)

  const baseline = runLine(level, stats, [], {}, false)
  const eventResults = level.events.map((request) => {
    const response = responseFor(request, responses)
    const duration = effectiveDuration(request, stats.recoveryBonus, response)
    const isolated = runLine(level, stats, [request], responses, false)
    const loss = Math.max(0, round(baseline.goodUnits - isolated.goodUnits, 1))
    const potential = Math.max(
      1,
      (stats.bottleneckCapacity / 60) * Math.max(1, duration) * (1 - stats.baseScrap),
    )
    const status =
      loss <= potential * 0.2
        ? 'passed'
        : loss <= potential * 0.5
          ? 'degraded'
          : 'failed'
    return {
      id: request.id,
      title: request.title,
      kind: request.kind,
      atTick: request.atTick,
      durationTicks: duration,
      responseLabel: response?.label ?? 'без ответа',
      responseFeedback: response?.feedback ?? 'Реакция не выбрана.',
      status: status as 'passed' | 'degraded' | 'failed',
      lossUnits: loss,
      cost: response?.effect.cost ?? 0,
      detail: `${response?.feedback ?? 'Реакция не выбрана.'} Потери: ${loss
        .toFixed(1)
        .replace('.', ',')} ед.`,
    }
  })

  const totalEventLoss = round(
    eventResults.reduce((total, result) => total + result.lossUnits, 0),
    1,
  )
  const cost = round(stats.operatingCost + run.energyCost + run.responseCost)
  const scrapRate = run.scrapRate
  const throughput = round(run.goodUnits, 1)
  const passThroughput = throughput + EPSILON >= level.target.throughput
  const passCost = cost <= level.target.budget
  const passScrap = scrapRate <= level.target.maxScrap + EPSILON
  const passResilience = totalEventLoss <= level.target.maxEventLoss + EPSILON
  const checks: Simulation['checks'] = [
    {
      id: 'throughput',
      label: 'Пропускная способность',
      value: throughput,
      target: level.target.throughput,
      unit: 'ед./ч',
      pass: passThroughput,
    },
    {
      id: 'cost',
      label: 'Себестоимость смены',
      value: cost,
      target: level.target.budget,
      unit: '₽/ч',
      pass: passCost,
    },
    {
      id: 'scrap',
      label: 'Брак',
      value: round(scrapRate * 100, 1),
      target: round(level.target.maxScrap * 100, 1),
      unit: '%',
      pass: passScrap,
    },
    {
      id: 'resilience',
      label: 'Потери от событий',
      value: totalEventLoss,
      target: level.target.maxEventLoss,
      unit: 'ед.',
      pass: passResilience,
    },
  ]

  const scrapScore = clamp(
    1 - scrapRate / Math.max(0.001, level.target.maxScrap * 2),
    0,
    1,
  )
  const wipScore = clamp(
    1 -
      Math.max(0, run.wipAvg - level.target.maxWip) /
        Math.max(1, level.target.maxWip),
    0,
    1,
  )
  const throughputScore =
    FLOW_SCORE_MAX.throughput *
    Math.pow(Math.min(1, throughput / Math.max(1, level.target.throughput)), 2)
  const efficiencyScore =
    FLOW_SCORE_MAX.efficiency * (scrapScore * 0.55 + wipScore * 0.45)
  const resilienceScore =
    FLOW_SCORE_MAX.resilience *
    clamp(
      1 - totalEventLoss / Math.max(1, level.target.maxEventLoss * 1.4),
      0,
      1,
    )
  const costScore =
    FLOW_SCORE_MAX.cost *
    clamp(
      1 - Math.max(0, cost - level.target.budget) / Math.max(1, level.target.budget),
      0,
      1,
    )
  const breakdown = {
    throughput: round(throughputScore, 1),
    efficiency: round(efficiencyScore, 1),
    resilience: round(resilienceScore, 1),
    cost: round(costScore, 1),
  }
  const allPass = checks.every((check) => check.pass)
  const score = round(
    breakdown.throughput + breakdown.efficiency + breakdown.resilience + breakdown.cost,
  )
  const stars: Simulation['stars'] = allPass ? starsForScore(score) : 0

  return {
    levelId: level.id,
    configured: true,
    finished: true,
    pendingEventId: null,
    elapsedTicks: run.elapsedTicks,
    throughput,
    outputUnits: run.outputUnits,
    scrapRate: round(scrapRate * 100, 1),
    wipAvg: run.wipAvg,
    wipMax: run.wipMax,
    costPerHour: cost,
    operatingCost: round(stats.operatingCost),
    energyKwh: round(run.energyKwh),
    energyCost: round(run.energyCost),
    responseCost: round(run.responseCost),
    staff:
      level.stations.reduce((total, station) => total + station.staff, 0) + stats.staff,
    energyKw: round(stats.totalEnergyKw),
    bufferCapacity: stats.bufferCapacity,
    bottleneckId: stats.bottleneck.id,
    bottleneckName: stats.bottleneck.name,
    stations: stationResults(level, stats, run),
    events: eventResults,
    checks,
    score,
    stars,
    breakdown,
    failures: checks.filter((check) => !check.pass).map((check) => check.label),
    timeline: run.timeline,
  }
}

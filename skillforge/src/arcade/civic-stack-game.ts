/**
 * Civic Stack — pure rules for the "Night Shift" arcade prototype.
 *
 * One night, one city, three services. The player places a single service
 * building in a district, links districts together, then runs the day. Demand
 * travels over the link graph; peaks build queues; a blackout kills any node
 * sitting in the dark district. The rules live here so they can be tested
 * without Phaser or a browser.
 */

export const ROUND_SECONDS = 60
export const TICKS = 12
export const TICK_WEIGHTS = [0.65, 0.7, 0.8, 0.95, 1.1, 1.3, 1.45, 1.35, 1.15, 0.95, 0.8, 0.7]
export const WEIGHT_TOTAL = TICK_WEIGHTS.reduce((total, weight) => total + weight, 0)
export const HOP_LATENCY_MS = 32
export const LINK_COST = 9
export const MAX_QUEUE_PER_NODE = 420
export const QUEUE_AGE_MS = 35

export type ServiceKind = 'identity' | 'payments' | 'health'
export type DistrictId = 'north' | 'station' | 'river' | 'center' | 'industry' | 'port'

export type ServiceSpec = {
  label: string
  short: string
  verb: string
  cost: number
  capacity: number
  latencyMs: number
  color: number
  css: string
  icon: 'key' | 'card' | 'cross'
}

export const SERVICES: Record<ServiceKind, ServiceSpec> = {
  identity: {
    label: 'Key',
    short: 'KEY',
    verb: 'identity',
    cost: 18,
    capacity: 1000,
    latencyMs: 30,
    color: 0x59b8a8,
    css: '#59b8a8',
    icon: 'key',
  },
  payments: {
    label: 'Pay',
    short: 'PAY',
    verb: 'payments',
    cost: 22,
    capacity: 1000,
    latencyMs: 34,
    color: 0xd6a04c,
    css: '#d6a04c',
    icon: 'card',
  },
  health: {
    label: 'Care',
    short: 'CARE',
    verb: 'care',
    cost: 16,
    capacity: 800,
    latencyMs: 38,
    color: 0xd97a63,
    css: '#d97a63',
    icon: 'cross',
  },
}

export const SERVICE_KINDS: ServiceKind[] = ['identity', 'payments', 'health']

export type DistrictGeometry = {
  id: DistrictId
  name: string
  short: string
  /** Normalised position and size inside the map rectangle. */
  x: number
  y: number
  w: number
  h: number
}

export const CITY: DistrictGeometry[] = [
  { id: 'north', name: 'North', short: 'N', x: 0.36, y: 0.03, w: 0.28, h: 0.18 },
  { id: 'station', name: 'Station', short: 'ST', x: 0.68, y: 0.08, w: 0.27, h: 0.2 },
  { id: 'river', name: 'River', short: 'RV', x: 0.04, y: 0.25, w: 0.24, h: 0.22 },
  { id: 'center', name: 'Center', short: 'CT', x: 0.36, y: 0.3, w: 0.28, h: 0.26 },
  { id: 'industry', name: 'Industry', short: 'IN', x: 0.05, y: 0.56, w: 0.25, h: 0.24 },
  { id: 'port', name: 'Port', short: 'PT', x: 0.66, y: 0.57, w: 0.27, h: 0.24 },
]

export const DISTRICT_IDS = CITY.map((district) => district.id)
export const DISTRICT_BY_ID = Object.fromEntries(
  CITY.map((district) => [district.id, district]),
) as Record<DistrictId, DistrictGeometry>

export type DemandMap = Partial<Record<DistrictId, Partial<Record<ServiceKind, number>>>>

export type BlackoutEvent = {
  kind: 'blackout'
  district: DistrictId
  atTick: number
  duration: number
  label: string
}

export type SpikeEvent = {
  kind: 'spike'
  service: ServiceKind
  atTick: number
  duration: number
  multiplier: number
  label: string
}

export type LevelEvent = BlackoutEvent | SpikeEvent

export type LevelDef = {
  id: number
  name: string
  subtitle: string
  hint: string
  palette: Array<{ kind: ServiceKind; limit: number }>
  demand: DemandMap
  budget: number
  coverage: number
  latencyMs: number
  events: LevelEvent[]
}

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: 'First Key',
    subtitle: 'Three districts. Two keys.',
    hint: 'Place two keys. Link the district without one.',
    palette: [{ kind: 'identity', limit: 2 }],
    demand: {
      center: { identity: 500 },
      river: { identity: 400 },
      station: { identity: 300 },
    },
    budget: 50,
    coverage: 0.92,
    latencyMs: 95,
    events: [],
  },
  {
    id: 2,
    name: 'Blackout',
    subtitle: 'The station grid dies mid-shift.',
    hint: 'Keep the station on a link, not on its own node.',
    palette: [
      { kind: 'identity', limit: 2 },
      { kind: 'health', limit: 2 },
    ],
    demand: {
      center: { identity: 900 },
      industry: { identity: 700 },
      river: { health: 500 },
      station: { health: 400 },
    },
    budget: 84,
    coverage: 0.94,
    latencyMs: 100,
    events: [
      {
        kind: 'blackout',
        district: 'station',
        atTick: 6,
        duration: 4,
        label: 'STATION GRID DOWN',
      },
    ],
  },
  {
    id: 3,
    name: 'Night Shift',
    subtitle: 'One key. Two pay desks. Two care teams.',
    hint: 'Both center services need a route out.',
    palette: [
      { kind: 'identity', limit: 1 },
      { kind: 'payments', limit: 2 },
      { kind: 'health', limit: 2 },
    ],
    demand: {
      center: { identity: 300, payments: 450 },
      station: { identity: 500 },
      river: { health: 450 },
      industry: { health: 600 },
      north: { payments: 500 },
      port: { payments: 650 },
    },
    budget: 126,
    coverage: 0.94,
    latencyMs: 110,
    events: [
      {
        kind: 'blackout',
        district: 'station',
        atTick: 5,
        duration: 3,
        label: 'STATION GRID DOWN',
      },
      {
        kind: 'spike',
        service: 'payments',
        atTick: 8,
        duration: 2,
        multiplier: 1.35,
        label: 'PAYMENT SURGE',
      },
    ],
  },
]

export function levelFor(index: number): LevelDef {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.round(index)))]
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function formatClock(timeLeftMs: number): string {
  const seconds = Math.max(0, Math.ceil(timeLeftMs / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`
}

export type ServiceNode = {
  district: DistrictId
  kind: ServiceKind
}

export type ServiceLink = {
  a: DistrictId
  b: DistrictId
}

export type Plan = {
  nodes: ServiceNode[]
  links: ServiceLink[]
}

export function emptyPlan(): Plan {
  return { nodes: [], links: [] }
}

export function clonePlan(plan: Plan): Plan {
  return { nodes: plan.nodes.map((node) => ({ ...node })), links: plan.links.map((link) => ({ ...link })) }
}

export function nodeAt(plan: Plan, district: DistrictId): ServiceNode | undefined {
  return plan.nodes.find((node) => node.district === district)
}

export function linkExists(plan: Plan, a: DistrictId, b: DistrictId): boolean {
  return plan.links.some(
    (link) => (link.a === a && link.b === b) || (link.a === b && link.b === a),
  )
}

export function linkKey(a: DistrictId, b: DistrictId): string {
  return [a, b].sort().join('|')
}

export function planCost(plan: Plan): number {
  return (
    plan.nodes.reduce((total, node) => total + SERVICES[node.kind].cost, 0) +
    plan.links.length * LINK_COST
  )
}

export function paletteLimit(level: LevelDef, kind: ServiceKind): number {
  return level.palette.find((entry) => entry.kind === kind)?.limit ?? 0
}

export function usedCount(plan: Plan, kind: ServiceKind): number {
  return plan.nodes.filter((node) => node.kind === kind).length
}

export type PlanIssue = 'occupied' | 'limit' | 'missing' | 'same' | 'duplicate' | 'no-palette'

export type PlanEdit = {
  plan: Plan
  issue: PlanIssue | null
  overBudget: boolean
}

export function placeNode(level: LevelDef, plan: Plan, kind: ServiceKind, district: DistrictId): PlanEdit {
  const next = clonePlan(plan)
  if (paletteLimit(level, kind) === 0) {
    return { plan, issue: 'no-palette', overBudget: planCost(plan) > level.budget }
  }
  if (next.nodes.some((node) => node.district === district)) {
    return { plan, issue: 'occupied', overBudget: planCost(plan) > level.budget }
  }
  if (usedCount(next, kind) >= paletteLimit(level, kind)) {
    return { plan, issue: 'limit', overBudget: planCost(plan) > level.budget }
  }
  next.nodes.push({ district, kind })
  return { plan: next, issue: null, overBudget: planCost(next) > level.budget }
}

export function removeNode(plan: Plan, district: DistrictId): Plan {
  return { nodes: plan.nodes.filter((node) => node.district !== district), links: plan.links.map((link) => ({ ...link })) }
}

export function toggleLink(
  level: LevelDef,
  plan: Plan,
  a: DistrictId,
  b: DistrictId,
): PlanEdit {
  if (a === b) {
    return { plan, issue: 'same', overBudget: planCost(plan) > level.budget }
  }
  if (linkExists(plan, a, b)) {
    const next = {
      nodes: plan.nodes.map((node) => ({ ...node })),
      links: plan.links.filter(
        (link) => !((link.a === a && link.b === b) || (link.a === b && link.b === a)),
      ),
    }
    return { plan: next, issue: null, overBudget: planCost(next) > level.budget }
  }
  const next = clonePlan(plan)
  next.links.push({ a, b })
  return { plan: next, issue: null, overBudget: planCost(next) > level.budget }
}

export function demandEntries(level: LevelDef): Array<{
  district: DistrictId
  service: ServiceKind
  amount: number
}> {
  const entries: Array<{ district: DistrictId; service: ServiceKind; amount: number }> = []
  for (const district of DISTRICT_IDS) {
    const demand = level.demand[district]
    if (!demand) continue
    for (const service of SERVICE_KINDS) {
      const amount = demand[service]
      if (amount && amount > 0) entries.push({ district, service, amount })
    }
  }
  return entries
}

export function districtDemand(level: LevelDef, district: DistrictId): number {
  const demand = level.demand[district]
  if (!demand) return 0
  return SERVICE_KINDS.reduce((total, service) => total + (demand[service] ?? 0), 0)
}

export function totalDemand(level: LevelDef): number {
  return demandEntries(level).reduce((total, entry) => total + entry.amount, 0)
}

export function demandColor(level: LevelDef, district: DistrictId): number {
  const demand = level.demand[district]
  if (!demand) return 0x496363
  const services = SERVICE_KINDS.filter((service) => (demand[service] ?? 0) > 0)
  if (services.length === 1) return SERVICES[services[0]].color
  return 0xb8ab8f
}

export type Adjacency = Map<DistrictId, DistrictId[]>

export function buildAdjacency(plan: Plan): Adjacency {
  const adjacency: Adjacency = new Map()
  for (const id of DISTRICT_IDS) adjacency.set(id, [])
  for (const link of plan.links) {
    adjacency.get(link.a)?.push(link.b)
    adjacency.get(link.b)?.push(link.a)
  }
  return adjacency
}

export function distancesFrom(plan: Plan, origin: DistrictId): Map<DistrictId, number> {
  const adjacency = buildAdjacency(plan)
  const distance = new Map<DistrictId, number>([[origin, 0]])
  const queue: DistrictId[] = [origin]
  while (queue.length > 0) {
    const current = queue.shift() as DistrictId
    const nextDistance = (distance.get(current) ?? 0) + 1
    for (const next of adjacency.get(current) ?? []) {
      if (distance.has(next)) continue
      distance.set(next, nextDistance)
      queue.push(next)
    }
  }
  return distance
}

/** Shortest district path from a demand district to the nearest matching node. */
export function routeFor(plan: Plan, from: DistrictId, service: ServiceKind): DistrictId[] {
  const adjacency = buildAdjacency(plan)
  const previous = new Map<DistrictId, DistrictId | null>([[from, null]])
  const queue: DistrictId[] = [from]
  let target: DistrictId | null = null
  while (queue.length > 0) {
    const current = queue.shift() as DistrictId
    const node = nodeAt(plan, current)
    if (node?.kind === service) {
      target = current
      break
    }
    for (const next of adjacency.get(current) ?? []) {
      if (previous.has(next)) continue
      previous.set(next, current)
      queue.push(next)
    }
  }
  if (!target) return [from]
  const path: DistrictId[] = []
  let cursor: DistrictId | null = target
  while (cursor) {
    path.push(cursor)
    cursor = previous.get(cursor) ?? null
  }
  return path.reverse()
}

export function activeEvent(level: LevelDef, tick: number): LevelEvent | null {
  return (
    level.events.find((event) => tick >= event.atTick && tick < event.atTick + event.duration) ??
    null
  )
}

export function eventAt(level: LevelDef, tick: number): LevelEvent | null {
  return level.events.find((event) => event.atTick === tick) ?? null
}

export function upcomingEvents(level: LevelDef): LevelEvent[] {
  return [...level.events].sort((a, b) => a.atTick - b.atTick)
}

type QueueItem = {
  district: DistrictId
  amount: number
  hops: number
  addedTick: number
}

type NodeRuntime = {
  district: DistrictId
  kind: ServiceKind
  queue: QueueItem[]
  free: number
  capacity: number
  tickServed: number
  served: number
  peakQueue: number
  offline: boolean
  lastLatency: number
}

export type TickNodeState = {
  district: DistrictId
  queue: number
  served: number
  offline: boolean
  latencyMs: number
}

export type TickDistrictState = {
  demand: number
  served: number
  queue: number
  dark: boolean
}

export type TickSnapshot = {
  tick: number
  demand: number
  served: number
  dropped: number
  queue: number
  latencyMs: number
  event: string | null
  dark: DistrictId | null
  nodes: Record<string, TickNodeState>
  districts: Record<DistrictId, TickDistrictState>
}

export type Simulation = {
  levelId: number
  cost: number
  budget: number
  demand: number
  served: number
  dropped: number
  coverage: number
  latencyMs: number
  peakQueue: number
  coveragePass: boolean
  latencyPass: boolean
  budgetPass: boolean
  passed: boolean
  stars: number
  score: number
  reason: string
  weakest: { district: DistrictId; coverage: number } | null
  perfect: boolean
  ticks: TickSnapshot[]
}

function queueTotal(node: NodeRuntime): number {
  return node.queue.reduce((total, item) => total + item.amount, 0)
}

function emptyDistrictState(): Record<DistrictId, TickDistrictState> {
  const result = {} as Record<DistrictId, TickDistrictState>
  for (const id of DISTRICT_IDS) result[id] = { demand: 0, served: 0, queue: 0, dark: false }
  return result
}

/**
 * Deterministic day simulation. Demand is distributed across the day with a
 * commuting peak; node capacity is flat per tick, so a peak outruns capacity
 * and a queue forms. Queue items keep their origin and age, which gives the
 * latency score a visible cause.
 */
export function simulate(level: LevelDef, plan: Plan): Simulation {
  const cost = planCost(plan)
  const adjacency = buildAdjacency(plan)
  const nodes: NodeRuntime[] = plan.nodes.map((node) => ({
    district: node.district,
    kind: node.kind,
    queue: [],
    free: 0,
    capacity: 0,
    tickServed: 0,
    served: 0,
    peakQueue: 0,
    offline: false,
    lastLatency: 0,
  }))
  const entries = demandEntries(level)
  const districtDay = emptyDistrictState()
  const ticks: TickSnapshot[] = []

  let demandTotal = 0
  let totalServed = 0
  let totalDropped = 0
  let latencySum = 0
  let latencyWeight = 0
  let peakQueue = 0

  for (let tick = 1; tick <= TICKS; tick += 1) {
    const weight = TICK_WEIGHTS[tick - 1]
    const event = activeEvent(level, tick)
    const dark = event?.kind === 'blackout' ? event.district : null
    const spike = event?.kind === 'spike' ? event.multiplier : 1
    const districts = emptyDistrictState()
    let tickDropped = 0
    let tickServed = 0
    let tickLatencySum = 0

    for (const district of DISTRICT_IDS) {
      if (district === dark) districts[district].dark = true
    }

    for (const node of nodes) {
      node.offline = node.district === dark
      node.capacity = node.offline ? 0 : SERVICES[node.kind].capacity / TICKS
      node.free = node.capacity
      node.tickServed = 0
      node.lastLatency = 0
    }

    const serve = (node: NodeRuntime, district: DistrictId, amount: number, latency: number) => {
      if (amount <= 0) return
      node.served += amount
      node.tickServed += amount
      node.lastLatency = latency
      totalServed += amount
      tickServed += amount
      latencySum += amount * latency
      latencyWeight += amount
      tickLatencySum += amount * latency
      districts[district].served += amount
    }

    // Drain yesterday's queue before taking new demand.
    for (const node of nodes) {
      if (node.queue.length === 0 || node.free <= 0) continue
      while (node.free > 0 && node.queue.length > 0) {
        const item = node.queue[0]
        const age = Math.max(1, tick - item.addedTick + 1)
        const amount = Math.min(item.amount, node.free)
        serve(
          node,
          item.district,
          amount,
          SERVICES[node.kind].latencyMs + item.hops * HOP_LATENCY_MS + age * QUEUE_AGE_MS,
        )
        item.amount -= amount
        node.free -= amount
        if (item.amount <= 1e-9) node.queue.shift()
        else break
      }
    }

    const tickDemand = entries.map((entry) => {
      const amount = (entry.amount * weight * spike) / WEIGHT_TOTAL
      districts[entry.district].demand += amount
      demandTotal += amount
      return { ...entry, amount }
    })

    for (const entry of tickDemand) {
      if (entry.amount <= 0) continue
      const reach = new Map<DistrictId, number>([[entry.district, 0]])
      const frontier: DistrictId[] = [entry.district]
      while (frontier.length > 0) {
        const current = frontier.shift() as DistrictId
        const distance = (reach.get(current) ?? 0) + 1
        for (const next of adjacency.get(current) ?? []) {
          if (reach.has(next)) continue
          reach.set(next, distance)
          frontier.push(next)
        }
      }

      const eligible = nodes.filter(
        (node) => node.kind === entry.service && !node.offline && reach.has(node.district),
      )
      if (eligible.length === 0) {
        totalDropped += entry.amount
        tickDropped += entry.amount
        continue
      }

      const freeAtStart = eligible.map((node) => ({ node, free: node.free }))
      const freeTotal = freeAtStart.reduce((sum, entryNode) => sum + entryNode.free, 0)
      let pending = entry.amount

      if (freeTotal > 0 && pending > 0) {
        const direct = Math.min(pending, freeTotal)
        for (const { node, free } of freeAtStart) {
          if (free <= 0 || direct <= 0) continue
          const share = direct * (free / freeTotal)
          if (share <= 0) continue
          const hops = reach.get(node.district) ?? 0
          const waitPenalty =
            Math.min(3, queueTotal(node) / Math.max(1, node.capacity)) * QUEUE_AGE_MS
          const latency =
            SERVICES[node.kind].latencyMs + hops * HOP_LATENCY_MS + waitPenalty
          node.free -= share
          serve(node, entry.district, share, latency)
        }
        pending = Math.max(0, pending - direct)
      }

      if (pending <= 1e-9) continue

      const ranked = [...eligible].sort((a, b) => {
        const hopA = reach.get(a.district) ?? 99
        const hopB = reach.get(b.district) ?? 99
        if (hopA !== hopB) return hopA - hopB
        return queueTotal(a) - queueTotal(b)
      })

      for (const node of ranked) {
        if (pending <= 1e-9) break
        const room = Math.max(0, MAX_QUEUE_PER_NODE - queueTotal(node))
        if (room <= 0) continue
        const take = Math.min(pending, room)
        node.queue.push({
          district: entry.district,
          amount: take,
          hops: reach.get(node.district) ?? 0,
          addedTick: tick,
        })
        pending -= take
      }

      if (pending > 1e-9) {
        totalDropped += pending
        tickDropped += pending
      }
    }

    const nodeStates: Record<string, TickNodeState> = {}
    let tickQueue = 0
    for (const node of nodes) {
      const queued = queueTotal(node)
      node.peakQueue = Math.max(node.peakQueue, queued)
      tickQueue += queued
      nodeStates[node.district] = {
        district: node.district,
        queue: queued,
        served: Math.round(node.tickServed),
        offline: node.offline,
        latencyMs: Math.round(node.lastLatency),
      }
      for (const item of node.queue) {
        districts[item.district].queue += item.amount
      }
    }

    for (const district of DISTRICT_IDS) {
      const day = districtDay[district]
      const state = districts[district]
      day.demand += state.demand
      day.served += state.served
      day.queue = Math.max(day.queue, state.queue)
      day.dark = day.dark || state.dark
      districtDay[district] = day
    }

    ticks.push({
      tick,
      demand: tickDemand.reduce((sum, entry) => sum + entry.amount, 0),
      served: tickServed,
      dropped: tickDropped,
      queue: tickQueue,
      latencyMs: tickServed > 0 ? Math.round(tickLatencySum / tickServed) : 0,
      event: event ? event.label : null,
      dark,
      nodes: nodeStates,
      districts,
    })
    peakQueue = Math.max(peakQueue, tickQueue)
  }

  // Whatever is still waiting when the night ends is unserved.
  for (const node of nodes) {
    totalDropped += node.queue.reduce((sum, item) => sum + item.amount, 0)
  }

  const coverage = demandTotal > 0 ? totalServed / demandTotal : 0
  const latencyMs = latencyWeight > 0 ? latencySum / latencyWeight : 0
  const coveragePass = coverage >= level.coverage
  const latencyPass = latencyWeight > 0 && latencyMs <= level.latencyMs
  const budgetPass = cost <= level.budget
  const passed = coveragePass && latencyPass && budgetPass
  const weakest =
    [...DISTRICT_IDS]
      .filter((district) => districtDemand(level, district) > 0)
      .map((district) => ({
        district,
        coverage: districtDay[district].served / Math.max(1, districtDay[district].demand),
      }))
      .sort((a, b) => a.coverage - b.coverage)[0] ?? null

  let reason = ''
  if (!budgetPass) {
    reason = `Over budget by ${Math.round(cost - level.budget)} credits.`
  } else if (!coveragePass) {
    const blackout = level.events.find((event) => event.kind === 'blackout')
    if (blackout && weakest?.district === blackout.district) {
      reason = `${DISTRICT_BY_ID[blackout.district].name} went dark with no route.`
    } else if (weakest) {
      reason = `${DISTRICT_BY_ID[weakest.district].name} was left off the grid.`
    } else {
      reason = 'The city was left without service.'
    }
  } else if (!latencyPass) {
    reason = `Queues pushed latency to ${Math.round(latencyMs)} ms.`
  }

  const coverageMargin = (coverage - level.coverage) / Math.max(0.001, 1 - level.coverage)
  const latencyMargin = (level.latencyMs - latencyMs) / Math.max(1, level.latencyMs)
  const budgetMargin = (level.budget - cost) / Math.max(1, level.budget)
  let stars = 0
  if (passed) {
    stars = 1
    if (coverageMargin >= 0.15 && latencyMargin >= 0.08) stars = 2
    if (coverageMargin >= 0.3 && latencyMargin >= 0.18 && budgetMargin >= 0.06) stars = 3
  }
  const score = passed
    ? Math.round(55 + clamp(coverageMargin, 0, 1) * 20 + clamp(latencyMargin, 0, 1) * 15 + clamp(budgetMargin, 0, 1) * 10)
    : 0
  const perfect = passed && totalDropped < 1 && stars === 3

  return {
    levelId: level.id,
    cost,
    budget: level.budget,
    demand: demandTotal,
    served: totalServed,
    dropped: totalDropped,
    coverage,
    latencyMs,
    peakQueue,
    coveragePass,
    latencyPass,
    budgetPass,
    passed,
    stars,
    score,
    reason,
    weakest,
    perfect,
    ticks,
  }
}

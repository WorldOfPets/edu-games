import type {
  BuildBuilding,
  BuildLink,
  BuildState,
  BuildingKind,
  BuildingStat,
  Check,
  DaySimulation,
  DistrictId,
  DistrictStat,
  Level,
  LevelEvent,
  PaletteEntry,
  ServiceKind,
  TickDistrictState,
  TickSnapshot,
} from './types'
import { CITY_DISTRICTS } from './levels'

export const CS_TICKS = 12
export const CS_TICK_WEIGHTS = [0.7, 0.8, 0.9, 1.05, 1.25, 1.4, 1.45, 1.2, 1, 0.85, 0.7, 0.7]
export const CS_QUEUE_BUFFER = 60
export const CS_CACHE_SHARE = 0.5
export const CS_LINK_COST = 9
export const CS_OPS_PER_REQUEST = 0.01
export const CS_BOOST_MULTIPLIER = 1.55
export const CS_MAX_BUILDINGS_PER_DISTRICT = 3
export const CS_STAR_THREE = 88
export const CS_STAR_TWO = 74
export const CS_MAX_SCORE = 100
export const CS_HOPS_LATENCY = 26
export const CS_DISTRICT_IDS: DistrictId[] = [
  'center',
  'north',
  'river',
  'station',
  'port',
  'industry',
]

export type BuildingSpec = {
  label: string
  short: string
  cost: number
  capacity: number
  latencyMs: number
  color: string
  detail: string
}

export const CS_BUILDING_SPECS: Record<BuildingKind, BuildingSpec> = {
  identity: {
    label: 'Ключ',
    short: 'КЛ',
    cost: 18,
    capacity: 1000,
    latencyMs: 35,
    color: '#2f7f8f',
    detail: 'Единый вход и цифровая подпись',
  },
  payments: {
    label: 'Касса',
    short: 'КС',
    cost: 22,
    capacity: 900,
    latencyMs: 38,
    color: '#b8742c',
    detail: 'Платежи, льготы и возвраты',
  },
  transport: {
    label: 'Диспетчер',
    short: 'ДС',
    cost: 20,
    capacity: 850,
    latencyMs: 42,
    color: '#3d6b8a',
    detail: 'Расписание и маршруты',
  },
  health: {
    label: 'Запись',
    short: 'ЗП',
    cost: 16,
    capacity: 650,
    latencyMs: 45,
    color: '#a34a4a',
    detail: 'Запись к врачу и рецепты',
  },
  education: {
    label: 'Класс',
    short: 'ШК',
    cost: 14,
    capacity: 700,
    latencyMs: 48,
    color: '#6b5f9e',
    detail: 'Дневник и школьные сервисы',
  },
  emergency: {
    label: 'Пульт',
    short: '112',
    cost: 26,
    capacity: 550,
    latencyMs: 30,
    color: '#c05a36',
    detail: 'Скорая, пожарные и ГО',
  },
  cache: {
    label: 'Кэш',
    short: 'КЭ',
    cost: 12,
    capacity: 700,
    latencyMs: 22,
    color: '#6a7a4f',
    detail: 'Местный кэш на площади',
  },
}

export const CS_TOGGLE_COSTS = {
  boost: 10,
  accessible: 5,
  secure: 6,
  reserve: 8,
} as const

export const CS_TOGGLE_LABELS = {
  boost: 'Усилить узел',
  accessible: 'Доступный канал',
  secure: 'Шифрованный контур',
  reserve: 'Резервный контур',
} as const

const SERVICE_LABELS: Record<ServiceKind, string> = {
  identity: 'Ключ',
  payments: 'Кассы',
  transport: 'Транспорт',
  health: 'Запись',
  education: 'Школа',
  emergency: 'Скорая',
}

type QueueItem = {
  district: DistrictId
  service: ServiceKind
  amount: number
  hops: number
  addedTick: number
}

type RuntimeBuilding = {
  source: BuildBuilding
  spec: BuildingSpec
  capacity: number
  free: number
  queue: QueueItem[]
  served: number
  dropped: number
  peakQueue: number
  latencySum: number
  latencyWeight: number
  accessibleServed: number
  secureServed: number
}

type TickEventState = {
  isolated: Set<DistrictId>
  spikes: Partial<Record<ServiceKind, number>>
  brownouts: Partial<Record<ServiceKind, number>>
  breach: number
  labels: string[]
}

type DemandTick = {
  district: DistrictId
  service: ServiceKind
  amount: number
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function round(value: number, digits = 0): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function districtName(id: DistrictId): string {
  return CITY_DISTRICTS.find((district) => district.id === id)?.name ?? id
}

export function demandTotal(level: Level): number {
  return level.demand.reduce((total, entry) => total + entry.amount, 0)
}

export function buildingCost(building: BuildBuilding): number {
  let cost = CS_BUILDING_SPECS[building.kind].cost
  if (building.boost) cost += CS_TOGGLE_COSTS.boost
  if (building.accessible) cost += CS_TOGGLE_COSTS.accessible
  if (building.secure) cost += CS_TOGGLE_COSTS.secure
  if (building.reserve) cost += CS_TOGGLE_COSTS.reserve
  return cost
}

export function computeBuildCost(build: BuildState): number {
  return (
    build.buildings.reduce((total, building) => total + buildingCost(building), 0) +
    build.links.length * CS_LINK_COST
  )
}

export function projectedCost(level: Level, build: BuildState): number {
  return computeBuildCost(build) + Math.round(demandTotal(level) * CS_OPS_PER_REQUEST)
}

export function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score >= CS_STAR_THREE) return 3
  if (score >= CS_STAR_TWO) return 2
  if (score > 0) return 1
  return 0
}

export function startingBuild(level: Level): BuildState {
  const buildings: BuildBuilding[] = (level.startingBuildings ?? []).map((building, index) => ({
    id: `start-${index + 1}`,
    kind: building.kind,
    district: building.district,
    boost: Boolean(building.boost),
    accessible: Boolean(building.accessible),
    secure: Boolean(building.secure),
    reserve: Boolean(building.reserve),
  }))
  const links: BuildLink[] = (level.startingLinks ?? []).map(([a, b], index) => ({
    id: `start-link-${index + 1}`,
    a,
    b,
  }))
  return { buildings, links }
}

function paletteLimit(palette: PaletteEntry[], kind: BuildingKind): number {
  return palette.find((entry) => entry.kind === kind)?.limit ?? 0
}

export function validateBuildState(level: Level, build: BuildState): string[] {
  const errors: string[] = []
  const ids = new Set<string>()
  const perDistrict = new Map<DistrictId, number>()
  const perKind = new Map<BuildingKind, number>()

  for (const building of build.buildings) {
    if (ids.has(building.id)) errors.push(`Повторный идентификатор узла «${building.id}».`)
    ids.add(building.id)
    perDistrict.set(building.district, (perDistrict.get(building.district) ?? 0) + 1)
    perKind.set(building.kind, (perKind.get(building.kind) ?? 0) + 1)
    if (building.boost && !level.features.includes('boost')) {
      errors.push('Усиление узла ещё не открыто на этом уровне.')
    }
    if (building.accessible && !level.features.includes('access')) {
      errors.push('Доступный канал ещё не открыт на этом уровне.')
    }
    if (building.secure && !level.features.includes('secure')) {
      errors.push('Шифрованный контур ещё не открыт на этом уровне.')
    }
    if (building.reserve && !level.features.includes('reserve')) {
      errors.push('Резервный контур ещё не открыт на этом уровне.')
    }
  }

  for (const [district, count] of perDistrict) {
    if (count > CS_MAX_BUILDINGS_PER_DISTRICT) {
      errors.push(`В районе «${districtName(district)}» больше ${CS_MAX_BUILDINGS_PER_DISTRICT} узлов.`)
    }
  }

  for (const [kind, count] of perKind) {
    if (count > paletteLimit(level.palette, kind)) {
      errors.push(`«${CS_BUILDING_SPECS[kind].label}»: лимит ${paletteLimit(level.palette, kind)} на уровень.`)
    }
  }

  if (build.links.length > 0 && !level.features.includes('links')) {
    errors.push('Магистрали ещё не открыты на этом уровне.')
  }

  const seen = new Set<string>()
  for (const link of build.links) {
    if (link.a === link.b) errors.push('Магистраль не может соединять район сам с собой.')
    const key = [link.a, link.b].sort().join('|')
    if (seen.has(key)) errors.push('Такая магистраль уже проложена.')
    seen.add(key)
  }

  return errors
}

function isEventActive(event: LevelEvent, tick: number): boolean {
  return tick >= event.atTick && tick < event.atTick + event.duration
}

function tickEventState(level: Level, tick: number): TickEventState {
  const isolated = new Set<DistrictId>()
  const spikes: Partial<Record<ServiceKind, number>> = {}
  const brownouts: Partial<Record<ServiceKind, number>> = {}
  let breach = 1
  const labels: string[] = []

  for (const event of level.events) {
    if (!isEventActive(event, tick)) continue
    labels.push(event.label)
    if (event.kind === 'isolate') {
      isolated.add(event.district)
    } else if (event.kind === 'spike') {
      spikes[event.service] = (spikes[event.service] ?? 1) * event.multiplier
    } else if (event.kind === 'brownout') {
      brownouts[event.service] = Math.min(
        brownouts[event.service] ?? 1,
        event.capacityMultiplier,
      )
    } else if (event.kind === 'breach') {
      breach *= event.capacityMultiplier
    }
  }

  return { isolated, spikes, brownouts, breach, labels: [...new Set(labels)] }
}

function capacityMultiplier(runtime: RuntimeBuilding, state: TickEventState): number {
  let multiplier = runtime.source.boost ? CS_BOOST_MULTIPLIER : 1
  if (runtime.source.kind !== 'cache') {
    const brownout = state.brownouts[runtime.source.kind as ServiceKind]
    if (brownout !== undefined && !runtime.source.reserve) {
      multiplier *= brownout
    }
  }
  if (!runtime.source.secure) multiplier *= state.breach
  return multiplier
}

function activeLinks(build: BuildState, isolated: Set<DistrictId>): BuildLink[] {
  return build.links.filter((link) => !isolated.has(link.a) && !isolated.has(link.b))
}

function computeReach(
  build: BuildState,
  isolated: Set<DistrictId>,
): Map<DistrictId, Map<DistrictId, number>> {
  const adjacency = new Map<DistrictId, DistrictId[]>()
  for (const id of CS_DISTRICT_IDS) adjacency.set(id, [])
  for (const link of activeLinks(build, isolated)) {
    adjacency.get(link.a)?.push(link.b)
    adjacency.get(link.b)?.push(link.a)
  }

  const result = new Map<DistrictId, Map<DistrictId, number>>()
  const origins = new Set<DistrictId>(build.buildings.map((building) => building.district))
  for (const origin of origins) {
    const hops = new Map<DistrictId, number>([[origin, 0]])
    const queue: DistrictId[] = [origin]
    while (queue.length > 0) {
      const current = queue.shift() as DistrictId
      const distance = hops.get(current) ?? 0
      for (const next of adjacency.get(current) ?? []) {
        if (hops.has(next)) continue
        hops.set(next, distance + 1)
        queue.push(next)
      }
    }
    result.set(origin, hops)
  }
  return result
}

function queueSize(runtime: RuntimeBuilding): number {
  return runtime.queue.reduce((total, item) => total + item.amount, 0)
}

function immediateLatency(runtime: RuntimeBuilding, hops: number): number {
  const pending = queueSize(runtime)
  const load = runtime.capacity > 0 ? 1 - runtime.free / runtime.capacity : 1
  return round(
    runtime.spec.latencyMs +
      hops * CS_HOPS_LATENCY +
      (pending / 10) * 6 +
      Math.max(0, load - 0.65) * 90,
    1,
  )
}

function queuedLatency(runtime: RuntimeBuilding, item: QueueItem, tick: number): number {
  const age = Math.max(1, tick - item.addedTick + 1)
  return round(runtime.spec.latencyMs + item.hops * CS_HOPS_LATENCY + age * 40, 1)
}

export function simulateDay(level: Level, build: BuildState): DaySimulation {
  const runtimes: RuntimeBuilding[] = build.buildings.map((source) => ({
    source,
    spec: CS_BUILDING_SPECS[source.kind],
    capacity: 0,
    free: 0,
    queue: [],
    served: 0,
    dropped: 0,
    peakQueue: 0,
    latencySum: 0,
    latencyWeight: 0,
    accessibleServed: 0,
    secureServed: 0,
  }))
  const caches = runtimes.filter((runtime) => runtime.source.kind === 'cache')
  const serviceRuntimes = runtimes.filter((runtime) => runtime.source.kind !== 'cache')

  const districtDay = new Map<DistrictId, DistrictStat>()
  for (const id of CS_DISTRICT_IDS) {
    districtDay.set(id, {
      district: id,
      demand: 0,
      served: 0,
      dropped: 0,
      peakQueue: 0,
      accessibleServed: 0,
      secureServed: 0,
      downTicks: 0,
    })
  }

  const ticks: TickSnapshot[] = []
  let totalDemand = 0
  let totalServed = 0
  let totalDropped = 0
  let totalAccessible = 0
  let totalSecure = 0
  let latencySum = 0
  let latencyWeight = 0
  let peakQueue = 0

  for (let tick = 1; tick <= CS_TICKS; tick += 1) {
    const weight = CS_TICK_WEIGHTS[tick - 1]
    const state = tickEventState(level, tick)
    const reach = computeReach(build, state.isolated)

    for (const runtime of runtimes) {
      runtime.capacity =
        (runtime.spec.capacity / CS_TICKS) * capacityMultiplier(runtime, state)
      runtime.free = runtime.capacity
    }

    const demandEntries: DemandTick[] = level.demand.map((entry) => ({
      district: entry.district,
      service: entry.service,
      amount: entry.amount * (weight / CS_TICKS) * (state.spikes[entry.service] ?? 1),
    }))
    const tickDemand = demandEntries.reduce((total, entry) => total + entry.amount, 0)

    const demandByDistrict = new Map<DistrictId, number>()
    for (const id of CS_DISTRICT_IDS) demandByDistrict.set(id, 0)
    for (const entry of demandEntries) {
      demandByDistrict.set(
        entry.district,
        (demandByDistrict.get(entry.district) ?? 0) + entry.amount,
      )
    }

    const servedByDistrict = new Map<DistrictId, number>()
    const droppedByDistrict = new Map<DistrictId, number>()
    const accessibleByDistrict = new Map<DistrictId, number>()
    const secureByDistrict = new Map<DistrictId, number>()
    for (const id of CS_DISTRICT_IDS) {
      servedByDistrict.set(id, 0)
      droppedByDistrict.set(id, 0)
      accessibleByDistrict.set(id, 0)
      secureByDistrict.set(id, 0)
    }

    let tickServed = 0
    let tickDropped = 0
    let tickAccessible = 0
    let tickSecure = 0
    let tickLatencySum = 0

    const serve = (
      runtime: RuntimeBuilding,
      district: DistrictId,
      amount: number,
      latency: number,
    ) => {
      if (amount <= 0) return
      runtime.served += amount
      runtime.latencySum += amount * latency
      runtime.latencyWeight += amount
      servedByDistrict.set(district, (servedByDistrict.get(district) ?? 0) + amount)
      tickServed += amount
      tickLatencySum += amount * latency
      if (runtime.source.accessible) {
        runtime.accessibleServed += amount
        accessibleByDistrict.set(district, (accessibleByDistrict.get(district) ?? 0) + amount)
        tickAccessible += amount
      }
      if (runtime.source.secure) {
        runtime.secureServed += amount
        secureByDistrict.set(district, (secureByDistrict.get(district) ?? 0) + amount)
        tickSecure += amount
      }
    }

    const drop = (runtime: RuntimeBuilding | null, district: DistrictId, amount: number) => {
      if (amount <= 0) return
      if (runtime) runtime.dropped += amount
      droppedByDistrict.set(district, (droppedByDistrict.get(district) ?? 0) + amount)
      tickDropped += amount
    }

    // Edge cache serves a slice of its own district before requests reach the core.
    for (const cache of caches) {
      for (const entry of demandEntries) {
        if (entry.district !== cache.source.district || entry.amount <= 0) continue
        const desired = entry.amount * CS_CACHE_SHARE
        const take = Math.min(desired, cache.free)
        if (take <= 0) continue
        cache.free -= take
        entry.amount -= take
        serve(cache, entry.district, take, cache.spec.latencyMs)
      }
      cache.peakQueue = 0
    }

    // Drain yesterday's queues first: FIFO, one tick of capacity.
    for (const runtime of serviceRuntimes) {
      let free = runtime.capacity
      while (free > 0 && runtime.queue.length > 0) {
        const item = runtime.queue[0]
        const take = Math.min(item.amount, free)
        if (take > 0) {
          const latency = queuedLatency(runtime, item, tick)
          serve(runtime, item.district, take, latency)
          free -= take
          item.amount -= take
        }
        if (item.amount <= 1e-9) runtime.queue.shift()
        else break
      }
      runtime.free = Math.max(0, free)
    }

    const contexts = new Map<DistrictId, Map<DistrictId, number>>()
    for (const [origin, hops] of reach) contexts.set(origin, hops)

    const enqueue = (
      runtime: RuntimeBuilding,
      district: DistrictId,
      amount: number,
      hopCount: number,
    ): number => {
      if (amount <= 0) return 0
      const room = Math.max(0, CS_QUEUE_BUFFER - queueSize(runtime))
      const take = Math.min(amount, room)
      if (take > 0) {
        runtime.queue.push({
          district,
          service: runtime.source.kind as ServiceKind,
          amount: take,
          hops: hopCount,
          addedTick: tick,
        })
      }
      runtime.peakQueue = Math.max(runtime.peakQueue, queueSize(runtime))
      return take
    }

    for (const entry of demandEntries) {
      if (entry.amount <= 0) continue
      const eligible = serviceRuntimes.filter((runtime) => {
        if (runtime.source.kind !== entry.service) return false
        const hops = contexts.get(runtime.source.district)
        return hops?.has(entry.district) ?? false
      })

      if (eligible.length === 0) {
        drop(null, entry.district, entry.amount)
        continue
      }

      let amount = entry.amount
      const freeTotal = eligible.reduce((total, runtime) => total + runtime.free, 0)
      const direct = Math.min(amount, freeTotal)

      if (direct > 0) {
        if (freeTotal > 0) {
          for (const runtime of eligible) {
            if (runtime.free <= 0) continue
            const take = direct * (runtime.free / freeTotal)
            if (take <= 0) continue
            const hops = contexts.get(runtime.source.district)?.get(entry.district) ?? 0
            runtime.free -= take
            serve(runtime, entry.district, take, immediateLatency(runtime, hops))
          }
        }
        amount -= direct
      }

      if (amount <= 1e-9) continue

      const totalCapacity = eligible.reduce((total, runtime) => total + runtime.capacity, 0)
      let queued = 0
      for (const runtime of eligible) {
        const share =
          totalCapacity > 0
            ? amount * (runtime.capacity / totalCapacity)
            : amount / eligible.length
        const hops = contexts.get(runtime.source.district)?.get(entry.district) ?? 0
        queued += enqueue(runtime, entry.district, share, hops)
      }
      const overflow = Math.max(0, amount - queued)
      if (overflow > 0) drop(eligible[0] ?? null, entry.district, overflow)
    }

    let tickQueue = 0
    const queuedByDistrict = new Map<DistrictId, number>()
    for (const id of CS_DISTRICT_IDS) queuedByDistrict.set(id, 0)
    for (const runtime of runtimes) {
      const queued = queueSize(runtime)
      runtime.peakQueue = Math.max(runtime.peakQueue, queued)
      tickQueue += queued
      for (const item of runtime.queue) {
        queuedByDistrict.set(item.district, (queuedByDistrict.get(item.district) ?? 0) + item.amount)
      }
    }

    const tickDistricts = {} as Record<DistrictId, TickDistrictState>
    for (const id of CS_DISTRICT_IDS) {
      const demand = demandByDistrict.get(id) ?? 0
      const served = servedByDistrict.get(id) ?? 0
      const queued = queuedByDistrict.get(id) ?? 0
      const down = state.isolated.has(id) || (demand > 0 && served < demand * 0.55)
      tickDistricts[id] = { demand, served, queued, down }

      const day = districtDay.get(id)
      if (!day) continue
      day.demand += demand
      day.served += served
      day.dropped += droppedByDistrict.get(id) ?? 0
      day.peakQueue = Math.max(day.peakQueue, queued)
      day.accessibleServed += accessibleByDistrict.get(id) ?? 0
      day.secureServed += secureByDistrict.get(id) ?? 0
      if (down) day.downTicks += 1
    }

    const tickLatency = tickServed > 0 ? tickLatencySum / tickServed : 0
    ticks.push({
      tick,
      demand: tickDemand,
      served: tickServed,
      dropped: tickDropped,
      queue: tickQueue,
      latencyMs: round(tickLatency),
      accessibleServed: tickAccessible,
      secureServed: tickSecure,
      event: state.labels.length > 0 ? state.labels.join(' · ') : null,
      isolated: [...state.isolated],
      districts: tickDistricts,
    })

    totalDemand += tickDemand
    totalServed += tickServed
    totalDropped += tickDropped
    totalAccessible += tickAccessible
    totalSecure += tickSecure
    latencySum += tickLatencySum
    latencyWeight += tickServed
    peakQueue = Math.max(peakQueue, tickQueue)
  }

  const coverage = totalDemand > 0 ? totalServed / totalDemand : 0
  const latencyMs = latencyWeight > 0 ? round(latencySum / latencyWeight) : 0
  const accessibility = totalDemand > 0 ? totalAccessible / totalDemand : 0
  const security = totalDemand > 0 ? totalSecure / totalDemand : 0
  const buildCost = computeBuildCost(build)
  const opsCost = Math.round(totalServed * CS_OPS_PER_REQUEST)
  const totalCost = buildCost + opsCost
  const budget = level.target.budget

  const checks: Check[] = [
    {
      id: 'coverage',
      label: 'Покрытие',
      value: round(coverage, 3),
      target: level.target.coverage,
      unit: 'percent',
      pass: coverage >= level.target.coverage,
      detail: `${Math.round(coverage * 100)}% заявок обслужено`,
    },
    {
      id: 'latency',
      label: 'Задержка',
      value: latencyMs,
      target: level.target.latencyMs,
      unit: 'ms',
      pass: totalServed > 0 && latencyMs <= level.target.latencyMs,
      detail: totalServed > 0 ? `${latencyMs} мс в среднем` : 'нет обслуженных заявок',
    },
  ]

  if (level.target.accessibility !== undefined) {
    checks.push({
      id: 'access',
      label: 'Доступность',
      value: round(accessibility, 3),
      target: level.target.accessibility,
      unit: 'percent',
      pass: accessibility >= level.target.accessibility,
      detail: `${Math.round(accessibility * 100)}% заявок через доступный канал`,
    })
  }

  if (level.target.security !== undefined) {
    checks.push({
      id: 'security',
      label: 'Безопасность',
      value: round(security, 3),
      target: level.target.security,
      unit: 'percent',
      pass: security >= level.target.security,
      detail: `${Math.round(security * 100)}% заявок в шифрованном контуре`,
    })
  }

  checks.push({
    id: 'budget',
    label: 'Бюджет',
    value: totalCost,
    target: budget,
    unit: 'credits',
    pass: totalCost <= budget,
    detail: `${totalCost} из ${budget} кредитов`,
  })

  const failures: string[] = []
  for (const check of checks) {
    if (check.pass) continue
    if (check.id === 'coverage') {
      failures.push(`Покрытие ${Math.round(coverage * 100)}% при цели ${Math.round(level.target.coverage * 100)}%.`)
    } else if (check.id === 'latency') {
      failures.push(
        totalServed > 0
          ? `Средняя задержка ${latencyMs} мс при лимите ${level.target.latencyMs} мс.`
          : 'Ни одна заявка не дошла до сервиса.',
      )
    } else if (check.id === 'access') {
      failures.push(
        `Доступность ${Math.round(accessibility * 100)}% при цели ${Math.round((level.target.accessibility ?? 0) * 100)}%.`,
      )
    } else if (check.id === 'security') {
      failures.push(
        `Безопасность ${Math.round(security * 100)}% при цели ${Math.round((level.target.security ?? 0) * 100)}%.`,
      )
    } else {
      failures.push(`Бюджет превышен: ${totalCost} из ${budget} кредитов.`)
    }
  }

  const weakest = [...districtDay.values()]
    .filter((district) => district.demand > 0)
    .sort((a, b) => a.served / a.demand - b.served / b.demand)[0]
  const weakText = weakest
    ? `${districtName(weakest.district)} — ${Math.round((weakest.served / weakest.demand) * 100)}% заявок` +
      (weakest.peakQueue >= 1 ? `, очередь до ${Math.round(weakest.peakQueue)}` : '')
    : 'заявок не было'
  const diagnostic = checks.every((check) => check.pass)
    ? `День выдержан. Самое узкое место — ${weakText}.`
    : `Слабое место — ${weakText}.`

  const passed = checks.every((check) => check.pass)
  let score = 0
  if (passed) {
    const coverageMargin = clamp((coverage - level.target.coverage) / 0.05, 0, 1)
    const latencyMargin = clamp(
      (level.target.latencyMs - latencyMs) / (level.target.latencyMs * 0.35),
      0,
      1,
    )
    const budgetMargin = clamp((budget - totalCost) / (budget * 0.22), 0, 1)
    const accessMargin =
      level.target.accessibility !== undefined
        ? clamp((accessibility - level.target.accessibility) / 0.05, 0, 1)
        : 1
    const securityMargin =
      level.target.security !== undefined
        ? clamp((security - level.target.security) / 0.05, 0, 1)
        : 1
    score = round(
      CS_MAX_SCORE -
        10 * (1 - coverageMargin) -
        12 * (1 - latencyMargin) -
        16 * (1 - budgetMargin) -
        4 * (1 - accessMargin) -
        4 * (1 - securityMargin),
    )
  }
  const stars: 0 | 1 | 2 | 3 = passed ? starsForScore(score) : 0

  const buildingStats: BuildingStat[] = runtimes.map((runtime) => ({
    id: runtime.source.id,
    kind: runtime.source.kind,
    district: runtime.source.district,
    served: round(runtime.served),
    dropped: round(runtime.dropped),
    peakQueue: round(runtime.peakQueue),
    latencyMs: runtime.latencyWeight > 0 ? round(runtime.latencySum / runtime.latencyWeight) : 0,
    accessibleServed: round(runtime.accessibleServed),
    secureServed: round(runtime.secureServed),
  }))

  return {
    levelId: level.id,
    ticks,
    buildCost,
    opsCost,
    totalCost,
    budget,
    demand: round(totalDemand),
    served: round(totalServed),
    dropped: round(totalDropped),
    coverage: round(coverage, 4),
    latencyMs,
    accessibility: round(accessibility, 4),
    security: round(security, 4),
    peakQueue: round(peakQueue),
    checks,
    failures,
    diagnostic,
    score,
    stars,
    passed,
    buildings: buildingStats,
    districts: [...districtDay.values()].map((district) => ({
      ...district,
      demand: round(district.demand),
      served: round(district.served),
      dropped: round(district.dropped),
      peakQueue: round(district.peakQueue),
      accessibleServed: round(district.accessibleServed),
      secureServed: round(district.secureServed),
    })),
  }
}

export function serviceLabel(kind: BuildingKind): string {
  return kind === 'cache' ? CS_BUILDING_SPECS.cache.label : SERVICE_LABELS[kind]
}

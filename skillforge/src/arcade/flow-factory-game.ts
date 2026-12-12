/**
 * Flow Factory — shift simulation.
 *
 * A line of machines, a belt, finite buffers and a scripted stoppage.
 * The slowest machine sets the pace. Parts that pile up behind it are the
 * visual proof; buffers in front of it buy time when an upstream machine dies.
 */

export type MachineId = 'shear' | 'press' | 'lathe' | 'mill' | 'robot'

export type MachineSpec = {
  id: MachineId
  name: string
  code: string
  cycleMs: number
  cost: number
  color: number
  ink: string
  note: string
}

export const MACHINES: Record<MachineId, MachineSpec> = {
  shear: {
    id: 'shear',
    name: 'Shear',
    code: 'SHR',
    cycleMs: 2050,
    cost: 260,
    color: 0x7ec8b4,
    ink: '#9bdfcd',
    note: 'slow / cheap',
  },
  press: {
    id: 'press',
    name: 'Press',
    code: 'PRS',
    cycleMs: 1550,
    cost: 460,
    color: 0xe3b45c,
    ink: '#f0c97c',
    note: 'steady',
  },
  lathe: {
    id: 'lathe',
    name: 'Lathe',
    code: 'LTH',
    cycleMs: 1150,
    cost: 760,
    color: 0xe58a66,
    ink: '#f0a184',
    note: 'fast',
  },
  mill: {
    id: 'mill',
    name: 'Mill',
    code: 'MIL',
    cycleMs: 900,
    cost: 1080,
    color: 0x8fb4e8,
    ink: '#b3cdf0',
    note: 'very fast',
  },
  robot: {
    id: 'robot',
    name: 'Robot',
    code: 'RBT',
    cycleMs: 720,
    cost: 1420,
    color: 0xc7a3ef,
    ink: '#d9bdf5',
    note: 'race spec',
  },
}

export const MACHINE_ORDER: MachineId[] = ['shear', 'press', 'lathe', 'mill', 'robot']

export const MIN_BUFFER = 1
export const MAX_BUFFER = 6
export const DEFAULT_BUFFER = 2
export const REBUILD_MS = 1200
export const SHIFT_SECONDS = 60

export type SlotPlan = {
  machine: MachineId | null
  buffer: number
}

export type Plan = {
  slots: SlotPlan[]
}

export type BreakdownSpec = {
  slot: number
  atSec: number
  durationSec: number
}

export type LevelSpec = {
  id: number
  name: string
  sub: string
  demand: number
  stars: [number, number, number]
  budget: number
  seconds: number
  slots: number
  palette: MachineId[]
  spawnMs: number
  jitter: number
  bufferCost: number
  repairCost: number
  seed: number
  breakdowns: BreakdownSpec[]
  brief: string
  hint: string
}

export const LEVELS: LevelSpec[] = [
  {
    id: 1,
    name: 'First Shift',
    sub: 'Fill the line',
    demand: 24,
    stars: [24, 28, 32],
    budget: 1700,
    seconds: 60,
    slots: 3,
    palette: ['shear', 'press', 'lathe', 'mill'],
    spawnMs: 620,
    jitter: 0.07,
    bufferCost: 50,
    repairCost: 160,
    seed: 1103,
    breakdowns: [{ slot: 0, atSec: 27, durationSec: 8 }],
    brief: 'Fill three slots. Run the shift. Hit 24.',
    hint: 'The feed station dies mid-shift. Buffer the slowest machine.',
  },
  {
    id: 2,
    name: 'Rush Order',
    sub: 'One weak link',
    demand: 36,
    stars: [36, 40, 44],
    budget: 3300,
    seconds: 60,
    slots: 4,
    palette: ['shear', 'press', 'lathe', 'mill', 'robot'],
    spawnMs: 560,
    jitter: 0.09,
    bufferCost: 60,
    repairCost: 220,
    seed: 2207,
    breakdowns: [{ slot: 1, atSec: 23, durationSec: 10 }],
    brief: 'Four slots. A ten-second stop. Keep thirty-six moving.',
    hint: 'One slow machine caps everything. Balance the line, then buffer it.',
  },
  {
    id: 3,
    name: 'Night Run',
    sub: 'Two stops, no slack',
    demand: 42,
    stars: [42, 46, 50],
    budget: 4800,
    seconds: 60,
    slots: 4,
    palette: ['shear', 'press', 'lathe', 'mill', 'robot'],
    spawnMs: 500,
    jitter: 0.11,
    bufferCost: 70,
    repairCost: 280,
    seed: 3301,
    breakdowns: [
      { slot: 0, atSec: 15, durationSec: 7 },
      { slot: 2, atSec: 39, durationSec: 8 },
    ],
    brief: 'Two breakdowns. Forty-two out the door before the bell.',
    hint: 'Buffers before the bottleneck absorb a stop. Repairs cost money.',
  },
]

export function levelById(id: number): LevelSpec {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[0]
}

export function emptyPlan(level: LevelSpec): Plan {
  return {
    slots: Array.from({ length: level.slots }, () => ({
      machine: null,
      buffer: DEFAULT_BUFFER,
    })),
  }
}

export function clonePlan(plan: Plan): Plan {
  return { slots: plan.slots.map((slot) => ({ ...slot })) }
}

export function clampBuffer(value: number): number {
  return Math.max(MIN_BUFFER, Math.min(MAX_BUFFER, Math.round(value)))
}

export function slotCost(level: LevelSpec, slot: SlotPlan): number {
  if (!slot.machine) return 0
  const upgrades = Math.max(0, clampBuffer(slot.buffer) - DEFAULT_BUFFER)
  return MACHINES[slot.machine].cost + upgrades * level.bufferCost
}

export function planCost(level: LevelSpec, plan: Plan): number {
  return plan.slots.reduce((total, slot) => total + slotCost(level, slot), 0)
}

export function isPlanComplete(level: LevelSpec, plan: Plan): boolean {
  return plan.slots.length === level.slots && plan.slots.every((slot) => slot.machine !== null)
}

export function canRun(level: LevelSpec, plan: Plan): boolean {
  return isPlanComplete(level, plan) && planCost(level, plan) <= level.budget
}

export function planIsOverBudget(level: LevelSpec, plan: Plan): boolean {
  return planCost(level, plan) > level.budget
}

/** Slot holding the slowest machine. Ties go to the earliest slot. */
export function bottleneckSlot(plan: Plan): number {
  let found = -1
  let slowest = 0
  plan.slots.forEach((slot, index) => {
    if (!slot.machine) return
    const cycle = MACHINES[slot.machine].cycleMs
    if (cycle > slowest) {
      slowest = cycle
      found = index
    }
  })
  return found
}

export function starsFor(level: LevelSpec, delivered: number): 0 | 1 | 2 | 3 {
  if (delivered < level.demand) return 0
  if (delivered >= level.stars[2]) return 3
  if (delivered >= level.stars[1]) return 2
  return 1
}

export type ShiftVerdict = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  shortfall: number
  overBy: number
  reason: string
  tone: 'good' | 'bad' | 'gold'
}

export function judgeShift(level: LevelSpec, delivered: number, spent: number): ShiftVerdict {
  const shortfall = Math.max(0, level.demand - delivered)
  const overBy = Math.max(0, spent - level.budget)
  if (shortfall > 0 && overBy > 0) {
    return {
      passed: false,
      stars: 0,
      shortfall,
      overBy,
      reason: `Short ${shortfall} · $${overBy} over.`,
      tone: 'bad',
    }
  }
  if (shortfall > 0) {
    return {
      passed: false,
      stars: 0,
      shortfall,
      overBy: 0,
      reason: `Short ${shortfall} ${shortfall === 1 ? 'unit' : 'units'}.`,
      tone: 'bad',
    }
  }
  if (overBy > 0) {
    return {
      passed: false,
      stars: 0,
      shortfall: 0,
      overBy,
      reason: `Over budget by $${overBy}.`,
      tone: 'bad',
    }
  }
  const stars = starsFor(level, delivered)
  return {
    passed: true,
    stars,
    shortfall: 0,
    overBy: 0,
    reason: stars === 3 ? 'Shift cleared with margin.' : 'Shift cleared.',
    tone: stars === 3 ? 'gold' : 'good',
  }
}

export type ShiftEvent =
  | { type: 'breakdown'; slot: number; durationMs: number }
  | { type: 'rebuild-start'; slot: number; cost: number }
  | { type: 'rebuild-done'; slot: number }
  | { type: 'deliver'; total: number }
  | { type: 'feed' }
  | { type: 'blocked'; slot: number }

export type StationRuntime = {
  slot: number
  machine: MachineId | null
  bufferLimit: number
  queue: number[]
  working: number | null
  held: number | null
  progressMs: number
  cycleMs: number
  brokenUntilMs: number
  brokenAtMs: number
  broken: boolean
  processed: number
  starvedMs: number
  blockedMs: number
}

export type LiveSnapshot = {
  timeLeftMs: number
  elapsedMs: number
  delivered: number
  spent: number
  repairs: number
  finished: boolean
  brokenSlots: number[]
  queues: number[]
  workingSlots: number[]
  starved: boolean
}

type BreakdownRuntime = BreakdownSpec & {
  fired: boolean
}

function mulberry32(seed: number): () => number {
  let value = seed >>> 0
  return () => {
    value = (value + 0x6d2b79f5) >>> 0
    let t = value
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type ShiftEngine = ReturnType<typeof createShift>

export function createShift(level: LevelSpec, plan: Plan) {
  const shiftMs = (level.seconds || SHIFT_SECONDS) * 1000
  const stations: StationRuntime[] = plan.slots.map((slot, index) => ({
    slot: index,
    machine: slot.machine,
    bufferLimit: clampBuffer(slot.buffer),
    queue: [],
    working: null,
    held: null,
    progressMs: 0,
    cycleMs: slot.machine ? MACHINES[slot.machine].cycleMs : 0,
    brokenUntilMs: 0,
    brokenAtMs: -1,
    broken: false,
    processed: 0,
    starvedMs: 0,
    blockedMs: 0,
  }))

  const breakdowns: BreakdownRuntime[] = level.breakdowns.map((entry) => ({
    ...entry,
    fired: false,
  }))
  const stationRandom = stations.map((_, index) => mulberry32(level.seed + index * 7919))
  const upfrontCost = planCost(level, plan)

  let elapsedMs = 0
  let delivered = 0
  let spent = upfrontCost
  let repairs = 0
  let nextPart = 1
  let spawnAcc = 0
  let finished = false
  let eventList: ShiftEvent[] = []

  function log(event: ShiftEvent) {
    if (eventList.length > 480) eventList.shift()
    eventList.push(event)
  }

  function triggerBreakdowns(now: number) {
    for (const breakdown of breakdowns) {
      if (breakdown.fired) continue
      if (now < breakdown.atSec * 1000) continue
      const station = stations[breakdown.slot]
      if (!station || !station.machine) continue
      breakdown.fired = true
      station.broken = true
      station.brokenAtMs = now
      station.brokenUntilMs = now + breakdown.durationSec * 1000
      log({ type: 'breakdown', slot: station.slot, durationMs: breakdown.durationSec * 1000 })
    }
  }

  function pushDownstream(station: StationRuntime): boolean {
    if (station.held === null) return true
    if (station.slot === stations.length - 1) {
      delivered += 1
      station.processed += 1
      station.held = null
      log({ type: 'deliver', total: delivered })
      return true
    }
    const next = stations[station.slot + 1]
    if (!next.machine) return false
    if (next.queue.length >= next.bufferLimit) return false
    next.queue.push(station.held)
    station.held = null
    station.processed += 1
    return true
  }

  function startPart(station: StationRuntime) {
    if (station.broken || station.working !== null || station.held !== null) return
    if (!station.machine || station.queue.length === 0) return
    const part = station.queue.shift()
    if (part === undefined) return
    const spec = MACHINES[station.machine]
    const wobble = 1 + (stationRandom[station.slot]() * 2 - 1) * level.jitter
    station.working = part
    station.cycleMs = Math.max(280, spec.cycleMs * wobble)
    station.progressMs = 0
  }

  function step(dtMs: number) {
    if (finished) return
    const dt = Math.max(0, Math.min(dtMs, 120))
    const now = Math.min(shiftMs, elapsedMs + dt)
    triggerBreakdowns(now)
    spawnAcc += dt

    const first = stations[0]
    if (first && first.machine) {
      while (spawnAcc >= level.spawnMs && first.queue.length < first.bufferLimit) {
        spawnAcc -= level.spawnMs
        first.queue.push(nextPart)
        nextPart += 1
        log({ type: 'feed' })
      }
      if (first.queue.length >= first.bufferLimit) {
        spawnAcc = Math.min(spawnAcc, level.spawnMs)
      }
    }

    for (const station of stations) {
      if (!station.machine) continue
      if (station.broken && now >= station.brokenUntilMs) {
        station.broken = false
        station.brokenUntilMs = 0
        log({ type: 'rebuild-done', slot: station.slot })
      }

      if (!station.broken) {
        const moved = pushDownstream(station)
        if (!moved) station.blockedMs += dt
      }

      if (station.broken) {
        // The part in the machine waits. The queue behind it grows.
        continue
      }

      if (!station.working && !station.held) {
        startPart(station)
      }

      if (station.working !== null) {
        station.progressMs += dt
        if (station.progressMs >= station.cycleMs) {
          station.held = station.working
          station.working = null
          station.progressMs = 0
          const moved = pushDownstream(station)
          if (!moved) station.blockedMs += dt
        }
      }
    }

    elapsedMs = now
    if (elapsedMs >= shiftMs) {
      finished = true
    }
  }

  function repair(slot: number): boolean {
    const station = stations[slot]
    if (!station || !station.machine || finished) return false
    if (!station.broken) return false
    const remaining = station.brokenUntilMs - elapsedMs
    if (remaining <= REBUILD_MS) return false
    spent += level.repairCost
    repairs += 1
    station.brokenUntilMs = elapsedMs + REBUILD_MS
    log({ type: 'rebuild-start', slot, cost: level.repairCost })
    return true
  }

  function snapshot(): LiveSnapshot {
    return {
      timeLeftMs: Math.max(0, shiftMs - elapsedMs),
      elapsedMs,
      delivered,
      spent,
      repairs,
      finished,
      brokenSlots: stations.filter((station) => station.broken).map((station) => station.slot),
      queues: stations.map((station) => station.queue.length),
      workingSlots: stations
        .filter((station) => station.working !== null)
        .map((station) => station.slot),
      starved: stations.some(
        (station) =>
          station.machine !== null &&
          station.working === null &&
          station.queue.length === 0 &&
          !station.broken,
      ),
    }
  }

  function drainEvents(): ShiftEvent[] {
    const drained = eventList
    eventList = []
    return drained
  }

  return {
    level,
    plan,
    stations,
    shiftMs,
    get elapsedMs() {
      return elapsedMs
    },
    get delivered() {
      return delivered
    },
    get spent() {
      return spent
    },
    get repairs() {
      return repairs
    },
    get finished() {
      return finished
    },
    get upfrontCost() {
      return upfrontCost
    },
    step,
    repair,
    snapshot,
    drainEvents,
    judge(): ShiftVerdict {
      return judgeShift(level, delivered, spent)
    },
    result(): ShiftResult {
      const verdict = judgeShift(level, delivered, spent)
      return {
        levelId: level.id,
        delivered,
        spent,
        upfrontCost,
        repairs,
        verdict,
        elapsedMs,
      }
    },
  }
}

export type ShiftResult = {
  levelId: number
  delivered: number
  spent: number
  upfrontCost: number
  repairs: number
  verdict: ShiftVerdict
  elapsedMs: number
}

/** Headless shift, fixed 50 ms steps. Used by tests and tuning. */
export function simulateShift(level: LevelSpec, plan: Plan): ShiftResult {
  const shift = createShift(level, plan)
  const stepMs = 50
  while (!shift.finished) {
    shift.step(stepMs)
  }
  return shift.result()
}

export function formatCash(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function bestPlanForLevel(level: LevelSpec): Plan {
  const plan = emptyPlan(level)
  const speed = [...level.palette].sort(
    (a, b) => MACHINES[a].cycleMs - MACHINES[b].cycleMs,
  )
  const cheapestFastEnough = speed.find(
    (id) => MACHINES[id].cost * level.slots <= level.budget,
  )
  plan.slots = plan.slots.map((slot) => ({
    ...slot,
    machine: cheapestFastEnough ?? level.palette[0],
    buffer: DEFAULT_BUFFER,
  }))
  return plan
}

/**
 * Zero Day — crisis map rules.
 *
 * Pure, deterministic simulation. No Phaser, no React, no timers.
 * The Phaser scene only animates the events this module returns.
 */

export const NODE_IDS = [
  'mail',
  'buh',
  'fin',
  'vpn',
  'dc',
  'wifi',
  'print',
  'backup',
] as const

export type NodeId = (typeof NODE_IDS)[number]

export type RoleId = 'soc' | 'engineer' | 'lawyer' | 'comms'
export const ROLE_IDS: RoleId[] = ['soc', 'engineer', 'lawyer', 'comms']

export type ActionKind =
  | 'isolate'
  | 'patch'
  | 'restore'
  | 'scan'
  | 'cascade'
  | 'seize'
  | 'calm'

export type Failure = 'time' | 'backup' | 'overwhelmed'
export type WinReason = 'clean' | 'contained'

export type NodeMeta = {
  id: NodeId
  label: string
  short: string
  zone: string
  /** Normalised position inside the map area. */
  x: number
  y: number
}

export const NODES: NodeMeta[] = [
  { id: 'mail', label: 'ПОЧТА', short: 'MAIL', zone: 'reception', x: 0.18, y: 0.18 },
  { id: 'buh', label: 'БУХГАЛТЕРИЯ', short: 'BUH', zone: 'office', x: 0.51, y: 0.14 },
  { id: 'fin', label: 'ФАЙЛЫ', short: 'FIN', zone: 'server', x: 0.79, y: 0.28 },
  { id: 'vpn', label: 'VPN', short: 'VPN', zone: 'reception', x: 0.13, y: 0.51 },
  { id: 'dc', label: 'КОНТРОЛЛЕР', short: 'DC-01', zone: 'server', x: 0.48, y: 0.47 },
  { id: 'wifi', label: 'WI-FI', short: 'WIFI', zone: 'office', x: 0.28, y: 0.81 },
  { id: 'print', label: 'ПЕЧАТЬ', short: 'PRINT', zone: 'office', x: 0.68, y: 0.80 },
  { id: 'backup', label: 'РЕЗЕРВ', short: 'BCK', zone: 'server', x: 0.88, y: 0.55 },
]

export const NODE_BY_ID: Record<NodeId, NodeMeta> = Object.fromEntries(
  NODES.map((node) => [node.id, node]),
) as Record<NodeId, NodeMeta>

export const EDGES: [NodeId, NodeId][] = [
  ['mail', 'vpn'],
  ['mail', 'buh'],
  ['buh', 'fin'],
  ['buh', 'dc'],
  ['vpn', 'wifi'],
  ['dc', 'fin'],
  ['dc', 'wifi'],
  ['fin', 'backup'],
  ['wifi', 'print'],
  ['print', 'fin'],
]

export const ADJACENCY: Record<NodeId, NodeId[]> = Object.fromEntries(
  NODE_IDS.map((id) => [id, [] as NodeId[]]),
) as Record<NodeId, NodeId[]>

for (const [a, b] of EDGES) {
  ADJACENCY[a].push(b)
  ADJACENCY[b].push(a)
}

const RISK_JEWELS: NodeId[] = ['backup', 'fin', 'dc']

function bfsFrom(start: NodeId): Record<NodeId, number> {
  const distance = Object.fromEntries(NODE_IDS.map((id) => [id, 99])) as Record<
    NodeId,
    number
  >
  distance[start] = 0
  const queue: NodeId[] = [start]
  while (queue.length > 0) {
    const current = queue.shift() as NodeId
    for (const next of ADJACENCY[current]) {
      if (distance[next] > distance[current] + 1) {
        distance[next] = distance[current] + 1
        queue.push(next)
      }
    }
  }
  return distance
}

const JEWEL_DISTANCE: Record<NodeId, number> = Object.fromEntries(
  NODE_IDS.map((id) => {
    const distances = RISK_JEWELS.map((jewel) => bfsFrom(jewel)[id])
    return [id, Math.min(...distances)]
  }),
) as Record<NodeId, number>

const NODE_INDEX: Record<NodeId, number> = Object.fromEntries(
  NODES.map((node, index) => [node.id, index]),
) as Record<NodeId, number>

export type ActionMeta = {
  label: string
  short: string
  minutes: number
  role?: RoleId
}

export const ACTIONS: Record<ActionKind, ActionMeta> = {
  isolate: { label: 'Изолировать', short: 'изоляция', minutes: 4 },
  patch: { label: 'Патч', short: 'патч', minutes: 6 },
  restore: { label: 'Восстановить', short: 'восстановление', minutes: 5 },
  scan: { label: 'Скан', short: 'скан', minutes: 2, role: 'soc' },
  cascade: { label: 'Каскадный патч', short: 'каскад', minutes: 9, role: 'engineer' },
  seize: { label: 'Изъять', short: 'изъятие', minutes: 2, role: 'lawyer' },
  calm: { label: 'Успокоить', short: 'спокойствие', minutes: 2, role: 'comms' },
}

export const ROLE_META: Record<
  RoleId,
  { label: string; name: string; action: ActionKind; color: number }
> = {
  soc: { label: 'SOC', name: 'Алина', action: 'scan', color: 0x4fa89d },
  engineer: { label: 'ИНЖ', name: 'Павел', action: 'cascade', color: 0xc08a3e },
  lawyer: { label: 'ЮР', name: 'Марина', action: 'seize', color: 0x6488a8 },
  comms: { label: 'КОМ', name: 'Дмитрий', action: 'calm', color: 0xb56a52 },
}

export type LevelDef = {
  id: number
  name: string
  kicker: string
  brief: string
  hint: string
  budget: number
  pulseMinutes: number
  firstPulse: number
  seeds: NodeId[]
  spread: number
  spreadAfter?: { tick: number; quota: number }
  hidden?: NodeId[]
  secure?: NodeId[]
}

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: 'Ресепшн',
    kicker: 'УРОВЕНЬ 01 · ОБНАРУЖЕНИЕ',
    brief:
      'Почта и VPN уже шифруются. Изолируйте очаги, пока огонь не дошёл до файлового сервера.',
    hint: 'Изоляция режет связи. Роли на узле открывают быстрые действия.',
    budget: 24,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['mail', 'vpn'],
    spread: 1,
  },
  {
    id: 2,
    name: 'Смена',
    kicker: 'УРОВЕНЬ 02 · РЕАКЦИЯ',
    brief:
      'Бухгалтерия и Wi-Fi горят. Один файловый сервер, два фронта и смена, которая ждёт отгрузки.',
    hint: 'Скан показывает следующий удар. Каскад защищает соседей.',
    budget: 30,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['buh', 'wifi'],
    spread: 1,
    spreadAfter: { tick: 3, quota: 2 },
  },
  {
    id: 3,
    name: 'Резерв',
    kicker: 'УРОВЕНЬ 03 · ПОСЛЕДСТВИЯ',
    brief:
      'Бухгалтерия и печать горят. Резервный узел скрыт — найдите его, пока шифровальщик не дошёл до бэкапов.',
    hint: 'SOC открывает скрытый узел. Без защищённого резерва сеть не считается спасённой.',
    budget: 32,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['buh', 'print'],
    spread: 1,
    spreadAfter: { tick: 2, quota: 2 },
    hidden: ['backup'],
    secure: ['backup'],
  },
]

export type NodeState = {
  infected: boolean
  isolated: boolean
  patched: boolean
  seized: boolean
  shield: boolean
  role: RoleId | null
}

export type RunState = {
  levelIndex: number
  status: 'playing' | 'won' | 'lost'
  failure: Failure | null
  winReason: WinReason | null
  nodes: Record<NodeId, NodeState>
  minutes: number
  ticks: number
  nextPulseAt: number
  backupRevealed: boolean
  scanPreview: NodeId[]
  stars: 0 | 1 | 2 | 3
  restored: number
  actions: number
}

export type PulseLink = { from: NodeId; to: NodeId }

export type GameEvent =
  | {
      kind: 'action'
      action: ActionKind
      node: NodeId
      minutes: number
      patched?: NodeId[]
      revealed?: boolean
      targets?: NodeId[]
    }
  | {
      kind: 'pulse'
      tick: number
      links: PulseLink[]
      infected: NodeId[]
      shielded: NodeId[]
      calmSources: NodeId[]
    }
  | { kind: 'blocked'; reason: string; action?: ActionKind; node?: NodeId; role?: RoleId }
  | { kind: 'role'; role: RoleId; node: NodeId }
  | { kind: 'win'; stars: number; red: number; minutesLeft: number }
  | { kind: 'lose'; failure: Failure; node?: NodeId }

export type Step = { state: RunState; events: GameEvent[] }

export function levelFor(run: RunState): LevelDef {
  return LEVELS[run.levelIndex] ?? LEVELS[0]
}

const emptyNode = (): NodeState => ({
  infected: false,
  isolated: false,
  patched: false,
  seized: false,
  shield: false,
  role: null,
})

function cloneRun(run: RunState): RunState {
  const nodes = {} as Record<NodeId, NodeState>
  for (const id of NODE_IDS) nodes[id] = { ...run.nodes[id] }
  return { ...run, nodes, scanPreview: [...run.scanPreview] }
}

export function createRun(levelIndex: number): RunState {
  const index = Math.max(0, Math.min(LEVELS.length - 1, levelIndex))
  const level = LEVELS[index]
  const nodes = {} as Record<NodeId, NodeState>
  for (const id of NODE_IDS) nodes[id] = emptyNode()
  for (const seed of level.seeds) nodes[seed].infected = true

  return {
    levelIndex: index,
    status: 'playing',
    failure: null,
    winReason: null,
    nodes,
    minutes: 0,
    ticks: 0,
    nextPulseAt: Math.min(level.firstPulse, level.budget),
    backupRevealed: !(level.hidden ?? []).includes('backup'),
    scanPreview: [],
    stars: 0,
    restored: 0,
    actions: 0,
  }
}

export function isNodeVisible(run: RunState, id: NodeId): boolean {
  const level = levelFor(run)
  if ((level.hidden ?? []).includes(id) && !run.backupRevealed) return false
  return true
}

export function visibleNodes(run: RunState): NodeMeta[] {
  return NODES.filter((node) => isNodeVisible(run, node.id))
}

export function allInfected(run: RunState): NodeId[] {
  return NODE_IDS.filter((id) => run.nodes[id].infected)
}

export function activeInfected(run: RunState): NodeId[] {
  return NODE_IDS.filter((id) => {
    const node = run.nodes[id]
    return node.infected && !node.isolated && !node.seized
  })
}

export function isSecure(run: RunState, id: NodeId): boolean {
  const level = levelFor(run)
  if ((level.hidden ?? []).includes(id) && !run.backupRevealed) return false
  const node = run.nodes[id]
  return !node.infected && (node.isolated || node.patched)
}

export function missingSecure(run: RunState): NodeId[] {
  return (levelFor(run).secure ?? []).filter((id) => !isSecure(run, id))
}

export function minutesLeft(run: RunState): number {
  return Math.max(0, levelFor(run).budget - run.minutes)
}

export function waitForPulse(run: RunState): number {
  const budget = levelFor(run).budget
  return Math.max(0, Math.min(run.nextPulseAt, budget) - run.minutes)
}

export function spreadQuota(run: RunState, tickNumber = run.ticks + 1): number {
  const level = levelFor(run)
  const after = level.spreadAfter
  if (after && tickNumber >= after.tick) return after.quota
  return level.spread
}

function compareRisk(a: NodeId, b: NodeId, run: RunState): number {
  const distance = JEWEL_DISTANCE[a] - JEWEL_DISTANCE[b]
  if (distance !== 0) return distance

  const infectedNeighbours = (id: NodeId) =>
    ADJACENCY[id].filter((neighbour) => run.nodes[neighbour].infected).length
  const pressure = infectedNeighbours(b) - infectedNeighbours(a)
  if (pressure !== 0) return pressure

  const degree = ADJACENCY[b].length - ADJACENCY[a].length
  if (degree !== 0) return degree

  return NODE_INDEX[a] - NODE_INDEX[b]
}

function spreadingSources(run: RunState): NodeId[] {
  return activeInfected(run).filter((id) => !run.nodes[id].shield)
}

function candidatesFrom(run: RunState, sources: NodeId[]): NodeId[] {
  const candidates = new Set<NodeId>()
  for (const source of sources) {
    for (const neighbour of ADJACENCY[source]) {
      const node = run.nodes[neighbour]
      if (node.infected || node.isolated || node.patched) continue
      candidates.add(neighbour)
    }
  }
  return [...candidates].sort((a, b) => compareRisk(a, b, run))
}

/** Every clean node adjacent to an active, uncalmed source. */
export function atRisk(run: RunState): NodeId[] {
  return candidatesFrom(run, spreadingSources(run))
}

/** The nodes the next pulse would hit, in order. */
export function nextTargets(run: RunState): NodeId[] {
  const quota = spreadQuota(run)
  return candidatesFrom(run, spreadingSources(run)).slice(0, quota)
}

export type ActionCheck = {
  ok: boolean
  reason?: string
  cost: number
  role?: RoleId
}

export function canPerform(
  run: RunState,
  action: ActionKind,
  id: NodeId,
): ActionCheck {
  const meta = ACTIONS[action]
  const cost = meta.minutes
  const level = levelFor(run)
  if (run.status !== 'playing') {
    return { ok: false, reason: 'Смена уже закончена.', cost }
  }
  if (!isNodeVisible(run, id)) {
    return { ok: false, reason: 'Узел не найден на схеме.', cost }
  }
  if (run.minutes + cost > level.budget) {
    return { ok: false, reason: 'Не хватает времени на это действие.', cost }
  }
  const node = run.nodes[id]
  const role = meta.role

  if (role && node.role !== role) {
    return {
      ok: false,
      reason: `Нужна роль ${ROLE_META[role].label} на узле.`,
      cost,
      role,
    }
  }

  switch (action) {
    case 'isolate':
      if (node.isolated) return { ok: false, reason: 'Узел уже изолирован.', cost }
      if (node.seized) return { ok: false, reason: 'Узел уже изъят как улика.', cost }
      break
    case 'patch':
      if (node.infected) return { ok: false, reason: 'Сначала восстановите узел.', cost }
      if (node.isolated) return { ok: false, reason: 'Изолированный узел и так отрезан.', cost }
      if (node.patched) return { ok: false, reason: 'Узел уже защищён.', cost }
      break
    case 'restore':
      if (!node.infected) return { ok: false, reason: 'Узел чист.', cost }
      if (node.seized) return { ok: false, reason: 'Узел изъят как улика.', cost }
      if (!node.isolated) return { ok: false, reason: 'Сначала изолируйте узел.', cost }
      break
    case 'scan': {
      const hiddenBackup = (level.hidden ?? []).some((hidden) => !isNodeVisible(run, hidden))
      if (!hiddenBackup && activeInfected(run).length === 0) {
        return { ok: false, reason: 'Новых целей нет.', cost }
      }
      break
    }
    case 'cascade': {
      if (node.infected) return { ok: false, reason: 'Каскад не ставится на заражённый узел.', cost }
      if (node.isolated) return { ok: false, reason: 'Узел изолирован.', cost }
      const neighbours = ADJACENCY[id].filter((neighbour) => {
        if (!isNodeVisible(run, neighbour)) return false
        const other = run.nodes[neighbour]
        return !other.infected && !other.isolated && !other.patched
      })
      if (node.patched && neighbours.length === 0) {
        return { ok: false, reason: 'Соседи уже защищены.', cost }
      }
      break
    }
    case 'seize':
      if (!node.infected) return { ok: false, reason: 'Изъять можно только заражённый узел.', cost }
      if (node.seized) return { ok: false, reason: 'Узел уже изъят.', cost }
      if (node.isolated) return { ok: false, reason: 'Узел уже изолирован.', cost }
      break
    case 'calm':
      if (node.isolated) return { ok: false, reason: 'Узел изолирован, люди уже не мешают.', cost }
      if (node.seized) return { ok: false, reason: 'Узел изъят.', cost }
      if (node.shield) return { ok: false, reason: 'Щит уже активен.', cost }
      if (node.patched) return { ok: false, reason: 'Узел защищён.', cost }
      break
  }

  return { ok: true, cost }
}

function starFor(run: RunState): 0 | 1 | 2 | 3 {
  const red = allInfected(run).length
  if (red === 0) return 3
  const left = minutesLeft(run)
  if (left >= levelFor(run).budget * 0.25) return 2
  return 1
}

function lose(run: RunState, failure: Failure): Step {
  const next = cloneRun(run)
  next.status = 'lost'
  next.failure = failure
  next.stars = 0
  if (failure === 'backup') next.backupRevealed = true
  return { state: next, events: [{ kind: 'lose', failure }] }
}

function resolvePulse(run: RunState): Step {
  const level = levelFor(run)
  const next = cloneRun(run)
  const tickNumber = next.ticks + 1
  const quota = spreadQuota(next, tickNumber)

  const calmSources = activeInfected(next).filter((id) => next.nodes[id].shield)
  for (const id of calmSources) next.nodes[id].shield = false

  const sources = activeInfected(next).filter((id) => !calmSources.includes(id))
  const targets = candidatesFrom(next, sources).slice(0, quota)
  const infected: NodeId[] = []
  const shielded: NodeId[] = []
  const links: PulseLink[] = []

  for (const target of targets) {
    const source = sources.find((candidate) => ADJACENCY[candidate].includes(target))
    if (source) links.push({ from: source, to: target })
    const node = next.nodes[target]
    if (node.shield) {
      node.shield = false
      shielded.push(target)
    } else {
      node.infected = true
      infected.push(target)
    }
  }

  next.ticks = tickNumber
  next.nextPulseAt += level.pulseMinutes
  next.scanPreview = []
  next.actions += 1

  const event: GameEvent = {
    kind: 'pulse',
    tick: tickNumber,
    links,
    infected,
    shielded,
    calmSources,
  }

  if (infected.includes('backup')) {
    next.backupRevealed = true
    const lost = lose(next, 'backup')
    return { state: lost.state, events: [event, ...lost.events] }
  }

  if (activeInfected(next).length >= 6) {
    const lost = lose(next, 'overwhelmed')
    return { state: lost.state, events: [event, ...lost.events] }
  }

  return { state: next, events: [event] }
}

function resolveDuePulses(run: RunState, events: GameEvent[]): RunState {
  let next = run
  let guard = 0
  while (next.status === 'playing' && next.minutes >= next.nextPulseAt && guard < 6) {
    guard += 1
    const step = resolvePulse(next)
    next = step.state
    events.push(...step.events)
  }
  return next
}

export function performAction(
  run: RunState,
  action: ActionKind,
  id: NodeId,
): Step {
  const check = canPerform(run, action, id)
  if (!check.ok) {
    return {
      state: run,
      events: [
        {
          kind: 'blocked',
          reason: check.reason ?? 'Действие недоступно.',
          action,
          node: id,
          role: check.role,
        },
      ],
    }
  }

  const next = cloneRun(run)
  const node = next.nodes[id]
  const events: GameEvent[] = []

  switch (action) {
    case 'isolate':
      node.isolated = true
      break
    case 'patch':
      node.patched = true
      node.shield = false
      break
    case 'restore':
      node.infected = false
      node.shield = false
      next.restored += 1
      break
    case 'scan': {
      next.backupRevealed = true
      const targets = nextTargets(next)
      next.scanPreview = targets
      events.push({
        kind: 'action',
        action,
        node: id,
        minutes: ACTIONS[action].minutes,
        revealed: true,
        targets,
      })
      next.minutes += ACTIONS[action].minutes
      next.actions += 1
      return {
        state: resolveDuePulses(next, events),
        events,
      }
    }
    case 'cascade': {
      const patched: NodeId[] = []
      if (!node.patched) {
        node.patched = true
        node.shield = false
        patched.push(id)
      }
      for (const neighbour of ADJACENCY[id]) {
        if (!isNodeVisible(next, neighbour)) continue
        const other = next.nodes[neighbour]
        if (other.infected || other.isolated || other.patched) continue
        other.patched = true
        other.shield = false
        patched.push(neighbour)
      }
      events.push({
        kind: 'action',
        action,
        node: id,
        minutes: ACTIONS[action].minutes,
        patched,
      })
      next.minutes += ACTIONS[action].minutes
      next.actions += 1
      return {
        state: resolveDuePulses(next, events),
        events,
      }
    }
    case 'seize':
      node.seized = true
      node.shield = false
      break
    case 'calm':
      node.shield = true
      break
  }

  events.push({
    kind: 'action',
    action,
    node: id,
    minutes: ACTIONS[action].minutes,
  })
  next.minutes += ACTIONS[action].minutes
  next.actions += 1

  return {
    state: resolveDuePulses(next, events),
    events,
  }
}

export function placeRole(run: RunState, role: RoleId, id: NodeId): Step {
  if (run.status !== 'playing') {
    return { state: run, events: [{ kind: 'blocked', reason: 'Смена уже закончена.' }] }
  }
  if (!isNodeVisible(run, id)) {
    return { state: run, events: [{ kind: 'blocked', reason: 'Узел не найден.' }] }
  }
  const next = cloneRun(run)
  for (const node of Object.values(next.nodes)) {
    if (node.role === role) node.role = null
  }
  next.nodes[id].role = role
  return { state: next, events: [{ kind: 'role', role, node: id }] }
}

export function nextTick(run: RunState): Step {
  if (run.status !== 'playing') {
    return { state: run, events: [{ kind: 'blocked', reason: 'Смена уже закончена.' }] }
  }

  const level = levelFor(run)
  const active = activeInfected(run)

  if (active.length === 0) {
    const missing = missingSecure(run)
    if (missing.length > 0) {
      const hidden = missing.some((id) => !isNodeVisible(run, id))
      return {
        state: run,
        events: [
          {
            kind: 'blocked',
            reason: hidden
              ? 'На схеме есть скрытый узел. Найдите его через SOC-скан.'
              : 'Резервный узел не защищён.',
          },
        ],
      }
    }

    const next = cloneRun(run)
    next.status = 'won'
    next.winReason = allInfected(next).length === 0 ? 'clean' : 'contained'
    next.stars = starFor(next)
    return {
      state: next,
      events: [
        {
          kind: 'win',
          stars: next.stars,
          red: allInfected(next).length,
          minutesLeft: minutesLeft(next),
        },
      ],
    }
  }

  const next = cloneRun(run)
  const events: GameEvent[] = []
  const target = Math.min(next.nextPulseAt, level.budget)
  if (target > next.minutes) next.minutes = target

  const pulse = resolvePulse(next)
  const afterPulse = pulse.state
  events.push(...pulse.events)

  if (afterPulse.status === 'playing' && afterPulse.minutes >= level.budget) {
    const lost = lose(afterPulse, 'time')
    return { state: lost.state, events: [...events, ...lost.events] }
  }

  return { state: afterPulse, events }
}

export const FAILURE_TEXT: Record<Failure, { title: string; line: string }> = {
  time: {
    title: 'Время вышло',
    line: 'Смена закончилась, пока сеть ещё шифровалась.',
  },
  backup: {
    title: 'Резерв потерян',
    line: 'Шифровальщик дошёл до резервного узла. Возврата нет.',
  },
  overwhelmed: {
    title: 'Сеть потеряна',
    line: 'Заражено больше половины узлов. Восстановление невозможно.',
  },
}

export const WIN_TEXT: Record<WinReason, { title: string; line: string }> = {
  clean: {
    title: 'Сеть чистая',
    line: 'Все узлы восстановлены, резерв под контролем.',
  },
  contained: {
    title: 'Сеть под контролем',
    line: 'Очаги изолированы. Часть данных осталась зашифрованной.',
  },
}

export function statusLine(run: RunState): string {
  if (run.status === 'won') {
    return WIN_TEXT[run.winReason ?? 'contained'].title
  }
  if (run.status === 'lost') {
    return FAILURE_TEXT[run.failure ?? 'time'].title
  }
  const active = activeInfected(run).length
  const red = allInfected(run).length
  const left = minutesLeft(run)
  return `${red} заражено · ${active} активных · ${left} мин`
}

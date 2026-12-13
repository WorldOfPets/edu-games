/**
 * Zero Day — crisis map rules.
 *
 * Pure, deterministic simulation. No Phaser, no React, no timers.
 * The Phaser scene only animates the events this module returns.
 *
 * Campaign: 12 incidents, 3 chapters × 4, final board.
 * Every chapter adds one twist:
 *   1. hidden backup  — scan reveals the reserve, lose it and the run ends.
 *   2. supply chain   — the vendor node cannot be patched or restored; it must
 *                       be cut (isolate) or seized, and while it is active it
 *                       adds one extra infection target per pulse.
 *   3. insider        — the mole flips on a fixed tick and re-opens the last
 *                       restored node. Isolate, patch or seize it early.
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
  'vendor',
  'insider',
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
  { id: 'mail', label: 'ПОЧТА', short: 'MAIL', zone: 'reception', x: 0.14, y: 0.18 },
  { id: 'buh', label: 'БУХГАЛТЕРИЯ', short: 'BUH', zone: 'office', x: 0.42, y: 0.12 },
  { id: 'fin', label: 'ФАЙЛЫ', short: 'FIN', zone: 'server', x: 0.76, y: 0.24 },
  { id: 'vpn', label: 'VPN', short: 'VPN', zone: 'reception', x: 0.1, y: 0.48 },
  { id: 'dc', label: 'КОНТРОЛЛЕР', short: 'DC-01', zone: 'server', x: 0.42, y: 0.44 },
  { id: 'wifi', label: 'WI-FI', short: 'WIFI', zone: 'office', x: 0.22, y: 0.8 },
  { id: 'print', label: 'ПЕЧАТЬ', short: 'PRINT', zone: 'office', x: 0.62, y: 0.82 },
  { id: 'backup', label: 'РЕЗЕРВ', short: 'BCK', zone: 'server', x: 0.88, y: 0.52 },
  { id: 'vendor', label: 'ПОСТАВКА', short: 'SUP', zone: 'external', x: 0.82, y: 0.06 },
  { id: 'insider', label: 'КРОТ', short: 'MOLE', zone: 'office', x: 0.6, y: 0.6 },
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
  ['vendor', 'fin'],
  ['vendor', 'dc'],
  ['insider', 'dc'],
  ['insider', 'buh'],
  ['insider', 'print'],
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

export type ChapterId = 1 | 2 | 3
export type TwistId = 'backup' | 'supply' | 'insider'

export const CHAPTERS: {
  id: ChapterId
  name: string
  short: string
  twist: TwistId
  twistLabel: string
}[] = [
  { id: 1, name: 'ОБНАРУЖЕНИЕ', short: 'DETECT', twist: 'backup', twistLabel: 'СКРЫТЫЙ РЕЗЕРВ' },
  { id: 2, name: 'РЕАКЦИЯ', short: 'RESPOND', twist: 'supply', twistLabel: 'ПОСТАВКА' },
  { id: 3, name: 'ПОСЛЕДСТВИЯ', short: 'CONTAIN', twist: 'insider', twistLabel: 'КРОТ' },
]

export type LevelDef = {
  id: number
  chapter: ChapterId
  name: string
  kicker: string
  brief: string
  hint: string
  budget: number
  /** Minimum minutes needed for a clean run; drives the score curve. */
  par: number
  pulseMinutes: number
  firstPulse: number
  seeds: NodeId[]
  spread: number
  spreadAfter?: { tick: number; quota: number }
  hidden?: NodeId[]
  secure?: NodeId[]
  vendor?: boolean
  insider?: { flipAtTick: number }
  boss?: boolean
}

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    chapter: 1,
    name: 'Почта',
    kicker: '01 · ОБНАРУЖЕНИЕ',
    brief:
      'Почтовый шлюз шифруется. Один очаг, один шанс. Изолируйте узел, восстановите файлы, не дайте огню дойти до контроллера.',
    hint: 'Изоляция режет связи. Восстановление требует изоляции.',
    budget: 22,
    par: 9,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['mail'],
    spread: 1,
  },
  {
    id: 2,
    chapter: 1,
    name: 'Смена',
    kicker: '02 · ОБНАРУЖЕНИЕ',
    brief:
      'Бухгалтерия и Wi-Fi горят. Два фронта, один файловый сервер. Держите контроллер чистым.',
    hint: 'Скан показывает следующий удар. Каскад защищает соседей.',
    budget: 32,
    par: 18,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['buh', 'wifi'],
    spread: 1,
    spreadAfter: { tick: 3, quota: 2 },
  },
  {
    id: 3,
    chapter: 1,
    name: 'Резерв',
    kicker: '03 · ОБНАРУЖЕНИЕ',
    brief:
      'Печать и бухгалтерия горят. Резервный узел скрыт. Найдите его сканом и защитите, пока шифровальщик не дошёл до бэкапов.',
    hint: 'SOC открывает скрытый узел. Без защищённого резерва сеть не спасена.',
    budget: 34,
    par: 24,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['buh', 'print'],
    spread: 1,
    spreadAfter: { tick: 2, quota: 2 },
    hidden: ['backup'],
    secure: ['backup'],
  },
  {
    id: 4,
    chapter: 1,
    name: 'Контур',
    kicker: '04 · ОБНАРУЖЕНИЕ',
    brief:
      'Почта, контроллер и печать в огне. Резерв снова скрыт, а пульс ускоряется. Соберите контур до третьего тика.',
    hint: 'Скан один раз открывает резерв. Изоляция режет связи, патч защищает соседей.',
    budget: 42,
    par: 33,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['mail', 'dc', 'print'],
    spread: 1,
    spreadAfter: { tick: 2, quota: 2 },
    hidden: ['backup'],
    secure: ['backup'],
  },
  {
    id: 5,
    chapter: 2,
    name: 'Поставка',
    kicker: '05 · РЕАКЦИЯ',
    brief:
      'Обновление подрядчика принесло шифровальщик. Внешний узел не восстановить: только изоляция или изъятие. Режьте поставку.',
    hint: 'Юрист изымает внешний узел за две минуты. Пока подрядчик активен, пульс бьёт на узел сильнее.',
    budget: 28,
    par: 11,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['vendor', 'mail'],
    spread: 1,
    vendor: true,
    secure: ['vendor'],
  },
  {
    id: 6,
    chapter: 2,
    name: 'Подрядчик',
    kicker: '06 · РЕАКЦИЯ',
    brief:
      'Подрядчик и Wi-Fi кормят шифровальщик. Бухгалтерия ждёт отгрузки. Изъятие быстрее изоляции, но требует юриста.',
    hint: 'Каскад не ставится на внешний узел. Сначала изымите, потом чистите офис.',
    budget: 38,
    par: 20,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['vendor', 'buh', 'wifi'],
    spread: 1,
    spreadAfter: { tick: 3, quota: 2 },
    vendor: true,
    secure: ['vendor'],
  },
  {
    id: 7,
    chapter: 2,
    name: 'Обновление',
    kicker: '07 · РЕАКЦИЯ',
    brief:
      'Три офисных узла и подрядчик в одном контуре. Обновление нельзя откатить, можно только отрезать. Держите темп.',
    hint: 'Пульс от подрядчика добавляет цель. Изъятие убирает лишний удар.',
    budget: 42,
    par: 29,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['vendor', 'mail', 'fin', 'print'],
    spread: 1,
    spreadAfter: { tick: 3, quota: 2 },
    vendor: true,
    secure: ['vendor'],
  },
  {
    id: 8,
    chapter: 2,
    name: 'Цепочка',
    kicker: '08 · РЕАКЦИЯ',
    brief:
      'Цепочка поставок горит целиком: контроллер, файлы, печать. Каждый активный узел кормит следующий. Финал главы.',
    hint: 'Изоляция каждого очага режет цепочку. Скан покажет следующий удар.',
    budget: 48,
    par: 29,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['vendor', 'buh', 'dc', 'print'],
    spread: 1,
    spreadAfter: { tick: 2, quota: 2 },
    vendor: true,
    secure: ['vendor'],
  },
  {
    id: 9,
    chapter: 3,
    name: 'Крот',
    kicker: '09 · ПОСЛЕДСТВИЯ',
    brief:
      'В сети свой. На третьем тике крот вскрывает восстановленный узел заново. Найдите и изымите его до удара.',
    hint: 'Юрист может изъять крота до заражения. Изоляция тоже держит его.',
    budget: 36,
    par: 20,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['mail', 'buh'],
    spread: 1,
    insider: { flipAtTick: 3 },
    secure: ['insider'],
  },
  {
    id: 10,
    chapter: 3,
    name: 'Двойник',
    kicker: '10 · ПОСЛЕДСТВИЯ',
    brief:
      'Крот и три очага. Восстановленные узлы возвращаются, пока крот на свободе. Сначала изымите, потом чистите.',
    hint: 'Крот бьёт по последнему восстановленному узлу. Порядок действий важнее скорости.',
    budget: 42,
    par: 29,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['mail', 'fin', 'print'],
    spread: 1,
    spreadAfter: { tick: 3, quota: 2 },
    insider: { flipAtTick: 3 },
    secure: ['insider'],
  },
  {
    id: 11,
    chapter: 3,
    name: 'Доступ',
    kicker: '11 · ПОСЛЕДСТВИЯ',
    brief:
      'Крот, скрытый резерв и два очага. Доступ вернулся изнутри. Закройте резерв и крота, потом восстанавливайте.',
    hint: 'Скан открывает резерв. Изъятие крота отменяет его удар.',
    budget: 44,
    par: 26,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['buh', 'print'],
    spread: 1,
    spreadAfter: { tick: 2, quota: 2 },
    hidden: ['backup'],
    secure: ['backup', 'insider'],
    insider: { flipAtTick: 2 },
  },
  {
    id: 12,
    chapter: 3,
    name: 'Совет',
    kicker: '12 · ПОСЛЕДСТВИЯ',
    brief:
      'Совет ждёт отчёт: поставка, крот и скрытый резерв в одном контуре. Три главы сходятся на доске. Докажите, что сеть под контролем.',
    hint: 'Сначала поставка и крот, потом резерв и восстановление. Каждая минута на доске видна.',
    budget: 50,
    par: 37,
    pulseMinutes: 4,
    firstPulse: 4,
    seeds: ['vendor', 'buh', 'print'],
    spread: 1,
    spreadAfter: { tick: 2, quota: 2 },
    hidden: ['backup'],
    secure: ['backup', 'vendor', 'insider'],
    vendor: true,
    insider: { flipAtTick: 2 },
    boss: true,
  },
]

export const LEVEL_COUNT = LEVELS.length

export function levelFor(run: RunState): LevelDef {
  return LEVELS[run.levelIndex] ?? LEVELS[0]
}

function levelByIndex(index: number): LevelDef {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, index))] ?? LEVELS[0]
}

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
  revealed: NodeId[]
  insiderFlipped: boolean
  lastRestored: NodeId | null
  scanPreview: NodeId[]
  stars: 0 | 1 | 2 | 3
  score: number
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
      revealed?: NodeId[]
      targets?: NodeId[]
    }
  | {
      kind: 'pulse'
      tick: number
      links: PulseLink[]
      infected: NodeId[]
      shielded: NodeId[]
      calmSources: NodeId[]
      supply: boolean
      quota: number
    }
  | {
      kind: 'insider'
      node: NodeId
      target: NodeId | null
      tick: number
    }
  | { kind: 'blocked'; reason: string; action?: ActionKind; node?: NodeId; role?: RoleId }
  | { kind: 'role'; role: RoleId; node: NodeId }
  | { kind: 'win'; stars: number; score: number; red: number; minutesLeft: number }
  | { kind: 'lose'; failure: Failure; node?: NodeId }

export type Step = { state: RunState; events: GameEvent[] }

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
  return {
    ...run,
    nodes,
    revealed: [...run.revealed],
    scanPreview: [...run.scanPreview],
  }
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
    revealed: [],
    insiderFlipped: false,
    lastRestored: null,
    scanPreview: [],
    stars: 0,
    score: 0,
    restored: 0,
    actions: 0,
  }
}

/** Vendor and insider only exist on levels that declare the twist. */
export function nodeInLevel(run: RunState, id: NodeId): boolean {
  const level = levelFor(run)
  if (id === 'vendor') return Boolean(level.vendor)
  if (id === 'insider') return Boolean(level.insider)
  return true
}

export function isNodeVisible(run: RunState, id: NodeId): boolean {
  if (!nodeInLevel(run, id)) return false
  const level = levelFor(run)
  if ((level.hidden ?? []).includes(id) && !run.revealed.includes(id)) return false
  return true
}

export function visibleNodes(run: RunState): NodeMeta[] {
  return NODES.filter((node) => isNodeVisible(run, node.id))
}

export function allInfected(run: RunState): NodeId[] {
  return NODE_IDS.filter((id) => nodeInLevel(run, id) && run.nodes[id].infected)
}

export function activeInfected(run: RunState): NodeId[] {
  return NODE_IDS.filter((id) => {
    const node = run.nodes[id]
    return (
      nodeInLevel(run, id) &&
      node.infected &&
      !node.isolated &&
      !node.seized
    )
  })
}

export function isSecure(run: RunState, id: NodeId): boolean {
  if (!isNodeVisible(run, id)) return false
  const node = run.nodes[id]
  if (id === 'vendor') return node.isolated || node.seized
  if (id === 'insider') {
    return node.seized || (!node.infected && (node.isolated || node.patched))
  }
  return !node.infected && (node.isolated || node.patched)
}

export function missingSecure(run: RunState): NodeId[] {
  return (levelFor(run).secure ?? []).filter((id) => !isSecure(run, id))
}

export function supplyActive(run: RunState): boolean {
  const level = levelFor(run)
  if (!level.vendor) return false
  const node = run.nodes.vendor
  return node.infected && !node.isolated && !node.seized
}

export function insiderTicksLeft(run: RunState): number | null {
  const level = levelFor(run)
  if (!level.insider) return null
  if (run.insiderFlipped) return null
  const node = run.nodes.insider
  if (node.seized || node.isolated || node.patched) return null
  return Math.max(0, level.insider.flipAtTick - (run.ticks + 1))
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

/** Supply-chain twist: an active vendor adds one target to every pulse. */
export function pulseQuota(run: RunState, tickNumber = run.ticks + 1): number {
  return spreadQuota(run, tickNumber) + (supplyActive(run) ? 1 : 0)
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
      if (!nodeInLevel(run, neighbour)) continue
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
  return candidatesFrom(run, spreadingSources(run)).slice(0, pulseQuota(run))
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

  // Supply chain: the external vendor is not under our control.
  if (id === 'vendor' && action !== 'isolate' && action !== 'seize') {
    return { ok: false, reason: 'Внешний узел: изоляция или изъятие.', cost }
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
      const hiddenLeft = (level.hidden ?? []).some((hidden) => !run.revealed.includes(hidden))
      if (!hiddenLeft && activeInfected(run).length === 0) {
        return { ok: false, reason: 'Новых целей нет.', cost }
      }
      break
    }
    case 'cascade': {
      if (node.infected) return { ok: false, reason: 'Каскад не ставится на заражённый узел.', cost }
      if (node.isolated) return { ok: false, reason: 'Узел изолирован.', cost }
      const neighbours = ADJACENCY[id].filter((neighbour) => {
        if (neighbour === 'vendor') return false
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
      if (node.seized) return { ok: false, reason: 'Узел уже изъят.', cost }
      if (node.isolated) return { ok: false, reason: 'Узел уже изолирован.', cost }
      if (!node.infected && id !== 'insider') {
        return { ok: false, reason: 'Изъять можно только заражённый узел.', cost }
      }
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

/**
 * Score: 40 base, up to 35 for finishing near par, 25 for a clean network.
 * A contained win can never reach three stars; three stars need clean + pace.
 */
export function scoreRun(run: RunState): number {
  if (run.status !== 'won') return 0
  const level = levelFor(run)
  const window = Math.max(1, level.budget - level.par)
  const efficiency = Math.max(
    0,
    Math.min(1, (level.budget - run.minutes) / window),
  )
  const clean = allInfected(run).length === 0
  const score = 40 + Math.round(35 * efficiency) + (clean ? 25 : 0)
  return Math.max(0, Math.min(100, score))
}

export function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score >= 85) return 3
  if (score >= 65) return 2
  return 1
}

function finishWin(run: RunState): Step {
  const next = cloneRun(run)
  next.status = 'won'
  next.winReason = allInfected(next).length === 0 ? 'clean' : 'contained'
  next.score = scoreRun(next)
  next.stars = starsForScore(next.score)
  return {
    state: next,
    events: [
      {
        kind: 'win',
        stars: next.stars,
        score: next.score,
        red: allInfected(next).length,
        minutesLeft: minutesLeft(next),
      },
    ],
  }
}

function lose(run: RunState, failure: Failure): Step {
  const next = cloneRun(run)
  next.status = 'lost'
  next.failure = failure
  next.stars = 0
  next.score = 0
  if (failure === 'backup') {
    if (!next.revealed.includes('backup')) next.revealed.push('backup')
  }
  return { state: next, events: [{ kind: 'lose', failure }] }
}

function insiderTarget(run: RunState): NodeId | null {
  const last = run.lastRestored
  if (last) {
    const node = run.nodes[last]
    if (nodeInLevel(run, last) && !node.infected && !node.seized) return last
  }
  const preferred: NodeId[] = [
    'dc',
    'fin',
    'buh',
    'print',
    'wifi',
    'mail',
    'vpn',
    'backup',
    'vendor',
  ]
  return (
    preferred.find((id) => {
      if (!nodeInLevel(run, id)) return false
      const node = run.nodes[id]
      return (
        !node.infected &&
        !node.isolated &&
        !node.patched &&
        !node.seized &&
        !node.shield
      )
    }) ?? null
  )
}

/** Insider twist: flip on schedule and re-open one node. */
function flipInsider(run: RunState, tickNumber: number): GameEvent | null {
  const level = levelFor(run)
  if (!level.insider || run.insiderFlipped) return null
  if (tickNumber < level.insider.flipAtTick) return null
  const mole = run.nodes.insider
  if (mole.seized || mole.isolated || mole.patched) return null

  mole.infected = true
  run.insiderFlipped = true
  const target = insiderTarget(run)
  if (target) {
    const node = run.nodes[target]
    node.infected = true
    node.isolated = false
    node.patched = false
    node.shield = false
  }
  return { kind: 'insider', node: 'insider', target, tick: tickNumber }
}

function resolvePulse(run: RunState): Step {
  const level = levelFor(run)
  const next = cloneRun(run)
  const tickNumber = next.ticks + 1
  const quota = pulseQuota(next, tickNumber)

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

  const events: GameEvent[] = [
    {
      kind: 'pulse',
      tick: tickNumber,
      links,
      infected,
      shielded,
      calmSources,
      supply: supplyActive(next),
      quota,
    },
  ]

  const insider = flipInsider(next, tickNumber)
  if (insider) events.push(insider)

  if (infected.includes('backup') && !next.revealed.includes('backup')) {
    next.revealed.push('backup')
  }

  if (next.nodes.backup.infected && level.hidden?.includes('backup')) {
    const lost = lose(next, 'backup')
    return { state: lost.state, events: [...events, ...lost.events] }
  }

  if (activeInfected(next).length >= 6) {
    const lost = lose(next, 'overwhelmed')
    return { state: lost.state, events: [...events, ...lost.events] }
  }

  return { state: next, events }
}

function resolveDuePulses(run: RunState, events: GameEvent[]): RunState {
  let next = run
  let guard = 0
  while (next.status === 'playing' && next.minutes >= next.nextPulseAt && guard < 8) {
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
      next.lastRestored = id
      break
    case 'scan': {
      const hidden = levelByIndex(next.levelIndex).hidden ?? []
      next.revealed = [...new Set([...next.revealed, ...hidden])]
      const targets = nextTargets(next)
      next.scanPreview = targets
      events.push({
        kind: 'action',
        action,
        node: id,
        minutes: ACTIONS[action].minutes,
        revealed: hidden,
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
        if (neighbour === 'vendor') continue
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
      // Catching the mole or quarantining the supplier removes the payload.
      if (id === 'vendor' || id === 'insider') node.infected = false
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
              : `Не закрыто: ${missing.map((id) => NODE_BY_ID[id].label).join(', ')}.`,
          },
        ],
      }
    }

    return finishWin(run)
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

/**
 * Crisis Bridge — incident-room arcade prototype rules.
 *
 * The source content lives in `src/games/crisis-bridge/levels.ts`. This module
 * compresses the first three scenarios into a 15-minute, three-span bridge:
 * every role sees different facts, and the player drags facts into the shared
 * bridge. The problem, the map names and the fact copy stay sourced from the
 * existing crisis-bridge levels so the prototype does not fork the curriculum.
 */
import { CB_ROLE_CAST, crisisBridgeLevels } from '../games/crisis-bridge/levels'
import { ROLE_IDS } from '../games/crisis-bridge/types'
import type { CrisisLevel, Fact, FactKind, RoleId } from '../games/crisis-bridge/types'

export const LEVEL_SECONDS = 60
export const LEVEL_MS = LEVEL_SECONDS * 1000
export const MINUTE_BUDGET = 15
export const NODE_COUNT = 6

export const ROLE_ORDER = ROLE_IDS
export const ROLE_INFO: Record<
  RoleId,
  {
    name: string
    shortName: string
    mark: string
    title: string
    accent: string
    tab: string
  }
> = {
  engineer: {
    ...CB_ROLE_CAST.engineer,
    shortName: 'Тимур',
    accent: '#6fd2c1',
    tab: 'SRE',
  },
  commander: {
    ...CB_ROLE_CAST.commander,
    shortName: 'Ирина',
    accent: '#e0b060',
    tab: 'IC',
  },
  comms: {
    ...CB_ROLE_CAST.comms,
    shortName: 'Полина',
    accent: '#e8795e',
    tab: 'COM',
  },
}

export const KIND_LABEL: Record<FactKind, string> = {
  signal: 'SIGNAL',
  runbook: 'RUNBOOK',
  legal: 'LEGAL',
}

export const NODE_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 2],
  [1, 3],
  [2, 4],
  [3, 5],
  [4, 5],
]

export type SlotId = 'span-1' | 'span-2' | 'span-3'
export type Phase = 'brief' | 'playing' | 'won' | 'lost'
export type FailReason = 'shift' | 'systems' | 'clock'
export type FactTone = 'answer' | 'noise' | 'trap'
export type DeliveryOutcome =
  | 'filled'
  | 'won'
  | 'wrong'
  | 'redundant'
  | 'locked'
  | 'spent'
  | 'ignored'

export type ServiceNode = {
  label: string
  short: string
  startHealth: number
}

export type ProtoFact = {
  id: string
  owner: RoleId
  title: string
  detail: string
  kind: FactKind
  unlockAt: number
  tone: FactTone
}

export type ProtoSlot = {
  id: SlotId
  question: string
  answers: string[]
  node: number
}

export type ProtoLevel = {
  index: number
  id: number
  code: string
  title: string
  clockLabel: string
  severity: string
  service: string
  brief: string
  roles: Record<RoleId, { focus: string; blind: string }>
  nodes: ServiceNode[]
  slots: ProtoSlot[]
  facts: ProtoFact[]
  spread: number[]
  source: number
  support: number
}

export type RunState = {
  phase: Phase
  minutes: number
  timeLeftMs: number
  nodes: number[]
  slots: (string | null)[]
  delivered: string[]
  rejected: string[]
  wrong: number
  withheld: number
  notice: string
  stars: 0 | 1 | 2 | 3
  failReason: FailReason | null
  pulses: number
}

export type MinuteResult = {
  run: RunState
  withheld: number
}

export type DeliveryResult = {
  run: RunState
  outcome: DeliveryOutcome
  slotIndex: number | null
  targetNode: number | null
  delayed: boolean
}

type Blueprint = {
  brief: string
  nodes: ServiceNode[]
  slots: Array<{ question: string; answers: string[]; node: number }>
  unlocks: Record<string, number>
  spread: number[]
  source: number
  support: number
}

const BLUEPRINTS: Blueprint[] = [
  {
    brief:
      '22:41. Касса B тормозит: 4,8 секунды. Три факта держат мост. Найди их по ролям и перетащи в общий канал.',
    nodes: [
      { label: 'Касса B', short: 'checkout-b', startHealth: 58 },
      { label: 'Очередь', short: 'queue', startHealth: 82 },
      { label: 'Шлюз', short: 'gateway', startHealth: 76 },
      { label: 'Касса A', short: 'checkout-a', startHealth: 88 },
      { label: 'Поддержка', short: 'support', startHealth: 78 },
      { label: 'Статус', short: 'status', startHealth: 90 },
    ],
    slots: [
      { question: 'Где граница сбоя?', answers: ['f1-zone'], node: 0 },
      { question: 'Что изменилось перед сбоем?', answers: ['f1-release'], node: 2 },
      {
        question: 'Кто уже почувствовал?',
        answers: ['f1-synthetic', 'f1-support'],
        node: 4,
      },
    ],
    unlocks: {
      'f1-zone': 0,
      'f1-release': 0,
      'f1-rto': 1,
      'f1-synthetic': 2,
      'f1-support': 2,
    },
    spread: [0, 1, 2, 3, 4, 5],
    source: 0,
    support: 4,
  },
  {
    brief:
      '23:07. Панель врёт: 18% против 0,1%. Коллектор отстаёт. Мост держится на трёх фактах, а мерчанты ждут ответа.',
    nodes: [
      { label: 'Коллектор', short: 'collector', startHealth: 54 },
      { label: 'Grafana', short: 'grafana', startHealth: 72 },
      { label: 'Панель', short: 'dashboard', startHealth: 66 },
      { label: 'Шлюз', short: 'gateway', startHealth: 76 },
      { label: 'Поддержка', short: 'support', startHealth: 68 },
      { label: 'Биллинг', short: 'billing', startHealth: 84 },
    ],
    slots: [
      { question: 'Отказы реальны?', answers: ['f2-real'], node: 3 },
      {
        question: 'Почему панели спорят?',
        answers: ['f2-source', 'f2-lag'],
        node: 0,
      },
      { question: 'Кому отвечаем?', answers: ['f2-merchants'], node: 4 },
    ],
    unlocks: {
      'f2-real': 0,
      'f2-legal': 1,
      'f2-source': 1,
      'f2-lag': 2,
      'f2-merchants': 3,
      'f2-sla': 4,
    },
    spread: [0, 1, 2, 3, 4, 5],
    source: 0,
    support: 4,
  },
  {
    brief:
      '00:12. 14 280 повторов, у 2 100 платежей пустой ключ. Три звена моста — и поток остановлен.',
    nodes: [
      { label: 'Webhook', short: 'webhook', startHealth: 52 },
      { label: 'Очередь', short: 'queue', startHealth: 66 },
      { label: 'Billing', short: 'billing', startHealth: 58 },
      { label: 'Шлюз', short: 'gateway', startHealth: 78 },
      { label: 'Поддержка', short: 'support', startHealth: 70 },
      { label: 'Мерчанты', short: 'merchants', startHealth: 88 },
    ],
    slots: [
      { question: 'Сколько платежей задето?', answers: ['f3-dupes'], node: 2 },
      { question: 'Почему ключ пустой?', answers: ['f3-cause'], node: 0 },
      {
        question: 'Что обещаем мерчантам?',
        answers: ['f3-policy', 'f3-law'],
        node: 4,
      },
    ],
    unlocks: {
      'f3-dupes': 0,
      'f3-release': 1,
      'f3-cause': 1,
      'f3-merchants': 2,
      'f3-policy': 3,
      'f3-law': 4,
    },
    spread: [0, 1, 2, 3, 4, 5],
    source: 0,
    support: 4,
  },
]

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function compactDetail(text: string, limit = 132): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  const first = clean.split(/(?<=[.!?])\s+/)[0] ?? clean
  if (first.length <= limit) return first
  return `${first.slice(0, limit - 1).trimEnd()}…`
}

function clockFrom(clock: string): string {
  const match = clock.match(/(\d{2}:\d{2})/)
  return match?.[1] ?? '00:00'
}

function toneForFact(fact: Fact, answerIds: Set<string>): FactTone {
  if (answerIds.has(fact.id)) return 'answer'
  if (fact.targets.some((target) => target.quality === 'harmful')) return 'trap'
  return 'noise'
}

function buildLevel(source: CrisisLevel, index: number): ProtoLevel {
  const plan = BLUEPRINTS[index]
  if (!plan) throw new Error(`No Crisis Bridge arcade blueprint for level ${index + 1}`)
  if (plan.nodes.length !== NODE_COUNT) {
    throw new Error(`Crisis Bridge arcade level ${index + 1} needs ${NODE_COUNT} nodes`)
  }

  const answerIds = new Set(plan.slots.flatMap((slot) => slot.answers))
  for (const answerId of answerIds) {
    if (!source.facts.some((fact) => fact.id === answerId)) {
      throw new Error(`Missing fact ${answerId} in ${source.incidentCode}`)
    }
  }

  const facts: ProtoFact[] = source.facts.map((fact) => ({
    id: fact.id,
    owner: fact.owner,
    title: fact.title,
    detail: compactDetail(fact.detail),
    kind: fact.kind,
    unlockAt: clamp(plan.unlocks[fact.id] ?? 0, 0, MINUTE_BUDGET),
    tone: toneForFact(fact, answerIds),
  }))

  const slots: ProtoSlot[] = plan.slots.map((slot, slotIndex) => ({
    ...slot,
    id: `span-${slotIndex + 1}` as SlotId,
    node: clamp(slot.node, 0, NODE_COUNT - 1),
  }))

  return {
    index,
    id: source.id,
    code: source.incidentCode,
    title: source.title,
    clockLabel: clockFrom(source.clock),
    severity: source.severity,
    service: source.service,
    brief: plan.brief,
    roles: {
      engineer: { focus: source.roles.engineer.focus, blind: source.roles.engineer.blind },
      commander: { focus: source.roles.commander.focus, blind: source.roles.commander.blind },
      comms: { focus: source.roles.comms.focus, blind: source.roles.comms.blind },
    },
    nodes: plan.nodes,
    slots,
    facts,
    spread: plan.spread,
    source: plan.source,
    support: plan.support,
  }
}

export const ARCADE_LEVELS: ProtoLevel[] = crisisBridgeLevels
  .slice(0, BLUEPRINTS.length)
  .map((source, index) => buildLevel(source, index))

export function createRun(level: ProtoLevel): RunState {
  return {
    phase: 'brief',
    minutes: 0,
    timeLeftMs: LEVEL_MS,
    nodes: level.nodes.map((node) => node.startHealth),
    slots: level.slots.map(() => null),
    delivered: [],
    rejected: [],
    wrong: 0,
    withheld: 0,
    notice: '',
    stars: 0,
    failReason: null,
    pulses: 0,
  }
}

export function startRun(run: RunState): RunState {
  if (run.phase !== 'brief') return run
  return {
    ...run,
    phase: 'playing',
    notice: 'Мост пуст. Найди факт и передай его в общий канал.',
  }
}

export function isFactUnlocked(fact: ProtoFact, minutes: number): boolean {
  return fact.unlockAt <= minutes
}

export function factById(level: ProtoLevel, factId: string): ProtoFact | undefined {
  return level.facts.find((fact) => fact.id === factId)
}

export function factsForRole(level: ProtoLevel, role: RoleId): ProtoFact[] {
  return level.facts
    .filter((fact) => fact.owner === role)
    .slice()
    .sort((a, b) => a.unlockAt - b.unlockAt)
}

export function readyOfRole(level: ProtoLevel, run: RunState, role: RoleId): ProtoFact[] {
  return factsForRole(level, role).filter(
    (fact) =>
      isFactUnlocked(fact, run.minutes) &&
      !run.delivered.includes(fact.id) &&
      !run.rejected.includes(fact.id),
  )
}

export function waitingSlots(level: ProtoLevel, run: RunState): number[] {
  return level.slots.flatMap((slot, slotIndex) => {
    if (run.slots[slotIndex]) return []
    const ready = slot.answers.some((answerId) => {
      const fact = factById(level, answerId)
      return (
        fact !== undefined &&
        isFactUnlocked(fact, run.minutes) &&
        !run.delivered.includes(answerId) &&
        !run.rejected.includes(answerId)
      )
    })
    return ready ? [slotIndex] : []
  })
}

export function bridgeCount(run: RunState): number {
  return run.slots.filter(Boolean).length
}

export function healthPercent(run: RunState): number {
  if (run.nodes.length === 0) return 0
  return Math.round(run.nodes.reduce((sum, health) => sum + health, 0) / run.nodes.length)
}

export function clockAt(level: ProtoLevel, minutes: number): string {
  const parts = level.clockLabel.split(':').map(Number)
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return level.clockLabel
  }
  const total = parts[0] * 60 + parts[1] + Math.max(0, Math.round(minutes))
  const hours = String(Math.floor(total / 60) % 24).padStart(2, '0')
  const mins = String(total % 60).padStart(2, '0')
  return `${hours}:${mins}`
}

function lose(run: RunState, reason: FailReason, notice: string): RunState {
  return {
    ...run,
    phase: 'lost',
    stars: 0,
    failReason: reason,
    notice,
  }
}

export function starsFor(run: RunState): 0 | 1 | 2 | 3 {
  if (run.phase === 'lost') return 0
  if (
    run.wrong === 0 &&
    run.withheld === 0 &&
    run.minutes <= 8 &&
    healthPercent(run) >= 62
  ) {
    return 3
  }
  if (run.wrong <= 1 && healthPercent(run) >= 38) return 2
  return 1
}

function damageNodes(nodes: number[], indices: number[], amount: number): number[] {
  const next = nodes.slice()
  for (const index of indices) {
    if (index < 0 || index >= next.length) continue
    next[index] = clamp(next[index] - amount, 0, 100)
  }
  return next
}

function pushWave(level: ProtoLevel, run: RunState, withheldCount: number): RunState {
  if (run.phase !== 'playing') return run
  const nextMinute = Math.min(MINUTE_BUDGET, run.minutes + 1)
  const contained = bridgeCount(run)
  const scale = 1 - contained * 0.07
  const order = level.spread
  const hitA = order[(nextMinute - 1) % order.length]
  const hitB = order[nextMinute % order.length]
  const base = (7 + nextMinute * 1.4) * scale
  const pressure = (4 + nextMinute * 0.5) * scale

  let nodes = damageNodes(run.nodes, [hitA, hitB], base)
  nodes = damageNodes(nodes, [level.source], pressure)
  nodes = damageNodes(nodes, Array.from({ length: withheldCount }, () => level.source), 4)

  const nextRun: RunState = {
    ...run,
    minutes: nextMinute,
    nodes,
    pulses: run.pulses + 1,
    withheld: run.withheld + withheldCount,
  }

  const dead = nodes.findIndex((health) => health <= 0)
  if (dead >= 0) return lose(nextRun, 'systems', 'Сервис лёг.')
  if (nextMinute >= MINUTE_BUDGET) return lose(nextRun, 'clock', 'Пятнадцать минут вышли.')
  return nextRun
}

export function advanceMinute(level: ProtoLevel, run: RunState): MinuteResult {
  if (run.phase !== 'playing') {
    return { run, withheld: 0 }
  }
  const waiting = waitingSlots(level, run)
  const next = pushWave(level, run, waiting.length)
  const notice =
    next.phase === 'playing'
      ? waiting.length > 0
        ? `Мост просел. Ждут: ${waiting.length}.`
        : `Минута ${next.minutes}. Волна идёт.`
      : next.notice
  return {
    run: { ...next, notice },
    withheld: waiting.length,
  }
}

export function deliverFact(
  level: ProtoLevel,
  run: RunState,
  factId: string,
): DeliveryResult {
  const ignored: DeliveryResult = {
    run,
    outcome: 'ignored',
    slotIndex: null,
    targetNode: null,
    delayed: false,
  }
  if (run.phase !== 'playing') return ignored
  const fact = factById(level, factId)
  if (!fact) return ignored
  if (run.delivered.includes(factId) || run.rejected.includes(factId)) {
    return { ...ignored, outcome: 'spent' }
  }
  if (!isFactUnlocked(fact, run.minutes)) {
    return {
      ...ignored,
      outcome: 'locked',
      run: { ...run, notice: 'Факт ещё закрыт.' },
    }
  }

  const openIndex = level.slots.findIndex(
    (slot, slotIndex) => !run.slots[slotIndex] && slot.answers.includes(factId),
  )

  if (openIndex >= 0) {
    const slot = level.slots[openIndex]
    const nodes = run.nodes.map((health) => Math.min(100, health + 2))
    nodes[slot.node] = Math.min(100, nodes[slot.node] + 18)
    const slots = run.slots.slice()
    slots[openIndex] = factId
    const delivered = [...run.delivered, factId]
    const nextRun: RunState = {
      ...run,
      nodes,
      slots,
      delivered,
      notice: 'Факт в мосту.',
    }
    const complete = slots.every(Boolean)
    if (complete) {
      nextRun.phase = 'won'
      nextRun.notice = 'Мост закрыт.'
      nextRun.stars = starsFor(nextRun)
      return {
        run: nextRun,
        outcome: 'won',
        slotIndex: openIndex,
        targetNode: slot.node,
        delayed: false,
      }
    }
    return {
      run: nextRun,
      outcome: 'filled',
      slotIndex: openIndex,
      targetNode: slot.node,
      delayed: false,
    }
  }

  const alreadyKnown = level.slots.some(
    (slot, slotIndex) => run.slots[slotIndex] !== null && slot.answers.includes(factId),
  )
  if (alreadyKnown) {
    return {
      run: {
        ...run,
        rejected: [...run.rejected, factId],
        notice: 'Мост уже знает это.',
      },
      outcome: 'redundant',
      slotIndex: null,
      targetNode: null,
      delayed: false,
    }
  }

  let nodes = damageNodes(run.nodes, [level.source], fact.tone === 'trap' ? 14 : 10)
  if (fact.tone === 'trap') {
    nodes = damageNodes(nodes, [level.support], 7)
  }
  const penalized: RunState = {
    ...run,
    nodes,
    rejected: [...run.rejected, factId],
    wrong: run.wrong + 1,
  }
  const next = pushWave(level, penalized, 0)
  const notice =
    next.phase === 'playing'
      ? fact.tone === 'trap' && fact.kind !== 'legal'
        ? 'Ложное обещание. Минута потеряна.'
        : 'Не тот факт. Минута потеряна.'
      : next.notice
  return {
    run: { ...next, notice },
    outcome: 'wrong',
    slotIndex: null,
    targetNode: level.source,
    delayed: next.minutes > run.minutes,
  }
}

export function tickRun(run: RunState, deltaMs: number): RunState {
  if (run.phase !== 'playing' || deltaMs <= 0) return run
  const timeLeftMs = Math.max(0, run.timeLeftMs - deltaMs)
  if (timeLeftMs <= 0) {
    return lose({ ...run, timeLeftMs: 0 }, 'shift', 'Смена кончилась.')
  }
  return { ...run, timeLeftMs }
}

export const FAIL_COPY: Record<FailReason, { title: string; line: string }> = {
  shift: { title: 'СМЕНА КОНЧИЛАСЬ', line: 'Смена кончилась.' },
  systems: { title: 'СЕРВИС ЛЁГ', line: 'Сервис лёг.' },
  clock: { title: '15 МИНУТ ВЫШЛИ', line: 'Пятнадцать минут вышли.' },
}

export function totalStars(levelStars: number[]): number {
  return levelStars.reduce((sum, stars) => sum + stars, 0)
}

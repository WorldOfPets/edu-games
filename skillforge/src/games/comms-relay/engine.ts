import {
  LINK_IDS,
  LINK_LABELS,
  type Fragment,
  type LinkId,
  type LinkState,
  type OutcomeKey,
  type RelayFrame,
  type RelayLevel,
  type RelayResult,
  type RelayState,
  type ResultDimension,
  type TimelineEntry,
  type TimelineKind,
  type Transmission,
} from './types'

export const LINK_STATE_LABELS: Record<LinkState, string> = {
  dark: 'ждёт',
  active: 'замкнут',
  fault: 'обрыв',
}

export function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function fragmentById(level: RelayLevel, factId: string): Fragment | undefined {
  return level.fragments.find((fragment) => fragment.id === factId)
}

export function createRelayState(level: RelayLevel): RelayState {
  const links = {} as Record<LinkId, LinkState>
  for (const id of LINK_IDS) links[id] = 'dark'
  for (const id of level.initialActive) links[id] = 'active'
  for (const id of level.initialFaults) links[id] = 'fault'
  return { links, integrity: 100, used: 0, seconds: 0 }
}

export function isFragmentUnlocked(
  fragment: Fragment,
  transmittedIds: ReadonlySet<string>,
): boolean {
  return fragment.requires.every((id) => transmittedIds.has(id))
}

export function missingRequirements(
  level: RelayLevel,
  fragment: Fragment,
  transmittedIds: ReadonlySet<string>,
): Fragment[] {
  return fragment.requires.flatMap((id) => {
    if (transmittedIds.has(id)) return []
    const required = fragmentById(level, id)
    return required ? [required] : []
  })
}

export function visibleFragments(
  level: RelayLevel,
  role: RelayLevel['roleIds'][number],
  transmittedOrder: string[],
): Fragment[] {
  if (!level.roleIds.includes(role)) return []
  const own = level.fragments.filter((fragment) => fragment.owner === role)
  const foreign = transmittedOrder.flatMap((id) => {
    const fragment = fragmentById(level, id)
    return fragment && fragment.owner !== role ? [fragment] : []
  })
  return [...own, ...foreign]
}

export function receivedFragments(
  level: RelayLevel,
  role: RelayLevel['roleIds'][number],
  transmittedOrder: string[],
): Fragment[] {
  return transmittedOrder.flatMap((id) => {
    const fragment = fragmentById(level, id)
    return fragment && fragment.owner !== role ? [fragment] : []
  })
}

export function sharedFragments(level: RelayLevel, transmittedOrder: string[]): Fragment[] {
  return transmittedOrder.flatMap((id) => {
    const fragment = fragmentById(level, id)
    return fragment ? [fragment] : []
  })
}

export function transmissionError(
  level: RelayLevel,
  state: RelayState,
  factId: string,
  from: RelayLevel['roleIds'][number],
  transmittedIds: ReadonlySet<string>,
): string | null {
  const fragment = fragmentById(level, factId)
  if (!fragment) return 'Такого фрагмента нет на пульте.'
  if (!level.roleIds.includes(from) || fragment.owner !== from) {
    return 'Этот фрагмент принадлежит другому пульту.'
  }
  if (transmittedIds.has(factId)) return 'Этот фрагмент уже в эфире.'
  if (state.used >= level.transmissionLimit) return 'Пакеты смены закончились.'

  const missing = missingRequirements(level, fragment, transmittedIds)
  if (missing.length > 0) {
    return `Сначала передай: ${missing.map((item) => `«${item.title}»`).join(', ')}.`
  }
  return null
}

function activateLinks(
  links: Record<LinkId, LinkState>,
  ids: LinkId[],
): { activated: LinkId[]; repaired: LinkId[]; links: Record<LinkId, LinkState> } {
  const next = { ...links }
  const activated: LinkId[] = []
  const repaired: LinkId[] = []
  for (const id of ids) {
    if (next[id] === 'fault') repaired.push(id)
    else if (next[id] === 'dark') activated.push(id)
    next[id] = 'active'
  }
  return { activated, repaired, links: next }
}

function breakLinks(
  links: Record<LinkId, LinkState>,
  ids: LinkId[],
): { broken: LinkId[]; links: Record<LinkId, LinkState> } {
  const next = { ...links }
  const broken: LinkId[] = []
  for (const id of ids) {
    if (next[id] !== 'fault') broken.push(id)
    next[id] = 'fault'
  }
  return { broken, links: next }
}

type AppliedFragment = {
  state: RelayState
  activated: LinkId[]
  repaired: LinkId[]
  broken: LinkId[]
  note: string
  trap: boolean
}

function applyFragment(
  _level: RelayLevel,
  state: RelayState,
  fragment: Fragment,
  transmittedIds: ReadonlySet<string>,
): AppliedFragment {
  const trapSafe =
    !fragment.trap ||
    fragment.trap.safeAfter.every((id) => transmittedIds.has(id))
  const activates = trapSafe ? fragment.activates : []
  const breaks = trapSafe ? fragment.breaks : (fragment.trap?.unsafeBreaks ?? [])
  const integrityDelta = trapSafe
    ? fragment.integrityDelta
    : (fragment.trap?.unsafeIntegrity ?? 0)

  const activatedResult = activateLinks(state.links, activates)
  const brokenResult = breakLinks(activatedResult.links, breaks)
  const nextState: RelayState = {
    links: brokenResult.links,
    integrity: clampValue(state.integrity + integrityDelta, 0, 100),
    used: state.used + 1,
    seconds: state.seconds + fragment.seconds,
  }
  const note = trapSafe
    ? (fragment.trap?.safeNote ?? fragment.note)
    : (fragment.trap?.unsafeNote ?? fragment.note)

  return {
    state: nextState,
    activated: activatedResult.activated,
    repaired: activatedResult.repaired,
    broken: brokenResult.broken,
    note,
    trap: !trapSafe,
  }
}

export function activeTargets(level: RelayLevel, state: RelayState): LinkId[] {
  return level.targets.filter((id) => state.links[id] === 'active')
}

function stateIsRouted(level: RelayLevel, state: RelayState): boolean {
  return level.targets.every((id) => state.links[id] === 'active')
}

function classifyFrame(
  level: RelayLevel,
  frames: RelayFrame[],
  index: number,
): TimelineKind {
  const frame = frames[index]
  if (frame.broken.length > 0 || frame.trap) return 'trap'

  const targeted = new Set(level.targets)
  const hitTarget = [...frame.activated, ...frame.repaired].some((id) =>
    targeted.has(id),
  )
  if (hitTarget) return 'route'

  const later = frames.slice(index + 1)
  const isSupport = later.some((nextFrame) => {
    const nextFact = fragmentById(level, nextFrame.factId)
    if (!nextFact) return false
    if (nextFact.requires.includes(frame.factId)) return true
    return nextFact.trap?.safeAfter.includes(frame.factId) ?? false
  })
  return isSupport ? 'support' : 'noise'
}

function frameTone(kind: TimelineKind): 'good' | 'warn' | 'bad' {
  if (kind === 'route' || kind === 'support') return 'good'
  if (kind === 'trap') return 'bad'
  return 'warn'
}

function outcomeFor(
  level: RelayLevel,
  passed: boolean,
  failed: boolean,
  stars: 0 | 1 | 2 | 3,
): { outcomeKey: OutcomeKey; outcomeTitle: string; outcomeText: string } {
  if (passed) {
    const key: OutcomeKey = stars === 3 ? 'routed' : 'steady'
    return {
      outcomeKey: key,
      outcomeTitle:
        key === 'routed' ? level.outcomes.success : level.outcomes.degraded,
      outcomeText:
        key === 'routed'
          ? 'Линия собрана. Смена засчитана без лишнего эфира.'
          : 'Сигнал дошёл, но смена потеряла часть эфира.',
    }
  }
  return {
    outcomeKey: 'lost',
    outcomeTitle: failed ? level.outcomes.failed : 'Смена продолжается',
    outcomeText: failed
      ? 'Линия не собрана. Разбери, какой пакет сломал маршрут, и повтори смену.'
      : 'В линии ещё есть пакеты. Проверь схему и продолжай.',
  }
}

export function simulateRelay(
  level: RelayLevel,
  transmissions: Transmission[],
): RelayResult {
  let state = createRelayState(level)
  const frames: RelayFrame[] = []
  const seen = new Set<string>()
  let invalid = 0

  for (const step of transmissions) {
    const error = transmissionError(level, state, step.factId, step.from, seen)
    if (error) {
      invalid += 1
      continue
    }
    const fragment = fragmentById(level, step.factId)
    if (!fragment) {
      invalid += 1
      continue
    }

    const applied = applyFragment(level, state, fragment, seen)
    const frame: RelayFrame = {
      factId: fragment.id,
      from: fragment.owner,
      title: fragment.title,
      note: applied.note,
      activated: applied.activated,
      repaired: applied.repaired,
      broken: applied.broken,
      integrity: applied.state.integrity,
      seconds: applied.state.seconds,
      used: applied.state.used,
      linkStates: { ...applied.state.links },
      trap: applied.trap,
      status: 'ok',
    }
    frames.push(frame)
    state = applied.state
    seen.add(fragment.id)

    const timeFailed = state.seconds > level.secondsBudget
    const integrityFailed = state.integrity < level.integrityFloor
    const routeComplete = stateIsRouted(level, state)

    if (timeFailed || integrityFailed) {
      frame.status = 'failure'
      break
    }
    if (routeComplete) {
      frame.status = 'success'
      break
    }
    if (state.used >= level.transmissionLimit) {
      frame.status = 'failure'
      break
    }
  }

  const kinds = frames.map((_, index) => classifyFrame(level, frames, index))
  let useful = 0
  let noise = 0
  let harmful = 0
  for (const kind of kinds) {
    if (kind === 'route' || kind === 'support') useful += 1
    else if (kind === 'trap') harmful += 1
    else noise += 1
  }
  const chatter = noise + harmful
  const trapsSprung = frames.filter((frame) => frame.trap).length
  const routed = stateIsRouted(level, state)
  const hardFailure =
    invalid > 0 ||
    state.integrity < level.integrityFloor ||
    state.seconds > level.secondsBudget ||
    (state.used >= level.transmissionLimit && !routed) ||
    (routed && chatter > level.maxNoise)
  const passed = frames.length > 0 && routed && !hardFailure
  const failed = hardFailure

  if (!passed && frames.length > 0 && frames[frames.length - 1].status === 'success') {
    frames[frames.length - 1] = {
      ...frames[frames.length - 1],
      status: 'failure',
    }
  }

  const targetTime = Math.max(1, level.secondsBudget)
  const routeValue = level.targets.length === 0 ? 1 : activeTargets(level, state).length / level.targets.length
  const integrityValue = clampValue(
    ((state.integrity - level.integrityFloor) /
      Math.max(1, 100 - level.integrityFloor)) *
      100,
    0,
    100,
  ) / 100
  const precisionValue = state.used === 0 ? 0 : useful / state.used
  const quietValue =
    state.used === 0 ? 0 : Math.max(0, 1 - chatter / Math.max(1, state.used))
  const timeValue = Math.max(0, Math.min(1, 1 - state.seconds / targetTime))

  const rawScore =
    routeValue * 40 +
    integrityValue * 20 +
    precisionValue * 15 +
    quietValue * 10 +
    timeValue * 15
  const stars: 0 | 1 | 2 | 3 = passed
    ? rawScore >= 85
      ? 3
      : rawScore >= 70
        ? 2
        : 1
    : 0
  const score = failed
    ? Math.min(45, Math.round(rawScore))
    : Math.round(rawScore)
  const outcome = outcomeFor(level, passed, failed, stars)

  const failureReasons: string[] = []
  if (invalid > 0) {
    failureReasons.push(
      `Часть пакетов не прошла проверку: ${invalid}. Проверь пульт и порядок фактов.`,
    )
  }
  if (frames.length === 0) {
    failureReasons.push('В линию не ушёл ни один пакет.')
  } else {
    const missing = level.targets.filter((id) => state.links[id] !== 'active')
    if (missing.length > 0) {
      failureReasons.push(
        `Не собраны каналы: ${missing.map((id) => LINK_LABELS[id]).join(', ')}.`,
      )
    }
    if (state.integrity < level.integrityFloor) {
      failureReasons.push(
        `Целостность ${state.integrity}% ниже порога ${level.integrityFloor}%.`,
      )
    }
    if (state.seconds > level.secondsBudget) {
      failureReasons.push(
        `Эфир ${formatClock(state.seconds)} превысил бюджет ${formatClock(level.secondsBudget)}.`,
      )
    }
    if (chatter > level.maxNoise) {
      failureReasons.push(
        `Лишних пакетов: ${chatter}. Допустимо: ${level.maxNoise}.`,
      )
    }
    if (state.used >= level.transmissionLimit && !routed) {
      failureReasons.push(
        `Пакеты смены закончились: ${state.used} из ${level.transmissionLimit}.`,
      )
    }
    if (passed) failureReasons.length = 0
  }

  const dimensions: ResultDimension[] = [
    {
      key: 'route',
      label: 'Маршрут',
      points: Math.round(routeValue * 40),
      max: 40,
      detail: `${activeTargets(level, state).length} из ${level.targets.length} каналов активны`,
    },
    {
      key: 'integrity',
      label: 'Целостность',
      points: Math.round(integrityValue * 20),
      max: 20,
      detail: `${state.integrity}% при пороге ${level.integrityFloor}%`,
    },
    {
      key: 'precision',
      label: 'Точность',
      points: Math.round(precisionValue * 15),
      max: 15,
      detail: `${useful} полезных из ${state.used} переданных`,
    },
    {
      key: 'quiet',
      label: 'Тишина',
      points: Math.round(quietValue * 10),
      max: 10,
      detail:
        chatter === 0
          ? 'Ни одного лишнего пакета'
          : `${noise} шумных, ${harmful} вредных`,
    },
    {
      key: 'time',
      label: 'Эфир',
      points: Math.round(timeValue * 15),
      max: 15,
      detail: `${formatClock(state.seconds)} из ${formatClock(level.secondsBudget)}`,
    },
  ]

  const timeline: TimelineEntry[] = frames.map((frame, index) => ({
    id: `t-${level.id}-${index}-${frame.factId}`,
    factId: frame.factId,
    title: frame.title,
    from: frame.from,
    atSeconds: frame.seconds,
    detail: frame.note,
    tone: frameTone(kinds[index]),
    kind: kinds[index],
  }))

  return {
    score,
    stars,
    passed,
    failed,
    failureReasons,
    outcomeKey: outcome.outcomeKey,
    outcomeTitle: outcome.outcomeTitle,
    outcomeText: outcome.outcomeText,
    state,
    frames,
    timeline,
    dimensions,
    used: state.used,
    limit: level.transmissionLimit,
    useful,
    noise,
    harmful,
    chatter,
    trapsSprung,
    integrity: state.integrity,
    activeTargets: activeTargets(level, state),
    targetTotal: level.targets.length,
    seconds: state.seconds,
    secondsBudget: level.secondsBudget,
  }
}

export function transmissionsFor(level: RelayLevel, factIds: string[]): Transmission[] {
  return factIds.flatMap((factId) => {
    const fragment = fragmentById(level, factId)
    return fragment ? [{ factId, from: fragment.owner }] : []
  })
}

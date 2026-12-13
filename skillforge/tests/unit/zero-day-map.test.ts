import { describe, expect, it } from 'vitest'
import {
  ACTIONS,
  CHAPTERS,
  LEVELS,
  NODES,
  NODE_IDS,
  activeInfected,
  allInfected,
  canPerform,
  createRun,
  insiderTicksLeft,
  isNodeVisible,
  isSecure,
  nextTick,
  nodeInLevel,
  performAction,
  placeRole,
  pulseQuota,
  scoreRun,
  spreadQuota,
  starsForScore,
  supplyActive,
  type NodeId,
  type RunState,
} from '../../src/arcade/zero-day-map'

function act(
  run: RunState,
  action: Parameters<typeof performAction>[1],
  node: Parameters<typeof performAction>[2],
) {
  return performAction(run, action, node)
}

function quiet(run: RunState): RunState {
  return { ...run, nextPulseAt: 999, nodes: structuredClone(run.nodes) }
}

function clearNodes(run: RunState): RunState {
  const next = quiet(run)
  for (const id of NODE_IDS) {
    next.nodes[id] = {
      infected: false,
      isolated: false,
      patched: false,
      seized: false,
      shield: false,
      role: null,
    }
  }
  return next
}

describe('campaign shape', () => {
  it('ships 12 incidents in three chapters of four', () => {
    expect(LEVELS).toHaveLength(12)
    expect(CHAPTERS).toHaveLength(3)
    for (const chapter of CHAPTERS) {
      expect(LEVELS.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(LEVELS[11].boss).toBe(true)
    expect(LEVELS.filter((level) => level.boss)).toHaveLength(1)
  })

  it('keeps every incident inside the 40-word brief budget', () => {
    for (const level of LEVELS) {
      const words = level.brief.trim().split(/\s+/)
      expect(words.length, level.name).toBeLessThanOrEqual(40)
      expect(level.hint.length).toBeGreaterThan(10)
      expect(level.par).toBeLessThan(level.budget)
      expect(level.seeds.length).toBeGreaterThan(0)
      expect(level.pulseMinutes).toBe(4)
    }
  })

  it('gives every chapter exactly one twist', () => {
    const backup = LEVELS.filter((level) => (level.hidden ?? []).includes('backup'))
    const supply = LEVELS.filter((level) => level.vendor)
    const insider = LEVELS.filter((level) => level.insider)
    expect(backup.map((level) => level.id)).toEqual([3, 4, 11, 12])
    expect(supply.map((level) => level.id)).toEqual([5, 6, 7, 8, 12])
    expect(insider.map((level) => level.id)).toEqual([9, 10, 11, 12])
    expect(CHAPTERS.map((chapter) => chapter.twist)).toEqual([
      'backup',
      'supply',
      'insider',
    ])
  })

  it('adds the vendor and the insider only when their chapter uses them', () => {
    expect(NODES).toHaveLength(10)
    const chapterOne = createRun(0)
    expect(nodeInLevel(chapterOne, 'vendor')).toBe(false)
    expect(nodeInLevel(chapterOne, 'insider')).toBe(false)
    expect(isNodeVisible(chapterOne, 'vendor')).toBe(false)
    const chapterTwo = createRun(4)
    expect(isNodeVisible(chapterTwo, 'vendor')).toBe(true)
    expect(isNodeVisible(chapterTwo, 'insider')).toBe(false)
    const chapterThree = createRun(8)
    expect(isNodeVisible(chapterThree, 'vendor')).toBe(false)
    expect(isNodeVisible(chapterThree, 'insider')).toBe(true)
  })
})

describe('infection clock and base actions', () => {
  it('seeds level 1 with one node and pulses without spreading it', () => {
    const run = createRun(0)
    expect(allInfected(run)).toEqual(['mail'])
    const step = act(run, 'isolate', 'mail')
    expect(step.state.minutes).toBe(4)
    expect(step.state.ticks).toBe(1)
    expect(allInfected(step.state)).toEqual(['mail'])
  })

  it('spreads one node per pulse after a move', () => {
    const step = act(createRun(1), 'isolate', 'buh')
    expect(step.state.ticks).toBe(1)
    expect(step.state.nodes.dc.infected).toBe(true)
    expect(step.state.nodes.print.infected).toBe(false)
  })

  it('requires isolation before restore', () => {
    const run = createRun(0)
    expect(canPerform(run, 'restore', 'mail').ok).toBe(false)
    const isolated = act(quiet(run), 'isolate', 'mail').state
    expect(canPerform(isolated, 'restore', 'mail').ok).toBe(true)
    const restored = act(isolated, 'restore', 'mail').state
    expect(restored.nodes.mail.infected).toBe(false)
    expect(restored.restored).toBe(1)
  })

  it('calm consumes one pulse on the next risk node', () => {
    let run = quiet(createRun(1))
    run = placeRole(run, 'comms', 'dc').state
    run = act(run, 'calm', 'dc').state
    run = { ...run, nextPulseAt: 4 }
    run = act(run, 'isolate', 'buh').state
    expect(run.nodes.dc.infected).toBe(false)
    expect(run.nodes.dc.shield).toBe(false)
    expect(run.nodes.print.infected).toBe(false)
  })

  it('moves one role token and gates the role action', () => {
    let run = quiet(createRun(0))
    run = placeRole(run, 'lawyer', 'mail').state
    expect(run.nodes.mail.role).toBe('lawyer')
    expect(canPerform(run, 'seize', 'mail').ok).toBe(true)
    run = placeRole(run, 'lawyer', 'vpn').state
    expect(run.nodes.mail.role).toBeNull()
    expect(run.nodes.vpn.role).toBe('lawyer')
    expect(canPerform(run, 'seize', 'vpn').ok).toBe(false)
    run = placeRole(run, 'lawyer', 'mail').state
    const seized = act(run, 'seize', 'mail').state
    expect(seized.nodes.mail.seized).toBe(true)
    expect(activeInfected(seized)).toHaveLength(0)
  })

  it('cascade patches clean neighbours but never the hidden reserve', () => {
    let run = quiet(createRun(0))
    run = placeRole(run, 'engineer', 'dc').state
    const step = act(run, 'cascade', 'dc')
    expect(step.state.nodes.dc.patched).toBe(true)
    expect(step.state.nodes.fin.patched).toBe(true)
    expect(step.state.nodes.wifi.patched).toBe(true)
    expect(step.state.minutes).toBe(9)

    let hidden = quiet(createRun(2))
    hidden = placeRole(hidden, 'engineer', 'fin').state
    const hiddenStep = act(hidden, 'cascade', 'fin')
    expect(hiddenStep.state.nodes.backup.patched).toBe(false)
    expect(hiddenStep.state.revealed).not.toContain('backup')
  })

  it('escalates the quota on later pulses', () => {
    const level2 = createRun(1)
    expect(spreadQuota(level2, 1)).toBe(1)
    expect(spreadQuota(level2, 2)).toBe(1)
    expect(spreadQuota(level2, 3)).toBe(2)
    expect(ACTIONS.cascade.minutes).toBe(9)
  })
})

describe('chapter 1 twist: hidden backup', () => {
  it('hides the reserve until a SOC scan reveals it', () => {
    const run = createRun(2)
    expect(isNodeVisible(run, 'backup')).toBe(false)
    expect(canPerform(run, 'isolate', 'backup').ok).toBe(false)
    const soc = placeRole(run, 'soc', 'buh').state
    const scanned = act(soc, 'scan', 'buh')
    expect(scanned.state.revealed).toContain('backup')
    expect(isNodeVisible(scanned.state, 'backup')).toBe(true)
    expect(scanned.events.some((event) => event.kind === 'action')).toBe(true)
  })

  it('blocks the win while the reserve is hidden', () => {
    let run = clearNodes(createRun(2))
    run.nodes.buh.isolated = true
    run.nodes.print.isolated = true
    const step = nextTick(run)
    expect(step.state.status).toBe('playing')
    expect(step.events[0]).toMatchObject({ kind: 'blocked' })
    expect(isSecure(run, 'backup')).toBe(false)
  })

  it('loses the run when the pulse reaches the reserve', () => {
    let run = clearNodes(createRun(2))
    run = { ...run, nextPulseAt: 4, minutes: 0, revealed: ['backup'] }
    run.nodes.fin.infected = true
    run.nodes.buh.infected = true
    run.nodes.print.infected = true
    run.nodes.dc.isolated = true
    const step = nextTick(run)
    expect(step.state.status).toBe('lost')
    expect(step.state.failure).toBe('backup')
  })
})

describe('chapter 2 twist: supply chain', () => {
  it('adds one target while the vendor is active', () => {
    const run = createRun(4)
    expect(supplyActive(run)).toBe(true)
    expect(spreadQuota(run, 1)).toBe(1)
    expect(pulseQuota(run, 1)).toBe(2)
  })

  it('cannot be patched or restored from the office', () => {
    const run = createRun(4)
    expect(canPerform(run, 'patch', 'vendor').ok).toBe(false)
    expect(canPerform(run, 'restore', 'vendor').ok).toBe(false)
    expect(canPerform(run, 'isolate', 'vendor').ok).toBe(true)
  })

  it('seizing the supplier clears the payload and the extra pulse', () => {
    let run = quiet(createRun(4))
    run = placeRole(run, 'lawyer', 'vendor').state
    expect(canPerform(run, 'seize', 'vendor').ok).toBe(true)
    run = act(run, 'seize', 'vendor').state
    expect(run.nodes.vendor.seized).toBe(true)
    expect(run.nodes.vendor.infected).toBe(false)
    expect(supplyActive(run)).toBe(false)
    expect(pulseQuota(run, 1)).toBe(1)
    expect(isSecure(run, 'vendor')).toBe(true)
  })

  it('is required for the chapter win', () => {
    let run = clearNodes(createRun(4))
    run.nodes.mail.isolated = true
    const blocked = nextTick(run)
    expect(blocked.state.status).toBe('playing')
    run.nodes.vendor.seized = true
    run.nodes.vendor.infected = false
    const won = nextTick(run)
    expect(won.state.status).toBe('won')
    expect(won.state.winReason).toBe('clean')
  })
})

describe('chapter 3 twist: insider', () => {
  it('counts down to the flip tick', () => {
    const run = createRun(8)
    expect(insiderTicksLeft(run)).toBe(2)
    expect(isSecure(run, 'insider')).toBe(false)
  })

  it('allows the lawyer to seize the mole before the flip', () => {
    const run = createRun(8)
    expect(canPerform(run, 'seize', 'insider').ok).toBe(false)
    const withLawyer = placeRole(run, 'lawyer', 'insider').state
    expect(canPerform(withLawyer, 'seize', 'insider').ok).toBe(true)
    const seized = act(quiet(withLawyer), 'seize', 'insider').state
    expect(seized.nodes.insider.seized).toBe(true)
    expect(insiderTicksLeft(seized)).toBeNull()
    expect(isSecure(seized, 'insider')).toBe(true)
  })

  it('flips on tick three and re-opens the last restored node', () => {
    let run = clearNodes(createRun(8))
    run = { ...run, ticks: 2, minutes: 8, nextPulseAt: 12 }
    run.nodes.mail.infected = true
    run.nodes.fin.isolated = true
    run.lastRestored = 'fin'
    const step = nextTick(run)
    expect(step.state.insiderFlipped).toBe(true)
    expect(step.state.nodes.insider.infected).toBe(true)
    expect(step.state.nodes.fin.isolated).toBe(false)
    expect(step.state.nodes.fin.infected).toBe(true)
    expect(step.events.some((event) => event.kind === 'insider')).toBe(true)
    const insiderEvent = step.events.find((event) => event.kind === 'insider')
    expect(insiderEvent).toMatchObject({ target: 'fin' })
  })

  it('does not flip when the mole is already contained', () => {
    let run = clearNodes(createRun(8))
    run = { ...run, ticks: 2, minutes: 8, nextPulseAt: 12 }
    run.nodes.mail.infected = true
    run.nodes.insider.isolated = true
    const step = nextTick(run)
    expect(step.state.insiderFlipped).toBe(false)
    expect(step.state.nodes.insider.infected).toBe(false)
  })

  it('blocks the win while the mole is free', () => {
    const run = clearNodes(createRun(8))
    const blocked = nextTick(run)
    expect(blocked.state.status).toBe('playing')
    expect(blocked.events[0]).toMatchObject({ kind: 'blocked' })
  })

  it('combines all three twists on the final board', () => {
    const run = createRun(11)
    expect(LEVELS[11].boss).toBe(true)
    expect(nodeInLevel(run, 'vendor')).toBe(true)
    expect(nodeInLevel(run, 'insider')).toBe(true)
    expect((LEVELS[11].hidden ?? [])).toContain('backup')
    expect(LEVELS[11].secure).toEqual(expect.arrayContaining(['backup', 'vendor', 'insider']))
  })
})

describe('win, score and stars', () => {
  it('wins clean at par with three stars and 100 points', () => {
    const level = LEVELS[0]
    let run = quiet(createRun(0))
    run = act(run, 'isolate', 'mail').state
    run = act(run, 'restore', 'mail').state
    expect(run.minutes).toBe(level.par)
    const step = nextTick(run)
    expect(step.state.status).toBe('won')
    expect(step.state.winReason).toBe('clean')
    expect(step.state.score).toBe(100)
    expect(step.state.stars).toBe(3)
  })

  it('gives a contained win at most two stars', () => {
    const level = LEVELS[0]
    let run = quiet(createRun(0))
    run = act(run, 'isolate', 'mail').state
    const step = nextTick(run)
    expect(step.state.status).toBe('won')
    expect(step.state.winReason).toBe('contained')
    expect(step.state.score).toBe(75)
    expect(step.state.stars).toBe(2)
    expect(scoreRun({ ...step.state, minutes: level.par })).toBe(75)
  })

  it('scores a slow clean run below a fast clean run', () => {
    const level = LEVELS[0]
    const base = clearNodes(createRun(0))
    const fast = { ...base, status: 'won' as const, minutes: level.par }
    const slow = { ...base, status: 'won' as const, minutes: level.budget }
    expect(scoreRun(fast)).toBe(100)
    expect(scoreRun(slow)).toBe(65)
    expect(starsForScore(65)).toBe(2)
    expect(starsForScore(85)).toBe(3)
    expect(starsForScore(64)).toBe(1)
  })

  it('scores a loss as zero', () => {
    const run = createRun(0)
    expect(scoreRun(run)).toBe(0)
    expect(scoreRun({ ...run, status: 'lost' })).toBe(0)
  })

  it('loses when the clock reaches the budget with active infection', () => {
    let run = createRun(0)
    run = { ...run, minutes: 21, nextPulseAt: 24 }
    const step = nextTick(run)
    expect(step.state.status).toBe('lost')
    expect(step.state.failure).toBe('time')
  })

  it('loses when more than five nodes stay active', () => {
    let run = clearNodes(createRun(1))
    run = { ...run, nextPulseAt: 4 }
    for (const id of ['mail', 'buh', 'fin', 'vpn', 'dc', 'wifi'] as NodeId[]) {
      run.nodes[id].infected = true
    }
    const step = nextTick(run)
    expect(step.state.status).toBe('lost')
    expect(step.state.failure).toBe('overwhelmed')
  })

  it('wins the final board with a lawyer rush', () => {
    const place = (run: RunState, role: Parameters<typeof placeRole>[1], id: NodeId) =>
      placeRole(run, role, id).state
    let run = createRun(11)
    run = place(run, 'lawyer', 'vendor')
    run = act(run, 'seize', 'vendor').state
    for (const id of ['buh', 'print', 'fin'] as NodeId[]) {
      run = place(run, 'lawyer', id)
      run = act(run, 'seize', id).state
    }
    expect(run.insiderFlipped).toBe(true)
    run = place(run, 'soc', 'mail')
    run = act(run, 'scan', 'mail').state
    expect(isNodeVisible(run, 'backup')).toBe(true)
    for (const id of ['insider', 'dc', 'wifi'] as NodeId[]) {
      run = place(run, 'lawyer', id)
      run = act(run, 'seize', id).state
    }
    run = act(run, 'isolate', 'backup').state
    const step = nextTick(run)
    expect(step.state.status).toBe('won')
    expect(step.state.winReason).toBe('contained')
    expect(step.state.stars).toBe(2)
    expect(step.state.score).toBe(75)
    expect(step.state.minutes).toBe(20)
  })
})

import { describe, expect, it } from 'vitest'
import {
  ACTIONS,
  LEVELS,
  NODE_IDS,
  activeInfected,
  allInfected,
  canPerform,
  createRun,
  isNodeVisible,
  nextTick,
  performAction,
  placeRole,
  spreadQuota,
  type RunState,
} from '../../src/arcade/zero-day-map'

function act(run: RunState, action: Parameters<typeof performAction>[1], node: Parameters<typeof performAction>[2]) {
  return performAction(run, action, node)
}

function withQuietClock(run: RunState): RunState {
  return { ...run, nextPulseAt: 99 }
}

describe('zero day map setup', () => {
  it('creates eight visible nodes and seeds level 1', () => {
    const run = createRun(0)
    expect(NODE_IDS).toHaveLength(8)
    expect(allInfected(run)).toEqual(['mail', 'vpn'])
    expect(run.status).toBe('playing')
    expect(LEVELS).toHaveLength(3)
  })

  it('hides the backup in level 3 until it is scanned', () => {
    const run = createRun(2)
    expect(isNodeVisible(run, 'backup')).toBe(false)
    const soc = placeRole(run, 'soc', 'buh').state
    const scanned = act(soc, 'scan', 'buh')
    expect(scanned.state.backupRevealed).toBe(true)
    expect(isNodeVisible(scanned.state, 'backup')).toBe(true)
    expect(scanned.events.some((event) => event.kind === 'action' && event.revealed)).toBe(true)
  })
})

describe('infection clock', () => {
  it('pulses after four minutes and infects one node', () => {
    const run = act(createRun(0), 'isolate', 'mail').state
    expect(run.minutes).toBe(4)
    expect(run.ticks).toBe(1)
    expect(run.nodes.wifi.infected).toBe(true)
    expect(run.nodes.buh.infected).toBe(false)
  })

  it('does not spread from a fully isolated network', () => {
    let run = withQuietClock(createRun(0))
    run = act(run, 'isolate', 'mail').state
    run = act(run, 'isolate', 'vpn').state
    expect(activeInfected(run)).toHaveLength(0)
    const step = nextTick(run)
    expect(step.state.status).toBe('won')
    expect(step.state.stars).toBe(2)
  })

  it('patch removes a clean node from the target list', () => {
    const run = act(createRun(0), 'patch', 'wifi').state
    expect(run.minutes).toBe(6)
    expect(run.ticks).toBe(1)
    expect(run.nodes.wifi.infected).toBe(false)
    expect(run.nodes.wifi.patched).toBe(true)
  })

  it('calm shield absorbs one pulse', () => {
    let run = createRun(0)
    run = placeRole(run, 'comms', 'wifi').state
    run = act(run, 'calm', 'wifi').state
    expect(run.minutes).toBe(2)
    run = act(run, 'isolate', 'mail').state
    expect(run.nodes.wifi.infected).toBe(false)
    expect(run.nodes.wifi.shield).toBe(false)
    expect(run.ticks).toBe(1)
  })

  it('calm on an infected source delays its spread by one pulse', () => {
    let run = createRun(0)
    run = placeRole(run, 'comms', 'vpn').state
    run = act(run, 'calm', 'vpn').state
    run = act(run, 'patch', 'wifi').state
    // The first pulse at 4 sees vpn calmed; mail is the only source.
    expect(run.nodes.vpn.infected).toBe(true)
    expect(run.nodes.wifi.infected).toBe(false)
    expect(run.nodes.buh.infected).toBe(true)
  })
})

describe('base actions', () => {
  it('requires isolation before restore', () => {
    const run = createRun(0)
    const check = canPerform(run, 'restore', 'mail')
    expect(check.ok).toBe(false)
    expect(check.reason).toContain('изолируйте')
  })

  it('isolate then restore cleans a node', () => {
    let run = withQuietClock(createRun(0))
    run = act(run, 'isolate', 'mail').state
    expect(canPerform(run, 'restore', 'mail').ok).toBe(true)
    run = act(run, 'restore', 'mail').state
    expect(run.nodes.mail.infected).toBe(false)
    expect(run.nodes.mail.isolated).toBe(true)
    expect(run.restored).toBe(1)
  })

  it('cannot act on a hidden node', () => {
    const run = createRun(2)
    expect(canPerform(run, 'isolate', 'backup').ok).toBe(false)
  })
})

describe('roles', () => {
  it('moves a single role token between nodes', () => {
    let run = createRun(0)
    run = placeRole(run, 'soc', 'mail').state
    run = placeRole(run, 'soc', 'buh').state
    expect(run.nodes.mail.role).toBeNull()
    expect(run.nodes.buh.role).toBe('soc')
  })

  it('blocks a role action until the token is on the node', () => {
    const run = createRun(0)
    expect(canPerform(run, 'seize', 'vpn').ok).toBe(false)
    const withLawyer = placeRole(run, 'lawyer', 'vpn').state
    expect(canPerform(withLawyer, 'seize', 'vpn').ok).toBe(true)
    const seized = act(withLawyer, 'seize', 'vpn').state
    expect(seized.nodes.vpn.seized).toBe(true)
    expect(activeInfected(seized)).not.toContain('vpn')
    expect(canPerform(seized, 'isolate', 'vpn').ok).toBe(false)
  })

  it('cascade patches the node and its clean neighbours', () => {
    let run = withQuietClock(createRun(0))
    run = placeRole(run, 'engineer', 'dc').state
    const step = act(run, 'cascade', 'dc')
    expect(step.state.nodes.dc.patched).toBe(true)
    expect(step.state.nodes.fin.patched).toBe(true)
    expect(step.state.nodes.wifi.patched).toBe(true)
    expect(step.state.minutes).toBe(9)
  })

  it('cascade cannot patch a hidden reserve through its neighbour', () => {
    let run = withQuietClock(createRun(2))
    run = placeRole(run, 'engineer', 'fin').state
    const step = act(run, 'cascade', 'fin')
    expect(step.state.nodes.backup.patched).toBe(false)
    expect(step.state.backupRevealed).toBe(false)
  })
})

describe('win, stars and failure', () => {
  it('wins with no infected nodes after a restore', () => {
    let run = withQuietClock(createRun(0))
    run = act(run, 'isolate', 'mail').state
    run = act(run, 'restore', 'mail').state
    run = act(run, 'isolate', 'vpn').state
    run = act(run, 'restore', 'vpn').state
    expect(allInfected(run)).toHaveLength(0)
    const step = nextTick(run)
    expect(step.state.status).toBe('won')
    expect(step.state.stars).toBe(3)
    expect(step.state.winReason).toBe('clean')
  })

  it('blocks the confirmation while the hidden reserve is not secured', () => {
    let run = createRun(2)
    run = withQuietClock({ ...run, nodes: structuredClone(run.nodes) })
    for (const id of NODE_IDS) {
      run.nodes[id].infected = false
      if (id === 'backup') run.nodes[id].isolated = false
      else run.nodes[id].isolated = id === 'buh' || id === 'print'
    }
    const step = nextTick(run)
    expect(step.state.status).toBe('playing')
    expect(step.events[0]).toMatchObject({ kind: 'blocked' })
  })

  it('wins when the reserve is secured and no source is active', () => {
    let run = createRun(2)
    run = { ...run, nextPulseAt: 99, nodes: structuredClone(run.nodes) }
    run.nodes.buh.isolated = true
    run.nodes.print.seized = true
    run.nodes.backup.isolated = true
    run.backupRevealed = true
    const step = nextTick(run)
    expect(step.state.status).toBe('won')
    expect(step.state.stars).toBe(2)
  })

  it('loses if the backup is infected', () => {
    let run = createRun(2)
    run = { ...run, nextPulseAt: 4, minutes: 0, backupRevealed: true, nodes: structuredClone(run.nodes) }
    for (const id of NODE_IDS) {
      run.nodes[id].infected = false
      run.nodes[id].isolated = false
      run.nodes[id].patched = false
      run.nodes[id].seized = false
    }
    run.nodes.fin.infected = true
    run.nodes.buh.infected = true
    run.nodes.print.infected = true
    run.nodes.dc.isolated = true
    // With DC out of reach, the pulse follows FIN into the reserve.
    const step = nextTick(run)
    expect(step.state.status).toBe('lost')
    expect(step.state.failure).toBe('backup')
  })

  it('loses when the clock reaches the budget with active infection', () => {
    let run = createRun(0)
    run = { ...run, minutes: 21, nextPulseAt: 24 }
    const step = nextTick(run)
    expect(step.state.status).toBe('lost')
    expect(step.state.failure).toBe('time')
  })

  it('escalates the quota on later pulses', () => {
    const level2 = createRun(1)
    expect(spreadQuota(level2, 1)).toBe(1)
    expect(spreadQuota(level2, 2)).toBe(1)
    expect(spreadQuota(level2, 3)).toBe(2)
    expect(ACTIONS.cascade.minutes).toBe(9)
  })
})

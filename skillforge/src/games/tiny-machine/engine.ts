import type {
  ActiveBlock,
  BlockTarget,
  BlockType,
  ConditionKind,
  CrateSnapshot,
  Direction,
  DockSnapshot,
  DoorSnapshot,
  DoorSpec,
  FrameEvent,
  GameLevel,
  IfBlock,
  ParcelSnapshot,
  PlateSnapshot,
  ProgramBlock,
  RobotSnapshot,
  RunFrame,
  RunResult,
} from './types'

type InternalRobot = {
  id: string
  x: number
  y: number
  dir: Direction
  carrying: string | null
}

type InternalParcel = { id: string; x: number; y: number }
type InternalCrate = { id: string; x: number; y: number }
type InternalDock = { id: string; x: number; y: number; filled: boolean }
type InternalDoor = DoorSpec & { open: boolean }
type InternalPlate = { id: string; x: number; y: number }

type WorldState = {
  width: number
  height: number
  walls: Set<string>
  robots: InternalRobot[]
  parcels: InternalParcel[]
  crates: InternalCrate[]
  docks: InternalDock[]
  doors: InternalDoor[]
  plates: InternalPlate[]
  pads: Array<{ x: number; y: number }>
  memory: number[]
  goal: GameLevel['world']['goal']
}

type ExecFrame = {
  blocks: ProgramBlock[]
  index: number
  containerId: string | null
  remaining: number
}

type RobotVm = {
  robotIndex: number
  frames: ExecFrame[]
  finished: boolean
}

type AdvanceResult =
  | { status: 'block'; block: ProgramBlock; path: string[] }
  | { status: 'finished' }
  | { status: 'guard' }

type ActionFailure = {
  reason: string
  blockId: string
  robotIndex: number
}

const DIRECTIONS: Array<{ dx: number; dy: number }> = [
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: -1 },
]

export const MEMORY_SLOTS = 2
export const MAX_REPEAT = 12

function key(x: number, y: number): string {
  return `${x},${y}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function slotName(slot: number): string {
  return slot === 1 ? 'B' : 'A'
}

function robotName(index: number, total: number): string {
  return total > 1 ? `Робот ${index === 0 ? 'A' : 'B'}` : 'Робот'
}

function ticksWord(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'такт'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'такта'
  return 'тактов'
}

function timesWord(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'раз'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'раза'
  return 'раз'
}

/* ------------------------------------------------------------------ */
/* Block helpers — used by the editor and by tests.                    */
/* ------------------------------------------------------------------ */

let blockCounter = 0

export function createBlock(type: BlockType): ProgramBlock {
  blockCounter += 1
  const id = `new-${type}-${blockCounter}`
  switch (type) {
    case 'move':
      return { id, type: 'move' }
    case 'pick':
      return { id, type: 'pick' }
    case 'drop':
      return { id, type: 'drop' }
    case 'wait':
      return { id, type: 'wait' }
    case 'turn':
      return { id, type: 'turn', direction: 'right' }
    case 'repeat':
      return { id, type: 'repeat', count: 3, body: [] }
    case 'if':
      return {
        id,
        type: 'if',
        condition: 'wallAhead',
        slot: 0,
        value: 0,
        body: [],
        elseBody: [],
      }
    case 'set':
      return { id, type: 'set', slot: 0, value: 0 }
    case 'add':
      return { id, type: 'add', slot: 0, amount: 1 }
  }
}

export function blockLabel(type: BlockType): string {
  switch (type) {
    case 'move':
      return 'Шаг'
    case 'turn':
      return 'Поворот'
    case 'pick':
      return 'Взять'
    case 'drop':
      return 'Отпустить'
    case 'wait':
      return 'Ждать'
    case 'repeat':
      return 'Повторить'
    case 'if':
      return 'Если'
    case 'set':
      return 'Записать'
    case 'add':
      return 'Добавить'
  }
}

function conditionLabel(condition: ConditionKind, slot: number, value: number): string {
  switch (condition) {
    case 'wallAhead':
      return 'впереди стена'
    case 'carrying':
      return 'несёт посылку'
    case 'memEquals':
      return `память ${slotName(slot)} = ${value}`
  }
}

export function describeCondition(condition: ConditionKind, slot: number, value: number): string {
  return conditionLabel(condition, slot, value)
}

export function describeBlock(block: ProgramBlock): string {
  switch (block.type) {
    case 'move':
      return 'Шаг вперёд'
    case 'turn':
      return block.direction === 'left' ? 'Поворот налево' : 'Поворот направо'
    case 'pick':
      return 'Взять посылку'
    case 'drop':
      return 'Отпустить посылку'
    case 'wait':
      return 'Ждать один такт'
    case 'repeat':
      return `Повторить ${block.count} ${timesWord(block.count)}`
    case 'if':
      return `Если ${conditionLabel(block.condition, block.slot, block.value)}`
    case 'set':
      return `Записать в память ${slotName(block.slot)} значение ${block.value}`
    case 'add':
      return `Добавить к памяти ${slotName(block.slot)} ${block.amount}`
  }
}

export function countBlocks(program: ProgramBlock[]): number {
  return program.reduce((total, block) => {
    if (block.type === 'repeat') return total + 1 + countBlocks(block.body)
    if (block.type === 'if') {
      return total + 1 + countBlocks(block.body) + countBlocks(block.elseBody)
    }
    return total + 1
  }, 0)
}

export function collectBlockTypes(program: ProgramBlock[]): BlockType[] {
  const types: BlockType[] = []
  const walk = (blocks: ProgramBlock[]) => {
    for (const block of blocks) {
      types.push(block.type)
      if (block.type === 'repeat') walk(block.body)
      if (block.type === 'if') {
        walk(block.body)
        walk(block.elseBody)
      }
    }
  }
  walk(program)
  return types
}

export function findBlock(program: ProgramBlock[], id: string): ProgramBlock | null {
  for (const block of program) {
    if (block.id === id) return block
    if (block.type === 'repeat') {
      const found = findBlock(block.body, id)
      if (found) return found
    }
    if (block.type === 'if') {
      const found = findBlock(block.body, id) ?? findBlock(block.elseBody, id)
      if (found) return found
    }
  }
  return null
}

function blockContains(block: ProgramBlock, id: string): boolean {
  if (block.id === id) return true
  if (block.type === 'repeat') return block.body.some((child) => blockContains(child, id))
  if (block.type === 'if') {
    return (
      block.body.some((child) => blockContains(child, id)) ||
      block.elseBody.some((child) => blockContains(child, id))
    )
  }
  return false
}

function mapBlocks(
  program: ProgramBlock[],
  transform: (block: ProgramBlock) => ProgramBlock,
): ProgramBlock[] {
  return program.map((block) => {
    if (block.type === 'repeat') {
      return transform({ ...block, body: mapBlocks(block.body, transform) })
    }
    if (block.type === 'if') {
      return transform({
        ...block,
        body: mapBlocks(block.body, transform),
        elseBody: mapBlocks(block.elseBody, transform),
      })
    }
    return transform(block)
  })
}

export function updateBlock(
  program: ProgramBlock[],
  id: string,
  updater: (block: ProgramBlock) => ProgramBlock,
): ProgramBlock[] {
  return mapBlocks(program, (block) => (block.id === id ? updater(block) : block))
}

function removeFromLists(blocks: ProgramBlock[], id: string): ProgramBlock[] {
  const result: ProgramBlock[] = []
  for (const block of blocks) {
    if (block.id === id) continue
    if (block.type === 'repeat') {
      result.push({ ...block, body: removeFromLists(block.body, id) })
    } else if (block.type === 'if') {
      result.push({
        ...block,
        body: removeFromLists(block.body, id),
        elseBody: removeFromLists(block.elseBody, id),
      })
    } else {
      result.push(block)
    }
  }
  return result
}

export function removeBlock(program: ProgramBlock[], id: string): ProgramBlock[] {
  return removeFromLists(program, id)
}

function withTargetList(
  block: ProgramBlock,
  target: BlockTarget,
  updater: (list: ProgramBlock[]) => ProgramBlock[],
): ProgramBlock {
  if (block.type === 'repeat') {
    if (target === `${block.id}:body`) return { ...block, body: updater(block.body) }
    const body = withTargetListDeep(block.body, target, updater)
    return body === block.body ? block : { ...block, body }
  }
  if (block.type === 'if') {
    if (target === `${block.id}:body` || target === `${block.id}:then`) {
      return { ...block, body: updater(block.body) }
    }
    if (target === `${block.id}:else`) return { ...block, elseBody: updater(block.elseBody) }
    const body = withTargetListDeep(block.body, target, updater)
    const elseBody = withTargetListDeep(block.elseBody, target, updater)
    if (body === block.body && elseBody === block.elseBody) return block
    return { ...block, body, elseBody }
  }
  return block
}

function withTargetListDeep(
  blocks: ProgramBlock[],
  target: BlockTarget,
  updater: (list: ProgramBlock[]) => ProgramBlock[],
): ProgramBlock[] {
  if (target === 'root') return updater(blocks)
  let changed = false
  const next = blocks.map((block) => {
    if (block.type === 'repeat' || block.type === 'if') {
      const updated = withTargetList(block, target, updater)
      if (updated !== block) changed = true
      return updated
    }
    return block
  })
  return changed ? next : blocks
}

export function insertBlock(
  program: ProgramBlock[],
  target: BlockTarget,
  block: ProgramBlock,
  beforeId?: string,
): ProgramBlock[] {
  return withTargetListDeep(program, target, (list) => {
    if (!beforeId) return [...list, block]
    const index = list.findIndex((item) => item.id === beforeId)
    if (index < 0) return [...list, block]
    return [...list.slice(0, index), block, ...list.slice(index)]
  })
}

export function moveBlockTo(
  program: ProgramBlock[],
  id: string,
  target: BlockTarget,
  beforeId?: string,
): ProgramBlock[] {
  const block = findBlock(program, id)
  if (!block) return program
  if (target !== 'root' && blockContains(block, target.slice(0, target.indexOf(':')))) return program
  const without = removeBlock(program, id)
  return insertBlock(without, target, block, beforeId === id ? undefined : beforeId)
}

type LocatedList = { target: BlockTarget; index: number; list: ProgramBlock[] }

function locateList(blocks: ProgramBlock[], id: string, target: BlockTarget): LocatedList | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index >= 0) return { target, index, list: blocks }
  for (const block of blocks) {
    if (block.type === 'repeat') {
      const found = locateList(block.body, id, `${block.id}:body`)
      if (found) return found
    }
    if (block.type === 'if') {
      const found =
        locateList(block.body, id, `${block.id}:then`) ??
        locateList(block.elseBody, id, `${block.id}:else`)
      if (found) return found
    }
  }
  return null
}

export function reorderBlock(
  program: ProgramBlock[],
  id: string,
  direction: 'up' | 'down',
): ProgramBlock[] {
  const located = locateList(program, id, 'root')
  if (!located) return program
  const neighbor = direction === 'up' ? located.index - 1 : located.index + 1
  if (neighbor < 0 || neighbor >= located.list.length) return program
  return withTargetListDeep(program, located.target, (list) => {
    const next = [...list]
    const current = next[located.index]
    next[located.index] = next[neighbor]
    next[neighbor] = current
    return next
  })
}

/* ------------------------------------------------------------------ */
/* World parsing.                                                      */
/* ------------------------------------------------------------------ */

function parseWorld(level: GameLevel): WorldState {
  const rows = level.world.rows
  const height = rows.length
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0)
  const state: WorldState = {
    width,
    height,
    walls: new Set<string>(),
    robots: [],
    parcels: [],
    crates: [],
    docks: [],
    doors: [],
    plates: [],
    pads: [],
    memory: [0, 0],
    goal: level.world.goal,
  }

  let parcelNumber = 0
  let crateNumber = 0
  let dockNumber = 0

  for (let y = 0; y < height; y += 1) {
    const row = rows[y] ?? ''
    for (let x = 0; x < width; x += 1) {
      const char = row[x] ?? '#'
      switch (char) {
        case '#':
          state.walls.add(key(x, y))
          break
        case 'S':
        case 'A':
        case 'B':
          state.robots.push({
            id: state.robots.length === 0 ? 'A' : 'B',
            x,
            y,
            dir: level.world.startDirs?.[state.robots.length] ?? 0,
            carrying: null,
          })
          break
        case 'P':
          parcelNumber += 1
          state.parcels.push({ id: `parcel-${parcelNumber}`, x, y })
          break
        case 'C':
          crateNumber += 1
          state.crates.push({ id: `crate-${crateNumber}`, x, y })
          break
        case 'D':
          dockNumber += 1
          state.docks.push({ id: `dock-${dockNumber}`, x, y, filled: false })
          break
        case 'o':
          state.pads.push({ x, y })
          break
        default:
          break
      }
    }
  }

  for (const door of level.world.doors ?? []) {
    state.doors.push({ ...door, open: false })
  }
  for (const plate of level.world.plates ?? []) {
    state.plates.push({ ...plate })
  }

  refreshDoors(state, 0)
  return state
}

function inBounds(state: WorldState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.width && y < state.height
}

function isWall(state: WorldState, x: number, y: number): boolean {
  return !inBounds(state, x, y) || state.walls.has(key(x, y))
}

function doorAt(state: WorldState, x: number, y: number): InternalDoor | undefined {
  return state.doors.find((door) => door.x === x && door.y === y)
}

function robotAt(state: WorldState, x: number, y: number, exceptIndex = -1): number {
  return state.robots.findIndex(
    (robot, index) => index !== exceptIndex && robot.x === x && robot.y === y,
  )
}

function crateAt(state: WorldState, x: number, y: number): InternalCrate | undefined {
  return state.crates.find((crate) => crate.x === x && crate.y === y)
}

function parcelAt(state: WorldState, x: number, y: number): InternalParcel | undefined {
  return state.parcels.find((parcel) => parcel.x === x && parcel.y === y)
}

function dockAt(state: WorldState, x: number, y: number): InternalDock | undefined {
  return state.docks.find((dock) => dock.x === x && dock.y === y)
}

function platePressed(state: WorldState, plateId: string): boolean {
  const plate = state.plates.find((item) => item.id === plateId)
  if (!plate) return false
  return state.crates.some((crate) => crate.x === plate.x && crate.y === plate.y)
}

function doorLabel(door: InternalDoor): string {
  switch (door.opens.kind) {
    case 'timer':
      return `до ${door.opens.afterTick}`
    case 'memory':
      return `${slotName(door.opens.slot)} ${door.opens.min}`
    case 'plate':
      return 'плита'
  }
}

function isDoorOpen(door: InternalDoor, state: WorldState, tick: number): boolean {
  switch (door.opens.kind) {
    case 'timer':
      return tick >= door.opens.afterTick
    case 'memory':
      return state.memory[door.opens.slot] >= door.opens.min
    case 'plate':
      return platePressed(state, door.opens.plateId)
  }
}

function refreshDoors(state: WorldState, tick: number): void {
  for (const door of state.doors) {
    door.open = isDoorOpen(door, state, tick)
  }
}

function goalReached(state: WorldState): boolean {
  if (state.goal === 'docks') {
    return state.docks.length > 0 && state.docks.every((dock) => dock.filled)
  }
  if (state.pads.length === 0) return false
  return state.robots.every((robot) =>
    state.pads.some((pad) => pad.x === robot.x && pad.y === robot.y),
  )
}

function robotSnapshots(state: WorldState): RobotSnapshot[] {
  return state.robots.map((robot) => ({
    id: robot.id,
    x: robot.x,
    y: robot.y,
    dir: robot.dir,
    carrying: robot.carrying,
  }))
}

function parcelSnapshots(state: WorldState): ParcelSnapshot[] {
  return state.parcels.map((parcel) => ({ id: parcel.id, x: parcel.x, y: parcel.y }))
}

function crateSnapshots(state: WorldState): CrateSnapshot[] {
  return state.crates.map((crate) => ({ id: crate.id, x: crate.x, y: crate.y }))
}

function dockSnapshots(state: WorldState): DockSnapshot[] {
  return state.docks.map((dock) => ({ id: dock.id, x: dock.x, y: dock.y, filled: dock.filled }))
}

function doorSnapshots(state: WorldState): DoorSnapshot[] {
  return state.doors.map((door) => ({
    id: door.id,
    x: door.x,
    y: door.y,
    open: door.open,
    kind: door.opens.kind,
    label: doorLabel(door),
  }))
}

function plateSnapshots(state: WorldState): PlateSnapshot[] {
  return state.plates.map((plate) => ({
    id: plate.id,
    x: plate.x,
    y: plate.y,
    pressed: state.crates.some((crate) => crate.x === plate.x && crate.y === plate.y),
  }))
}

function snapshot(
  state: WorldState,
  tick: number,
  active: ActiveBlock[],
  events: FrameEvent[],
): RunFrame {
  return {
    tick,
    robots: robotSnapshots(state),
    parcels: parcelSnapshots(state),
    crates: crateSnapshots(state),
    docks: dockSnapshots(state),
    doors: doorSnapshots(state),
    plates: plateSnapshots(state),
    memory: [...state.memory],
    active: active.map((entry) => ({ robotIndex: entry.robotIndex, path: [...entry.path] })),
    events: events.map((event) => ({ ...event })),
  }
}

export function initialFrame(level: GameLevel): RunFrame {
  const state = parseWorld(level)
  return snapshot(state, 0, [], [])
}

/* ------------------------------------------------------------------ */
/* Interpreter.                                                        */
/* ------------------------------------------------------------------ */

function makeVm(robotIndex: number, program: ProgramBlock[]): RobotVm {
  return {
    robotIndex,
    frames: [{ blocks: program, index: 0, containerId: null, remaining: 0 }],
    finished: program.length === 0,
  }
}

function evaluateCondition(block: IfBlock, robot: InternalRobot, state: WorldState): boolean {
  switch (block.condition) {
    case 'wallAhead': {
      const delta = DIRECTIONS[robot.dir]
      return isWall(state, robot.x + delta.dx, robot.y + delta.dy)
    }
    case 'carrying':
      return robot.carrying !== null
    case 'memEquals':
      return state.memory[clamp(block.slot, 0, MEMORY_SLOTS - 1)] === clamp(block.value, 0, 9)
  }
}

function advanceRobot(vm: RobotVm, robot: InternalRobot, state: WorldState): AdvanceResult {
  let guard = 0
  while (guard < 512) {
    guard += 1
    if (vm.frames.length === 0) return { status: 'finished' }
    const frame = vm.frames[vm.frames.length - 1]
    if (frame.index >= frame.blocks.length) {
      vm.frames.pop()
      if (frame.containerId !== null && frame.remaining > 0) {
        vm.frames.push({
          blocks: frame.blocks,
          index: 0,
          containerId: frame.containerId,
          remaining: frame.remaining - 1,
        })
      }
      continue
    }
    const block = frame.blocks[frame.index]
    frame.index += 1
    if (block.type === 'repeat') {
      const count = clamp(Math.floor(block.count), 1, MAX_REPEAT)
      if (block.body.length > 0) {
        vm.frames.push({
          blocks: block.body,
          index: 0,
          containerId: block.id,
          remaining: count - 1,
        })
      }
      continue
    }
    if (block.type === 'if') {
      const branch = evaluateCondition(block, robot, state) ? block.body : block.elseBody
      if (branch.length > 0) {
        vm.frames.push({ blocks: branch, index: 0, containerId: block.id, remaining: 0 })
      }
      continue
    }
    const path = vm.frames
      .map((entry) => entry.containerId)
      .filter((entry): entry is string => entry !== null)
    path.push(block.id)
    return { status: 'block', block, path }
  }
  return { status: 'guard' }
}

function applyBlock(
  block: ProgramBlock,
  robotIndex: number,
  state: WorldState,
): { events: FrameEvent[]; failure: ActionFailure | null } {
  const robot = state.robots[robotIndex]
  const total = state.robots.length
  const name = robotName(robotIndex, total)

  switch (block.type) {
    case 'move': {
      const delta = DIRECTIONS[robot.dir]
      const nextX = robot.x + delta.dx
      const nextY = robot.y + delta.dy
      if (isWall(state, nextX, nextY)) {
        return {
          events: [{ robotIndex, kind: 'bump', text: `${name} упёрся в стену.` }],
          failure: { reason: `${name} упёрся в стену.`, blockId: block.id, robotIndex },
        }
      }
      const door = doorAt(state, nextX, nextY)
      if (door && !door.open) {
        return {
          events: [{ robotIndex, kind: 'bump', text: `${name} тычется в закрытую дверь.` }],
          failure: {
            reason: `${name} не может пройти: дверь «${doorLabel(door)}» закрыта.`,
            blockId: block.id,
            robotIndex,
          },
        }
      }
      if (robotAt(state, nextX, nextY, robotIndex) >= 0) {
        return {
          events: [{ robotIndex, kind: 'bump', text: `${name} врезался в другого робота.` }],
          failure: { reason: 'Роботы столкнулись на одной клетке.', blockId: block.id, robotIndex },
        }
      }
      const crate = crateAt(state, nextX, nextY)
      if (crate) {
        const beyondX = nextX + delta.dx
        const beyondY = nextY + delta.dy
        const beyondDoor = doorAt(state, beyondX, beyondY)
        const canPush =
          inBounds(state, beyondX, beyondY) &&
          !isWall(state, beyondX, beyondY) &&
          !beyondDoor &&
          !crateAt(state, beyondX, beyondY) &&
          robotAt(state, beyondX, beyondY, robotIndex) < 0 &&
          !parcelAt(state, beyondX, beyondY) &&
          !dockAt(state, beyondX, beyondY)
        if (!canPush) {
          return {
            events: [{ robotIndex, kind: 'bump', text: 'Ящик дальше не проходит.' }],
            failure: {
              reason: 'Ящик упёрся — дальше двигать некуда.',
              blockId: block.id,
              robotIndex,
            },
          }
        }
        crate.x = beyondX
        crate.y = beyondY
        robot.x = nextX
        robot.y = nextY
        return {
          events: [
            {
              robotIndex,
              kind: 'push',
              text: `${name} толкает ящик.`,
            },
          ],
          failure: null,
        }
      }
      robot.x = nextX
      robot.y = nextY
      return {
        events: [{ robotIndex, kind: 'move', text: `${name} шагает.` }],
        failure: null,
      }
    }
    case 'turn': {
      robot.dir = ((robot.dir + (block.direction === 'right' ? 1 : 3)) % 4) as Direction
      return {
        events: [
          {
            robotIndex,
            kind: 'turn',
            text: `${name} поворачивает ${block.direction === 'right' ? 'направо' : 'налево'}.`,
          },
        ],
        failure: null,
      }
    }
    case 'wait':
      return {
        events: [{ robotIndex, kind: 'wait', text: `${name} ждёт такт.` }],
        failure: null,
      }
    case 'pick': {
      if (robot.carrying) {
        return {
          events: [{ robotIndex, kind: 'bump', text: 'Руки заняты.' }],
          failure: {
            reason: `${name} уже несёт посылку.`,
            blockId: block.id,
            robotIndex,
          },
        }
      }
      const parcel = parcelAt(state, robot.x, robot.y)
      if (!parcel) {
        return {
          events: [{ robotIndex, kind: 'bump', text: 'Брать нечего.' }],
          failure: {
            reason: `${name} стоит не на посылке — брать нечего.`,
            blockId: block.id,
            robotIndex,
          },
        }
      }
      state.parcels = state.parcels.filter((item) => item.id !== parcel.id)
      robot.carrying = parcel.id
      return {
        events: [{ robotIndex, kind: 'pick', text: `${name} берёт посылку.` }],
        failure: null,
      }
    }
    case 'drop': {
      if (!robot.carrying) {
        return {
          events: [{ robotIndex, kind: 'bump', text: 'Отпускать нечего.' }],
          failure: {
            reason: `${name} ничего не несёт — отпускать нечего.`,
            blockId: block.id,
            robotIndex,
          },
        }
      }
      const dock = dockAt(state, robot.x, robot.y)
      if (dock) {
        if (dock.filled) {
          return {
            events: [{ robotIndex, kind: 'bump', text: 'Док уже занят.' }],
            failure: {
              reason: 'На этом доке уже лежит посылка.',
              blockId: block.id,
              robotIndex,
            },
          }
        }
        dock.filled = true
        robot.carrying = null
        return {
          events: [{ robotIndex, kind: 'drop', text: `${name} ставит посылку на док.` }],
          failure: null,
        }
      }
      if (parcelAt(state, robot.x, robot.y)) {
        return {
          events: [{ robotIndex, kind: 'bump', text: 'На клетке уже лежит посылка.' }],
          failure: {
            reason: 'На этой клетке уже лежит другая посылка.',
            blockId: block.id,
            robotIndex,
          },
        }
      }
      const parcelId = robot.carrying
      robot.carrying = null
      state.parcels.push({ id: parcelId, x: robot.x, y: robot.y })
      return {
        events: [{ robotIndex, kind: 'drop', text: `${name} опускает посылку.` }],
        failure: null,
      }
    }
    case 'set': {
      const slot = clamp(Math.floor(block.slot), 0, MEMORY_SLOTS - 1)
      state.memory[slot] = clamp(Math.floor(block.value), 0, 9)
      return {
        events: [
          {
            robotIndex,
            kind: 'set',
            text: `Память ${slotName(slot)} = ${state.memory[slot]}.`,
          },
        ],
        failure: null,
      }
    }
    case 'add': {
      const slot = clamp(Math.floor(block.slot), 0, MEMORY_SLOTS - 1)
      const amount = clamp(Math.floor(block.amount), 1, 9)
      state.memory[slot] = Math.min(9, state.memory[slot] + amount)
      return {
        events: [
          {
            robotIndex,
            kind: 'set',
            text: `Память ${slotName(slot)} + ${amount} = ${state.memory[slot]}.`,
          },
        ],
        failure: null,
      }
    }
  }

  throw new Error('Неизвестная команда программы.')
}

/* ------------------------------------------------------------------ */
/* Scoring and run.                                                    */
/* ------------------------------------------------------------------ */

export function starsForSteps(level: GameLevel, ticks: number): 0 | 1 | 2 | 3 {
  if (ticks <= level.par) return 3
  if (ticks <= level.par + 2) return 2
  return 1
}

export function scoreForSteps(level: GameLevel, ticks: number): number {
  const excess = Math.max(0, ticks - level.par)
  return Math.max(30, 100 - excess * 6)
}

export function runProgram(level: GameLevel, program: ProgramBlock[]): RunResult {
  const state = parseWorld(level)
  const blockCount = countBlocks(program)
  const frames: RunFrame[] = [snapshot(state, 0, [], [])]
  const vms: RobotVm[] = state.robots.map((_, index) => makeVm(index, program))
  let tick = 0

  if (program.length === 0) {
    return {
      status: 'fail',
      ticks: 0,
      frames,
      reason: 'Программа пуста. Добавь хотя бы один блок.',
      stars: 0,
      score: 0,
      blockCount,
      failureBlockId: null,
      failureRobot: null,
    }
  }

  if (state.robots.length === 0) {
    return {
      status: 'fail',
      ticks: 0,
      frames,
      reason: 'На карте нет робота.',
      stars: 0,
      score: 0,
      blockCount,
      failureBlockId: null,
      failureRobot: null,
    }
  }

  for (;;) {
    if (tick >= level.maxSteps) {
      return {
        status: 'fail',
        ticks: tick,
        frames,
        reason: `Смена не уложилась в ${level.maxSteps} ${ticksWord(level.maxSteps)}.`,
        stars: 0,
        score: 0,
        blockCount,
        failureBlockId: null,
        failureRobot: null,
      }
    }

    const active: ActiveBlock[] = []
    const events: FrameEvent[] = []
    let acted = false
    let failure: ActionFailure | null = null
    let guardFailure = false

    for (let index = 0; index < state.robots.length; index += 1) {
      const vm = vms[index]
      if (vm.finished) continue
      const robot = state.robots[index]
      const step = advanceRobot(vm, robot, state)
      if (step.status === 'finished') {
        vm.finished = true
        continue
      }
      if (step.status === 'guard') {
        guardFailure = true
        failure = {
          reason: 'Программа запуталась в циклах. Упрости вложенность.',
          blockId: '',
          robotIndex: index,
        }
        break
      }
      acted = true
      active.push({ robotIndex: index, path: step.path })
      const result = applyBlock(step.block, index, state)
      events.push(...result.events)
      if (result.failure) {
        failure = result.failure
        break
      }
    }

    if (!acted) {
      return {
        status: 'fail',
        ticks: tick,
        frames,
        reason: 'Программа закончилась, а цель не достигнута.',
        stars: 0,
        score: 0,
        blockCount,
        failureBlockId: null,
        failureRobot: null,
      }
    }

    tick += 1
    refreshDoors(state, tick)

    if (failure) {
      const failureActive = active.length > 0 ? active : []
      events.push({
        robotIndex: failure.robotIndex,
        kind: guardFailure ? 'fail' : 'bump',
        text: failure.reason,
      })
      frames.push(snapshot(state, tick, failureActive, events))
      return {
        status: 'fail',
        ticks: tick,
        frames,
        reason: failure.reason,
        stars: 0,
        score: 0,
        blockCount,
        failureBlockId: failure.blockId || null,
        failureRobot: failure.robotIndex,
      }
    }

    const won = goalReached(state)
    if (won) {
      events.push({ robotIndex: 0, kind: 'win', text: 'Смена закрыта.' })
    }
    frames.push(snapshot(state, tick, active, events))

    if (won) {
      const stars = starsForSteps(level, tick)
      return {
        status: 'win',
        ticks: tick,
        frames,
        reason: level.debrief,
        stars,
        score: scoreForSteps(level, tick),
        blockCount,
        failureBlockId: null,
        failureRobot: null,
      }
    }
  }
}

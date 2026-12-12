import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import Phaser from 'phaser'
import {
  DEFAULT_BUFFER,
  LEVELS,
  MACHINES,
  MAX_BUFFER,
  MIN_BUFFER,
  REBUILD_MS,
  bottleneckSlot,
  canRun,
  clampBuffer,
  createShift,
  emptyPlan,
  formatCash,
  formatClock,
  planCost,
  planIsOverBudget,
  SHIFT_SECONDS,
} from './flow-factory-game'
import type {
  LevelSpec,
  LiveSnapshot,
  MachineId,
  Plan,
  ShiftEvent,
  ShiftResult,
  ShiftVerdict,
} from './flow-factory-game'
import './flow-factory-game.css'

type Phase = 'planning' | 'running' | 'won' | 'lost'

type FlowSnapshot = {
  levelIndex: number
  phase: Phase
  plan: Plan
  selectedSlot: number
  carriedMachine: MachineId | null
  timeLeftMs: number
  delivered: number
  spent: number
  cost: number
  budget: number
  demand: number
  stars: number
  brokenSlot: number | null
  canRepair: boolean
  verdict: ShiftVerdict | null
  result: ShiftResult | null
  canRun: boolean
  overBudget: boolean
}

type SceneCallbacks = {
  onSnapshot: (snapshot: FlowSnapshot) => void
  onEnd: (result: ShiftResult) => void
  onAdvance: (result: ShiftResult) => void
  reducedMotion: boolean
}

type FlowSceneApi = {
  selectSlot: (slot: number) => void
  setBuffer: (slot: number, value: number) => void
  chooseMachine: (machine: MachineId) => void
  clearSlot: (slot: number) => void
  clearPlan: () => void
  runShift: () => void
  repair: () => void
  setMuted: (muted: boolean) => void
}

const COLORS = {
  bg: 0x0a1318,
  wall: 0x111c21,
  wallDeep: 0x0d171c,
  floor: 0x0e191e,
  panel: 0x18242a,
  panelDeep: 0x0b1418,
  line: 0x2a3b41,
  lineSoft: 0x1e2d33,
  cream: 0xf5efe2,
  muted: 0x91a09d,
  dim: 0x5e706f,
  amber: 0xe8b253,
  coral: 0xe96f53,
  mint: 0x8fd0b6,
}

const FONT_MONO = "'Cascadia Mono', 'JetBrains Mono', Consolas, monospace"
const FONT_DISPLAY = "'Arial Narrow', 'Segoe UI', Arial, sans-serif"

const BEST_KEY = 'skillforge.flow-factory.arcade.v1'

type Layout = {
  portrait: boolean
  width: number
  height: number
  floor: { x: number; y: number; w: number; h: number }
  beltY: number
  slotXs: number[]
  stationW: number
  stationH: number
  stationTop: number
  palette: { x: number; y: number; w: number; h: number }
  cardW: number
  cardH: number
  cardGap: number
  outputX: number
  hudSplit: number
}

function buildLayout(portrait: boolean): Layout {
  if (portrait) {
    const width = 420
    const height = 520
    const floor = { x: 10, y: 86, w: 400, h: 290 }
    const beltY = 296
    return {
      portrait,
      width,
      height,
      floor,
      beltY,
      slotXs: [64, 156, 248, 340],
      stationW: 68,
      stationH: 86,
      stationTop: beltY - 94,
      palette: { x: 10, y: 386, w: 400, h: 122 },
      cardW: 92,
      cardH: 106,
      cardGap: 7,
      outputX: 396,
      hudSplit: 82,
    }
  }
  return {
    portrait,
    width: 960,
    height: 620,
    floor: { x: 24, y: 104, w: 912, h: 330 },
    beltY: 338,
    slotXs: [200, 480, 760, 0],
    stationW: 138,
    stationH: 126,
    stationTop: 338 - 134,
    palette: { x: 24, y: 452, w: 912, h: 124 },
    cardW: 210,
    cardH: 112,
    cardGap: 10,
    outputX: 910,
    hudSplit: 96,
  }
}

function fitPlan(source: Plan | undefined, level: LevelSpec): Plan {
  const base = emptyPlan(level)
  if (!source) return base
  for (let index = 0; index < level.slots; index += 1) {
    const slot = source.slots[index]
    if (!slot) continue
    const machine =
      slot.machine && level.palette.includes(slot.machine) ? slot.machine : null
    base.slots[index] = {
      machine,
      buffer: clampBuffer(slot.buffer),
    }
  }
  return base
}

function slotsForLevel(level: LevelSpec, layout: Layout): number[] {
  if (!layout.portrait) {
    if (level.slots === 3) return [200, 480, 760]
    return [175, 385, 595, 805]
  }
  if (level.slots === 3) return [75, 210, 345]
  return layout.slotXs
}

function machineName(id: MachineId): string {
  return MACHINES[id].name
}

function cycleLabel(id: MachineId): string {
  return `${(MACHINES[id].cycleMs / 1000).toFixed(2)}s`
}

function drawCrate(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  color: number,
  alpha = 1,
) {
  const half = size / 2
  g.fillStyle(0x050b0e, 0.5)
  g.fillRect(x - half + 1, y - half + 1, size, size)
  g.fillStyle(color, alpha * 0.95)
  g.fillRect(x - half, y - half, size, size)
  g.lineStyle(1, 0x081014, alpha * 0.9)
  g.strokeRect(x - half, y - half, size, size)
  g.lineStyle(1, 0xf5efe2, alpha * 0.16)
  g.lineBetween(x - half + 2, y - half + 2, x + half - 2, y - half + 2)
}

function drawMachineGlyph(
  g: Phaser.GameObjects.Graphics,
  machine: MachineId,
  cx: number,
  cy: number,
  size: number,
  alpha = 1,
) {
  const spec = MACHINES[machine]
  const c = spec.color
  g.fillStyle(c, alpha * 0.1)
  g.fillCircle(cx, cy, size * 0.54)
  g.lineStyle(Math.max(1, size * 0.055), c, alpha * 0.86)

  if (machine === 'shear') {
    g.beginPath()
    g.moveTo(cx - size * 0.46, cy + size * 0.24)
    g.lineTo(cx + size * 0.34, cy - size * 0.3)
    g.lineTo(cx + size * 0.12, cy + size * 0.06)
    g.closePath()
    g.fillStyle(c, alpha * 0.92)
    g.fillPath()
    g.lineBetween(cx - size * 0.5, cy - size * 0.18, cx + size * 0.5, cy - size * 0.18)
    g.lineBetween(cx - size * 0.28, cy + size * 0.32, cx + size * 0.44, cy + size * 0.32)
    return
  }

  if (machine === 'press') {
    g.strokeRect(cx - size * 0.42, cy - size * 0.4, size * 0.84, size * 0.8)
    g.lineStyle(Math.max(1, size * 0.075), c, alpha * 0.9)
    g.lineBetween(cx - size * 0.12, cy - size * 0.4, cx - size * 0.12, cy - size * 0.1)
    g.lineBetween(cx + size * 0.12, cy - size * 0.4, cx + size * 0.12, cy - size * 0.1)
    g.fillStyle(c, alpha * 0.92)
    g.fillRect(cx - size * 0.15, cy - size * 0.12, size * 0.3, size * 0.38)
    g.lineStyle(Math.max(1, size * 0.08), c, alpha * 0.8)
    g.lineBetween(cx - size * 0.3, cy + size * 0.32, cx + size * 0.3, cy + size * 0.32)
    return
  }

  if (machine === 'lathe') {
    g.lineStyle(Math.max(1, size * 0.09), c, alpha * 0.9)
    g.lineBetween(cx - size * 0.5, cy + size * 0.26, cx + size * 0.5, cy + size * 0.26)
    g.lineStyle(Math.max(1, size * 0.06), c, alpha * 0.85)
    g.strokeCircle(cx - size * 0.24, cy, size * 0.22)
    g.strokeCircle(cx + size * 0.3, cy - size * 0.02, size * 0.13)
    g.lineBetween(cx - size * 0.02, cy, cx + size * 0.17, cy)
    g.fillStyle(c, alpha * 0.9)
    g.fillCircle(cx - size * 0.24, cy, size * 0.055)
    return
  }

  if (machine === 'mill') {
    g.lineStyle(Math.max(1, size * 0.08), c, alpha * 0.9)
    g.lineBetween(cx - size * 0.34, cy + size * 0.38, cx - size * 0.34, cy - size * 0.3)
    g.lineBetween(cx - size * 0.34, cy - size * 0.3, cx + size * 0.24, cy - size * 0.3)
    g.lineBetween(cx + size * 0.24, cy - size * 0.3, cx + size * 0.24, cy - size * 0.04)
    g.fillStyle(c, alpha * 0.9)
    g.fillCircle(cx + size * 0.24, cy - size * 0.02, size * 0.1)
    g.lineStyle(Math.max(1, size * 0.07), c, alpha * 0.75)
    g.lineBetween(cx + size * 0.24, cy + size * 0.08, cx + size * 0.24, cy + size * 0.34)
    return
  }

  g.fillStyle(c, alpha * 0.9)
  g.fillCircle(cx - size * 0.28, cy + size * 0.32, size * 0.12)
  g.lineStyle(Math.max(2, size * 0.1), c, alpha * 0.85)
  g.lineBetween(cx - size * 0.24, cy + size * 0.22, cx - size * 0.02, cy - size * 0.1)
  g.lineBetween(cx - size * 0.02, cy - size * 0.1, cx + size * 0.32, cy - size * 0.26)
  g.lineStyle(Math.max(1, size * 0.06), c, alpha * 0.85)
  g.lineBetween(cx + size * 0.32, cy - size * 0.26, cx + size * 0.42, cy - size * 0.08)
  g.lineBetween(cx + size * 0.32, cy - size * 0.26, cx + size * 0.44, cy - size * 0.38)
}

class FlowScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly levelIndex: number
  private readonly initialPlan: Plan
  private readonly reducedMotion: boolean
  private level: LevelSpec
  private plan: Plan
  private layout!: Layout

  private phase: Phase = 'planning'
  private selectedSlot = 0
  private carriedMachine: MachineId | null = null
  private hoveredSlot = -1
  private shift: ReturnType<typeof createShift> | null = null
  private result: ShiftResult | null = null
  private accumulator = 0
  private advancing = false
  private muted: boolean

  private beltGfx!: Phaser.GameObjects.Graphics
  private outputGfx!: Phaser.GameObjects.Graphics
  private machineGfx!: Phaser.GameObjects.Graphics
  private queueGfx!: Phaser.GameObjects.Graphics
  private bufferGfx!: Phaser.GameObjects.Graphics
  private uiGfx!: Phaser.GameObjects.Graphics
  private hudGfx!: Phaser.GameObjects.Graphics
  private fxLayer!: Phaser.GameObjects.Container
  private overlay: Phaser.GameObjects.Container | null = null

  private stationCodes: Phaser.GameObjects.Text[] = []
  private stationCycles: Phaser.GameObjects.Text[] = []
  private stationTags: Phaser.GameObjects.Text[] = []
  private stationZones: Phaser.GameObjects.Zone[] = []

  private outValue!: Phaser.GameObjects.Text
  private spendValue!: Phaser.GameObjects.Text
  private clockText!: Phaser.GameObjects.Text
  private phaseText!: Phaser.GameObjects.Text
  private dockLabel!: Phaser.GameObjects.Text

  private paletteViews: {
    machine: MachineId
    container: Phaser.GameObjects.Container
    frame: Phaser.GameObjects.Graphics
    homeX: number
    homeY: number
    dragging: boolean
    hovered: boolean
  }[] = []

  private audio: AudioContext | null = null
  private nextSmokeAt: number[] = []
  private slotFlashUntil = -1
  private slotFlashSlot = -1
  private lastClockSecond = -1
  private nextReportAt = 0

  constructor(levelIndex: number, initialPlan: Plan, callbacks: SceneCallbacks, muted: boolean) {
    super('flow-factory')
    this.levelIndex = levelIndex
    this.initialPlan = initialPlan
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
    this.muted = muted
    this.level = LEVELS[levelIndex]
    this.plan = fitPlan(initialPlan, this.level)
  }

  create() {
    this.layout = buildLayout(this.isPortrait())
    this.level = LEVELS[this.levelIndex]
    this.plan = fitPlan(this.initialPlan, this.level)
    this.phase = 'planning'
    this.selectedSlot = 0
    this.carriedMachine = null
    this.shift = null
    this.result = null
    this.accumulator = 0
    this.advancing = false
    this.nextSmokeAt = Array.from({ length: this.level.slots }, () => 0)
    this.lastClockSecond = -1
    this.nextReportAt = 0

    this.cameras.main.setBackgroundColor('#0a1318')
    this.game.canvas.setAttribute('aria-hidden', 'true')
    this.game.canvas.setAttribute('role', 'presentation')

    this.drawStaticWorld()
    this.buildDynamicLayers()
    this.buildStationTexts()
    this.buildHud()
    this.buildPalette()

    this.input.on('pointerdown', this.onCanvasPointerDown, this)
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)

    this.refreshPlan()
    this.renderWorld(this.time.now)
    this.updateHud()
    this.report(true)
  }

  update(time: number, delta: number) {
    if (this.phase === 'running' && this.shift) {
      this.accumulator += Math.min(delta, 100)
      let steps = 0
      while (this.accumulator >= 50 && steps < 8) {
        this.shift.step(50)
        this.accumulator -= 50
        steps += 1
      }
      if (steps === 8) this.accumulator = 0
      this.consumeEvents()
      if (this.shift.finished) this.finishShift()
      if (time >= this.nextReportAt) this.report()
    }

    this.renderWorld(time)
    this.updateHud()
    this.spawnSmoke(time)
  }

  // ——— public API used by the React shell ———

  selectSlot(slot: number) {
    if (this.phase !== 'planning') return
    if (slot < 0 || slot >= this.level.slots) return
    if (this.carriedMachine) {
      this.placeMachine(slot, this.carriedMachine)
      return
    }
    this.selectedSlot = slot
    this.playSelect()
    this.renderWorld(this.time.now)
    this.report(true)
  }

  setBuffer(slot: number, value: number) {
    if (this.phase !== 'planning') return
    if (slot < 0 || slot >= this.level.slots) return
    this.plan.slots[slot].buffer = clampBuffer(value)
    this.selectedSlot = slot
    this.playTick(420, 0.05)
    this.refreshPlan()
    this.report(true)
  }

  chooseMachine(machine: MachineId) {
    if (this.phase !== 'planning') return
    if (!this.level.palette.includes(machine)) return
    this.carriedMachine = this.carriedMachine === machine ? null : machine
    this.playPick()
    this.refreshPlan()
    this.report(true)
  }

  clearSlot(slot: number) {
    if (this.phase !== 'planning') return
    if (slot < 0 || slot >= this.level.slots) return
    this.plan.slots[slot].machine = null
    this.selectedSlot = slot
    this.playTick(180, 0.05)
    this.refreshPlan()
    this.report(true)
  }

  clearPlan() {
    if (this.phase !== 'planning') return
    this.plan = emptyPlan(this.level)
    this.carriedMachine = null
    this.playTick(140, 0.07)
    this.refreshPlan()
    this.report(true)
  }

  runShift() {
    if (this.phase !== 'planning') return
    if (!canRun(this.level, this.plan)) return
    this.phase = 'running'
    this.carriedMachine = null
    this.shift = createShift(this.level, this.plan)
    this.accumulator = 0
    this.slotFlashUntil = -1
    this.playStart()
    this.refreshPlan()
    this.report(true)
  }

  repair() {
    if (this.phase !== 'running' || !this.shift) return
    const broken = this.shift.snapshot().brokenSlots[0]
    if (broken === undefined) return
    if (this.shift.repair(broken)) {
      this.consumeEvents()
      this.report(true)
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) {
      this.audio?.close()
      this.audio = null
    }
  }

  // ——— setup ———

  private isPortrait() {
    return this.scale.width < 620
  }

  private drawStaticWorld() {
    const L = this.layout
    const g = this.add.graphics()

    g.fillStyle(COLORS.wallDeep, 1)
    g.fillRect(0, 0, L.width, L.height)
    g.fillStyle(COLORS.wall, 1)
    g.fillRect(0, 0, L.width, L.hudSplit)
    g.fillStyle(COLORS.wallDeep, 1)
    g.fillRect(0, L.hudSplit, L.width, L.height - L.hudSplit)
    g.fillStyle(COLORS.floor, 1)
    g.fillRect(L.floor.x, L.floor.y, L.floor.w, L.floor.h)

    // wall panels and mullions
    for (let x = L.floor.x + 30; x < L.floor.x + L.floor.w; x += L.portrait ? 86 : 190) {
      g.fillStyle(0x162329, 0.7)
      g.fillRect(x, L.floor.y - 54, L.portrait ? 62 : 136, 54)
      g.fillStyle(0x071014, 0.55)
      g.fillRect(x + 5, L.floor.y - 48, L.portrait ? 52 : 126, 42)
      g.lineStyle(1, COLORS.amber, 0.17)
      g.lineBetween(x + 6, L.floor.y - 44, x + (L.portrait ? 56 : 130), L.floor.y - 44)
    }

    // roof truss and pipes
    g.lineStyle(2, 0x22343b, 0.7)
    g.lineBetween(L.floor.x, L.floor.y + 14, L.floor.x + L.floor.w, L.floor.y + 14)
    g.lineStyle(1, 0x2c4047, 0.5)
    for (let x = L.floor.x + 16; x < L.floor.x + L.floor.w; x += 48) {
      g.lineBetween(x, L.floor.y + 8, x + 20, L.floor.y + 20)
    }
    g.lineStyle(4, 0x1d2d33, 1)
    g.lineBetween(L.floor.x + 8, L.floor.y + 34, L.floor.x + L.floor.w - 8, L.floor.y + 34)
    g.lineStyle(1, 0x33474e, 0.7)
    g.lineBetween(L.floor.x + 8, L.floor.y + 32, L.floor.x + L.floor.w - 8, L.floor.y + 32)

    // hanging lamps above the line
    const lampCount = L.portrait ? 2 : 3
    for (let index = 0; index < lampCount; index += 1) {
      const x = L.floor.x + (L.floor.w / (lampCount + 1)) * (index + 1)
      g.fillStyle(0x080f12, 0.35)
      g.beginPath()
      g.moveTo(x - (L.portrait ? 24 : 44), L.stationTop - 8)
      g.lineTo(x + (L.portrait ? 24 : 44), L.stationTop - 8)
      g.lineTo(x + (L.portrait ? 9 : 15), L.stationTop - 76)
      g.lineTo(x - (L.portrait ? 9 : 15), L.stationTop - 76)
      g.closePath()
      g.fillPath()
      g.lineStyle(1, COLORS.amber, 0.28)
      g.lineBetween(x, L.floor.y + 12, x, L.stationTop - 78)
      g.fillStyle(COLORS.amber, 0.45)
      g.fillRect(x - 5, L.stationTop - 82, 10, 4)
    }

    // big stencilled demand on the back wall
    this.add
      .text(L.width / 2, L.portrait ? L.floor.y + 96 : L.floor.y + 84, String(this.level.demand), {
        fontFamily: FONT_DISPLAY,
        fontSize: L.portrait ? '120px' : '190px',
        fontStyle: 'bold',
        color: '#f5efe2',
      })
      .setOrigin(0.5)
      .setAlpha(0.035)

    g.lineStyle(1, COLORS.amber, 0.18)
    g.lineBetween(L.floor.x, L.floor.y, L.floor.x + L.floor.w, L.floor.y)
    g.lineStyle(1, 0x000000, 0.3)
    g.lineBetween(L.floor.x, L.beltY + 32, L.floor.x + L.floor.w, L.beltY + 32)

    // floor seams and walkway marks
    g.lineStyle(1, 0x1d2c32, 0.55)
    const seamGap = L.portrait ? 72 : 116
    for (let x = L.floor.x + seamGap; x < L.floor.x + L.floor.w; x += seamGap) {
      g.lineBetween(x, L.floor.y + 66, x, L.floor.y + L.floor.h - 16)
    }
    g.lineStyle(1, 0x31464d, 0.35)
    g.lineBetween(L.floor.x + 12, L.floor.y + L.floor.h - 22, L.floor.x + L.floor.w - 12, L.floor.y + L.floor.h - 22)
    for (let x = L.floor.x + 24; x < L.floor.x + L.floor.w - 20; x += 26) {
      g.lineStyle(1, COLORS.amber, 0.12)
      g.lineBetween(x, L.floor.y + L.floor.h - 32, x + 11, L.floor.y + L.floor.h - 32)
    }

    // hazard band under the floor
    this.drawHazardBand(g, L.floor.x, L.floor.y + L.floor.h - 7, L.floor.w, 7, 0.34)

    // palette bench
    g.fillStyle(0x0c161b, 1)
    g.fillRect(0, L.palette.y - 12, L.width, L.height - L.palette.y + 12)
    g.lineStyle(1, COLORS.line, 0.45)
    g.lineBetween(L.palette.x, L.palette.y - 12, L.palette.x + L.palette.w, L.palette.y - 12)
    this.drawHazardBand(g, L.palette.x, L.palette.y - 7, L.palette.w, 5, 0.5)

    // HUD backdrop
    g.fillStyle(0x0b1418, 1)
    g.fillRect(0, 0, L.width, L.hudSplit)
    g.lineStyle(1, COLORS.line, 0.35)
    g.lineBetween(0, L.hudSplit, L.width, L.hudSplit)
    g.lineStyle(1, COLORS.amber, 0.28)
    g.lineBetween(0, L.hudSplit + 2, L.width, L.hudSplit + 2)

    // tiny crosshair details
    const crossY = L.hudSplit - 12
    g.lineStyle(1, COLORS.muted, 0.3)
    for (const x of [L.portrait ? 12 : 18, L.width - (L.portrait ? 12 : 18)]) {
      g.lineBetween(x - 3, crossY, x + 3, crossY)
      g.lineBetween(x, crossY - 3, x, crossY + 3)
    }
  }

  private drawHazardBand(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
    alpha: number,
  ) {
    g.fillStyle(0x0b1418, alpha)
    g.fillRect(x, y, width, height)
    for (let offset = 0; offset < width; offset += 18) {
      g.fillStyle(COLORS.amber, alpha)
      g.fillRect(x + offset, y, Math.min(8, width - offset), height)
    }
  }

  private buildDynamicLayers() {
    this.beltGfx = this.add.graphics()
    this.outputGfx = this.add.graphics()
    this.machineGfx = this.add.graphics()
    this.queueGfx = this.add.graphics()
    this.bufferGfx = this.add.graphics()
    this.uiGfx = this.add.graphics()
    this.hudGfx = this.add.graphics()
    this.fxLayer = this.add.container(0, 0).setDepth(18)
  }

  private buildStationTexts() {
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    for (let index = 0; index < this.level.slots; index += 1) {
      const x = xs[index]
      const code = this.add
        .text(x, L.stationTop + 8, '', {
          fontFamily: FONT_MONO,
          fontSize: L.portrait ? '9px' : '12px',
          fontStyle: 'bold',
          color: '#f5efe2',
        })
        .setOrigin(0.5)
      const cycle = this.add
        .text(x, L.stationTop + 20, '', {
          fontFamily: FONT_MONO,
          fontSize: L.portrait ? '7px' : '9px',
          color: '#91a09d',
        })
        .setOrigin(0.5)
      const tag = this.add
        .text(x, L.stationTop - (L.portrait ? 16 : 21), '', {
          fontFamily: FONT_MONO,
          fontSize: L.portrait ? '6px' : '8px',
          color: '#0a1318',
          backgroundColor: '#e8b253',
          padding: { x: L.portrait ? 3 : 4, y: 1 },
        })
        .setOrigin(0.5)
        .setVisible(false)
      this.stationCodes.push(code)
      this.stationCycles.push(cycle)
      this.stationTags.push(tag)

      const zone = this.add
        .zone(x, L.stationTop + (L.stationH + 22) / 2, L.stationW + 20, L.stationH + 48)
        .setInteractive({ useHandCursor: true })
      zone.on('pointerover', () => {
        if (this.phase !== 'planning') return
        this.hoveredSlot = index
        this.renderWorld(this.time.now)
      })
      zone.on('pointerout', () => {
        if (this.hoveredSlot === index) this.hoveredSlot = -1
      })
      zone.on('pointerdown', () => this.onStationPointer(index))
      this.stationZones.push(zone)
    }
  }

  private buildHud() {
    const L = this.layout
    const small = L.portrait ? '7px' : '9px'
    const micro = L.portrait ? '6px' : '8px'
    this.add.text(
      L.portrait ? 14 : 28,
      L.portrait ? 9 : 15,
      `SHIFT 0${this.levelIndex + 1} / 03`,
      { fontFamily: FONT_MONO, fontSize: small, color: '#91a09d' },
    )
    this.add.text(
      L.portrait ? 14 : 28,
      L.portrait ? 21 : 27,
      this.level.name.toUpperCase(),
      {
        fontFamily: FONT_DISPLAY,
        fontSize: L.portrait ? '19px' : '31px',
        fontStyle: 'bold',
        color: '#f5efe2',
      },
    )
    this.add.text(
      L.portrait ? 14 : 30,
      L.portrait ? 44 : 62,
      `${this.level.sub.toUpperCase()} · 60 SEC`,
      { fontFamily: FONT_MONO, fontSize: micro, color: '#5e706f' },
    )

    const outX = L.portrait ? 14 : 350
    const outY = L.portrait ? 54 : 27
    const outW = L.portrait ? 230 : 240
    this.add.text(outX, outY, 'OUT', {
      fontFamily: FONT_MONO,
      fontSize: micro,
      color: '#91a09d',
    })
    this.outValue = this.add.text(outX, outY + (L.portrait ? 10 : 13), `0 / ${this.level.demand}`, {
      fontFamily: FONT_MONO,
      fontSize: L.portrait ? '13px' : '20px',
      color: '#f5efe2',
    })

    const spendX = L.portrait ? 270 : 640
    const spendY = L.portrait ? 52 : 27
    const spendW = L.portrait ? 134 : 200
    this.add.text(spendX, spendY, 'SPEND / BUDGET', {
      fontFamily: FONT_MONO,
      fontSize: micro,
      color: '#91a09d',
    })
    this.spendValue = this.add.text(spendX, spendY + (L.portrait ? 10 : 13), '', {
      fontFamily: FONT_MONO,
      fontSize: L.portrait ? '10px' : '18px',
      color: '#f5efe2',
    })

    this.clockText = this.add
      .text(L.width - (L.portrait ? 14 : 28), L.portrait ? 6 : 9, formatClock(SHIFT_SECONDS * 1000), {
        fontFamily: FONT_MONO,
        fontSize: L.portrait ? '26px' : '42px',
        color: '#f5efe2',
      })
      .setOrigin(1, 0)
    this.phaseText = this.add
      .text(L.width - (L.portrait ? 14 : 28), L.portrait ? 37 : 58, 'PLANNING', {
        fontFamily: FONT_MONO,
        fontSize: micro,
        color: '#91a09d',
      })
      .setOrigin(1, 0)

    // bar geometry constants used by updateHud
    this.hudBars = {
      out: { x: outX, y: outY + (L.portrait ? 24 : 37), w: outW },
      spend: { x: spendX, y: spendY + (L.portrait ? 22 : 37), w: spendW },
    }
  }

  private hudBars = {
    out: { x: 0, y: 0, w: 0 },
    spend: { x: 0, y: 0, w: 0 },
  }

  private buildPalette() {
    const L = this.layout
    const palette = this.level.palette
    const gap = palette.length > 4 ? L.portrait ? 5 : 8 : L.cardGap
    const cardW = (L.palette.w - gap * (palette.length - 1)) / palette.length
    const cardH = L.portrait ? 106 : 112
    const y = L.palette.y + 8
    this.dockLabel = this.add.text(
      L.palette.x + 2,
      L.palette.y - 2,
      'MACHINE DOCK',
      { fontFamily: FONT_MONO, fontSize: L.portrait ? '6px' : '8px', color: '#5e706f' },
    )

    palette.forEach((machine, index) => {
      const x = L.palette.x + cardW / 2 + index * (cardW + gap)
      const container = this.add.container(x, y + cardH / 2)
      const frame = this.add.graphics()
      const spec = MACHINES[machine]
      const icon = this.add.graphics()
      if (L.portrait) {
        drawMachineGlyph(icon, machine, 0, -26, 28, 1)
      } else {
        drawMachineGlyph(icon, machine, -cardW / 2 + 34, -8, 46, 1)
      }
      const name = this.add
        .text(
          L.portrait ? 0 : -cardW / 2 + 66,
          L.portrait ? 6 : -18,
          L.portrait ? spec.code : spec.name,
          {
            fontFamily: L.portrait ? FONT_MONO : FONT_DISPLAY,
            fontSize: L.portrait ? '10px' : '16px',
            fontStyle: L.portrait ? 'normal' : 'bold',
            color: '#f5efe2',
          },
        )
        .setOrigin(L.portrait ? 0.5 : 0, 0)
      const cycle = this.add
        .text(
          L.portrait ? 0 : -cardW / 2 + 66,
          L.portrait ? 22 : 4,
          cycleLabel(machine),
          {
            fontFamily: FONT_MONO,
            fontSize: L.portrait ? '7px' : '10px',
            color: spec.ink,
          },
        )
        .setOrigin(L.portrait ? 0.5 : 0, 0)
      const cost = this.add
        .text(
          L.portrait ? 0 : -cardW / 2 + 66,
          L.portrait ? 34 : 20,
          formatCash(spec.cost),
          {
            fontFamily: FONT_MONO,
            fontSize: L.portrait ? '8px' : '11px',
            color: '#91a09d',
          },
        )
        .setOrigin(L.portrait ? 0.5 : 0, 0)
      const note = this.add
        .text(
          L.portrait ? 0 : -cardW / 2 + 66,
          L.portrait ? 46 : 36,
          spec.note,
          {
            fontFamily: FONT_MONO,
            fontSize: L.portrait ? '6px' : '8px',
            color: '#5e706f',
          },
        )
        .setOrigin(L.portrait ? 0.5 : 0, 0)
      const key = this.add
        .text(cardW / 2 - 7, -cardH / 2 + 5, String(index + 1), {
          fontFamily: FONT_MONO,
          fontSize: L.portrait ? '8px' : '9px',
          color: '#667875',
        })
        .setOrigin(1, 0)
      container.add([frame, icon, name, cycle, cost, note, key])
      container.setSize(cardW, cardH)
      container.setInteractive({ useHandCursor: true })
      this.input.setDraggable(container)

      const view = {
        machine,
        container,
        frame,
        homeX: x,
        homeY: y + cardH / 2,
        dragging: false,
        hovered: false,
      }
      this.paletteViews.push(view)

      container.on('pointerover', () => {
        if (this.phase !== 'planning') return
        view.hovered = true
        this.drawPaletteFrame(view, cardW, cardH)
      })
      container.on('pointerout', () => {
        view.hovered = false
        if (!view.dragging) this.drawPaletteFrame(view, cardW, cardH)
      })
      container.on('pointerdown', () => {
        if (this.phase !== 'planning') return
        this.chooseMachine(machine)
      })
      container.on('dragstart', () => {
        if (this.phase !== 'planning') return
        view.dragging = true
        view.hovered = false
        this.children.bringToTop(container)
        container.setAlpha(0.96)
        this.drawPaletteFrame(view, cardW, cardH)
      })
      container.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        if (!view.dragging) return
        container.setPosition(dragX, dragY)
      })
      container.on('dragend', (pointer: Phaser.Input.Pointer) => {
        if (!view.dragging) return
        view.dragging = false
        view.hovered = false
        container.setAlpha(1)
        const slot = this.slotUnderPointer(pointer.x, pointer.y)
        if (slot >= 0) {
          this.selectedSlot = slot
          this.plan.slots[slot] = {
            machine,
            buffer: this.plan.slots[slot].buffer,
          }
          this.carriedMachine = null
          this.flashSlot(slot)
          this.playPlace()
          this.refreshPlan()
          this.report(true)
        }
        this.tweens.add({
          targets: container,
          x: view.homeX,
          y: view.homeY,
          duration: this.reducedMotion ? 0 : 180,
          ease: 'Cubic.Out',
        })
        this.drawPaletteFrame(view, cardW, cardH)
      })
    })
    this.paletteCardSize = { w: cardW, h: cardH }
  }

  private paletteCardSize = { w: 0, h: 0 }

  private onStationPointer(slot: number) {
    if (this.phase === 'planning') {
      this.selectSlot(slot)
      return
    }
    if (this.phase === 'running' && this.shift) {
      const broken = this.shift.snapshot().brokenSlots
      if (broken.includes(slot)) {
        if (this.shift.repair(slot)) {
          this.consumeEvents()
          this.report(true)
        }
      }
    }
  }

  private slotUnderPointer(x: number, y: number): number {
    const L = this.layout
    if (y < L.floor.y - 20 || y > L.beltY + 52) return -1
    const xs = slotsForLevel(this.level, L)
    let best = -1
    let bestDistance = this.level.slots === 3 ? (L.portrait ? 68 : 150) : L.portrait ? 48 : 112
    xs.slice(0, this.level.slots).forEach((slotX, index) => {
      const distance = Math.abs(x - slotX)
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    })
    return best
  }

  private onCanvasPointerDown() {
    if (this.phase === 'won' || this.phase === 'lost') {
      this.advance()
    }
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null
    const active = document.activeElement as HTMLElement | null
    const tag = target?.tagName
    const activeTag = active?.tagName
    const formTags = ['INPUT', 'TEXTAREA', 'SELECT']
    if (tag && formTags.includes(tag)) return
    if (activeTag && formTags.includes(activeTag)) return

    if (this.phase === 'won' || this.phase === 'lost') {
      if (event.code === 'Space' || event.code === 'Enter') {
        if (tag === 'BUTTON' || activeTag === 'BUTTON') return
        event.preventDefault()
        if (!event.repeat) this.advance()
        return
      }
      if (event.key.toLowerCase() === 'r') {
        event.preventDefault()
        if (!event.repeat) this.advance()
      }
      return
    }

    if (this.phase === 'running') {
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault()
        if (!event.repeat) this.repair()
      }
      return
    }

    if (tag === 'BUTTON' || activeTag === 'BUTTON') {
      if (event.code === 'Space' || event.code === 'Enter') return
    }

    const key = event.key.toLowerCase()
    if (/^[1-5]$/.test(key)) {
      const machine = this.level.palette[Number(key) - 1]
      if (machine) {
        event.preventDefault()
        this.chooseMachine(machine)
      }
      return
    }

    const slotKeys = ['a', 's', 'd', 'f']
    const slotIndex = slotKeys.indexOf(key)
    if (slotIndex >= 0 && slotIndex < this.level.slots) {
      event.preventDefault()
      this.selectSlot(slotIndex)
      return
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const direction = event.key === 'ArrowUp' ? 1 : -1
      this.setBuffer(this.selectedSlot, this.plan.slots[this.selectedSlot].buffer + direction)
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      this.clearSlot(this.selectedSlot)
      return
    }

    if (event.key === 'Escape') {
      if (this.carriedMachine) {
        this.carriedMachine = null
        this.refreshPlan()
        this.report(true)
      }
      return
    }

    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault()
      if (!event.repeat && canRun(this.level, this.plan)) this.runShift()
    }
  }

  // ——— planning state ———

  private placeMachine(slot: number, machine: MachineId) {
    if (this.phase !== 'planning') return
    this.plan.slots[slot] = {
      machine,
      buffer: this.plan.slots[slot].buffer,
    }
    this.selectedSlot = slot
    this.flashSlot(slot)
    this.playPlace()
    this.refreshPlan()
    this.report(true)
  }

  private flashSlot(slot: number) {
    this.slotFlashSlot = slot
    this.slotFlashUntil = this.time.now + (this.reducedMotion ? 120 : 360)
  }

  private refreshPlan() {
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    for (let index = 0; index < this.stationCodes.length; index += 1) {
      const slot = this.plan.slots[index]
      const machine = slot.machine
      const code = this.stationCodes[index]
      const cycle = this.stationCycles[index]
      if (!machine) {
        code
          .setText('+')
          .setColor('#5e706f')
          .setFontSize(L.portrait ? 22 : 30)
          .setPosition(xs[index], L.stationTop + L.stationH / 2 - (L.portrait ? 6 : 10))
        cycle
          .setText(`SLOT ${index + 1}`)
          .setColor('#5e706f')
          .setFontSize(L.portrait ? 6 : 8)
          .setPosition(xs[index], L.stationTop + L.stationH / 2 + (L.portrait ? 15 : 19))
      } else {
        code
          .setText(MACHINES[machine].code)
          .setColor(MACHINES[machine].ink)
          .setFontSize(L.portrait ? 9 : 12)
          .setPosition(xs[index], L.stationTop + (L.portrait ? 7 : 8))
        cycle
          .setText(cycleLabel(machine))
          .setColor('#91a09d')
          .setFontSize(L.portrait ? 7 : 9)
          .setPosition(xs[index], L.stationTop + (L.portrait ? 18 : 21))
      }
      this.stationZones[index]?.setPosition(xs[index], L.stationTop + (L.stationH + 22) / 2)
    }
    for (let index = 0; index < this.paletteViews.length; index += 1) {
      const view = this.paletteViews[index]
      this.drawPaletteFrame(view, this.paletteCardSize.w, this.paletteCardSize.h)
      const active = this.phase === 'planning'
      if (view.container.input) view.container.input.enabled = active
      this.input.setDraggable(view.container, active)
      if (!view.dragging) view.container.setAlpha(active ? 1 : 0.2)
    }
    if (this.dockLabel) {
      this.dockLabel.setText(this.phase === 'planning' ? 'MACHINE DOCK' : 'LINE LOCKED')
    }
  }

  private drawPaletteFrame(
    view: { machine: MachineId; frame: Phaser.GameObjects.Graphics; hovered: boolean },
    w: number,
    h: number,
  ) {
    const carried = this.carriedMachine === view.machine
    const active = this.phase === 'planning'
    const frame = view.frame
    frame.clear()
    frame.fillStyle(0x0b1418, 1)
    frame.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
    frame.fillStyle(MACHINES[view.machine].color, 0.1)
    frame.fillRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, 18, 4)
    frame.lineStyle(carried ? 2.5 : 1, carried ? COLORS.amber : view.hovered ? COLORS.cream : COLORS.line, carried ? 1 : view.hovered ? 0.5 : 0.6)
    frame.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)
    frame.fillStyle(MACHINES[view.machine].color, carried ? 1 : 0.45)
    frame.fillRect(-w / 2 + 10, -h / 2 + 3, w - 20, 2)
    if (carried) {
      frame.fillStyle(COLORS.amber, 1)
      frame.fillTriangle(-w / 2 + 8, -h / 2 + 8, -w / 2 + 16, -h / 2 + 8, -w / 2 + 8, -h / 2 + 16)
    }
    if (!active) frame.fillStyle(0x0b1418, 0.3).fillRoundedRect(-w / 2, -h / 2, w, h, 5)
  }

  // ——— simulation / events ———

  private consumeEvents() {
    if (!this.shift) return
    const events = this.shift.drainEvents()
    let critical = false
    for (const event of events) {
      if (event.type === 'feed') {
        this.animateFeed()
      } else if (event.type === 'deliver') {
        this.animateDelivery()
      } else if (event.type === 'breakdown') {
        this.breakdownFx(event)
        critical = true
      } else if (event.type === 'rebuild-start') {
        this.repairFx(event)
        critical = true
      } else if (event.type === 'rebuild-done') {
        this.finishRepairFx(event.slot)
      }
    }
    if (critical) {
      this.report(true)
    }
  }

  private finishShift() {
    if (!this.shift || this.phase !== 'running') return
    const result = this.shift.result()
    this.result = result
    this.phase = result.verdict.passed ? 'won' : 'lost'
    this.refreshPlan()
    this.buildResultOverlay(result)
    this.playEnd(result.verdict.passed)
    this.report(true)
    this.callbacks.onEnd(result)
  }

  private advance() {
    if (!this.result || this.advancing) return
    this.advancing = true
    this.callbacks.onAdvance(this.result)
  }

  private makeSnapshot(): FlowSnapshot {
    const L = this.level
    const live: LiveSnapshot | null = this.shift?.snapshot() ?? null
    const brokenSlot = live?.brokenSlots[0] ?? null
    const canRepairNow =
      this.phase === 'running' &&
      this.shift !== null &&
      brokenSlot !== null &&
      this.shift.stations[brokenSlot] !== undefined &&
      this.shift.stations[brokenSlot].brokenUntilMs - this.shift.elapsedMs > REBUILD_MS
    return {
      levelIndex: this.levelIndex,
      phase: this.phase,
      plan: { slots: this.plan.slots.map((slot) => ({ ...slot })) },
      selectedSlot: this.selectedSlot,
      carriedMachine: this.carriedMachine,
      timeLeftMs:
        this.phase === 'planning'
          ? L.seconds * 1000
          : live?.timeLeftMs ?? (this.phase === 'won' || this.phase === 'lost' ? 0 : L.seconds * 1000),
      delivered: this.result?.delivered ?? live?.delivered ?? 0,
      spent: this.result?.spent ?? live?.spent ?? planCost(L, this.plan),
      cost: planCost(L, this.plan),
      budget: L.budget,
      demand: L.demand,
      stars: this.result?.verdict.stars ?? 0,
      brokenSlot,
      canRepair: canRepairNow,
      verdict: this.result?.verdict ?? null,
      result: this.result,
      canRun: this.phase === 'planning' && canRun(L, this.plan),
      overBudget: planIsOverBudget(L, this.plan),
    }
  }

  private report(force = false) {
    const now = this.time.now
    if (!force && now < this.nextReportAt) return
    this.nextReportAt = now + 160
    this.callbacks.onSnapshot(this.makeSnapshot())
  }

  // ——— rendering ———

  private renderWorld(time: number) {
    if (!this.layout) return
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    const live = this.shift?.snapshot() ?? null
    this.drawBelt(time)
    this.machineGfx.clear()
    this.queueGfx.clear()
    this.bufferGfx.clear()
    this.uiGfx.clear()

    for (let index = 0; index < this.level.slots; index += 1) {
      const slot = this.plan.slots[index]
      const x = xs[index]
      const station = this.shift?.stations[index]
      const queue = station?.queue.length ?? 0
      const working = station?.working !== null && station?.working !== undefined
      const broken = station?.broken ?? false
      const bufferLimit = slot.buffer
      const spec = slot.machine ? MACHINES[slot.machine] : null

      if (slot.machine) {
        this.drawMachine(index, x, spec!, slot.machine, working, broken, station, time)
        this.drawQueue(x, queue, bufferLimit, spec!.color, broken)
        this.drawBufferPips(x, bufferLimit, queue, spec!.color)
      } else {
        this.drawEmptySlot(index, x)
        this.drawBufferPips(x, bufferLimit, 0, COLORS.dim)
      }

      const tag = this.stationTags[index]
      let tagText = ''
      let tagColor = '#e8b253'
      let tagInk = '#0a1318'
      if (this.phase === 'running' && broken) {
        tagText = 'STOP'
        tagColor = '#e96f53'
        tagInk = '#120a08'
      } else if (this.phase === 'running' && station && queue >= bufferLimit && bufferLimit > 0) {
        tagText = 'FULL'
        tagColor = '#e8b253'
      } else if (this.phase === 'planning' && slot.machine) {
        if (bottleneckSlot(this.plan) === index) {
          tagText = 'SLOW'
        }
      }
      if (tagText !== tag.text) {
        tag.setText(tagText)
        tag.setBackgroundColor(tagColor)
        tag.setColor(tagInk)
      }
      tag.setVisible(tagText !== '')
    }

    this.drawRiskMarkers(xs)
    this.drawSelection(xs, time)
    this.drawOutput(live?.delivered ?? this.result?.delivered ?? 0)
  }

  private drawBelt(time: number) {
    const L = this.layout
    const g = this.beltGfx
    g.clear()
    const left = L.floor.x + 4
    const right = L.floor.x + L.floor.w - 4
    const y = L.beltY
    const height = L.portrait ? 20 : 26
    g.fillStyle(0x081014, 0.8)
    g.fillRect(left, y - height / 2 + 3, right - left, height)
    g.fillStyle(0x17262c, 1)
    g.fillRect(left, y - height / 2, right - left, height)
    g.lineStyle(1, 0x31464d, 0.8)
    g.lineBetween(left, y - height / 2, right, y - height / 2)
    g.lineBetween(left, y + height / 2, right, y + height / 2)

    const offset = this.reducedMotion ? 0 : (time * 0.045) % 24
    for (let x = left - 24 + offset; x < right; x += 24) {
      g.lineStyle(2, 0x2a3d43, 0.7)
      g.lineBetween(x, y - height / 2 + 3, x + 11, y + height / 2 - 3)
    }
    g.lineStyle(1, COLORS.cream, 0.045)
    g.lineBetween(left, y - 2, right, y - 2)

    const rollerRadius = L.portrait ? 4 : 5
    g.fillStyle(0x0b1418, 1)
    g.fillCircle(left + 4, y, rollerRadius)
    g.fillCircle(right - 4, y, rollerRadius)
    g.lineStyle(1, COLORS.amber, 0.5)
    g.strokeCircle(left + 4, y, rollerRadius)
    g.strokeCircle(right - 4, y, rollerRadius)

    // infeed chute
    g.fillStyle(COLORS.amber, 0.15)
    g.fillTriangle(left, y - height / 2, left + 18, y - height / 2 - 13, left + 18, y + height / 2)
    g.lineStyle(1, COLORS.amber, 0.5)
    g.lineBetween(left, y - height / 2, left + 18, y - height / 2 - 13)
  }

  private drawMachine(
    index: number,
    x: number,
    spec: (typeof MACHINES)[MachineId],
    machine: MachineId,
    working: boolean,
    broken: boolean,
    station: ReturnType<typeof createShift>['stations'][number] | undefined,
    time: number,
  ) {
    const L = this.layout
    const g = this.machineGfx
    const w = L.stationW
    const h = L.stationH
    const top = L.stationTop
    const bottom = top + h
    const wobble =
      this.reducedMotion || !working || broken ? 0 : Math.sin(time * 0.045 + index * 1.7) * 1.2

    g.fillStyle(spec.color, working ? 0.07 : 0.035)
    g.fillEllipse(x, bottom + 4, w * 0.96, L.portrait ? 12 : 16)
    g.fillStyle(0x050b0e, 0.45)
    g.fillEllipse(x, bottom + 5, w * 0.78, L.portrait ? 8 : 11)
    g.fillStyle(COLORS.panelDeep, 1)
    g.fillRoundedRect(x - w / 2, top, w, h, 7)
    g.lineStyle(1.5, broken ? COLORS.coral : 0x33484f, broken ? 0.9 : 0.85)
    g.strokeRoundedRect(x - w / 2, top, w, h, 7)
    g.fillStyle(spec.color, broken ? 0.06 : 0.16)
    g.fillRoundedRect(x - w / 2 + 4, top + 4, w - 8, 20, 4)
    g.lineStyle(1, spec.color, broken ? 0.3 : 0.7)
    g.lineBetween(x - w / 2 + 8, top + 6, x - w / 2 + 8, bottom - 6)

    // corner bolts and a vented base
    g.fillStyle(0x0a1318, 1)
    for (const [bx, by] of [
      [x - w / 2 + 6, top + 29],
      [x + w / 2 - 6, top + 29],
      [x - w / 2 + 6, bottom - 5],
      [x + w / 2 - 6, bottom - 5],
    ]) {
      g.fillCircle(bx, by, 1.7)
    }
    g.lineStyle(1, 0x2e4249, 0.7)
    for (let vent = 0; vent < 3; vent += 1) {
      g.lineBetween(
        x - w / 2 + 8,
        top + (L.portrait ? 34 : 44) + vent * 4,
        x - w / 2 + 20,
        top + (L.portrait ? 34 : 44) + vent * 4,
      )
    }
    g.fillStyle(0x081014, 1)
    g.fillRect(x - w / 2 + 5, bottom - 9, w - 10, 7)
    for (let stripe = 0; stripe < w - 18; stripe += 10) {
      g.fillStyle(COLORS.amber, 0.22)
      g.fillRect(x - w / 2 + 8 + stripe, bottom - 8, 4, 4)
    }

    drawMachineGlyph(g, machine, x + wobble, top + h * 0.52, Math.min(w, h) * (L.portrait ? 0.62 : 0.58), broken ? 0.55 : 1)

    // service window with a part and progress
    const winW = w * 0.52
    const winH = L.portrait ? 13 : 18
    const winX = x - winW / 2
    const winY = bottom - (L.portrait ? 30 : 38)
    g.fillStyle(0x070f13, 1)
    g.fillRoundedRect(winX, winY, winW, winH, 2)
    g.lineStyle(1, broken ? COLORS.coral : 0x2c4249, 0.8)
    g.strokeRoundedRect(winX, winY, winW, winH, 2)
    if (working) {
      const progress = station ? Math.min(1, station.progressMs / Math.max(1, station.cycleMs)) : 0
      g.fillStyle(spec.color, 0.18)
      g.fillRect(winX + 2, winY + 2, (winW - 4) * progress, winH - 4)
      g.fillStyle(spec.color, 0.85)
      g.fillRect(winX + 2, winY + winH - 3, (winW - 4) * progress, 2)
      drawCrate(g, winX + winW - 9, winY + winH / 2, L.portrait ? 6 : 8, spec.color, 0.95)
    }

    // rotating wheel
    const wheelX = x + w / 2 - (L.portrait ? 12 : 16)
    const wheelY = top + (L.portrait ? 18 : 22)
    const wheelR = L.portrait ? 4 : 6
    g.lineStyle(1.5, broken ? COLORS.coral : spec.color, broken ? 0.8 : 0.6)
    g.strokeCircle(wheelX, wheelY, wheelR)
    const angle = working && !this.reducedMotion ? time * 0.008 : 0
    for (let spoke = 0; spoke < 4; spoke += 1) {
      const a = angle + (spoke * Math.PI) / 2
      g.lineBetween(
        wheelX + Math.cos(a) * 1.5,
        wheelY + Math.sin(a) * 1.5,
        wheelX + Math.cos(a) * wheelR,
        wheelY + Math.sin(a) * wheelR,
      )
    }

    const led = broken ? COLORS.coral : working ? COLORS.mint : station?.queue.length ? COLORS.amber : 0x3a4b50
    g.fillStyle(led, broken ? 1 : 0.9)
    g.fillCircle(x - w / 2 + 8, top + 8, L.portrait ? 2 : 3)

    if (broken) {
      const pulse = this.reducedMotion ? 0.5 : 0.35 + Math.sin(time * 0.01) * 0.2
      g.lineStyle(2, COLORS.coral, pulse)
      g.strokeRoundedRect(x - w / 2 - 4, top - 4, w + 8, h + 8, 9)
      g.lineStyle(1.5, COLORS.coral, 0.85)
      g.lineBetween(x - 12, top + 44, x + 2, top + 58)
      g.lineBetween(x + 2, top + 58, x - 4, top + 70)
    }
  }

  private drawEmptySlot(index: number, x: number) {
    const L = this.layout
    const g = this.machineGfx
    const w = L.stationW
    const h = L.stationH
    const top = L.stationTop
    g.fillStyle(0x0a1418, 0.5)
    g.fillRoundedRect(x - w / 2, top, w, h, 7)
    g.lineStyle(1, 0x3a4c52, 0.7)
    g.strokeRoundedRect(x - w / 2, top, w, h, 7)
    const ghost = L.portrait ? 16 : 22
    g.lineStyle(2, 0x495f64, 0.8)
    g.lineBetween(x - ghost / 2, top + h / 2 - 8, x + ghost / 2, top + h / 2 - 8)
    g.lineBetween(x, top + h / 2 - 8 - ghost / 2, x, top + h / 2 - 8 + ghost / 2)
    g.lineStyle(1, 0x495f64, 0.35)
    g.lineBetween(x - w * 0.25, top + h * 0.72, x + w * 0.25, top + h * 0.72)
    if (this.phase === 'planning') {
      g.fillStyle(COLORS.amber, 0.07)
      g.fillRoundedRect(x - w / 2 + 2, top + 2, w - 4, h - 4, 6)
    }
    void index
  }

  private drawQueue(
    x: number,
    queue: number,
    bufferLimit: number,
    color: number,
    broken: boolean,
  ) {
    const L = this.layout
    const g = this.queueGfx
    const size = L.portrait ? 6 : 10
    const y = L.beltY - (L.portrait ? 2 : 3)
    if (L.portrait) {
      const start = x - L.stationW / 2 - 3
      for (let index = 0; index < Math.min(queue, MAX_BUFFER); index += 1) {
        const column = index % 3
        const row = Math.floor(index / 3)
        const px = start - column * 6.5
        const py = y + 3 - row * 7
        const isFull = queue >= bufferLimit && index === 0
        drawCrate(g, px, py, size, color, isFull ? 1 : 0.9)
        if (isFull) {
          g.lineStyle(1, COLORS.amber, 0.95)
          g.strokeRect(px - size / 2 - 1.5, py - size / 2 - 1.5, size + 3, size + 3)
        }
      }
    } else {
      const stride = 12
      const start = x - L.stationW / 2 - 12
      for (let index = 0; index < Math.min(queue, MAX_BUFFER); index += 1) {
        const px = start - index * stride
        const isFull = queue >= bufferLimit && index === 0
        drawCrate(g, px, y, size, color, isFull ? 1 : 0.9)
        if (isFull) {
          g.lineStyle(1, COLORS.amber, 0.95)
          g.strokeRect(px - size / 2 - 1.5, y - size / 2 - 1.5, size + 3, size + 3)
        }
      }
    }

    const station = this.shift?.stations.find((entry) => entry.slot === this.stationIndexForX(x))
    if (station?.held !== null && station?.held !== undefined) {
      drawCrate(g, x + L.stationW / 2 + (L.portrait ? 8 : 14), y, size, color, 0.9)
    }
    if (broken) {
      g.lineStyle(1, COLORS.coral, 0.35)
      g.lineBetween(x - L.stationW / 2 + 2, y, x - L.stationW / 2 - 4, y)
    }
  }

  private stationIndexForX(x: number): number {
    const xs = slotsForLevel(this.level, this.layout)
    return xs.findIndex((value) => Math.abs(value - x) < 1)
  }

  private drawBufferPips(x: number, capacity: number, queue: number, color: number) {
    const L = this.layout
    const g = this.bufferGfx
    const pipW = L.portrait ? 6 : 8
    const gap = L.portrait ? 2.5 : 3
    const y = L.beltY + (L.portrait ? 18 : 24)
    const total = MAX_BUFFER * pipW + (MAX_BUFFER - 1) * gap
    const left = x - total / 2
    for (let index = 0; index < MAX_BUFFER; index += 1) {
      const px = left + index * (pipW + gap)
      const available = index < capacity
      const filled = index < queue
      g.fillStyle(filled ? color : 0x101b20, filled ? 0.95 : available ? 0.9 : 0.35)
      g.fillRect(px, y, pipW, L.portrait ? 4 : 5)
      g.lineStyle(1, filled ? color : available ? 0x43565a : 0x26363a, filled ? 0.9 : 0.55)
      g.strokeRect(px, y, pipW, L.portrait ? 4 : 5)
    }
    void queue
  }

  private drawRiskMarkers(xs: number[]) {
    if (this.phase !== 'planning') return
    const L = this.layout
    const g = this.uiGfx
    const risks = this.level.breakdowns.map((entry) => entry.slot)
    for (const slot of risks) {
      if (slot >= xs.length) continue
      const x = xs[slot] + L.stationW / 2 - 5
      const y = L.stationTop - 7
      const size = L.portrait ? 5 : 7
      g.fillStyle(0x0a1318, 1)
      g.fillTriangle(x - size, y + size, x + size, y + size, x, y - size)
      g.lineStyle(1, COLORS.coral, 0.9)
      g.strokeTriangle(x - size, y + size, x + size, y + size, x, y - size)
      g.fillStyle(COLORS.coral, 1)
      g.fillRect(x - 0.6, y - 1.5, 1.2, size * 0.8)
      g.fillRect(x - 0.6, y + size * 0.5, 1.2, 1.2)
    }
  }

  private drawSelection(xs: number[], time: number) {
    if (this.phase !== 'planning') return
    const L = this.layout
    const g = this.uiGfx
    const selected = this.selectedSlot
    if (selected < 0 || selected >= xs.length) return
    const x = xs[selected]
    const top = L.stationTop - 6
    const bottom = L.beltY + 28
    const left = x - L.stationW / 2 - 7
    const right = x + L.stationW / 2 + 7
    const pulse = this.reducedMotion ? 0.7 : 0.55 + Math.sin(time * 0.006) * 0.18
    g.lineStyle(1.5, this.carriedMachine ? COLORS.amber : 0x6d8585, pulse)
    g.strokeRoundedRect(left, top, right - left, bottom - top, 7)
    const tick = 6
    g.lineStyle(2, this.carriedMachine ? COLORS.amber : COLORS.cream, 0.8)
    for (const [tx, ty, dx, dy] of [
      [left, top, tick, 0],
      [left, top, 0, tick],
      [right, top, -tick, 0],
      [right, top, 0, tick],
      [left, bottom, tick, 0],
      [left, bottom, 0, -tick],
      [right, bottom, -tick, 0],
      [right, bottom, 0, -tick],
    ]) {
      g.lineBetween(tx, ty, tx + dx, ty + dy)
    }
    if (this.hoveredSlot >= 0 && this.hoveredSlot !== selected) {
      const hx = xs[this.hoveredSlot]
      g.lineStyle(1, COLORS.mint, 0.35)
      g.strokeRoundedRect(
        hx - L.stationW / 2 - 5,
        L.stationTop - 4,
        L.stationW + 10,
        L.stationH + 38,
        6,
      )
    }
    if (this.slotFlashUntil > time && this.slotFlashSlot >= 0 && this.slotFlashSlot < xs.length) {
      const fx = xs[this.slotFlashSlot]
      g.fillStyle(COLORS.mint, 0.12)
      g.fillRoundedRect(
        fx - L.stationW / 2 - 4,
        L.stationTop - 2,
        L.stationW + 8,
        L.stationH + 32,
        6,
      )
    }
  }

  private drawOutput(delivered: number) {
    const L = this.layout
    const g = this.outputGfx
    g.clear()
    const x = L.outputX
    const y = L.beltY
    g.fillStyle(0x071014, 1)
    g.fillRoundedRect(x - (L.portrait ? 11 : 15), y + 2, L.portrait ? 22 : 30, L.portrait ? 24 : 30, 2)
    g.lineStyle(1, COLORS.mint, 0.45)
    g.strokeRoundedRect(x - (L.portrait ? 11 : 15), y + 2, L.portrait ? 22 : 30, L.portrait ? 24 : 30, 2)
    const visible = Math.min(4, delivered % 5)
    for (let index = 0; index < visible; index += 1) {
      drawCrate(
        g,
        x - (L.portrait ? 5 : 7) + (index % 2) * (L.portrait ? 8 : 12),
        y + (L.portrait ? 10 : 12) + Math.floor(index / 2) * (L.portrait ? 7 : 10),
        L.portrait ? 6 : 9,
        COLORS.mint,
        0.65,
      )
    }
    if (delivered >= this.level.demand) {
      g.fillStyle(COLORS.mint, 0.9)
      g.fillCircle(x, y - (L.portrait ? 7 : 9), 2.5)
    }
    g.lineStyle(1, COLORS.mint, 0.3)
    g.lineBetween(L.floor.x + L.floor.w - 8, y, x - (L.portrait ? 12 : 16), y)
  }

  private updateHud() {
    const L = this.layout
    if (!this.hudGfx) return
    const live = this.shift?.snapshot() ?? null
    const delivered = this.result?.delivered ?? live?.delivered ?? 0
    const spent = this.result?.spent ?? live?.spent ?? planCost(this.level, this.plan)
    const timeLeft =
      this.phase === 'planning'
        ? this.level.seconds * 1000
        : this.result
          ? 0
          : live?.timeLeftMs ?? this.level.seconds * 1000
    const outNow = `${delivered} / ${this.level.demand}`
    if (this.outValue.text !== outNow) this.outValue.setText(outNow)
    const spendNow = `${formatCash(spent)} / ${formatCash(this.level.budget)}`
    if (this.spendValue.text !== spendNow) this.spendValue.setText(spendNow)
    const clockNow = formatClock(timeLeft)
    if (this.clockText.text !== clockNow) this.clockText.setText(clockNow)

    const clockSecond = Math.ceil(timeLeft / 1000)
    if (clockSecond !== this.lastClockSecond) {
      this.lastClockSecond = clockSecond
      this.clockText.setColor(timeLeft <= 10_000 && this.phase === 'running' ? '#e96f53' : '#f5efe2')
    }

    this.spendValue.setColor(spent > this.level.budget ? '#e96f53' : '#f5efe2')
    this.outValue.setColor(delivered >= this.level.demand ? '#8fd0b6' : '#f5efe2')

    const phaseLabel =
      this.phase === 'planning'
        ? planIsOverBudget(this.level, this.plan)
          ? 'OVER BUDGET'
          : 'PLANNING'
        : this.phase === 'running'
          ? 'SHIFT LIVE'
          : this.phase === 'won'
            ? 'CLEAR'
            : 'MISSED'
    if (this.phaseText.text !== phaseLabel) this.phaseText.setText(phaseLabel)
    this.phaseText.setColor(
      phaseLabel === 'CLEAR'
        ? '#8fd0b6'
        : phaseLabel === 'MISSED' || phaseLabel === 'OVER BUDGET'
          ? '#e96f53'
          : phaseLabel === 'SHIFT LIVE'
            ? '#e8b253'
            : '#91a09d',
    )

    const g = this.hudGfx
    g.clear()
    const outBar = this.hudBars.out
    const spendBar = this.hudBars.spend
    const barH = L.portrait ? 4 : 5

    const maxStars = this.level.stars[2]
    g.fillStyle(0x1b2a30, 1)
    g.fillRect(outBar.x, outBar.y, outBar.w, barH)
    g.fillStyle(delivered >= this.level.demand ? COLORS.mint : COLORS.amber, 0.92)
    g.fillRect(outBar.x, outBar.y, outBar.w * Math.min(1, delivered / maxStars), barH)
    for (const threshold of this.level.stars) {
      const tx = outBar.x + outBar.w * Math.min(1, threshold / maxStars)
      g.lineStyle(1, threshold === this.level.demand ? COLORS.cream : COLORS.muted, threshold === this.level.demand ? 0.7 : 0.34)
      g.lineBetween(tx, outBar.y - 2, tx, outBar.y + barH + 2)
    }

    g.fillStyle(0x1b2a30, 1)
    g.fillRect(spendBar.x, spendBar.y, spendBar.w, barH)
    g.fillStyle(spent > this.level.budget ? COLORS.coral : COLORS.mint, 0.85)
    g.fillRect(spendBar.x, spendBar.y, spendBar.w * Math.min(1, spent / this.level.budget), barH)
    g.lineStyle(1, COLORS.cream, 0.35)
    g.lineBetween(spendBar.x + spendBar.w, spendBar.y - 2, spendBar.x + spendBar.w, spendBar.y + barH + 2)

    if (this.phase === 'running' && this.shift) {
      const broken = this.shift.snapshot().brokenSlots[0]
      if (broken !== undefined) {
        const xs = slotsForLevel(this.level, L)
        const x = xs[broken]
        if (!this.reducedMotion) {
          const glow = 0.12 + Math.sin(this.time.now * 0.012) * 0.05
          g.fillStyle(COLORS.coral, glow)
          g.fillCircle(x, L.stationTop + L.stationH / 2, L.stationW * 0.62)
        }
      }
    }
  }

  private spawnSmoke(time: number) {
    if (this.reducedMotion || this.phase !== 'running' || !this.shift) return
    this.shift.stations.forEach((station, index) => {
      if (!station.machine || station.broken || station.working === null) return
      if (time < this.nextSmokeAt[index]) return
      this.nextSmokeAt[index] = time + 850 + ((index * 137) % 400)
      const xs = slotsForLevel(this.level, this.layout)
      const x = xs[index] + (index % 2 === 0 ? -8 : 8)
      const y = this.layout.stationTop + 14
      const puff = this.add.circle(x, y, 2, 0xf5efe2, 0.12)
      this.fxLayer.add(puff)
      this.tweens.add({
        targets: puff,
        y: y - 24,
        x: x + (index % 2 === 0 ? -4 : 4),
        alpha: 0,
        scale: 2.4,
        duration: 1000,
        ease: 'Sine.Out',
        onComplete: () => puff.destroy(),
      })
    })
  }

  private animateFeed() {
    if (this.reducedMotion) return
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    const crate = this.add.rectangle(
      L.floor.x + 10,
      L.beltY - 2,
      L.portrait ? 6 : 9,
      L.portrait ? 6 : 9,
      COLORS.amber,
      0.9,
    )
    this.fxLayer.add(crate)
    this.tweens.add({
      targets: crate,
      x: xs[0] - L.stationW / 2 - 10,
      duration: 260,
      ease: 'Sine.Out',
      onComplete: () => crate.destroy(),
    })
  }

  private animateDelivery() {
    if (!this.shift) return
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    const last = xs[this.level.slots - 1]
    const spec = this.plan.slots[this.level.slots - 1].machine
    const color = spec ? MACHINES[spec].color : COLORS.mint
    if (!this.reducedMotion) {
      const crate = this.add.rectangle(
        last + L.stationW / 2,
        L.beltY - 3,
        L.portrait ? 6 : 9,
        L.portrait ? 6 : 9,
        color,
        1,
      )
      this.fxLayer.add(crate)
      this.tweens.add({
        targets: crate,
        x: L.outputX,
        alpha: 0.25,
        scale: 0.5,
        duration: 330,
        ease: 'Cubic.In',
        onComplete: () => crate.destroy(),
      })
      const spark = this.add.circle(L.outputX, L.beltY - 4, 2, COLORS.mint, 0.9)
      this.fxLayer.add(spark)
      this.tweens.add({
        targets: spark,
        y: L.beltY - 18,
        alpha: 0,
        scale: 2,
        duration: 300,
        onComplete: () => spark.destroy(),
      })
    }
    this.outValue.setScale(1.12)
    this.tweens.add({
      targets: this.outValue,
      scale: 1,
      duration: this.reducedMotion ? 0 : 160,
      ease: 'Back.Out',
    })
    this.playDeliver(this.shift.delivered)
  }

  private breakdownFx(event: Extract<ShiftEvent, { type: 'breakdown' }>) {
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    const x = xs[event.slot] ?? L.width / 2
    if (!this.reducedMotion) {
      this.cameras.main.shake(180, 0.006)
      for (let index = 0; index < 9; index += 1) {
        const angle = (index / 9) * Math.PI * 2
        const spark = this.add.circle(x, L.stationTop + 24, 1.8, COLORS.amber, 1)
        this.fxLayer.add(spark)
        this.tweens.add({
          targets: spark,
          x: x + Math.cos(angle) * (18 + (index % 3) * 10),
          y: L.stationTop + 24 + Math.sin(angle) * (14 + (index % 2) * 12),
          alpha: 0,
          duration: 280 + index * 24,
          ease: 'Cubic.Out',
          onComplete: () => spark.destroy(),
        })
      }
    }
    this.playAlarm()
  }

  private repairFx(event: Extract<ShiftEvent, { type: 'rebuild-start' }>) {
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    const x = xs[event.slot] ?? L.width / 2
    const cost = this.add
      .text(x, L.stationTop - 10, `-${formatCash(event.cost)}`, {
        fontFamily: FONT_MONO,
        fontSize: L.portrait ? '8px' : '11px',
        color: '#e96f53',
      })
      .setOrigin(0.5)
      .setDepth(22)
    this.fxLayer.add(cost)
    if (!this.reducedMotion) {
      this.tweens.add({
        targets: cost,
        y: L.stationTop - 34,
        alpha: 0,
        duration: 650,
        ease: 'Cubic.Out',
        onComplete: () => cost.destroy(),
      })
      for (let index = 0; index < 6; index += 1) {
        const spark = this.add.circle(x, L.stationTop + 24, 1.6, COLORS.mint, 1)
        this.fxLayer.add(spark)
        this.tweens.add({
          targets: spark,
          x: x + (index - 2.5) * 9,
          y: L.stationTop + 24 - 10 - (index % 3) * 7,
          alpha: 0,
          duration: 340,
          ease: 'Cubic.Out',
          onComplete: () => spark.destroy(),
        })
      }
    } else {
      this.time.delayedCall(240, () => cost.destroy())
    }
    this.playRepair()
  }

  private finishRepairFx(slot: number) {
    if (this.reducedMotion) return
    const L = this.layout
    const xs = slotsForLevel(this.level, L)
    const x = xs[slot] ?? L.width / 2
    const ring = this.add.circle(x, L.stationTop + L.stationH / 2, 8, COLORS.mint, 0)
    ring.setStrokeStyle(2, COLORS.mint, 0.6)
    this.fxLayer.add(ring)
    this.tweens.add({
      targets: ring,
      scale: 2.2,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.Out',
      onComplete: () => ring.destroy(),
    })
  }

  // ——— result overlay ———

  private buildResultOverlay(result: ShiftResult) {
    this.overlay?.destroy(true)
    const L = this.layout
    const win = result.verdict.passed
    const final = win && this.levelIndex === LEVELS.length - 1
    const width = L.portrait ? 340 : 510
    const height = L.portrait ? 226 : 244
    const cx = L.width / 2
    const cy = L.portrait ? L.floor.y + 152 : L.floor.y + 170

    const container = this.add.container(0, 0).setDepth(30)
    const veil = this.add.rectangle(0, 0, L.width, L.height, 0x050a0d, 0.58).setOrigin(0)
    container.add(veil)

    const plate = this.add.graphics()
    plate.fillStyle(0x0a1418, 0.97)
    plate.fillRoundedRect(cx - width / 2, cy - height / 2, width, height, 10)
    plate.lineStyle(1.5, win ? COLORS.amber : COLORS.coral, 0.7)
    plate.strokeRoundedRect(cx - width / 2, cy - height / 2, width, height, 10)
    plate.fillStyle(win ? COLORS.amber : COLORS.coral, 0.9)
    plate.fillRect(cx - width / 2 + 18, cy - height / 2 + 14, 36, 2)
    container.add(plate)

    const eyebrow = this.add
      .text(cx, cy - height / 2 + 30, `SHIFT 0${this.levelIndex + 1} / 03`, {
        fontFamily: FONT_MONO,
        fontSize: L.portrait ? '7px' : '9px',
        color: '#91a09d',
      })
      .setOrigin(0.5)
    container.add(eyebrow)

    const title = this.add
      .text(cx, cy - height / 2 + (L.portrait ? 54 : 60), final ? 'RUN CLEAR' : win ? 'SHIFT CLEAR' : 'SHORT SHIFT', {
        fontFamily: FONT_DISPLAY,
        fontSize: L.portrait ? '27px' : '36px',
        fontStyle: 'bold',
        color: '#f5efe2',
      })
      .setOrigin(0.5)
    container.add(title)

    const stars = this.add.graphics()
    const starY = cy - (L.portrait ? 14 : 18)
    for (let index = 0; index < 3; index += 1) {
      this.drawStar(stars, cx - (L.portrait ? 52 : 64) + index * (L.portrait ? 52 : 64), starY, L.portrait ? 13 : 16, index < result.verdict.stars)
    }
    container.add(stars)

    const reason = this.add
      .text(cx, cy + (L.portrait ? 28 : 33), result.verdict.reason, {
        fontFamily: FONT_MONO,
        fontSize: L.portrait ? '9px' : '13px',
        color: win ? '#8fd0b6' : '#e96f53',
        align: 'center',
      })
      .setOrigin(0.5)
    container.add(reason)

    const stats = this.add
      .text(
        cx,
        cy + (L.portrait ? 47 : 56),
        `${result.delivered} OUT · ${formatCash(result.spent)} / ${formatCash(this.level.budget)}`,
        {
          fontFamily: FONT_MONO,
          fontSize: L.portrait ? '8px' : '11px',
          color: '#91a09d',
        },
      )
      .setOrigin(0.5)
    container.add(stats)

    const cta = this.add
      .text(
        cx,
        cy + height / 2 - (L.portrait ? 24 : 28),
        win
          ? this.levelIndex === LEVELS.length - 1
            ? 'TAP TO RUN AGAIN'
            : 'TAP FOR NEXT SHIFT'
          : 'TAP TO RETRY',
        {
          fontFamily: FONT_MONO,
          fontSize: L.portrait ? '7px' : '9px',
          color: win ? '#e8b253' : '#e96f53',
        },
      )
      .setOrigin(0.5)
    container.add(cta)

    const hit = this.add.zone(0, 0, L.width, L.height).setOrigin(0).setInteractive({ useHandCursor: true })
    hit.on('pointerdown', () => this.advance())
    container.addAt(hit, 0)

    if (!this.reducedMotion) {
      container.setAlpha(0)
      container.setScale(0.97)
      this.tweens.add({
        targets: container,
        alpha: 1,
        scale: 1,
        duration: 190,
        ease: 'Cubic.Out',
      })
    }
    this.overlay = container
  }

  private drawStar(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    radius: number,
    filled: boolean,
  ) {
    const inner = radius * 0.45
    g.beginPath()
    for (let index = 0; index < 10; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI) / 5
      const length = index % 2 === 0 ? radius : inner
      const px = x + Math.cos(angle) * length
      const py = y + Math.sin(angle) * length
      if (index === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
    if (filled) {
      g.fillStyle(COLORS.amber, 1)
      g.fillPath()
    } else {
      g.lineStyle(1.5, 0x5d6d6c, 0.7)
      g.strokePath()
    }
  }

  // ——— audio ———

  private ensureAudio(): AudioContext | null {
    if (this.muted) return null
    try {
      if (!this.audio) this.audio = new AudioContext()
      if (this.audio.state === 'suspended') void this.audio.resume()
      return this.audio
    } catch {
      return null
    }
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
    delay = 0,
  ) {
    const ctx = this.ensureAudio()
    if (!ctx) return
    const now = ctx.currentTime + delay
    const oscillator = ctx.createOscillator()
    const volume = ctx.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, now)
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration)
    volume.gain.setValueAtTime(0.0001, now)
    volume.gain.exponentialRampToValueAtTime(gain, now + 0.01)
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(volume)
    volume.connect(ctx.destination)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
  }

  private playSelect() {
    this.tone(520, 0.05, 'triangle', 0.018)
  }

  private playPick() {
    this.tone(680, 0.06, 'triangle', 0.025)
  }

  private playTick(frequency: number, gain: number) {
    this.tone(frequency, 0.05, 'square', gain)
  }

  private playPlace() {
    this.tone(150, 0.09, 'square', 0.03, 92)
    this.tone(320, 0.06, 'triangle', 0.018, 240, 0.02)
  }

  private playStart() {
    this.tone(180, 0.3, 'sawtooth', 0.025, 320)
    this.tone(360, 0.2, 'triangle', 0.02, 440, 0.08)
  }

  private playDeliver(total: number) {
    const note = 620 + (total % 4) * 55
    this.tone(note, 0.05, 'triangle', 0.017)
  }

  private playAlarm() {
    this.tone(110, 0.32, 'sawtooth', 0.035, 72)
    this.tone(110, 0.26, 'sawtooth', 0.028, 70, 0.36)
  }

  private playRepair() {
    this.tone(260, 0.08, 'square', 0.022, 520)
    this.tone(640, 0.06, 'triangle', 0.018, 760, 0.06)
  }

  private playEnd(win: boolean) {
    if (win) {
      const notes = [523, 659, 784, 1046]
      notes.forEach((note, index) =>
        this.tone(note, 0.22, 'triangle', 0.028, undefined, index * 0.09),
      )
    } else {
      this.tone(220, 0.5, 'sine', 0.035, 92)
      this.tone(160, 0.45, 'sawtooth', 0.018, 70, 0.08)
    }
  }

  // ——— cleanup ———

  private onShutdown() {
    this.input.off('pointerdown', this.onCanvasPointerDown, this)
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.overlay?.destroy(true)
    this.overlay = null
    this.paletteViews = []
    this.stationZones = []
    this.stationTags = []
  }

  private onDestroy() {
    this.audio?.close()
    this.audio = null
  }
}

// ——— React shell ———

type BestMap = Record<string, number>

function readBest(): BestMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(BEST_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const result: BestMap = {}
    for (const level of LEVELS) {
      const value = (parsed as Record<string, unknown>)[String(level.id)]
      if (typeof value === 'number' && value >= 0 && value <= 3) {
        result[String(level.id)] = Math.round(value)
      }
    }
    return result
  } catch {
    return {}
  }
}

function writeBest(best: BestMap) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(best))
  } catch {
    // Storage can be unavailable in private mode; the game still works.
  }
}

function initialSnapshot(levelIndex: number, plan: Plan): FlowSnapshot {
  const level = LEVELS[levelIndex]
  const cost = planCost(level, plan)
  return {
    levelIndex,
    phase: 'planning',
    plan,
    selectedSlot: 0,
    carriedMachine: null,
    timeLeftMs: level.seconds * 1000,
    delivered: 0,
    spent: cost,
    cost,
    budget: level.budget,
    demand: level.demand,
    stars: 0,
    brokenSlot: null,
    canRepair: false,
    verdict: null,
    result: null,
    canRun: false,
    overBudget: cost > level.budget,
  }
}

function starText(stars: number): string {
  return '★'.repeat(stars).padEnd(3, '☆')
}

export default function FlowFactoryGame() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<FlowScene | null>(null)
  const apiRef = useRef<FlowSceneApi | null>(null)
  const planRef = useRef<Plan>(emptyPlan(LEVELS[0]))
  const mutedRef = useRef(false)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const advanceRef = useRef<(result: ShiftResult) => void>(() => {})

  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [portrait, setPortrait] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia('(max-width: 620px)').matches,
  )
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window === 'undefined'
      ? false
      : window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [muted, setMuted] = useState(false)
  const [best, setBest] = useState<BestMap>(() => readBest())
  const [snapshot, setSnapshot] = useState<FlowSnapshot>(() =>
    initialSnapshot(0, emptyPlan(LEVELS[0])),
  )

  const level = LEVELS[levelIndex]
  const selectedSlot = Math.min(snapshot.selectedSlot, level.slots - 1)
  const selected = snapshot.plan.slots[selectedSlot] ?? { machine: null, buffer: DEFAULT_BUFFER }
  const locked = snapshot.phase !== 'planning'
  const running = snapshot.phase === 'running'
  const ended = snapshot.phase === 'won' || snapshot.phase === 'lost'
  const placed = snapshot.plan.slots.filter((slot) => slot.machine !== null).length
  const missing = level.slots - placed

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(max-width: 620px)')
    const onChange = (event: MediaQueryListEvent) => setPortrait(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!host.current) return
    let cancelled = false
    const scene = new FlowScene(
      levelIndex,
      planRef.current,
      {
        onSnapshot: (next) => {
          if (cancelled) return
          planRef.current = next.plan
          setSnapshot(next)
        },
        onEnd: (result) => {
          if (cancelled || !result.verdict.passed) return
          const key = String(result.levelId)
          setBest((current) => {
            if ((current[key] ?? 0) >= result.verdict.stars) return current
            return { ...current, [key]: result.verdict.stars }
          })
        },
        onAdvance: (result) => {
          if (!cancelled) advanceRef.current(result)
        },
        reducedMotion,
      },
      mutedRef.current,
    )
    sceneRef.current = scene
    apiRef.current = {
      selectSlot: (slot) => scene.selectSlot(slot),
      setBuffer: (slot, value) => scene.setBuffer(slot, value),
      chooseMachine: (machine) => scene.chooseMachine(machine),
      clearSlot: (slot) => scene.clearSlot(slot),
      clearPlan: () => scene.clearPlan(),
      runShift: () => scene.runShift(),
      repair: () => scene.repair(),
      setMuted: (value) => scene.setMuted(value),
    }
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: portrait ? 420 : 960,
      height: portrait ? 520 : 620,
      backgroundColor: '#0a1318',
      scene,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      render: { antialias: true, roundPixels: false },
    })
    return () => {
      cancelled = true
      sceneRef.current = null
      apiRef.current = null
      game.destroy(true)
    }
  }, [levelIndex, round, portrait, reducedMotion])

  useEffect(() => {
    writeBest(best)
  }, [best])

  useEffect(() => {
    if (ended) primaryRef.current?.focus({ preventScroll: true })
  }, [ended])

  function chooseLevel(nextIndex: number) {
    if (nextIndex === levelIndex) return
    const nextPlan = emptyPlan(LEVELS[nextIndex])
    planRef.current = nextPlan
    setLevelIndex(nextIndex)
    setSnapshot(initialSnapshot(nextIndex, nextPlan))
    setRound((value) => value + 1)
  }

  function restartRun() {
    const nextPlan = emptyPlan(LEVELS[0])
    planRef.current = nextPlan
    setLevelIndex(0)
    setSnapshot(initialSnapshot(0, nextPlan))
    setRound((value) => value + 1)
  }

  function retry() {
    setSnapshot((current) => initialSnapshot(levelIndex, current.plan))
    setRound((value) => value + 1)
  }

  function nextLevel() {
    if (levelIndex < LEVELS.length - 1) {
      const nextIndex = levelIndex + 1
      const nextPlan = emptyPlan(LEVELS[nextIndex])
      planRef.current = nextPlan
      setLevelIndex(nextIndex)
      setSnapshot(initialSnapshot(nextIndex, nextPlan))
      setRound((value) => value + 1)
    } else {
      restartRun()
    }
  }

  function handleResultAdvance(result: ShiftResult) {
    if (!result.verdict.passed) {
      retry()
      return
    }
    if (levelIndex < LEVELS.length - 1) {
      nextLevel()
      return
    }
    restartRun()
  }

  useEffect(() => {
    advanceRef.current = handleResultAdvance
  })

  function toggleBuffer(delta: number) {
    if (locked || !apiRef.current) return
    const next = clampBuffer(selected.buffer + delta)
    if (next === selected.buffer) return
    apiRef.current.setBuffer(selectedSlot, next)
  }

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    apiRef.current?.setMuted(next)
  }

  function primaryAction() {
    if (snapshot.phase === 'planning') {
      if (snapshot.canRun) apiRef.current?.runShift()
      return
    }
    if (snapshot.result) handleResultAdvance(snapshot.result)
  }

  const primaryLabel =
    snapshot.phase === 'planning'
      ? 'Run shift'
      : snapshot.phase === 'running'
        ? 'Shift live'
        : snapshot.phase === 'won'
          ? levelIndex === LEVELS.length - 1
            ? 'Run again'
            : 'Next shift'
          : 'Retry shift'

  const primaryHint =
    snapshot.phase === 'planning'
      ? missing > 0
        ? `Fill ${missing} more ${missing === 1 ? 'slot' : 'slots'}`
        : snapshot.overBudget
          ? `Over by ${formatCash(snapshot.cost - level.budget)}`
          : '60 seconds'
      : snapshot.phase === 'running'
        ? 'The line is moving'
        : snapshot.phase === 'won'
          ? `${snapshot.stars} of 3 stars`
          : 'One phrase says why'

  const repairOverBudget =
    snapshot.spent + level.repairCost > level.budget && snapshot.brokenSlot !== null

  const stateLabel =
    snapshot.phase === 'planning'
      ? snapshot.overBudget
        ? 'OVER BUDGET'
        : 'PLANNING'
      : snapshot.phase === 'running'
        ? 'RUNNING'
        : snapshot.phase === 'won'
          ? 'CLEAR'
          : 'MISSED'

  const announcement = useMemo(() => {
    if (snapshot.phase === 'planning') {
      return `Shift ${levelIndex + 1}, ${level.name}. Demand ${level.demand}, budget ${formatCash(level.budget)}. ${placed} of ${level.slots} slots filled. Selected slot ${selectedSlot + 1}, buffer ${selected.buffer}. Choose a machine, then a slot.`
    }
    if (snapshot.phase === 'running') {
      const quarter = Math.max(1, Math.ceil(level.demand / 4))
      const milestone = Math.floor(snapshot.delivered / quarter) * quarter
      if (snapshot.brokenSlot !== null) {
        return `Slot ${snapshot.brokenSlot + 1} stopped. Repair costs ${formatCash(level.repairCost)}; press F or use the repair button, or wait.`
      }
      return `Shift running. ${milestone} delivered of ${level.demand}.`
    }
    const verdict = snapshot.verdict
    if (!verdict) return 'Shift complete.'
    return `Shift ${levelIndex + 1} ${verdict.passed ? 'cleared' : 'missed'}. ${verdict.reason} ${snapshot.delivered} delivered, ${formatCash(snapshot.spent)} spent of ${formatCash(level.budget)}. ${verdict.stars} of 3 stars. ${verdict.passed ? (levelIndex === LEVELS.length - 1 ? 'Press Space or Run again.' : 'Press Space or Next shift.') : 'Press Space or Retry shift.'}`
  }, [
    snapshot.phase,
    snapshot.delivered,
    snapshot.brokenSlot,
    snapshot.spent,
    snapshot.verdict,
    levelIndex,
    level,
    placed,
    selectedSlot,
    selected.buffer,
  ])

  return (
    <main className="ff-shell">
      <header className="ff-head">
        <a href="#/" className="ff-back">
          ← Flow Factory
        </a>
        <div className="ff-brand">
          <span className="ff-mark" aria-hidden="true">
            FF
          </span>
          <span>
            <h1>FLOW FACTORY</h1>
            <small>three shifts · 60 seconds</small>
          </span>
        </div>
        <nav className="ff-levels" aria-label="Shifts">
          {LEVELS.map((item, index) => {
            const stars = best[String(item.id)] ?? 0
            return (
              <button
                key={item.id}
                type="button"
                className={index === levelIndex ? 'is-active' : ''}
                aria-pressed={index === levelIndex}
                onClick={() => chooseLevel(index)}
              >
                <span>0{index + 1}</span>
                <small>{item.name}</small>
                <b aria-hidden="true">{starText(stars)}</b>
                <span className="visually-hidden">
                  {stars > 0 ? `${stars} of 3 stars.` : 'Not cleared.'}
                </span>
              </button>
            )
          })}
        </nav>
      </header>

      <section
        className="ff-stage"
        ref={host}
        aria-label="Flow Factory conveyor"
        aria-describedby="ff-help"
      >
        <p id="ff-help" className="visually-hidden">
          A conveyor line with {level.slots} slots. Drag a machine card from the dock onto a slot,
          or press a number from 1 to 5 to pick a machine, then a slot letter A to D. Set the
          buffer of the selected slot with the minus and plus buttons or the up and down arrow
          keys. A larger buffer costs money and keeps the line moving when a machine stops. Press
          Run shift to start the 60 second shift. When a machine breaks, press F or use the repair
          button to send a mechanic, or wait for the automatic rebuild. Hit the demand without
          spending past the budget.
        </p>
      </section>

      <section className="ff-console" aria-label="Shift controls">
        <div className="ff-briefline">
          <p className="ff-brief">{level.brief}</p>
          <div className="ff-readout" aria-label="Shift status">
            <span>
              <b>{snapshot.delivered}</b> / {level.demand} out
            </span>
            <span className={snapshot.spent > level.budget ? 'is-over' : ''}>
              <b>{formatCash(snapshot.spent)}</b> / {formatCash(level.budget)}
            </span>
            <span>
              <b>{formatClock(snapshot.timeLeftMs)}</b> left
            </span>
            <em className={`ff-state is-${snapshot.phase}`}>{stateLabel}</em>
          </div>
        </div>

        <div className="ff-tools" role="group" aria-label="Machine dock">
          {level.palette.map((machine, index) => {
            const spec = MACHINES[machine]
            const active = snapshot.carriedMachine === machine
            return (
              <button
                key={machine}
                type="button"
                className={`ff-tool ${active ? 'is-carried' : ''}`}
                style={{ '--tool-color': spec.ink } as CSSProperties}
                aria-pressed={active}
                aria-keyshortcuts={String(index + 1)}
                title={`${spec.name} · ${cycleLabel(machine)} cycle · ${formatCash(spec.cost)} · ${spec.note}`}
                disabled={locked}
                onClick={() => apiRef.current?.chooseMachine(machine)}
              >
                <span className="ff-tool-key" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="ff-tool-top">
                  <b>{spec.code}</b>
                  <small>{cycleLabel(machine)}</small>
                </span>
                <span className="ff-tool-name">{spec.name}</span>
                <span className="ff-tool-cost">{formatCash(spec.cost)}</span>
              </button>
            )
          })}
        </div>

        <div className="ff-slotline">
          <span className="ff-slot-label">LINE</span>
          <div className="ff-slots" role="group" aria-label="Line slots">
            {snapshot.plan.slots.map((slot, index) => {
              const machine = slot.machine
              return (
                <button
                  key={index}
                  type="button"
                  className={`ff-slot ${index === selectedSlot ? 'is-selected' : ''} ${machine ? 'is-filled' : ''}`}
                  aria-pressed={index === selectedSlot}
                  aria-keyshortcuts={['A', 'S', 'D', 'F'][index]}
                  disabled={locked}
                  onClick={() => apiRef.current?.selectSlot(index)}
                >
                  <span>0{index + 1}</span>
                  <small>{machine ? MACHINES[machine].code : '—'}</small>
                  <span className="visually-hidden">
                    Slot {index + 1}, {machine ? machineName(machine) : 'empty'}. Select.
                  </span>
                </button>
              )
            })}
          </div>
          {selected.machine && !locked ? (
            <button
              type="button"
              className="ff-clear"
              onClick={() => apiRef.current?.clearSlot(selectedSlot)}
              aria-label={`Clear slot ${selectedSlot + 1}`}
            >
              Clear
            </button>
          ) : null}
        </div>

        <div className={`ff-buffer ${locked ? 'is-locked' : ''}`}>
          <span className="ff-buffer-label">
            BUF <b>{selected.buffer}</b>/{MAX_BUFFER}
          </span>
          <div className="ff-stepper">
            <button
              type="button"
              aria-label="Smaller buffer"
              disabled={locked || selected.buffer <= MIN_BUFFER}
              onClick={() => toggleBuffer(-1)}
            >
              −
            </button>
            <output aria-live="off">{selected.buffer}</output>
            <button
              type="button"
              aria-label="Larger buffer"
              disabled={locked || selected.buffer >= MAX_BUFFER}
              onClick={() => toggleBuffer(1)}
            >
              +
            </button>
          </div>
          <small className="ff-buffer-cost">
            {selected.buffer > DEFAULT_BUFFER
              ? `+${formatCash((selected.buffer - DEFAULT_BUFFER) * level.bufferCost)}`
              : 'base'}
          </small>
        </div>

        <div className="ff-actions">
          {running && snapshot.brokenSlot !== null ? (
            <button
              type="button"
              className={`ff-repair ${repairOverBudget ? 'is-over' : ''}`}
              disabled={!snapshot.canRepair}
              aria-keyshortcuts="F"
              onClick={() => apiRef.current?.repair()}
              title={
                repairOverBudget
                  ? 'This repair pushes the shift over budget.'
                  : 'Shorten the stoppage'
              }
            >
              Fix · {formatCash(level.repairCost)}
              {repairOverBudget ? <small>over budget</small> : null}
            </button>
          ) : null}
          <button
            ref={primaryRef}
            type="button"
            className="ff-run"
            disabled={snapshot.phase === 'running' || (snapshot.phase === 'planning' && !snapshot.canRun)}
            aria-keyshortcuts="Space"
            onClick={primaryAction}
          >
            <span>{primaryLabel}</span>
            <small>{primaryHint}</small>
          </button>
          <button type="button" className="ff-ghost" onClick={toggleMute} aria-pressed={!muted}>
            {muted ? 'Sound off' : 'Sound on'}
          </button>
          {!locked && placed > 0 ? (
            <button type="button" className="ff-ghost" onClick={() => apiRef.current?.clearPlan()}>
              Reset
            </button>
          ) : null}
        </div>

        {ended && snapshot.verdict ? (
          <p className={`ff-result ${snapshot.verdict.passed ? 'is-good' : 'is-bad'}`}>
            <b>{snapshot.verdict.reason}</b>
            <span>
              {snapshot.delivered} out · {formatCash(snapshot.spent)} / {formatCash(level.budget)}
            </span>
          </p>
        ) : null}
        {snapshot.phase === 'lost' ? <p className="ff-hint">{level.hint}</p> : null}
        {snapshot.phase === 'planning' && snapshot.carriedMachine ? (
          <p className="ff-hint">
            Placing <b>{MACHINES[snapshot.carriedMachine].name}</b>. Choose a slot, or press Escape
            to put it back.
          </p>
        ) : null}
      </section>

      <p className="ff-keys">
        1–5 machine · A–D slot · ↑↓ buffer · Space run · F fix · R retry
      </p>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </main>
  )
}

/**
 * Civic Stack — "Night Shift" arcade prototype.
 *
 * React owns the shell, the accessible control deck and drag cards. Phaser owns
 * the city map, the day clock, queues, citizens and the result overlay. The
 * rules are pure and live in `civic-stack-game.ts`; this file is intentionally
 * not routed yet.
 */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import Phaser from 'phaser'
import './civic-stack-game.css'
import {
  CITY,
  DISTRICT_BY_ID,
  LEVELS,
  LINK_COST,
  ROUND_SECONDS,
  SERVICES,
  SERVICE_KINDS,
  TICKS,
  activeEvent,
  clamp,
  clonePlan,
  demandEntries,
  demandColor,
  districtDemand,
  emptyPlan,
  formatClock,
  levelFor,
  linkExists,
  nodeAt,
  paletteLimit,
  placeNode,
  planCost,
  removeNode,
  routeFor,
  simulate,
  toggleLink,
  usedCount,
  type DistrictId,
  type LevelDef,
  type Plan,
  type ServiceKind,
  type Simulation,
  type TickSnapshot,
} from './civic-stack-game'

type Phase = 'build' | 'running' | 'result' | 'complete'
type Tool = ServiceKind | 'link' | null
type Point = { x: number; y: number }
type Rect = Point & { w: number; h: number }

type CivicSnapshot = {
  levelIndex: number
  phase: Phase
  timeLeftMs: number
  tool: Tool
  cost: number
  budget: number
  counts: Record<ServiceKind, number>
  limits: Record<ServiceKind, number>
  links: number
  nodes: number
  stars: number
  totalStars: number
  totalScore: number
  starsByLevel: number[]
  result: {
    passed: boolean
    stars: number
    score: number
    coverage: number
    latencyMs: number
    reason: string
    cost: number
    budget: number
    demand: number
    served: number
    dropped: number
    peakQueue: number
  } | null
  live: { coverage: number; latencyMs: number; queue: number } | null
  canUndo: boolean
  muted: boolean
  focused: DistrictId
  levelName: string
  levelHint: string
  complete: boolean
}

type SceneCallbacks = {
  onState: (snapshot: CivicSnapshot) => void
  reducedMotion: boolean
}

type SceneData = {
  levelIndex?: number
  starsByLevel?: number[]
  runScore?: number
}

type DistrictView = {
  id: DistrictId
  rect: Rect
  container: Phaser.GameObjects.Container
  focus: Phaser.GameObjects.Graphics
  dark: Phaser.GameObjects.Graphics
  darkLabel: Phaser.GameObjects.Text
  windows: Phaser.GameObjects.Rectangle[]
  nodeContainer: Phaser.GameObjects.Container | null
  queueText: Phaser.GameObjects.Text | null
  queueBars: Phaser.GameObjects.Graphics | null
}

type CitizenDot = {
  object: Phaser.GameObjects.Arc
  points: Point[]
  lengths: number[]
  totalLength: number
  distance: number
  speed: number
  slow: boolean
}

const COLORS = {
  bg: 0x061214,
  bgSoft: 0x081b1d,
  panel: 0x0b2023,
  panelLight: 0x102a2d,
  cream: 0xf2ead9,
  muted: 0x7f938f,
  dim: 0x6f837f,
  line: 0x29484b,
  road: 0x133438,
  teal: 0x59b8a8,
  tealSoft: 0x8fd0c2,
  gold: 0xd6a04c,
  amber: 0xe0b15a,
  coral: 0xe06b52,
  coralSoft: 0xee9a82,
  green: 0x7fc9b8,
  paper: 0xf2ead9,
  ink: 0x071416,
}

const MONO = "'Cascadia Mono', 'IBM Plex Mono', Consolas, monospace"
const SERIF = "Georgia, 'Times New Roman', serif"
const SANS = "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"

function cssColor(value: number, alpha = 1): string {
  const hex = value.toString(16).padStart(6, '0')
  if (alpha >= 1) return `#${hex}`
  return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(
    hex.slice(4, 6),
    16,
  )}, ${alpha})`
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function curvePoints(a: Point, b: Point): Point[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const control = { x: (a.x + b.x) / 2 - dy * 0.14, y: (a.y + b.y) / 2 + dx * 0.14 }
  const points: Point[] = []
  for (let index = 0; index <= 16; index += 1) {
    const t = index / 16
    const inverse = 1 - t
    points.push({
      x: inverse * inverse * a.x + 2 * inverse * t * control.x + t * t * b.x,
      y: inverse * inverse * a.y + 2 * inverse * t * control.y + t * t * b.y,
    })
  }
  return points
}

function edgePoint(rect: Rect, toward: Point): Point {
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const dx = toward.x - cx
  const dy = toward.y - cy
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { x: cx, y: cy }
  const inset = Math.min(9, rect.w * 0.08, rect.h * 0.1)
  const halfW = Math.max(1, rect.w / 2 - inset)
  const halfH = Math.max(1, rect.h / 2 - inset)
  const scale = Math.min(
    Math.abs(dx) > 0.01 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY,
    Math.abs(dy) > 0.01 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY,
  )
  return { x: cx + dx * scale, y: cy + dy * scale }
}

function pathLengths(points: Point[]): { lengths: number[]; total: number } {
  const lengths: number[] = []
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index].x - points[index - 1].x
    const dy = points[index].y - points[index - 1].y
    const length = Math.sqrt(dx * dx + dy * dy)
    lengths.push(length)
    total += length
  }
  return { lengths, total }
}

function pointOnPath(points: Point[], lengths: number[], total: number, ratio: number): Point {
  if (points.length === 0) return { x: 0, y: 0 }
  if (points.length === 1 || total <= 0) return points[0]
  let remaining = clamp(ratio, 0, 1) * total
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index] || index === lengths.length - 1) {
      const t = clamp(remaining / Math.max(0.001, lengths[index]), 0, 1)
      return {
        x: lerp(points[index].x, points[index + 1].x, t),
        y: lerp(points[index].y, points[index + 1].y, t),
      }
    }
    remaining -= lengths[index]
  }
  return points[points.length - 1]
}

function drawServiceIcon(
  graphics: Phaser.GameObjects.Graphics,
  icon: ServiceSpecIcon,
  size: number,
  color: number,
) {
  const half = size / 2
  graphics.lineStyle(Math.max(1.3, size * 0.11), color, 1)
  if (icon === 'key') {
    graphics.strokeCircle(-half * 0.26, 0, half * 0.3)
    graphics.lineBetween(-half * 0.02, 0, half * 0.56, 0)
    graphics.lineBetween(half * 0.34, 0, half * 0.34, half * 0.28)
    graphics.lineBetween(half * 0.56, 0, half * 0.56, half * 0.2)
    return
  }
  if (icon === 'card') {
    graphics.strokeRoundedRect(-half * 0.6, -half * 0.38, size * 0.6, size * 0.76, 2)
    graphics.lineBetween(-half * 0.48, -half * 0.08, half * 0.48, -half * 0.08)
    graphics.lineBetween(-half * 0.42, half * 0.18, -half * 0.06, half * 0.18)
    return
  }
  graphics.lineBetween(-half * 0.55, 0, half * 0.55, 0)
  graphics.lineBetween(0, -half * 0.55, 0, half * 0.55)
}

type ServiceSpecIcon = 'key' | 'card' | 'cross'

function textStyle(
  size: number,
  color: number | string,
  family: 'mono' | 'serif' | 'sans' = 'mono',
  weight: 'normal' | 'bold' = 'normal',
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: family === 'serif' ? SERIF : family === 'sans' ? SANS : MONO,
    fontSize: `${size}px`,
    color: typeof color === 'number' ? cssColor(color) : color,
    fontStyle: weight,
  }
}

function emptySnapshot(levelIndex: number): CivicSnapshot {
  const level = levelFor(levelIndex)
  const counts: Record<ServiceKind, number> = { identity: 0, payments: 0, health: 0 }
  const limits: Record<ServiceKind, number> = { identity: 0, payments: 0, health: 0 }
  for (const entry of level.palette) limits[entry.kind] = entry.limit
  return {
    levelIndex,
    phase: 'build',
    timeLeftMs: ROUND_SECONDS * 1000,
    tool: null,
    cost: 0,
    budget: level.budget,
    counts,
    limits,
    links: 0,
    nodes: 0,
    stars: 0,
    totalStars: 0,
    totalScore: 0,
    starsByLevel: [0, 0, 0],
    result: null,
    live: null,
    canUndo: false,
    muted: false,
    focused: 'center',
    levelName: level.name,
    levelHint: level.hint,
    complete: false,
  }
}

class CivicScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reduced: boolean
  private readonly startLevel: number

  private levelIndex = 0
  private level: LevelDef = LEVELS[0]
  private plan: Plan = emptyPlan()
  private undoStack: Plan[] = []
  private starsByLevel: number[] = [0, 0, 0]
  private runScore = 0

  private phase: Phase = 'build'
  private buildStartedAt = 0
  private timeLeftMs = ROUND_SECONDS * 1000
  private lastSecond = ROUND_SECONDS
  private tool: Tool = null
  private focused: DistrictId = 'center'
  private hovered: DistrictId | null = null
  private dragHover: DistrictId | null = null
  private linkStart: DistrictId | null = null
  private pointer: Point = { x: 0, y: 0 }
  private muted = false
  private audio: AudioContext | null = null

  private runTick = 0
  private runStartedAt = 0
  private finishAt = 0
  private simulation: Simulation | null = null
  private result: Simulation | null = null
  private resizeTimer?: Phaser.Time.TimerEvent
  private noticeTimer?: Phaser.Time.TimerEvent
  private liveServed = 0
  private liveDemand = 0
  private liveLatencyWeighted = 0
  private liveQueue = 0
  private darkDistrict: DistrictId | null = null
  private lastEventLabel = ''
  private justPlaced: DistrictId | null = null
  private dots: CitizenDot[] = []

  private L!: Layout
  private views = new Map<DistrictId, DistrictView>()
  private overlay: Phaser.GameObjects.Container | null = null
  private bgGfx!: Phaser.GameObjects.Graphics
  private roadsGfx!: Phaser.GameObjects.Graphics
  private linksGfx!: Phaser.GameObjects.Graphics
  private portsGfx!: Phaser.GameObjects.Graphics
  private previewGfx!: Phaser.GameObjects.Graphics
  private goalGfx!: Phaser.GameObjects.Graphics
  private districtLayer!: Phaser.GameObjects.Container

  private levelText!: Phaser.GameObjects.Text
  private nameText!: Phaser.GameObjects.Text
  private runStarsText!: Phaser.GameObjects.Text
  private timerText!: Phaser.GameObjects.Text
  private coverLabel!: Phaser.GameObjects.Text
  private coverValue!: Phaser.GameObjects.Text
  private latLabel!: Phaser.GameObjects.Text
  private latValue!: Phaser.GameObjects.Text
  private budgetLabel!: Phaser.GameObjects.Text
  private budgetValue!: Phaser.GameObjects.Text
  private eventText!: Phaser.GameObjects.Text
  private toastText!: Phaser.GameObjects.Text
  private notice = ''

  constructor(callbacks: SceneCallbacks, startLevel: number) {
    super('civic-stack')
    this.callbacks = callbacks
    this.reduced = callbacks.reducedMotion
    this.startLevel = clamp(Math.round(startLevel), 0, LEVELS.length - 1)
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = clamp(Math.round(payload.levelIndex ?? this.startLevel), 0, LEVELS.length - 1)
    this.starsByLevel = payload.starsByLevel?.slice(0, LEVELS.length) ?? [0, 0, 0]
    while (this.starsByLevel.length < LEVELS.length) this.starsByLevel.push(0)
    this.runScore = Math.max(0, payload.runScore ?? 0)
  }

  create() {
    this.level = levelFor(this.levelIndex)
    this.plan = emptyPlan()
    this.undoStack = []
    this.phase = 'build'
    this.buildStartedAt = performance.now()
    this.timeLeftMs = ROUND_SECONDS * 1000
    this.lastSecond = ROUND_SECONDS
    this.tool = null
    this.focused = 'center'
    this.hovered = null
    this.dragHover = null
    this.linkStart = null
    this.runTick = 0
    this.runStartedAt = 0
    this.finishAt = 0
    this.simulation = null
    this.result = null
    this.liveServed = 0
    this.liveDemand = 0
    this.liveLatencyWeighted = 0
    this.liveQueue = 0
    this.darkDistrict = null
    this.lastEventLabel = ''
    this.justPlaced = null
    this.notice = ''
    this.resizeTimer = undefined
    this.noticeTimer = undefined
    this.dots = []
    this.overlay = null

    this.input.topOnly = true
    this.bindInput()
    this.rebuild()
    if (!this.reduced) this.cameras.main.fadeIn(260, 6, 18, 20)
    this.report()
  }

  update(_time: number, delta: number) {
    const step = Math.min(delta, 100)
    if (this.phase === 'build') {
      this.timeLeftMs = Math.max(0, ROUND_SECONDS * 1000 - (performance.now() - this.buildStartedAt))
      const second = Math.ceil(this.timeLeftMs / 1000)
      if (second !== this.lastSecond) {
        this.lastSecond = second
        this.paintHud()
        this.report()
      }
      if (this.timeLeftMs <= 0) this.runDay(this.plan.nodes.length === 0)
      return
    }
    if (this.phase === 'running' && this.simulation) {
      const tickDuration = this.reduced ? 130 : 390
      const elapsed = Math.max(0, performance.now() - this.runStartedAt)
      const target = Math.min(TICKS, Math.floor(elapsed / tickDuration))
      while (this.runTick < target) {
        this.runTick += 1
        this.applyTick(this.runTick)
      }
      if (this.runTick >= TICKS) {
        if (this.finishAt === 0) this.finishAt = performance.now() + (this.reduced ? 120 : 600)
        if (performance.now() >= this.finishAt) this.finishSimulation()
      }
    }
    this.updateDots(step)
  }

  // ---------------------------------------------------------------------------
  // Public API used by the React shell.
  // ---------------------------------------------------------------------------

  armService(kind: ServiceKind) {
    if (this.phase !== 'build') return
    if (usedCount(this.plan, kind) >= paletteLimit(this.level, kind)) {
      this.say(`No ${SERVICES[kind].label.toLowerCase()} units left.`)
      this.play('block')
      return
    }
    this.tool = this.tool === kind ? null : kind
    this.linkStart = null
    this.justPlaced = null
    this.play('pick')
    this.rebuild()
    this.report()
  }

  toggleLinkTool() {
    if (this.phase !== 'build') return
    this.tool = this.tool === 'link' ? null : 'link'
    this.linkStart = null
    this.play('pick')
    this.rebuild()
    this.report()
  }

  undo() {
    if (this.phase !== 'build') return
    const previous = this.undoStack.pop()
    if (!previous) {
      this.say('Nothing to undo.')
      return
    }
    this.plan = previous
    this.linkStart = null
    this.tool = this.tool === 'link' ? null : this.tool
    this.play('pick')
    this.rebuild()
    this.report()
  }

  runDay(force = false) {
    if (this.phase !== 'build') return
    if (this.plan.nodes.length === 0 && !force) {
      this.say('Place a service first.')
      this.play('block')
      return
    }
    this.tool = null
    this.linkStart = null
    this.hovered = null
    this.dragHover = null
    this.phase = 'running'
    this.simulation = simulate(this.level, this.plan)
    this.runTick = 0
    this.runStartedAt = performance.now()
    this.finishAt = 0
    this.result = null
    this.liveServed = 0
    this.liveDemand = 0
    this.liveLatencyWeighted = 0
    this.liveQueue = 0
    this.darkDistrict = null
    this.lastEventLabel = ''
    this.clearDots()
    this.play('run')
    this.rebuild()
    this.report()
  }

  advance() {
    if (this.phase === 'build' || this.phase === 'running') return
    if (this.phase === 'complete') {
      this.restart({ levelIndex: 0, starsByLevel: [0, 0, 0], runScore: 0 })
      return
    }
    if (!this.result) return
    if (!this.result.passed) {
      this.restart({
        levelIndex: this.levelIndex,
        starsByLevel: [...this.starsByLevel],
        runScore: this.runScore,
      })
      return
    }
    if (this.levelIndex < LEVELS.length - 1) {
      this.restart({
        levelIndex: this.levelIndex + 1,
        starsByLevel: [...this.starsByLevel],
        runScore: this.runScore,
      })
      return
    }
    this.restart({ levelIndex: 0, starsByLevel: [0, 0, 0], runScore: 0 })
  }

  restartLevel() {
    if (this.phase === 'running') return
    this.restart({
      levelIndex: this.levelIndex,
      starsByLevel: [...this.starsByLevel],
      runScore: this.runScore,
    })
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) this.audio?.suspend()
    else void this.audio?.resume()
    this.report()
  }

  toggleMuted() {
    this.setMuted(!this.muted)
  }

  dragOver(x: number, y: number) {
    if (this.phase !== 'build') return
    this.pointer = { x, y }
    const district = this.districtAtPoint(x, y)
    if (this.dragHover !== district) {
      this.dragHover = district
      this.hovered = district
      this.paintAllDistricts()
    }
  }

  cancelDrag() {
    this.dragHover = null
    this.hovered = null
    this.paintAllDistricts()
  }

  dropAt(x: number, y: number, kind: ServiceKind) {
    if (this.phase !== 'build') return
    const district = this.districtAtPoint(x, y)
    this.dragHover = null
    this.hovered = null
    if (!district) {
      this.say('Drop a service on a district.')
      this.play('block')
      this.paintAllDistricts()
      return
    }
    this.place(kind, district)
  }

  // ---------------------------------------------------------------------------
  // Scene construction.
  // ---------------------------------------------------------------------------

  private bindInput() {
    this.input.on('pointermove', this.onPointerMove, this)
    this.input.on('pointerup', this.onPointerUp, this)
    this.input.on('pointerdown', this.onPointerDown, this)
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.scale.on('resize', this.onResize, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)
  }

  private onShutdown() {
    this.input.off('pointermove', this.onPointerMove, this)
    this.input.off('pointerup', this.onPointerUp, this)
    this.input.off('pointerdown', this.onPointerDown, this)
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.scale.off('resize', this.onResize, this)
    this.resizeTimer?.remove(false)
    this.noticeTimer?.remove(false)
    this.clearDots()
    this.overlay?.destroy(true)
    this.overlay = null
  }

  private onDestroy() {
    this.audio?.close()
    this.audio = null
  }

  private onResize = () => {
    this.resizeTimer?.remove(false)
    this.resizeTimer = this.time.delayedCall(70, () => {
      this.rebuild()
    })
  }

  private rebuild() {
    this.tweens.killAll()
    this.overlay?.destroy(true)
    this.overlay = null
    this.clearDots()
    this.views.clear()
    this.children.removeAll(true)
    this.L = this.layout()

    this.bgGfx = this.add.graphics().setDepth(0)
    this.drawBackdrop()
    this.roadsGfx = this.add.graphics().setDepth(1)
    this.linksGfx = this.add.graphics().setDepth(2)
    this.previewGfx = this.add.graphics().setDepth(2.5)
    this.districtLayer = this.add.container(0, 0).setDepth(3)
    this.portsGfx = this.add.graphics().setDepth(4)
    this.goalGfx = this.add.graphics().setDepth(8)

    this.drawRoads()
    this.buildDistricts()
    this.paintLinks()
    this.buildHud()
    this.paintHud()
    this.paintAllDistricts()

    if (this.phase === 'running' && this.simulation && this.runTick > 0) {
      const tick = this.simulation.ticks[this.runTick - 1]
      this.updateNodeQueues(tick)
      this.darkDistrict = tick.dark
      this.paintAllDistricts()
      this.paintHud()
    }
    if ((this.phase === 'result' || this.phase === 'complete') && this.result) {
      this.showOverlay(this.result, false)
    }
  }

  private layout(): Layout {
    const w = Math.max(320, Math.round(this.scale.width || 390))
    const h = Math.max(420, Math.round(this.scale.height || 560))
    const compact = w < 560
    const pad = compact ? 10 : 16
    const hudH = compact ? 84 : 90
    const map: Rect = {
      x: pad,
      y: hudH,
      w: w - pad * 2,
      h: h - hudH - pad,
    }
    return { w, h, compact, pad, hudH, map }
  }

  private rectFor(id: DistrictId): Rect {
    const geometry = DISTRICT_BY_ID[id]
    return {
      x: this.L.map.x + geometry.x * this.L.map.w,
      y: this.L.map.y + geometry.y * this.L.map.h,
      w: geometry.w * this.L.map.w,
      h: geometry.h * this.L.map.h,
    }
  }

  private districtCenter(id: DistrictId): Point {
    const rect = this.rectFor(id)
    return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
  }

  private districtAtPoint(x: number, y: number): DistrictId | null {
    for (const district of CITY) {
      const rect = this.rectFor(district.id)
      if (x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h) {
        return district.id
      }
    }
    return null
  }

  // ---------------------------------------------------------------------------
  // Map art.
  // ---------------------------------------------------------------------------

  private drawBackdrop() {
    const { w, h, map } = this.L
    const g = this.bgGfx
    g.fillStyle(COLORS.bg, 1)
    g.fillRect(0, 0, w, h)

    g.fillStyle(COLORS.bgSoft, 1)
    g.fillRoundedRect(map.x, map.y, map.w, map.h, 10)
    g.lineStyle(1, COLORS.line, 0.9)
    g.strokeRoundedRect(map.x, map.y, map.w, map.h, 10)

    g.lineStyle(1, 0x254246, 0.35)
    const grid = this.L.compact ? 24 : 34
    for (let x = map.x + grid; x < map.x + map.w; x += grid) {
      g.lineBetween(x, map.y + 1, x, map.y + map.h - 1)
    }
    for (let y = map.y + grid; y < map.y + map.h; y += grid) {
      g.lineBetween(map.x + 1, y, map.x + map.w - 1, y)
    }

    // River: a broad, quiet band behind the districts.
    const riverPoints: Point[] = []
    const originX = map.x + map.w * 0.315
    for (let index = 0; index <= 20; index += 1) {
      const t = index / 20
      riverPoints.push({
        x: originX + Math.sin(t * Math.PI * 2.4 + 0.4) * map.w * 0.022,
        y: map.y + t * map.h,
      })
    }
    g.lineStyle(this.L.compact ? 18 : 24, 0x14414a, 0.62)
    g.beginPath()
    riverPoints.forEach((point, index) => {
      if (index === 0) g.moveTo(point.x, point.y)
      else g.lineTo(point.x, point.y)
    })
    g.strokePath()
    g.lineStyle(1.5, 0x3d7c84, 0.46)
    g.beginPath()
    riverPoints.forEach((point, index) => {
      if (index === 0) g.moveTo(point.x, point.y)
      else g.lineTo(point.x, point.y)
    })
    g.strokePath()

    // Two small bridges.
    for (const t of [0.42, 0.72]) {
      const point = riverPoints[Math.round(t * (riverPoints.length - 1))]
      g.lineStyle(4, 0x203e40, 0.95)
      g.lineBetween(point.x - 18, point.y, point.x + 18, point.y)
      g.lineStyle(1, 0x7b8f82, 0.38)
      g.lineBetween(point.x - 22, point.y - 1, point.x + 22, point.y - 1)
    }

    // Map frame ticks and a compass.
    const northX = map.x + map.w - 18
    const northY = map.y + 18
    g.lineStyle(1.3, COLORS.muted, 0.55)
    g.lineBetween(northX, northY + 7, northX, northY - 7)
    g.lineBetween(northX, northY - 7, northX - 3, northY - 2)
    g.lineBetween(northX, northY - 7, northX + 3, northY - 2)
    g.lineStyle(1, COLORS.muted, 0.4)
    g.lineBetween(map.x + 12, map.y + map.h - 14, map.x + 64, map.y + map.h - 14)
    g.lineBetween(map.x + 12, map.y + map.h - 18, map.x + 12, map.y + map.h - 10)
    g.lineBetween(map.x + 38, map.y + map.h - 18, map.x + 38, map.y + map.h - 10)
    g.lineBetween(map.x + 64, map.y + map.h - 18, map.x + 64, map.y + map.h - 10)

    const micro = { fontFamily: MONO, fontSize: this.L.compact ? '5.5px' : '7px', color: '#5b716e' }
    this.add.text(northX - 3, northY + 10, 'N', micro).setOrigin(0.5).setResolution(2).setDepth(0)
    this.add
      .text(map.x + 12, map.y + map.h - 22, '1 KM', micro)
      .setResolution(2)
      .setDepth(0)
    this.add
      .text(map.x + 10, map.y + 10, 'RYABINOVSK / NIGHT MAP', {
        ...micro,
        color: '#405855',
      })
      .setResolution(2)
      .setDepth(0)

    // A few park clusters in the gaps.
    for (const [fx, fy] of [
      [0.33, 0.24],
      [0.335, 0.51],
      [0.64, 0.39],
      [0.12, 0.95],
      [0.55, 0.86],
    ]) {
      const x = map.x + map.w * fx
      const y = map.y + map.h * fy
      g.fillStyle(0x1d4a42, 0.65)
      g.fillCircle(x, y, 3.4)
      g.fillCircle(x + 5, y + 2, 2.5)
      g.fillCircle(x - 4, y + 2.6, 2.3)
    }
  }

  private drawRoads() {
    const g = this.roadsGfx
    const pairs: Array<[DistrictId, DistrictId]> = [
      ['north', 'center'],
      ['north', 'station'],
      ['center', 'station'],
      ['center', 'river'],
      ['center', 'industry'],
      ['center', 'port'],
      ['station', 'port'],
      ['river', 'industry'],
      ['industry', 'port'],
    ]
    for (const [a, b] of pairs) {
      const start = this.districtCenter(a)
      const end = this.districtCenter(b)
      const points = curvePoints(start, end)
      g.lineStyle(this.L.compact ? 6 : 9, 0x0f2b2e, 1)
      g.beginPath()
      points.forEach((point, index) => {
        if (index === 0) g.moveTo(point.x, point.y)
        else g.lineTo(point.x, point.y)
      })
      g.strokePath()
      g.lineStyle(1, 0x526661, 0.22)
      for (let index = 2; index < points.length - 2; index += 3) {
        g.lineBetween(points[index].x, points[index].y, points[index + 1].x, points[index + 1].y)
      }
    }
  }

  private buildDistricts() {
    CITY.forEach((geometry, index) => {
      const rect = this.rectFor(geometry.id)
      const active = districtDemand(this.level, geometry.id) > 0
      const color = demandColor(this.level, geometry.id)
      const container = this.add.container(rect.x, rect.y)
      this.districtLayer.add(container)

      const base = this.add.graphics()
      base.fillStyle(0x02090a, 0.45)
      base.fillRoundedRect(3, 4, rect.w, rect.h, 8)
      base.fillStyle(active ? 0x10272a : 0x0b1d20, 1)
      base.fillRoundedRect(0, 0, rect.w, rect.h, 8)
      base.lineStyle(1, active ? color : COLORS.line, active ? 0.36 : 0.55)
      base.strokeRoundedRect(0.5, 0.5, rect.w - 1, rect.h - 1, 8)
      base.fillStyle(active ? color : COLORS.dim, active ? 0.7 : 0.22)
      base.fillRect(8, 0, Math.max(18, rect.w * 0.22), 2)
      base.lineStyle(1, COLORS.line, 0.35)
      base.lineBetween(8, 36, rect.w - 8, 36)

      const shortPlate = this.add.graphics()
      shortPlate.fillStyle(active ? color : COLORS.dim, active ? 0.18 : 0.08)
      shortPlate.fillRoundedRect(7, 8, 21, 13, 2)
      shortPlate.lineStyle(1, active ? color : COLORS.dim, active ? 0.5 : 0.25)
      shortPlate.strokeRoundedRect(7.5, 8.5, 20, 12, 2)
      container.add([base, shortPlate])

      const short = this.add
        .text(17.5, 14.2, geometry.short, {
          ...textStyle(this.L.compact ? 6.5 : 8, active ? color : COLORS.muted, 'mono', 'bold'),
        })
        .setOrigin(0.5)
        .setResolution(2)
      container.add(short)

      const name = this.add
        .text(34, 10, geometry.name.toUpperCase(), {
          ...textStyle(this.L.compact ? 10.5 : 13.5, active ? COLORS.cream : COLORS.dim, 'mono', 'bold'),
        })
        .setResolution(2)
      container.add(name)

      const windows: Phaser.GameObjects.Rectangle[] = []
      const buildingCount = rect.w < 120 ? 4 : 6
      for (let building = 0; building < buildingCount; building += 1) {
        const bw = Math.max(9, rect.w * (0.16 + ((index + building * 3) % 5) * 0.012))
        const bh = Math.max(8, rect.h * (0.12 + ((index + building * 2) % 4) * 0.018))
        const bx = 9 + ((building * (rect.w - bw - 18)) / Math.max(1, buildingCount - 1))
        const by = rect.h - 30 - bh - ((building * 7 + index * 3) % Math.max(8, Math.round(rect.h * 0.18)))
        base.fillStyle(active ? 0x17383b : 0x11272a, 0.95)
        base.fillRoundedRect(bx, by, bw, bh, 1.5)
        base.lineStyle(1, active ? 0x2f5758 : 0x1b3436, 0.8)
        base.strokeRoundedRect(bx + 0.5, by + 0.5, bw - 1, bh - 1, 1.5)
        base.lineStyle(1, 0x061214, 0.8)
        base.lineBetween(bx + bw * 0.5, by + 2, bx + bw * 0.5, by + bh - 3)
        const window = this.add
          .rectangle(
            bx + bw * 0.24,
            by + bh * 0.38,
            this.L.compact ? 2.6 : 3.6,
            this.L.compact ? 2.6 : 3.6,
            active ? COLORS.gold : COLORS.dim,
            active ? 0.82 : 0.3,
          )
          .setOrigin(0.5)
        container.add(window)
        windows.push(window)
      }

      if (active) {
        let chip = 0
        for (const service of SERVICE_KINDS) {
          const amount = this.level.demand[geometry.id]?.[service]
          if (!amount) continue
          const pillX = 6 + chip * 43
          base.fillStyle(0x061416, 0.78)
          base.fillRoundedRect(pillX, rect.h - 21, 39, 14, 3)
          base.lineStyle(1, SERVICES[service].color, 0.26)
          base.strokeRoundedRect(pillX + 0.5, rect.h - 20.5, 38, 13, 3)
          const dot = this.add
            .circle(pillX + 7, rect.h - 14, this.L.compact ? 2.6 : 3, SERVICES[service].color, 0.98)
            .setOrigin(0.5)
          const amountText = this.add
            .text(pillX + 12, rect.h - 18, String(amount), {
              ...textStyle(this.L.compact ? 8.5 : 10.5, COLORS.cream, 'mono', 'bold'),
            })
            .setResolution(2)
          container.add([dot, amountText])
          chip += 1
        }
      } else {
        const quiet = this.add
          .text(8, rect.h - 15, 'QUIET', {
            ...textStyle(this.L.compact ? 5.5 : 6.5, 0x425a57),
          })
          .setResolution(2)
        container.add(quiet)
      }

      const node = nodeAt(this.plan, geometry.id)
      let nodeContainer: Phaser.GameObjects.Container | null = null
      let queueText: Phaser.GameObjects.Text | null = null
      let queueBars: Phaser.GameObjects.Graphics | null = null
      if (node) {
        const built = this.buildNode(container, rect, node.kind, this.justPlaced === geometry.id)
        nodeContainer = built.container
        queueText = built.queueText
        queueBars = built.queueBars
      }

      const dark = this.add.graphics()
      dark.fillStyle(0x02090a, 0.7)
      dark.fillRoundedRect(0, 0, rect.w, rect.h, 8)
      dark.lineStyle(1, COLORS.coral, 0.2)
      for (let line = -rect.h; line < rect.w; line += 13) {
        dark.lineBetween(line, rect.h, line + rect.h, 0)
      }
      dark.setVisible(false)
      container.add(dark)

      const darkLabel = this.add
        .text(rect.w - 7, 8, 'GRID DOWN', {
          ...textStyle(this.L.compact ? 5.5 : 6.5, COLORS.coralSoft, 'mono', 'bold'),
        })
        .setOrigin(1, 0)
        .setResolution(2)
        .setVisible(false)
      container.add(darkLabel)

      const focus = this.add.graphics()
      container.add(focus)

      const zone = this.add
        .zone(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w, rect.h)
        .setInteractive({ useHandCursor: this.phase === 'build' })
        .setDepth(5)
      zone.on('pointerover', () => {
        this.hovered = geometry.id
        this.paintAllDistricts()
      })
      zone.on('pointerout', () => {
        if (this.hovered === geometry.id) this.hovered = null
        this.paintAllDistricts()
      })
      zone.on('pointerdown', () => this.handleDistrict(geometry.id))

      this.views.set(geometry.id, {
        id: geometry.id,
        rect,
        container,
        focus,
        dark,
        darkLabel,
        windows,
        nodeContainer,
        queueText,
        queueBars,
      })
      if (!this.reduced && active) {
        const flicker = windows[0]
        if (flicker) {
          this.tweens.add({
            targets: flicker,
            alpha: 0.12,
            duration: 920 + index * 110,
            delay: 300 + index * 170,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          })
        }
      }
    })
    this.justPlaced = null
  }

  private buildNode(
    container: Phaser.GameObjects.Container,
    rect: Rect,
    kind: ServiceKind,
    animate: boolean,
  ) {
    const spec = SERVICES[kind]
    const radius = clamp(Math.min(rect.w, rect.h) * 0.17, 10, 22)
    const node = this.add.container(rect.w / 2, rect.h * 0.56)

    const plate = this.add.graphics()
    plate.fillStyle(0x02090a, 0.65)
    plate.fillCircle(1, 3, radius + 6)
    plate.fillStyle(0x0b2124, 1)
    plate.fillCircle(0, 0, radius + 3)
    plate.lineStyle(1, spec.color, 0.34)
    plate.strokeCircle(0, 0, radius + 3)
    plate.fillStyle(spec.color, 0.9)
    plate.fillCircle(0, 0, radius)
    plate.fillStyle(0x0a1b1e, 1)
    plate.fillCircle(0, 0, radius - 2)
    plate.lineStyle(1.5, spec.color, 0.9)
    plate.strokeCircle(0, 0, radius - 2)
    node.add(plate)

    const icon = this.add.graphics()
    drawServiceIcon(icon, SERVICES[kind].icon, radius * 0.94, spec.color)
    node.add(icon)

    const label = this.add
      .text(0, radius + 5, spec.short, {
        ...textStyle(this.L.compact ? 7 : 9, spec.color, 'mono', 'bold'),
      })
      .setOrigin(0.5, 0)
      .setResolution(2)
    node.add(label)

    const queueText = this.add
      .text(0, -radius - 17, '', {
        ...textStyle(this.L.compact ? 8 : 10.5, COLORS.amber, 'mono', 'bold'),
        backgroundColor: '#08181b',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5)
      .setResolution(2)
    node.add(queueText)

    const queueBars = this.add.graphics()
    queueBars.setVisible(false)
    node.add(queueBars)

    container.add(node)
    if (animate && !this.reduced) {
      node.setScale(0.2)
      this.tweens.add({
        targets: node,
        scale: 1,
        duration: 260,
        ease: 'Back.easeOut',
      })
    }
    return { container: node, queueText, queueBars }
  }

  // ---------------------------------------------------------------------------
  // HUD.
  // ---------------------------------------------------------------------------

  private buildHud() {
    const { w, pad } = this.L
    const compact = this.L.compact
    this.levelText = this.add
      .text(pad + 2, 9, `NIGHT 0${this.levelIndex + 1} / 0${LEVELS.length}`, {
        ...textStyle(compact ? 7.5 : 9, COLORS.muted),
      })
      .setResolution(2)
      .setDepth(9)
    this.nameText = this.add
      .text(pad + 2, compact ? 19 : 20, this.level.name.toUpperCase(), {
        ...textStyle(compact ? 15 : 19, COLORS.cream, 'serif', 'bold'),
      })
      .setResolution(2)
      .setDepth(9)
    this.runStarsText = this.add
      .text(w - pad, compact ? 41 : 44, '', {
        ...textStyle(compact ? 7.5 : 9, COLORS.gold),
      })
      .setOrigin(1, 0)
      .setResolution(2)
      .setDepth(9)
    this.timerText = this.add
      .text(w - pad, 4, formatClock(this.timeLeftMs), {
        ...textStyle(compact ? 23 : 30, COLORS.cream),
      })
      .setOrigin(1, 0)
      .setResolution(2)
      .setDepth(9)

    const gap = compact ? 6 : 10
    const blockWidth = (this.L.map.w - gap * 2) / 3
    const y = compact ? 50 : 53
    const labelSize = compact ? 7 : 8.5
    const valueSize = compact ? 12 : 15
    const positions = [this.L.map.x, this.L.map.x + blockWidth + gap, this.L.map.x + blockWidth * 2 + gap * 2]
    const labels = ['COVER', 'LAT', 'BUDGET']
    const blocks = positions.map((x, index) =>
      this.add
        .text(x + 2, y, labels[index], {
          ...textStyle(labelSize, COLORS.dim, 'mono', 'bold'),
        })
        .setResolution(2)
        .setDepth(9),
    )
    this.coverLabel = blocks[0]
    this.latLabel = blocks[1]
    this.budgetLabel = blocks[2]

    const values = positions.map((x) =>
      this.add
        .text(x + 2, y + (compact ? 11 : 12), '', {
          ...textStyle(valueSize, COLORS.cream, 'mono', 'bold'),
        })
        .setResolution(2)
        .setDepth(9),
    )
    this.coverValue = values[0]
    this.latValue = values[1]
    this.budgetValue = values[2]

    this.eventText = this.add
      .text(this.L.map.x + 8, this.L.map.y + this.L.map.h - 14, '', {
        ...textStyle(compact ? 6.5 : 8, COLORS.coralSoft),
      })
      .setResolution(2)
      .setDepth(9)

    this.toastText = this.add
      .text(this.L.map.x + this.L.map.w / 2, this.L.map.y + this.L.map.h - 34, '', {
        ...textStyle(compact ? 7 : 9.5, COLORS.cream),
        backgroundColor: '#08181b',
        padding: { x: 7, y: 4 },
        align: 'center',
      })
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setDepth(12)
      .setAlpha(0)
  }

  private paintHud() {
    if (!this.timerText) return
    const cost = planCost(this.plan)
    const compact = this.L.compact
    this.timerText.setText(formatClock(this.timeLeftMs))
    this.timerText.setColor(
      this.phase === 'build' && this.timeLeftMs <= 10_000 ? cssColor(COLORS.coral) : cssColor(COLORS.cream),
    )
    this.runStarsText.setText(`★ ${this.totalStars()} / ${LEVELS.length * 3}`)

    const live = this.liveMetrics()
    const final = this.result
    const cover = final ? final.coverage : live?.coverage
    const latency = final ? final.latencyMs : live?.latencyMs
    const overBudget = cost > this.level.budget

    this.coverLabel.setText('COVER')
    this.latLabel.setText('LATENCY')
    this.budgetLabel.setText('BUDGET')
    this.coverValue.setText(
      cover === undefined
        ? `≥ ${Math.round(this.level.coverage * 100)}%`
        : `${Math.round(cover * 100)}%`,
    )
    this.latValue.setText(
      latency === undefined ? `≤ ${this.level.latencyMs} MS` : `${Math.round(latency)} MS`,
    )
    this.budgetValue.setText(`${cost} / ${this.level.budget}`)

    const coverColor =
      final || this.phase === 'result' || this.phase === 'complete'
        ? cover !== undefined && cover >= this.level.coverage
          ? COLORS.green
          : COLORS.coral
        : COLORS.cream
    const latColor =
      final || this.phase === 'result' || this.phase === 'complete'
        ? latency !== undefined && latency <= this.level.latencyMs
          ? COLORS.green
          : COLORS.coral
        : COLORS.cream
    this.coverValue.setColor(cssColor(coverColor))
    this.latValue.setColor(cssColor(latColor))
    this.budgetValue.setColor(cssColor(overBudget ? COLORS.coral : COLORS.cream))

    this.drawGoalBars(cost, cover, latency)
    this.paintEventChip()
    this.paintToast()

    this.levelText.setText(`NIGHT 0${this.levelIndex + 1} / 0${LEVELS.length}`)
    this.nameText.setText(this.level.name.toUpperCase())
    this.levelText.setPosition(this.L.pad + 2, 9)
    this.nameText.setPosition(this.L.pad + 2, compact ? 19 : 20)
    this.timerText.setPosition(this.L.w - this.L.pad, 4)
    this.runStarsText.setPosition(this.L.w - this.L.pad, compact ? 41 : 42)
  }

  private drawGoalBars(cost: number, cover?: number, latency?: number) {
    const g = this.goalGfx
    g.clear()
    if (this.phase === 'build') return
    const gap = this.L.compact ? 6 : 10
    const blockWidth = (this.L.map.w - gap * 2) / 3
    const y = this.L.map.y + this.L.map.h - 26
    const ratios = [
      clamp(cover ?? this.level.coverage, 0, 1),
      clamp((latency ?? this.level.latencyMs) / Math.max(1, this.level.latencyMs * 2), 0, 1),
      clamp(cost / Math.max(1, this.level.budget), 0, 1),
    ]
    const passed = [
      cover === undefined ? false : cover >= this.level.coverage,
      latency === undefined ? false : latency <= this.level.latencyMs,
      cost <= this.level.budget,
    ]
    for (let index = 0; index < 3; index += 1) {
      const x = this.L.map.x + index * (blockWidth + gap)
      g.fillStyle(0x122c2f, 1)
      g.fillRoundedRect(x, y, blockWidth, 2, 1)
      const color = passed[index] ? COLORS.teal : COLORS.coral
      g.fillStyle(color, 0.8)
      g.fillRoundedRect(x, y, Math.max(2, blockWidth * ratios[index]), 2, 1)
    }
  }

  private paintEventChip() {
    if (!this.eventText) return
    const active = this.phase === 'running' ? activeEvent(this.level, this.runTick) : null
    const event = active ?? this.level.events[0] ?? null
    if (!event) {
      this.eventText.setText('')
      return
    }
    if (active) {
      this.eventText.setText(`● ${event.label}`)
      this.eventText.setColor(cssColor(COLORS.coralSoft))
      return
    }
    if (this.phase === 'running') {
      this.eventText.setText('')
      return
    }
    this.eventText.setText(`T+${event.atTick} · ${event.label}`)
    this.eventText.setColor(cssColor(COLORS.amber, 0.95))
  }

  private paintToast() {
    if (!this.toastText) return
    if (!this.notice) {
      this.toastText.setVisible(false)
      return
    }
    this.toastText.setVisible(true)
    this.toastText.setText(this.notice)
    this.toastText.setPosition(
      this.L.map.x + this.L.map.w / 2,
      this.L.map.y + this.L.map.h - 34,
    )
  }

  private totalStars(): number {
    return this.starsByLevel.reduce((total, stars) => total + stars, 0)
  }

  // ---------------------------------------------------------------------------
  // Districts, links and queues.
  // ---------------------------------------------------------------------------

  private paintAllDistricts() {
    for (const district of CITY) {
      const view = this.views.get(district.id)
      if (!view) continue
      const focus = view.focus
      focus.clear()
      const active = districtDemand(this.level, district.id) > 0
      const isDark = this.phase === 'running' && this.darkDistrict === district.id
      let stroke = 0
      let alpha = 0
      let width = 1
      if (this.linkStart === district.id) {
        stroke = COLORS.gold
        alpha = 1
        width = 2
      } else if (this.dragHover === district.id) {
        stroke = COLORS.gold
        alpha = 0.95
        width = 2
        focus.fillStyle(COLORS.gold, 0.07)
        focus.fillRoundedRect(1.5, 1.5, view.rect.w - 3, view.rect.h - 3, 7)
      } else if (this.hovered === district.id) {
        stroke = COLORS.cream
        alpha = 0.68
        width = 1.4
      } else if (this.focused === district.id) {
        stroke = COLORS.teal
        alpha = 0.36
        width = 1
      }
      if (stroke) {
        focus.lineStyle(width, stroke, alpha)
        focus.strokeRoundedRect(1, 1, view.rect.w - 2, view.rect.h - 2, 7)
        const corner = Math.min(12, view.rect.w * 0.14)
        focus.lineStyle(width + 0.6, stroke, Math.min(1, alpha + 0.15))
        focus.lineBetween(1, 1, 1 + corner, 1)
        focus.lineBetween(1, 1, 1, 1 + corner)
        focus.lineBetween(view.rect.w - 1, view.rect.h - 1, view.rect.w - 1 - corner, view.rect.h - 1)
        focus.lineBetween(view.rect.w - 1, view.rect.h - 1, view.rect.w - 1, view.rect.h - 1 - corner)
      }

      if ((this.tool === 'link' || this.dragHover === district.id) && this.phase === 'build') {
        focus.lineStyle(1, COLORS.gold, 0.2)
        focus.strokeCircle(view.rect.w / 2, view.rect.h * 0.56, 9)
      }
      if (
        this.phase === 'build' &&
        this.tool &&
        this.tool !== 'link' &&
        !nodeAt(this.plan, district.id) &&
        active
      ) {
        focus.lineStyle(1, SERVICES[this.tool].color, this.hovered === district.id ? 0.9 : 0.3)
        focus.strokeCircle(view.rect.w / 2, view.rect.h * 0.56, 11)
        focus.fillStyle(SERVICES[this.tool].color, this.hovered === district.id ? 0.4 : 0.12)
        focus.fillCircle(view.rect.w / 2, view.rect.h * 0.56, 2)
      }

      view.dark.setVisible(isDark)
      view.darkLabel.setVisible(isDark)
      for (const window of view.windows) {
        window.setAlpha(isDark ? 0.08 : 1)
      }
      if (view.nodeContainer) view.nodeContainer.setAlpha(isDark ? 0.2 : 1)
      if (view.queueText) view.queueText.setVisible(!isDark && view.queueText.text !== '')
    }
    this.paintLinks()
  }

  private linkEndpoints(a: DistrictId, b: DistrictId): { start: Point; end: Point } {
    const startCenter = this.districtCenter(a)
    const endCenter = this.districtCenter(b)
    return {
      start: edgePoint(this.rectFor(a), endCenter),
      end: edgePoint(this.rectFor(b), startCenter),
    }
  }

  private paintLinks() {
    if (!this.linksGfx) return
    const g = this.linksGfx
    const ports = this.portsGfx
    g.clear()
    ports.clear()
    for (const link of this.plan.links) {
      const { start, end } = this.linkEndpoints(link.a, link.b)
      const points = curvePoints(start, end)
      g.lineStyle(this.L.compact ? 5 : 7, 0x030d0f, 0.9)
      g.beginPath()
      points.forEach((point, index) => {
        if (index === 0) g.moveTo(point.x, point.y)
        else g.lineTo(point.x, point.y)
      })
      g.strokePath()
      g.lineStyle(this.L.compact ? 2.5 : 3, 0x68847e, 0.95)
      g.beginPath()
      points.forEach((point, index) => {
        if (index === 0) g.moveTo(point.x, point.y)
        else g.lineTo(point.x, point.y)
      })
      g.strokePath()
      g.lineStyle(1.4, COLORS.gold, 0.82)
      for (let index = 2; index < points.length - 2; index += 3) {
        g.lineBetween(points[index].x, points[index].y, points[index + 1].x, points[index + 1].y)
      }
      for (const point of [start, end]) {
        ports.fillStyle(0x061214, 1)
        ports.fillCircle(point.x, point.y, 5)
        ports.fillStyle(COLORS.gold, 0.95)
        ports.fillCircle(point.x, point.y, 3)
        ports.lineStyle(1, COLORS.cream, 0.5)
        ports.strokeCircle(point.x, point.y, 5)
      }
    }

    this.paintLinkPreview()
  }

  private paintLinkPreview() {
    if (!this.previewGfx) return
    this.previewGfx.clear()
    if (!this.linkStart || this.tool !== 'link' || this.phase !== 'build') return
    const start = edgePoint(this.rectFor(this.linkStart), this.pointer)
    const points = curvePoints(start, this.pointer)
    this.previewGfx.lineStyle(1.5, COLORS.gold, 0.8)
    for (let index = 1; index < points.length - 1; index += 2) {
      this.previewGfx.lineBetween(points[index].x, points[index].y, points[index + 1].x, points[index + 1].y)
    }
    this.previewGfx.fillStyle(COLORS.gold, 0.9)
    this.previewGfx.fillCircle(this.pointer.x, this.pointer.y, 3)
    this.previewGfx.lineStyle(1, COLORS.gold, 0.55)
    this.previewGfx.strokeCircle(start.x, start.y, 8)
  }

  private updateNodeQueues(tick: TickSnapshot) {
    for (const view of this.views.values()) {
      if (!view.nodeContainer || !view.queueText || !view.queueBars) continue
      const state = tick.nodes[view.id]
      if (!state) continue
      const queue = Math.round(state.queue)
      view.queueText.setText(queue >= 1 ? `+${queue}` : '')
      view.queueText.setColor(cssColor(queue >= 150 ? COLORS.coral : COLORS.amber))
      view.queueText.setScale(queue >= 150 && !this.reduced ? 1.08 : 1)
      view.queueText.setVisible(queue >= 1)
      view.queueBars.clear()
      const bars = clamp(Math.ceil(queue / 50), 0, 5)
      view.queueBars.setVisible(bars > 0)
      for (let index = 0; index < bars; index += 1) {
        view.queueBars.fillStyle(queue >= 150 ? COLORS.coral : COLORS.amber, 0.75)
        view.queueBars.fillRect(12 + index * 4, -5, 2, 6)
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Build interactions.
  // ---------------------------------------------------------------------------

  private handleDistrict(id: DistrictId) {
    if (this.phase !== 'build') return
    this.focused = id
    if (this.tool === 'link') {
      if (!this.linkStart) {
        this.linkStart = id
        this.say('Pick a second district.')
      } else if (this.linkStart === id) {
        this.linkStart = null
      } else {
        this.applyLink(this.linkStart, id)
        this.linkStart = null
      }
      this.paintAllDistricts()
      this.report()
      return
    }
    if (this.tool) {
      this.place(this.tool, id)
      return
    }
    this.paintAllDistricts()
    this.report()
  }

  private place(kind: ServiceKind, district: DistrictId) {
    if (this.phase !== 'build') return
    const edit = placeNode(this.level, this.plan, kind, district)
    if (edit.issue) {
      if (edit.issue === 'occupied') this.say('That district already has a service.')
      else if (edit.issue === 'limit') this.say(`All ${SERVICES[kind].label.toLowerCase()} units are placed.`)
      else this.say('That service is not available.')
      this.play('block')
      return
    }
    this.undoStack.push(clonePlan(this.plan))
    this.plan = edit.plan
    this.focused = district
    this.justPlaced = district
    this.play('place')
    if (edit.overBudget) this.say('Over budget. Undo or run anyway.')
    else this.say(`${SERVICES[kind].label} placed.`)
    const used = usedCount(this.plan, kind)
    if (used >= paletteLimit(this.level, kind) && this.tool === kind) this.tool = null
    this.rebuild()
    this.report()
  }

  private applyLink(a: DistrictId, b: DistrictId) {
    if (this.phase !== 'build') return
    if (a === b) {
      this.say('A district cannot link to itself.')
      return
    }
    const existed = linkExists(this.plan, a, b)
    const edit = toggleLink(this.level, this.plan, a, b)
    if (edit.issue) {
      this.say('That link cannot be built.')
      this.play('block')
      return
    }
    this.undoStack.push(clonePlan(this.plan))
    this.plan = edit.plan
    this.tool = 'link'
    this.play(existed ? 'cut' : 'link')
    if (existed) this.say('Link removed.')
    else if (edit.overBudget) this.say('Over budget. Undo or run anyway.')
    else this.say('Link built.')
    this.rebuild()
    this.report()
  }

  private removeFocused() {
    if (this.phase !== 'build') return
    if (!nodeAt(this.plan, this.focused)) {
      this.say('No service here.')
      return
    }
    this.undoStack.push(clonePlan(this.plan))
    this.plan = removeNode(this.plan, this.focused)
    this.play('cut')
    this.say('Service removed.')
    this.rebuild()
    this.report()
  }

  private moveFocus(dx: number, dy: number) {
    if (this.phase !== 'build') return
    const current = this.districtCenter(this.focused)
    let best: DistrictId | null = null
    let bestScore = Number.POSITIVE_INFINITY
    for (const district of CITY) {
      if (district.id === this.focused) continue
      const point = this.districtCenter(district.id)
      const deltaX = point.x - current.x
      const deltaY = point.y - current.y
      if (dx > 0 && deltaX <= 8) continue
      if (dx < 0 && deltaX >= -8) continue
      if (dy > 0 && deltaY <= 8) continue
      if (dy < 0 && deltaY >= -8) continue
      const forward = dx !== 0 ? Math.abs(deltaX) : Math.abs(deltaY)
      const offAxis = dx !== 0 ? Math.abs(deltaY) : Math.abs(deltaX)
      const score = forward + offAxis * 2.4
      if (score < bestScore) {
        bestScore = score
        best = district.id
      }
    }
    if (best) {
      this.focused = best
      this.paintAllDistricts()
      this.report()
    }
  }

  private placeFocused() {
    if (this.phase !== 'build') return
    if (!this.tool) {
      this.say('Pick a service or link.')
      return
    }
    this.handleDistrict(this.focused)
  }

  // ---------------------------------------------------------------------------
  // Simulation run.
  // ---------------------------------------------------------------------------

  private applyTick(tickNumber: number) {
    if (!this.simulation) return
    const tick = this.simulation.ticks[tickNumber - 1]
    if (!tick) return
    this.liveServed += tick.served
    this.liveDemand += tick.demand
    this.liveQueue = tick.queue
    this.liveLatencyWeighted += tick.served * tick.latencyMs
    this.updateNodeQueues(tick)

    if (tick.dark !== this.darkDistrict) {
      this.darkDistrict = tick.dark
      this.paintAllDistricts()
      if (tick.dark) {
        this.play('dark')
        if (!this.reduced) this.cameras.main.shake(180, 0.004)
        this.say(tick.event ?? 'The grid went down.')
      } else if (this.darkDistrict === null) {
        this.play('restore')
        this.say('Grid restored.')
      }
    } else if (tick.event && tick.event !== this.lastEventLabel) {
      this.lastEventLabel = tick.event
      this.say(tick.event)
    }
    if (tick.event) this.lastEventLabel = tick.event

    this.spawnCitizens(tick)
    if (tickNumber % 3 === 1) this.play('tick')
    this.paintHud()
    this.report()
  }

  private finishSimulation() {
    this.finishAt = 0
    const simulation = this.simulation
    if (!simulation) return
    this.darkDistrict = null
    this.paintAllDistricts()
    if (simulation.passed) {
      this.starsByLevel[this.levelIndex] = Math.max(
        this.starsByLevel[this.levelIndex] ?? 0,
        simulation.stars,
      )
      this.runScore += simulation.score
    }
    this.result = simulation
    this.phase =
      simulation.passed && this.levelIndex >= LEVELS.length - 1 ? 'complete' : 'result'
    this.tool = null
    this.linkStart = null
    this.play(simulation.passed ? 'win' : 'fail')
    this.showOverlay(simulation, true)
    this.report()
  }

  private liveMetrics(): { coverage: number; latencyMs: number; queue: number } | null {
    if (this.phase !== 'running') return null
    return {
      coverage: this.liveDemand > 0 ? this.liveServed / this.liveDemand : 0,
      latencyMs: this.liveServed > 0 ? this.liveLatencyWeighted / this.liveServed : 0,
      queue: this.liveQueue,
    }
  }

  // ---------------------------------------------------------------------------
  // Citizens.
  // ---------------------------------------------------------------------------

  private spawnCitizens(tick: TickSnapshot) {
    if (!this.simulation) return
    if (this.dots.length > 90) return
    const entries = demandEntries(this.level)
    for (const entry of entries) {
      const districtTotal = districtDemand(this.level, entry.district)
      if (districtTotal <= 0) continue
      const share = entry.amount / districtTotal
      const amount = (tick.districts[entry.district]?.demand ?? 0) * share
      const count = clamp(Math.round(amount / 55), 1, 4)
      for (let index = 0; index < count; index += 1) {
        if (this.dots.length >= 90) break
        this.spawnDot(entry.district, entry.service)
      }
    }
  }

  private spawnDot(district: DistrictId, service: ServiceKind) {
    const route = routeFor(this.plan, district, service)
    const start = this.districtCenter(district)
    const points: Point[] = [{ x: start.x + Phaser.Math.Between(-8, 8), y: start.y + Phaser.Math.Between(-8, 8) }]
    if (route.length > 1) {
      for (const id of route.slice(1)) {
        const center = this.districtCenter(id)
        points.push({ x: center.x, y: center.y })
      }
    }
    const targetNode = nodeAt(this.plan, route[route.length - 1])
    if (targetNode?.kind === service) {
      const center = this.districtCenter(route[route.length - 1])
      points.push({ x: center.x + Phaser.Math.Between(-13, 13), y: center.y + Phaser.Math.Between(-7, 9) })
    } else {
      points.push({ x: start.x + Phaser.Math.Between(-16, 16), y: start.y - 18 })
    }
    const { lengths, total } = pathLengths(points)
    if (total <= 2) return
    const color = targetNode?.kind === service ? SERVICES[service].color : 0x5c6b68
    const dark = this.darkDistrict === district
    const dot = this.add
      .circle(points[0].x, points[0].y, this.L.compact ? 2.8 : 3.6, color, dark ? 0.4 : 0.97)
      .setStrokeStyle(1, COLORS.paper, dark ? 0.15 : 0.4)
      .setDepth(21)
    this.dots.push({
      object: dot,
      points,
      lengths,
      totalLength: total,
      distance: 0,
      speed: this.reduced ? 55 : dark ? 80 : 150,
      slow: dark,
    })
  }

  private updateDots(delta: number) {
    if (this.dots.length === 0) return
    const alive: CitizenDot[] = []
    for (const dot of this.dots) {
      dot.distance += (delta / 1000) * dot.speed
      const ratio = dot.distance / dot.totalLength
      if (ratio >= 1) {
        if (!this.reduced) {
          const ring = this.add
            .circle(dot.object.x, dot.object.y, 3, dot.object.fillColor, 0.5)
            .setDepth(20)
          this.tweens.add({
            targets: ring,
            scale: 2.4,
            alpha: 0,
            duration: 260,
            onComplete: () => ring.destroy(),
          })
        }
        dot.object.destroy()
        continue
      }
      const point = pointOnPath(dot.points, dot.lengths, dot.totalLength, ratio)
      dot.object.setPosition(point.x, point.y)
      dot.object.setAlpha((dot.slow ? 0.4 : 0.95) * (ratio > 0.86 ? (1 - ratio) / 0.14 : 1))
      alive.push(dot)
    }
    this.dots = alive
  }

  private clearDots() {
    for (const dot of this.dots) dot.object.destroy()
    this.dots = []
  }

  // ---------------------------------------------------------------------------
  // Result overlay.
  // ---------------------------------------------------------------------------

  private showOverlay(simulation: Simulation, animate: boolean) {
    this.overlay?.destroy(true)
    const complete = this.phase === 'complete'
    const passed = simulation.passed
    const { w, h } = this.L
    const panelW = Math.min(this.L.compact ? w - 24 : 460, w - 24)
    const panelH = Math.min(this.L.compact ? 300 : 330, h - 36)
    const cx = w / 2
    const cy = h / 2
    const overlay = this.add.container(0, 0).setDepth(90)

    const dim = this.add.rectangle(cx, cy, w, h, 0x02090a, 0.74)
    const plate = this.add.graphics()
    plate.fillStyle(0x0b2023, 0.98)
    plate.fillRoundedRect(cx - panelW / 2, cy - panelH / 2, panelW, panelH, 14)
    plate.lineStyle(1.5, passed ? COLORS.gold : COLORS.coral, 0.55)
    plate.strokeRoundedRect(cx - panelW / 2, cy - panelH / 2, panelW, panelH, 14)
    plate.fillStyle(passed ? COLORS.gold : COLORS.coral, 0.85)
    plate.fillRect(cx - panelW / 2 + 20, cy - panelH / 2, panelW - 40, 2)
    overlay.add([dim, plate])

    const eyebrow = this.add
      .text(cx, cy - panelH / 2 + 20, complete ? 'RYABINOVSK · RUN COMPLETE' : `NIGHT 0${this.levelIndex + 1} / 0${LEVELS.length}`, {
        ...textStyle(this.L.compact ? 7 : 8, COLORS.muted),
      })
      .setOrigin(0.5)
      .setResolution(2)
    overlay.add(eyebrow)

    const title = this.add
      .text(
        cx,
        cy - panelH / 2 + 42,
        complete ? 'RUN COMPLETE' : passed ? 'DAY HELD' : 'DAY FAILED',
        {
          ...textStyle(this.L.compact ? 24 : 30, passed ? COLORS.cream : COLORS.coralSoft, 'serif', 'bold'),
        },
      )
      .setOrigin(0.5, 0)
      .setResolution(2)
    overlay.add(title)

    const starGfx = this.add.graphics()
    const shownStars = complete ? this.totalStars() : simulation.stars
    const starCount = complete ? LEVELS.length * 3 : 3
    const starSpacing = complete ? 16 : 40
    for (let index = 0; index < starCount; index += 1) {
      const x = cx - ((starCount - 1) * starSpacing) / 2 + index * starSpacing
      this.drawStar(starGfx, x, cy - panelH / 2 + 98, complete ? 5.5 : 12, index < shownStars)
    }
    overlay.add(starGfx)

    const statsY = cy - panelH / 2 + 128
    const statW = panelW / 3
    const stats = [
      ['COVER', `${Math.round(simulation.coverage * 100)}%`],
      ['LATENCY', `${Math.round(simulation.latencyMs)} MS`],
      ['BUDGET', `${simulation.cost}/${simulation.budget}`],
    ]
    stats.forEach(([label, value], index) => {
      const x = cx - panelW / 2 + statW * index + statW / 2
      const statLabel = this.add
        .text(x, statsY, label, {
          ...textStyle(this.L.compact ? 6 : 7, COLORS.dim, 'mono', 'bold'),
        })
        .setOrigin(0.5)
        .setResolution(2)
      const statValue = this.add
        .text(x, statsY + 10, value, {
          ...textStyle(this.L.compact ? 11 : 13, COLORS.cream, 'mono', 'bold'),
        })
        .setOrigin(0.5)
        .setResolution(2)
      overlay.add([statLabel, statValue])
    })

    const reason = complete
      ? `${shownStars} stars · ${this.runScore} points`
      : passed
        ? `${simulation.stars} stars · ${simulation.score} points`
        : simulation.reason || 'The day slipped away.'
    const reasonText = this.add
      .text(cx, statsY + 40, reason, {
        ...textStyle(this.L.compact ? 8 : 10, passed ? COLORS.amber : COLORS.coralSoft, 'mono'),
        align: 'center',
        wordWrap: { width: panelW - 48, useAdvancedWrap: true },
      })
      .setOrigin(0.5, 0)
      .setResolution(2)
    overlay.add(reasonText)

    const hint = this.add
      .text(
        cx,
        cy + panelH / 2 - 26,
        complete
          ? 'TAP / ENTER · RUN AGAIN'
          : passed
            ? 'TAP / ENTER · NEXT NIGHT'
            : 'TAP / ENTER · RETRY',
        {
          ...textStyle(this.L.compact ? 6.5 : 8, COLORS.muted),
        },
      )
      .setOrigin(0.5)
      .setResolution(2)
    overlay.add(hint)

    if (animate && !this.reduced) {
      overlay.setAlpha(0)
      overlay.setScale(0.96)
      this.tweens.add({
        targets: overlay,
        alpha: 1,
        scale: 1,
        duration: 220,
        ease: 'Cubic.easeOut',
      })
      if (passed) this.confetti(cx, cy + panelH / 2)
    }
    this.overlay = overlay
  }

  private confetti(x: number, y: number) {
    if (this.reduced) return
    for (let index = 0; index < 26; index += 1) {
      const color = index % 3 === 0 ? COLORS.gold : index % 3 === 1 ? COLORS.teal : COLORS.paper
      const piece = this.add
        .rectangle(
          x + Phaser.Math.Between(-180, 180),
          y + Phaser.Math.Between(-6, 12),
          Phaser.Math.Between(2, 5),
          Phaser.Math.Between(2, 5),
          color,
          0.85,
        )
        .setDepth(92)
      this.tweens.add({
        targets: piece,
        x: piece.x + Phaser.Math.Between(-40, 40),
        y: piece.y - Phaser.Math.Between(40, 130),
        angle: Phaser.Math.Between(-140, 140),
        alpha: 0,
        duration: Phaser.Math.Between(500, 950),
        ease: 'Cubic.easeOut',
        delay: Phaser.Math.Between(0, 170),
        onComplete: () => piece.destroy(),
      })
    }
  }

  private drawStar(graphics: Phaser.GameObjects.Graphics, cx: number, cy: number, radius: number, filled: boolean) {
    graphics.beginPath()
    for (let index = 0; index < 10; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI) / 5
      const length = index % 2 === 0 ? radius : radius * 0.44
      const x = cx + Math.cos(angle) * length
      const y = cy + Math.sin(angle) * length
      if (index === 0) graphics.moveTo(x, y)
      else graphics.lineTo(x, y)
    }
    graphics.closePath()
    if (filled) {
      graphics.fillStyle(COLORS.gold, 1)
      graphics.fillPath()
    } else {
      graphics.lineStyle(1.1, 0x5a706b, 0.7)
      graphics.strokePath()
    }
  }

  // ---------------------------------------------------------------------------
  // Input.
  // ---------------------------------------------------------------------------

  private onPointerMove(pointer: Phaser.Input.Pointer) {
    this.pointer = { x: pointer.x, y: pointer.y }
    if (this.linkStart && this.tool === 'link' && this.phase === 'build') {
      const hovered = this.districtAtPoint(pointer.x, pointer.y)
      if (hovered !== this.hovered) {
        this.hovered = hovered
        this.paintAllDistricts()
      }
      this.paintLinkPreview()
    }
  }

  private onPointerDown(pointer: Phaser.Input.Pointer) {
    this.pointer = { x: pointer.x, y: pointer.y }
    if (this.phase === 'result' || this.phase === 'complete') {
      this.advance()
      return
    }
    if (this.phase === 'build' && this.tool === 'link') {
      if (!this.districtAtPoint(pointer.x, pointer.y)) {
        this.linkStart = null
        this.previewGfx?.clear()
        this.paintAllDistricts()
      }
    }
  }

  private onPointerUp(pointer: Phaser.Input.Pointer) {
    if (this.phase === 'build' && this.tool === 'link' && this.linkStart) {
      const target = this.districtAtPoint(pointer.x, pointer.y)
      if (target && target !== this.linkStart) {
        this.applyLink(this.linkStart, target)
        this.linkStart = null
      }
    }
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null
    const active = document.activeElement as HTMLElement | null
    const formTags = ['INPUT', 'TEXTAREA', 'SELECT']
    if (target && formTags.includes(target.tagName)) return
    if (active && formTags.includes(active.tagName)) return
    if (target?.isContentEditable || active?.isContentEditable) return

    if (event.key === 'm' || event.key === 'M') {
      this.toggleMuted()
      return
    }
    if (this.phase === 'result' || this.phase === 'complete') {
      if (event.code === 'Space' || event.code === 'Enter' || event.key === 'r' || event.key === 'R') {
        if (active?.tagName === 'BUTTON' && (event.code === 'Space' || event.code === 'Enter')) return
        event.preventDefault()
        if (!event.repeat) this.advance()
      }
      return
    }
    if (this.phase !== 'build') return

    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      this.moveFocus(-1, 0)
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      this.moveFocus(1, 0)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      this.moveFocus(0, -1)
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      this.moveFocus(0, 1)
      return
    }
    if (event.code === 'Space' || event.code === 'Enter') {
      if (active?.tagName === 'BUTTON' || target?.tagName === 'BUTTON') return
      event.preventDefault()
      if (!event.repeat) this.placeFocused()
      return
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      if (!event.repeat) this.removeFocused()
      return
    }
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault()
      if (!event.repeat) this.undo()
      return
    }
    if (event.key === 'l' || event.key === 'L') {
      event.preventDefault()
      if (!event.repeat) this.toggleLinkTool()
      return
    }
    if (event.key === 'r' || event.key === 'R') {
      event.preventDefault()
      if (!event.repeat) this.runDay()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      this.tool = null
      this.linkStart = null
      this.previewGfx?.clear()
      this.paintAllDistricts()
      this.report()
      return
    }
    if (/^[1-9]$/.test(event.key)) {
      const entry = this.level.palette[Number(event.key) - 1]
      if (!entry) return
      event.preventDefault()
      if (!event.repeat) this.armService(entry.kind)
    }
  }

  // ---------------------------------------------------------------------------
  // UI state.
  // ---------------------------------------------------------------------------

  private say(text: string) {
    this.notice = text
    this.paintToast()
    this.noticeTimer?.remove(false)
    this.noticeTimer = this.time.delayedCall(1500, () => {
      this.notice = ''
      this.paintToast()
      this.noticeTimer = undefined
    })
    if (this.toastText) {
      this.tweens.killTweensOf(this.toastText)
      this.toastText.setAlpha(1)
      this.tweens.add({
        targets: this.toastText,
        alpha: 0,
        delay: 1050,
        duration: 420,
      })
    }
  }

  private report() {
    const counts: Record<ServiceKind, number> = { identity: 0, payments: 0, health: 0 }
    const limits: Record<ServiceKind, number> = { identity: 0, payments: 0, health: 0 }
    for (const entry of this.level.palette) limits[entry.kind] = entry.limit
    for (const node of this.plan.nodes) counts[node.kind] += 1
    const live = this.liveMetrics()
    const result = this.result
    this.callbacks.onState({
      levelIndex: this.levelIndex,
      phase: this.phase,
      timeLeftMs: this.timeLeftMs,
      tool: this.tool,
      cost: planCost(this.plan),
      budget: this.level.budget,
      counts,
      limits,
      links: this.plan.links.length,
      nodes: this.plan.nodes.length,
      stars: result?.stars ?? 0,
      totalStars: this.totalStars(),
      totalScore: this.runScore,
      starsByLevel: [...this.starsByLevel],
      result: result
        ? {
            passed: result.passed,
            stars: result.stars,
            score: result.score,
            coverage: result.coverage,
            latencyMs: result.latencyMs,
            reason: result.reason,
            cost: result.cost,
            budget: result.budget,
            demand: result.demand,
            served: result.served,
            dropped: result.dropped,
            peakQueue: result.peakQueue,
          }
        : null,
      live,
      canUndo: this.undoStack.length > 0 && this.phase === 'build',
      muted: this.muted,
      focused: this.focused,
      levelName: this.level.name,
      levelHint: this.level.hint,
      complete: this.phase === 'complete',
    })
  }

  private restart(data: SceneData) {
    this.scene.restart(data)
  }

  // ---------------------------------------------------------------------------
  // Audio.
  // ---------------------------------------------------------------------------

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

  private tone(frequency: number, duration: number, type: OscillatorType, gain: number, slideTo?: number) {
    const context = this.ensureAudio()
    if (!context) return
    const now = context.currentTime
    const oscillator = context.createOscillator()
    const volume = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, now)
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration)
    volume.gain.setValueAtTime(0.0001, now)
    volume.gain.exponentialRampToValueAtTime(gain, now + 0.012)
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(volume)
    volume.connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
  }

  private play(name: 'pick' | 'place' | 'link' | 'cut' | 'run' | 'tick' | 'dark' | 'restore' | 'win' | 'fail' | 'block') {
    switch (name) {
      case 'pick':
        this.tone(420, 0.08, 'sine', 0.025)
        break
      case 'place':
        this.tone(180, 0.12, 'triangle', 0.04)
        this.time.delayedCall(70, () => this.tone(260, 0.16, 'triangle', 0.03))
        break
      case 'link':
        this.tone(520, 0.1, 'sine', 0.028)
        this.time.delayedCall(10, () => this.tone(780, 0.12, 'sine', 0.022))
        break
      case 'cut':
        this.tone(240, 0.12, 'sawtooth', 0.018, 150)
        break
      case 'run':
        this.tone(130, 0.5, 'sawtooth', 0.022, 420)
        break
      case 'tick':
        this.tone(880, 0.035, 'square', 0.009)
        break
      case 'dark':
        this.tone(110, 0.6, 'sine', 0.045, 58)
        this.time.delayedCall(80, () => this.tone(74, 0.5, 'triangle', 0.03))
        break
      case 'restore':
        this.tone(360, 0.18, 'sine', 0.025, 620)
        break
      case 'win': {
        const notes = [523, 659, 784, 1046]
        notes.forEach((note, index) => {
          this.time.delayedCall(index * 95, () => this.tone(note, 0.22, 'triangle', 0.03))
        })
        break
      }
      case 'fail':
        this.tone(190, 0.42, 'sine', 0.04, 62)
        break
      case 'block':
        this.tone(120, 0.12, 'square', 0.018)
        break
    }
  }
}

type Layout = {
  w: number
  h: number
  compact: boolean
  pad: number
  hudH: number
  map: Rect
}

// -----------------------------------------------------------------------------
// React icons.
// -----------------------------------------------------------------------------

function ServiceIcon({ kind }: { kind: ServiceKind }) {
  const color = SERVICES[kind].css
  if (kind === 'identity') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" style={{ color }}>
        <circle cx="8" cy="12" r="3.2" />
        <path d="M11.2 12H20M16 12v3M19 12v2" />
      </svg>
    )
  }
  if (kind === 'payments') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" style={{ color }}>
        <rect x="3.5" y="6" width="17" height="12" rx="2" />
        <path d="M3.5 10h17M7 14.5h4" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" style={{ color }}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5.5" cy="17" r="2.4" />
      <circle cx="18.5" cy="7" r="2.4" />
      <path d="M7.4 15.4l9.2-6.8M9 5.5h4M11 3.5v4" />
    </svg>
  )
}

function UndoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10h9a5 5 0 0 1 0 10H8" />
      <path d="M8 6l-4 4 4 4" />
    </svg>
  )
}

function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v6h-6" />
    </svg>
  )
}

function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9H4z" />
      {muted ? (
        <path d="M16 9l5 6M21 9l-5 6" />
      ) : (
        <>
          <path d="M16.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19 6a8.5 8.5 0 0 1 0 12" />
        </>
      )}
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window === 'undefined'
      ? false
      : window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(media.matches)
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

type DragState = {
  kind: ServiceKind
  x: number
  y: number
}

export default function CivicStackGame({ startLevel = 0 }: { startLevel?: number }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLElement>(null)
  const sceneRef = useRef<CivicScene | null>(null)
  const initialLevel = clamp(Math.round(startLevel), 0, LEVELS.length - 1)
  const [snapshot, setSnapshot] = useState<CivicSnapshot>(() => emptySnapshot(initialLevel))
  const [drag, setDrag] = useState<DragState | null>(null)
  const reducedMotion = useReducedMotion()
  const dragRef = useRef<{
    kind: ServiceKind
    pointerId: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)
  const suppressClick = useRef(false)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let alive = true
    const scene = new CivicScene(
      {
        onState: (next) => {
          if (alive) setSnapshot(next)
        },
        reducedMotion,
      },
      initialLevel,
    )
    sceneRef.current = scene
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host,
      width: Math.max(320, host.clientWidth),
      height: Math.max(420, host.clientHeight),
      backgroundColor: '#061214',
      banner: false,
      audio: { noAudio: true },
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
      },
      render: { antialias: true },
      scene: [scene],
    })
    game.canvas?.setAttribute('aria-hidden', 'true')
    game.canvas?.setAttribute('tabindex', '-1')
    return () => {
      alive = false
      sceneRef.current = null
      game.destroy(true)
    }
  }, [initialLevel, reducedMotion])

  const level = levelFor(snapshot.levelIndex)
  const canEdit = snapshot.phase === 'build'
  const overBudget = snapshot.cost > snapshot.budget
  const runLabel =
    snapshot.phase === 'build'
      ? 'Run day'
      : snapshot.phase === 'running'
        ? 'Running…'
        : snapshot.complete
          ? 'Run again'
          : snapshot.result?.passed
            ? snapshot.levelIndex >= LEVELS.length - 1
              ? 'Summary'
              : 'Next night'
            : 'Retry'
  const runDisabled = snapshot.phase === 'running' || (snapshot.phase === 'build' && snapshot.nodes === 0)

  function gamePoint(clientX: number, clientY: number): Point | null {
    const canvas = hostRef.current?.querySelector('canvas')
    if (!canvas || !sceneRef.current) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: ((clientX - rect.left) / rect.width) * sceneRef.current.scale.width,
      y: ((clientY - rect.top) / rect.height) * sceneRef.current.scale.height,
    }
  }

  function focusStage() {
    stageRef.current?.focus({ preventScroll: true })
  }

  function choose(kind: ServiceKind) {
    if (!canEdit) return
    sceneRef.current?.armService(kind)
    focusStage()
  }

  function toggleLink() {
    if (!canEdit) return
    sceneRef.current?.toggleLinkTool()
    focusStage()
  }

  function primaryAction() {
    if (snapshot.phase === 'build') {
      sceneRef.current?.runDay()
    } else if (snapshot.phase !== 'running') {
      sceneRef.current?.advance()
    }
    focusStage()
  }

  function restart() {
    if (snapshot.phase === 'running') return
    sceneRef.current?.restartLevel()
    focusStage()
  }

  function undo() {
    if (!canEdit) return
    sceneRef.current?.undo()
    focusStage()
  }

  function toggleSound() {
    sceneRef.current?.setMuted(!snapshot.muted)
  }

  function cardPointerDown(kind: ServiceKind, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!canEdit) return
    if (snapshot.counts[kind] >= snapshot.limits[kind]) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      kind,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    }
  }

  function cardPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const current = dragRef.current
    if (!current || current.pointerId !== event.pointerId) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (!current.moved && Math.abs(dx) + Math.abs(dy) > 9) current.moved = true
    if (!current.moved) return
    event.preventDefault()
    setDrag({ kind: current.kind, x: event.clientX, y: event.clientY })
    const point = gamePoint(event.clientX, event.clientY)
    if (point) sceneRef.current?.dragOver(point.x, point.y)
    else sceneRef.current?.cancelDrag()
  }

  function cardPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const current = dragRef.current
    if (!current || current.pointerId !== event.pointerId) return
    if (current.moved) {
      const point = gamePoint(event.clientX, event.clientY)
      if (point) sceneRef.current?.dropAt(point.x, point.y, current.kind)
      else sceneRef.current?.cancelDrag()
      setDrag(null)
      suppressClick.current = true
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
    }
    dragRef.current = null
  }

  function cardPointerCancel() {
    dragRef.current = null
    setDrag(null)
    sceneRef.current?.cancelDrag()
  }

  const focusName = DISTRICT_BY_ID[snapshot.focused]?.name ?? snapshot.focused
  const announcement =
    snapshot.phase === 'running'
      ? `Night ${snapshot.levelIndex + 1} running.`
      : snapshot.phase === 'build'
        ? `Night ${snapshot.levelIndex + 1}, ${snapshot.levelName}. Aim: ${focusName}. ${snapshot.nodes} services placed, ${snapshot.links} links. ${snapshot.cost} of ${snapshot.budget} credits. Coverage target ${Math.round(level.coverage * 100)} percent, latency target ${level.latencyMs} milliseconds. ${level.hint}`
        : snapshot.complete
          ? `Run complete. ${snapshot.totalStars} of ${LEVELS.length * 3} stars. ${snapshot.totalScore} points. Press Run again to restart.`
          : snapshot.result
            ? snapshot.result.passed
              ? `Day held. ${snapshot.result.stars} stars. Coverage ${Math.round(snapshot.result.coverage * 100)} percent. Latency ${Math.round(snapshot.result.latencyMs)} milliseconds. ${snapshot.complete ? 'Run complete.' : 'Press Next night.'}`
              : `Day failed. ${snapshot.result.reason} Press Retry.`
            : ''

  const items = level.palette

  return (
    <main className={`csg-shell${drag ? ' is-dragging' : ''}`}>
      <header className="csg-head">
        <div className="csg-brand">
          <a className="csg-back" href="#/" aria-label="Back to the portfolio">
            ←
          </a>
          <div className="csg-wordmark">
            <b>CIVIC STACK</b>
            <small>RYABINOVSK · NIGHT SHIFT</small>
          </div>
        </div>
        <div className="csg-head-right">
          <div
            className="csg-levels"
            role="group"
            aria-label={`Night ${snapshot.levelIndex + 1} of ${LEVELS.length}`}
          >
            {LEVELS.map((entry, index) => {
              const stars = snapshot.starsByLevel[index] ?? 0
              return (
                <span
                  key={entry.id}
                  className={`csg-level-pip${index === snapshot.levelIndex ? ' is-current' : ''}${
                    stars > 0 ? ' is-done' : ''
                  }`}
                >
                  <i aria-hidden="true" />
                  <em>{stars > 0 ? `${stars}★` : String(index + 1).padStart(2, '0')}</em>
                </span>
              )
            })}
          </div>
          <span className="csg-star-total">
            {snapshot.totalStars}/9 ★
          </span>
          <button
            type="button"
            className="csg-sound"
            onClick={toggleSound}
            aria-pressed={!snapshot.muted}
            aria-label={snapshot.muted ? 'Sound off, turn sound on' : 'Sound on, mute sound'}
          >
            <SoundIcon muted={snapshot.muted} />
          </button>
        </div>
      </header>

      <section className="csg-stage-wrap">
        <section
          className="csg-stage"
          ref={stageRef}
          tabIndex={0}
          aria-label="Civic Stack city map"
          aria-describedby="csg-help"
          onPointerDownCapture={() => focusStage()}
        >
          <div className="csg-canvas" ref={hostRef} />
          <p id="csg-help" className="visually-hidden">
            Drag a service card onto a district, or choose a service and use the arrow keys to aim
            and Enter to place it. Press L for link mode, then choose two districts. Press R to run
            the day, Z to undo, Backspace to remove a service. After the day, press Enter for the
            next night or retry.
          </p>
        </section>
        {drag && (
          <div
            className="csg-drag-ghost"
            style={{ left: drag.x, top: drag.y, borderColor: SERVICES[drag.kind].css }}
            aria-hidden="true"
          >
            <span className="csg-drag-icon" style={{ color: SERVICES[drag.kind].css }}>
              <ServiceIcon kind={drag.kind} />
            </span>
            <b>{SERVICES[drag.kind].label}</b>
            <small>DROP ON A DISTRICT</small>
          </div>
        )}
      </section>

      <section className="csg-console" aria-label="Night controls">
        <div className="csg-palette">
          {items.map((entry, index) => {
            const spec = SERVICES[entry.kind]
            const used = snapshot.counts[entry.kind]
            const disabled = !canEdit || used >= entry.limit
            return (
              <button
                key={entry.kind}
                type="button"
                className={`csg-card${snapshot.tool === entry.kind ? ' is-selected' : ''}${
                  disabled ? ' is-disabled' : ''
                }`}
                style={{ '--csg-kind': spec.css } as CSSProperties}
                aria-pressed={snapshot.tool === entry.kind}
                disabled={disabled}
                onClick={() => {
                  if (suppressClick.current) return
                  choose(entry.kind)
                }}
                onPointerDown={(event) => cardPointerDown(entry.kind, event)}
                onPointerMove={cardPointerMove}
                onPointerUp={cardPointerUp}
                onPointerCancel={cardPointerCancel}
              >
                <span className="csg-card-top">
                  <span className="csg-card-icon">
                    <ServiceIcon kind={entry.kind} />
                  </span>
                  <b>{spec.cost}</b>
                </span>
                <span className="csg-card-name">{spec.label}</span>
                <span className="csg-card-count">
                  {used}/{entry.limit}
                </span>
                <span className="csg-card-key" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="csg-card-watermark" aria-hidden="true">
                  <ServiceIcon kind={entry.kind} />
                </span>
                <span className="visually-hidden">
                  Service. {spec.cost} credits. {used} of {entry.limit} placed. Press {index + 1}.
                </span>
              </button>
            )
          })}

          <button
            type="button"
            className={`csg-card csg-card-link${snapshot.tool === 'link' ? ' is-selected' : ''}${
              !canEdit ? ' is-disabled' : ''
            }`}
            style={{ '--csg-kind': '#b9a681' } as CSSProperties}
            aria-pressed={snapshot.tool === 'link'}
            disabled={!canEdit}
            onClick={toggleLink}
          >
            <span className="csg-card-top">
              <span className="csg-card-icon">
                <LinkIcon />
              </span>
              <b>{LINK_COST}</b>
            </span>
            <span className="csg-card-name">Link</span>
            <span className="csg-card-count">{snapshot.links} placed</span>
            <span className="csg-card-key" aria-hidden="true">
              L
            </span>
            <span className="csg-card-watermark" aria-hidden="true">
              <LinkIcon />
            </span>
            <span className="visually-hidden">
              Link districts. {LINK_COST} credits. {snapshot.links} placed. Press L.
            </span>
          </button>
        </div>

        <div className="csg-actions">
          <div className={`csg-budget${overBudget ? ' is-over' : ''}`}>
            <span>Budget</span>
            <strong>
              {snapshot.cost}
              <small> / {snapshot.budget} CR</small>
            </strong>
          </div>
          <button
            type="button"
            className="csg-ghost-button"
            onClick={undo}
            disabled={!snapshot.canUndo}
            aria-label="Undo last placement"
          >
            <UndoIcon />
            <span>Undo</span>
          </button>
          <button
            type="button"
            className="csg-ghost-button"
            onClick={restart}
            disabled={snapshot.phase === 'running'}
            aria-label="Restart this night"
          >
            <RestartIcon />
            <span>Restart</span>
          </button>
          <button
            type="button"
            className={`csg-run${snapshot.phase !== 'build' && snapshot.phase !== 'running' ? ' is-next' : ''}`}
            onClick={primaryAction}
            disabled={runDisabled}
          >
            <span>{runLabel}</span>
            <ArrowIcon />
          </button>
        </div>
      </section>

      <p className="csg-keys">
        Aim {focusName} · 1–3 service · L link · arrows move · Enter place · Z undo · R run
      </p>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  )
}

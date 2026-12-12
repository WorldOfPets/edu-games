/**
 * Archipelago — Phaser 4 prototype.
 *
 * The React shell owns the page, HUD and accessible controls. The scene owns
 * the island map, drag interactions, the traffic run and the storm. Rules live
 * in `archipelago-arcade.ts` and are tested without Phaser.
 *
 * Not routed yet. Mount <ArchipelagoGame /> from a route entry to play.
 */
import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import './archipelago-arcade.css'
import {
  LEVELS,
  LEVEL_SECONDS,
  MAX_REPLICAS,
  MIN_REPLICAS,
  RUN_SECONDS,
  SERVICES,
  SERVICE_BY_ID,
  SERVICE_IDS,
  STORM_START,
  ZONES,
  ZONE_BY_ID,
  canRun,
  capacitiesFor,
  costOf,
  createBuild,
  emptyLinks,
  evaluate,
  formatClock,
  formatCost,
  formatPercent,
  linkForPair,
  pathCapacity,
  weakestTier,
} from './archipelago-arcade'
import type {
  Build,
  LevelDef,
  LinkId,
  Links,
  RunResult,
  ServiceId,
  ZoneId,
} from './archipelago-arcade'

type Phase = 'playing' | 'running' | 'resolved' | 'failed' | 'complete'
type OverlayKind = 'none' | 'clear' | 'timeout' | 'complete'
type NoticeTone = 'neutral' | 'good' | 'warn' | 'bad'
type DragSource = 'palette' | 'building'

type ArcadeStats = {
  levelIndex: number
  phase: Phase
  timeLeftMs: number
  build: Build
  links: Links
  selected: ServiceId
  cost: number
  budget: number
  targetSla: number
  liveSla: number
  result: RunResult | null
  runStars: number
  overlay: OverlayKind
  notice: string
  noticeTone: NoticeTone
  noticeKey: number
  canRun: boolean
  stormZone: ZoneId | null
  stormActive: boolean
}

type SceneCallbacks = {
  onStats: (stats: ArcadeStats) => void
  reducedMotion: boolean
}

type SceneData = {
  level?: number
  runStars?: number
}

type IslandView = {
  zone: ZoneId
  x: number
  y: number
  radius: number
  container: Phaser.GameObjects.Container
  grey: Phaser.GameObjects.Graphics
  rain: Phaser.GameObjects.Graphics
  label: Phaser.GameObjects.Text
  bonus: Phaser.GameObjects.Text
  stormBadge: Phaser.GameObjects.Container
  stormCloud: Phaser.GameObjects.Graphics
}

type BuildingView = {
  service: ServiceId
  container: Phaser.GameObjects.Container
  label: Phaser.GameObjects.Text
  replicas: Phaser.GameObjects.Text
  pips: Phaser.GameObjects.Graphics
  selectedRing: Phaser.GameObjects.Graphics
  pressureRing: Phaser.GameObjects.Graphics
  downMark: Phaser.GameObjects.Graphics
  failover: Phaser.GameObjects.Graphics
  x: number
  y: number
}

type PaletteCard = {
  service: ServiceId
  x: number
  y: number
  width: number
  height: number
  container: Phaser.GameObjects.Container
  frame: Phaser.GameObjects.Graphics
  zoneTag: Phaser.GameObjects.Text
  replicaTag: Phaser.GameObjects.Text
}

type DragState = {
  service: ServiceId
  from: DragSource
  startX: number
  startY: number
  moved: boolean
  targetZone: ZoneId | null
  targetService: ServiceId | null
  linkValid: boolean
}

type RoutePoint = Phaser.Math.Vector2

type RouteSegment = {
  points: RoutePoint[]
  lengths: number[]
  total: number
}

type DotState = 'flow' | 'queue' | 'lost' | 'exit'

type Dot = {
  view: Phaser.GameObjects.Arc
  segment: number
  distance: number
  speed: number
  state: DotState
  stoppedAt: ServiceId | null
}

const WIDTH = 720
const HEIGHT = 640
const MONO = "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace"
const SERIF = "Georgia, 'Times New Roman', serif"
const SANS = "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"

const C = {
  bg: 0x06171d,
  bgTop: 0x081f26,
  panel: 0x0a2027,
  panelSoft: 0x0c2830,
  paper: 0xf6f2e8,
  muted: 0x93a8a4,
  dim: 0x7b918d,
  line: 0x264149,
  teal: 0x8fd0c2,
  tealDeep: 0x2f7d78,
  gold: 0xe8b86a,
  coral: 0xe88a6d,
  red: 0xe56248,
  amber: 0xe6a84f,
  grey: 0x536764,
  white: 0xffffff,
} as const

const CSS = {
  paper: '#f6f2e8',
  muted: '#93a8a4',
  dim: '#7b918d',
  teal: '#8fd0c2',
  gold: '#e8b86a',
  coral: '#e88a6d',
  red: '#e56248',
  amber: '#e6a84f',
  grey: '#7d908d',
} as const

const SERVICE_ACCENT: Record<ServiceId, number> = {
  edge: C.coral,
  app: C.teal,
  data: C.gold,
}

const ZONE_LAYOUT: Record<ZoneId, { x: number; y: number; radius: number }> = {
  basalt: { x: 150, y: 246, radius: 82 },
  coral: { x: 542, y: 218, radius: 82 },
  mist: { x: 346, y: 360, radius: 82 },
}

const ZONE_SKIN: Record<
  ZoneId,
  { land: number; landHi: number; sand: number; shallow: number; accent: number }
> = {
  basalt: {
    land: 0x344b48,
    landHi: 0x49625c,
    sand: 0x7a846b,
    shallow: 0x15484b,
    accent: C.gold,
  },
  coral: {
    land: 0x4c4039,
    landHi: 0x66564a,
    sand: 0xc08a6d,
    shallow: 0x1c5657,
    accent: C.coral,
  },
  mist: {
    land: 0x3b4a57,
    landHi: 0x4e6172,
    sand: 0x7d8b86,
    shallow: 0x1a4650,
    accent: 0x9fb8c8,
  },
}

const DOCK = { left: 26, top: 466, width: 668, height: 142, cardY: 534 }
const CARD_WIDTH = 212
const CARD_HEIGHT = 112
const CARD_GAP = 16
const CARD_X = [
  DOCK.left + CARD_WIDTH / 2,
  DOCK.left + CARD_WIDTH + CARD_GAP + CARD_WIDTH / 2,
  DOCK.left + (CARD_WIDTH + CARD_GAP) * 2 + CARD_WIDTH / 2,
]

const ZONE_ORDER: readonly ZoneId[] = ['basalt', 'coral', 'mist']

const INITIAL_STATS: ArcadeStats = {
  levelIndex: 0,
  phase: 'playing',
  timeLeftMs: LEVEL_SECONDS * 1000,
  build: createBuild(),
  links: emptyLinks(),
  selected: 'edge',
  cost: 0,
  budget: LEVELS[0].budget,
  targetSla: LEVELS[0].slaTarget,
  liveSla: 0,
  result: null,
  runStars: 0,
  overlay: 'none',
  notice: 'Drag a service onto an island.',
  noticeTone: 'neutral',
  noticeKey: 0,
  canRun: false,
  stormZone: LEVELS[0].stormZone,
  stormActive: false,
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function drawServiceGlyph(
  g: Phaser.GameObjects.Graphics,
  service: ServiceId,
  x: number,
  y: number,
  color: number,
  scale = 1,
) {
  const s = scale
  g.lineStyle(1.6, color, 0.95)
  if (service === 'edge') {
    g.strokeCircle(x, y, 8 * s)
    g.beginPath()
    g.moveTo(x - 4 * s, y)
    g.lineTo(x + 4 * s, y)
    g.moveTo(x + 1 * s, y - 3 * s)
    g.lineTo(x + 4 * s, y)
    g.lineTo(x + 1 * s, y + 3 * s)
    g.strokePath()
    return
  }
  if (service === 'app') {
    g.beginPath()
    g.moveTo(x, y - 8 * s)
    g.lineTo(x + 8 * s, y)
    g.lineTo(x, y + 8 * s)
    g.lineTo(x - 8 * s, y)
    g.closePath()
    g.strokePath()
    g.fillStyle(color, 0.9)
    g.fillCircle(x, y, 2.2 * s)
    return
  }
  g.strokeRoundedRect(x - 7 * s, y - 8 * s, 14 * s, 16 * s, 3 * s)
  g.lineBetween(x - 7 * s, y - 3 * s, x + 7 * s, y - 3 * s)
  g.lineBetween(x - 7 * s, y + 3 * s, x + 7 * s, y + 3 * s)
}

function drawCloud(g: Phaser.GameObjects.Graphics, color: number, alpha: number) {
  g.fillStyle(color, alpha)
  g.fillCircle(-9, 1, 7)
  g.fillCircle(0, -5, 10)
  g.fillCircle(11, 0, 7)
  g.fillRoundedRect(-16, 0, 32, 8, 4)
  g.lineStyle(1.4, color, alpha)
  g.beginPath()
  g.moveTo(2, 7)
  g.lineTo(-2, 14)
  g.lineTo(4, 14)
  g.lineTo(0, 21)
  g.strokePath()
}

function strokePolyline(
  g: Phaser.GameObjects.Graphics,
  points: readonly { x: number; y: number }[],
  width: number,
  color: number,
  alpha: number,
) {
  if (points.length < 2) return
  g.lineStyle(width, color, alpha)
  g.beginPath()
  g.moveTo(points[0].x, points[0].y)
  for (let index = 1; index < points.length; index += 1) {
    g.lineTo(points[index].x, points[index].y)
  }
  g.strokePath()
}

function islandPoints(radius: number, seed: number): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = []
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2
    const wobble =
      0.9 +
      Math.sin(index * 1.73 + seed) * 0.065 +
      Math.cos(index * 3.17 + seed * 1.7) * 0.035
    points.push({
      x: Math.cos(angle) * radius * wobble,
      y: Math.sin(angle) * radius * wobble * 0.9,
    })
  }
  return points
}

function polygonPath(
  g: Phaser.GameObjects.Graphics,
  points: readonly { x: number; y: number }[],
) {
  g.beginPath()
  g.moveTo(points[0].x, points[0].y)
  for (let index = 1; index < points.length; index += 1) {
    g.lineTo(points[index].x, points[index].y)
  }
  g.closePath()
}

function scaledPoints(
  points: readonly { x: number; y: number }[],
  factor: number,
): { x: number; y: number }[] {
  return points.map((point) => ({ x: point.x * factor, y: point.y * factor }))
}

function curvePoints(
  from: { x: number; y: number },
  to: { x: number; y: number },
  bend: number,
): RoutePoint[] {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.max(1, Math.hypot(dx, dy))
  const nx = -dy / length
  const ny = dx / length
  const midX = (from.x + to.x) / 2 + nx * bend
  const midY = (from.y + to.y) / 2 + ny * bend
  const points: RoutePoint[] = []
  for (let index = 0; index <= 28; index += 1) {
    const t = index / 28
    const one = 1 - t
    points.push(
      new Phaser.Math.Vector2(
        one * one * from.x + 2 * one * t * midX + t * t * to.x,
        one * one * from.y + 2 * one * t * midY + t * t * to.y,
      ),
    )
  }
  return points
}

function buildRouteSegment(points: RoutePoint[]): RouteSegment {
  const lengths = [0]
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const point = points[index]
    lengths.push(
      lengths[lengths.length - 1] + Phaser.Math.Distance.Between(previous.x, previous.y, point.x, point.y),
    )
  }
  return { points, lengths, total: lengths[lengths.length - 1] }
}

function pointOnSegment(segment: RouteSegment, distance: number): Phaser.Math.Vector2 {
  const target = clamp(distance, 0, segment.total)
  let low = 0
  let high = segment.lengths.length - 1
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (segment.lengths[mid] < target) low = mid + 1
    else high = mid
  }
  const index = Math.max(1, low)
  const start = segment.points[index - 1]
  const end = segment.points[index]
  const span = Math.max(0.0001, segment.lengths[index] - segment.lengths[index - 1])
  const t = clamp((target - segment.lengths[index - 1]) / span, 0, 1)
  return new Phaser.Math.Vector2(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t)
}

class ArchipelagoScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean

  private levelIndex = 0
  private level: LevelDef = LEVELS[0]
  private runStars = 0

  private phase: Phase = 'playing'
  private timeLeftMs = LEVEL_SECONDS * 1000
  private lastClockSecond = LEVEL_SECONDS
  private build: Build = createBuild()
  private links: Links = emptyLinks()
  private selected: ServiceId = 'edge'
  private lastResult: RunResult | null = null
  private overlayKind: OverlayKind = 'none'
  private noticeText = ''
  private noticeTone: NoticeTone = 'neutral'
  private noticeKey = 0

  private runTime = 0
  private stormActive = false
  private runIndex = 0
  private spawnAccumulator = 0
  private reportAccumulator = 0
  private waterAccumulator = 0
  private rng!: Phaser.Math.RandomDataGenerator
  private muted = false
  private audio: AudioContext | null = null
  private nextEvent?: Phaser.Time.TimerEvent

  private seaGfx!: Phaser.GameObjects.Graphics
  private waterGfx!: Phaser.GameObjects.Graphics
  private islandLayer!: Phaser.GameObjects.Container
  private linkGfx!: Phaser.GameObjects.Graphics
  private buildingLayer!: Phaser.GameObjects.Container
  private dotLayer!: Phaser.GameObjects.Container
  private paletteLayer!: Phaser.GameObjects.Container
  private fxLayer!: Phaser.GameObjects.Container
  private hudLayer!: Phaser.GameObjects.Container
  private overlayLayer!: Phaser.GameObjects.Container
  private dropGfx!: Phaser.GameObjects.Graphics

  private islands!: Record<ZoneId, IslandView>
  private buildings!: Record<ServiceId, BuildingView>
  private cards!: Record<ServiceId, PaletteCard>

  private levelText!: Phaser.GameObjects.Text
  private titleText!: Phaser.GameObjects.Text
  private stormText!: Phaser.GameObjects.Text
  private statusGfx!: Phaser.GameObjects.Graphics
  private statusText!: Phaser.GameObjects.Text

  private ghost: Phaser.GameObjects.Container | null = null
  private overlay: Phaser.GameObjects.Container | null = null
  private drag: DragState | null = null
  private dots: Dot[] = []
  private queueDots: Dot[] = []
  private route: RouteSegment[] = []
  private pressureService: ServiceId | null = null
  private stormResetEvent?: Phaser.Time.TimerEvent

  constructor(callbacks: SceneCallbacks) {
    super('archipelago-arcade')
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = clamp(Math.round(payload.level ?? 0), 0, LEVELS.length - 1)
    this.runStars = Math.max(0, Math.round(payload.runStars ?? 0))
  }

  create() {
    this.level = LEVELS[this.levelIndex]
    this.phase = 'playing'
    this.timeLeftMs = LEVEL_SECONDS * 1000
    this.lastClockSecond = LEVEL_SECONDS
    this.build = createBuild()
    this.links = emptyLinks()
    this.selected = 'edge'
    this.lastResult = null
    this.overlayKind = 'none'
    this.noticeText = ''
    this.noticeTone = 'neutral'
    this.noticeKey = 0
    this.runTime = 0
    this.stormActive = false
    this.runIndex = 0
    this.spawnAccumulator = 0
    this.reportAccumulator = 0
    this.waterAccumulator = 0
    this.drag = null
    this.dots = []
    this.queueDots = []
    this.route = []
    this.pressureService = null
    this.overlay = null
    this.ghost = null
    this.stormResetEvent = undefined
    this.rng = new Phaser.Math.RandomDataGenerator([String(this.level.seed)])

    this.cameras.main.setBackgroundColor(C.bg)
    this.buildWorld()
    this.buildIslands()
    this.buildPalette()
    this.buildBuildings()
    this.buildHud()
    this.bindInput()
    this.syncWorld(false)
    this.paintWater(0)
    this.setNotice(
      this.level.stormZone
        ? `Storm forecast: ${ZONE_BY_ID[this.level.stormZone].name}.`
        : 'Drag a service onto an island.',
      this.level.stormZone ? 'warn' : 'neutral',
    )
    this.report()
  }

  update(time: number, delta: number) {
    if (typeof document !== 'undefined' && document.hidden) return
    const realDelta = this.game.loop.rawDelta || delta
    const step = Math.min(Math.max(delta, realDelta), 500)

    this.waterAccumulator += step
    if (this.waterAccumulator >= 80) {
      this.waterAccumulator = 0
      this.paintWater(time / 1000)
    }

    this.pulse(time)

    if (this.overlayKind !== 'none') return

    if (this.phase === 'playing' || this.phase === 'running') {
      this.timeLeftMs = Math.max(0, this.timeLeftMs - step)
      const second = Math.ceil(this.timeLeftMs / 1000)
      if (second !== this.lastClockSecond) {
        this.lastClockSecond = second
        this.report()
      }
      if (this.timeLeftMs <= 0) {
        this.failTime()
        return
      }
    }

    if (this.phase !== 'running') return

    this.runTime += step / 1000
    if (
      !this.stormActive &&
      this.level.stormZone !== null &&
      this.runTime >= STORM_START
    ) {
      this.triggerStorm()
    }

    this.spawnDots(step)
    this.updateDots(step)
    this.updatePressure(time)

    this.reportAccumulator += step
    if (this.reportAccumulator >= 240) {
      this.reportAccumulator = 0
      this.report()
    }

    if (this.runTime >= RUN_SECONDS) {
      this.finishRun()
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
  }

  selectService(service: ServiceId) {
    if (this.phase !== 'playing') return
    if (this.selected === service) return
    this.selected = service
    this.syncSelection()
    this.redrawPalette()
    this.playTap()
    this.report()
  }

  placeSelected(zone: ZoneId) {
    this.placeService(this.selected, zone)
  }

  nudgeReplicas(delta: number) {
    if (this.phase !== 'playing') return
    const slot = this.build[this.selected]
    const next = clamp(slot.replicas + delta, MIN_REPLICAS, MAX_REPLICAS)
    if (next === slot.replicas) return
    slot.replicas = next
    this.invalidateResult()
    this.syncWorld(false)
    this.playReplica()
    this.updateReadyNotice()
    this.report()
  }

  toggleLink(link: LinkId) {
    if (this.phase !== 'playing') return
    const def = link === 'edgeApp'
      ? { from: 'edge' as ServiceId, to: 'app' as ServiceId, label: 'LINK → CORE' }
      : { from: 'app' as ServiceId, to: 'data' as ServiceId, label: 'CORE → DATA' }
    if (this.build[def.from].zone === null || this.build[def.to].zone === null) {
      this.setNotice('Place both services first.', 'warn')
      this.report()
      return
    }
    this.links[link] = !this.links[link]
    this.invalidateResult()
    this.syncWorld(true)
    this.playLink()
    this.updateReadyNotice()
    this.report()
  }

  runTraffic() {
    if (this.phase !== 'playing') {
      if (this.phase === 'resolved' || this.phase === 'failed' || this.phase === 'complete') {
        this.advance()
      }
      return
    }
    if (!canRun(this.build, this.links)) {
      const missing = this.build.edge.zone === null ||
        this.build.app.zone === null ||
        this.build.data.zone === null
      this.setNotice(missing ? 'Place all three services.' : 'Connect the chain.', 'warn')
      this.flashMissing()
      this.report()
      return
    }

    this.resetStormVisuals()
    this.clearDots(false)
    this.lastResult = null
    this.phase = 'running'
    this.runTime = 0
    this.spawnAccumulator = 0
    this.reportAccumulator = 0
    this.runIndex += 1
    this.rng = new Phaser.Math.RandomDataGenerator([
      String(this.level.seed + this.runIndex * 97),
    ])
    this.buildRoute()
    this.setNotice('Traffic flowing.', 'neutral')
    this.redrawLinks()
    this.playRun()
    this.report()
  }

  resetLevel() {
    this.scene.restart({ level: this.levelIndex, runStars: this.runStars })
  }

  advance() {
    if (this.overlayKind === 'timeout') {
      this.scene.restart({ level: this.levelIndex, runStars: this.runStars })
      return
    }
    if (this.overlayKind === 'complete') {
      this.scene.restart({ level: 0, runStars: 0 })
      return
    }
    if (this.overlayKind === 'clear') {
      this.scene.restart({ level: this.levelIndex + 1, runStars: this.runStars })
    }
  }

  primaryAction() {
    if (this.overlayKind !== 'none') {
      this.advance()
      return
    }
    if (this.phase === 'playing') {
      this.runTraffic()
      return
    }
    if (this.phase === 'running') return
    this.advance()
  }

  private buildWorld() {
    this.seaGfx = this.add.graphics().setDepth(0)
    this.waterGfx = this.add.graphics().setDepth(1)
    this.islandLayer = this.add.container(0, 0).setDepth(2)
    this.linkGfx = this.add.graphics().setDepth(3)
    this.buildingLayer = this.add.container(0, 0).setDepth(4)
    this.dotLayer = this.add.container(0, 0).setDepth(5)
    this.paletteLayer = this.add.container(0, 0).setDepth(7)
    this.fxLayer = this.add.container(0, 0).setDepth(9)
    this.hudLayer = this.add.container(0, 0).setDepth(10)
    this.overlayLayer = this.add.container(0, 0).setDepth(20)
    this.dropGfx = this.add.graphics()
    this.fxLayer.add(this.dropGfx)

    const g = this.seaGfx
    g.fillStyle(C.bg, 1)
    g.fillRect(0, 0, WIDTH, HEIGHT)
    g.fillStyle(C.bgTop, 0.65)
    g.fillRect(0, 0, WIDTH, 94)
    g.lineStyle(1, C.line, 0.7)
    g.lineBetween(0, 94, WIDTH, 94)

    for (let band = 0; band < 8; band += 1) {
      g.fillStyle(0x08242b, 0.16 + band * 0.02)
      g.fillRect(0, 100 + band * 45, WIDTH, 45)
    }

    for (let index = 0; index < 130; index += 1) {
      const x = (index * 73 + 17) % WIDTH
      const y = 100 + ((index * 41 + 9) % 360)
      g.fillStyle(C.teal, 0.04 + (index % 3) * 0.012)
      g.fillCircle(x, y, index % 5 === 0 ? 1.2 : 0.7)
    }

    for (let index = 0; index < 7; index += 1) {
      g.lineStyle(1, C.teal, 0.035)
      g.strokeCircle(360, 270, 120 + index * 44)
    }

    g.lineStyle(1, C.teal, 0.05)
    for (let x = 24; x < WIDTH; x += 72) g.lineBetween(x, 96, x, 456)
    for (let y = 120; y < 456; y += 64) g.lineBetween(16, y, WIDTH - 16, y)

    g.fillStyle(0x071b21, 0.94)
    g.fillRoundedRect(DOCK.left - 8, DOCK.top, DOCK.width + 16, DOCK.height, 16)
    g.lineStyle(1, C.line, 0.8)
    g.strokeRoundedRect(DOCK.left - 8, DOCK.top, DOCK.width + 16, DOCK.height, 16)
    g.lineStyle(1, C.line, 0.4)
    g.lineBetween(DOCK.left + 6, DOCK.top + 8, DOCK.left + DOCK.width - 6, DOCK.top + 8)

    g.lineStyle(1, C.teal, 0.15)
    g.strokeCircle(664, 428, 14)
    g.lineBetween(664, 408, 664, 448)
    g.lineBetween(644, 428, 684, 428)
    g.fillStyle(C.teal, 0.3)
    g.fillCircle(664, 428, 1.5)

    this.label(34, 18, 'ARCHIPELAGO', 9, CSS.dim).setLetterSpacing(2.4)
  }

  private buildIslands() {
    this.islands = {
      basalt: this.createIsland('basalt'),
      coral: this.createIsland('coral'),
      mist: this.createIsland('mist'),
    }
  }

  private createIsland(zone: ZoneId): IslandView {
    const layout = ZONE_LAYOUT[zone]
    const skin = ZONE_SKIN[zone]
    const seed = zone === 'basalt' ? 1.2 : zone === 'coral' ? 3.8 : 6.1
    const points = islandPoints(layout.radius, seed)
    const container = this.add.container(layout.x, layout.y)
    this.islandLayer.add(container)

    const g = this.add.graphics()
    container.add(g)

    g.fillStyle(0x020c0f, 0.55)
    g.fillEllipse(0, 17, layout.radius * 2.34, layout.radius * 1.26)
    g.fillStyle(skin.shallow, 0.58)
    g.fillEllipse(0, 10, layout.radius * 2.2, layout.radius * 1.2)
    g.lineStyle(1.5, C.teal, 0.15)
    g.strokeEllipse(0, 10, layout.radius * 2.2, layout.radius * 1.2)
    g.lineStyle(1, C.teal, 0.09)
    g.strokeEllipse(0, 13, layout.radius * 2.42, layout.radius * 1.34)

    const sand = scaledPoints(points, 1.04)
    polygonPath(g, sand)
    g.fillStyle(skin.sand, 0.8)
    g.fillPath()
    g.lineStyle(1, C.paper, 0.1)
    g.strokePath()

    polygonPath(g, points)
    g.fillStyle(skin.land, 1)
    g.fillPath()
    g.lineStyle(1.4, C.paper, 0.15)
    g.strokePath()

    const plateau = scaledPoints(points, 0.7)
    polygonPath(g, plateau)
    g.fillStyle(skin.landHi, 0.75)
    g.fillPath()
    g.lineStyle(1, C.paper, 0.06)
    g.strokePath()

    polygonPath(g, scaledPoints(points, 0.44))
    g.lineStyle(1, C.paper, 0.06)
    g.strokePath()

    const rockColor = skin.landHi
    const rockSpots: [number, number, number][] = [
      [-layout.radius * 0.36, -layout.radius * 0.18, 18],
      [layout.radius * 0.24, -layout.radius * 0.34, 14],
      [layout.radius * 0.08, layout.radius * 0.24, 11],
    ]
    rockSpots.forEach(([x, y, size]) => {
      g.fillStyle(0x0a1b1e, 0.32)
      g.fillEllipse(x + 3, y + size * 0.55, size * 1.6, size * 0.55)
      g.beginPath()
      g.moveTo(x - size * 0.7, y + size * 0.45)
      g.lineTo(x - size * 0.2, y - size * 0.75)
      g.lineTo(x + size * 0.35, y - size * 0.1)
      g.lineTo(x + size * 0.75, y + size * 0.45)
      g.closePath()
      g.fillStyle(rockColor, 1)
      g.fillPath()
      g.lineStyle(1, C.paper, 0.12)
      g.strokePath()
    })

    g.lineStyle(1.2, C.paper, 0.16)
    for (let index = 0; index < 7; index += 1) {
      const angle = (index / 7) * Math.PI * 2 + seed
      const x = Math.cos(angle) * layout.radius * 0.62
      const y = Math.sin(angle) * layout.radius * 0.55
      g.lineBetween(x, y, x + 2, y - 5)
    }

    const label = this.label(
      0,
      -layout.radius - 30,
      `${ZONE_BY_ID[zone].letter} · ${ZONE_BY_ID[zone].name}`,
      13,
      CSS.paper,
      { family: MONO, origin: [0.5, 0] },
    )
    label.setLetterSpacing(1.8)
    container.add(label)

    const bonusService = SERVICE_BY_ID[ZONE_BY_ID[zone].bonus]
    const bonusBg = this.add.graphics()
    bonusBg.fillStyle(0x071a20, 0.82)
    bonusBg.fillRoundedRect(-45, layout.radius - 13, 90, 20, 10)
    bonusBg.lineStyle(1, skin.accent, 0.36)
    bonusBg.strokeRoundedRect(-45, layout.radius - 13, 90, 20, 10)
    container.add(bonusBg)
    const bonus = this.label(
      0,
      layout.radius - 8,
      `${bonusService.label} +25%`,
      8,
      zone === 'mist' ? '#c4d4dc' : CSS.gold,
      { family: MONO, origin: [0.5, 0] },
    )
    bonus.setLetterSpacing(0.8)
    container.add(bonus)

    const grey = this.add.graphics()
    polygonPath(grey, points)
    grey.fillStyle(0x28383b, 0.78)
    grey.fillPath()
    grey.lineStyle(1.4, 0x8fa09d, 0.35)
    grey.strokePath()
    grey.setAlpha(0)
    container.add(grey)

    const rain = this.add.graphics()
    for (let index = 0; index < 24; index += 1) {
      const x = -layout.radius + ((index * 31) % (layout.radius * 2))
      const y = -layout.radius + ((index * 23) % (layout.radius * 1.7))
      rain.lineStyle(1, 0xdbe8e5, 0.24 + (index % 4) * 0.06)
      rain.lineBetween(x, y, x - 8, y + 14)
    }
    rain.lineStyle(1.4, 0xf6f2e8, 0.5)
    rain.beginPath()
    rain.moveTo(6, -layout.radius * 0.6)
    rain.lineTo(-8, -layout.radius * 0.3)
    rain.lineTo(2, -layout.radius * 0.3)
    rain.lineTo(-10, layout.radius * 0.08)
    rain.strokePath()
    rain.setAlpha(0)
    container.add(rain)

    const stormBadge = this.add.container(0, -layout.radius - 71)
    const stormCloud = this.add.graphics()
    drawCloud(stormCloud, C.coral, 0.9)
    stormBadge.add(stormCloud)
    const stormLabel = this.label(0, 22, 'STORM', 8, CSS.coral, {
      family: MONO,
      origin: [0.5, 0],
    })
    stormLabel.setLetterSpacing(1.2)
    stormBadge.add(stormLabel)
    stormBadge.setVisible(this.level.stormZone === zone)
    container.add(stormBadge)

    return {
      zone,
      x: layout.x,
      y: layout.y,
      radius: layout.radius,
      container,
      grey,
      rain,
      label,
      bonus,
      stormBadge,
      stormCloud,
    }
  }

  private buildPalette() {
    this.cards = {
      edge: this.createCard('edge', CARD_X[0]),
      app: this.createCard('app', CARD_X[1]),
      data: this.createCard('data', CARD_X[2]),
    }
  }

  private createCard(service: ServiceId, x: number): PaletteCard {
    const def = SERVICE_BY_ID[service]
    const accent = SERVICE_ACCENT[service]
    const container = this.add.container(x, DOCK.cardY)
    this.paletteLayer.add(container)

    const frame = this.add.graphics()
    container.add(frame)

    const iconBox = this.add.graphics()
    iconBox.fillStyle(0x06171d, 0.9)
    iconBox.fillRoundedRect(-88, -40, 40, 40, 9)
    iconBox.lineStyle(1, accent, 0.55)
    iconBox.strokeRoundedRect(-88, -40, 40, 40, 9)
    container.add(iconBox)

    const glyph = this.add.graphics()
    drawServiceGlyph(glyph, service, -68, -20, accent, 1.15)
    container.add(glyph)

    const label = this.label(-34, -35, def.label, 15, CSS.paper, { family: MONO })
    label.setLetterSpacing(1.6)
    container.add(label)
    const name = this.label(-34, -16, def.name, 9, CSS.dim, { family: SANS })
    container.add(name)
    const stats = this.label(
      -34,
      9,
      `${def.baseCapacity} rps  ·  ${formatCost(def.cost)}`,
      9,
      CSS.muted,
      { family: MONO },
    )
    container.add(stats)

    const grip = this.add.graphics()
    grip.fillStyle(C.dim, 0.6)
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        grip.fillCircle(85 + col * 6, -6 + row * 7, 1.4)
      }
    }
    container.add(grip)

    const zoneTag = this.label(86, -45, '—', 10, CSS.dim, {
      family: MONO,
      origin: [1, 0],
    })
    container.add(zoneTag)

    const replicaTag = this.label(86, 35, '×1', 10, CSS.dim, {
      family: MONO,
      origin: [1, 0],
    })
    container.add(replicaTag)

    return {
      service,
      x,
      y: DOCK.cardY,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      container,
      frame,
      zoneTag,
      replicaTag,
    }
  }

  private buildBuildings() {
    this.buildings = {
      edge: this.createBuilding('edge'),
      app: this.createBuilding('app'),
      data: this.createBuilding('data'),
    }
  }

  private createBuilding(service: ServiceId): BuildingView {
    const def = SERVICE_BY_ID[service]
    const accent = SERVICE_ACCENT[service]
    const container = this.add.container(0, 0).setVisible(false)
    this.buildingLayer.add(container)

    const plate = this.add.graphics()
    plate.fillStyle(0x020c0f, 0.45)
    plate.fillEllipse(0, 30, 92, 24)
    plate.fillStyle(0x0a2027, 0.98)
    plate.fillRoundedRect(-42, -32, 84, 64, 10)
    plate.lineStyle(1.4, accent, 0.72)
    plate.strokeRoundedRect(-42, -32, 84, 64, 10)
    plate.fillStyle(accent, 0.9)
    plate.fillRoundedRect(-42, -32, 84, 3, 1.5)
    container.add(plate)

    const glyph = this.add.graphics()
    drawServiceGlyph(glyph, service, -22, -8, accent, 1.08)
    container.add(glyph)

    const label = this.label(4, -18, def.label, 13, CSS.paper, { family: MONO })
    label.setLetterSpacing(1.2)
    container.add(label)
    const capacity = this.label(4, 1, `${def.baseCapacity} rps`, 8, CSS.dim, {
      family: MONO,
    })
    container.add(capacity)

    const pips = this.add.graphics()
    container.add(pips)
    const replicas = this.label(35, 15, '×1', 9, CSS.muted, {
      family: MONO,
      origin: [1, 0],
    })
    container.add(replicas)

    const selectedRing = this.add.graphics()
    selectedRing.lineStyle(2, C.teal, 0.9)
    selectedRing.strokeRoundedRect(-48, -38, 96, 76, 13)
    selectedRing.setVisible(false)
    container.add(selectedRing)

    const pressureRing = this.add.graphics()
    pressureRing.lineStyle(1.6, C.amber, 0.85)
    pressureRing.strokeRoundedRect(-48, -38, 96, 76, 13)
    pressureRing.setVisible(false)
    container.add(pressureRing)

    const downMark = this.add.graphics()
    downMark.lineStyle(2.4, C.red, 0.95)
    downMark.lineBetween(-14, -14, 14, 14)
    downMark.lineBetween(14, -14, -14, 14)
    downMark.setVisible(false)
    container.add(downMark)

    const failover = this.add.graphics()
    failover.lineStyle(1.5, C.teal, 0.8)
    failover.strokeCircle(0, 0, 42)
    failover.fillStyle(C.teal, 0.9)
    failover.fillCircle(35, -25, 3)
    failover.setVisible(false)
    container.add(failover)

    return {
      service,
      container,
      label,
      replicas,
      pips,
      selectedRing,
      pressureRing,
      downMark,
      failover,
      x: 0,
      y: 0,
    }
  }

  private buildHud() {
    this.levelText = this.label(34, 37, '', 9, CSS.muted, { family: MONO })
    this.levelText.setLetterSpacing(1.8)
    this.hudLayer.add(this.levelText)

    this.titleText = this.label(34, 49, '', 24, CSS.paper, {
      family: SERIF,
    })
    this.hudLayer.add(this.titleText)

    this.stormText = this.label(686, 33, '', 9, CSS.teal, {
      family: MONO,
      origin: [1, 0],
    })
    this.stormText.setLetterSpacing(1.4)
    this.hudLayer.add(this.stormText)

    this.statusGfx = this.add.graphics()
    this.hudLayer.add(this.statusGfx)
    this.statusText = this.label(360, 78, '', 10, CSS.paper, {
      family: MONO,
      origin: [0.5, 0],
    })
    this.hudLayer.add(this.statusText)
  }

  private bindInput() {
    this.input.on('pointerdown', this.onPointerDown, this)
    this.input.on('pointermove', this.onPointerMove, this)
    this.input.on('pointerup', this.onPointerUp, this)
    this.input.on('pointerupoutside', this.onPointerUp, this)
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)
  }

  private onShutdown() {
    this.input.off('pointerdown', this.onPointerDown, this)
    this.input.off('pointermove', this.onPointerMove, this)
    this.input.off('pointerup', this.onPointerUp, this)
    this.input.off('pointerupoutside', this.onPointerUp, this)
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.nextEvent?.remove(false)
    this.nextEvent = undefined
    this.stormResetEvent?.remove(false)
    this.stormResetEvent = undefined
    this.overlay?.destroy(true)
    this.overlay = null
    this.ghost?.destroy(true)
    this.ghost = null
    this.dots = []
    this.queueDots = []
  }

  private onDestroy() {
    this.audio?.close()
    this.audio = null
  }

  private onPointerDown(pointer: Phaser.Input.Pointer) {
    if (this.overlayKind !== 'none') {
      this.primaryAction()
      return
    }
    if (this.phase !== 'playing') return

    const card = this.cardAt(pointer.x, pointer.y)
    if (card) {
      this.selectService(card)
      this.beginDrag(card, 'palette', pointer)
      return
    }

    const service = this.buildingAt(pointer.x, pointer.y)
    if (service) {
      this.selectService(service)
      this.beginDrag(service, 'building', pointer)
      return
    }

    const zone = this.islandAt(pointer.x, pointer.y)
    if (zone) {
      this.placeService(this.selected, zone)
    }
  }

  private onPointerMove(pointer: Phaser.Input.Pointer) {
    if (!this.drag) return
    const distance = Phaser.Math.Distance.Between(
      this.drag.startX,
      this.drag.startY,
      pointer.x,
      pointer.y,
    )
    if (!this.drag.moved && distance > 7) {
      this.drag.moved = true
      this.showGhost(this.drag.service)
    }
    if (!this.drag.moved) return

    this.updateGhost(pointer.x, pointer.y)
    this.detectDropTarget(pointer.x, pointer.y)
    this.drawDropTarget()
  }

  private onPointerUp(_pointer: Phaser.Input.Pointer) {
    const drag = this.drag
    if (!drag) return
    this.drag = null
    this.destroyGhost()
    this.dropGfx.clear()

    if (!drag.moved) {
      this.report()
      return
    }

    if (drag.targetService !== null) {
      const link = linkForPair(drag.service, drag.targetService)
      if (link !== null) {
        this.createLink(link)
      } else {
        this.setNotice('Link needs CORE in between.', 'warn')
        this.playWrong()
        this.report()
      }
      return
    }

    if (drag.targetZone !== null) {
      this.placeService(drag.service, drag.targetZone)
      return
    }

    this.report()
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null
    const active = document.activeElement as HTMLElement | null
    const formTags = ['INPUT', 'TEXTAREA', 'SELECT']
    if (target && formTags.includes(target.tagName)) return
    if (active && formTags.includes(active.tagName)) return
    if (event.ctrlKey || event.metaKey || event.altKey) return

    if (event.code === 'Space' || event.code === 'Enter') {
      const tag = target?.tagName
      const activeTag = active?.tagName
      if (tag === 'BUTTON' || tag === 'A' || activeTag === 'BUTTON' || activeTag === 'A') {
        return
      }
      event.preventDefault()
      if (event.repeat) return
      this.primaryAction()
      return
    }

    if (this.overlayKind !== 'none') return

    if (event.key === '1' || event.key === '2' || event.key === '3') {
      event.preventDefault()
      this.selectService(SERVICE_IDS[Number(event.key) - 1])
      return
    }

    const key = event.key.toLowerCase()
    if (key === 'a' || key === 'b' || key === 'c') {
      if (this.phase !== 'playing') return
      event.preventDefault()
      const zone = key === 'a' ? 'basalt' : key === 'b' ? 'coral' : 'mist'
      this.placeService(this.selected, zone)
      return
    }

    if (key === 'l') {
      if (this.phase !== 'playing') return
      event.preventDefault()
      this.connectNext()
      return
    }

    if (key === '+' || key === '=' || event.key === 'ArrowUp') {
      if (this.phase !== 'playing') return
      event.preventDefault()
      this.nudgeReplicas(1)
      return
    }
    if (key === '-' || key === '_' || event.key === 'ArrowDown') {
      if (this.phase !== 'playing') return
      event.preventDefault()
      this.nudgeReplicas(-1)
      return
    }

    if (key === 'r') {
      event.preventDefault()
      this.resetLevel()
    }
  }

  private beginDrag(service: ServiceId, from: DragSource, pointer: Phaser.Input.Pointer) {
    if (this.phase !== 'playing') return
    this.drag = {
      service,
      from,
      startX: pointer.x,
      startY: pointer.y,
      moved: false,
      targetZone: null,
      targetService: null,
      linkValid: false,
    }
  }

  private detectDropTarget(x: number, y: number) {
    if (!this.drag) return
    const service = this.buildingAt(x, y)
    this.drag.targetService = null
    this.drag.targetZone = null
    this.drag.linkValid = false

    if (this.drag.from === 'building' && service !== null && service !== this.drag.service) {
      this.drag.targetService = service
      this.drag.linkValid = linkForPair(this.drag.service, service) !== null
      return
    }

    if (service !== null) {
      const zone = this.build[service].zone
      if (zone !== null) {
        this.drag.targetZone = zone
        return
      }
    }

    this.drag.targetZone = this.islandAt(x, y)
  }

  private drawDropTarget() {
    if (!this.drag || !this.drag.moved) return
    const g = this.dropGfx
    g.clear()
    if (this.drag.targetService !== null) {
      const target = this.buildings[this.drag.targetService]
      const valid = this.drag.linkValid
      g.lineStyle(2, valid ? C.gold : C.coral, valid ? 0.9 : 0.8)
      g.strokeCircle(target.x, target.y, 54)
      g.lineStyle(1, valid ? C.gold : C.coral, 0.32)
      g.strokeCircle(target.x, target.y, 64)
      if (valid) {
        const source = this.build[this.drag.service].zone
        if (source !== null) {
          const sourcePos = this.servicePosition(this.drag.service)
          const points = curvePoints(sourcePos, { x: target.x, y: target.y }, 18)
          strokePolyline(g, points, 1.6, C.gold, 0.55)
        }
      }
      return
    }
    if (this.drag.targetZone !== null) {
      const island = this.islands[this.drag.targetZone]
      g.fillStyle(C.teal, 0.06)
      g.fillCircle(island.x, island.y, island.radius + 12)
      g.lineStyle(1.6, C.teal, 0.75)
      g.strokeCircle(island.x, island.y, island.radius + 12)
      g.lineStyle(1, C.teal, 0.28)
      g.strokeCircle(island.x, island.y, island.radius + 20)
    }
  }

  private showGhost(service: ServiceId) {
    this.destroyGhost()
    const accent = SERVICE_ACCENT[service]
    const container = this.add.container(0, 0)
    const g = this.add.graphics()
    g.fillStyle(0x071a20, 0.96)
    g.fillRoundedRect(-44, -30, 88, 60, 10)
    g.lineStyle(1.5, accent, 0.9)
    g.strokeRoundedRect(-44, -30, 88, 60, 10)
    g.fillStyle(accent, 0.9)
    g.fillRoundedRect(-44, -30, 88, 3, 1.5)
    container.add(g)
    const glyph = this.add.graphics()
    drawServiceGlyph(glyph, service, -22, -3, accent, 1)
    container.add(glyph)
    const label = this.label(2, -12, SERVICE_BY_ID[service].label, 12, CSS.paper, {
      family: MONO,
    })
    label.setLetterSpacing(1.2)
    container.add(label)
    container.setAlpha(0.9)
    container.setScale(1.03)
    this.ghost = container
    this.fxLayer.add(container)
  }

  private updateGhost(x: number, y: number) {
    if (!this.ghost) return
    this.ghost.setPosition(x, y - 18)
  }

  private destroyGhost() {
    this.ghost?.destroy(true)
    this.ghost = null
  }

  private placeService(service: ServiceId, zone: ZoneId) {
    if (this.phase !== 'playing') return
    const slot = this.build[service]
    if (slot.zone === zone) {
      this.setNotice(`${SERVICE_BY_ID[service].label} already here.`, 'neutral')
      this.report()
      return
    }

    const occupant = SERVICE_IDS.find(
      (id) => id !== service && this.build[id].zone === zone,
    )
    if (occupant) {
      const oldZone = slot.zone
      if (oldZone !== null) {
        this.build[occupant].zone = oldZone
      } else {
        const free = ZONE_ORDER.find(
          (candidate) =>
            candidate !== zone &&
            SERVICE_IDS.every(
              (id) => id === service || id === occupant || this.build[id].zone !== candidate,
            ),
        )
        this.build[occupant].zone = free ?? null
      }
    }

    slot.zone = zone
    this.selected = service
    this.invalidateResult()
    this.syncWorld(true)
    this.playPlace()
    this.updateReadyNotice()
    this.report()
  }

  private createLink(link: LinkId) {
    if (this.links[link]) {
      this.setNotice('Already linked.', 'neutral')
      this.playTap()
      this.report()
      return
    }
    this.links[link] = true
    this.selected = link === 'edgeApp' ? 'edge' : 'app'
    this.invalidateResult()
    this.syncWorld(true)
    this.playLink()
    this.updateReadyNotice()
    this.report()
  }

  private connectNext() {
    if (this.build.edge.zone === null || this.build.app.zone === null) {
      this.setNotice('Place LINK and CORE first.', 'warn')
      this.report()
      return
    }
    if (!this.links.edgeApp) {
      this.createLink('edgeApp')
      return
    }
    if (this.build.app.zone === null || this.build.data.zone === null) {
      this.setNotice('Place CORE and DATA first.', 'warn')
      this.report()
      return
    }
    if (!this.links.appData) {
      this.createLink('appData')
      return
    }
    this.setNotice('Chain linked.', 'good')
    this.playTap()
    this.report()
  }

  private syncWorld(animate: boolean) {
    SERVICE_IDS.forEach((service) => {
      const slot = this.build[service]
      const view = this.buildings[service]
      const card = this.cards[service]
      if (slot.zone === null) {
        view.container.setVisible(false)
      } else {
        const position = this.zonePosition(slot.zone)
        view.x = position.x
        view.y = position.y
        const wasVisible = view.container.visible
        view.container.setVisible(true)
        if (!wasVisible) {
          view.container.setPosition(position.x, position.y)
          if (animate && !this.reducedMotion) {
            view.container.setScale(0.55).setAlpha(0)
            this.tweens.add({
              targets: view.container,
              scale: 1,
              alpha: 1,
              duration: 260,
              ease: 'Back.easeOut',
            })
          } else {
            view.container.setScale(1).setAlpha(1)
          }
          if (animate) this.splashAt(position.x, position.y, SERVICE_ACCENT[service])
        } else if (animate && !this.reducedMotion) {
          this.tweens.add({
            targets: view.container,
            x: position.x,
            y: position.y,
            duration: 220,
            ease: 'Cubic.easeOut',
          })
        } else {
          view.container.setPosition(position.x, position.y)
        }
      }

      view.replicas.setText(`×${slot.replicas}`)
      view.pips.clear()
      for (let index = 0; index < MAX_REPLICAS; index += 1) {
        const filled = index < slot.replicas
        view.pips.fillStyle(filled ? SERVICE_ACCENT[service] : 0x33484b, filled ? 1 : 0.8)
        view.pips.fillCircle(-10 + index * 10, 22, 2.6)
      }

      card.zoneTag.setText(slot.zone === null ? '—' : ZONE_BY_ID[slot.zone].letter)
      card.zoneTag.setColor(slot.zone === null ? CSS.dim : CSS.gold)
      card.replicaTag.setText(`×${slot.replicas}`)
      card.replicaTag.setColor(slot.replicas > 1 ? CSS.teal : CSS.dim)
    })

    this.updateStormState(false)
    this.redrawPalette()
    this.updatePressure(this.time.now)
    this.redrawLinks()
    this.syncSelection()
    this.updateHud()
  }

  private updateStormState(animate: boolean) {
    ZONE_ORDER.forEach((zone) => {
      const island = this.islands[zone]
      const isStormed = this.stormActive && this.level.stormZone === zone
      const target = isStormed ? 1 : 0
      if (animate && !this.reducedMotion) {
        this.tweens.add({ targets: island.grey, alpha: target, duration: 260 })
        this.tweens.add({ targets: island.rain, alpha: target * 0.75, duration: 300 })
      } else {
        island.grey.setAlpha(target)
        island.rain.setAlpha(target * 0.75)
      }
      island.label.setColor(isStormed ? '#8b9d99' : CSS.paper)
      island.bonus.setColor(isStormed ? '#8b9d99' : zone === 'mist' ? '#c4d4dc' : CSS.gold)
      island.stormBadge.setVisible(this.level.stormZone === zone)
      if (isStormed) {
        island.stormBadge.setAlpha(1)
      }
    })

    SERVICE_IDS.forEach((service) => {
      const view = this.buildings[service]
      const zone = this.build[service].zone
      const onStorm = this.stormActive && zone !== null && zone === this.level.stormZone
      const survives = onStorm && this.build[service].replicas > 1
      const dies = onStorm && this.build[service].replicas === 1
      view.downMark.setVisible(dies)
      view.failover.setVisible(survives)
      if (dies) {
        view.container.setAlpha(0.46)
      } else {
        view.container.setAlpha(1)
      }
    })
  }

  private syncSelection() {
    SERVICE_IDS.forEach((service) => {
      const view = this.buildings[service]
      const selected = service === this.selected && this.build[service].zone !== null
      view.selectedRing.setVisible(selected)
    })
    this.redrawPalette()
  }

  private redrawPalette() {
    SERVICE_IDS.forEach((service) => {
      const card = this.cards[service]
      const accent = SERVICE_ACCENT[service]
      const selected = service === this.selected
      const placed = this.build[service].zone !== null
      card.frame.clear()
      card.frame.fillStyle(selected ? 0x0d2d33 : 0x091f26, 0.96)
      card.frame.fillRoundedRect(
        -CARD_WIDTH / 2,
        -CARD_HEIGHT / 2,
        CARD_WIDTH,
        CARD_HEIGHT,
        12,
      )
      card.frame.lineStyle(selected ? 1.6 : 1, selected ? C.teal : C.line, selected ? 1 : 0.9)
      card.frame.strokeRoundedRect(
        -CARD_WIDTH / 2,
        -CARD_HEIGHT / 2,
        CARD_WIDTH,
        CARD_HEIGHT,
        12,
      )
      card.frame.fillStyle(accent, placed ? 0.9 : 0.45)
      card.frame.fillRoundedRect(
        -CARD_WIDTH / 2,
        -CARD_HEIGHT / 2,
        CARD_WIDTH,
        3,
        1.5,
      )
      card.container.setAlpha(1)
    })
  }

  private redrawLinks() {
    const g = this.linkGfx
    g.clear()

    const weak = this.phase === 'running'
      ? this.pressureService
      : this.lastResult?.bottleneck ?? null

    const linkIds: LinkId[] = ['edgeApp', 'appData']
    linkIds.forEach((link) => {
      if (!this.links[link]) return
      const pair = link === 'edgeApp' ? ['edge', 'app'] as [ServiceId, ServiceId] : ['app', 'data'] as [ServiceId, ServiceId]
      if (this.build[pair[0]].zone === null || this.build[pair[1]].zone === null) return
      const from = this.servicePosition(pair[0])
      const to = this.servicePosition(pair[1])
      const down = this.stormActive && this.level.stormZone !== null
        ? (this.build[pair[0]].zone === this.level.stormZone && this.build[pair[0]].replicas === 1) ||
          (this.build[pair[1]].zone === this.level.stormZone && this.build[pair[1]].replicas === 1)
        : false
      const isWeak = !down && weak !== null && (weak === pair[0] || weak === pair[1])
      const points = curvePoints(from, to, link === 'edgeApp' ? 24 : -20)
      const segment = buildRouteSegment(points)
      const color = down ? C.grey : isWeak ? C.amber : C.teal
      strokePolyline(g, points, 7, color, down ? 0.03 : 0.07)
      strokePolyline(g, points, 2, color, down ? 0.22 : 0.7)

      if (this.phase === 'running' && !down) {
        for (let index = 1; index <= 4; index += 1) {
          const point = pointOnSegment(segment, (index / 5) * segment.total)
          g.fillStyle(isWeak ? C.amber : C.teal, 0.45)
          g.fillCircle(point.x, point.y, 1.3)
        }
      } else {
        for (let index = 1; index <= 3; index += 1) {
          const point = pointOnSegment(segment, (index / 4) * segment.total)
          g.fillStyle(color, down ? 0.2 : 0.35)
          g.fillCircle(point.x, point.y, 1.2)
        }
      }

      if (down) {
        const mid = pointOnSegment(segment, segment.total * 0.5)
        g.lineStyle(1.6, C.red, 0.7)
        g.strokeCircle(mid.x, mid.y, 8)
        g.lineBetween(mid.x - 4, mid.y - 4, mid.x + 4, mid.y + 4)
        g.lineBetween(mid.x + 4, mid.y - 4, mid.x - 4, mid.y + 4)
      }
    })
  }

  private updatePressure(time: number) {
    let weak: ServiceId | null = null
    if (canRun(this.build, this.links)) {
      const capacity = pathCapacity(
        this.build,
        this.links,
        this.level.stormZone,
        this.stormActive,
      )
      if (capacity < this.level.traffic) {
        weak = weakestTier(this.build, this.level.stormZone, this.stormActive)
      }
    }
    const changed = weak !== this.pressureService
    this.pressureService = weak
    const alpha = this.reducedMotion ? 0.7 : 0.45 + (Math.sin(time / 220) + 1) * 0.22
    SERVICE_IDS.forEach((service) => {
      const view = this.buildings[service]
      const show = weak === service && this.build[service].zone !== null
      view.pressureRing.setVisible(show)
      view.pressureRing.setAlpha(show ? alpha : 0)
    })
    if (changed) this.redrawLinks()
  }

  private buildRoute() {
    this.route = []
    if (!canRun(this.build, this.links)) return
    const edge = this.servicePosition('edge')
    const app = this.servicePosition('app')
    const data = this.servicePosition('data')
    this.route = [
      buildRouteSegment(curvePoints(edge, app, 24)),
      buildRouteSegment(curvePoints(app, data, -20)),
    ]
  }

  private spawnDots(step: number) {
    if (this.route.length === 0) return
    const interval = 1000 / 12
    this.spawnAccumulator += step
    while (this.spawnAccumulator >= interval && this.dots.length < 85) {
      this.spawnAccumulator -= interval
      this.spawnDot()
    }
  }

  private spawnDot() {
    const segment = this.route[0]
    if (!segment) return
    const start = segment.points[0]
    const jitterX = this.rng.between(-5, 5)
    const jitterY = this.rng.between(-5, 5)
    const view = this.add.circle(start.x + jitterX, start.y + jitterY, 3.1, C.teal, 0.9)
    this.dotLayer.add(view)
    const dot: Dot = {
      view,
      segment: 0,
      distance: 0,
      speed: this.rng.between(180, 235),
      state: 'flow',
      stoppedAt: null,
    }
    this.dots.push(dot)
    this.decideAt(dot, 'edge')
  }

  private decideAt(dot: Dot, service: ServiceId): boolean {
    if (this.phase !== 'running' || dot.state !== 'flow') return false
    if (!canRun(this.build, this.links)) return false
    const capacities = capacitiesFor(this.build, this.level.stormZone, this.stormActive)
    const capacity = Math.min(capacities.edge, capacities.app, capacities.data)
    if (capacity >= this.level.traffic) return true
    const weak = weakestTier(this.build, this.level.stormZone, this.stormActive)
    if (weak !== service) return true

    if (capacities[service] === 0) {
      this.dropDot(dot, service)
      return false
    }
    if (this.rng.frac() < capacity / this.level.traffic) return true
    this.queueDot(dot, service)
    return false
  }

  private queueDot(dot: Dot, service: ServiceId) {
    if (dot.state !== 'flow') return
    dot.state = 'queue'
    dot.stoppedAt = service
    const center = this.servicePosition(service)
    const index = this.queueDots.length
    const angle = -1.05 + (index % 6) * 0.22
    const radius = 44 + Math.floor(index / 6) * 10
    dot.view.setFillStyle(C.amber, 0.92)
    dot.view.setPosition(
      center.x + Math.cos(angle) * radius,
      center.y + 12 + Math.sin(angle) * radius * 0.6,
    )
    this.queueDots.push(dot)
    if (this.queueDots.length > 13) {
      const oldest = this.queueDots.shift()
      if (oldest) this.fadeQueueDot(oldest)
    }
    this.playQueueTick()
  }

  private dropDot(dot: Dot, service: ServiceId) {
    if (dot.state !== 'flow') return
    dot.state = 'lost'
    dot.stoppedAt = service
    dot.view.setFillStyle(C.coral, 0.95)
    const view = dot.view
    if (this.reducedMotion) {
      view.destroy()
      this.removeDot(dot)
      return
    }
    this.tweens.add({
      targets: view,
      y: view.y + 30,
      alpha: 0,
      duration: 600,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        view.destroy()
        this.removeDot(dot)
      },
    })
  }

  private fadeQueueDot(dot: Dot) {
    if (this.reducedMotion) {
      dot.view.destroy()
      this.removeDot(dot)
      return
    }
    this.tweens.add({
      targets: dot.view,
      alpha: 0,
      scale: 0.5,
      duration: 300,
      onComplete: () => {
        dot.view.destroy()
        this.removeDot(dot)
      },
    })
  }

  private updateDots(step: number) {
    const seconds = step / 1000
    for (let index = this.dots.length - 1; index >= 0; index -= 1) {
      const dot = this.dots[index]
      if (dot.state !== 'flow') continue
      let remaining = dot.speed * seconds
      while (remaining > 0 && dot.state === 'flow') {
        const segment = this.route[dot.segment]
        if (!segment) {
          this.exitDot(dot)
          break
        }
        const target = dot.distance + remaining
        if (target >= segment.total) {
          remaining -= segment.total - dot.distance
          dot.distance = segment.total
          const end = pointOnSegment(segment, segment.total)
          dot.view.setPosition(end.x, end.y)
          const serviceAtEnd: ServiceId = dot.segment === 0 ? 'app' : 'data'
          const keepsGoing = this.decideAt(dot, serviceAtEnd)
          if (!keepsGoing) break
          dot.segment += 1
          dot.distance = 0
          if (dot.segment >= this.route.length) {
            this.exitDot(dot)
            break
          }
        } else {
          dot.distance = target
          const position = pointOnSegment(segment, dot.distance)
          dot.view.setPosition(position.x, position.y)
          remaining = 0
        }
      }
    }
  }

  private exitDot(dot: Dot) {
    if (dot.state !== 'flow') return
    dot.state = 'exit'
    const view = dot.view
    this.removeDot(dot)
    if (this.reducedMotion) {
      view.destroy()
      return
    }
    const data = this.servicePosition('data')
    this.tweens.add({
      targets: view,
      x: data.x + 42,
      y: data.y - 26,
      alpha: 0,
      scale: 0.6,
      duration: 500,
      ease: 'Cubic.easeOut',
      onComplete: () => view.destroy(),
    })
  }

  private removeDot(dot: Dot) {
    this.dots = this.dots.filter((entry) => entry !== dot)
    this.queueDots = this.queueDots.filter((entry) => entry !== dot)
  }

  private clearDots(fade: boolean) {
    const all = [...this.dots]
    this.dots = []
    this.queueDots = []
    all.forEach((dot) => {
      if (fade && !this.reducedMotion) {
        this.tweens.add({
          targets: dot.view,
          alpha: 0,
          duration: 260,
          onComplete: () => dot.view.destroy(),
        })
      } else {
        dot.view.destroy()
      }
    })
  }

  private triggerStorm() {
    if (!this.level.stormZone) return
    this.stormActive = true
    this.updateStormState(true)
    const island = this.islands[this.level.stormZone]
    if (!this.reducedMotion) {
      this.cameras.main.shake(180, 0.006)
      const flash = this.add.rectangle(360, 300, WIDTH, HEIGHT, 0xe6f1ee, 0.16)
      flash.setDepth(16)
      this.fxLayer.add(flash)
      this.tweens.add({
        targets: flash,
        alpha: 0,
        duration: 260,
        onComplete: () => flash.destroy(),
      })
    }
    island.stormCloud.setAlpha(1)
    this.setNotice(`Storm · ${ZONE_BY_ID[this.level.stormZone].name}`, 'bad')
    this.playStorm()
    this.updatePressure(this.time.now)
    this.redrawLinks()
    this.report()
  }

  private resetStormVisuals() {
    if (!this.stormActive && !this.level.stormZone) return
    this.stormActive = false
    this.updateStormState(true)
    this.stormResetEvent?.remove(false)
    this.stormResetEvent = undefined
    this.updatePressure(this.time.now)
    this.redrawLinks()
  }

  private finishRun() {
    if (this.phase !== 'running') return
    const result = evaluate(this.build, this.links, this.level)
    this.lastResult = result
    this.clearDots(true)
    this.pressureService = null

    if (result.passed) {
      this.runStars += result.stars
      const final = this.levelIndex >= LEVELS.length - 1
      this.phase = final ? 'complete' : 'resolved'
      this.overlayKind = final ? 'complete' : 'clear'
      this.setNotice(
        final
          ? `Archipelago held · ${this.runStars}/9 stars.`
          : `SLA held · ${result.stars} stars.`,
        'good',
      )
      this.playClear()
      this.showOverlay(this.overlayKind, result)
    } else {
      this.phase = 'playing'
      this.overlayKind = 'none'
      this.setNotice(result.reason, result.sla < this.level.slaTarget ? 'bad' : 'warn')
      this.playFail()
      if (!this.reducedMotion) this.cameras.main.shake(150, 0.003)
      this.stormResetEvent = this.time.delayedCall(1300, () => this.resetStormVisuals())
      this.pulseBottleneck(result)
    }
    this.redrawLinks()
    this.report()
  }

  private failTime() {
    if (this.phase === 'failed' || this.phase === 'resolved' || this.phase === 'complete') return
    this.timeLeftMs = 0
    this.phase = 'failed'
    this.overlayKind = 'timeout'
    this.clearDots(false)
    this.setNotice('Time up.', 'bad')
    this.playFail()
    this.showOverlay('timeout', null)
    this.report()
  }

  private pulseBottleneck(result: RunResult) {
    if (!result.bottleneck || this.reducedMotion) return
    const position = this.servicePosition(result.bottleneck)
    const ring = this.add.circle(position.x, position.y, 48)
    ring.setStrokeStyle(2.4, C.coral, 0.9)
    this.fxLayer.add(ring)
    this.tweens.add({
      targets: ring,
      scale: 1.5,
      alpha: 0,
      duration: 700,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    })
  }

  private showOverlay(kind: OverlayKind, result: RunResult | null) {
    this.overlay?.destroy(true)
    const container = this.add.container(0, 0)
    this.overlayLayer.add(container)

    const dim = this.add.rectangle(360, 300, WIDTH, HEIGHT, 0x021014, 0.74)
    container.add(dim)

    const plate = this.add.graphics()
    const clear = kind === 'clear' || kind === 'complete'
    const accent = clear ? C.gold : C.coral
    plate.fillStyle(0x071c23, 0.98)
    plate.fillRoundedRect(134, 176, 452, 250, 18)
    plate.lineStyle(1.5, accent, 0.6)
    plate.strokeRoundedRect(134, 176, 452, 250, 18)
    plate.lineStyle(1, C.line, 0.7)
    plate.lineBetween(164, 224, 556, 224)
    container.add(plate)

    const eyebrow = this.label(
      360,
      198,
      kind === 'timeout' ? 'LEVEL FAILED' : kind === 'complete' ? 'ALL ISLANDS' : 'RUN COMPLETE',
      9,
      clear ? CSS.gold : CSS.coral,
      { family: MONO, origin: [0.5, 0] },
    )
    eyebrow.setLetterSpacing(2.2)
    container.add(eyebrow)

    const title = this.label(
      360,
      225,
      kind === 'timeout' ? 'TIME UP' : kind === 'complete' ? 'ARCHIPELAGO HELD' : 'SLA HELD',
      28,
      CSS.paper,
      { family: SERIF, origin: [0.5, 0] },
    )
    container.add(title)

    if (result && kind !== 'timeout') {
      const starGfx = this.add.graphics()
      for (let index = 0; index < 3; index += 1) {
        this.drawStar(starGfx, 360 - 44 + index * 44, 292, 13, index < result.stars)
      }
      container.add(starGfx)

      const subtitle = this.label(
        360,
        324,
        `${formatPercent(result.sla)} SLA  ·  ${formatCost(result.cost)}  ·  ${result.stars}★`,
        12,
        clear ? CSS.gold : CSS.coral,
        { family: MONO, origin: [0.5, 0] },
      )
      container.add(subtitle)

      if (kind === 'complete') {
        const total = this.label(
          360,
          346,
          `${this.runStars}/9 STARS`,
          10,
          CSS.muted,
          { family: MONO, origin: [0.5, 0] },
        )
        total.setLetterSpacing(1.4)
        container.add(total)
      }
    } else {
      const subtitle = this.label(
        360,
        300,
        'The tide took the level.',
        12,
        CSS.coral,
        { family: MONO, origin: [0.5, 0] },
      )
      container.add(subtitle)
    }

    const pulse = this.add.graphics()
    pulse.fillStyle(clear ? C.gold : C.coral, 0.14)
    pulse.fillRoundedRect(268, 372, 184, 32, 16)
    pulse.lineStyle(1, clear ? C.gold : C.coral, 0.45)
    pulse.strokeRoundedRect(268, 372, 184, 32, 16)
    container.add(pulse)

    const hint = this.label(
      360,
      380,
      kind === 'timeout' ? 'TAP  ·  RETRY' : kind === 'complete' ? 'TAP  ·  AGAIN' : 'TAP  ·  NEXT',
      10,
      clear ? CSS.gold : CSS.coral,
      { family: MONO, origin: [0.5, 0] },
    )
    hint.setLetterSpacing(1.6)
    container.add(hint)

    if (!this.reducedMotion) {
      container.setAlpha(0)
      container.setScale(0.96)
      this.tweens.add({
        targets: container,
        alpha: 1,
        scale: 1,
        duration: 180,
        ease: 'Cubic.easeOut',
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
      g.fillStyle(C.gold, 1)
      g.fillPath()
    } else {
      g.lineStyle(1.4, 0x6f807c, 0.65)
      g.strokePath()
    }
  }

  private updateHud() {
    this.levelText.setText(`LEVEL 0${this.levelIndex + 1} / 0${LEVELS.length}`)
    this.titleText.setText(this.level.title.toUpperCase())
    if (this.level.stormZone === null) {
      this.stormText.setText('CALM SEA')
      this.stormText.setColor(CSS.teal)
    } else if (this.stormActive) {
      this.stormText.setText(`${ZONE_BY_ID[this.level.stormZone].name} DOWN`)
      this.stormText.setColor(CSS.coral)
    } else {
      this.stormText.setText(`STORM · ${ZONE_BY_ID[this.level.stormZone].name}`)
      this.stormText.setColor(CSS.amber)
    }
    this.updateStatusPill()
  }

  private updateStatusPill() {
    this.statusText.setText(this.noticeText)
    const color = this.noticeTone === 'good'
      ? C.teal
      : this.noticeTone === 'warn'
        ? C.gold
        : this.noticeTone === 'bad'
          ? C.coral
          : C.muted
    this.statusText.setColor(
      this.noticeTone === 'good'
        ? CSS.teal
        : this.noticeTone === 'warn'
          ? CSS.gold
          : this.noticeTone === 'bad'
            ? CSS.coral
            : CSS.muted,
    )
    const width = Math.max(124, this.statusText.width + 30)
    this.statusGfx.clear()
    this.statusGfx.fillStyle(0x071a20, 0.86)
    this.statusGfx.fillRoundedRect(360 - width / 2, 66, width, 24, 12)
    this.statusGfx.lineStyle(1, color, 0.28)
    this.statusGfx.strokeRoundedRect(360 - width / 2, 66, width, 24, 12)
  }

  private updateReadyNotice() {
    const placed = SERVICE_IDS.filter((id) => this.build[id].zone !== null).length
    if (canRun(this.build, this.links)) {
      this.setNotice('Ready · run traffic.', 'good')
      return
    }
    if (placed < 3) {
      this.setNotice(placed === 2 ? 'Place one more.' : 'Place three services.', 'neutral')
      return
    }
    this.setNotice('Connect the chain.', 'neutral')
  }

  private invalidateResult() {
    this.lastResult = null
    this.pressureService = null
    SERVICE_IDS.forEach((service) => this.buildings[service].pressureRing.setVisible(false))
  }

  private setNotice(text: string, tone: NoticeTone) {
    this.noticeText = text
    this.noticeTone = tone
    this.noticeKey += 1
    this.updateStatusPill()
  }

  private report() {
    const liveSla = this.phase === 'running'
      ? Math.min(1, pathCapacity(this.build, this.links, this.level.stormZone, this.stormActive) / this.level.traffic)
      : this.lastResult?.sla ?? 0
    this.callbacks.onStats({
      levelIndex: this.levelIndex,
      phase: this.phase,
      timeLeftMs: this.timeLeftMs,
      build: {
        edge: { zone: this.build.edge.zone, replicas: this.build.edge.replicas },
        app: { zone: this.build.app.zone, replicas: this.build.app.replicas },
        data: { zone: this.build.data.zone, replicas: this.build.data.replicas },
      },
      links: { edgeApp: this.links.edgeApp, appData: this.links.appData },
      selected: this.selected,
      cost: costOf(this.build),
      budget: this.level.budget,
      targetSla: this.level.slaTarget,
      liveSla,
      result: this.lastResult,
      runStars: this.runStars,
      overlay: this.overlayKind,
      notice: this.noticeText,
      noticeTone: this.noticeTone,
      noticeKey: this.noticeKey,
      canRun: canRun(this.build, this.links),
      stormZone: this.level.stormZone,
      stormActive: this.stormActive,
    })
  }

  private zonePosition(zone: ZoneId): { x: number; y: number } {
    const layout = ZONE_LAYOUT[zone]
    return { x: layout.x, y: layout.y + 4 }
  }

  private servicePosition(service: ServiceId): { x: number; y: number } {
    const zone = this.build[service].zone
    if (zone === null) {
      return { x: 360, y: 460 }
    }
    return this.zonePosition(zone)
  }

  private cardAt(x: number, y: number): ServiceId | null {
    for (const service of SERVICE_IDS) {
      const card = this.cards[service]
      if (
        x >= card.x - card.width / 2 &&
        x <= card.x + card.width / 2 &&
        y >= card.y - card.height / 2 &&
        y <= card.y + card.height / 2
      ) {
        return service
      }
    }
    return null
  }

  private buildingAt(x: number, y: number): ServiceId | null {
    for (const service of SERVICE_IDS) {
      if (this.build[service].zone === null) continue
      const position = this.servicePosition(service)
      if (Phaser.Math.Distance.Between(x, y, position.x, position.y) <= 50) {
        return service
      }
    }
    return null
  }

  private islandAt(x: number, y: number): ZoneId | null {
    for (const zone of ZONE_ORDER) {
      const layout = ZONE_LAYOUT[zone]
      if (
        Phaser.Math.Distance.Between(x, y, layout.x, layout.y) <=
        layout.radius + 8
      ) {
        return zone
      }
    }
    return null
  }

  private pulse(time: number) {
    const glow = this.reducedMotion ? 0.72 : 0.52 + (Math.sin(time / 480) + 1) * 0.2
    ZONE_ORDER.forEach((zone) => {
      const island = this.islands[zone]
      if (!island.stormBadge.visible) return
      if (this.stormActive && this.level.stormZone === zone) {
        island.stormBadge.setAlpha(1)
      } else {
        island.stormBadge.setAlpha(glow)
      }
    })
    SERVICE_IDS.forEach((service) => {
      const view = this.buildings[service]
      if (view.selectedRing.visible) {
        view.selectedRing.setAlpha(this.reducedMotion ? 0.85 : 0.45 + (Math.sin(time / 320) + 1) * 0.25)
      }
      if (view.pressureRing.visible) {
        view.pressureRing.setAlpha(this.reducedMotion ? 0.8 : 0.45 + (Math.sin(time / 180) + 1) * 0.25)
      }
      if (view.failover.visible) {
        view.failover.setAlpha(this.reducedMotion ? 0.8 : 0.45 + (Math.sin(time / 260) + 1) * 0.3)
      }
    })
  }

  private paintWater(seconds: number) {
    const g = this.waterGfx
    g.clear()
    const drift = this.reducedMotion ? 0 : seconds * 13
    for (let row = 0; row < 9; row += 1) {
      const y = 114 + row * 38
      for (let column = 0; column < 6; column += 1) {
        const x = ((column * 148 + row * 53 + drift) % 760) - 24
        const width = 26 + ((row * 7 + column * 3) % 20)
        g.lineStyle(1, C.teal, 0.035 + (row % 3) * 0.012)
        g.lineBetween(x, y, x + width, y)
      }
    }
  }

  private splashAt(x: number, y: number, color: number) {
    if (this.reducedMotion) return
    const ring = this.add.circle(x, y, 20)
    ring.setStrokeStyle(1.6, color, 0.9)
    this.fxLayer.add(ring)
    this.tweens.add({
      targets: ring,
      scale: 3.2,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    })
    for (let index = 0; index < 7; index += 1) {
      const angle = (index / 7) * Math.PI * 2
      const spark = this.add.circle(x, y, 1.8, color, 0.9)
      this.fxLayer.add(spark)
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * (32 + (index % 3) * 6),
        y: y + Math.sin(angle) * (22 + (index % 2) * 7),
        alpha: 0,
        duration: 380 + index * 20,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy(),
      })
    }
  }

  private flashMissing() {
    SERVICE_IDS.forEach((service) => {
      if (this.build[service].zone !== null) return
      const card = this.cards[service]
      const ring = this.add.rectangle(card.x, card.y, CARD_WIDTH + 8, CARD_HEIGHT + 8, 0x000000, 0)
      ring.setStrokeStyle(1.5, C.coral, 0.9)
      this.fxLayer.add(ring)
      this.tweens.add({
        targets: ring,
        alpha: 0,
        duration: 520,
        onComplete: () => ring.destroy(),
      })
    })
  }

  private label(
    x: number,
    y: number,
    content: string,
    size: number,
    color: string,
    options: {
      family?: string
      origin?: [number, number]
      bold?: boolean
      background?: string
      padding?: number
    } = {},
  ): Phaser.GameObjects.Text {
    const text = this.add.text(x, y, content, {
      fontFamily: options.family ?? MONO,
      fontSize: `${size}px`,
      color,
      fontStyle: options.bold ? 'bold' : 'normal',
      backgroundColor: options.background,
      padding: options.padding ? { x: options.padding, y: 2 } : undefined,
    })
    const origin = options.origin ?? [0, 0]
    text.setOrigin(origin[0], origin[1])
    return text
  }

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
  ) {
    const ctx = this.ensureAudio()
    if (!ctx) return
    const now = ctx.currentTime
    const oscillator = ctx.createOscillator()
    const volume = ctx.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, now)
    if (slideTo) {
      oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration)
    }
    volume.gain.setValueAtTime(0.0001, now)
    volume.gain.exponentialRampToValueAtTime(gain, now + 0.012)
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(volume)
    volume.connect(ctx.destination)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
  }

  private playTap() {
    this.tone(310, 0.05, 'sine', 0.02)
  }

  private playPlace() {
    this.tone(180, 0.12, 'triangle', 0.032, 300)
    this.time.delayedCall(70, () => this.tone(420, 0.08, 'sine', 0.018))
  }

  private playLink() {
    this.tone(330, 0.14, 'triangle', 0.03, 620)
  }

  private playReplica() {
    this.tone(560, 0.06, 'triangle', 0.022, 680)
  }

  private playQueueTick() {
    this.tone(220, 0.03, 'square', 0.008)
  }

  private playRun() {
    this.tone(150, 0.45, 'sine', 0.03, 580)
  }

  private playStorm() {
    this.tone(100, 0.65, 'sawtooth', 0.025, 48)
    this.time.delayedCall(110, () => this.tone(72, 0.35, 'sine', 0.022, 40))
  }

  private playClear() {
    const notes = [523, 659, 784, 1046]
    notes.forEach((note, index) => {
      this.time.delayedCall(index * 85, () => this.tone(note, 0.2, 'triangle', 0.026))
    })
  }

  private playFail() {
    this.tone(160, 0.35, 'sine', 0.03, 68)
  }

  private playWrong() {
    this.tone(120, 0.14, 'sawtooth', 0.02, 82)
  }
}

type GameApi = {
  selectService: (service: ServiceId) => void
  placeSelected: (zone: ZoneId) => void
  nudgeReplicas: (delta: number) => void
  toggleLink: (link: LinkId) => void
  run: () => void
  reset: () => void
  advance: () => void
  setMuted: (muted: boolean) => void
}

export default function ArchipelagoGame() {
  const host = useRef<HTMLDivElement>(null)
  const apiRef = useRef<GameApi | null>(null)
  const mutedRef = useRef(false)
  const [stats, setStats] = useState<ArcadeStats>(INITIAL_STATS)
  const [muted, setMuted] = useState(false)

  useEffect(() => {
    if (!host.current) return
    let cancelled = false
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const scene = new ArchipelagoScene({
      onStats: (next) => {
        if (!cancelled) setStats(next)
      },
      reducedMotion,
    })
    scene.setMuted(mutedRef.current)
    apiRef.current = {
      selectService: (service) => scene.selectService(service),
      placeSelected: (zone) => scene.placeSelected(zone),
      nudgeReplicas: (delta) => scene.nudgeReplicas(delta),
      toggleLink: (link) => scene.toggleLink(link),
      run: () => scene.runTraffic(),
      reset: () => scene.resetLevel(),
      advance: () => scene.advance(),
      setMuted: (value) => scene.setMuted(value),
    }
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: '#06171d',
      scene,
      scale: { mode: Phaser.Scale.NONE, autoCenter: Phaser.Scale.NO_CENTER },
      render: { antialias: true },
    })
    host.current.querySelector('canvas')?.setAttribute('aria-hidden', 'true')
    return () => {
      cancelled = true
      game.destroy(true)
      apiRef.current = null
    }
  }, [])

  const level = LEVELS[stats.levelIndex]
  const locked = stats.phase !== 'playing'
  const selectedSlot = stats.build[stats.selected]
  const levelResult = stats.result
  const slaShown =
    stats.phase === 'running'
      ? formatPercent(stats.liveSla)
      : levelResult
        ? formatPercent(levelResult.sla)
        : '—'
  const slaGood = levelResult
    ? levelResult.sla + 1e-9 >= stats.targetSla && levelResult.passed
    : stats.phase === 'running' && stats.liveSla + 1e-9 >= stats.targetSla
  const slaWarn = levelResult ? levelResult.sla + 1e-9 < stats.targetSla : false
  const overBudget = stats.cost > stats.budget
  const lowTime = stats.timeLeftMs <= 10_000
  const primaryLabel =
    stats.overlay === 'clear'
      ? 'Next island'
      : stats.overlay === 'complete'
        ? 'Run again'
        : stats.overlay === 'timeout'
          ? 'Retry level'
          : stats.phase === 'running'
            ? 'Running…'
            : 'Run traffic'
  const primaryDisabled = stats.phase === 'running' || (stats.phase === 'playing' && !stats.canRun)
  const primaryNext = stats.overlay !== 'none' || stats.phase === 'resolved' || stats.phase === 'failed' || stats.phase === 'complete'

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    apiRef.current?.setMuted(next)
  }

  return (
    <main className="arc-shell">
      <header className="arc-head">
        <div className="arc-brand">
          <a href="#/" className="arc-back" aria-label="Back to SkillForge">
            ←
          </a>
          <div className="arc-wordmark">
            <b>ARCHIPELAGO</b>
            <span>3 islands · 60 seconds · SLA</span>
          </div>
        </div>
        <div className="arc-levelmarks">
          <span>
            {stats.levelIndex + 1} / {LEVELS.length} · {stats.runStars}★
          </span>
          <div className="arc-pips" aria-hidden="true">
            {LEVELS.map((entry, index) => (
              <i
                key={entry.id}
                className={
                  index < stats.levelIndex
                    ? 'is-past'
                    : index === stats.levelIndex
                      ? 'is-now'
                      : ''
                }
              />
            ))}
          </div>
        </div>
      </header>

      <section className="arc-main">
        <div className="arc-meters" aria-label="Run status">
          <div
            className={`arc-meter ${slaWarn ? 'is-warn' : slaGood ? 'is-good' : ''}`}
          >
            <span>SLA</span>
            <b>{slaShown}</b>
            <small>target {Math.round(stats.targetSla * 100)}%</small>
          </div>
          <div className={`arc-meter ${overBudget ? 'is-warn' : ''}`}>
            <span>COST</span>
            <b>{formatCost(stats.cost)}</b>
            <small>of {formatCost(stats.budget)}</small>
          </div>
          <div className={`arc-meter ${lowTime ? 'is-low' : ''}`}>
            <span>TIME</span>
            <b>{formatClock(stats.timeLeftMs)}</b>
            <small>level {stats.levelIndex + 1} / {LEVELS.length}</small>
          </div>
        </div>

        <div className="arc-play">
          <div className="arc-stage-wrap">
            <div
              className="arc-stage"
              ref={host}
              role="group"
              aria-label="Archipelago island map"
              aria-describedby="archipelago-help"
              tabIndex={0}
            />

            <p
              className={`arc-status ${
                stats.noticeTone === 'warn'
                  ? 'is-warn'
                  : stats.noticeTone === 'bad'
                    ? 'is-bad'
                    : stats.noticeTone === 'good'
                      ? 'is-good'
                      : ''
              }`}
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {stats.notice}
            </p>
          </div>

          <div className="arc-console">
            <div className="arc-run-row">
          <button
            type="button"
            className={`arc-run ${primaryNext ? 'is-next' : ''}`}
            onClick={() => {
              if (primaryNext) apiRef.current?.advance()
              else apiRef.current?.run()
            }}
            disabled={primaryDisabled}
          >
            {primaryLabel}
          </button>
          <button
            type="button"
            className="arc-tool"
            onClick={() => apiRef.current?.reset()}
            disabled={stats.overlay === 'clear' || stats.overlay === 'complete'}
          >
            Reset
          </button>
          <button
            type="button"
            className="arc-tool"
            onClick={toggleMute}
            aria-pressed={!muted}
          >
            {muted ? 'Sound off' : 'Sound on'}
          </button>
        </div>

        <div className="arc-build" aria-label="Build controls">
          <div className="arc-build-row">
            <span className="arc-build-label">Service</span>
            <div className="arc-services" role="group" aria-label="Choose service">
              {SERVICES.map((service, index) => {
                const slot = stats.build[service.id]
                return (
                  <button
                    key={service.id}
                    type="button"
                    className={`arc-service ${
                      stats.selected === service.id ? 'is-selected' : ''
                    } ${slot.zone !== null ? 'is-placed' : ''}`}
                    onClick={() => apiRef.current?.selectService(service.id)}
                    disabled={locked}
                    aria-pressed={stats.selected === service.id}
                    aria-label={`${service.name}, ${slot.zone ? `on ${ZONE_BY_ID[slot.zone].name}` : 'not placed'}, ${slot.replicas} replicas. Key ${index + 1}`}
                  >
                    <span className={`arc-glyph is-${service.id}`} aria-hidden="true">
                      <span>{service.label.slice(0, 1)}</span>
                    </span>
                    <span className="arc-service-copy">
                      <b>{service.label}</b>
                      <small>{service.name}</small>
                    </span>
                    <span className="arc-service-zone" aria-hidden="true">
                      {slot.zone === null ? '—' : ZONE_BY_ID[slot.zone].letter}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="arc-build-row">
            <span className="arc-build-label">Island</span>
            <div className="arc-islands" role="group" aria-label="Place selected service">
              {ZONES.map((zone) => (
                <button
                  key={zone.id}
                  type="button"
                  className={`arc-island ${
                    stats.stormZone === zone.id ? 'is-storm' : ''
                  }`}
                  onClick={() => apiRef.current?.placeSelected(zone.id)}
                  disabled={locked}
                  aria-pressed={selectedSlot.zone === zone.id}
                  aria-label={`${zone.name}, ${SERVICE_BY_ID[zone.bonus].name} site bonus 25 percent${stats.stormZone === zone.id ? ', storm forecast' : ''}. Place ${SERVICE_BY_ID[stats.selected].label} here.`}
                >
                  <b>
                    <em>{zone.letter}</em>
                    {zone.name}
                  </b>
                  <small>
                    {SERVICE_BY_ID[zone.bonus].label} +25%
                    {stats.stormZone === zone.id ? ' · storm' : ''}
                  </small>
                </button>
              ))}
            </div>
          </div>

          <div className="arc-build-row">
            <span className="arc-build-label">Replicas</span>
            <div className="arc-replicas" role="group" aria-label="Replicas for selected service">
              <button
                type="button"
                onClick={() => apiRef.current?.nudgeReplicas(-1)}
                disabled={locked || selectedSlot.replicas <= MIN_REPLICAS}
                aria-label={`Remove a replica from ${SERVICE_BY_ID[stats.selected].name}`}
              >
                −
              </button>
              <span aria-live="polite">
                <b>×{selectedSlot.replicas}</b>
                <small>{SERVICE_BY_ID[stats.selected].label}</small>
              </span>
              <button
                type="button"
                onClick={() => apiRef.current?.nudgeReplicas(1)}
                disabled={locked || selectedSlot.replicas >= MAX_REPLICAS}
                aria-label={`Add a replica to ${SERVICE_BY_ID[stats.selected].name}`}
              >
                +
              </button>
            </div>
            <div className="arc-links" role="group" aria-label="Service links">
              <button
                type="button"
                className="arc-link"
                aria-pressed={stats.links.edgeApp}
                disabled={locked || stats.build.edge.zone === null || stats.build.app.zone === null}
                onClick={() => apiRef.current?.toggleLink('edgeApp')}
              >
                LINK → CORE
              </button>
              <button
                type="button"
                className="arc-link"
                aria-pressed={stats.links.appData}
                disabled={locked || stats.build.app.zone === null || stats.build.data.zone === null}
                onClick={() => apiRef.current?.toggleLink('appData')}
              >
                CORE → DATA
              </button>
            </div>
          </div>
        </div>

        <p className="arc-keys">
          Drag to build · 1–3 pick · A/B/C place · +/− replicas · L connect · Space run · R reset
        </p>

        <p id="archipelago-help" className="visually-hidden">
          {level.brief} Drag a service card onto an island. Drag a placed service onto another
          service to connect LINK, CORE and DATA. Use the service and island buttons below,
          plus the replica and link controls, for keyboard play. Press Space to run traffic.
          A storm removes one replica from its island; two or more replicas keep the service
          alive. Goal: hold the SLA target without exceeding the budget.
        </p>
          </div>
        </div>
      </section>
    </main>
  )
}

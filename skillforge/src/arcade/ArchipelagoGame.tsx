/**
 * Archipelago — island builder arcade.
 *
 * A campaign map with 12 levels, three chapters and a boss. The React shell
 * owns progress, the map, the icon HUD and accessible controls. The scene owns
 * the island map, drag interactions, the traffic run, the surge and the storm.
 * Rules live in `archipelago-arcade.ts`; progress lives in
 * `archipelago-progress.ts`. Both are tested without Phaser.
 */
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import Phaser from 'phaser'
import './archipelago-arcade.css'
import {
  CHAPTERS,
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
  chapterAt,
  costOf,
  createBuild,
  emptyLinks,
  evaluate,
  formatClock,
  formatCost,
  formatPercent,
  isBossLevel,
  isStormZone,
  linkForPair,
  pathCapacity,
  stormZonesOf,
  surgeOf,
  twistOf,
  weakestTier,
} from './archipelago-arcade'
import type {
  Build,
  ChapterId,
  LevelDef,
  LinkId,
  Links,
  RunResult,
  ServiceId,
  TwistId,
  ZoneId,
} from './archipelago-arcade'
import {
  ARCH_MAX_STARS,
  ARCH_TOTAL_LEVELS,
  downloadArchProgress,
  getArchChapterStars,
  getArchCompletedCount,
  getArchLevelView,
  getArchNextLevel,
  getArchTotalStars,
  loadArchProgress,
  mergeArchProgress,
  parseArchProgress,
  recordArchResult,
  resetArchProgress,
  saveArchProgress,
} from './archipelago-progress'
import type { ArchProgress } from './archipelago-progress'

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
  attempt: number
  overlay: OverlayKind
  notice: string
  noticeTone: NoticeTone
  noticeKey: number
  canRun: boolean
  stormZones: ZoneId[]
  stormActive: boolean
  surgeActive: boolean
}

type SceneCallbacks = {
  onStats: (stats: ArcadeStats) => void
  onAdvance: (kind: OverlayKind) => void
  reducedMotion: boolean
}

type SceneData = {
  level?: number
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

function initialStats(levelIndex: number): ArcadeStats {
  const level = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex))]
  return {
    levelIndex: LEVELS.indexOf(level),
    phase: 'playing',
    timeLeftMs: LEVEL_SECONDS * 1000,
    build: createBuild(),
    links: emptyLinks(),
    selected: 'edge',
    cost: 0,
    budget: level.budget,
    targetSla: level.slaTarget,
    liveSla: 0,
    result: null,
    attempt: 0,
    overlay: 'none',
    notice: 'DRAG',
    noticeTone: 'neutral',
    noticeKey: 0,
    canRun: false,
    stormZones: stormZonesOf(level),
    stormActive: false,
    surgeActive: false,
  }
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
  private surgeActive = false
  private runIndex = 0
  private runSerial = 0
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

  constructor(callbacks: SceneCallbacks, startLevel = 0) {
    super('archipelago-arcade')
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
    this.levelIndex = clamp(Math.round(startLevel), 0, LEVELS.length - 1)
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = clamp(
      Math.round(payload.level ?? this.levelIndex),
      0,
      LEVELS.length - 1,
    )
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
    this.surgeActive = false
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
    const stormZones = stormZonesOf(this.level)
    const surge = surgeOf(this.level)
    this.setNotice(
      stormZones.length > 0
        ? `STORM ${stormZones.map((zone) => ZONE_BY_ID[zone].letter).join('+')}${
            surge > 1 ? ` · ×${surge}` : ''
          }`
        : surge > 1
          ? `SURGE ×${surge}`
          : 'DRAG',
      stormZones.length > 0 || surge > 1 ? 'warn' : 'neutral',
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
    if (this.runTime >= STORM_START) {
      const hasStorm = stormZonesOf(this.level).length > 0
      const hasSurge = surgeOf(this.level) > 1
      if (
        (hasStorm && !this.stormActive) ||
        (hasSurge && !this.surgeActive)
      ) {
        this.triggerLatePhase()
      }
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
      this.setNotice('! 2', 'warn')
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
      this.setNotice(missing ? '! 3' : '! LINK', 'warn')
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
    this.runSerial += 1
    this.rng = new Phaser.Math.RandomDataGenerator([
      String(this.level.seed + this.runIndex * 97),
    ])
    this.buildRoute()
    this.setNotice('RUN', 'neutral')
    this.redrawLinks()
    this.playRun()
    this.report()
  }

  resetLevel() {
    this.scene.restart({ level: this.levelIndex })
  }

  advance() {
    if (this.overlayKind === 'none') return
    this.callbacks.onAdvance(this.overlayKind)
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
    stormBadge.setVisible(isStormZone(this.level, zone))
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
    const audio = this.audio
    this.audio = null
    if (audio && audio.state !== 'closed') {
      void audio.close().catch(() => undefined)
    }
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
        this.setNotice('! CORE', 'warn')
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
      this.setNotice(`${SERVICE_BY_ID[service].label} ✓`, 'neutral')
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
      this.setNotice('✓ LINK', 'neutral')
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
      this.setNotice('! 2', 'warn')
      this.report()
      return
    }
    if (!this.links.edgeApp) {
      this.createLink('edgeApp')
      return
    }
    if (this.build.app.zone === null || this.build.data.zone === null) {
      this.setNotice('! 2', 'warn')
      this.report()
      return
    }
    if (!this.links.appData) {
      this.createLink('appData')
      return
    }
    this.setNotice('✓ LINK', 'good')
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
      const isStormed = this.stormActive && isStormZone(this.level, zone)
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
      island.stormBadge.setVisible(isStormZone(this.level, zone))
      if (isStormed) {
        island.stormBadge.setAlpha(1)
      }
    })

    SERVICE_IDS.forEach((service) => {
      const view = this.buildings[service]
      const zone = this.build[service].zone
      const onStorm = this.stormActive && zone !== null && isStormZone(this.level, zone)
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
      const fromSlot = this.build[pair[0]]
      const toSlot = this.build[pair[1]]
      if (fromSlot.zone === null || toSlot.zone === null) return
      const fromZone = fromSlot.zone
      const toZone = toSlot.zone
      const from = this.servicePosition(pair[0])
      const to = this.servicePosition(pair[1])
      const down = this.stormActive
        ? (isStormZone(this.level, fromZone) && this.build[pair[0]].replicas === 1) ||
          (isStormZone(this.level, toZone) && this.build[pair[1]].replicas === 1)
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
    const stormZones = stormZonesOf(this.level)
    if (canRun(this.build, this.links)) {
      const capacity = pathCapacity(
        this.build,
        this.links,
        stormZones,
        this.stormActive,
      )
      const demand = this.level.traffic * (this.surgeActive ? surgeOf(this.level) : 1)
      if (capacity < demand) {
        weak = weakestTier(this.build, stormZones, this.stormActive)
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
    const stormZones = stormZonesOf(this.level)
    const capacities = capacitiesFor(this.build, stormZones, this.stormActive)
    const capacity = Math.min(capacities.edge, capacities.app, capacities.data)
    const demand = this.level.traffic * (this.surgeActive ? surgeOf(this.level) : 1)
    if (capacity >= demand) return true
    const weak = weakestTier(this.build, stormZones, this.stormActive)
    if (weak !== service) return true

    if (capacities[service] === 0) {
      this.dropDot(dot, service)
      return false
    }
    if (this.rng.frac() < capacity / demand) return true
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

  private triggerLatePhase() {
    const stormZones = stormZonesOf(this.level)
    const surge = surgeOf(this.level)
    const newStorm = stormZones.length > 0 && !this.stormActive
    const newSurge = surge > 1 && !this.surgeActive
    if (!newStorm && !newSurge) return

    if (newStorm) {
      this.stormActive = true
      this.updateStormState(true)
      stormZones.forEach((zone) => this.islands[zone].stormCloud.setAlpha(1))
    }
    if (newSurge) this.surgeActive = true

    if (!this.reducedMotion) {
      this.cameras.main.shake(newStorm ? 180 : 90, newStorm ? 0.006 : 0.002)
      const flash = this.add.rectangle(
        360,
        300,
        WIDTH,
        HEIGHT,
        newStorm ? 0xe6f1ee : 0x8fd0c2,
        newStorm ? 0.16 : 0.08,
      )
      flash.setDepth(16)
      this.fxLayer.add(flash)
      this.tweens.add({
        targets: flash,
        alpha: 0,
        duration: 260,
        onComplete: () => flash.destroy(),
      })
    }

    const parts: string[] = []
    if (newStorm) {
      parts.push(`STORM ${stormZones.map((zone) => ZONE_BY_ID[zone].letter).join('+')}`)
    }
    if (newSurge) parts.push(`SURGE ×${surge}`)
    this.setNotice(parts.join(' · '), newStorm ? 'bad' : 'warn')
    if (newStorm) this.playStorm()
    if (newSurge) {
      this.time.delayedCall(newStorm ? 160 : 0, () => this.playSurge())
    }
    this.updateHud()
    this.updatePressure(this.time.now)
    this.redrawLinks()
    this.report()
  }

  private resetStormVisuals() {
    if (!this.stormActive && !this.surgeActive) return
    this.stormActive = false
    this.surgeActive = false
    this.updateStormState(true)
    this.stormResetEvent?.remove(false)
    this.stormResetEvent = undefined
    this.updateHud()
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
      const final = isBossLevel(this.level) || this.levelIndex >= LEVELS.length - 1
      this.phase = final ? 'complete' : 'resolved'
      this.overlayKind = final ? 'complete' : 'clear'
      this.setNotice(`${result.stars} ★`, 'good')
      this.playClear()
      this.showOverlay(this.overlayKind, result)
    } else {
      this.phase = 'playing'
      this.overlayKind = 'none'
      this.setNotice(result.reason, 'bad')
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
    this.setNotice('TIME', 'bad')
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
      kind === 'timeout' ? 'FAIL' : kind === 'complete' ? 'BOSS' : 'RUN',
      9,
      clear ? CSS.gold : CSS.coral,
      { family: MONO, origin: [0.5, 0] },
    )
    eyebrow.setLetterSpacing(2.2)
    container.add(eyebrow)

    const title = this.label(
      360,
      225,
      kind === 'timeout' ? 'TIME' : '✓',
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
          `LEVEL ${this.level.id} / ${LEVELS.length} CLEAR`,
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
        'FAIL',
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
      kind === 'timeout' ? '↻' : kind === 'complete' ? '◎' : '▶',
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
    const chapter = chapterAt(this.level.chapter)
    this.levelText.setText(
      `LEVEL ${String(this.level.id).padStart(2, '0')} / ${LEVELS.length} · ${chapter.title}`,
    )
    this.titleText.setText(this.level.title.toUpperCase())
    const stormZones = stormZonesOf(this.level)
    const surge = surgeOf(this.level)
    if (stormZones.length === 0 && surge <= 1) {
      this.stormText.setText('CALM')
      this.stormText.setColor(CSS.teal)
    } else if (this.stormActive && stormZones.length > 0) {
      this.stormText.setText(
        `${stormZones.map((zone) => ZONE_BY_ID[zone].letter).join('+')} ↓${
          surge > 1 ? ` · ×${surge}` : ''
        }`,
      )
      this.stormText.setColor(CSS.coral)
    } else if (stormZones.length > 0) {
      const letters = stormZones.map((zone) => ZONE_BY_ID[zone].letter).join('+')
      this.stormText.setText(surge > 1 ? `${letters} · ×${surge}` : `STORM ${letters}`)
      this.stormText.setColor(CSS.amber)
    } else if (surge > 1) {
      this.stormText.setText(`SURGE ×${surge}`)
      this.stormText.setColor(this.surgeActive ? CSS.gold : CSS.amber)
    } else {
      this.stormText.setText('STORM')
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
      this.setNotice('▶', 'good')
      return
    }
    if (placed < 3) {
      this.setNotice(placed === 2 ? '! 1' : '! 3', 'neutral')
      return
    }
    this.setNotice('! LINK', 'neutral')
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
    const stormZones = stormZonesOf(this.level)
    const demand = this.level.traffic * (this.surgeActive ? surgeOf(this.level) : 1)
    const liveSla = this.phase === 'running'
      ? Math.min(1, pathCapacity(this.build, this.links, stormZones, this.stormActive) / demand)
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
      attempt: this.runSerial,
      overlay: this.overlayKind,
      notice: this.noticeText,
      noticeTone: this.noticeTone,
      noticeKey: this.noticeKey,
      canRun: canRun(this.build, this.links),
      stormZones,
      stormActive: this.stormActive,
      surgeActive: this.surgeActive,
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
      if (this.stormActive && isStormZone(this.level, zone)) {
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
    const drift = this.reducedMotion ? 0 : seconds * (this.surgeActive ? 28 : 13)
    const tint = this.surgeActive ? C.gold : C.teal
    for (let row = 0; row < 9; row += 1) {
      const y = 114 + row * 38
      for (let column = 0; column < 6; column += 1) {
        const x = ((column * 148 + row * 53 + drift) % 760) - 24
        const width = 26 + ((row * 7 + column * 3) % 20)
        g.lineStyle(1, tint, (this.surgeActive ? 0.06 : 0.035) + (row % 3) * 0.012)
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
      if (!this.audio || this.audio.state === 'closed') this.audio = new AudioContext()
      if (this.audio.state === 'suspended') {
        void this.audio.resume().catch(() => undefined)
      }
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

  private playSurge() {
    this.tone(240, 0.3, 'triangle', 0.024, 520)
    this.time.delayedCall(80, () => this.tone(360, 0.24, 'sine', 0.02, 600))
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
  setMuted: (muted: boolean) => void
}

type IconName =
  | 'back'
  | 'map'
  | 'retry'
  | 'next'
  | 'sound'
  | 'mute'
  | 'export'
  | 'merge'
  | 'replace'
  | 'reset'
  | 'star'
  | 'lock'
  | 'surge'
  | 'storm'
  | 'double'

const TWIST_ICON: Record<TwistId, IconName> = {
  calm: 'surge',
  surge: 'surge',
  storm: 'storm',
  double: 'double',
}

const TWIST_LABEL: Record<TwistId, string> = {
  calm: 'calm water',
  surge: 'surge',
  storm: 'storm',
  double: 'twin storm',
}

const ROMAN: Record<ChapterId, string> = { 1: 'Ⅰ', 2: 'Ⅱ', 3: 'Ⅲ' }

type MapNotice = { kind: 'ok' | 'error' | 'info'; text: string }

function Icon({ name, filled = false }: { name: IconName; filled?: boolean }) {
  const stroke = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  const paths: Record<IconName, ReactNode> = {
    back: <path d="M15 4l-8 8 8 8" {...stroke} />,
    map: (
      <g {...stroke}>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </g>
    ),
    retry: (
      <g {...stroke}>
        <path d="M4 12a8 8 0 1 0 2.4-5.7" />
        <path d="M4 4v4.5h4.5" />
      </g>
    ),
    next: <path d="M8 4l12 8-12 8z" fill="currentColor" />,
    sound: (
      <g {...stroke}>
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
      </g>
    ),
    mute: (
      <g {...stroke}>
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        <path d="M16 9l5 6M21 9l-5 6" />
      </g>
    ),
    export: (
      <g {...stroke}>
        <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />
      </g>
    ),
    merge: (
      <g {...stroke}>
        <path d="M12 21V9M7 14l5-5 5 5M4 4h16" />
      </g>
    ),
    replace: (
      <g {...stroke}>
        <path d="M20 7H8M8 7l3-3M8 7l3 3M4 17h12M16 17l-3-3M16 17l-3 3" />
      </g>
    ),
    reset: (
      <g {...stroke}>
        <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13" />
      </g>
    ),
    star: (
      <path
        d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6L12 17l-5.4 2.9 1-6-4.4-4.3 6.1-.9z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    ),
    lock: (
      <g {...stroke}>
        <rect x="5" y="10" width="14" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </g>
    ),
    surge: (
      <g {...stroke}>
        <path d="M3 15c2.4-4 4.8-4 7.2 0s4.8 4 7.2 0" />
        <path d="M3 19c2.4-4 4.8-4 7.2 0s4.8 4 7.2 0" />
        <path d="M17 9V3M14 6l3-3 3 3" />
      </g>
    ),
    storm: (
      <g {...stroke}>
        <path d="M6 14a4 4 0 0 1 .6-8 5 5 0 0 1 9.4 1.2A3.6 3.6 0 0 1 18 14H6z" />
        <path d="M13 14l-2 4h3l-2 4" />
      </g>
    ),
    double: (
      <g {...stroke}>
        <path d="M2 11a3 3 0 0 1 .5-6 4 4 0 0 1 7.4 1A3 3 0 0 1 11 11H2z" />
        <path d="M12 18a3 3 0 0 1 .5-6 4 4 0 0 1 7.4 1A3 3 0 0 1 21 18h-9z" />
        <path d="M6 11l-1 3M16 18l-1 3" />
      </g>
    ),
  }

  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  )
}

function StarRow({ stars, small = false }: { stars: number; small?: boolean }) {
  return (
    <span className={small ? 'arc-stars is-small' : 'arc-stars'} aria-hidden="true">
      {[1, 2, 3].map((value) => (
        <Icon key={value} name="star" filled={value <= stars} />
      ))}
    </span>
  )
}

function MapNode({
  level,
  progress,
  current,
  onPlay,
}: {
  level: LevelDef
  progress: ArchProgress
  current: boolean
  onPlay: () => void
}) {
  const view = getArchLevelView(progress, level.id)
  const boss = isBossLevel(level)
  const twist = twistOf(level)
  const twistLabel = `${TWIST_LABEL[twist]}${
    boss && surgeOf(level) > 1 ? ' and a surge' : ''
  }`
  const description = `Level ${level.id}${boss ? ', boss' : ''}, ${
    twistLabel
  }. ${
    view.unlocked
      ? view.completed
        ? `${view.stars} of 3 stars, best SLA ${formatPercent(view.bestSla / 1000)}`
        : 'unlocked'
      : 'locked'
  }.`

  return (
    <button
      type="button"
      className={`arc-node ${view.completed ? 'is-done' : ''} ${
        !view.unlocked ? 'is-locked' : ''
      } ${current ? 'is-current' : ''} ${boss ? 'is-boss' : ''}`}
      onClick={onPlay}
      disabled={!view.unlocked}
      aria-current={current ? 'step' : undefined}
    >
      <span className="arc-node-id">{String(level.id).padStart(2, '0')}</span>
      {view.unlocked ? (
        <>
          <StarRow stars={view.stars} small />
          <span className="arc-node-sla">
            {view.completed ? formatPercent(view.bestSla / 1000) : '·'}
          </span>
        </>
      ) : (
        <span className="arc-node-lock">
          <Icon name="lock" />
        </span>
      )}
      {boss && (
        <span className="arc-node-boss" aria-hidden="true">
          ✦
        </span>
      )}
      {current && <span className="arc-current" aria-hidden="true" />}
      <span className="visually-hidden">{description}</span>
    </button>
  )
}

function ArchipelagoMap({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
  resetArmed,
  notice,
  muted,
  onToggleMute,
}: {
  progress: ArchProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: (mode: 'merge' | 'replace') => void
  onReset: () => void
  resetArmed: boolean
  notice: MapNotice | null
  muted: boolean
  onToggleMute: () => void
}) {
  const nextLevel = getArchNextLevel(progress)
  const totalStars = getArchTotalStars(progress)
  const completed = getArchCompletedCount(progress)

  return (
    <main className="arc-shell">
      <header className="arc-head">
        <div className="arc-brand">
          <a href="#/" className="arc-back" aria-label="Back to SkillForge">
            <Icon name="back" />
          </a>
          <div className="arc-wordmark">
            <b>ARCHIPELAGO</b>
            <span>12 levels · 3 chapters</span>
          </div>
        </div>
        <div className="arc-head-actions">
          <span
            className="arc-stat"
            aria-label={`${totalStars} of ${ARCH_MAX_STARS} stars`}
          >
            <Icon name="star" filled />
            <b>
              {totalStars}/{ARCH_MAX_STARS}
            </b>
          </span>
          <button
            type="button"
            className="arc-icon-btn"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Sound off' : 'Sound on'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <section className="arc-map" aria-label="Archipelago campaign map">
        <div className="arc-map-bar">
          <div className="arc-map-tools" role="group" aria-label="Progress">
            <button
              type="button"
              className="arc-icon-btn"
              onClick={onExport}
              aria-label="Export progress"
            >
              <Icon name="export" />
            </button>
            <button
              type="button"
              className="arc-icon-btn"
              onClick={() => onImport('merge')}
              aria-label="Import and merge progress"
            >
              <Icon name="merge" />
            </button>
            <button
              type="button"
              className="arc-icon-btn"
              onClick={() => onImport('replace')}
              aria-label="Import and replace progress"
            >
              <Icon name="replace" />
            </button>
            <button
              type="button"
              className={`arc-icon-btn ${resetArmed ? 'is-armed' : ''}`}
              onClick={onReset}
              aria-label={resetArmed ? 'Confirm progress reset' : 'Reset progress'}
            >
              <Icon name="reset" />
            </button>
          </div>
          <span
            className="arc-map-best"
            aria-label={`${completed} of ${ARCH_TOTAL_LEVELS} levels completed`}
          >
            ✓ {completed}/{ARCH_TOTAL_LEVELS}
          </span>
        </div>

        {notice && (
          <p className={`arc-notice is-${notice.kind}`} role="status">
            {notice.text}
          </p>
        )}

        {CHAPTERS.map((chapter) => {
          const levels = LEVELS.filter((entry) => entry.chapter === chapter.id)
          return (
            <section
              className="arc-chapter"
              key={chapter.id}
              aria-label={`Chapter ${chapter.id}: ${chapter.tagline}`}
            >
              <div className="arc-chapter-head">
                <span className="arc-chapter-num" aria-hidden="true">
                  {ROMAN[chapter.id]}
                </span>
                <span
                  className={`arc-twist twist-${chapter.twist}`}
                  aria-hidden="true"
                >
                  <Icon name={TWIST_ICON[chapter.twist]} />
                </span>
                <span className="arc-chapter-title">{chapter.title}</span>
                <span
                  className="arc-chapter-stars"
                  aria-label={`${getArchChapterStars(progress, chapter.id)} of 12 stars`}
                >
                  <Icon name="star" filled />
                  <b>{getArchChapterStars(progress, chapter.id)}/12</b>
                </span>
              </div>
              <div className="arc-nodes">
                {levels.map((entry) => (
                  <MapNode
                    key={entry.id}
                    level={entry}
                    progress={progress}
                    current={entry.id === nextLevel}
                    onPlay={() => onPlay(entry.id)}
                  />
                ))}
              </div>
            </section>
          )
        })}

        <p className="visually-hidden">
          Place three services, add replicas, connect the chain, then run traffic.
          Chapter one adds a late surge. Chapter two adds one storm island. Chapter
          three hits two islands at once.
        </p>
      </section>
    </main>
  )
}

export default function ArchipelagoGame() {
  const host = useRef<HTMLDivElement>(null)
  const apiRef = useRef<GameApi | null>(null)
  const mutedRef = useRef(false)
  const recordedRef = useRef<string | null>(null)
  const advanceRef = useRef<(kind: OverlayKind) => void>(() => {})
  const mergeInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const importModeRef = useRef<'merge' | 'replace'>('merge')

  const [progress, setProgress] = useState<ArchProgress>(() => loadArchProgress())
  const [screen, setScreen] = useState<'map' | 'run'>('map')
  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [stats, setStats] = useState<ArcadeStats>(() => initialStats(0))
  const [muted, setMuted] = useState(false)
  const [resetArmed, setResetArmed] = useState(false)
  const [notice, setNotice] = useState<MapNotice | null>(null)

  const level = LEVELS[levelIndex] ?? LEVELS[0]
  const chapter = chapterAt(level.chapter)
  const twist = twistOf(level)
  const boss = isBossLevel(level)
  const totalStars = getArchTotalStars(progress)

  useEffect(() => {
    if (!resetArmed) return
    const timer = window.setTimeout(() => setResetArmed(false), 4000)
    return () => window.clearTimeout(timer)
  }, [resetArmed])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (screen !== 'run' || !host.current) return
    let cancelled = false
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const scene = new ArchipelagoScene({
      onStats: (next) => {
        if (!cancelled) setStats(next)
      },
      onAdvance: (kind) => advanceRef.current(kind),
      reducedMotion,
    }, levelIndex)
    scene.setMuted(mutedRef.current)
    apiRef.current = {
      selectService: (service) => scene.selectService(service),
      placeSelected: (zone) => scene.placeSelected(zone),
      nudgeReplicas: (delta) => scene.nudgeReplicas(delta),
      toggleLink: (link) => scene.toggleLink(link),
      run: () => scene.runTraffic(),
      reset: () => scene.resetLevel(),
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
  }, [screen, levelIndex, round])

  useEffect(() => {
    if (screen !== 'run' || !stats.result || stats.attempt <= 0) return
    const key = `${stats.levelIndex}:${stats.attempt}`
    if (recordedRef.current === key) return
    recordedRef.current = key
    const result = stats.result
    const levelId = stats.levelIndex + 1
    const slaPermille = Math.max(0, Math.min(1000, Math.round(result.sla * 1000)))
    setProgress((current) => {
      const next = recordArchResult(current, levelId, result.stars, slaPermille)
      saveArchProgress(next)
      return next
    })
  }, [screen, stats.result, stats.attempt, stats.levelIndex])

  function recordPendingResult() {
    const result = stats.result
    if (!result || stats.attempt <= 0) return
    const key = `${stats.levelIndex}:${stats.attempt}`
    if (recordedRef.current === key) return
    recordedRef.current = key
    const slaPermille = Math.max(0, Math.min(1000, Math.round(result.sla * 1000)))
    const next = recordArchResult(
      progress,
      stats.levelIndex + 1,
      result.stars,
      slaPermille,
    )
    saveArchProgress(next)
    setProgress(next)
  }

  function startLevel(index: number) {
    recordPendingResult()
    const safe = Math.max(0, Math.min(LEVELS.length - 1, index))
    recordedRef.current = null
    setLevelIndex(safe)
    setStats(initialStats(safe))
    setRound((value) => value + 1)
    setScreen('run')
    setNotice(null)
    setResetArmed(false)
  }

  function retryLevel() {
    recordPendingResult()
    recordedRef.current = null
    setStats(initialStats(levelIndex))
    setRound((value) => value + 1)
  }

  function exitToMap() {
    recordPendingResult()
    setScreen('map')
    setResetArmed(false)
  }

  function handleAdvance(kind: OverlayKind) {
    if (kind === 'timeout') {
      retryLevel()
      return
    }
    if (kind === 'complete') {
      exitToMap()
      return
    }
    if (kind === 'clear') {
      if (levelIndex >= LEVELS.length - 1) exitToMap()
      else startLevel(levelIndex + 1)
    }
  }

  useEffect(() => {
    advanceRef.current = handleAdvance
  })

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    apiRef.current?.setMuted(next)
  }

  function exportProgress() {
    downloadArchProgress(progress)
    setNotice({ kind: 'ok', text: 'Export ready.' })
  }

  function chooseImport(mode: 'merge' | 'replace') {
    importModeRef.current = mode
    const input = mode === 'merge' ? mergeInputRef.current : replaceInputRef.current
    input?.click()
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const incoming = parseArchProgress(text)
      const next =
        importModeRef.current === 'merge'
          ? mergeArchProgress(progress, incoming)
          : incoming
      saveArchProgress(next)
      setProgress(next)
      setNotice({ kind: 'ok', text: 'Progress imported.' })
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'The file could not be read.',
      })
    }
  }

  function resetProgress() {
    if (!resetArmed) {
      setResetArmed(true)
      setNotice({ kind: 'info', text: 'Press reset again to confirm.' })
      return
    }
    const next = resetArchProgress()
    setProgress(next)
    recordedRef.current = null
    setResetArmed(false)
    setNotice({ kind: 'ok', text: 'Progress reset.' })
  }

  function primaryAction() {
    if (stats.overlay === 'timeout') {
      retryLevel()
      return
    }
    if (stats.overlay === 'complete') {
      exitToMap()
      return
    }
    if (stats.overlay === 'clear') {
      if (levelIndex >= LEVELS.length - 1) exitToMap()
      else startLevel(levelIndex + 1)
      return
    }
    if (stats.phase === 'running') return
    apiRef.current?.run()
  }

  if (screen === 'map') {
    return (
      <>
        <ArchipelagoMap
          progress={progress}
          onPlay={(levelId) => startLevel(levelId - 1)}
          onExport={exportProgress}
          onImport={chooseImport}
          onReset={resetProgress}
          resetArmed={resetArmed}
          notice={notice}
          muted={muted}
          onToggleMute={toggleMute}
        />
        <input
          ref={mergeInputRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => void importFile(event)}
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => void importFile(event)}
        />
      </>
    )
  }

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
  const primaryGlyph =
    stats.overlay === 'clear'
      ? '→'
      : stats.overlay === 'complete'
        ? '◎'
        : stats.overlay === 'timeout'
          ? '↻'
          : stats.phase === 'running'
            ? '…'
            : '▶'
  const primaryLabel =
    stats.overlay === 'clear'
      ? 'Next level'
      : stats.overlay === 'complete'
        ? 'Back to campaign map'
        : stats.overlay === 'timeout'
          ? 'Retry level'
          : stats.phase === 'running'
            ? 'Running'
            : 'Run traffic'
  const primaryDisabled =
    stats.phase === 'running' ||
    (stats.overlay === 'none' && stats.phase === 'playing' && !stats.canRun)
  const primaryNext =
    stats.overlay !== 'none' || stats.phase === 'resolved' || stats.phase === 'complete'

  return (
    <main className="arc-shell">
      <header className="arc-head">
        <div className="arc-brand">
          <button
            type="button"
            className="arc-back"
            onClick={exitToMap}
            aria-label="Back to campaign map"
          >
            <Icon name="map" />
          </button>
          <div className="arc-wordmark">
            <b>ARCHIPELAGO</b>
            <span>
              {chapter.title} · {TWIST_LABEL[twist]}
            </span>
          </div>
        </div>
        <div className="arc-head-actions">
          <span className="arc-run-meta" aria-label={`Level ${level.id} of ${ARCH_TOTAL_LEVELS}`}>
            <b>{String(level.id).padStart(2, '0')}</b>
            <span>/{ARCH_TOTAL_LEVELS}</span>
          </span>
          <span className={`arc-twist twist-${twist}`} aria-hidden="true">
            <Icon name={TWIST_ICON[twist]} />
          </span>
          {boss && (
            <span className="arc-boss-mark" aria-label="Boss">
              ✦
            </span>
          )}
          <span
            className="arc-stat"
            aria-label={`${totalStars} of ${ARCH_MAX_STARS} stars`}
          >
            <Icon name="star" filled />
            <b>
              {totalStars}/{ARCH_MAX_STARS}
            </b>
          </span>
          <button
            type="button"
            className="arc-icon-btn"
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Sound off' : 'Sound on'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <section className="arc-main">
        <div className="arc-meters" aria-label="Run status">
          <div
            className={`arc-meter ${slaWarn ? 'is-warn' : slaGood ? 'is-good' : ''}`}
          >
            <span>SLA</span>
            <b>{slaShown}</b>
            <small>{Math.round(stats.targetSla * 100)}%</small>
          </div>
          <div className={`arc-meter ${overBudget ? 'is-warn' : ''}`}>
            <span>COST</span>
            <b>{formatCost(stats.cost)}</b>
            <small>/{formatCost(stats.budget)}</small>
          </div>
          <div className={`arc-meter ${lowTime ? 'is-low' : ''}`}>
            <span>TIME</span>
            <b>{formatClock(stats.timeLeftMs)}</b>
            <small>
              {level.id}/{ARCH_TOTAL_LEVELS}
            </small>
          </div>
        </div>

        <div className="arc-play">
          <div className="arc-stage-wrap">
            <h1 className="visually-hidden">
              Archipelago level {level.id}, {level.title}
            </h1>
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
                onClick={primaryAction}
                disabled={primaryDisabled}
                aria-label={primaryLabel}
              >
                {primaryGlyph}
              </button>
              <button
                type="button"
                className="arc-tool"
                onClick={() => {
                  recordPendingResult()
                  apiRef.current?.reset()
                }}
                disabled={stats.overlay === 'clear' || stats.overlay === 'complete'}
                aria-label="Reset level"
              >
                ↻
              </button>
              <button
                type="button"
                className="arc-tool"
                onClick={toggleMute}
                aria-pressed={muted}
                aria-label={muted ? 'Sound off' : 'Sound on'}
              >
                {muted ? '🔇' : '🔊'}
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
                      >
                        <span className={`arc-glyph is-${service.id}`} aria-hidden="true">
                          <span>{service.label.slice(0, 1)}</span>
                        </span>
                        <span className="arc-service-copy">
                          <b>{service.label}</b>
                        </span>
                        <span className="arc-service-zone" aria-hidden="true">
                          {slot.zone === null ? '—' : ZONE_BY_ID[slot.zone].letter}
                        </span>
                        <span className="visually-hidden">
                          {`${service.name}. ${
                            slot.zone
                              ? `On ${ZONE_BY_ID[slot.zone].name}.`
                              : 'Not placed.'
                          } ${slot.replicas} replicas. Key ${index + 1}.`}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="arc-build-row">
                <span className="arc-build-label">Island</span>
                <div className="arc-islands" role="group" aria-label="Place selected service">
                  {ZONES.map((zone) => {
                    const storm = stats.stormZones.includes(zone.id)
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        className={`arc-island ${storm ? 'is-storm' : ''}`}
                        onClick={() => apiRef.current?.placeSelected(zone.id)}
                        disabled={locked}
                        aria-pressed={selectedSlot.zone === zone.id}
                      >
                        <b>
                          <em>{zone.letter}</em>
                        </b>
                        <small>
                          {SERVICE_BY_ID[zone.bonus].label} +25%
                          {storm ? ' ⚠' : ''}
                        </small>
                        <span className="visually-hidden">
                          {`${zone.name}. ${
                            SERVICE_BY_ID[zone.bonus].name
                          } site bonus 25 percent${storm ? ', storm forecast' : ''}. Place ${
                            SERVICE_BY_ID[stats.selected].label
                          } here.`}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="arc-build-row">
                <span className="arc-build-label">Replicas</span>
                <div
                  className="arc-replicas"
                  role="group"
                  aria-label="Replicas for selected service"
                >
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
                    disabled={
                      locked ||
                      stats.build.edge.zone === null ||
                      stats.build.app.zone === null
                    }
                    onClick={() => apiRef.current?.toggleLink('edgeApp')}
                    aria-label="L→C, LINK to CORE"
                  >
                    L→C
                  </button>
                  <button
                    type="button"
                    className="arc-link"
                    aria-pressed={stats.links.appData}
                    disabled={
                      locked ||
                      stats.build.app.zone === null ||
                      stats.build.data.zone === null
                    }
                    onClick={() => apiRef.current?.toggleLink('appData')}
                    aria-label="C→D, CORE to DATA"
                  >
                    C→D
                  </button>
                </div>
              </div>
            </div>

            <p className="arc-keys visually-hidden">
              Drag to build · 1–3 pick · A/B/C place · +/− replicas · L connect · Space
              run · R reset
            </p>

            <p id="archipelago-help" className="visually-hidden">
              {level.brief} Drag a service card onto an island. Drag a placed service
              onto another service to connect LINK, CORE and DATA. Use the service and
              island buttons below, plus the replica and link controls, for keyboard
              play. Press Space to run traffic. Chapter one adds a late surge: traffic
              rises after three seconds. Chapter two greys one island and removes one
              replica there. Chapter three greys two islands at once. Two or more
              replicas keep a service alive. Goal: hold the SLA target without
              exceeding the budget.
            </p>
          </div>
        </div>
      </section>
    </main>
  )
}

import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import {
  DEPENDENCIES,
  LEVELS,
  MAX_STARS,
  OUTAGE_LIMIT,
  SYSTEMS,
  SYSTEM_IDS,
  formatClock,
  isCutoverReady,
  levelForIndex,
  outageAfterMiss,
  outageAfterStale,
  placedCount,
  scoreLevel,
  starsFor,
  validateCutover,
} from './legacy-maze-rules'
import type { CutoverCheck, LevelRule, SystemId } from './legacy-maze-rules'
import './legacy-maze.css'

type Phase = 'playing' | 'cutting' | 'resolved' | 'failed' | 'complete'
type FailReason = 'time' | 'outage'
type MessageTone = 'neutral' | 'good' | 'bad'
type ChamberState = 'legacy' | 'live' | 'fault'
type EdgeState = 'idle' | 'ok' | 'bad' | 'hidden'
type WaveState = 'idle' | 'ok' | 'bad'

type LmzStats = {
  level: number
  timeLeftMs: number
  outage: number
  phase: Phase
  placed: (SystemId | null)[]
  levelStars: number
  levelScore: number
  runStars: number
  runScore: number
  misses: number
  failReason: FailReason | null
  message: string
  scanned: boolean
  severed: boolean
}

type SceneCallbacks = {
  onStats: (stats: LmzStats) => void
  reducedMotion: boolean
}

type SceneData = {
  level?: number
  run?: { score?: number; stars?: number }
}

type Point = { x: number; y: number }

type ChamberView = {
  id: SystemId
  container: Phaser.GameObjects.Container
  plate: Phaser.GameObjects.Graphics
  glow: Phaser.GameObjects.Graphics
  led: Phaser.GameObjects.Arc
  stateText: Phaser.GameObjects.Text
}

type SlotView = {
  index: number
  container: Phaser.GameObjects.Container
  ring: Phaser.GameObjects.Graphics
  number: Phaser.GameObjects.Text
  cursor: Phaser.GameObjects.Text
  mini: Phaser.GameObjects.Container
  miniDisc: Phaser.GameObjects.Graphics
  miniText: Phaser.GameObjects.Text
}

type TokenView = {
  id: SystemId
  container: Phaser.GameObjects.Container
  plate: Phaser.GameObjects.Graphics
  name: Phaser.GameObjects.Text
  role: Phaser.GameObjects.Text
  mono: Phaser.GameObjects.Text
  badge: Phaser.GameObjects.Text
  key: Phaser.GameObjects.Text
  homeX: number
  homeY: number
}

type LmzApi = {
  cutover: () => void
  advance: () => void
  restartRun: () => void
  setMuted: (muted: boolean) => void
}

const WIDTH = 900
const HEIGHT = 700
const RAIL_Y = 476
const RAIL_START = 104
const SLOT_X = [200, 430, 660] as const
const SOCKET_R = 52
const PORTAL_X = 800
const PORTAL_R = 30
const STALE_X = 744
const STALE_Y = 404
const TOKEN_Y = 618
const TOKEN_W = 196
const TOKEN_H = 112

const CHAMBER: Record<SystemId, { x: number; y: number; w: number; h: number }> = {
  orion: { x: 225, y: 215, w: 214, h: 96 },
  sklad: { x: 625, y: 205, w: 210, h: 94 },
  compass: { x: 465, y: 342, w: 232, h: 94 },
}

const EDGE_PATHS: Record<string, { points: Point[]; label: Point }> = {
  'orion-sklad': {
    points: [
      { x: 332, y: 205 },
      { x: 430, y: 205 },
      { x: 430, y: 180 },
      { x: 520, y: 180 },
    ],
    label: { x: 432, y: 164 },
  },
  'orion-compass': {
    points: [
      { x: 300, y: 263 },
      { x: 300, y: 282 },
      { x: 383, y: 295 },
    ],
    label: { x: 330, y: 281 },
  },
  'sklad-compass': {
    points: [
      { x: 615, y: 252 },
      { x: 615, y: 272 },
      { x: 540, y: 295 },
    ],
    label: { x: 640, y: 268 },
  },
}

const STALE_POINTS: Point[] = [
  { x: 581, y: 352 },
  { x: STALE_X, y: 352 },
  { x: STALE_X, y: 452 },
]

const C = {
  bg: 0x07151a,
  panel: 0x0a2027,
  panel2: 0x0d272e,
  line: 0x263b3c,
  cream: 0xf2e8d6,
  chalk: 0xd8d0bf,
  muted: 0x8aa19b,
  dim: 0x5d716c,
  amber: 0xe0b06a,
  teal: 0x7fd0a0,
  ice: 0x9bbbd6,
  red: 0xef6a4c,
  darkRed: 0x7a2b22,
  gilt: 0xc99a4a,
}

const CSS = {
  cream: '#f2e8d6',
  chalk: '#d8d0bf',
  muted: '#8aa19b',
  dim: '#7c908b',
  amber: '#e0b06a',
  teal: '#7fd0a0',
  ice: '#9bbbd6',
  red: '#ef6a4c',
  ink: '#132128',
}

const FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace"
const FONT_SERIF = "Georgia, 'Times New Roman', serif"
const FONT_SANS = "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"

const INITIAL_STATS: LmzStats = {
  level: 0,
  timeLeftMs: LEVELS[0].seconds * 1000,
  outage: 0,
  phase: 'playing',
  placed: [null, null, null],
  levelStars: 0,
  levelScore: 0,
  runStars: 0,
  runScore: 0,
  misses: 0,
  failReason: null,
  message: LEVELS[0].hint,
  scanned: false,
  severed: false,
}

function samplePolyline(points: Point[], t: number): Point {
  const clamped = Math.max(0, Math.min(1, t))
  const lengths: number[] = []
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const length = Phaser.Math.Distance.Between(
      points[index - 1].x,
      points[index - 1].y,
      points[index].x,
      points[index].y,
    )
    lengths.push(length)
    total += length
  }
  let target = clamped * total
  for (let index = 0; index < lengths.length; index += 1) {
    if (target <= lengths[index]) {
      const ratio = lengths[index] === 0 ? 0 : target / lengths[index]
      return {
        x: Phaser.Math.Linear(points[index].x, points[index + 1].x, ratio),
        y: Phaser.Math.Linear(points[index].y, points[index + 1].y, ratio),
      }
    }
    target -= lengths[index]
  }
  return points[points.length - 1]
}

class LegacyMazeScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean

  private levelIndex = 0
  private level: LevelRule = LEVELS[0]
  private runScore = 0
  private runStars = 0

  private phase: Phase = 'playing'
  private timeLeftMs = LEVELS[0].seconds * 1000
  private outage = 0
  private misses = 0
  private levelStars = 0
  private levelScore = 0
  private failReason: FailReason | null = null
  private waves: (SystemId | null)[] = [null, null, null]
  private selectedSystem: SystemId | null = null
  private cursor = 0
  private keyboardFocus = false
  private hoverSlot: number | null = null
  private dragging: SystemId | null = null
  private scanned = false
  private severed = false
  private message = ''
  private messageTone: MessageTone = 'neutral'
  private messageUntil = 0
  private migrated: SystemId[] = []
  private errorEdge: string | null = null
  private railSegments: WaveState[] = ['idle', 'idle', 'idle', 'idle']
  private portalOpen = false
  private lastSecond = LEVELS[0].seconds
  private activeSlot: number | null = null

  private meterView = { value: 0 }
  private edgeStates: Record<string, EdgeState> = {}
  private pulseT = 0

  private bgGfx!: Phaser.GameObjects.Graphics
  private edgeGfx!: Phaser.GameObjects.Graphics
  private edgePulseGfx!: Phaser.GameObjects.Graphics
  private tetherGfx!: Phaser.GameObjects.Graphics
  private staleGfx?: Phaser.GameObjects.Graphics
  private staleZone?: Phaser.GameObjects.Zone
  private staleLabel?: Phaser.GameObjects.Text
  private scanContainer?: Phaser.GameObjects.Container
  private railBase!: Phaser.GameObjects.Graphics
  private railGfx!: Phaser.GameObjects.Graphics
  private portalGfx!: Phaser.GameObjects.Graphics
  private portalLabel!: Phaser.GameObjects.Text
  private meterGfx!: Phaser.GameObjects.Graphics
  private timerBar!: Phaser.GameObjects.Rectangle
  private timerText!: Phaser.GameObjects.Text
  private outageText!: Phaser.GameObjects.Text
  private messageText!: Phaser.GameObjects.Text
  private orb!: Phaser.GameObjects.Container
  private orbCore!: Phaser.GameObjects.Arc
  private fxLayer!: Phaser.GameObjects.Container
  private trailEvent?: Phaser.Time.TimerEvent

  private chamberViews = new Map<SystemId, ChamberView>()
  private edgeLabels = new Map<string, Phaser.GameObjects.Text>()
  private slotViews: SlotView[] = []
  private tokenViews = new Map<SystemId, TokenView>()

  private audio: AudioContext | null = null
  private muted = false

  constructor(callbacks: SceneCallbacks) {
    super('legacy-maze')
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = Phaser.Math.Clamp(Math.round(payload.level ?? 0), 0, LEVELS.length - 1)
    this.runScore = Math.max(0, Math.round(payload.run?.score ?? 0))
    this.runStars = Math.max(0, Math.round(payload.run?.stars ?? 0))
  }

  create() {
    this.level = levelForIndex(this.levelIndex)
    this.resetState()

    this.cameras.main.setBackgroundColor('#07151a')
    this.drawBackground()
    this.createEdgeLayer()
    this.createScanSeal()
    this.createStaleLink()
    this.createChambers()
    this.createRail()
    this.createSlots()
    this.createTokens()
    this.createHud()
    this.createOrb()
    this.fxLayer = this.add.container(0, 0).setDepth(50)

    this.bindInput()
    this.refreshAll()
    this.updateMessage()
    this.updateHud()
    this.report()
  }

  update(time: number, delta: number) {
    if (this.phase !== 'playing') {
      if (this.errorEdge) this.animateEdgePulse(delta)
      return
    }

    const step = Math.min(delta, 100)
    this.timeLeftMs = Math.max(0, this.timeLeftMs - step)

    if (this.messageUntil > 0 && time > this.messageUntil) {
      this.messageUntil = 0
      this.setMessage(this.level.hint, 'neutral', 0)
    }

    const second = Math.ceil(this.timeLeftMs / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      this.updateHud()
      this.report()
      if (second <= 5 && second > 0) this.playTick()
    }

    const ratio = Phaser.Math.Clamp(this.timeLeftMs / (this.level.seconds * 1000), 0, 1)
    this.timerBar.scaleX = ratio

    if (this.timeLeftMs <= 10_000 && !this.reducedMotion) {
      const pulse = 1 + Math.sin(time / 105) * 0.025
      this.timerText.setScale(pulse)
    } else {
      this.timerText.setScale(1)
    }

    if (this.errorEdge) this.animateEdgePulse(delta)
    if (this.timeLeftMs <= 0) this.fail('time')
  }

  cutover() {
    if (this.phase !== 'playing') return
    this.ensureAudio()
    this.keyboardFocus = false
    this.selectedSystem = null
    this.redrawTokens()

    if (!isCutoverReady(this.waves)) {
      this.flashEmptySlots()
      this.setMessage('Fill all three waves.', 'bad', 1600)
      this.playSoftFault()
      return
    }

    this.prepareCutover()
    this.phase = 'cutting'
    this.failReason = null
    this.setMessage('Cutover running.', 'neutral', 0)
    this.syncInteractivity()
    this.report()
    this.playLever()
    this.time.delayedCall(this.reducedMotion ? 20 : 120, () => this.runCutover())
  }

  advance() {
    if (this.phase === 'failed') {
      this.restartLevel()
      return
    }
    if (this.phase === 'resolved') {
      this.scene.restart({
        level: this.levelIndex + 1,
        run: { score: this.runScore, stars: this.runStars },
      })
      return
    }
    if (this.phase === 'complete') this.restartRun()
  }

  restartRun() {
    this.scene.restart({ level: 0, run: { score: 0, stars: 0 } })
  }

  setMuted(muted: boolean) {
    this.muted = muted
  }

  private restartLevel() {
    this.scene.restart({
      level: this.levelIndex,
      run: { score: this.runScore, stars: this.runStars },
    })
  }

  private resetState() {
    this.phase = 'playing'
    this.timeLeftMs = this.level.seconds * 1000
    this.outage = 0
    this.misses = 0
    this.levelStars = 0
    this.levelScore = 0
    this.failReason = null
    this.waves = [null, null, null]
    this.selectedSystem = null
    this.cursor = 0
    this.keyboardFocus = false
    this.hoverSlot = null
    this.dragging = null
    this.scanned = false
    this.severed = false
    this.message = this.level.hint
    this.messageTone = 'neutral'
    this.messageUntil = 0
    this.migrated = []
    this.errorEdge = null
    this.railSegments = ['idle', 'idle', 'idle', 'idle']
    this.portalOpen = false
    this.lastSecond = this.level.seconds
    this.activeSlot = null
    this.meterView = { value: 0 }
    this.pulseT = 0
    this.trailEvent = undefined
    this.edgeStates = {}
    this.chamberViews.clear()
    this.edgeLabels.clear()
    this.slotViews = []
    this.tokenViews.clear()
    for (const dependency of DEPENDENCIES) {
      this.edgeStates[dependency.id] =
        this.level.hiddenEdge === dependency.id ? 'hidden' : 'idle'
    }
  }

  private bindInput() {
    this.input.topOnly = true
    const backdrop = this.add.zone(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT).setDepth(2)
    backdrop.setInteractive()
    backdrop.on('pointerdown', () => {
      if (this.phase !== 'playing') return
      this.keyboardFocus = false
      if (this.selectedSystem) {
        this.selectedSystem = null
        this.redrawTokens()
        this.redrawSlots()
      }
    })

    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)
  }

  private onShutdown() {
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.trailEvent?.remove(false)
    this.trailEvent = undefined
  }

  private onDestroy() {
    this.audio?.close()
    this.audio = null
  }

  private onKeyDown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const target = event.target as HTMLElement | null
    const active = document.activeElement as HTMLElement | null
    const formTags = ['INPUT', 'TEXTAREA', 'SELECT']
    if (target && formTags.includes(target.tagName)) return
    if (active && formTags.includes(active.tagName)) return
    const onButton = target?.tagName === 'BUTTON' || active?.tagName === 'BUTTON'

    if (event.code === 'Space' || event.code === 'Enter') {
      if (onButton) return
      event.preventDefault()
      if (event.repeat) return
      if (this.phase === 'playing') this.cutover()
      else this.advance()
      return
    }

    if (event.code === 'KeyC') {
      if (event.repeat) return
      if (this.phase === 'playing') {
        event.preventDefault()
        this.cutover()
      }
      return
    }

    if (event.code === 'KeyE') {
      if (event.repeat || this.phase !== 'playing') return
      event.preventDefault()
      if (this.level.hiddenEdge && !this.scanned) {
        this.scanHiddenLink()
        return
      }
      if (this.level.staleLink && !this.severed) {
        this.severStaleLink()
      }
      return
    }

    if (event.code === 'KeyR') {
      if (event.repeat) return
      if (this.phase === 'failed' || this.phase === 'resolved' || this.phase === 'complete') {
        event.preventDefault()
        this.advance()
      }
      return
    }

    if (this.phase !== 'playing') return

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      this.keyboardFocus = true
      const delta = event.key === 'ArrowLeft' ? -1 : 1
      this.cursor = (this.cursor + delta + SLOT_X.length) % SLOT_X.length
      this.redrawSlots()
      return
    }

    if (/^(Digit|Numpad)[1-3]$/.test(event.code)) {
      event.preventDefault()
      if (event.repeat) return
      const index = Number(event.code.slice(-1)) - 1
      const system = SYSTEM_IDS[index]
      if (!system) return
      this.keyboardFocus = true
      this.ensureAudio()
      this.placeSystem(system, this.cursor)
      return
    }

    if (event.code === 'Backspace' || event.code === 'Delete') {
      event.preventDefault()
      this.keyboardFocus = true
      if (this.waves[this.cursor]) this.clearSlot(this.cursor)
      return
    }
  }

  private drawBackground() {
    this.bgGfx = this.add.graphics().setDepth(0)
    const g = this.bgGfx
    g.fillStyle(C.bg, 1)
    g.fillRect(0, 0, WIDTH, HEIGHT)

    g.fillStyle(0x0d2a31, 0.22)
    g.fillCircle(760, 160, 320)
    g.fillStyle(0x0c2730, 0.18)
    g.fillCircle(760, 160, 230)
    g.fillStyle(0x0a222a, 0.18)
    g.fillCircle(760, 160, 140)
    g.fillStyle(0x0c262d, 0.16)
    g.fillCircle(110, 590, 300)

    for (let x = 0; x <= WIDTH; x += 50) {
      const major = x % 200 === 0
      g.lineStyle(1, C.teal, major ? 0.055 : 0.026)
      g.lineBetween(x, 0, x, HEIGHT)
    }
    for (let y = 0; y <= HEIGHT; y += 50) {
      const major = y % 200 === 0
      g.lineStyle(1, C.teal, major ? 0.05 : 0.024)
      g.lineBetween(0, y, WIDTH, y)
    }

    for (let index = 0; index < 7; index += 1) {
      g.lineStyle(1, C.teal, 0.035)
      g.strokeCircle(800, 610, 70 + index * 52)
      g.strokeCircle(80, 90, 50 + index * 38)
    }

    g.lineStyle(1, C.chalk, 0.18)
    g.lineBetween(40, 94, 860, 94)
    g.lineBetween(40, 92, 40, 96)
    g.lineBetween(860, 92, 860, 96)

    g.lineStyle(1, C.chalk, 0.2)
    const marks: Point[] = [
      { x: 28, y: 28 },
      { x: 872, y: 28 },
      { x: 28, y: 672 },
      { x: 872, y: 672 },
    ]
    marks.forEach((mark) => {
      g.lineBetween(mark.x - 5, mark.y, mark.x + 5, mark.y)
      g.lineBetween(mark.x, mark.y - 5, mark.x, mark.y + 5)
    })

    this.label(44, 682, 'N 55.4 · E 37.2', 8, CSS.dim, 'mono').setAlpha(0.55)
    this.label(856, 682, 'CUTOVER SHEET 01', 8, CSS.dim, 'mono', 1).setAlpha(0.55)

    const sweep = this.add
      .rectangle(WIDTH / 2, 140, WIDTH - 80, 1, C.teal, 0.07)
      .setDepth(1)
    if (!this.reducedMotion) {
      this.tweens.add({
        targets: sweep,
        y: 430,
        duration: 6400,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    } else {
      sweep.setVisible(false)
    }
  }

  private createEdgeLayer() {
    this.edgeGfx = this.add.graphics().setDepth(5)
    this.edgePulseGfx = this.add.graphics().setDepth(6)
    this.tetherGfx = this.add.graphics().setDepth(7)

    for (const dependency of DEPENDENCIES) {
      const path = EDGE_PATHS[dependency.id]
      const text = this.label(
        path.label.x,
        path.label.y,
        dependency.short,
        9,
        CSS.muted,
        'mono',
        0.5,
        0.5,
      )
      text.setAlpha(0.48)
      text.setDepth(6)
      this.edgeLabels.set(dependency.id, text)
    }

    this.redrawEdges()
    this.redrawTethers()
  }

  private createStaleLink() {
    if (!this.level.staleLink) return
    this.staleGfx = this.add.graphics().setDepth(9)
    this.drawStaleLink()
    this.staleZone = this.add
      .zone(STALE_X, 404, 64, 116)
      .setDepth(26)
      .setInteractive({ useHandCursor: true })
    this.staleZone.on('pointerdown', () => this.severStaleLink())

    if (!this.reducedMotion) {
      this.tweens.add({
        targets: this.staleGfx,
        alpha: 0.55,
        duration: 620,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  private drawStaleLink() {
    if (!this.staleGfx) return
    const g = this.staleGfx
    g.clear()
    g.lineStyle(10, C.red, 0.06)
    g.lineBetween(STALE_POINTS[1].x, STALE_POINTS[1].y, STALE_X, 452)
    this.dashedPolyline(g, STALE_POINTS, C.red, 0.78, 2, 7, 8)

    // Chain link: two interlocking rings.
    g.lineStyle(2, C.red, 0.95)
    g.strokeCircle(STALE_X - 6, STALE_Y, 7)
    g.strokeCircle(STALE_X + 6, STALE_Y, 7)
    g.lineBetween(STALE_X - 13, STALE_Y, STALE_X - 19, STALE_Y)
    g.lineBetween(STALE_X + 13, STALE_Y, STALE_X + 19, STALE_Y)
    g.fillStyle(C.red, 0.14)
    g.fillCircle(STALE_X, STALE_Y, 22)

    g.fillStyle(C.red, 0.9)
    const tip = STALE_POINTS[STALE_POINTS.length - 1]
    g.beginPath()
    g.moveTo(tip.x, tip.y)
    g.lineTo(tip.x - 6, tip.y - 10)
    g.lineTo(tip.x + 6, tip.y - 10)
    g.closePath()
    g.fillPath()

    this.staleLabel = this.label(STALE_X, 440, 'CUT', 8, CSS.red, 'mono', 0.5, 0.5)
    this.staleLabel.setAlpha(0.8)
    this.staleLabel.setDepth(9)
  }

  private createChambers() {
    for (const id of SYSTEM_IDS) {
      const box = CHAMBER[id]
      const system = SYSTEMS[id]
      const container = this.add.container(box.x, box.y).setDepth(12)
      const glow = this.add.graphics()
      const plate = this.add.graphics()
      const disc = this.add.graphics()
      disc.fillStyle(system.accent, 0.13)
      disc.fillCircle(-box.w / 2 + 40, 0, 27)
      disc.lineStyle(1.5, system.accent, 0.8)
      disc.strokeCircle(-box.w / 2 + 40, 0, 27)

      const mono = this.label(-box.w / 2 + 40, 0, system.short, 15, CSS.cream, 'mono', 0.5, 0.5)
      const name = this.label(-box.w / 2 + 78, -20, system.name, 25, CSS.cream, 'serif')
      name.setAlpha(0.96)
      const role = this.label(-box.w / 2 + 78, 12, system.role, 9, CSS.muted, 'mono')
      const led = this.add.circle(box.w / 2 - 24, -box.h / 2 + 20, 4, C.dim)
      led.setStrokeStyle(1, C.chalk, 0.4)
      const stateText = this.label(box.w / 2 - 14, box.h / 2 - 15, 'LEGACY', 8, CSS.dim, 'mono', 1, 0.5)

      container.add([glow, plate, disc, mono, name, role, led, stateText])
      this.chamberViews.set(id, { id, container, plate, glow, led, stateText })
    }

    for (const id of SYSTEM_IDS) this.paintChamber(id, 'legacy')
  }

  private paintChamber(id: SystemId, state: ChamberState) {
    const view = this.chamberViews.get(id)
    if (!view) return
    const box = CHAMBER[id]
    const accent = SYSTEMS[id].accent
    const color = state === 'live' ? C.teal : state === 'fault' ? C.red : C.line
    const fill = state === 'live' ? 0x0c2b27 : state === 'fault' ? 0x2a1512 : C.panel

    this.tweens.killTweensOf(view.container)
    this.tweens.killTweensOf(view.glow)
    view.container.setScale(1)
    view.glow.setAlpha(1)
    view.glow.clear()
    view.plate.clear()

    view.plate.fillStyle(fill, 1)
    view.plate.fillRoundedRect(-box.w / 2, -box.h / 2, box.w, box.h, 10)
    view.plate.lineStyle(state === 'legacy' ? 1 : 1.6, color, state === 'legacy' ? 0.72 : 0.96)
    view.plate.strokeRoundedRect(-box.w / 2, -box.h / 2, box.w, box.h, 10)
    view.plate.lineStyle(1, color, 0.14)
    view.plate.strokeRoundedRect(-box.w / 2 + 7, -box.h / 2 + 7, box.w - 14, box.h - 14, 7)

    const ct = 13
    const left = -box.w / 2
    const right = box.w / 2
    const top = -box.h / 2
    const bottom = box.h / 2
    view.plate.lineStyle(1.5, accent, state === 'legacy' ? 0.28 : 0.7)
    view.plate.lineBetween(left, top + 10, left, top)
    view.plate.lineBetween(left, top, left + ct, top)
    view.plate.lineBetween(right - ct, top, right, top)
    view.plate.lineBetween(right, top, right, top + 10)

    view.plate.lineStyle(1, color, 0.25)
    for (let index = 0; index < 10; index += 1) {
      const x = right - 18 - index * 5
      view.plate.lineBetween(x, bottom - 13, x, bottom - 8)
    }

    view.led.setFillStyle(color, state === 'legacy' ? 0.55 : 1)
    view.led.setStrokeStyle(1, color, 0.9)
    view.stateText
      .setText(state === 'live' ? 'LIVE' : state === 'fault' ? 'FAULT' : 'LEGACY')
      .setColor(state === 'live' ? CSS.teal : state === 'fault' ? CSS.red : CSS.dim)

    if (state === 'live') {
      view.glow.lineStyle(7, C.teal, 0.07)
      view.glow.strokeRoundedRect(-box.w / 2 - 4, -box.h / 2 - 4, box.w + 8, box.h + 8, 12)
      view.glow.lineStyle(1.5, C.teal, 0.5)
      view.glow.strokeRoundedRect(-box.w / 2 - 4, -box.h / 2 - 4, box.w + 8, box.h + 8, 12)
      if (!this.reducedMotion) {
        this.tweens.add({
          targets: view.glow,
          alpha: 0.45,
          duration: 900,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        })
      }
    }
  }

  private pulseChamber(id: SystemId) {
    if (this.reducedMotion) return
    const view = this.chamberViews.get(id)
    if (!view) return
    this.tweens.add({
      targets: view.container,
      scale: 1.025,
      duration: 130,
      yoyo: true,
      ease: 'Quad.easeOut',
    })
  }

  private createRail() {
    this.railBase = this.add.graphics().setDepth(15)
    const g = this.railBase
    g.fillStyle(0x081a20, 0.94)
    g.fillRoundedRect(92, RAIL_Y - 15, 724, 30, 15)
    g.lineStyle(1, C.line, 0.9)
    g.strokeRoundedRect(92, RAIL_Y - 15, 724, 30, 15)
    for (let x = 110; x <= 800; x += 14) {
      g.lineStyle(1, C.chalk, 0.1)
      g.lineBetween(x, RAIL_Y - 10, x, RAIL_Y - 7)
    }
    this.label(98, RAIL_Y - 36, 'CUTOVER RAIL', 8, CSS.dim, 'mono').setAlpha(0.6).setDepth(16)

    this.railGfx = this.add.graphics().setDepth(16)
    this.portalGfx = this.add.graphics().setDepth(17)
    this.portalLabel = this.label(PORTAL_X, RAIL_Y + 40, 'LIVE', 8, CSS.dim, 'mono', 0.5, 0.5)
    this.portalLabel.setDepth(18)
    this.drawRail()
  }

  private drawRail() {
    if (!this.railGfx || !this.portalGfx || !this.portalLabel) return
    const g = this.railGfx
    g.clear()
    const xs = [RAIL_START, ...SLOT_X, PORTAL_X]
    for (let index = 0; index < xs.length - 1; index += 1) {
      const state = this.railSegments[index] ?? 'idle'
      const color = state === 'ok' ? C.teal : state === 'bad' ? C.red : C.line
      g.lineStyle(9, color, state === 'idle' ? 0.02 : 0.09)
      g.lineBetween(xs[index], RAIL_Y, xs[index + 1], RAIL_Y)
      g.lineStyle(state === 'idle' ? 2 : 3.5, color, state === 'idle' ? 0.45 : 0.95)
      g.lineBetween(xs[index], RAIL_Y, xs[index + 1], RAIL_Y)
    }
    g.lineStyle(1, C.chalk, 0.12)
    g.lineBetween(RAIL_START, RAIL_Y + 10, PORTAL_X, RAIL_Y + 10)

    const p = this.portalGfx
    p.clear()
    const open = this.portalOpen
    const ready = isCutoverReady(this.waves)
    const color = open ? C.teal : ready ? C.amber : C.dim
    p.fillStyle(0x07181d, 0.95)
    p.fillCircle(PORTAL_X, RAIL_Y, PORTAL_R - 4)
    p.lineStyle(open ? 3 : 1.6, color, open ? 1 : ready ? 0.9 : 0.5)
    p.strokeCircle(PORTAL_X, RAIL_Y, PORTAL_R)
    p.lineStyle(1, color, 0.28)
    p.strokeCircle(PORTAL_X, RAIL_Y, PORTAL_R - 9)
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2
      const inner = PORTAL_R + 4
      const outer = PORTAL_R + (index % 3 === 0 ? 10 : 7)
      p.lineStyle(1, color, 0.55)
      p.lineBetween(
        PORTAL_X + Math.cos(angle) * inner,
        RAIL_Y + Math.sin(angle) * inner,
        PORTAL_X + Math.cos(angle) * outer,
        RAIL_Y + Math.sin(angle) * outer,
      )
    }
    if (open) {
      p.fillStyle(C.teal, 0.14)
      p.fillCircle(PORTAL_X, RAIL_Y, PORTAL_R - 7)
      p.lineStyle(2, C.cream, 0.9)
      p.lineBetween(PORTAL_X - 6, RAIL_Y, PORTAL_X - 1, RAIL_Y + 5)
      p.lineBetween(PORTAL_X - 1, RAIL_Y + 5, PORTAL_X + 8, RAIL_Y - 6)
    } else {
      p.fillStyle(color, 0.55)
      p.fillCircle(PORTAL_X, RAIL_Y, 3)
    }
    this.portalLabel
      .setText(open ? 'OPEN' : ready ? 'READY' : 'LIVE')
      .setColor(open ? CSS.teal : ready ? CSS.amber : CSS.dim)
  }

  private createSlots() {
    SLOT_X.forEach((x, index) => {
      const container = this.add.container(x, RAIL_Y).setDepth(20)
      const ring = this.add.graphics()
      const number = this.label(0, -72, `0${index + 1}`, 11, CSS.muted, 'mono', 0.5, 0.5)
      const cursor = this.label(0, -90, 'KEY', 8, CSS.amber, 'mono', 0.5, 0.5)
      cursor.setVisible(false)
      const mini = this.add.container(0, 0)
      const miniDisc = this.add.graphics()
      const miniText = this.label(0, 0, '', 24, CSS.cream, 'serif', 0.5, 0.5)
      mini.add([miniDisc, miniText])
      mini.setVisible(false)
      container.add([ring, number, cursor, mini])
      container.setSize(SOCKET_R * 2 + 28, SOCKET_R * 2 + 28)
      container.setInteractive({ useHandCursor: true })

      container.on('pointerover', () => {
        if (this.phase !== 'playing') return
        this.hoverSlot = index
        this.redrawSlots()
      })
      container.on('pointerout', () => {
        if (this.hoverSlot === index) {
          this.hoverSlot = null
          this.redrawSlots()
        }
      })
      container.on('pointerdown', () => this.onSlotTap(index))

      this.slotViews.push({ index, container, ring, number, cursor, mini, miniDisc, miniText })
    })
    this.redrawSlots()
  }

  private onSlotTap(index: number) {
    if (this.phase !== 'playing') return
    this.ensureAudio()
    this.keyboardFocus = false
    this.cursor = index
    const occupant = this.waves[index]

    if (this.selectedSystem) {
      this.placeSystem(this.selectedSystem, index)
      return
    }
    if (occupant) {
      this.clearSlot(index)
      return
    }
    this.setMessage('Pick a system, then a wave.', 'neutral', 1500)
    this.playPick()
  }

  private redrawSlots() {
    for (const view of this.slotViews) this.drawSlot(view)
  }

  private drawSlot(view: SlotView) {
    const { index } = view
    const system = this.waves[index]
    const accent = system ? SYSTEMS[system].accent : C.dim
    const segment = this.railSegments[index] ?? 'idle'
    const hover = this.hoverSlot === index
    const keyed = this.keyboardFocus && this.cursor === index
    const active = this.activeSlot === index
    const color =
      segment === 'bad' ? C.red : segment === 'ok' ? C.teal : active ? C.amber : accent
    const g = view.ring
    g.clear()

    if (hover || keyed || active) {
      g.fillStyle(color, 0.055)
      g.fillCircle(0, 0, SOCKET_R + 8)
      g.lineStyle(hover ? 2 : 1.5, color, hover ? 0.9 : 0.55)
      g.strokeCircle(0, 0, SOCKET_R + 7)
    }

    g.fillStyle(0x07181d, 0.92)
    g.fillCircle(0, 0, SOCKET_R - 3)
    g.lineStyle(segment === 'idle' ? 1.5 : 2.5, color, system ? 0.92 : 0.42)
    g.strokeCircle(0, 0, SOCKET_R - 3)
    g.lineStyle(1, color, 0.2)
    g.strokeCircle(0, 0, SOCKET_R - 13)

    if (!system) {
      this.dashedCircle(g, 0, 0, 34, this.selectedSystem ? C.amber : C.dim, this.selectedSystem ? 0.6 : 0.4, 7, 7, 1.2)
      g.lineStyle(1.5, this.selectedSystem ? C.amber : C.dim, 0.55)
      g.lineBetween(-8, 0, 8, 0)
      g.lineBetween(0, -8, 0, 8)
    }

    if (system) {
      view.mini.setVisible(true)
      view.miniDisc.clear()
      view.miniDisc.fillStyle(accent, 0.15)
      view.miniDisc.fillCircle(0, 0, 30)
      view.miniDisc.lineStyle(1.5, accent, 0.9)
      view.miniDisc.strokeCircle(0, 0, 30)
      view.miniText.setText(SYSTEMS[system].short).setColor(CSS.cream)
    } else {
      view.mini.setVisible(false)
    }

    view.number.setText(`0${index + 1}`).setColor(system ? CSS.chalk : keyed ? CSS.amber : CSS.dim)
    view.cursor.setVisible(keyed)
    view.container.setScale(hover || keyed ? 1.045 : 1)
  }

  private createTokens() {
    SYSTEM_IDS.forEach((id, index) => {
      const system = SYSTEMS[id]
      const x = SLOT_X[index] ?? 200
      const container = this.add.container(x, TOKEN_Y).setDepth(30)
      const plate = this.add.graphics()
      const mono = this.label(-TOKEN_W / 2 + 40, 0, system.short, 15, CSS.cream, 'mono', 0.5, 0.5)
      const name = this.label(-TOKEN_W / 2 + 76, -24, system.name, 21, CSS.cream, 'serif')
      const role = this.label(-TOKEN_W / 2 + 76, 6, system.role, 9, CSS.muted, 'mono')
      const key = this.label(TOKEN_W / 2 - 22, -TOKEN_H / 2 + 15, String(index + 1), 10, CSS.chalk, 'mono', 0.5, 0.5)
      const badge = this.label(TOKEN_W / 2 - 14, TOKEN_H / 2 - 13, 'DRAG', 8, CSS.dim, 'mono', 1, 0.5)
      container.add([plate, mono, name, role, key, badge])
      container.setSize(TOKEN_W, TOKEN_H)
      container.setInteractive({ useHandCursor: true })
      this.input.setDraggable(container)

      container.on('pointerover', () => {
        if (this.phase !== 'playing' || this.dragging) return
        container.setScale(1.018)
      })
      container.on('pointerout', () => {
        if (this.phase !== 'playing' || this.dragging) return
        container.setScale(1)
      })
      container.on('pointerdown', () => {
        if (this.phase !== 'playing') return
        this.ensureAudio()
        this.keyboardFocus = false
        this.selectSystem(id)
      })
      container.on('dragstart', () => {
        if (this.phase !== 'playing') return
        this.ensureAudio()
        this.keyboardFocus = false
        this.dragging = id
        this.selectedSystem = id
        this.children.bringToTop(container)
        container.setScale(1.045)
        container.setAlpha(0.96)
        this.redrawTokens()
        this.redrawSlots()
        this.playPick()
      })
      container.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        if (this.dragging !== id) return
        container.setPosition(dragX, dragY)
        const slot = this.slotNear(dragX, dragY)
        if (slot !== this.hoverSlot) {
          this.hoverSlot = slot
          this.redrawSlots()
        }
      })
      container.on('dragend', (pointer: Phaser.Input.Pointer) => {
        if (this.dragging !== id) return
        this.dragging = null
        container.setAlpha(1)
        const slot = this.slotNear(pointer.x, pointer.y)
        this.hoverSlot = null
        this.redrawSlots()
        if (slot !== null) {
          this.placeSystem(id, slot)
          this.flyHome(id, true)
          return
        }
        this.flyHome(id, false)
      })
      this.tokenViews.set(id, {
        id,
        container,
        plate,
        name,
        role,
        mono,
        badge,
        key,
        homeX: x,
        homeY: TOKEN_Y,
      })
    })
    this.redrawTokens()
  }

  private slotNear(x: number, y: number): number | null {
    let best: number | null = null
    let bestDistance = 96
    SLOT_X.forEach((slotX, index) => {
      const distance = Phaser.Math.Distance.Between(x, y, slotX, RAIL_Y)
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    })
    return best
  }

  private selectSystem(id: SystemId) {
    if (this.phase !== 'playing') return
    const next = this.selectedSystem === id ? null : id
    if (next) this.playPick()
    this.selectedSystem = next
    this.redrawTokens()
    this.redrawSlots()
  }

  private placeSystem(id: SystemId, slot: number) {
    if (this.phase !== 'playing') return
    const from = this.waves.indexOf(id)
    if (from === slot) {
      this.selectedSystem = null
      this.redrawTokens()
      this.redrawSlots()
      return
    }

    const next = [...this.waves]
    const displaced = next[slot] ?? null
    if (from >= 0) next[from] = displaced
    next[slot] = id
    this.waves = next
    this.selectedSystem = null
    this.clearFault()
    this.cursor = next.findIndex((wave) => wave === null)
    if (this.cursor < 0) this.cursor = slot
    this.refreshAll()
    this.playPlace()
    if (isCutoverReady(this.waves)) {
      this.setMessage('Ready to cut.', 'good', 1800)
    }
    this.report()
  }

  private clearSlot(slot: number) {
    if (this.phase !== 'playing' || !this.waves[slot]) return
    const next = [...this.waves]
    next[slot] = null
    this.waves = next
    this.selectedSystem = null
    this.cursor = slot
    this.clearFault()
    this.refreshAll()
    this.playPick()
    this.report()
  }

  private flyHome(id: SystemId, placed: boolean) {
    const view = this.tokenViews.get(id)
    if (!view) return
    const container = view.container
    this.input.setDraggable(container, false)
    if (container.input) container.input.enabled = false
    container.setScale(1)

    if (this.reducedMotion) {
      container.setPosition(view.homeX, view.homeY)
      container.setAlpha(1)
      this.restoreToken(id)
      return
    }

    if (placed) {
      container.setDepth(45)
      this.tweens.add({
        targets: container,
        x: SLOT_X[this.waves.indexOf(id)] ?? view.homeX,
        y: RAIL_Y,
        scale: 0.36,
        alpha: 0,
        duration: 150,
        ease: 'Cubic.easeIn',
        onComplete: () => {
          container.setPosition(view.homeX, view.homeY)
          container.setScale(1)
          container.setAlpha(1)
          container.setDepth(30)
          this.restoreToken(id)
        },
      })
      return
    }

    this.tweens.add({
      targets: container,
      x: view.homeX,
      y: view.homeY,
      duration: 170,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        container.setScale(1)
        this.restoreToken(id)
      },
    })
  }

  private restoreToken(id: SystemId) {
    const view = this.tokenViews.get(id)
    if (!view) return
    const container = view.container
    if (this.phase === 'playing') {
      if (container.input) container.input.enabled = true
      this.input.setDraggable(container, true)
    }
    this.paintToken(id)
  }

  private redrawTokens() {
    for (const id of SYSTEM_IDS) this.paintToken(id)
  }

  private paintToken(id: SystemId) {
    const view = this.tokenViews.get(id)
    if (!view) return
    const system = SYSTEMS[id]
    const wave = this.waves.indexOf(id)
    const placed = wave >= 0
    const selected = this.selectedSystem === id
    const g = view.plate
    g.clear()
    g.fillStyle(selected ? 0x112e35 : 0x0a2027, 0.98)
    g.fillRoundedRect(-TOKEN_W / 2, -TOKEN_H / 2, TOKEN_W, TOKEN_H, 10)
    g.lineStyle(selected ? 1.8 : 1.2, selected ? system.accent : C.line, selected ? 1 : 0.9)
    g.strokeRoundedRect(-TOKEN_W / 2, -TOKEN_H / 2, TOKEN_W, TOKEN_H, 10)
    g.fillStyle(system.accent, placed ? 0.9 : 0.55)
    g.fillRoundedRect(-TOKEN_W / 2 + 6, -TOKEN_H / 2 + 10, 4, TOKEN_H - 20, 2)
    g.lineStyle(2, system.accent, placed ? 0.95 : 0.55)
    g.lineBetween(-TOKEN_W / 2 + 12, -TOKEN_H / 2 + 2, TOKEN_W / 2 - 12, -TOKEN_H / 2 + 2)

    g.fillStyle(system.accent, 0.12)
    g.fillCircle(-TOKEN_W / 2 + 40, 0, 27)
    g.lineStyle(1.4, system.accent, 0.78)
    g.strokeCircle(-TOKEN_W / 2 + 40, 0, 27)

    g.fillStyle(0x07181d, 0.9)
    g.fillRoundedRect(TOKEN_W / 2 - 37, -TOKEN_H / 2 + 6, 27, 20, 4)
    g.lineStyle(1, selected ? system.accent : C.line, 0.9)
    g.strokeRoundedRect(TOKEN_W / 2 - 37, -TOKEN_H / 2 + 6, 27, 20, 4)

    view.name.setColor(selected ? CSS.cream : CSS.chalk)
    view.badge
      .setText(placed ? `WAVE ${wave + 1}` : selected ? 'PICK A WAVE' : 'DRAG')
      .setColor(placed ? CSS.amber : selected ? CSS.teal : CSS.dim)
  }

  private createHud() {
    const hud = this.add.graphics().setDepth(60)
    hud.lineStyle(1, C.line, 0.8)
    hud.lineBetween(40, 94, 860, 94)

    const index = String(this.levelIndex + 1).padStart(2, '0')
    this.label(44, 20, `CUTOVER ${index} / 0${LEVELS.length}`, 10, CSS.muted, 'mono').setDepth(60)
    this.label(44, 37, this.level.title, 30, CSS.cream, 'serif').setDepth(60)
    this.label(44, 73, this.level.subtitle, 9, CSS.muted, 'mono').setAlpha(0.78).setDepth(60)

    this.timerText = this.label(450, 8, formatClock(this.timeLeftMs), 54, CSS.cream, 'mono', 0.5, 0)
    this.timerText.setResolution(2)
    this.timerText.setDepth(60)

    hud.fillStyle(C.panel2, 1)
    hud.fillRect(390, 80, 120, 3)
    this.timerBar = this.add
      .rectangle(390, 81.5, 120, 3, C.amber, 1)
      .setOrigin(0, 0.5)
      .setDepth(61)

    this.label(856, 20, 'OUTAGE', 10, CSS.muted, 'mono', 1, 0).setDepth(60)
    this.outageText = this.label(856, 34, '0%', 24, CSS.cream, 'mono', 1, 0)
    this.outageText.setDepth(60)

    this.meterGfx = this.add.graphics().setDepth(61)
    this.drawMeter()

    this.messageText = this.label(450, 108, '', 24, CSS.amber, 'mono', 0.5, 0.5)
    this.messageText.setResolution(2)
    this.messageText.setDepth(60)
  }

  private drawMeter() {
    if (!this.meterGfx) return
    const g = this.meterGfx
    g.clear()
    const startX = 698
    const y = 79
    const width = 13
    const gap = 3
    const filled = (Phaser.Math.Clamp(this.meterView.value, 0, OUTAGE_LIMIT) / OUTAGE_LIMIT) * 10

    for (let index = 0; index < 10; index += 1) {
      const x = startX + index * (width + gap)
      g.fillStyle(0x1b343a, 1)
      g.fillRoundedRect(x, y, width, 7, 2)
      g.lineStyle(1, 0x45605f, 0.72)
      g.strokeRoundedRect(x, y, width, 7, 2)
      const amount = Phaser.Math.Clamp(filled - index, 0, 1)
      if (amount > 0) {
        g.fillStyle(amount >= 0.99 ? C.red : C.gilt, 0.96)
        g.fillRoundedRect(x, y, width * amount, 7, 2)
      }
    }
  }

  private updateHud() {
    if (!this.timerText || !this.outageText) return
    this.timerText.setText(formatClock(this.timeLeftMs))
    this.timerText.setColor(this.timeLeftMs <= 10_000 ? CSS.red : CSS.cream)
    this.timerBar.setFillStyle(this.timeLeftMs <= 10_000 ? C.red : C.amber)
    this.outageText
      .setText(`${Math.round(this.meterView.value)}%`)
      .setColor(this.meterView.value >= 50 ? CSS.red : this.meterView.value > 0 ? CSS.amber : CSS.cream)
    this.drawMeter()
  }

  private setOutage(value: number) {
    const clamped = Phaser.Math.Clamp(value, 0, OUTAGE_LIMIT)
    this.outage = clamped
    this.tweens.killTweensOf(this.meterView)
    if (this.reducedMotion) {
      this.meterView.value = clamped
      this.updateHud()
      return
    }
    this.tweens.add({
      targets: this.meterView,
      value: clamped,
      duration: 520,
      ease: 'Cubic.easeOut',
      onUpdate: () => this.updateHud(),
      onComplete: () => this.updateHud(),
    })
  }

  private createOrb() {
    this.orb = this.add.container(RAIL_START, RAIL_Y).setDepth(40).setVisible(false)
    const glow = this.add.circle(0, 0, 18, C.amber, 0.13)
    this.orbCore = this.add.circle(0, 0, 7, C.cream, 1)
    const ring = this.add.circle(0, 0, 12, C.amber, 0)
    ring.setStrokeStyle(1.5, C.amber, 0.8)
    this.orb.add([glow, ring, this.orbCore])
  }

  private startTrail() {
    if (this.reducedMotion || this.trailEvent) return
    this.trailEvent = this.time.addEvent({
      delay: 52,
      loop: true,
      callback: () => {
        if (this.orb.visible) this.spawnTrailDot(this.orb.x, this.orb.y)
      },
    })
  }

  private stopTrail() {
    this.trailEvent?.remove(false)
    this.trailEvent = undefined
  }

  private prepareCutover() {
    this.stopTrail()
    this.clearFaultVisuals()
    this.activeSlot = null
    this.keyboardFocus = false
    this.redrawSlots()
    this.redrawTokens()
  }

  private clearFault() {
    this.clearFaultVisuals()
    this.setMessage(this.level.hint, 'neutral', 0)
  }

  private clearFaultVisuals() {
    this.errorEdge = null
    this.pulseT = 0
    this.migrated = []
    this.railSegments = ['idle', 'idle', 'idle', 'idle']
    this.portalOpen = false
    this.edgePulseGfx.clear()
    for (const dependency of DEPENDENCIES) {
      this.edgeStates[dependency.id] =
        this.level.hiddenEdge === dependency.id && !this.scanned ? 'hidden' : 'idle'
    }
    for (const id of SYSTEM_IDS) this.paintChamber(id, 'legacy')
    this.edgeLabels.forEach((label, id) => {
      label.setVisible(this.edgeStates[id] !== 'hidden')
    })
    this.redrawEdges()
    this.redrawTethers()
    this.drawRail()
    this.redrawSlots()
    this.activeSlot = null
  }

  private runCutover() {
    const check = validateCutover(this.waves)
    this.orb.setVisible(true).setPosition(RAIL_START, RAIL_Y).setAlpha(1).setScale(1)
    this.startTrail()
    let index = 0

    const step = () => {
      if (index >= SLOT_X.length) {
        this.finishCutover(check)
        return
      }
      this.activeSlot = index
      this.redrawSlots()
      const targetX = SLOT_X[index]
      const arrive = () => {
        this.orbPulse()
        if (!check.ok && check.wave === index) {
          this.failWave(index, check)
          return
        }
        const system = this.waves[index]
        if (!system) return
        this.lightWave(index, system)
        index += 1
        this.time.delayedCall(this.reducedMotion ? 20 : 240, step)
      }

      if (this.reducedMotion) {
        this.orb.x = targetX
        arrive()
        return
      }
      this.tweens.add({
        targets: this.orb,
        x: targetX,
        duration: 420,
        ease: 'Sine.easeInOut',
        onComplete: arrive,
      })
    }

    step()
  }

  private lightWave(index: number, system: SystemId) {
    this.migrated.push(system)
    this.railSegments[index] = 'ok'
    for (const dependency of DEPENDENCIES) {
      if (dependency.after === system) {
        const beforeIndex = this.waves.indexOf(dependency.before)
        if (beforeIndex >= 0 && beforeIndex < index) {
          this.edgeStates[dependency.id] = 'ok'
        }
      }
    }
    if (
      this.level.hiddenEdge &&
      !this.scanned &&
      DEPENDENCIES.find((dependency) => dependency.id === this.level.hiddenEdge)?.after === system
    ) {
      this.revealHiddenLink('ok')
    }
    this.paintChamber(system, 'live')
    this.pulseChamber(system)
    this.redrawEdges()
    this.redrawTethers()
    this.drawRail()
    this.redrawSlots()
    this.setMessage(`Wave ${index + 1} · ${SYSTEMS[system].latin}`, 'good', 0)
    this.burstAt(SLOT_X[index], RAIL_Y, SYSTEMS[system].accent, 8)
    this.playStep(index)
  }

  private animateEdgePulse(delta: number) {
    if (!this.edgePulseGfx) return
    const edge = this.errorEdge
      ? DEPENDENCIES.find((dependency) => dependency.id === this.errorEdge)
      : undefined
    this.edgePulseGfx.clear()
    if (!edge) return
    const path = EDGE_PATHS[edge.id]
    if (!path) return
    this.pulseT = (this.pulseT + delta / (this.reducedMotion ? 1 : 1350)) % 1
    const point = samplePolyline(path.points, this.reducedMotion ? 0.5 : this.pulseT)
    this.edgePulseGfx.fillStyle(C.red, 0.18)
    this.edgePulseGfx.fillCircle(point.x, point.y, 11)
    this.edgePulseGfx.fillStyle(C.red, 0.95)
    this.edgePulseGfx.fillCircle(point.x, point.y, 3.6)
  }

  private failWave(index: number, check: CutoverCheck) {
    if (check.ok) return
    const dependency = check.dependency
    if (dependency) {
      this.errorEdge = dependency.id
      if (this.level.hiddenEdge === dependency.id && !this.scanned) {
        this.scanned = true
        this.hideScanSeal(false)
        this.edgeLabels.get(dependency.id)?.setVisible(true)
      }
      this.edgeStates[dependency.id] = 'bad'
      this.railSegments[index] = 'bad'
      this.paintChamber(dependency.after, 'fault')
      this.pulseChamber(dependency.before)
      this.pulseT = 0
    }
    this.setOutage(outageAfterMiss(this.outage, this.level))
    this.misses += 1
    this.setMessage(check.message, 'bad', 0)
    this.redrawEdges()
    this.redrawTethers()
    this.drawRail()
    this.redrawSlots()
    this.spawnDamage(SLOT_X[index], RAIL_Y)
    this.floatText(`−${this.level.missOutage}%`, 824, 96, CSS.red)
    this.playWrong()
    if (!this.reducedMotion) this.cameras.main.shake(190, 0.006)
    this.report()

    this.time.delayedCall(this.reducedMotion ? 60 : 1250, () => {
      if (this.outage >= OUTAGE_LIMIT) {
        this.fail('outage')
        return
      }
      this.stopTrail()
      this.orb.setVisible(false)
      this.phase = 'playing'
      this.activeSlot = null
      this.syncInteractivity()
      this.redrawSlots()
      this.report()
    })
  }

  private finishCutover(check: CutoverCheck) {
    if (!check.ok) return
    const blockedByStale = this.level.staleLink && !this.severed
    const targetX = blockedByStale ? STALE_X : PORTAL_X
    const arrive = () => {
      if (blockedByStale) {
        this.staleBlock()
        return
      }
      this.openPortal()
    }
    if (this.reducedMotion) {
      this.orb.x = targetX
      arrive()
      return
    }
    this.tweens.add({
      targets: this.orb,
      x: targetX,
      duration: 440,
      ease: 'Cubic.easeInOut',
      onComplete: arrive,
    })
  }

  private staleBlock() {
    this.stopTrail()
    this.setOutage(outageAfterStale(this.outage, this.level))
    this.setMessage('Sever the stale link.', 'bad', 0)
    this.spawnDamage(STALE_X, RAIL_Y)
    this.floatText(`−${this.level.staleOutage}%`, 760, 430, CSS.red)
    this.playWrong()
    if (!this.reducedMotion) {
      this.cameras.main.shake(170, 0.005)
      this.tweens.add({
        targets: this.staleGfx,
        alpha: 1,
        duration: 120,
        yoyo: true,
        repeat: 2,
      })
    }
    this.report()

    this.time.delayedCall(this.reducedMotion ? 60 : 1400, () => {
      if (this.outage >= OUTAGE_LIMIT) {
        this.fail('outage')
        return
      }
      this.orb.setVisible(false)
      this.phase = 'playing'
      this.activeSlot = null
      this.syncInteractivity()
      this.redrawSlots()
      this.report()
    })
  }

  private openPortal() {
    this.stopTrail()
    this.portalOpen = true
    this.railSegments[3] = 'ok'
    this.activeSlot = null
    if (this.level.hiddenEdge && !this.scanned) this.revealHiddenLink('ok')
    this.drawRail()
    this.redrawEdges()
    this.redrawSlots()
    this.setMessage('Path open.', 'good', 0)
    this.playClear()
    this.portalBurst()
    if (!this.reducedMotion) {
      this.tweens.add({
        targets: this.orb,
        scale: 1.9,
        alpha: 0,
        duration: 430,
        ease: 'Cubic.easeOut',
        onComplete: () => this.orb.setVisible(false),
      })
    } else {
      this.orb.setVisible(false)
    }
    this.report()

    this.time.delayedCall(this.reducedMotion ? 120 : 950, () => this.closeLevel())
  }

  private closeLevel() {
    this.levelScore = scoreLevel({
      solved: true,
      timeLeftMs: this.timeLeftMs,
      outage: this.outage,
      misses: this.misses,
    })
    this.levelStars = starsFor(this.levelScore)
    this.runScore += this.levelScore
    this.runStars += this.levelStars
    this.phase = this.levelIndex >= LEVELS.length - 1 ? 'complete' : 'resolved'
    this.orb.setVisible(false)
    this.syncInteractivity()
    this.report()
  }

  private fail(reason: FailReason) {
    if (this.phase === 'failed' || this.phase === 'resolved' || this.phase === 'complete') return
    this.phase = 'failed'
    this.failReason = reason
    this.stopTrail()
    this.orb.setVisible(false)
    this.activeSlot = null
    if (reason === 'outage') {
      this.outage = OUTAGE_LIMIT
      this.meterView.value = OUTAGE_LIMIT
      this.setMessage('The contour went dark.', 'bad', 0)
    } else {
      this.timeLeftMs = 0
      this.setMessage('The cutover window closed.', 'bad', 0)
    }
    this.updateHud()
    this.playFail()
    if (!this.reducedMotion) this.cameras.main.shake(240, 0.008)
    this.syncInteractivity()
    this.report()
  }

  private revealHiddenLink(state: EdgeState) {
    if (!this.level.hiddenEdge) return
    this.scanned = true
    this.hideScanSeal(true)
    this.edgeStates[this.level.hiddenEdge] = state
    this.edgeLabels.get(this.level.hiddenEdge)?.setVisible(true)
    this.redrawEdges()
    this.report()
  }

  private scanHiddenLink() {
    if (this.phase !== 'playing' || this.scanned || !this.level.hiddenEdge) return
    this.ensureAudio()
    this.keyboardFocus = false
    this.hideScanSeal(true)
    this.scanned = true
    this.edgeStates[this.level.hiddenEdge] = 'idle'
    const dependency = DEPENDENCIES.find((item) => item.id === this.level.hiddenEdge)
    if (dependency) {
      this.edgeLabels.get(dependency.id)?.setVisible(true)
      this.setMessage('Stock flows to EDI.', 'good', 2000)
    }
    this.redrawEdges()
    this.redrawSlots()
    this.syncInteractivity()
    this.playScan()
    this.report()
  }

  private hideScanSeal(animate: boolean) {
    const container = this.scanContainer
    if (!container) return
    this.scanContainer = undefined
    this.tweens.killTweensOf(container)
    if (animate && !this.reducedMotion) {
      this.tweens.add({
        targets: container,
        alpha: 0,
        scale: 1.35,
        duration: 260,
        ease: 'Cubic.easeOut',
        onComplete: () => container.destroy(true),
      })
      return
    }
    container.destroy(true)
  }

  private severStaleLink() {
    if (this.phase !== 'playing' || this.severed || !this.level.staleLink) return
    this.ensureAudio()
    this.keyboardFocus = false
    this.severed = true
    this.playSever()
    this.setMessage('Stale link severed.', 'good', 1900)
    this.breakStaleLink()
    this.redrawSlots()
    this.syncInteractivity()
    this.report()
  }

  private breakStaleLink() {
    if (!this.staleGfx) return
    this.tweens.killTweensOf(this.staleGfx)
    this.staleGfx.clear()
    this.staleGfx.setAlpha(0.34)
    const g = this.staleGfx
    this.dashedPolyline(g, [STALE_POINTS[0], { x: STALE_X - 12, y: 352 }], C.red, 0.7, 1.5, 6, 7)
    this.dashedPolyline(
      g,
      [
        { x: STALE_X, y: 430 },
        { x: STALE_X, y: 452 },
      ],
      C.red,
      0.7,
      1.5,
      6,
      7,
    )
    g.lineStyle(1.5, C.red, 0.8)
    g.strokeCircle(STALE_X - 15, STALE_Y, 5)
    g.strokeCircle(STALE_X + 16, STALE_Y - 2, 5)
    this.staleZone?.destroy()
    this.staleZone = undefined
    this.staleLabel?.destroy()
    this.staleLabel = undefined
    this.burstAt(STALE_X, STALE_Y, C.red, 12)
  }

  private refreshAll() {
    this.redrawEdges()
    this.redrawTethers()
    this.redrawSlots()
    this.redrawTokens()
    this.drawRail()
    this.updateHud()
  }

  private redrawEdges() {
    if (!this.edgeGfx) return
    const g = this.edgeGfx
    g.clear()
    for (const dependency of DEPENDENCIES) {
      const path = EDGE_PATHS[dependency.id]
      if (!path) continue
      const state = this.edgeStates[dependency.id] ?? 'idle'
      const hidden = state === 'hidden'
      const color = state === 'bad' ? C.red : state === 'ok' ? C.teal : C.chalk
      const alpha = hidden ? 0.2 : state === 'bad' ? 1 : state === 'ok' ? 0.88 : 0.4
      this.edgeLabels.get(dependency.id)?.setVisible(!hidden)

      if (hidden) {
        this.dashedPolyline(g, path.points, C.dim, 0.3, 1.2, 6, 7)
        continue
      }
      if (state === 'bad') {
        g.lineStyle(11, C.red, 0.08)
        this.strokePolyline(g, path.points)
        g.lineStyle(4, C.red, 0.95)
        this.strokePolyline(g, path.points)
      } else if (state === 'ok') {
        g.lineStyle(8, C.teal, 0.07)
        this.strokePolyline(g, path.points)
        g.lineStyle(2.5, C.teal, 0.9)
        this.strokePolyline(g, path.points)
      } else {
        g.lineStyle(2, C.chalk, 0.38)
        this.strokePolyline(g, path.points)
      }
      this.drawArrow(g, path.points, color, state === 'idle' ? 0.6 : 1, state === 'bad' ? 1.4 : 1)
      const start = path.points[0]
      const end = path.points[path.points.length - 1]
      g.fillStyle(color, alpha)
      g.fillCircle(start.x, start.y, 2.8)
      g.fillCircle(end.x, end.y, 3.2)
    }
  }

  private redrawTethers() {
    if (!this.tetherGfx) return
    const g = this.tetherGfx
    g.clear()
    this.waves.forEach((system, index) => {
      if (!system) return
      const slotX = SLOT_X[index]
      if (slotX === undefined) return
      const box = CHAMBER[system]
      const start = { x: slotX, y: RAIL_Y - SOCKET_R + 8 }
      const end = { x: box.x, y: box.y + box.h / 2 + 2 }
      const active = this.activeSlot === index || this.hoverSlot === index
      g.lineStyle(1, SYSTEMS[system].accent, active ? 0.42 : 0.17)
      this.dashedLine(g, start.x, start.y, end.x, end.y, 5, 7)
      g.fillStyle(SYSTEMS[system].accent, active ? 0.65 : 0.3)
      g.fillCircle(start.x, start.y, 2)
      g.fillCircle(end.x, end.y, 2)
    })
  }

  private drawArrow(
    g: Phaser.GameObjects.Graphics,
    points: Point[],
    color: number,
    alpha: number,
    size = 1,
  ) {
    if (points.length < 2) return
    const a = points[points.length - 2]
    const b = points[points.length - 1]
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    const length = 11 * size
    g.fillStyle(color, alpha)
    g.beginPath()
    g.moveTo(b.x, b.y)
    g.lineTo(b.x - Math.cos(angle - 0.45) * length, b.y - Math.sin(angle - 0.45) * length)
    g.lineTo(b.x - Math.cos(angle + 0.45) * length, b.y - Math.sin(angle + 0.45) * length)
    g.closePath()
    g.fillPath()
  }

  private strokePolyline(g: Phaser.GameObjects.Graphics, points: Point[]) {
    if (points.length < 2) return
    g.beginPath()
    g.moveTo(points[0].x, points[0].y)
    for (let index = 1; index < points.length; index += 1) {
      g.lineTo(points[index].x, points[index].y)
    }
    g.strokePath()
  }

  private dashedLine(
    g: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dash: number,
    gap: number,
  ) {
    const length = Phaser.Math.Distance.Between(x1, y1, x2, y2)
    if (length <= 0) return
    const ux = (x2 - x1) / length
    const uy = (y2 - y1) / length
    const step = dash + gap
    for (let cursor = 0; cursor < length; cursor += step) {
      const end = Math.min(cursor + dash, length)
      g.lineBetween(x1 + ux * cursor, y1 + uy * cursor, x1 + ux * end, y1 + uy * end)
    }
  }

  private dashedPolyline(
    g: Phaser.GameObjects.Graphics,
    points: Point[],
    color: number,
    alpha: number,
    width: number,
    dash: number,
    gap: number,
  ) {
    g.lineStyle(width, color, alpha)
    for (let index = 1; index < points.length; index += 1) {
      this.dashedLine(
        g,
        points[index - 1].x,
        points[index - 1].y,
        points[index].x,
        points[index].y,
        dash,
        gap,
      )
    }
  }

  private dashedCircle(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    radius: number,
    color: number,
    alpha: number,
    dash: number,
    gap: number,
    width: number,
  ) {
    const circumference = Math.PI * 2 * radius
    const count = Math.max(8, Math.floor(circumference / (dash + gap)))
    const span = (Math.PI * 2) / count
    const dashAngle = span * (dash / (dash + gap))
    g.lineStyle(width, color, alpha)
    for (let index = 0; index < count; index += 1) {
      const start = index * span
      const end = start + dashAngle
      g.lineBetween(
        x + Math.cos(start) * radius,
        y + Math.sin(start) * radius,
        x + Math.cos(end) * radius,
        y + Math.sin(end) * radius,
      )
    }
  }

  private createScanSeal() {
    if (!this.level.hiddenEdge || this.scanned) return
    const dependency = DEPENDENCIES.find((item) => item.id === this.level.hiddenEdge)
    if (!dependency) return
    const path = EDGE_PATHS[dependency.id]
    const anchor = samplePolyline(path.points, 0.52)
    const point = { x: anchor.x + 108, y: anchor.y + 2 }
    const container = this.add.container(point.x, point.y).setDepth(10)
    const g = this.add.graphics()
    g.lineStyle(1, C.amber, 0.35)
    this.dashedLine(g, -33, 0, -96, -1, 5, 6)
    g.fillStyle(C.amber, 0.5)
    g.fillCircle(-96, -1, 2.2)
    g.fillStyle(C.bg, 0.94)
    g.fillCircle(0, 0, 31)
    g.lineStyle(1.5, C.amber, 0.85)
    g.strokeCircle(0, 0, 31)
    g.lineStyle(1, C.amber, 0.35)
    this.dashedCircle(g, 0, 0, 24, C.amber, 0.6, 5, 5, 1)
    g.lineStyle(1, C.amber, 0.35)
    g.lineBetween(-36, 0, -24, 0)
    g.lineBetween(24, 0, 36, 0)
    const question = this.label(0, -3, '?', 22, CSS.amber, 'serif', 0.5, 0.5)
    const hint = this.label(0, 42, 'SCAN', 8, CSS.amber, 'mono', 0.5, 0.5).setAlpha(0.75)
    container.add([g, question, hint])
    container.setSize(82, 82)
    container.setInteractive({ useHandCursor: true })
    container.on('pointerdown', () => this.scanHiddenLink())
    this.scanContainer = container

    if (!this.reducedMotion) {
      this.tweens.add({
        targets: container,
        alpha: 0.62,
        duration: 820,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  private spawnTrailDot(x: number, y: number) {
    if (!this.fxLayer) return
    const dot = this.add.circle(x, y, 4, C.amber, 0.28)
    this.fxLayer.add(dot)
    this.tweens.add({
      targets: dot,
      alpha: 0,
      scale: 0.2,
      y: y - 6,
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => dot.destroy(),
    })
  }

  private burstAt(x: number, y: number, color: number, count = 8) {
    if (!this.fxLayer) return
    const ring = this.add.circle(x, y, 12, color, 0)
    ring.setStrokeStyle(2, color, 0.8)
    this.fxLayer.add(ring)
    if (!this.reducedMotion) {
      this.tweens.add({
        targets: ring,
        scale: 3,
        alpha: 0,
        duration: 380,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy(),
      })
    } else {
      ring.destroy()
    }

    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + 0.3
      const length = 22 + (index % 3) * 9
      const spark = this.add.circle(x, y, 2.4, color, 0.9)
      this.fxLayer.add(spark)
      if (this.reducedMotion) {
        spark.destroy()
        continue
      }
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * length,
        y: y + Math.sin(angle) * length,
        alpha: 0,
        duration: 320 + index * 16,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy(),
      })
    }
  }

  private spawnDamage(x: number, y: number) {
    if (!this.fxLayer) return
    this.burstAt(x, y, C.red, 10)
    const crossA = this.add.rectangle(x, y, 54, 2, C.red, 0.95)
    crossA.setAngle(45)
    const crossB = this.add.rectangle(x, y, 54, 2, C.red, 0.95)
    crossB.setAngle(-45)
    this.fxLayer.add(crossA)
    this.fxLayer.add(crossB)
    if (this.reducedMotion) {
      this.time.delayedCall(160, () => {
        crossA.destroy()
        crossB.destroy()
      })
      return
    }
    this.tweens.add({
      targets: [crossA, crossB],
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        crossA.destroy()
        crossB.destroy()
      },
    })
  }

  private portalBurst() {
    if (!this.fxLayer) return
    this.burstAt(PORTAL_X, RAIL_Y, C.teal, 16)
    if (this.reducedMotion) return
    for (let index = 0; index < 18; index += 1) {
      const x = PORTAL_X + (index % 2 === 0 ? -1 : 1) * (10 + (index % 7) * 6)
      const shard = this.add.rectangle(x, RAIL_Y - 10, 3, 8, index % 3 === 0 ? C.amber : C.teal, 0.9)
      shard.setAngle(index * 17)
      this.fxLayer.add(shard)
      this.tweens.add({
        targets: shard,
        y: RAIL_Y - 90 - (index % 5) * 18,
        x: x + (index % 2 === 0 ? -1 : 1) * 28,
        alpha: 0,
        angle: shard.angle + 120,
        duration: 700 + (index % 4) * 90,
        ease: 'Cubic.easeOut',
        onComplete: () => shard.destroy(),
      })
    }
  }

  private floatText(value: string, x: number, y: number, color: string) {
    if (!this.fxLayer) return
    const text = this.add
      .text(x, y, value, {
        fontFamily: FONT_MONO,
        fontSize: '15px',
        color,
      })
      .setOrigin(0.5)
      .setResolution(2)
    this.fxLayer.add(text)
    if (this.reducedMotion) {
      this.time.delayedCall(200, () => text.destroy())
      return
    }
    this.tweens.add({
      targets: text,
      y: y - 22,
      alpha: 0,
      duration: 700,
      ease: 'Cubic.easeOut',
      onComplete: () => text.destroy(),
    })
  }

  private flashEmptySlots() {
    this.waves.forEach((system, index) => {
      if (system) return
      this.spawnDamage(SLOT_X[index], RAIL_Y)
    })
    if (!this.reducedMotion) this.cameras.main.shake(120, 0.004)
  }

  private orbPulse() {
    if (this.reducedMotion) return
    this.tweens.killTweensOf(this.orbCore)
    this.orbCore.setScale(1.6)
    this.tweens.add({ targets: this.orbCore, scale: 1, duration: 210, ease: 'Back.easeOut' })
  }

  private setMessage(text: string, tone: MessageTone, ttl: number) {
    this.message = text
    this.messageTone = tone
    this.messageUntil = ttl > 0 ? this.time.now + ttl : 0
    this.updateMessage()
  }

  private updateMessage() {
    if (!this.messageText) return
    this.messageText.setText(this.message.toUpperCase())
    this.messageText.setColor(
      this.messageTone === 'bad' ? CSS.red : this.messageTone === 'good' ? CSS.teal : CSS.amber,
    )
  }

  private syncInteractivity() {
    const enabled = this.phase === 'playing'
    for (const view of this.tokenViews.values()) {
      if (view.container.input) view.container.input.enabled = enabled
      this.input.setDraggable(view.container, enabled)
    }
    for (const slot of this.slotViews) {
      if (slot.container.input) slot.container.input.enabled = enabled
    }
    if (this.scanContainer?.input) {
      this.scanContainer.input.enabled = enabled && !this.scanned
    }
    if (this.staleZone?.input) {
      this.staleZone.input.enabled = enabled && !this.severed
    }
  }

  private report() {
    this.callbacks.onStats({
      level: this.levelIndex,
      timeLeftMs: this.timeLeftMs,
      outage: this.outage,
      phase: this.phase,
      placed: [...this.waves],
      levelStars: this.levelStars,
      levelScore: this.levelScore,
      runStars: this.runStars,
      runScore: this.runScore,
      misses: this.misses,
      failReason: this.failReason,
      message: this.message,
      scanned: this.scanned,
      severed: this.severed,
    })
  }

  private label(
    x: number,
    y: number,
    value: string,
    size: number,
    color: string,
    family: 'mono' | 'serif' | 'sans' = 'mono',
    originX = 0,
    originY = 0,
  ) {
    return this.add
      .text(x, y, value, {
        fontFamily: family === 'serif' ? FONT_SERIF : family === 'sans' ? FONT_SANS : FONT_MONO,
        fontSize: `${size}px`,
        color,
      })
      .setOrigin(originX, originY)
      .setResolution(2)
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
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration)
    volume.gain.setValueAtTime(0.0001, now)
    volume.gain.exponentialRampToValueAtTime(gain, now + 0.012)
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(volume)
    volume.connect(ctx.destination)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
  }

  private playPick() {
    this.tone(540, 0.055, 'triangle', 0.025)
  }

  private playPlace() {
    this.tone(230, 0.08, 'triangle', 0.03, 320)
    this.time.delayedCall(45, () => this.tone(460, 0.07, 'triangle', 0.018))
  }

  private playLever() {
    this.tone(120, 0.34, 'sawtooth', 0.025, 380)
    this.time.delayedCall(150, () => this.tone(88, 0.18, 'sine', 0.04, 70))
  }

  private playStep(index: number) {
    this.tone(392 + index * 110, 0.1, 'triangle', 0.032)
    this.time.delayedCall(60, () => this.tone(784 + index * 110, 0.12, 'sine', 0.018))
  }

  private playTick() {
    this.tone(760, 0.03, 'square', 0.012)
  }

  private playScan() {
    this.tone(680, 0.2, 'sine', 0.03, 1280)
  }

  private playSever() {
    this.tone(760, 0.05, 'square', 0.025)
    this.time.delayedCall(55, () => this.tone(210, 0.11, 'sawtooth', 0.025, 140))
  }

  private playSoftFault() {
    this.tone(150, 0.1, 'sine', 0.024, 110)
  }

  private playWrong() {
    this.tone(150, 0.26, 'sawtooth', 0.035, 70)
    this.time.delayedCall(80, () => this.tone(70, 0.3, 'sine', 0.03, 52))
  }

  private playClear() {
    const notes = [523, 659, 784, 1046]
    notes.forEach((note, index) => {
      this.time.delayedCall(index * 95, () => this.tone(note, 0.2, 'triangle', 0.03))
    })
  }

  private playFail() {
    this.tone(180, 0.45, 'sine', 0.04, 58)
  }
}

export default function LegacyMaze() {
  const host = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLElement>(null)
  const actionRef = useRef<HTMLButtonElement>(null)
  const apiRef = useRef<LmzApi | null>(null)
  const mutedRef = useRef(false)
  const previousPhase = useRef<Phase>('playing')
  const [stats, setStats] = useState<LmzStats>(INITIAL_STATS)
  const [muted, setMuted] = useState(false)

  useEffect(() => {
    if (!host.current) return
    let cancelled = false
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const scene = new LegacyMazeScene({
      onStats: (next) => {
        if (!cancelled) setStats(next)
      },
      reducedMotion,
    })
    scene.setMuted(mutedRef.current)
    apiRef.current = {
      cutover: () => scene.cutover(),
      advance: () => scene.advance(),
      restartRun: () => scene.restartRun(),
      setMuted: (value) => scene.setMuted(value),
    }

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: '#07151a',
      scene,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
      render: { antialias: true },
    })

    return () => {
      cancelled = true
      game.destroy(true)
      apiRef.current = null
    }
  }, [])

  const level = LEVELS[stats.level] ?? LEVELS[0]
  const ready = isCutoverReady(stats.placed)
  const count = placedCount(stats.placed)
  const solved = stats.phase === 'resolved' || stats.phase === 'complete'
  const final = stats.phase === 'complete'
  const failed = stats.phase === 'failed'
  const showResult = solved || failed
  const overlay = showResult
    ? {
        title: solved ? level.success : stats.failReason === 'outage' ? 'OUTAGE 100%' : 'TIME OUT',
        caption: final
          ? `Run clear · ${stats.runScore} pts · ${stats.runStars}/${MAX_STARS} stars`
          : solved
            ? `${stats.levelScore} pts · ${level.successLine}`
            : stats.failReason === 'outage'
              ? 'The contour went dark. Re-check the dependency order.'
              : 'The cutover window closed. Re-check the dependency order.',
      }
    : null

  useEffect(() => {
    const previous = previousPhase.current
    previousPhase.current = stats.phase
    if (previous !== 'playing' && stats.phase === 'playing') {
      stageRef.current?.focus({ preventScroll: true })
    }
    if (stats.phase === 'resolved' || stats.phase === 'failed' || stats.phase === 'complete') {
      const timer = window.setTimeout(() => actionRef.current?.focus({ preventScroll: true }), 80)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [stats.phase])

  const placedText = stats.placed
    .map((id, index) => (id ? `wave ${index + 1} ${SYSTEMS[id].name}` : `wave ${index + 1} empty`))
    .join(', ')
  const secondsBucket = Math.ceil(stats.timeLeftMs / 10_000) * 10
  const messageLine = `${stats.message.replace(/\.+$/, '')}.`
  const announcement =
    stats.phase === 'cutting'
      ? `Cutover running. Outage ${Math.round(stats.outage)} percent.`
      : stats.phase === 'failed'
        ? `${stats.failReason === 'outage' ? 'Outage one hundred percent' : 'Time out'}. Press Enter or R to retry.`
        : stats.phase === 'resolved'
          ? `${level.success}. ${stats.levelStars} of 3 stars. ${stats.levelScore} points. Press Enter for the next cutover.`
          : stats.phase === 'complete'
            ? `Run complete. ${stats.runStars} of ${MAX_STARS} stars. ${stats.runScore} points. Press Enter to run again.`
            : `Level ${stats.level + 1} ${level.title}. ${placedText}. Outage ${Math.round(stats.outage)} percent. ${messageLine} About ${secondsBucket} seconds left.`

  function startCutover() {
    apiRef.current?.cutover()
  }

  function advance() {
    stageRef.current?.focus({ preventScroll: true })
    apiRef.current?.advance()
  }

  function restartRun() {
    apiRef.current?.restartRun()
  }

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    apiRef.current?.setMuted(next)
  }

  return (
    <main className="lmz-shell">
      <header className="lmz-head">
        <div className="lmz-head-left">
          <a href="#/" className="lmz-back">
            ← SkillForge
          </a>
          <div className="lmz-brand">
            <h1 className="lmz-wordmark">LEGACY MAZE</h1>
            <span className="lmz-sub">dependency cutover · 60 s</span>
          </div>
        </div>
        <div className="lmz-tools">
          <ol className="lmz-levels" aria-hidden="true">
            {LEVELS.map((item, index) => {
              const done = index < stats.level || (index === stats.level && solved)
              const current = index === stats.level && !solved
              return (
                <li
                  key={item.id}
                  className={`lmz-level ${done ? 'is-done' : current ? 'is-current' : ''}`}
                />
              )
            })}
          </ol>
          <button
            type="button"
            className="lmz-icon"
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Sound off' : 'Sound on'}
            title={muted ? 'Sound off' : 'Sound on'}
          >
            {muted ? <MutedIcon /> : <SoundIcon />}
          </button>
          <button
            type="button"
            className="lmz-icon"
            onClick={restartRun}
            aria-label="Restart run"
            title="Restart run"
          >
            <RestartIcon />
          </button>
        </div>
      </header>

      <div className="lmz-stage-wrap">
        <section
          className="lmz-stage"
          ref={stageRef}
          tabIndex={0}
          aria-label="Legacy Maze — dependency cutover"
          aria-describedby="lmz-help"
          aria-keyshortcuts="1 2 3 ArrowLeft ArrowRight Backspace C E R"
          onPointerDown={() => stageRef.current?.focus({ preventScroll: true })}
        >
          <p id="lmz-help" className="visually-hidden">
            Three legacy systems, three migration waves. Each system must run after every system
            that feeds it. Drag a token to a wave slot, or press 1, 2 or 3 to place Orion, Sklad or
            Compass into the selected wave. Use left and right arrows to choose a wave, Backspace to
            clear it, C to cut over, E to scan a hidden link or sever a stale one, and R to retry. The
            map arrows show data flow.
          </p>
          <div className="lmz-canvas" ref={host} aria-hidden="true" />
        </section>

        {overlay && (
          <div className="lmz-overlay">
            <div
              className={`lmz-card ${failed ? 'is-bad' : 'is-good'}`}
              role="dialog"
              aria-labelledby="lmz-result-title"
              aria-describedby="lmz-result-desc"
            >
              <p className="lmz-card-eyebrow">
                {final
                  ? 'RUN COMPLETE'
                  : `CUTOVER 0${stats.level + 1} · ${solved ? 'CLEAR' : 'FAULT'}`}
              </p>
              <h2 id="lmz-result-title">{overlay.title}</h2>
              {!failed && (
                <div
                  className={`lmz-stars ${final ? 'is-run' : ''}`}
                  role="img"
                  aria-label={`${final ? stats.runStars : stats.levelStars} of ${final ? MAX_STARS : 3} stars`}
                >
                  {Array.from({ length: final ? MAX_STARS : 3 }, (_, index) => (
                    <StarIcon
                      key={index}
                      filled={index < (final ? stats.runStars : stats.levelStars)}
                    />
                  ))}
                </div>
              )}
              <p id="lmz-result-desc" className="lmz-card-line">
                {overlay.caption}
              </p>
              <button type="button" className="lmz-card-action" onClick={advance} ref={actionRef}>
                {final ? 'Run again' : solved ? 'Next cutover' : 'Retry'}
              </button>
              <p className="lmz-card-hint">
                {final ? 'Enter or R to run again' : solved ? 'Enter or R for the next cutover' : 'Enter or R to retry'}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="lmz-console">
        <p className="lmz-brief">
          <b>Drag</b> a system onto a wave. <b>Cutover</b> runs the order. Wrong order, red
          dependency, downtime.
        </p>
        <button
          type="button"
          className="lmz-cutover"
          onClick={startCutover}
          disabled={!ready || stats.phase !== 'playing'}
          aria-keyshortcuts="C"
        >
          <span className="lmz-cutover-key" aria-hidden="true">
            C
          </span>
          <span>Cutover</span>
          <small>
            {stats.phase === 'cutting'
              ? 'running'
              : stats.phase === 'playing'
                ? `${count}/3 waves`
                : 'locked'}
          </small>
        </button>
      </div>

      <p className="lmz-keys">
        1–3 place · ← → wave · ⌫ clear · C cut over · E scan·sever · R retry
      </p>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
      <span className="visually-hidden">Level {stats.level + 1} of {LEVELS.length}</span>
    </main>
  )
}

function SoundIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.2 6a8.5 8.5 0 0 1 0 12" />
    </svg>
  )
}

function MutedIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
      <path d="M16 9.5l5 5" />
      <path d="M21 9.5l-5 5" />
    </svg>
  )
}

function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20 12a8 8 0 1 1-2.4-5.7" />
      <path d="M20 4v5h-5" />
    </svg>
  )
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={filled ? 'is-on' : ''}>
      <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8-5.3-2.9-5.3 2.9 1.1-5.8-4.3-4.1 5.9-.8z" />
    </svg>
  )
}

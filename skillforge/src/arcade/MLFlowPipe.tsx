/**
 * ML Flow — pipeline prototype.
 *
 * React owns the shell and accessible controls. The Phaser scene owns the board,
 * timer, flow animation and drag/rotate input. Rules live in `ml-flow-pipe.ts`.
 * This file is intentionally not routed yet.
 */
import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import './ml-flow-pipe.css'
import {
  E,
  GRID_H,
  GRID_W,
  LEAK_META,
  LEVELS,
  N,
  S,
  SHAPE_META,
  W,
  connectorsFor,
  countLeaks,
  createBoard,
  formatClock,
  placePipe,
  rotatePipe,
  runOutcome,
  starsForLevel,
} from './ml-flow-pipe'
import type {
  Board,
  Coord,
  LeakKind,
  Phase,
  Rotation,
  Shape,
  StationKind,
} from './ml-flow-pipe'

type PipeStats = {
  level: number
  phase: Phase
  timeLeftMs: number
  runs: number
  leaks: number
  status: string
  levelStars: number
  runStars: number
  paletteShape: Shape
  paletteRot: number
  paletteLabel: string
}

type SceneCallbacks = {
  onStats: (stats: PipeStats) => void
  onBest: (level: number, stars: number) => void
  reducedMotion: boolean
}

type SceneData = {
  level?: number
  runStars?: number
}

type PipeApi = {
  primary: () => void
  rotate: () => void
  setMuted: (muted: boolean) => void
}

type DragState = {
  index: number
  startX: number
  startY: number
  moved: boolean
  wasSelected: boolean
  ghost: Phaser.GameObjects.Graphics | null
}

type PaletteHit = {
  x: number
  y: number
  w: number
  h: number
  index: number
}

const VIEW_W = 720
const VIEW_H = 620

const TILE = 76
const BOARD_X = 30
const BOARD_Y = 126
const BOARD_W = TILE * GRID_W
const BOARD_H = TILE * GRID_H
const METRIC = { x: 498, y: 126, w: 192, h: 304 }
const TRAY = { x: 30, y: 452, w: 660, h: 92 }

const C = {
  bg: 0x071318,
  panel: 0x0b1d23,
  panel2: 0x0e252c,
  panel3: 0x102d34,
  line: 0x1d3a40,
  cream: 0xf4efe3,
  muted: 0x91a39f,
  dim: 0x5b716e,
  teal: 0x6ec8b8,
  gold: 0xe0b269,
  amber: 0xd99a4e,
  coral: 0xe25d42,
  red: 0xd53c2f,
  green: 0x8dbf8c,
} as const

const MONO = "'Cascadia Mono', 'JetBrains Mono', Consolas, monospace"
const SERIF = "Georgia, 'Times New Roman', serif"

const PALETTE_SHAPES: Shape[] = ['h', 'v', 'elbow']

type PipeSkin = {
  casing: number
  body: number
  bore: number
  shine: number
}

const SKIN: Record<'clean' | 'leak' | 'station' | 'ghost', PipeSkin> = {
  clean: { casing: 0x152d33, body: 0xd9d0bf, bore: 0x0a2026, shine: 0xfff8e9 },
  leak: { casing: 0x3a1410, body: 0xe25d42, bore: 0x2a0a07, shine: 0xffb59f },
  station: { casing: 0x1a3339, body: 0xe0b269, bore: 0x0b1d23, shine: 0xffe1a6 },
  ghost: { casing: 0x27454a, body: 0x6ec8b8, bore: 0x0b1d23, shine: 0xd6fff5 },
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function textStyle(
  size: number,
  color: string,
  family: 'mono' | 'serif' = 'mono',
  weight: 'normal' | 'bold' = 'normal',
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: family === 'serif' ? SERIF : MONO,
    fontSize: `${size}px`,
    color,
    fontStyle: weight,
  }
}

function cellCenter(coord: Coord) {
  return {
    x: BOARD_X + coord.x * TILE + TILE / 2,
    y: BOARD_Y + coord.y * TILE + TILE / 2,
  }
}

function dirVec(bit: number) {
  if (bit === N) return { x: 0, y: -1 }
  if (bit === E) return { x: 1, y: 0 }
  if (bit === S) return { x: 0, y: 1 }
  return { x: -1, y: 0 }
}

function pointOnPolyline(points: { x: number; y: number }[], t: number) {
  if (points.length === 0) return { x: 0, y: 0 }
  if (points.length === 1) return points[0]
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    total += Phaser.Math.Distance.Between(
      points[index - 1].x,
      points[index - 1].y,
      points[index].x,
      points[index].y,
    )
  }
  if (total === 0) return points[0]
  let target = clamp(t, 0, 1) * total
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]
    const b = points[index]
    const length = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
    if (target <= length) {
      const ratio = length === 0 ? 0 : target / length
      return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio }
    }
    target -= length
  }
  return points[points.length - 1]
}

function drawPipe(
  g: Phaser.GameObjects.Graphics,
  mask: number,
  size: number,
  skin: PipeSkin,
  alpha = 1,
): void {
  if (mask === 0) return
  const half = size / 2
  const s = size / 76
  const dirs = [N, E, S, W].filter((bit) => (mask & bit) !== 0)

  g.lineStyle(21 * s, 0x030c0f, 0.42 * alpha)
  for (const bit of dirs) {
    const v = dirVec(bit)
    g.lineBetween(0, 1.5 * s, v.x * half, v.y * half + 1.5 * s)
  }

  g.lineStyle(18 * s, skin.casing, alpha)
  for (const bit of dirs) {
    const v = dirVec(bit)
    g.lineBetween(0, 0, v.x * half, v.y * half)
  }

  g.lineStyle(12 * s, skin.body, alpha)
  for (const bit of dirs) {
    const v = dirVec(bit)
    g.lineBetween(0, 0, v.x * half, v.y * half)
  }

  g.lineStyle(5 * s, skin.bore, 0.9 * alpha)
  for (const bit of dirs) {
    const v = dirVec(bit)
    g.lineBetween(0, 0, v.x * half, v.y * half)
  }

  g.lineStyle(1.5 * s, skin.shine, 0.42 * alpha)
  for (const bit of dirs) {
    const v = dirVec(bit)
    g.lineBetween(0, -1.6 * s, v.x * half, v.y * half - 1.6 * s)
  }

  for (const bit of dirs) {
    const v = dirVec(bit)
    const px = -v.y
    const py = v.x
    const edgeX = v.x * half
    const edgeY = v.y * half
    g.lineStyle(7 * s, skin.casing, alpha)
    g.lineBetween(
      edgeX - px * 11 * s,
      edgeY - py * 11 * s,
      edgeX + px * 11 * s,
      edgeY + py * 11 * s,
    )
    g.lineStyle(3.5 * s, skin.body, alpha)
    g.lineBetween(
      edgeX - px * 10 * s,
      edgeY - py * 10 * s,
      edgeX + px * 10 * s,
      edgeY + py * 10 * s,
    )
  }

  g.fillStyle(skin.casing, alpha)
  g.fillCircle(0, 0, 14 * s)
  g.fillStyle(skin.body, alpha)
  g.fillCircle(0, 0, 10.5 * s)
  g.fillStyle(skin.bore, alpha)
  g.fillCircle(0, 0, 5 * s)
  g.lineStyle(1 * s, skin.shine, 0.5 * alpha)
  g.strokeCircle(0, 0, 10.5 * s)
}

function drawStar(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  filled: boolean,
): void {
  const inner = radius * 0.45
  g.beginPath()
  for (let index = 0; index < 10; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5
    const length = index % 2 === 0 ? radius : inner
    const x = cx + Math.cos(angle) * length
    const y = cy + Math.sin(angle) * length
    if (index === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  }
  g.closePath()
  if (filled) {
    g.fillStyle(C.gold, 1)
    g.fillPath()
  } else {
    g.lineStyle(1.5, 0x5f7773, 0.8)
    g.strokePath()
  }
}

function drawStationPlate(
  g: Phaser.GameObjects.Graphics,
  kind: StationKind,
): void {
  if (kind === 'data') {
    g.fillStyle(0x12303a, 1)
    g.fillRoundedRect(-24, -24, 48, 48, 10)
    g.lineStyle(1.5, C.gold, 0.9)
    g.strokeRoundedRect(-24, -24, 48, 48, 10)
    for (let row = 0; row < 3; row += 1) {
      g.fillStyle(row === 2 ? C.gold : C.teal, 0.9)
      g.fillRoundedRect(-14, -13 + row * 9, 28 - row * 5, 4, 2)
    }
    return
  }

  if (kind === 'features') {
    const tiles = [
      [-17, -17],
      [3, -17],
      [-17, 3],
      [3, 3],
    ]
    for (let index = 0; index < tiles.length; index += 1) {
      const [x, y] = tiles[index]
      g.fillStyle(index === 1 ? C.gold : C.teal, index === 0 ? 0.95 : 0.78)
      g.fillRoundedRect(x, y, 14, 14, 3)
      g.lineStyle(1, C.cream, 0.24)
      g.strokeRoundedRect(x, y, 14, 14, 3)
    }
    g.lineStyle(1, C.cream, 0.18)
    g.lineBetween(-3, -10, 3, -10)
    g.lineBetween(-3, 10, 3, 10)
    return
  }

  if (kind === 'model') {
    g.fillStyle(0x102d34, 1)
    g.beginPath()
    const points = [
      [0, -24],
      [21, -12],
      [21, 12],
      [0, 24],
      [-21, 12],
      [-21, -12],
    ]
    points.forEach(([x, y], index) => {
      if (index === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    })
    g.closePath()
    g.fillPath()
    g.lineStyle(1.5, C.teal, 0.9)
    g.strokePath()
    g.lineStyle(1, C.cream, 0.34)
    g.lineBetween(0, -9, -9, 8)
    g.lineBetween(0, -9, 9, 8)
    g.lineBetween(-9, 8, 9, 8)
    g.fillStyle(C.gold, 1)
    g.fillCircle(0, -9, 3.2)
    g.fillStyle(C.teal, 1)
    g.fillCircle(-9, 8, 2.6)
    g.fillCircle(9, 8, 2.6)
    return
  }

  g.fillStyle(0x102d34, 1)
  g.fillCircle(0, 0, 24)
  g.lineStyle(1.5, C.gold, 0.9)
  g.strokeCircle(0, 0, 24)
  g.lineStyle(1, C.cream, 0.35)
  for (let tick = 0; tick < 9; tick += 1) {
    const angle = -Math.PI * 0.8 + (tick / 8) * Math.PI * 1.6
    g.lineBetween(
      Math.cos(angle) * 18,
      Math.sin(angle) * 18,
      Math.cos(angle) * 21,
      Math.sin(angle) * 21,
    )
  }
  g.lineStyle(2, C.coral, 1)
  g.lineBetween(0, 0, Math.cos(-1.1) * 15, Math.sin(-1.1) * 15)
  g.fillStyle(C.cream, 1)
  g.fillCircle(0, 0, 2.6)
}

const STATION_LABEL: Record<StationKind, string> = {
  data: 'DATA',
  features: 'FEATURES',
  model: 'MODEL',
  metric: 'METRIC',
}

class MFlowScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean

  private levelIndex = 0
  private level = LEVELS[0]
  private board: Board = createBoard(0)
  private phase: Phase = 'build'
  private timeLeftMs = 60_000
  private lastSecond = 60
  private runs = 0
  private levelStars = 0
  private runStars = 0

  private paletteRot: Rotation[] = [0, 0, 0]
  private selectedPalette = 2
  private cursor: Coord = { x: 0, y: 0 }
  private cursorVisible = false
  private hover: Coord | null = null

  private notice = ''
  private noticeUntil = 0
  private timerAnchor = 0
  private timerValueAtAnchor = 60_000
  private timers = new Set<number>()
  private metrics: [number, number, number] = [0, 0, 0]
  private metricMode: 'ready' | 'flow' | 'leak' | 'clean' | 'cold' = 'ready'
  private metricFrom: [number, number, number] = [0, 0, 0]
  private metricTo: [number, number, number] = [0, 0, 0]
  private metricStart = 0
  private metricDuration = 0
  private metricActive = false

  private flowPoints: { x: number; y: number }[] = []
  private flowDots: Phaser.GameObjects.Arc[] = []
  private flowStart = 0
  private flowDuration = 0
  private flowColor = 0
  private flowDone: (() => void) | null = null
  private flowActive = false
  private flowSettled = false

  private muted = false
  private audio: AudioContext | null = null

  private boardLayer!: Phaser.GameObjects.Container
  private cursorGfx!: Phaser.GameObjects.Graphics
  private flowGfx!: Phaser.GameObjects.Graphics
  private fxLayer!: Phaser.GameObjects.Container
  private trayLayer!: Phaser.GameObjects.Container

  private statusText!: Phaser.GameObjects.Text
  private timerText!: Phaser.GameObjects.Text
  private timerGfx!: Phaser.GameObjects.Graphics
  private runText!: Phaser.GameObjects.Text
  private metricGfx!: Phaser.GameObjects.Graphics
  private metricStatus!: Phaser.GameObjects.Text
  private metricValues: Phaser.GameObjects.Text[] = []

  private paletteRects: PaletteHit[] = []
  private leakGlows: Phaser.GameObjects.Arc[] = []
  private drag: DragState | null = null
  private overlay: Phaser.GameObjects.Container | null = null
  private autoAdvance: number | null = null

  constructor(callbacks: SceneCallbacks) {
    super('ml-flow-pipe')
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = clamp(Math.round(payload.level ?? 0), 0, LEVELS.length - 1)
    this.runStars = Math.max(0, payload.runStars ?? 0)
  }

  create() {
    this.level = LEVELS[this.levelIndex]
    this.board = createBoard(this.levelIndex)
    this.phase = 'build'
    this.timeLeftMs = this.level.seconds * 1000
    this.lastSecond = this.level.seconds
    this.runs = 0
    this.levelStars = 0
    this.notice = ''
    this.noticeUntil = 0
    this.cursor = this.firstActionable()
    this.cursorVisible = false
    this.hover = null
    this.metrics = [...this.level.baseline]
    this.metricMode = 'ready'
    this.selectedPalette = 2
    const elbowRot = this.levelIndex === 0 ? 1 : this.levelIndex === 1 ? 0 : 3
    this.paletteRot = [0, 0, elbowRot as Rotation]
    this.overlay = null
    this.autoAdvance = null
    this.timerAnchor = performance.now()
    this.timerValueAtAnchor = this.timeLeftMs
    this.metricActive = false
    this.flowActive = false
    this.flowSettled = false
    this.flowDone = null
    this.flowDots = []
    this.flowPoints = []
    this.drag = null
    this.paletteRects = []
    this.leakGlows = []
    this.metricValues = []

    this.cameras.main.setBackgroundColor(C.bg)
    this.drawBackground()
    this.drawHeader()
    this.buildMetricsPanel()
    this.buildBoard()
    this.buildTray()
    this.bindInput()
    this.updateStatus()
    this.drawTimer()
    this.drawCursor()
    this.report()
  }

  update(_time: number, _delta: number) {
    if (this.metricActive) this.stepMetric()
    if (this.flowActive) this.stepFlow()
    if (this.phase !== 'build') return

    this.timeLeftMs = Math.max(
      0,
      this.timerValueAtAnchor - (performance.now() - this.timerAnchor),
    )
    if (this.timeLeftMs <= 0) {
      this.failTime()
      return
    }
    const second = Math.ceil(this.timeLeftMs / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      this.drawTimer()
      this.report()
    }
    if (this.noticeUntil > 0 && performance.now() > this.noticeUntil) {
      this.noticeUntil = 0
      this.notice = ''
      this.updateStatus()
      this.report()
    }
  }

  primary() {
    if (this.phase === 'build') this.runFlow()
    else if (this.phase === 'failed') this.retryLevel()
    else if (this.phase === 'resolved' || this.phase === 'complete') this.advance()
  }

  rotateSelected() {
    if (this.phase !== 'build') return
    const cell = this.board.cells[this.cursor.y]?.[this.cursor.x]
    if (cell?.pipe && !cell.pipe.leak && cell.pipe.shape === 'elbow') {
      this.rotateAt(this.cursor)
      return
    }
    this.rotatePalette()
  }

  setMuted(muted: boolean) {
    this.muted = muted
  }

  private firstActionable(): Coord {
    const outcome = runOutcome(this.board)
    if (outcome.path && outcome.leak) return { ...outcome.leak.at }
    if (outcome.path) return { ...this.level.start }

    let bestEmpty: Coord | null = null
    let emptyScore = -1
    let emptyDistance = 999
    let bestLeak: Coord | null = null
    let leakScore = -1
    let leakDistance = 999

    for (let y = 0; y < GRID_H; y += 1) {
      for (let x = 0; x < GRID_W; x += 1) {
        const cell = this.board.cells[y][x]
        if (cell.station) continue
        const isLeak = Boolean(cell.pipe?.leak)
        if (cell.pipe && !isLeak) continue
        let score = 0
        const neighbours: { dx: number; dy: number; need: number }[] = [
          { dx: -1, dy: 0, need: E },
          { dx: 1, dy: 0, need: W },
          { dx: 0, dy: -1, need: S },
          { dx: 0, dy: 1, need: N },
        ]
        for (const dir of neighbours) {
          const nx = x + dir.dx
          const ny = y + dir.dy
          if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) continue
          const neighbour = this.board.cells[ny][nx]
          const mask = neighbour.station
            ? neighbour.station.mask
            : neighbour.pipe
              ? connectorsFor(neighbour.pipe.shape, neighbour.pipe.rot)
              : 0
          if ((mask & dir.need) !== 0) score += 1
        }
        const distance =
          Math.abs(x - this.level.start.x) + Math.abs(y - this.level.start.y)
        if (isLeak) {
          if (score > leakScore || (score === leakScore && distance < leakDistance)) {
            leakScore = score
            leakDistance = distance
            bestLeak = { x, y }
          }
        } else if (score > emptyScore || (score === emptyScore && distance < emptyDistance)) {
          emptyScore = score
          emptyDistance = distance
          bestEmpty = { x, y }
        }
      }
    }

    return bestEmpty ?? bestLeak ?? { ...this.level.start }
  }

  private drawBackground() {
    const g = this.add.graphics()
    for (let x = 0; x <= VIEW_W; x += 40) {
      g.lineStyle(1, C.teal, 0.018)
      g.lineBetween(x, 0, x, VIEW_H)
    }
    for (let y = 0; y <= VIEW_H; y += 40) {
      g.lineStyle(1, C.cream, 0.014)
      g.lineBetween(0, y, VIEW_W, y)
    }
    g.fillStyle(C.gold, 0.022)
    g.fillCircle(690, 26, 170)
    g.fillStyle(C.teal, 0.018)
    g.fillCircle(28, 548, 190)
    g.lineStyle(1, C.line, 0.65)
    g.lineBetween(30, 116, 690, 116)
  }

  private drawHeader() {
    this.add.text(30, 17, `LINE ${this.level.code} / 03`, textStyle(10, '#718783'))
    this.add.text(30, 32, this.level.name, textStyle(29, '#f4efe3', 'serif'))
    this.add.text(30, 72, this.level.focus, textStyle(10, '#e0b269', 'mono', 'bold'))
    this.statusText = this.add.text(30, 98, '', textStyle(13, '#f4efe3'))

    this.timerGfx = this.add.graphics()
    this.timerText = this.add
      .text(668, 31, `${this.level.seconds}`, textStyle(18, '#f4efe3', 'mono', 'bold'))
      .setOrigin(0.5, 0)
    this.add.text(668, 72, 'SEC', textStyle(7, '#718783')).setOrigin(0.5, 0)
    this.runText = this.add
      .text(668, 84, 'RUN 1', textStyle(8, '#91a39f'))
      .setOrigin(0.5, 0)
  }

  private drawTimer() {
    if (!this.timerGfx) return
    const cx = 668
    const cy = 48
    const radius = 24
    const fraction = clamp(this.timeLeftMs / (this.level.seconds * 1000), 0, 1)
    const urgent = this.timeLeftMs <= 10_000
    this.timerGfx.clear()
    this.timerGfx.fillStyle(0x0d2228, 1)
    this.timerGfx.fillCircle(cx, cy, radius)
    this.timerGfx.lineStyle(1, C.line, 0.9)
    this.timerGfx.strokeCircle(cx, cy, radius)
    this.timerGfx.lineStyle(3, urgent ? C.coral : C.gold, 0.95)
    this.timerGfx.beginPath()
    this.timerGfx.arc(
      cx,
      cy,
      radius - 2,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * fraction,
      false,
    )
    this.timerGfx.strokePath()
    this.timerText.setText(String(Math.ceil(this.timeLeftMs / 1000)))
    this.timerText.setColor(urgent ? '#e25d42' : '#f4efe3')
    this.runText.setText(`RUN ${this.runs + 1}`)
  }

  private buildMetricsPanel() {
    const g = this.add.graphics()
    g.fillStyle(0x0a1b21, 0.9)
    g.fillRoundedRect(METRIC.x, METRIC.y, METRIC.w, METRIC.h, 12)
    g.lineStyle(1, C.line, 0.85)
    g.strokeRoundedRect(METRIC.x, METRIC.y, METRIC.w, METRIC.h, 12)
    g.lineStyle(1, C.line, 0.7)
    g.lineBetween(METRIC.x + 16, 162, METRIC.x + METRIC.w - 16, 162)

    this.add.text(METRIC.x + 16, 142, 'METRICS', textStyle(10, '#91a39f', 'mono', 'bold'))
    this.add.text(METRIC.x + METRIC.w - 16, 142, 'LIVE', textStyle(8, '#6ec8b8')).setOrigin(1, 0)

    const names = ['QUALITY', 'ROBUST', 'TRUST']
    for (let index = 0; index < names.length; index += 1) {
      const y = 178 + index * 60
      this.add.text(METRIC.x + 16, y, names[index], textStyle(9, '#91a39f'))
      this.metricValues.push(
        this.add
          .text(METRIC.x + METRIC.w - 16, y - 3, '0.00', textStyle(15, '#f4efe3', 'mono', 'bold'))
          .setOrigin(1, 0),
      )
    }

    this.metricGfx = this.add.graphics()
    this.metricStatus = this.add.text(
      METRIC.x + 16,
      392,
      'READY',
      textStyle(9, '#91a39f', 'mono', 'bold'),
    )
    this.drawMetrics()
  }

  private drawMetrics() {
    if (!this.metricGfx) return
    const names = ['QUALITY', 'ROBUST', 'TRUST']
    this.metricGfx.clear()
    for (let index = 0; index < names.length; index += 1) {
      const y = 178 + index * 60
      const trackY = y + 20
      const trackW = METRIC.w - 32
      const ratio = clamp(this.metrics[index], 0, 1)
      const color =
        this.metricMode === 'leak' || this.metricMode === 'cold'
          ? C.coral
          : ratio >= 0.8
            ? C.teal
            : ratio >= 0.6
              ? C.gold
              : C.amber

      this.metricGfx.fillStyle(0x142b31, 1)
      this.metricGfx.fillRoundedRect(METRIC.x + 16, trackY, trackW, 6, 3)
      this.metricGfx.fillStyle(color, 0.95)
      this.metricGfx.fillRoundedRect(METRIC.x + 16, trackY, Math.max(2, trackW * ratio), 6, 3)
      this.metricGfx.fillStyle(C.cream, 0.65)
      this.metricGfx.fillCircle(METRIC.x + 16 + trackW * ratio, trackY + 3, 2.4)
      for (let tick = 1; tick < 4; tick += 1) {
        this.metricGfx.lineStyle(1, C.bg, 0.8)
        this.metricGfx.lineBetween(
          METRIC.x + 16 + (trackW * tick) / 4,
          trackY - 1,
          METRIC.x + 16 + (trackW * tick) / 4,
          trackY + 7,
        )
      }
      this.metricValues[index]?.setText(this.metrics[index].toFixed(2))
      this.metricValues[index]?.setColor(
        this.metricMode === 'leak' || this.metricMode === 'cold' ? '#e25d42' : '#f4efe3',
      )
    }

    const status =
      this.metricMode === 'flow'
        ? 'FLOW'
        : this.metricMode === 'leak'
          ? 'LEAK'
          : this.metricMode === 'clean'
            ? 'CLEAN'
            : this.metricMode === 'cold'
              ? 'COLD'
              : 'READY'
    this.metricStatus.setText(status)
    this.metricStatus.setColor(
      this.metricMode === 'clean'
        ? '#6ec8b8'
        : this.metricMode === 'leak' || this.metricMode === 'cold'
          ? '#e25d42'
          : '#91a39f',
    )
  }

  private buildBoard() {
    const g = this.add.graphics()
    g.fillStyle(0x09191f, 0.92)
    g.fillRoundedRect(BOARD_X - 4, BOARD_Y - 4, BOARD_W + 8, BOARD_H + 8, 13)
    g.lineStyle(1, C.line, 0.95)
    g.strokeRoundedRect(BOARD_X - 4, BOARD_Y - 4, BOARD_W + 8, BOARD_H + 8, 13)
    for (let col = 1; col < GRID_W; col += 1) {
      g.lineStyle(1, C.cream, 0.035)
      g.lineBetween(BOARD_X + col * TILE, BOARD_Y, BOARD_X + col * TILE, BOARD_Y + BOARD_H)
    }
    for (let row = 1; row < GRID_H; row += 1) {
      g.lineStyle(1, C.cream, 0.035)
      g.lineBetween(BOARD_X, BOARD_Y + row * TILE, BOARD_X + BOARD_W, BOARD_Y + row * TILE)
    }

    this.boardLayer = this.add.container(0, 0)
    this.cursorGfx = this.add.graphics()
    this.flowGfx = this.add.graphics()
    this.fxLayer = this.add.container(0, 0)
    this.rebuildBoard()
  }

  private rebuildBoard() {
    for (const glow of this.leakGlows) this.tweens.killTweensOf(glow)
    this.leakGlows = []
    this.boardLayer.removeAll(true)

    for (let y = 0; y < GRID_H; y += 1) {
      for (let x = 0; x < GRID_W; x += 1) {
        const cell = this.board.cells[y][x]
        const center = cellCenter({ x, y })
        const container = this.add.container(center.x, center.y)
        const base = this.add.graphics()
        base.fillStyle(cell.station ? 0x0e272e : 0x0a1b21, cell.station ? 1 : 0.72)
        base.fillRoundedRect(-36, -36, 72, 72, 8)
        base.lineStyle(
          1,
          cell.station ? 0x38565a : cell.pipe ? 0x214047 : 0x17323a,
          cell.station ? 0.85 : 0.6,
        )
        base.strokeRoundedRect(-36, -36, 72, 72, 8)
        container.add(base)

        if (cell.station) {
          const stub = this.add.graphics()
          drawPipe(stub, cell.station.mask, TILE, SKIN.station, 0.72)
          container.add(stub)
          const plate = this.add.graphics()
          drawStationPlate(plate, cell.station.kind)
          container.add(plate)
          const label = this.add
            .text(0, 26, STATION_LABEL[cell.station.kind], {
              ...textStyle(7.5, '#e0b269', 'mono', 'bold'),
              backgroundColor: '#0a1b21',
              padding: { x: 2, y: 1 },
            })
            .setOrigin(0.5, 0.5)
          container.add(label)
          this.boardLayer.add(container)
          continue
        }

        if (cell.pipe) {
          const pipe = cell.pipe
          if (pipe.leak) {
            const glow = this.add.circle(0, 0, 34, C.red, 0.12)
            container.add(glow)
            this.leakGlows.push(glow)
            this.tweens.add({
              targets: glow,
              alpha: { from: 0.06, to: 0.24 },
              scale: { from: 0.88, to: 1.12 },
              duration: 850,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.inOut',
            })
          }
          const pipeGfx = this.add.graphics()
          const mask = connectorsFor(pipe.shape, pipe.rot)
          drawPipe(pipeGfx, mask, TILE, pipe.leak ? SKIN.leak : SKIN.clean)
          container.add(pipeGfx)

          if (pipe.leak) {
            const label = this.add
              .text(0, 26, LEAK_META[pipe.leak].short, {
                ...textStyle(6.8, '#ffb59f', 'mono', 'bold'),
                backgroundColor: '#2a0d08',
                padding: { x: 2, y: 1 },
              })
              .setOrigin(0.5, 0.5)
            container.add(label)
          } else if (pipe.fixed) {
            const label = this.add
              .text(0, 26, LEAK_META[pipe.fixed].fix, {
                ...textStyle(6.5, '#6ec8b8', 'mono', 'bold'),
                backgroundColor: '#0d2a2a',
                padding: { x: 2, y: 1 },
              })
              .setOrigin(0.5, 0.5)
            container.add(label)
          }
        } else {
          const empty = this.add.graphics()
          empty.lineStyle(1, C.teal, 0.2)
          empty.lineBetween(-4, 0, 4, 0)
          empty.lineBetween(0, -4, 0, 4)
          empty.strokeRoundedRect(-34, -34, 68, 68, 7)
          container.add(empty)
        }

        this.boardLayer.add(container)
      }
    }
    this.drawCursor()
  }

  private drawCursor() {
    if (!this.cursorGfx) return
    this.cursorGfx.clear()
    if (this.phase !== 'build') return

    const center = cellCenter(this.cursor)
    const alpha = this.cursorVisible ? 0.95 : 0.4
    this.cursorGfx.lineStyle(1.5, C.teal, alpha)
    const half = 31
    const arm = 9
    const corners = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]
    for (const [sx, sy] of corners) {
      const x = center.x + sx * half
      const y = center.y + sy * half
      this.cursorGfx.lineBetween(x, y, x - sx * arm, y)
      this.cursorGfx.lineBetween(x, y, x, y - sy * arm)
    }

    if (this.hover) {
      const drop = cellCenter(this.hover)
      const ok = this.isPlaceableAt(this.hover)
      this.cursorGfx.fillStyle(ok ? C.teal : C.coral, 0.1)
      this.cursorGfx.fillRoundedRect(drop.x - 34, drop.y - 34, 68, 68, 8)
      this.cursorGfx.lineStyle(2, ok ? C.teal : C.coral, 0.9)
      this.cursorGfx.strokeRoundedRect(drop.x - 34, drop.y - 34, 68, 68, 8)
    }
  }

  private buildTray() {
    const g = this.add.graphics()
    g.fillStyle(0x0a1b21, 0.9)
    g.fillRoundedRect(TRAY.x, TRAY.y, TRAY.w, TRAY.h, 12)
    g.lineStyle(1, C.line, 0.85)
    g.strokeRoundedRect(TRAY.x, TRAY.y, TRAY.w, TRAY.h, 12)
    g.lineStyle(1, C.gold, 0.22)
    g.lineBetween(TRAY.x + 14, TRAY.y + 18, TRAY.x + 82, TRAY.y + 18)
    this.add.text(TRAY.x + 16, TRAY.y + 25, 'PARTS', textStyle(9, '#91a39f', 'mono', 'bold'))
    this.add
      .text(TRAY.x + TRAY.w - 16, TRAY.y + 26, '→', textStyle(7.5, '#5b716e'))
      .setOrigin(1, 0)
    this.trayLayer = this.add.container(0, 0)
    this.rebuildPalette()
  }

  private rebuildPalette() {
    this.trayLayer.removeAll(true)
    this.paletteRects = []
    const startX = 164
    const gap = 88
    const cy = TRAY.y + 46
    for (let index = 0; index < PALETTE_SHAPES.length; index += 1) {
      const shape = PALETTE_SHAPES[index]
      const cx = startX + index * gap
      const selected = index === this.selectedPalette
      const card = this.add.container(cx, cy)
      const bg = this.add.graphics()
      bg.fillStyle(selected ? 0x12363a : 0x0c2026, selected ? 0.95 : 0.8)
      bg.fillRoundedRect(-37, -31, 74, 62, 8)
      bg.lineStyle(selected ? 2 : 1, selected ? C.teal : C.line, selected ? 0.95 : 0.85)
      bg.strokeRoundedRect(-37, -31, 74, 62, 8)
      card.add(bg)

      const piece = this.add.graphics()
      drawPipe(
        piece,
        connectorsFor(shape, this.paletteRot[index]),
        54,
        selected ? SKIN.ghost : SKIN.clean,
        0.95,
      )
      piece.setPosition(0, -5)
      card.add(piece)

      card.add(
        this.add
          .text(0, 20, SHAPE_META[shape].short, textStyle(8, selected ? '#f4efe3' : '#91a39f', 'mono', 'bold'))
          .setOrigin(0.5, 0.5),
      )
      card.add(this.add.text(-29, -23, String(index + 1), textStyle(7, '#5b716e')))
      if (shape === 'elbow') {
        card.add(
          this.add
            .text(28, -24, '↻', textStyle(9, selected ? '#e0b269' : '#5b716e'))
            .setOrigin(0.5, 0),
        )
      }

      this.trayLayer.add(card)
      this.paletteRects.push({ x: cx - 37, y: cy - 31, w: 74, h: 62, index })
    }
  }

  private bindInput() {
    this.input.on('pointerdown', this.onPointerDown, this)
    this.input.on('pointermove', this.onPointerMove, this)
    this.input.on('pointerup', this.onPointerUp, this)
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)
  }

  private onShutdown() {
    this.input.off('pointerdown', this.onPointerDown, this)
    this.input.off('pointermove', this.onPointerMove, this)
    this.input.off('pointerup', this.onPointerUp, this)
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.clearTimers()
    this.metricActive = false
    this.flowActive = false
    this.flowDone = null
    for (const dot of this.flowDots) dot.destroy()
    this.flowDots = []
    this.drag?.ghost?.destroy()
    this.drag = null
    this.overlay?.destroy(true)
    this.overlay = null
    this.leakGlows = []
  }

  private onDestroy() {
    this.audio?.close().catch(() => undefined)
    this.audio = null
  }

  private onPointerDown(pointer: Phaser.Input.Pointer) {
    if (this.phase === 'resolved' || this.phase === 'complete' || this.phase === 'failed') {
      this.advance()
      return
    }
    if (this.phase !== 'build') return

    const palette = this.hitPalette(pointer.x, pointer.y)
    if (palette !== null) {
      const wasSelected = this.selectedPalette === palette
      this.selectedPalette = palette
      this.drag = {
        index: palette,
        startX: pointer.x,
        startY: pointer.y,
        moved: false,
        wasSelected,
        ghost: null,
      }
      this.rebuildPalette()
      this.report()
      return
    }

    const cell = this.hitCell(pointer.x, pointer.y)
    if (!cell) return
    this.cursor = cell
    this.cursorVisible = true
    this.hover = null
    this.drawCursor()
    const current = this.board.cells[cell.y][cell.x]
    if (current.station) return
    if (current.pipe?.leak || !current.pipe) {
      this.placeAt(cell)
      return
    }
    if (current.pipe.shape === 'elbow') {
      this.rotateAt(cell)
    }
  }

  private onPointerMove(pointer: Phaser.Input.Pointer) {
    if (!this.drag || this.phase !== 'build') return
    const distance = Phaser.Math.Distance.Between(
      pointer.x,
      pointer.y,
      this.drag.startX,
      this.drag.startY,
    )
    if (!this.drag.moved && distance < 12) return
    if (!this.drag.moved) {
      this.drag.moved = true
      const ghost = this.add.graphics()
      ghost.setDepth(80)
      ghost.setAlpha(0.78)
      drawPipe(
        ghost,
        connectorsFor(PALETTE_SHAPES[this.drag.index], this.paletteRot[this.drag.index]),
        TILE * 0.9,
        SKIN.ghost,
      )
      this.drag.ghost = ghost
    }
    this.drag.ghost?.setPosition(pointer.x, pointer.y)
    this.hover = this.hitCell(pointer.x, pointer.y)
    this.drawCursor()
  }

  private onPointerUp(pointer: Phaser.Input.Pointer) {
    if (!this.drag) return
    const drag = this.drag
    this.drag = null
    this.hover = null
    drag.ghost?.destroy()
    this.drawCursor()

    if (this.phase !== 'build') return
    const releasedOnSamePart = this.hitPalette(pointer.x, pointer.y) === drag.index
    if (!drag.moved || releasedOnSamePart) {
      if (drag.wasSelected) this.rotatePalette()
      else this.selectPalette(drag.index)
      return
    }

    const cell = this.hitCell(pointer.x, pointer.y)
    if (cell && this.isPlaceableAt(cell)) {
      this.cursor = cell
      this.placeAt(cell)
    } else {
      this.playDenied()
    }
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null
    const active = document.activeElement as HTMLElement | null
    const formTags = ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']
    if (target && formTags.includes(target.tagName)) return
    if (active && formTags.includes(active.tagName)) return

    if (this.phase === 'resolved' || this.phase === 'complete' || this.phase === 'failed') {
      if (event.code === 'Space' || event.code === 'Enter' || event.key === 'r') {
        event.preventDefault()
        if (!event.repeat) this.advance()
      }
      return
    }
    if (this.phase !== 'build') return

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
      const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
      this.cursor = {
        x: clamp(this.cursor.x + dx, 0, GRID_W - 1),
        y: clamp(this.cursor.y + dy, 0, GRID_H - 1),
      }
      this.cursorVisible = true
      this.drawCursor()
      return
    }

    if (event.key === '1' || event.key === '2' || event.key === '3') {
      this.selectPalette(Number(event.key) - 1)
      return
    }

    if (event.key === 'r' || event.key === 'R') {
      if (event.repeat) return
      this.rotateSelected()
      return
    }

    if (event.key === 'f' || event.key === 'F') {
      if (event.repeat) return
      this.runFlow()
      return
    }

    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault()
      if (event.repeat) return
      const cell = this.board.cells[this.cursor.y][this.cursor.x]
      if (cell.station) return
      if (cell.pipe && !cell.pipe.leak && cell.pipe.shape === 'elbow') {
        this.rotateAt(this.cursor)
        return
      }
      if (!cell.pipe || cell.pipe.leak) this.placeAt(this.cursor)
    }
  }

  private hitPalette(x: number, y: number): number | null {
    for (const hit of this.paletteRects) {
      if (x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h) {
        return hit.index
      }
    }
    return null
  }

  private hitCell(x: number, y: number): Coord | null {
    const col = Math.floor((x - BOARD_X) / TILE)
    const row = Math.floor((y - BOARD_Y) / TILE)
    if (col < 0 || row < 0 || col >= GRID_W || row >= GRID_H) return null
    return { x: col, y: row }
  }

  private isPlaceableAt(coord: Coord): boolean {
    return !this.board.cells[coord.y][coord.x].station
  }

  private selectPalette(index: number) {
    if (index < 0 || index >= PALETTE_SHAPES.length) return
    this.selectedPalette = index
    this.rebuildPalette()
    this.playTick()
    this.report()
  }

  private rotatePalette() {
    if (PALETTE_SHAPES[this.selectedPalette] !== 'elbow') {
      this.playTick()
      return
    }
    this.paletteRot[this.selectedPalette] = ((this.paletteRot[this.selectedPalette] + 1) % 4) as Rotation
    this.rebuildPalette()
    this.playRotate()
    this.report()
  }

  private placeAt(coord: Coord) {
    if (!this.isPlaceableAt(coord)) return
    const before = this.board.cells[coord.y][coord.x].pipe
    const shape = PALETTE_SHAPES[this.selectedPalette]
    const next = placePipe(this.board, coord.x, coord.y, shape, this.paletteRot[this.selectedPalette])
    if (next === this.board) return
    this.board = next
    this.cursor = coord
    this.rebuildBoard()
    this.playPlace()
    if (before?.leak) {
      this.notice = `✓ ${LEAK_META[before.leak].fix}`
      this.noticeUntil = performance.now() + 1100
    } else {
      this.notice = ''
      this.noticeUntil = 0
    }
    this.updateStatus()
    this.report()
  }

  private rotateAt(coord: Coord) {
    const cell = this.board.cells[coord.y][coord.x]
    if (cell.station || !cell.pipe || cell.pipe.leak) return
    if (cell.pipe.shape !== 'elbow') return
    this.board = rotatePipe(this.board, coord.x, coord.y)
    this.cursor = coord
    this.rebuildBoard()
    this.playRotate()
    this.updateStatus()
    this.report()
  }

  private runFlow() {
    if (this.phase !== 'build') return
    const outcome = runOutcome(this.board)
    this.phase = 'running'
    this.runs += 1
    this.notice = ''
    this.noticeUntil = 0
    this.cursorVisible = false
    this.hover = null
    this.drawCursor()
    this.metricMode = 'flow'
    this.drawMetrics()
    this.updateStatus()
    this.report()
    this.playRun()

    if (!outcome.path) {
      this.flashAt(cellCenter(this.level.start), C.coral)
      this.after(1050, () => {
        if (this.phase !== 'running') return
        this.phase = 'build'
        this.metricMode = 'ready'
        this.drawMetrics()
        this.notice = '! GAP'
        this.noticeUntil = performance.now() + 1600
        this.resumeTimer()
        this.updateStatus()
        this.report()
      })
      return
    }

    const leakIndex = outcome.leak
      ? outcome.path.findIndex((coord) => coord.x === outcome.leak?.at.x && coord.y === outcome.leak?.at.y)
      : -1
    const flowPath = leakIndex >= 0 ? outcome.path.slice(0, leakIndex + 1) : outcome.path
    const points = flowPath.map((coord) => cellCenter(coord))
    const duration = this.reducedMotion ? 360 : 760 + points.length * 72
    this.animateFlow(points, duration, outcome.leak?.kind ?? null, () => {
      if (outcome.leak) this.leakBreak(outcome.leak.at)
      else this.flowClean()
    })
  }

  private animateFlow(
    points: { x: number; y: number }[],
    duration: number,
    leak: LeakKind | null,
    onDone: () => void,
  ) {
    const color = leak ? C.coral : C.gold
    this.flowPoints = points
    this.flowColor = color
    this.flowDone = onDone
    this.flowSettled = false
    this.flowStart = performance.now()
    this.flowDuration = this.reducedMotion ? 240 : duration
    this.flowActive = true
    this.flowDots = []

    const count = this.reducedMotion ? 6 : 16
    for (let index = 0; index < count; index += 1) {
      const dot = this.add.circle(0, 0, index % 4 === 0 ? 3.4 : 2.2, color, 0.95)
      dot.setBlendMode(Phaser.BlendModes.ADD)
      this.fxLayer.add(dot)
      this.flowDots.push(dot)
    }

    if (this.reducedMotion) {
      this.drawFlowLine(points, 1, color)
      this.flowDots.forEach((dot, index) => {
        const at = pointOnPolyline(points, (index + 0.5) / count)
        dot.setPosition(at.x, at.y)
      })
      this.after(520, () => this.finishFlow())
    }
  }

  private drawFlowLine(points: { x: number; y: number }[], t: number, color: number) {
    this.flowGfx.clear()
    if (points.length < 2) return
    let total = 0
    for (let index = 1; index < points.length; index += 1) {
      total += Phaser.Math.Distance.Between(
        points[index - 1].x,
        points[index - 1].y,
        points[index].x,
        points[index].y,
      )
    }
    let remaining = clamp(t, 0, 1) * total
    this.flowGfx.lineStyle(9, color, 0.13)
    this.flowGfx.beginPath()
    this.flowGfx.moveTo(points[0].x, points[0].y)
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1]
      const b = points[index]
      const length = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
      if (remaining >= length) {
        this.flowGfx.lineTo(b.x, b.y)
        remaining -= length
      } else {
        const ratio = length === 0 ? 0 : remaining / length
        this.flowGfx.lineTo(a.x + (b.x - a.x) * ratio, a.y + (b.y - a.y) * ratio)
        break
      }
    }
    this.flowGfx.strokePath()
    this.flowGfx.lineStyle(2.5, color, 0.8)
    this.flowGfx.beginPath()
    this.flowGfx.moveTo(points[0].x, points[0].y)
    remaining = clamp(t, 0, 1) * total
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1]
      const b = points[index]
      const length = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
      if (remaining >= length) {
        this.flowGfx.lineTo(b.x, b.y)
        remaining -= length
      } else {
        const ratio = length === 0 ? 0 : remaining / length
        this.flowGfx.lineTo(a.x + (b.x - a.x) * ratio, a.y + (b.y - a.y) * ratio)
        break
      }
    }
    this.flowGfx.strokePath()
    const head = pointOnPolyline(points, t)
    this.flowGfx.fillStyle(color, 0.95)
    this.flowGfx.fillCircle(head.x, head.y, 4.5)
  }

  private leakBreak(at: Coord) {
    const center = cellCenter(at)
    this.metricMode = 'leak'
    this.drawMetrics()
    this.animateMetrics(this.spikeMetrics(), 380)
    this.playLeak()
    this.flashAt(center, C.coral)
    this.spray(center, C.coral)
    if (!this.reducedMotion) {
      this.cameras.main.shake(210, 0.006)
      this.cameras.main.flash(110, 52, 8, 4)
    }

    this.after(460, () => {
      if (this.phase !== 'running') return
      this.animateMetrics(this.dropMetrics(), 420)
    })

    this.after(1720, () => {
      if (this.phase !== 'running') return
      this.phase = 'build'
      this.metricMode = 'ready'
      this.metrics = [...this.level.baseline]
      this.drawMetrics()
      this.cursor = at
      this.cursorVisible = true
      this.notice = '! LEAK'
      this.noticeUntil = performance.now() + 1800
      this.resumeTimer()
      this.drawCursor()
      this.updateStatus()
      this.report()
    })
  }

  private flowClean() {
    const sink = cellCenter(this.level.sink)
    this.metricMode = 'clean'
    this.animateMetrics(this.level.clean, 720)
    this.arriveBurst(sink)
    this.playClear()
    this.after(850, () => this.finishLevel())
  }

  private spikeMetrics(): [number, number, number] {
    return [0.99, 0.97, 0.66]
  }

  private dropMetrics(): [number, number, number] {
    const base = this.level.baseline
    return [Math.max(0.12, base[0] - 0.16), Math.max(0.1, base[1] - 0.14), 0.12]
  }

  private animateMetrics(target: [number, number, number], duration: number) {
    this.metricFrom = this.metrics.slice() as [number, number, number]
    this.metricTo = target
    this.metricStart = performance.now()
    this.metricDuration = Math.max(1, duration)
    this.metricActive = true
    this.stepMetric()
  }

  private flashAt(point: { x: number; y: number }, color: number) {
    const ring = this.add.circle(point.x, point.y, 12)
    ring.setStrokeStyle(2, color, 0.9)
    this.fxLayer.add(ring)
    if (this.reducedMotion) {
      this.after(300, () => ring.destroy())
      return
    }
    this.tweens.add({
      targets: ring,
      scale: 3.4,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.out',
      onComplete: () => ring.destroy(),
    })
  }

  private spray(point: { x: number; y: number }, color: number) {
    const count = this.reducedMotion ? 6 : 24
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + Math.random() * 0.35
      const distance = 34 + Math.random() * 50
      const drop = this.add.circle(
        point.x,
        point.y,
        2.4 + Math.random() * 3.2,
        index % 3 === 0 ? C.cream : color,
        0.95,
      )
      drop.setBlendMode(Phaser.BlendModes.ADD)
      this.fxLayer.add(drop)
      this.tweens.add({
        targets: drop,
        x: point.x + Math.cos(angle) * distance,
        y: point.y + Math.sin(angle) * distance + 24,
        alpha: 0,
        duration: 520 + Math.random() * 280,
        ease: 'Quad.out',
        onComplete: () => drop.destroy(),
      })
    }
  }

  private arriveBurst(point: { x: number; y: number }) {
    const ring = this.add.circle(point.x, point.y, 8)
    ring.setStrokeStyle(2.5, C.teal, 0.95)
    this.fxLayer.add(ring)
    if (this.reducedMotion) {
      this.after(260, () => ring.destroy())
    } else {
      this.tweens.add({
        targets: ring,
        scale: 3.2,
        alpha: 0,
        duration: 560,
        ease: 'Cubic.out',
        onComplete: () => ring.destroy(),
      })
      for (let index = 0; index < 10; index += 1) {
        const angle = (index / 10) * Math.PI * 2
        const spark = this.add.circle(point.x, point.y, 2.2, index % 2 === 0 ? C.gold : C.teal, 1)
        this.fxLayer.add(spark)
        this.tweens.add({
          targets: spark,
          x: point.x + Math.cos(angle) * (34 + Math.random() * 18),
          y: point.y + Math.sin(angle) * (34 + Math.random() * 18),
          alpha: 0,
          duration: 420 + index * 12,
          ease: 'Cubic.out',
          onComplete: () => spark.destroy(),
        })
      }
    }
  }

  private finishLevel() {
    if (this.phase !== 'running') return
    this.levelStars = starsForLevel(this.timeLeftMs, this.runs)
    this.runStars += this.levelStars
    this.callbacks.onBest(this.levelIndex, this.levelStars)
    this.metricMode = 'clean'
    this.drawMetrics()
    this.flowGfx.clear()
    this.cursorVisible = false
    this.drawCursor()

    if (this.levelIndex < LEVELS.length - 1) {
      this.phase = 'resolved'
      this.updateStatus()
      this.showOverlay(
        'CLEAN',
        `${formatClock(this.timeLeftMs)} · +${this.levelStars}★`,
        this.levelStars,
        '→',
      )
      this.report()
      this.autoAdvance = window.setTimeout(() => {
        if (this.autoAdvance !== null) this.timers.delete(this.autoAdvance)
        this.autoAdvance = null
        if (this.sys.isActive()) this.advance()
      }, 2100)
      this.timers.add(this.autoAdvance)
      return
    }

    this.phase = 'complete'
    this.updateStatus()
    this.showOverlay(
      'RUN CLEAR',
      `${this.runStars}/9 ★ · ${formatClock(this.timeLeftMs)}`,
      this.levelStars,
      '↻',
    )
    this.report()
  }

  private failTime() {
    if (this.phase !== 'build') return
    this.timeLeftMs = 0
    this.phase = 'failed'
    this.metricMode = 'cold'
    this.drawMetrics()
    this.drawTimer()
    this.cursorVisible = false
    this.drawCursor()
    this.updateStatus()
    this.playFail()
    if (!this.reducedMotion) this.cameras.main.shake(260, 0.008)
    this.showOverlay('TIME OUT', '00:00', null, '↻')
    this.report()
  }

  private advance() {
    if (this.phase === 'failed') {
      this.retryLevel()
      return
    }
    if (this.phase === 'complete') {
      this.restartRun()
      return
    }
    if (this.phase !== 'resolved') return
    this.clearAutoAdvance()
    this.scene.restart({ level: this.levelIndex + 1, runStars: this.runStars })
  }

  private retryLevel() {
    this.scene.restart({ level: this.levelIndex, runStars: this.runStars })
  }

  private restartRun() {
    this.scene.restart({ level: 0, runStars: 0 })
  }

  private showOverlay(
    title: string,
    subtitle: string,
    stars: number | null,
    hint: string,
  ) {
    this.overlay?.destroy(true)
    const container = this.add.container(0, 0).setDepth(40)
    const cx = 360
    const cy = 308
    const plate = this.add.graphics()
    plate.fillStyle(0x07151a, 0.97)
    plate.fillRoundedRect(cx - 230, cy - 112, 460, 224, 16)
    plate.lineStyle(1.5, stars !== null ? C.gold : C.coral, 0.62)
    plate.strokeRoundedRect(cx - 230, cy - 112, 460, 224, 16)
    container.add(plate)

    container.add(
      this.add
        .text(cx, cy - 76, `LINE ${this.level.code} / 03`, textStyle(10, '#91a39f'))
        .setOrigin(0.5),
    )
    container.add(
      this.add
        .text(cx, cy - 42, title, textStyle(30, '#f4efe3', 'serif'))
        .setOrigin(0.5),
    )

    if (stars !== null) {
      const starGfx = this.add.graphics()
      for (let index = 0; index < 3; index += 1) {
        drawStar(starGfx, cx - 42 + index * 42, cy + 10, 13, index < stars)
      }
      container.add(starGfx)
    }

    container.add(
      this.add
        .text(cx, cy + 38, subtitle, textStyle(14, stars !== null ? '#e0b269' : '#e25d42'))
        .setOrigin(0.5),
    )
    container.add(
      this.add
        .text(cx, cy + 74, hint, textStyle(9, '#91a39f'))
        .setOrigin(0.5),
    )

    if (!this.reducedMotion) {
      container.setAlpha(0)
      container.setScale(0.95)
      this.tweens.add({
        targets: container,
        alpha: 1,
        scale: 1,
        duration: 190,
        ease: 'Cubic.out',
      })
    }
    this.overlay = container
  }

  private updateStatus() {
    if (!this.statusText) return
    let text = 'LINK'
    if (this.phase === 'running') {
      text = 'FLOW'
    } else if (this.phase === 'resolved') {
      text = 'CLEAN'
    } else if (this.phase === 'failed') {
      text = 'TIME'
    } else if (this.phase === 'complete') {
      text = 'DONE'
    } else if (this.notice && performance.now() < this.noticeUntil) {
      text = this.notice
    } else {
      const outcome = runOutcome(this.board)
      if (!outcome.path) text = '! GAP'
      else if (outcome.leak) text = '! LEAK'
      else text = '▶'
    }
    this.statusText.setText(text)
  }

  private report() {
    if (!this.statusText) return
    const shape = PALETTE_SHAPES[this.selectedPalette]
    this.callbacks.onStats({
      level: this.levelIndex,
      phase: this.phase,
      timeLeftMs: this.timeLeftMs,
      runs: this.runs,
      leaks: countLeaks(this.board),
      status: this.statusText.text,
      levelStars: this.levelStars,
      runStars: this.runStars,
      paletteShape: shape,
      paletteRot: this.paletteRot[this.selectedPalette],
      paletteLabel: SHAPE_META[shape].label,
    })
  }

  private resumeTimer() {
    this.timerValueAtAnchor = this.timeLeftMs
    this.timerAnchor = performance.now()
  }

  private after(ms: number, callback: () => void) {
    const id = window.setTimeout(() => {
      this.timers.delete(id)
      if (!this.sys.isActive()) return
      callback()
    }, ms)
    this.timers.add(id)
  }

  private clearAutoAdvance() {
    if (this.autoAdvance === null) return
    window.clearTimeout(this.autoAdvance)
    this.timers.delete(this.autoAdvance)
    this.autoAdvance = null
  }

  private clearTimers() {
    for (const id of this.timers) window.clearTimeout(id)
    this.timers.clear()
    this.autoAdvance = null
  }

  private stepMetric() {
    if (!this.metricActive) return
    const t = clamp((performance.now() - this.metricStart) / this.metricDuration, 0, 1)
    const eased = 1 - Math.pow(1 - t, 3)
    this.metrics = [
      this.metricFrom[0] + (this.metricTo[0] - this.metricFrom[0]) * eased,
      this.metricFrom[1] + (this.metricTo[1] - this.metricFrom[1]) * eased,
      this.metricFrom[2] + (this.metricTo[2] - this.metricFrom[2]) * eased,
    ]
    this.drawMetrics()
    if (t >= 1) this.metricActive = false
  }

  private stepFlow() {
    if (!this.flowActive) return
    const t = clamp((performance.now() - this.flowStart) / this.flowDuration, 0, 1)
    this.drawFlowLine(this.flowPoints, t, this.flowColor)
    const count = this.flowDots.length
    this.flowDots.forEach((dot, index) => {
      const delay = count > 1 ? (index / count) * 0.45 : 0
      const local = clamp((t - delay) / (1 - delay), 0, 1)
      const at = pointOnPolyline(this.flowPoints, local)
      const visible = t >= delay
      dot.setVisible(visible)
      dot.setPosition(at.x, at.y + (index % 2 === 0 ? 1.4 : -1.4))
    })
    if (t >= 1 && !this.flowSettled) {
      this.flowSettled = true
      this.after(180, () => this.finishFlow())
    }
  }

  private finishFlow() {
    const done = this.flowDone
    this.flowActive = false
    this.flowDone = null
    this.flowGfx.clear()
    for (const dot of this.flowDots) dot.destroy()
    this.flowDots = []
    done?.()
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

  private playTick() {
    this.tone(330, 0.05, 'triangle', 0.018)
  }

  private playRotate() {
    this.tone(260, 0.06, 'square', 0.014, 340)
  }

  private playPlace() {
    this.tone(390, 0.09, 'triangle', 0.026)
    this.after(55, () => this.tone(585, 0.1, 'triangle', 0.02))
  }

  private playDenied() {
    this.tone(130, 0.12, 'square', 0.018)
  }

  private playRun() {
    this.tone(180, 0.22, 'sine', 0.03, 520)
  }

  private playLeak() {
    this.tone(150, 0.28, 'sawtooth', 0.032, 62)
  }

  private playClear() {
    const notes = [523, 659, 784, 1046]
    notes.forEach((note, index) => {
      this.after(index * 85, () => this.tone(note, 0.2, 'triangle', 0.026))
    })
  }

  private playFail() {
    this.tone(180, 0.5, 'sine', 0.035, 58)
  }
}

const INITIAL_STATS: PipeStats = {
  level: 0,
  phase: 'build',
  timeLeftMs: LEVELS[0].seconds * 1000,
  runs: 0,
  leaks: 1,
  status: 'Connect the line.',
  levelStars: 0,
  runStars: 0,
  paletteShape: 'elbow',
  paletteRot: 1,
  paletteLabel: SHAPE_META.elbow.label,
}

const STORAGE_KEY = 'skillforge.ml-flow-pipe.v1'

function readBest(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return [0, 0, 0]
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return [0, 0, 0]
    return [0, 1, 2].map((index) => {
      const value = parsed[index]
      return typeof value === 'number' ? clamp(Math.round(value), 0, 3) : 0
    })
  } catch {
    return [0, 0, 0]
  }
}

export default function MLFlowPipe() {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const apiRef = useRef<PipeApi | null>(null)
  const mutedRef = useRef(false)
  const [stats, setStats] = useState<PipeStats>(INITIAL_STATS)
  const [muted, setMuted] = useState(false)
  const [best, setBest] = useState<number[]>(readBest)

  useEffect(() => {
    if (!host.current) return
    let cancelled = false
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const scene = new MFlowScene({
      onStats: (next) => {
        if (!cancelled) setStats(next)
      },
      onBest: (level, stars) => {
        if (cancelled) return
        setBest((current) => {
          if (current[level] >= stars) return current
          const next = [...current]
          next[level] = stars
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
          } catch {
            // storage is optional
          }
          return next
        })
      },
      reducedMotion,
    })
    scene.setMuted(mutedRef.current)
    apiRef.current = {
      primary: () => scene.primary(),
      rotate: () => scene.rotateSelected(),
      setMuted: (value) => scene.setMuted(value),
    }
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: VIEW_W,
      height: VIEW_H,
      backgroundColor: '#071318',
      banner: false,
      audio: { noAudio: true },
      scene,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true },
    })
    game.canvas?.setAttribute('aria-hidden', 'true')
    game.canvas?.setAttribute('tabindex', '-1')
    return () => {
      cancelled = true
      game.destroy(true)
      apiRef.current = null
    }
  }, [])

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    apiRef.current?.setMuted(next)
  }

  function focusStage() {
    stage.current?.focus({ preventScroll: true })
  }

  function primary() {
    apiRef.current?.primary()
    focusStage()
  }

  function rotate() {
    apiRef.current?.rotate()
    focusStage()
  }

  const level = LEVELS[stats.level] ?? LEVELS[0]
  const primaryLabel =
    stats.phase === 'build'
      ? 'Run flow'
      : stats.phase === 'running'
        ? 'Running…'
        : stats.phase === 'resolved'
          ? 'Next line'
          : stats.phase === 'failed'
            ? 'Retry line'
            : 'Run again'

  const announcement =
    stats.phase === 'build'
      ? `Line ${stats.level + 1}, ${level.name}. ${stats.leaks} ${stats.leaks === 1 ? 'leak' : 'leaks'}. ${stats.status}`
      : stats.phase === 'running'
        ? 'Flow running.'
        : stats.phase === 'resolved'
          ? `Line clean. ${stats.levelStars} stars.`
          : stats.phase === 'failed'
            ? 'Time out. Press Retry line.'
            : `Run clear. ${stats.runStars} of 9 stars.`

  return (
    <main className="mlp-shell">
      <header className="mlp-head">
        <div className="mlp-brand">
          <a className="mlp-back" href="#/" aria-label="Back to SkillForge">
            <span aria-hidden="true">←</span>
          </a>
          <div className="mlp-brand-text">
            <h1 className="mlp-wordmark">ML FLOW</h1>
            <span className="mlp-sub">3 · 60s</span>
          </div>
        </div>
        <div className="mlp-head-right">
          <div className="mlp-dots" role="group" aria-label="Lines">
            {LEVELS.map((entry, index) => {
              const state =
                index === stats.level
                  ? 'current'
                  : best[index] > 0
                    ? 'done'
                    : index < stats.level
                      ? 'seen'
                      : 'idle'
              return (
                <span key={entry.id} className={`mlp-dot is-${state}`}>
                  <span className="mlp-sr">
                    {`Line ${entry.code}: ${entry.name}; ${best[index]} of 3 stars`}
                  </span>
                </span>
              )
            })}
          </div>
          <button
            type="button"
            className="mlp-sound"
            onClick={toggleMute}
            aria-pressed={!muted}
            aria-label={muted ? 'SND OFF, sound is off' : 'SND ON, sound is on'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      <div className="mlp-main">
        <section className="mlp-stage-wrap" aria-label="ML Flow pipeline">
          <div
            ref={stage}
            className="mlp-stage"
            tabIndex={0}
            role="application"
            aria-label="Pipeline board"
            aria-describedby="mlp-help"
            onPointerDown={() => stage.current?.focus({ preventScroll: true })}
          >
            <div ref={host} className="mlp-canvas" />
          </div>

          <div className="mlp-console">
            <div className="mlp-readout">
              <span className="mlp-readout-label">
                LINE {level.code}
              </span>
              <div className="mlp-readout-row">
                <strong>{formatClock(stats.timeLeftMs)}</strong>
                <span>{stats.leaks} ⚠</span>
                <span className="mlp-part">{stats.paletteLabel} · {stats.paletteRot}</span>
              </div>
              <span className="mlp-readout-status" aria-hidden="true">
                {stats.phase === 'running'
                  ? 'FLOW'
                  : stats.phase === 'resolved'
                    ? 'CLEAN'
                    : stats.phase === 'failed'
                      ? 'TIME'
                      : stats.phase === 'complete'
                        ? 'DONE'
                        : stats.status}
              </span>
            </div>

            <button
              type="button"
              className="mlp-run"
              onClick={primary}
              disabled={stats.phase === 'running'}
              aria-keyshortcuts="F"
              aria-label={primaryLabel}
            >
              {stats.phase === 'build'
                ? '▶'
                : stats.phase === 'running'
                  ? '…'
                  : stats.phase === 'resolved'
                    ? '→'
                    : '↻'}
            </button>
            <button
              type="button"
              className="mlp-tool"
              onClick={rotate}
              disabled={stats.phase !== 'build'}
              aria-keyshortcuts="R"
              aria-label={`Rotate selected part: ${stats.paletteLabel}, rotation ${stats.paletteRot} of 4`}
            >
              ↻
            </button>
          </div>
        </section>
      </div>

      <p id="mlp-help" className="mlp-sr">
        Connect DATA to METRIC through FEATURES and MODEL. Click a bend to rotate it. Pick a
        part with 1, 2 or 3, or drag it from the parts tray. Arrow keys move the cursor,
        Space places the selected part, and F runs the flow. R rotates the bend under the
        cursor, or the selected part when the cursor is on a gap or red leak. Replace every
        glowing red leak pipe before running. You have 60 seconds per line.
      </p>
      <p className="mlp-live" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      <footer className="mlp-foot" aria-hidden="true" />
    </main>
  )
}

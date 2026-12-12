/**
 * Crisis Bridge — Phaser 4 incident-room prototype.
 *
 * The canvas owns the service map, waves, particles and the physical bridge
 * deck. React owns the shell, role dossiers, the shared bridge drop zone and
 * the accessible controls. Pure rules live in `crisis-bridge-game.ts`.
 *
 * Deliberately not routed yet: this is the vertical slice for the restructure.
 */
import { useEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import Phaser from 'phaser'
import './crisis-bridge-game.css'
import {
  ARCADE_LEVELS,
  FAIL_COPY,
  KIND_LABEL,
  LEVEL_SECONDS,
  MINUTE_BUDGET,
  ROLE_INFO,
  ROLE_ORDER,
  advanceMinute as advanceMinuteRule,
  bridgeCount,
  clockAt,
  createRun,
  deliverFact as deliverFactRule,
  factById,
  factsForRole,
  healthPercent,
  isFactUnlocked,
  readyOfRole,
  startRun,
  tickRun,
  waitingSlots,
} from './crisis-bridge-game'
import type {
  ProtoLevel,
  RunState,
  ServiceNode,
} from './crisis-bridge-game'
import type { RoleId } from '../games/crisis-bridge/types'

type SoundName = 'start' | 'tap' | 'pulse' | 'bridge' | 'wrong' | 'win' | 'lose' | 'tick'

type SceneCallbacks = {
  onState: (state: RunState) => void
  onSound: (name: SoundName) => void
  reducedMotion: boolean
}

const C = {
  bg: 0x061216,
  map: 0x081a1e,
  mapSoft: 0x0a2025,
  line: 0x17373b,
  grid: 0x1a3b3e,
  paper: 0xf4f0e7,
  ink: 0x10191b,
  muted: 0x8fa6a1,
  dim: 0x5d7774,
  teal: 0x6fd2c1,
  gold: 0xe0b060,
  coral: 0xe8795e,
  red: 0xc24a36,
  green: 0x8cc8a0,
} as const

const SERIF = 'Georgia, "Times New Roman", serif'
const MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace'
const SANS = '"IBM Plex Sans", "Segoe UI", Arial, sans-serif'
const BEST_KEY = 'skillforge.crisis-bridge.arcade.v1'

const NODE_FRACTIONS: Array<{ x: number; y: number }> = [
  { x: 0.13, y: 0.4 },
  { x: 0.33, y: 0.15 },
  { x: 0.34, y: 0.7 },
  { x: 0.6, y: 0.27 },
  { x: 0.61, y: 0.73 },
  { x: 0.86, y: 0.47 },
]

type Point = { x: number; y: number }

type Layout = {
  w: number
  h: number
  small: boolean
  pad: number
  mapLeft: number
  mapTop: number
  mapW: number
  mapH: number
  mapRight: number
  mapBottom: number
  deckY: number
  deckH: number
  deckLine: number
  lampY: number
  cableY: number
  x0: number
  x1: number
  nodeR: number
  pos: Point[]
  lampX: number[]
}

type NodeView = {
  index: number
  container: Phaser.GameObjects.Container
  plate: Phaser.GameObjects.Graphics
  icon: Phaser.GameObjects.Graphics
  label: Phaser.GameObjects.Text
  caption: Phaser.GameObjects.Text
  hp: Phaser.GameObjects.Graphics
  x: number
  y: number
  r: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function cssColor(value: number, alpha = 1): string {
  const hex = value.toString(16).padStart(6, '0')
  if (alpha >= 1) return `#${hex}`
  return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${alpha})`
}

function textStyle(
  size: number,
  color: string,
  family: 'mono' | 'serif' | 'sans' = 'mono',
  weight: 'normal' | 'bold' = 'normal',
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: family === 'serif' ? SERIF : family === 'sans' ? SANS : MONO,
    fontSize: `${size}px`,
    color,
    fontStyle: weight,
  }
}

function hexPoint(cx: number, cy: number, radius: number, index: number): Point {
  const angle = -Math.PI / 2 + (index * Math.PI) / 3
  return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius }
}

function traceHex(g: Phaser.GameObjects.Graphics, radius: number): void {
  for (let index = 0; index < 6; index += 1) {
    const point = hexPoint(0, 0, radius, index)
    if (index === 0) g.moveTo(point.x, point.y)
    else g.lineTo(point.x, point.y)
  }
  g.closePath()
}

function drawServiceGlyph(
  g: Phaser.GameObjects.Graphics,
  index: number,
  color: number,
): void {
  g.lineStyle(1.6, color, 0.95)
  switch (index) {
    case 0:
      for (let row = -1; row <= 1; row += 1) {
        g.strokeRoundedRect(-8, -7 + row * 5, 16, 4, 1.5)
        g.fillStyle(color, 0.9)
        g.fillCircle(-6, -5 + row * 5, 0.9)
      }
      break
    case 1:
      g.fillStyle(color, 0.9)
      g.fillCircle(-8, 0, 2.1)
      g.fillCircle(-1, 0, 2.1)
      g.fillCircle(6, 0, 2.1)
      g.lineStyle(1.4, color, 0.5)
      g.lineBetween(-5, 6, 9, 6)
      g.lineBetween(6, 3.5, 9, 6)
      g.lineBetween(6, 8.5, 9, 6)
      break
    case 2:
      g.strokeRoundedRect(-9, -6, 18, 12, 2)
      g.lineBetween(-5, 0, 5, 0)
      g.lineBetween(-5, 0, -2, -3)
      g.lineBetween(-5, 0, -2, 3)
      g.lineBetween(5, 0, 2, -3)
      g.lineBetween(5, 0, 2, 3)
      break
    case 3:
      g.strokeRoundedRect(-9, -7, 18, 14, 2)
      g.lineBetween(-4, 3, -1, -1)
      g.lineBetween(-1, -1, 2, 1)
      g.lineBetween(2, 1, 6, -4)
      g.fillStyle(color, 0.8)
      g.fillCircle(6, -4, 1.2)
      break
    case 4:
      g.strokeRoundedRect(-9, -7, 18, 12, 5)
      g.lineBetween(-1, 5, -4, 9)
      g.lineBetween(-1, 5, 4, 5)
      g.fillStyle(color, 0.8)
      g.fillCircle(-4, -1, 1)
      g.fillCircle(0, -1, 1)
      g.fillCircle(4, -1, 1)
      break
    case 5:
      g.strokeCircle(0, 1, 7)
      g.beginPath()
      g.arc(0, 1, 11, Math.PI * 1.15, Math.PI * 1.85, false)
      g.strokePath()
      g.fillStyle(color, 0.8)
      g.fillCircle(0, 1, 1.5)
      break
    default:
      g.strokeCircle(0, 0, 8)
      break
  }
}

function drawDashedLine(
  g: Phaser.GameObjects.Graphics,
  a: Point,
  b: Point,
  color: number,
  alpha: number,
  width = 1,
): void {
  const distance = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
  if (distance <= 0) return
  const dx = (b.x - a.x) / distance
  const dy = (b.y - a.y) / distance
  const dash = 4
  const gap = 5
  g.lineStyle(width, color, alpha)
  let offset = 0
  while (offset < distance) {
    const end = Math.min(offset + dash, distance)
    g.lineBetween(
      a.x + dx * offset,
      a.y + dy * offset,
      a.x + dx * end,
      a.y + dy * end,
    )
    offset += dash + gap
  }
}

function quadratic(a: Point, b: Point, c: Point, t: number): Point {
  const inverse = 1 - t
  return {
    x: inverse * inverse * a.x + 2 * inverse * t * b.x + t * t * c.x,
    y: inverse * inverse * a.y + 2 * inverse * t * b.y + t * t * c.y,
  }
}

class CrisisBridgeScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reduced: boolean
  private level: ProtoLevel
  private run: RunState
  private L!: Layout
  private hpShown: number[] = []
  private nodeViews: NodeView[] = []
  private lampLabels: Phaser.GameObjects.Text[] = []
  private toastTimer?: Phaser.Time.TimerEvent

  private backdrop!: Phaser.GameObjects.Graphics
  private edgeGfx!: Phaser.GameObjects.Graphics
  private bridgeGfx!: Phaser.GameObjects.Graphics
  private sourceHalo?: Phaser.GameObjects.Arc
  private statusText!: Phaser.GameObjects.Text
  private bridgeCountText!: Phaser.GameObjects.Text
  private toast!: Phaser.GameObjects.Text

  constructor(levelIndex: number, callbacks: SceneCallbacks) {
    super('crisis-bridge-arcade')
    this.callbacks = callbacks
    this.reduced = callbacks.reducedMotion
    const level = ARCADE_LEVELS[levelIndex] ?? ARCADE_LEVELS[0]
    this.level = level
    this.run = createRun(level)
  }

  create(): void {
    this.cameras.main.setBackgroundColor(C.bg)
    this.scale.on('resize', this.onResize, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.rebuild()
    this.report()
  }

  begin(): void {
    if (this.run.phase !== 'brief') return
    this.run = startRun(this.run)
    this.hpShown = this.run.nodes.slice()
    this.callbacks.onSound('start')
    this.showToast(this.run.notice)
    this.paintState()
    this.report()
  }

  advanceMinute(): void {
    if (this.run.phase !== 'playing') return
    const before = this.run
    const result = advanceMinuteRule(this.level, before)
    this.run = result.run
    if (this.run.phase === 'won' || this.run.phase === 'lost') {
      this.hpShown = this.run.nodes.slice()
    }
    const dropped = this.run.nodes.map((health, index) => before.nodes[index] - health)
    if (this.run.minutes > before.minutes || dropped.some((value) => value > 0.5)) {
      this.fxPulse(dropped)
    }
    if (result.withheld > 0) this.fxBridgeStrain()
    if (this.run.phase === 'lost') {
      this.fxLose()
      this.callbacks.onSound('lose')
    } else {
      this.callbacks.onSound('pulse')
    }
    this.showToast(this.run.notice)
    this.paintState()
    this.report()
  }

  deliverFact(factId: string): void {
    if (this.run.phase !== 'playing') return
    const before = this.run
    const result = deliverFactRule(this.level, before, factId)
    this.run = result.run
    if (
      result.outcome === 'filled' ||
      result.outcome === 'won'
    ) {
      if (result.slotIndex !== null && result.targetNode !== null) {
        this.fxHeal(result.slotIndex, result.targetNode)
      }
      this.showToast(this.run.notice)
      if (result.outcome === 'won') {
        this.hpShown = this.run.nodes.slice()
        this.fxWin()
        this.callbacks.onSound('win')
      } else {
        this.callbacks.onSound('bridge')
      }
    } else if (result.outcome === 'wrong') {
      const dropped = this.run.nodes.map((health, index) => before.nodes[index] - health)
      if (result.delayed && dropped.some((value) => value > 0.5)) this.fxPulse(dropped)
      this.fxWrong()
      this.showToast(this.run.notice)
      if (this.run.phase === 'lost') {
        this.hpShown = this.run.nodes.slice()
        this.fxLose()
        this.callbacks.onSound('lose')
      } else {
        this.callbacks.onSound('wrong')
      }
    } else if (
      result.outcome === 'redundant' ||
      result.outcome === 'locked'
    ) {
      this.callbacks.onSound('tap')
      this.showToast(this.run.notice)
    }
    this.paintState()
    this.report()
  }

  update(_time: number, delta: number): void {
    if (this.run.phase !== 'playing') return
    const previousSecond = Math.ceil(this.run.timeLeftMs / 1000)
    const capped = Math.min(delta, 100)
    this.run = tickRun(this.run, capped)
    const currentSecond = Math.ceil(this.run.timeLeftMs / 1000)

    if (this.run.phase === 'lost') {
      this.hpShown = this.run.nodes.slice()
      this.fxLose()
      this.callbacks.onSound('lose')
      this.showToast(this.run.notice)
      this.paintState()
      this.report()
      return
    }

    if (currentSecond !== previousSecond) {
      if (currentSecond > 0 && currentSecond <= 10 && currentSecond % 5 === 0) {
        this.callbacks.onSound('tick')
      }
      this.report()
    }

    const interpolation = 1 - Math.exp(-capped / 170)
    let moved = false
    this.hpShown.forEach((shown, index) => {
      const target = this.run.nodes[index]
      const diff = target - shown
      if (Math.abs(diff) > 0.15) {
        this.hpShown[index] = shown + diff * interpolation
        moved = true
      } else if (shown !== target) {
        this.hpShown[index] = target
        moved = true
      }
    })
    if (moved) this.paintNodes()
  }

  private onResize = (): void => {
    this.rebuild()
  }

  private onShutdown(): void {
    this.scale.off('resize', this.onResize, this)
    this.tweens.killAll()
    this.toastTimer?.remove(false)
    this.toastTimer = undefined
  }

  private layout(): Layout {
    const w = Math.max(320, Math.round(this.scale.width || 720))
    const h = Math.max(300, Math.round(this.scale.height || 470))
    const small = w < 520 || h < 370
    const pad = small ? 10 : 18
    const deckH = small ? 48 : 62
    const deckY = h - deckH
    const mapLeft = pad
    const mapTop = 8
    const mapW = Math.max(280, w - pad * 2)
    const mapRight = mapLeft + mapW
    const mapBottom = deckY - (small ? 6 : 10)
    const mapH = Math.max(220, mapBottom - mapTop)
    const nodeR = clamp(Math.min(mapW / 11.6, mapH / 6), small ? 17 : 21, 34)
    const pos = NODE_FRACTIONS.map((fraction) => ({
      x: mapLeft + 8 + fraction.x * (mapW - 16),
      y: mapTop + 18 + fraction.y * (mapH - 40),
    }))
    const x0 = mapLeft + mapW * 0.24
    const x1 = mapLeft + mapW * 0.76
    const deckLine = deckY + deckH * 0.7
    const lampY = deckLine - (small ? 9 : 12)
    const cableY = deckY + deckH * 0.36
    return {
      w,
      h,
      small,
      pad,
      mapLeft,
      mapTop,
      mapW,
      mapH,
      mapRight,
      mapBottom,
      deckY,
      deckH,
      deckLine,
      lampY,
      cableY,
      x0,
      x1,
      nodeR,
      pos,
      lampX: [x0 + (x1 - x0) / 6, (x0 + x1) / 2, x0 + (x1 - x0) * (5 / 6)],
    }
  }

  private rebuild(): void {
    this.tweens.killAll()
    this.toastTimer?.remove(false)
    this.toastTimer = undefined
    this.nodeViews = []
    this.lampLabels = []
    this.sourceHalo = undefined
    this.children.removeAll(true)
    this.L = this.layout()
    this.hpShown =
      this.hpShown.length === this.run.nodes.length
        ? this.hpShown
        : this.run.nodes.slice()

    this.drawBackdrop()
    this.edgeGfx = this.add.graphics().setDepth(2)
    this.addNodes()
    this.addBridge()
    this.addToast()
    this.paintState()
  }

  private drawBackdrop(): void {
    const L = this.L
    this.backdrop = this.add.graphics().setDepth(0)
    this.backdrop.fillStyle(C.bg, 1)
    this.backdrop.fillRect(0, 0, L.w, L.h)

    this.backdrop.fillStyle(0x0b2b2e, 0.32)
    this.backdrop.fillCircle(L.mapLeft + L.mapW * 0.24, L.mapTop + L.mapH * 0.3, L.mapW * 0.46)
    this.backdrop.fillStyle(0x25140f, 0.28)
    this.backdrop.fillCircle(L.mapLeft + L.mapW * 0.79, L.mapTop + L.mapH * 0.6, L.mapW * 0.34)

    this.backdrop.fillStyle(C.map, 1)
    this.backdrop.fillRoundedRect(L.mapLeft, L.mapTop, L.mapW, L.mapH, 12)
    this.backdrop.lineStyle(1, C.line, 0.9)
    this.backdrop.strokeRoundedRect(L.mapLeft, L.mapTop, L.mapW, L.mapH, 12)

    const grid = L.small ? 24 : 34
    this.backdrop.lineStyle(1, C.grid, 0.24)
    for (let x = L.mapLeft + grid; x < L.mapRight; x += grid) {
      this.backdrop.lineBetween(x, L.mapTop + 8, x, L.mapBottom - 8)
    }
    for (let y = L.mapTop + grid; y < L.mapBottom; y += grid) {
      this.backdrop.lineBetween(L.mapLeft + 8, y, L.mapRight - 8, y)
    }

    this.backdrop.lineStyle(1, C.teal, 0.15)
    const inset = 7
    this.backdrop.lineBetween(L.mapLeft + 8, L.mapTop + 24, L.mapLeft + 8, L.mapTop + 12)
    this.backdrop.lineBetween(L.mapLeft + 8, L.mapTop + 12, L.mapLeft + 22, L.mapTop + 12)
    this.backdrop.lineBetween(L.mapRight - 8, L.mapBottom - 24, L.mapRight - 8, L.mapBottom - 12)
    this.backdrop.lineBetween(L.mapRight - 8, L.mapBottom - 12, L.mapRight - 22, L.mapBottom - 12)
    this.backdrop.lineStyle(1, C.teal, 0.08)
    this.backdrop.strokeRoundedRect(
      L.mapLeft + inset,
      L.mapTop + inset,
      L.mapW - inset * 2,
      L.mapH - inset * 2,
      8,
    )

    this.add
      .text(L.mapLeft + 12, L.mapTop + 11, 'SERVICE TOPOLOGY', textStyle(7, cssColor(C.muted, 0.5)))
      .setDepth(1)
      .setAlpha(0.8)

    this.statusText = this.add
      .text(L.mapRight - 12, L.mapTop + 10, '● LIVE', textStyle(7.5, '#e8795e'))
      .setOrigin(1, 0)
      .setDepth(1)
      .setAlpha(0.82)

    this.add
      .text(
        L.mapLeft + 12,
        L.mapBottom - 18,
        '6 SERVICES · 15 MIN',
        textStyle(6.5, cssColor(C.muted, 0.34)),
      )
      .setDepth(1)
  }

  private addNodes(): void {
    const L = this.L
    this.nodeViews = []
    if (this.sourceHalo) this.sourceHalo.destroy()
    const source = L.pos[this.level.source]
    const halo = this.add
      .circle(source.x, source.y, L.nodeR + 8, C.coral, 0)
      .setStrokeStyle(1.4, C.coral, 0.5)
      .setDepth(4)
    this.sourceHalo = halo
    if (!this.reduced) {
      this.tweens.add({
        targets: halo,
        scale: 1.9,
        alpha: 0,
        duration: 1800,
        repeat: -1,
        ease: 'Quad.Out',
      })
    } else {
      halo.setAlpha(0.16)
    }

    this.level.nodes.forEach((node, index) => {
      const point = L.pos[index]
      const r = L.nodeR
      const container = this.add.container(point.x, point.y).setDepth(6)
      const plate = this.add.graphics()
      const icon = this.add.graphics()
      const hp = this.add.graphics()
      const label = this.add
        .text(0, r + (L.small ? 5 : 7), node.label, {
          ...textStyle(L.small ? 8 : 10.5, '#f4f0e7', 'mono', 'bold'),
          align: 'center',
        })
        .setOrigin(0.5, 0)
        .setWordWrapWidth(r * 2.8)
        .setResolution(2)
      const caption = this.add
        .text(0, r + (L.small ? 17 : 20), node.short, textStyle(6.8, cssColor(C.muted, 0.55)))
        .setOrigin(0.5, 0)
        .setVisible(!L.small)
        .setResolution(2)
      container.add([plate, icon, hp, label, caption])
      this.nodeViews.push({
        index,
        container,
        plate,
        icon,
        label,
        caption,
        hp,
        x: point.x,
        y: point.y,
        r,
      })
    })
  }

  private addBridge(): void {
    const L = this.L
    this.bridgeGfx = this.add.graphics().setDepth(3)
    this.add
      .text(L.mapLeft + 12, L.deckY + (L.small ? 4 : 6), 'SHARED BRIDGE', textStyle(6.8, cssColor(C.muted, 0.5)))
      .setDepth(7)
    this.bridgeCountText = this.add
      .text(L.mapRight - 12, L.deckY + (L.small ? 3 : 5), '0 / 3', textStyle(8.5, '#f4f0e7', 'mono', 'bold'))
      .setOrigin(1, 0)
      .setDepth(7)
    this.lampLabels = this.level.slots.map((_, index) =>
      this.add
        .text(L.lampX[index], L.lampY, String(index + 1), textStyle(L.small ? 6 : 7, '#5d7774', 'mono', 'bold'))
        .setOrigin(0.5)
        .setDepth(8),
    )
  }

  private addToast(): void {
    const L = this.L
    this.toast = this.add
      .text(L.w / 2, L.mapTop + 18, '', {
        ...textStyle(L.small ? 8 : 9.2, '#f4f0e7'),
        align: 'center',
        backgroundColor: '#0a1d21',
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5, 0)
      .setWordWrapWidth(L.mapW * 0.72)
      .setDepth(40)
      .setAlpha(0)
      .setResolution(2)
  }

  private paintState(): void {
    this.drawEdges()
    this.paintNodes()
    this.paintBridge()
    this.paintStatus()
  }

  private paintStatus(): void {
    if (!this.statusText) return
    if (this.run.phase === 'won') {
      this.statusText.setText('● CLOSED').setColor('#6fd2c1')
    } else if (this.run.phase === 'lost') {
      this.statusText.setText('● DOWN').setColor('#e8795e')
    } else {
      this.statusText.setText('● LIVE').setColor('#e8795e')
    }
  }

  private drawEdges(): void {
    const g = this.edgeGfx
    if (!g) return
    g.clear()
    const won = this.run.phase === 'won'
    const lost = this.run.phase === 'lost'
    const touched = this.level.nodes.map(
      (node, index) => this.run.nodes[index] < node.startHealth - 0.5,
    )
    for (const [from, to] of [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [4, 5],
    ] as Array<[number, number]>) {
      const a = this.L.pos[from]
      const b = this.L.pos[to]
      const distance = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
      if (distance <= 0) continue
      const ux = (b.x - a.x) / distance
      const uy = (b.y - a.y) / distance
      const gap = this.L.nodeR + 7
      const start = { x: a.x + ux * gap, y: a.y + uy * gap }
      const end = { x: b.x - ux * gap, y: b.y - uy * gap }
      const hot = (touched[from] && touched[to]) || this.run.nodes[from] <= 30 || this.run.nodes[to] <= 30
      const color = won ? C.teal : lost ? C.dim : hot ? C.coral : C.teal
      const alpha = won ? 0.45 : lost ? 0.16 : hot ? 0.4 : 0.13
      g.lineStyle(5, color, alpha * 0.12)
      g.lineBetween(start.x, start.y, end.x, end.y)
      drawDashedLine(g, start, end, color, alpha, hot ? 1.2 : 1)
    }
  }

  private paintNodes(): void {
    if (this.nodeViews.length === 0) return
    const won = this.run.phase === 'won'
    const lost = this.run.phase === 'lost'
    this.nodeViews.forEach((view) => {
      const node: ServiceNode = this.level.nodes[view.index]
      const health = clamp(this.hpShown[view.index] ?? node.startHealth, 0, 100)
      const touched =
        this.run.nodes[view.index] < node.startHealth - 0.5 || this.run.minutes > 0
      const critical = health <= 32
      const source = view.index === this.level.source
      let ring: number = C.teal
      let fill: number = 0x0c2126
      let iconColor: number = C.paper
      if (won) {
        ring = C.teal
        fill = 0x0d2b2c
        iconColor = C.teal
      } else if (lost) {
        ring = C.dim
        fill = 0x1b1110
        iconColor = C.dim
      } else if (critical) {
        ring = C.coral
        fill = 0x2a1210
        iconColor = C.coral
      } else if (touched) {
        ring = C.gold
        fill = 0x1d241f
      }

      const plate = view.plate
      plate.clear()
      plate.lineStyle(1, ring, 0.24)
      plate.strokeCircle(0, 0, view.r + 6)
      if (source && !won) {
        plate.lineStyle(1, C.coral, 0.45)
        plate.strokeCircle(0, 0, view.r + 12)
      }
      plate.fillStyle(fill, 1)
      plate.beginPath()
      traceHex(plate, view.r)
      plate.closePath()
      plate.fillPath()
      plate.lineStyle(1.1, ring, 0.72)
      plate.beginPath()
      traceHex(plate, view.r)
      plate.closePath()
      plate.strokePath()
      plate.lineStyle(1, ring, 0.18)
      plate.lineBetween(-view.r * 0.55, -view.r * 0.52, view.r * 0.55, -view.r * 0.52)

      const icon = view.icon
      icon.clear()
      drawServiceGlyph(icon, view.index, iconColor)

      view.label.setColor(
        won ? '#6fd2c1' : lost ? '#5d7774' : critical ? '#e8795e' : '#f4f0e7',
      )
      view.caption.setColor(cssColor(won ? C.teal : C.muted, won ? 0.55 : 0.5))

      const barW = view.r * 1.8
      const barY = view.r + (this.L.small ? 22 : 32)
      const barColor = health > 65 ? C.green : health > 35 ? C.gold : C.coral
      const hp = view.hp
      hp.clear()
      hp.fillStyle(0x193438, 1)
      hp.fillRoundedRect(-barW / 2, barY, barW, 3, 1.5)
      hp.fillStyle(won ? C.teal : barColor, 1)
      hp.fillRoundedRect(-barW / 2, barY, Math.max(0, (barW * health) / 100), 3, 1.5)
    })
  }

  private paintBridge(): void {
    const L = this.L
    const g = this.bridgeGfx
    if (!g) return
    const filled = this.run.slots.map((slot) => slot !== null)
    const won = this.run.phase === 'won'
    const lost = this.run.phase === 'lost'
    const lit = won ? C.teal : lost ? C.red : C.gold

    g.clear()
    g.fillStyle(0x071417, 1)
    g.fillRect(0, L.deckY, L.w, L.deckH)
    g.lineStyle(1, C.line, 0.8)
    g.lineBetween(0, L.deckY, L.w, L.deckY)

    const cablePoints: Point[] = []
    for (let index = 0; index <= 18; index += 1) {
      const t = index / 18
      cablePoints.push({
        x: lerp(L.x0, L.x1, t),
        y: L.cableY + Math.sin(Math.PI * t) * (L.small ? 5 : 8),
      })
    }
    g.lineStyle(1, C.dim, 0.52)
    g.beginPath()
    cablePoints.forEach((point, index) => {
      if (index === 0) g.moveTo(point.x, point.y)
      else g.lineTo(point.x, point.y)
    })
    g.strokePath()

    g.lineStyle(1, C.dim, 0.26)
    for (let index = 1; index < 16; index += 1) {
      const t = index / 16
      const cable = cablePoints[Math.round(t * 18)]
      const x = lerp(L.x0, L.x1, t)
      g.lineBetween(x, cable.y, x, L.deckLine)
    }

    for (let index = 0; index <= 44; index += 1) {
      const t = index / 44
      const x = lerp(L.x0, L.x1, t)
      const span = Math.min(2, Math.floor(t * 3))
      const segmentLit = filled[span]
      g.lineStyle(1, segmentLit ? lit : C.dim, segmentLit ? 0.58 : 0.16)
      g.lineBetween(x, L.deckLine - 2, x, L.deckLine + 2)
    }
    g.lineStyle(1, lost ? C.red : C.dim, lost ? 0.55 : 0.32)
    g.lineBetween(L.x0, L.deckLine, L.x1, L.deckLine)

    g.lineStyle(1.2, C.dim, 0.55)
    for (const x of [L.x0, L.x1]) {
      g.lineBetween(x, L.cableY - 7, x, L.deckLine + 2)
      g.lineBetween(x - 3, L.cableY - 7, x + 3, L.cableY - 7)
    }

    L.lampX.forEach((x, index) => {
      const segmentLit = filled[index]
      const color = lost ? C.red : segmentLit ? lit : C.dim
      if (segmentLit) {
        g.fillStyle(color, 0.13)
        g.fillCircle(x, L.lampY, (L.small ? 9 : 12) + 4)
      }
      g.lineStyle(1, color, segmentLit ? 0.8 : 0.4)
      g.lineBetween(x, L.deckLine, x, L.lampY + (L.small ? 5 : 7))
      g.fillStyle(segmentLit ? color : 0x071417, 1)
      g.fillCircle(x, L.lampY, L.small ? 6 : 7.5)
      g.lineStyle(1, segmentLit ? C.paper : C.dim, segmentLit ? 0.55 : 0.55)
      g.strokeCircle(x, L.lampY, L.small ? 6 : 7.5)
    })

    if (won) {
      g.lineStyle(2, C.teal, 0.5)
      g.lineBetween(L.x0, L.deckLine, L.x1, L.deckLine)
    }
    if (lost) {
      const mid = (L.x0 + L.x1) / 2
      g.lineStyle(1.4, C.coral, 0.85)
      g.beginPath()
      g.moveTo(mid - 26, L.deckLine - 8)
      g.lineTo(mid - 10, L.deckLine + 1)
      g.lineTo(mid + 2, L.deckLine - 5)
      g.lineTo(mid + 12, L.deckLine + 4)
      g.lineTo(mid + 28, L.deckLine - 2)
      g.strokePath()
    }

    this.bridgeCountText
      .setText(`${filled.filter(Boolean).length} / 3`)
      .setColor(won ? '#6fd2c1' : lost ? '#e8795e' : '#f4f0e7')
    this.lampLabels.forEach((label, index) => {
      label.setColor(filled[index] ? '#08171a' : lost ? '#e8795e' : '#5d7774')
    })
  }

  private showToast(text: string): void {
    if (!this.toast || !text) return
    this.toast.setText(text).setAlpha(1)
    this.tweens.killTweensOf(this.toast)
    this.toastTimer?.remove(false)
    this.toastTimer = this.time.delayedCall(this.reduced ? 1100 : 2100, () => {
      if (!this.toast) return
      this.tweens.add({
        targets: this.toast,
        alpha: 0,
        duration: this.reduced ? 0 : 240,
      })
    })
  }

  private ripple(
    x: number,
    y: number,
    color: number,
    from: number,
    to: number,
    duration: number,
  ): void {
    if (this.reduced) return
    const ring = this.add
      .circle(x, y, from, color, 0)
      .setStrokeStyle(1.5, color, 0.82)
      .setDepth(22)
    this.tweens.add({
      targets: ring,
      scale: to / Math.max(1, from),
      alpha: 0,
      duration,
      ease: 'Quad.Out',
      onComplete: () => ring.destroy(),
    })
  }

  private particles(x: number, y: number, color: number, count: number, rise = false): void {
    if (this.reduced) return
    for (let index = 0; index < count; index += 1) {
      const angle = Phaser.Math.FloatBetween(-Math.PI, 0) + (rise ? 0 : Math.PI)
      const distance = Phaser.Math.Between(18, 58)
      const dot = this.add
        .rectangle(
          x,
          y,
          Phaser.Math.Between(2, 4),
          Phaser.Math.Between(2, 4),
          color,
          0.82,
        )
        .setDepth(23)
      this.tweens.add({
        targets: dot,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance + (rise ? -16 : 10),
        alpha: 0,
        duration: Phaser.Math.Between(320, 680),
        ease: 'Quad.Out',
        onComplete: () => dot.destroy(),
      })
    }
  }

  private fxPulse(dropped: number[]): void {
    if (this.reduced) {
      this.paintNodes()
      return
    }
    const L = this.L
    const source = L.pos[this.level.source]
    const ring = this.add
      .circle(source.x, source.y, L.nodeR, C.coral, 0)
      .setStrokeStyle(2, C.coral, 0.85)
      .setDepth(22)
    this.tweens.add({
      targets: ring,
      scale: 4.2,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.Out',
      onComplete: () => ring.destroy(),
    })

    const scan = this.add
      .rectangle(L.mapLeft, L.mapTop, 2, L.mapH, C.coral, 0.32)
      .setOrigin(0, 0)
      .setDepth(18)
    this.tweens.add({
      targets: scan,
      x: L.mapRight,
      alpha: 0,
      duration: 440,
      ease: 'Sine.InOut',
      onComplete: () => scan.destroy(),
    })

    const heaviest = Math.max(0, ...dropped)
    if (heaviest > 0) {
      const damage = this.add
        .text(source.x, source.y - L.nodeR - 18, `−${Math.round(heaviest)}`, textStyle(10, '#e8795e', 'mono', 'bold'))
        .setOrigin(0.5)
        .setDepth(30)
        .setResolution(2)
      this.tweens.add({
        targets: damage,
        y: damage.y - 16,
        alpha: 0,
        duration: 700,
        ease: 'Quad.Out',
        onComplete: () => damage.destroy(),
      })
    }

    dropped.forEach((value, index) => {
      if (value <= 0.5) return
      const point = L.pos[index]
      this.ripple(point.x, point.y, C.coral, L.nodeR * 0.55, L.nodeR * 2.2, 480)
      this.particles(point.x, point.y, C.coral, 4)
    })
    this.cameras.main.shake(150, 0.0035)
  }

  private fxHeal(slotIndex: number, nodeIndex: number): void {
    const L = this.L
    const start = { x: L.lampX[clamp(slotIndex, 0, 2)], y: L.lampY }
    const end = L.pos[nodeIndex]
    const control = {
      x: (start.x + end.x) / 2,
      y: Math.min(start.y, end.y) - (L.small ? 34 : 54),
    }
    if (this.reduced) {
      this.ripple(end.x, end.y, C.teal, L.nodeR * 0.55, L.nodeR * 2.2, 420)
      return
    }
    const trail = this.add.graphics().setDepth(24)
    const dot = this.add.circle(start.x, start.y, 3, C.teal, 1).setDepth(25)
    const proxy = { t: 0 }
    this.tweens.add({
      targets: proxy,
      t: 1,
      duration: 430,
      ease: 'Sine.InOut',
      onUpdate: () => {
        trail.clear()
        trail.lineStyle(1.4, C.teal, 0.3)
        trail.beginPath()
        for (let step = 0; step <= 12; step += 1) {
          const point = quadratic(start, control, end, (proxy.t * step) / 12)
          if (step === 0) trail.moveTo(point.x, point.y)
          else trail.lineTo(point.x, point.y)
        }
        trail.strokePath()
        const head = quadratic(start, control, end, proxy.t)
        dot.setPosition(head.x, head.y)
      },
      onComplete: () => {
        dot.destroy()
        this.ripple(end.x, end.y, C.teal, L.nodeR * 0.55, L.nodeR * 2.5, 430)
        this.particles(end.x, end.y, C.teal, 6, true)
        this.tweens.add({
          targets: trail,
          alpha: 0,
          duration: 260,
          onComplete: () => trail.destroy(),
        })
      },
    })
  }

  private fxWrong(): void {
    const L = this.L
    const midX = (L.x0 + L.x1) / 2
    this.ripple(L.pos[this.level.source].x, L.pos[this.level.source].y, C.coral, L.nodeR * 0.5, L.nodeR * 2.4, 420)
    this.ripple(L.pos[this.level.support].x, L.pos[this.level.support].y, C.coral, L.nodeR * 0.5, L.nodeR * 2.2, 460)
    if (this.reduced) return

    const cross = this.add
      .text(midX, L.deckLine - 16, '×', textStyle(L.small ? 22 : 28, '#e8795e', 'serif', 'bold'))
      .setOrigin(0.5)
      .setDepth(30)
    this.tweens.add({
      targets: cross,
      y: cross.y - 12,
      alpha: 0,
      duration: 620,
      ease: 'Quad.Out',
      onComplete: () => cross.destroy(),
    })
    this.cameras.main.shake(220, 0.005)
  }

  private fxBridgeStrain(): void {
    if (this.reduced) return
    const L = this.L
    const mid = (L.x0 + L.x1) / 2
    const crack = this.add.graphics().setDepth(19)
    crack.lineStyle(1.4, C.coral, 0.8)
    crack.beginPath()
    crack.moveTo(mid - 34, L.deckLine - 4)
    crack.lineTo(mid - 12, L.deckLine + 2)
    crack.lineTo(mid + 3, L.deckLine - 4)
    crack.lineTo(mid + 22, L.deckLine + 3)
    crack.strokePath()
    this.tweens.add({
      targets: crack,
      alpha: 0,
      duration: 680,
      ease: 'Quad.Out',
      onComplete: () => crack.destroy(),
    })
  }

  private fxWin(): void {
    const L = this.L
    this.callbacks.onSound('win')
    if (this.reduced) {
      this.nodeViews.forEach((view) => this.ripple(view.x, view.y, C.teal, view.r * 0.6, view.r * 2, 420))
      return
    }
    this.cameras.main.flash(220, 54, 144, 130, false)
    this.nodeViews.forEach((view, index) => {
      this.time.delayedCall(index * 45, () => {
        this.ripple(view.x, view.y, C.teal, view.r * 0.6, view.r * 2.6, 560)
        this.particles(view.x, view.y, C.teal, 5, true)
      })
    })
    const colors = [C.teal, C.gold, C.paper]
    for (let index = 0; index < 22; index += 1) {
      const x = L.mapLeft + L.mapW * Phaser.Math.FloatBetween(0.2, 0.8)
      const y = L.mapTop + L.mapH * 0.48
      const chip = this.add
        .rectangle(x, y, Phaser.Math.Between(3, 6), Phaser.Math.Between(2, 4), colors[index % colors.length], 0.9)
        .setDepth(26)
      this.tweens.add({
        targets: chip,
        x: x + Phaser.Math.Between(-90, 90),
        y: y - Phaser.Math.Between(30, 150),
        angle: Phaser.Math.Between(-180, 180),
        alpha: 0,
        duration: Phaser.Math.Between(650, 1200),
        ease: 'Cubic.Out',
        onComplete: () => chip.destroy(),
      })
    }
  }

  private fxLose(): void {
    if (this.reduced) return
    const flash = this.add
      .rectangle(this.L.w / 2, this.L.h / 2, this.L.w, this.L.h, C.red, 0.16)
      .setDepth(35)
    this.tweens.add({
      targets: flash,
      alpha: 0,
      duration: 320,
      onComplete: () => flash.destroy(),
    })
    this.cameras.main.shake(280, 0.006)
  }

  private report(): void {
    this.callbacks.onState({ ...this.run })
  }
}

class SoundKit {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private muted = false

  unlock(): void {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      this.ctx = new Ctor()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 1
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  setMuted(value: boolean): void {
    this.muted = value
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(value ? 0 : 1, this.ctx.currentTime, 0.02)
    }
    if (!value) this.unlock()
  }

  play(name: SoundName): void {
    if (this.muted) return
    this.unlock()
    if (!this.ctx || !this.master) return
    switch (name) {
      case 'start':
        this.tone(330, 0.08, 'triangle', 0.03)
        this.tone(494, 0.12, 'triangle', 0.026, 0.07)
        break
      case 'tap':
        this.tone(640, 0.035, 'sine', 0.022)
        break
      case 'pulse':
        this.tone(92, 0.18, 'sine', 0.04)
        this.tone(170, 0.08, 'square', 0.016, 0.01)
        break
      case 'bridge':
        this.tone(523, 0.07, 'triangle', 0.03)
        this.tone(784, 0.12, 'triangle', 0.025, 0.06)
        break
      case 'wrong':
        this.tone(148, 0.22, 'sawtooth', 0.035, 0, 72)
        break
      case 'win':
        this.tone(523, 0.12, 'sine', 0.035)
        this.tone(659, 0.12, 'sine', 0.033, 0.1)
        this.tone(784, 0.12, 'sine', 0.031, 0.2)
        this.tone(1046, 0.24, 'sine', 0.03, 0.3)
        break
      case 'lose':
        this.tone(190, 0.24, 'triangle', 0.04)
        this.tone(88, 0.4, 'sine', 0.04, 0.14)
        break
      case 'tick':
        this.tone(880, 0.03, 'sine', 0.018)
        break
    }
  }

  dispose(): void {
    if (this.ctx) void this.ctx.close()
    this.ctx = null
    this.master = null
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    slideTo?: number,
  ): void {
    if (!this.ctx || !this.master) return
    const start = this.ctx.currentTime + delay
    const oscillator = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, start)
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(gain)
    gain.connect(this.master)
    oscillator.start(start)
    oscillator.stop(start + duration + 0.03)
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

function readBest(): number[] {
  if (typeof window === 'undefined') return [0, 0, 0]
  try {
    const raw = window.localStorage.getItem(BEST_KEY)
    if (!raw) return [0, 0, 0]
    const parsed = JSON.parse(raw) as { best?: unknown }
    if (!Array.isArray(parsed.best)) return [0, 0, 0]
    const saved = parsed.best as unknown[]
    return Array.from({ length: 3 }, (_, index) => {
      const value = Number(saved[index])
      return Number.isFinite(value) ? clamp(Math.round(value), 0, 3) : 0
    })
  } catch {
    return [0, 0, 0]
  }
}

function writeBest(best: number[]): void {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify({ best }))
  } catch {
    // Local-only prototype; a blocked storage should not break the room.
  }
}

function Stars({ count }: { count: number }) {
  return (
    <div className="cbg-stars" role="img" aria-label={`${count} из 3 звёзд`}>
      {[1, 2, 3].map((value) => (
        <svg
          key={value}
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={value <= count ? 'is-filled' : ''}
        >
          <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
        </svg>
      ))}
    </div>
  )
}

function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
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

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function BridgeMark() {
  return (
    <span className="cbg-mark" aria-hidden="true">
      <i />
      <i />
      <i />
      <b />
    </span>
  )
}

type RoomProps = {
  levelIndex: number
  reducedMotion: boolean
  muted: boolean
  onToggleMute: () => void
  onWin: (levelIndex: number, stars: number) => void
  onNext: () => void
  onRetry: () => void
  onRestart: () => void
}

function Room({
  levelIndex,
  reducedMotion,
  muted,
  onToggleMute,
  onWin,
  onNext,
  onRetry,
  onRestart,
}: RoomProps) {
  const level = ARCADE_LEVELS[levelIndex]
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<CrisisBridgeScene | null>(null)
  const soundRef = useRef<SoundKit | null>(null)
  const briefButtonRef = useRef<HTMLButtonElement>(null)
  const resultButtonRef = useRef<HTMLButtonElement>(null)
  const tabRefs = useRef<Partial<Record<RoleId, HTMLButtonElement | null>>>({})
  const wonRef = useRef(false)

  const [run, setRun] = useState<RunState>(() => createRun(level))
  const [role, setRole] = useState<RoleId>('engineer')
  const [selected, setSelected] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [dragging, setDragging] = useState<string | null>(null)
  const [resultReady, setResultReady] = useState(false)

  const playing = run.phase === 'playing'
  const won = run.phase === 'won'
  const lost = run.phase === 'lost'
  const roomLocked = !playing
  const lastLevel = levelIndex >= ARCADE_LEVELS.length - 1
  const health = healthPercent(run)
  const filled = bridgeCount(run)
  const waiting = waitingSlots(level, run)
  const secondsLeft = Math.max(0, Math.ceil(run.timeLeftMs / 1000))
  const shiftPct = clamp((run.timeLeftMs / (LEVEL_SECONDS * 1000)) * 100, 0, 100)
  const clock = clockAt(level, run.minutes)
  const roleInfo = ROLE_INFO[role]
  const roleFacts = factsForRole(level, role)
  const visibleFacts = roleFacts.filter(
    (fact) => !run.delivered.includes(fact.id) && !run.rejected.includes(fact.id),
  )
  const selectedFact = selected ? factById(level, selected) : undefined
  const selectedAvailable = Boolean(
    selectedFact &&
      !run.delivered.includes(selectedFact.id) &&
      !run.rejected.includes(selectedFact.id) &&
      isFactUnlocked(selectedFact, run.minutes),
  )
  const notice =
    run.notice ||
    (run.phase === 'brief' ? 'Мост пуст.' : 'Тяни факт из роли в мост.')
  const failCopy = run.failReason ? FAIL_COPY[run.failReason] : null
  const showResult = (won || lost) && resultReady
  const mapSummary = level.nodes
    .map((node, index) => `${node.label}: ${Math.round(run.nodes[index] ?? 0)} процентов`)
    .join('. ')

  const roleStyle = { '--cbg-role': roleInfo.accent } as CSSProperties

  useEffect(() => {
    soundRef.current = new SoundKit()
    return () => {
      soundRef.current?.dispose()
      soundRef.current = null
    }
  }, [])

  useEffect(() => {
    soundRef.current?.setMuted(muted)
  }, [muted])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let alive = true
    const scene = new CrisisBridgeScene(levelIndex, {
      onState: (next) => {
        if (alive) setRun(next)
      },
      onSound: (name) => soundRef.current?.play(name),
      reducedMotion,
    })
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host,
      width: Math.max(320, host.clientWidth || 720),
      height: Math.max(300, host.clientHeight || 470),
      backgroundColor: '#061216',
      banner: false,
      audio: { noAudio: true },
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
      },
      render: { antialias: true },
      scene: [scene],
    })
    sceneRef.current = scene
    game.canvas?.setAttribute('aria-hidden', 'true')
    game.canvas?.setAttribute('tabindex', '-1')
    return () => {
      alive = false
      sceneRef.current = null
      game.destroy(true)
    }
  }, [levelIndex, reducedMotion])

  useEffect(() => {
    if (!won && !lost) return
    const timer = window.setTimeout(
      () => setResultReady(true),
      reducedMotion ? 0 : 620,
    )
    return () => window.clearTimeout(timer)
  }, [won, lost, reducedMotion])

  useEffect(() => {
    if (!won || wonRef.current) return
    wonRef.current = true
    onWin(levelIndex, run.stars)
  }, [won, run.stars, levelIndex, onWin])

  useEffect(() => {
    if (!showResult) return
    const timer = window.setTimeout(
      () => resultButtonRef.current?.focus({ preventScroll: true }),
      20,
    )
    return () => window.clearTimeout(timer)
  }, [showResult])

  useEffect(() => {
    const timer = window.setTimeout(
      () => briefButtonRef.current?.focus({ preventScroll: true }),
      80,
    )
    return () => window.clearTimeout(timer)
  }, [])

  function chooseRole(nextRole: RoleId) {
    setRole(nextRole)
    setSelected(null)
    setDragOver(false)
  }

  function enterRoom() {
    soundRef.current?.unlock()
    sceneRef.current?.begin()
    window.setTimeout(
      () => tabRefs.current[role]?.focus({ preventScroll: true }),
      40,
    )
  }

  function nextMinute() {
    if (!playing) return
    soundRef.current?.unlock()
    sceneRef.current?.advanceMinute()
  }

  function bridgeFact(factId: string) {
    if (!playing) return
    soundRef.current?.unlock()
    sceneRef.current?.deliverFact(factId)
    setSelected(null)
    setDragging(null)
    setDragOver(false)
  }

  function retry() {
    soundRef.current?.play('tap')
    onRetry()
  }

  function proceed() {
    soundRef.current?.play('tap')
    if (lastLevel) onRestart()
    else onNext()
  }

  function chooseRoleFromKey(index: number) {
    const nextRole = ROLE_ORDER[index]
    if (!nextRole) return
    chooseRole(nextRole)
    tabRefs.current[nextRole]?.focus({ preventScroll: true })
  }

  function onTabKey(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    let target = -1
    if (event.key === 'ArrowRight') target = (index + 1) % ROLE_ORDER.length
    else if (event.key === 'ArrowLeft') target = (index - 1 + ROLE_ORDER.length) % ROLE_ORDER.length
    else if (event.key === 'Home') target = 0
    else if (event.key === 'End') target = ROLE_ORDER.length - 1
    if (target < 0) return
    event.preventDefault()
    const nextRole = ROLE_ORDER[target]
    chooseRole(nextRole)
    tabRefs.current[nextRole]?.focus()
  }

  function onDrop(event: ReactDragEvent<HTMLElement>) {
    event.preventDefault()
    setDragOver(false)
    const factId = event.dataTransfer.getData('text/plain')
    if (factId) bridgeFact(factId)
  }

  function onDragLeave(event: ReactDragEvent<HTMLElement>) {
    const related = event.relatedTarget as Node | null
    if (!related || !event.currentTarget.contains(related)) setDragOver(false)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'n') {
        event.preventDefault()
        nextMinute()
      } else if (key === 'b') {
        if (!selected || !selectedAvailable || !playing) return
        event.preventDefault()
        bridgeFact(selected)
      } else if (key === 'r') {
        event.preventDefault()
        retry()
      } else if (key === 'm') {
        event.preventDefault()
        onToggleMute()
      } else if (key === '1' || key === '2' || key === '3') {
        event.preventDefault()
        chooseRoleFromKey(Number(key) - 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const rolePending = ROLE_ORDER.map((roleId) => readyOfRole(level, run, roleId).length)
  const lowTime = playing && secondsLeft <= 10
  return (
    <div
      className="cbg-room"
      id="cbg-room"
      data-phase={run.phase}
      aria-describedby="cbg-help"
    >
      <p id="cbg-help" className="cbg-sr">
        Комната инцидента. У трёх ролей разные факты. Переключай роли клавишами 1, 2, 3.
        Выбери факт и нажми B или кнопку «В мост», либо перетащи факт в общий мост.
        Закрой три звена. Клавиша N — следующая минута, R — заново, M — звук.
      </p>

      <header className="cbg-room-head">
        <div className="cbg-room-title">
          <p className="cbg-kicker">
            {level.code} · {level.severity} · {level.service}
          </p>
          <h1>{level.title}</h1>
        </div>
        <div className="cbg-room-meta">
          <div className="cbg-clock">
            <span className="cbg-clock-time">{clock}</span>
            <span className="cbg-clock-min">
              минута {run.minutes} / {MINUTE_BUDGET}
            </span>
          </div>
          <div className="cbg-health" style={{ '--cbg-health': `${health}%` } as CSSProperties}>
            <span className="cbg-health-label">
              СИСТЕМА <b>{health}%</b>
            </span>
            <span
              className="cbg-health-track"
              role="progressbar"
              aria-label="Здоровье системы"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={health}
              aria-valuetext={`${health} процентов`}
            >
              <i
                data-tone={health > 65 ? 'good' : health > 35 ? 'fair' : 'bad'}
              />
            </span>
          </div>
        </div>
      </header>

      <div className="cbg-grid">
        <section
          className="cbg-map-card"
          aria-label={`Карта сервисов: ${level.service}`}
          aria-describedby="cbg-map-summary"
        >
          <div className="cbg-map-top">
            <span>Карта сервисов</span>
            <span className={`cbg-map-bridge ${filled === 3 ? 'is-complete' : ''}`}>
              <i aria-hidden="true" />
              Мост {filled}/3
            </span>
          </div>

          <div ref={hostRef} className="cbg-map-stage" aria-hidden="true" />
          <p className="cbg-sr" id="cbg-map-summary">
            {mapSummary}. Инцидент: {level.service}.
          </p>

          <div className="cbg-map-foot">
            <div
              className={`cbg-shift ${lowTime ? 'is-low' : ''}`}
              role="progressbar"
              aria-label="Время смены"
              aria-valuemin={0}
              aria-valuemax={LEVEL_SECONDS}
              aria-valuenow={secondsLeft}
              aria-valuetext={`${secondsLeft} секунд`}
            >
              <span className="cbg-shift-head">
                <span>СМЕНА</span>
                <b>{secondsLeft}с</b>
              </span>
              <span className="cbg-shift-track">
                <i style={{ width: `${shiftPct}%` }} />
              </span>
            </div>
            <button
              type="button"
              className="cbg-next"
              onClick={nextMinute}
              disabled={!playing}
              aria-label={`Следующая минута. ${
                waiting.length > 0
                  ? `Ждут: ${waiting.length}.`
                  : 'Плюс одна минута.'
              }`}
            >
              <span className="cbg-next-copy">
                <b>Следующая минута</b>
                <small className={waiting.length > 0 ? 'is-warning' : ''}>
                  {waiting.length > 0 ? `Ждут: ${waiting.length}` : '+1 минута'}
                </small>
              </span>
              <kbd>N</kbd>
            </button>
          </div>

          {run.phase === 'brief' && (
            <div className="cbg-overlay">
              <div
                className="cbg-overlay-card"
                role="dialog"
                aria-modal="false"
                aria-labelledby="cbg-brief-title"
              >
                <p className="cbg-kicker cbg-kicker-coral">
                  {level.code} · {level.severity} · {MINUTE_BUDGET} минут
                </p>
                <h2 id="cbg-brief-title">{level.title}</h2>
                <p className="cbg-overlay-copy">{level.brief}</p>
                <p className="cbg-overlay-hint">
                  Перетащи факт в мост. Жми «Следующая минута».
                </p>
                <div className="cbg-overlay-actions">
                  <button
                    ref={briefButtonRef}
                    type="button"
                    className="cbg-primary"
                    onClick={enterRoom}
                  >
                    В комнату
                  </button>
                  <span className="cbg-overlay-meta">3 роли · 3 звена · 60 секунд</span>
                </div>
              </div>
            </div>
          )}

          {showResult && (
            <div className="cbg-overlay">
              <div
                className="cbg-overlay-card cbg-result-card"
                role="dialog"
                aria-modal="false"
                aria-labelledby="cbg-result-title"
                data-tone={won ? 'won' : 'lost'}
              >
                <p className={`cbg-kicker ${won ? 'cbg-kicker-teal' : 'cbg-kicker-coral'}`}>
                  {won ? 'МОСТ ЗАКРЫТ' : (failCopy?.title ?? 'ПРОВАЛ')}
                </p>
                <h2 id="cbg-result-title">
                  {won ? (lastLevel ? 'Смена закрыта' : 'Инцидент снят') : 'Мост не выдержал'}
                </h2>
                {won && <Stars count={run.stars} />}
                <p className="cbg-overlay-copy">
                  {won
                    ? 'Сервисы вернулись в строй. Мост держит.'
                    : (failCopy?.line ?? 'Смена закончилась.')}
                </p>
                <p className="cbg-result-stats">
                  звеньев {filled}/3 · минут {run.minutes} · ошибок {run.wrong}
                </p>
                <div className="cbg-overlay-actions">
                  {won ? (
                    <>
                      <button
                        ref={resultButtonRef}
                        type="button"
                        className="cbg-primary"
                        onClick={proceed}
                      >
                        {lastLevel ? 'С начала' : 'Дальше'}
                      </button>
                      <button type="button" className="cbg-secondary" onClick={retry}>
                        Ещё раз
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        ref={resultButtonRef}
                        type="button"
                        className="cbg-primary"
                        onClick={retry}
                      >
                        Ещё раз
                      </button>
                      {levelIndex > 0 && (
                        <button type="button" className="cbg-secondary" onClick={onRestart}>
                          С начала
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        <aside className={`cbg-side ${roomLocked ? 'is-locked' : ''}`} inert={roomLocked}>
          <section
            className={`cbg-bridge ${dragOver ? 'is-over' : ''} ${dragging ? 'is-target' : ''}`}
            aria-label={`Общий мост. Закрыто ${filled} из 3 звеньев.`}
            onDragEnter={() => setDragOver(true)}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              setDragOver(true)
            }}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            <header className="cbg-panel-head">
              <div>
                <p className="cbg-kicker">Shared bridge</p>
                <h2>Общий мост</h2>
              </div>
              <span className="cbg-bridge-count">
                <b>{filled}</b>/3
              </span>
            </header>

            <div className="cbg-deck" aria-hidden="true">
              {[0, 1, 2].map((index) => (
                <span
                  key={index}
                  className={`cbg-deck-lamp ${run.slots[index] ? 'is-lit' : ''}`}
                >
                  {index + 1}
                </span>
              ))}
            </div>

            <ol className="cbg-spans">
              {level.slots.map((slot, index) => {
                const filledId = run.slots[index]
                const fact = filledId ? factById(level, filledId) : undefined
                return (
                  <li
                    key={slot.id}
                    className={`cbg-span ${fact ? 'is-filled' : ''}`}
                    aria-label={`${slot.question}. ${
                      fact ? `Закрыто: ${fact.title}.` : 'Пусто. Перетащи факт.'
                    }`}
                  >
                    <span className="cbg-span-lamp" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="cbg-span-copy">
                      <span className="cbg-span-q">{slot.question}</span>
                      <span className="cbg-span-a">
                        {fact ? (
                          <>
                            {fact.title}
                            <em>{ROLE_INFO[fact.owner].mark}</em>
                          </>
                        ) : (
                          '—'
                        )}
                      </span>
                    </span>
                    <span className="cbg-span-mark" aria-hidden="true">
                      {fact ? '✓' : '·'}
                    </span>
                  </li>
                )
              })}
            </ol>

            <p className="cbg-notice" role="status" aria-live="polite" aria-atomic="true">
              {notice}
            </p>

            {dragOver && (
              <div className="cbg-drop-veil" aria-hidden="true">
                В мост
              </div>
            )}
          </section>

          <section className="cbg-roles" style={roleStyle}>
            <div className="cbg-role-tabs" role="tablist" aria-label="Роли инцидента">
              {ROLE_ORDER.map((roleId, index) => {
                const info = ROLE_INFO[roleId]
                const active = role === roleId
                return (
                  <button
                    key={roleId}
                    ref={(element) => {
                      tabRefs.current[roleId] = element
                    }}
                    type="button"
                    role="tab"
                    id={`cbg-tab-${roleId}`}
                    aria-selected={active}
                    aria-controls={`cbg-panel-${roleId}`}
                    tabIndex={active ? 0 : -1}
                    className={`cbg-role-tab ${active ? 'is-active' : ''}`}
                    aria-label={`${info.name}. Роль ${info.tab}. Доступных фактов: ${rolePending[index]}.`}
                    onClick={() => chooseRole(roleId)}
                    onKeyDown={(event) => onTabKey(event, index)}
                  >
                    <span className="cbg-tab-mark">{info.tab}</span>
                    <span className="cbg-tab-name">{info.shortName}</span>
                    {rolePending[index] > 0 && (
                      <span className="cbg-tab-dot" aria-hidden="true" />
                    )}
                  </button>
                )
              })}
            </div>

            <div
              className="cbg-role-panel"
              id={`cbg-panel-${role}`}
              role="tabpanel"
              aria-labelledby={`cbg-tab-${role}`}
            >
              <div className="cbg-role-head">
                <span className="cbg-role-chip">{roleInfo.mark}</span>
                <div className="cbg-role-person">
                  <b>{roleInfo.name}</b>
                  <span>{roleInfo.title}</span>
                </div>
                <span className="cbg-role-sees">{level.roles[role].focus}</span>
              </div>

              <ul className="cbg-facts" aria-label={`Факты роли ${roleInfo.shortName}`}>
                {visibleFacts.length === 0 && (
                  <li className="cbg-facts-empty">Роль отдала всё. Проверь другую.</li>
                )}
                {visibleFacts.map((fact) => {
                  const unlocked = isFactUnlocked(fact, run.minutes)
                  if (!unlocked) {
                    return (
                      <li key={fact.id}>
                        <div
                          className="cbg-fact cbg-fact-locked"
                          aria-label={`Закрытый факт. Откроется на ${fact.unlockAt}-й минуте.`}
                        >
                          <span className="cbg-fact-top">
                            <span>ЗАКРЫТО</span>
                            <LockIcon />
                          </span>
                          <strong>Факт роли</strong>
                          <span className="cbg-fact-open">минута {fact.unlockAt}</span>
                        </div>
                      </li>
                    )
                  }
                  return (
                    <li key={fact.id}>
                      <button
                        type="button"
                        draggable
                        className={`cbg-fact ${selected === fact.id ? 'is-selected' : ''} ${
                          dragging === fact.id ? 'is-dragging' : ''
                        }`}
                        data-kind={fact.kind}
                        aria-pressed={selected === fact.id}
                        aria-label={`${fact.title}. ${KIND_LABEL[fact.kind]}. Перетащить в мост.`}
                        onClick={() => setSelected(fact.id)}
                        onDragStart={(event) => {
                          event.dataTransfer.setData('text/plain', fact.id)
                          event.dataTransfer.effectAllowed = 'move'
                          setSelected(fact.id)
                          setDragging(fact.id)
                          setDragOver(false)
                        }}
                        onDragEnd={() => setDragging(null)}
                      >
                        <span className="cbg-fact-top">
                          <span>{KIND_LABEL[fact.kind]}</span>
                          <span className="cbg-fact-owner">{ROLE_INFO[fact.owner].mark}</span>
                        </span>
                        <strong>{fact.title}</strong>
                        <span className="cbg-fact-open">открыт</span>
                      </button>
                    </li>
                  )
                })}
              </ul>

              <div className="cbg-role-foot">
                {run.notice && (
                  <p className="cbg-role-notice" aria-hidden="true">
                    {run.notice}
                  </p>
                )}
                <p className={`cbg-fact-detail ${selectedAvailable ? '' : 'is-empty'}`}>
                  {selectedAvailable && selectedFact
                    ? selectedFact.detail
                    : 'Выбери факт — или перетащи его в мост.'}
                </p>
                <button
                  type="button"
                  className="cbg-bridge-btn"
                  onClick={() => selected && bridgeFact(selected)}
                  disabled={!selectedAvailable || !playing}
                >
                  В мост <kbd>B</kbd>
                </button>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <footer className="cbg-keys" aria-hidden="true">
        <span>
          <kbd>N</kbd> минута · <kbd>1–3</kbd> роль · <kbd>B</kbd> в мост ·{' '}
          <kbd>R</kbd> заново · <kbd>M</kbd> звук
        </span>
        <span>таб + enter — тоже работает</span>
      </footer>
    </div>
  )
}

export default function CrisisBridgeGame() {
  const reducedMotion = useReducedMotion()
  const [levelIndex, setLevelIndex] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [muted, setMuted] = useState(false)
  const [best, setBest] = useState<number[]>(() => readBest())

  const totalStars = best.reduce((sum, value) => sum + value, 0)

  function toggleMute() {
    setMuted((value) => !value)
  }

  function recordWin(index: number, stars: number) {
    setBest((current) => {
      if (current[index] >= stars) return current
      const next = current.slice()
      next[index] = stars
      writeBest(next)
      return next
    })
  }

  function nextLevel() {
    if (levelIndex >= ARCADE_LEVELS.length - 1) {
      setLevelIndex(0)
      setAttempt((value) => value + 1)
      return
    }
    setLevelIndex((value) => value + 1)
    setAttempt(0)
  }

  function retryLevel() {
    setAttempt((value) => value + 1)
  }

  function restartRun() {
    setLevelIndex(0)
    setAttempt((value) => value + 1)
  }

  return (
    <main className="cbg-shell" data-motion={reducedMotion ? 'reduced' : 'full'}>
      <header className="cbg-top">
        <div className="cbg-brand">
          <a
            className="cbg-back"
            href="#/games/crisis-bridge"
            aria-label="Назад к Crisis Bridge"
          >
            <span aria-hidden="true">←</span>
          </a>
          <BridgeMark />
          <span className="cbg-wordmark">
            <b>CRISIS BRIDGE</b>
            <small>комната инцидента</small>
          </span>
        </div>

        <div className="cbg-top-right">
          <div className="cbg-levels" role="group" aria-label="Три смены">
            {ARCADE_LEVELS.map((level, index) => {
              const done = best[index] > 0
              return (
                <span
                  key={level.code}
                  className={`cbg-level ${index === levelIndex ? 'is-current' : ''} ${
                    done ? 'is-done' : ''
                  }`}
                  aria-current={index === levelIndex ? 'step' : undefined}
                  aria-label={`Смена ${index + 1}: ${level.title}. ${
                    done ? `${best[index]} из 3 звёзд.` : 'не закрыта.'
                  }`}
                >
                  <b>{String(index + 1).padStart(2, '0')}</b>
                  {done && <i aria-hidden="true">★</i>}
                </span>
              )
            })}
          </div>
          <span className="cbg-total" aria-label={`${totalStars} из 9 звёзд`}>
            <b>★</b> {totalStars}/9
          </span>
          <button
            type="button"
            className="cbg-sound"
            onClick={toggleMute}
            aria-pressed={!muted}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <SoundIcon muted={muted} />
          </button>
        </div>
      </header>

      <Room
        key={`${levelIndex}:${attempt}:${reducedMotion ? 'reduced' : 'full'}`}
        levelIndex={levelIndex}
        reducedMotion={reducedMotion}
        muted={muted}
        onToggleMute={toggleMute}
        onWin={recordWin}
        onNext={nextLevel}
        onRetry={retryLevel}
        onRestart={restartRun}
      />
    </main>
  )
}

/**
 * Zero Day: Crisis Map — full arcade shell.
 *
 * React owns the incident map, campaign progress, JSON import/export and the
 * sound toggle. The Phaser scene owns the network map, clock and interactions.
 * Rules live in `zero-day-map.ts`, progress in `zero-day-map-progress.ts`, so
 * both can be tested without Phaser.
 */
import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import './zero-day-map.css'
import {
  ACTIONS,
  CHAPTERS,
  EDGES,
  FAILURE_TEXT,
  LEVELS,
  NODE_BY_ID,
  NODE_IDS,
  NODES,
  ROLE_IDS,
  ROLE_META,
  WIN_TEXT,
  activeInfected,
  allInfected,
  atRisk,
  canPerform,
  createRun,
  insiderTicksLeft,
  isNodeVisible,
  levelFor,
  minutesLeft,
  missingSecure,
  nextTick,
  performAction,
  placeRole,
  supplyActive,
  waitForPulse,
  type ActionKind,
  type Failure,
  type GameEvent,
  type LevelDef,
  type NodeId,
  type RoleId,
  type RunState,
  type Step,
  type WinReason,
} from './zero-day-map'
import {
  ZDM_EXPORT_FILE,
  ZDM_MAX_STARS,
  applyImport,
  boardUnlocked,
  chapterCompleted,
  chapterStars,
  completedCount,
  getLevelProgress,
  isLevelUnlocked,
  loadProgress,
  nextLevel,
  parseProgress,
  recordResult,
  resetProgress,
  saveProgress,
  serializeProgress,
  totalScore,
  totalStars,
  type ZdmImportMode,
  type ZdmProgress,
} from './zero-day-map-progress'

type SoundName =
  | 'tap'
  | 'isolate'
  | 'patch'
  | 'restore'
  | 'pulse'
  | 'infect'
  | 'role'
  | 'win'
  | 'lose'
  | 'block'
  | 'calm'
  | 'insider'

type Snapshot = {
  levelIndex: number
  started: boolean
  busy: boolean
  status: 'playing' | 'won' | 'lost'
  failure: Failure | null
  winReason: WinReason | null
  minutes: number
  minutesLeft: number
  budget: number
  wait: number
  ticks: number
  red: number
  active: number
  stars: 0 | 1 | 2 | 3
  score: number
  selected: NodeId | null
  revealed: NodeId[]
  secureMissing: boolean
  notice: string
  roles: Record<RoleId, NodeId | null>
  supply: boolean
  insiderFlipped: boolean
  insiderLeft: number | null
  boss: boolean
}

const C = {
  bg: 0x061114,
  bgSoft: 0x0a1c20,
  tile: 0x0b2025,
  tileInfected: 0x2b0f0c,
  paper: 0xf4f0e7,
  muted: 0x8fa6a1,
  dim: 0x5d7774,
  line: 0x29464c,
  red: 0xe5543a,
  redSoft: 0xff9b82,
  amber: 0xd9a441,
  teal: 0x5bc4b4,
  green: 0x7ab98f,
  blue: 0x6f9dbe,
  gold: 0xc9933f,
} as const

const MAP_LABEL: Record<NodeId, string> = {
  mail: 'ПОЧТА',
  buh: 'БУХГ.',
  fin: 'ФАЙЛЫ',
  vpn: 'VPN',
  dc: 'DC-01',
  wifi: 'WI-FI',
  print: 'ПЕЧАТЬ',
  backup: 'РЕЗЕРВ',
  vendor: 'ПОСТАВКА',
  insider: 'КРОТ',
}

const ROLE_MARK: Record<RoleId, string> = {
  soc: 'S',
  engineer: 'E',
  lawyer: 'L',
  comms: 'C',
}

const ROLE_VERB: Record<RoleId, string> = {
  soc: 'СКАН',
  engineer: 'КАСКАД',
  lawyer: 'ИЗЪЯТЬ',
  comms: 'УСПОКОИТЬ',
}

const ROLE_DOCK_LABEL: Record<RoleId, string> = {
  soc: 'SOC',
  engineer: 'ИНЖ',
  lawyer: 'ЮР',
  comms: 'КОМ',
}

const SERIF = 'Georgia, "Times New Roman", serif'
const MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace'
const SANS = '"IBM Plex Sans", "Segoe UI", Arial, sans-serif'

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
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

function cssColor(value: number, alpha = 1): string {
  const hex = value.toString(16).padStart(6, '0')
  if (alpha >= 1) return `#${hex}`
  return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${alpha})`
}

function emptySnapshot(levelIndex: number): Snapshot {
  const level = LEVELS[levelIndex] ?? LEVELS[0]
  const roles: Record<RoleId, NodeId | null> = {
    soc: null,
    engineer: null,
    lawyer: null,
    comms: null,
  }
  return {
    levelIndex,
    started: false,
    busy: false,
    status: 'playing',
    failure: null,
    winReason: null,
    minutes: 0,
    minutesLeft: level.budget,
    budget: level.budget,
    wait: Math.min(level.firstPulse, level.budget),
    ticks: 0,
    red: level.seeds.length,
    active: level.seeds.length,
    stars: 0,
    score: 0,
    selected: null,
    revealed: [],
    secureMissing: (level.secure ?? []).length > 0,
    notice: '',
    roles,
    supply: Boolean(level.vendor),
    insiderFlipped: false,
    insiderLeft: level.insider
      ? Math.max(0, level.insider.flipAtTick - 1)
      : null,
    boss: Boolean(level.boss),
  }
}

function roleNodeMap(run: RunState): Record<RoleId, NodeId | null> {
  const result: Record<RoleId, NodeId | null> = {
    soc: null,
    engineer: null,
    lawyer: null,
    comms: null,
  }
  for (const id of NODE_IDS) {
    const role = run.nodes[id].role
    if (role) result[role] = id
  }
  return result
}

type Point = { x: number; y: number }

type Layout = {
  w: number
  h: number
  pad: number
  hudH: number
  dockTop: number
  dockH: number
  mapLeft: number
  mapTop: number
  mapW: number
  mapH: number
  mapRight: number
  mapBottom: number
  tile: number
  actionR: number
  actionBtn: number
  nodePos: Record<NodeId, Point>
}

type NodeView = {
  id: NodeId
  container: Phaser.GameObjects.Container
  ring: Phaser.GameObjects.Graphics
  tile: Phaser.GameObjects.Graphics
  icon: Phaser.GameObjects.Graphics
  label: Phaser.GameObjects.Text
  badge: Phaser.GameObjects.Graphics
  badgeIcon: Phaser.GameObjects.Graphics
  roleBadge: Phaser.GameObjects.Graphics
  roleText: Phaser.GameObjects.Text
  tag: Phaser.GameObjects.Text
  zone: Phaser.GameObjects.Zone
}

type DockView = {
  role: RoleId
  container: Phaser.GameObjects.Container
  disc: Phaser.GameObjects.Graphics
  mark: Phaser.GameObjects.Text
  verb: Phaser.GameObjects.Text
  homeX: number
  homeY: number
}

function edgePoints(a: Point, b: Point): Point[] {
  if (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) {
    const mx = a.x + (b.x - a.x) * 0.5
    return [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]
  }
  const my = a.y + (b.y - a.y) * 0.5
  return [a, { x: a.x, y: my }, { x: b.x, y: my }, b]
}

function pointOnPolyline(points: Point[], t: number): Point {
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    total += Phaser.Math.Distance.Between(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y)
  }
  if (total === 0) return points[0]
  let target = clamp(t, 0, 1) * total
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    const length = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
    if (target <= length) {
      const ratio = length === 0 ? 0 : target / length
      return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio }
    }
    target -= length
  }
  return points[points.length - 1]
}

function dashedCircle(
  g: Phaser.GameObjects.Graphics,
  radius: number,
  color: number,
  alpha: number,
  width = 1.2,
  segments = 12,
): void {
  g.lineStyle(width, color, alpha)
  const step = (Math.PI * 2) / segments
  for (let i = 0; i < segments; i += 1) {
    const start = i * step
    g.beginPath()
    g.arc(0, 0, radius, start, start + step * 0.55, false)
    g.strokePath()
  }
}

function dashedPolyline(
  g: Phaser.GameObjects.Graphics,
  points: Point[],
  color: number,
  alpha: number,
  width = 1.2,
): void {
  g.lineStyle(width, color, alpha)
  const dash = 5
  const gap = 5
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    const length = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
    if (length === 0) continue
    const dx = (b.x - a.x) / length
    const dy = (b.y - a.y) / length
    let offset = 0
    while (offset < length) {
      const end = Math.min(offset + dash, length)
      g.lineBetween(a.x + dx * offset, a.y + dy * offset, a.x + dx * end, a.y + dy * end)
      offset += dash + gap
    }
  }
}

function brackets(
  g: Phaser.GameObjects.Graphics,
  half: number,
  color: number,
  alpha: number,
  width = 2,
): void {
  const len = Math.max(6, half * 0.32)
  g.lineStyle(width, color, alpha)
  g.lineBetween(-half, -half, -half + len, -half)
  g.lineBetween(-half, -half, -half, -half + len)
  g.lineBetween(half, -half, half - len, -half)
  g.lineBetween(half, -half, half, -half + len)
  g.lineBetween(-half, half, -half + len, half)
  g.lineBetween(-half, half, -half, half - len)
  g.lineBetween(half, half, half - len, half)
  g.lineBetween(half, half, half, half - len)
}

function shieldGlyph(g: Phaser.GameObjects.Graphics, size: number): void {
  const s = size / 2
  g.beginPath()
  g.moveTo(0, -s)
  g.lineTo(s * 0.9, -s * 0.55)
  g.lineTo(s * 0.72, s * 0.55)
  g.lineTo(0, s)
  g.lineTo(-s * 0.72, s * 0.55)
  g.lineTo(-s * 0.9, -s * 0.55)
  g.closePath()
  g.strokePath()
}

function lockGlyph(g: Phaser.GameObjects.Graphics, size: number): void {
  const s = size / 2
  g.strokeRect(-s * 0.7, -s * 0.1, s * 1.4, s * 0.95)
  g.beginPath()
  g.arc(0, -s * 0.1, s * 0.48, Math.PI, 0, false)
  g.strokePath()
}

function bubbleGlyph(g: Phaser.GameObjects.Graphics, size: number): void {
  const s = size / 2
  g.strokeRoundedRect(-s, -s * 0.75, s * 2, s * 1.25, s * 0.35)
  g.beginPath()
  g.moveTo(-s * 0.15, s * 0.5)
  g.lineTo(-s * 0.55, s)
  g.lineTo(s * 0.2, s * 0.5)
  g.strokePath()
}

function drawNodeIcon(g: Phaser.GameObjects.Graphics, id: NodeId, color: number): void {
  g.lineStyle(1.7, color, 0.92)
  g.fillStyle(color, 0.12)
  switch (id) {
    case 'mail':
      g.strokeRoundedRect(-10, -7, 20, 14, 2)
      g.lineBetween(-9, -6, 0, 2)
      g.lineBetween(9, -6, 0, 2)
      break
    case 'buh':
      g.strokeRoundedRect(-9, -9, 18, 18, 2)
      g.lineBetween(-5, -5, 5, -5)
      g.lineBetween(-5, -1, 5, -1)
      g.lineBetween(-5, 3, 5, 3)
      g.fillRect(-5, 6, 3, 2)
      g.fillRect(0, 6, 3, 2)
      break
    case 'fin':
      g.beginPath()
      g.moveTo(-10, 7)
      g.lineTo(-10, -6)
      g.lineTo(-3, -6)
      g.lineTo(0, -3)
      g.lineTo(10, -3)
      g.lineTo(10, 7)
      g.closePath()
      g.strokePath()
      g.lineBetween(-10, 0, 10, 0)
      break
    case 'vpn':
      g.strokeCircle(-3, -2, 4.5)
      g.lineBetween(0.5, 1.5, 8, 9)
      g.lineBetween(5, 6, 8, 4)
      g.lineBetween(6.5, 7.5, 9, 5.5)
      break
    case 'dc':
      g.strokeRoundedRect(-9, -9, 18, 8, 2)
      g.strokeRoundedRect(-9, 1, 18, 8, 2)
      g.fillCircle(-5, -5, 1.2)
      g.fillCircle(-5, 5, 1.2)
      g.lineBetween(0, -5, 5, -5)
      g.lineBetween(0, 5, 5, 5)
      break
    case 'wifi':
      g.beginPath()
      g.arc(0, 5, 12, Math.PI * 1.18, Math.PI * 1.82, false)
      g.strokePath()
      g.beginPath()
      g.arc(0, 5, 8, Math.PI * 1.2, Math.PI * 1.8, false)
      g.strokePath()
      g.beginPath()
      g.arc(0, 5, 4, Math.PI * 1.22, Math.PI * 1.78, false)
      g.strokePath()
      g.fillCircle(0, 6, 1.6)
      break
    case 'print':
      g.strokeRoundedRect(-10, -1, 20, 9, 2)
      g.strokeRect(-5, -9, 10, 8)
      g.strokeRect(-5, 6, 10, 4)
      g.fillCircle(7, 2, 1)
      break
    case 'backup':
      g.strokeEllipse(0, -6, 16, 6)
      g.lineBetween(-8, -6, -8, 6)
      g.lineBetween(8, -6, 8, 6)
      g.beginPath()
      g.arc(0, 6, 8, 0, Math.PI, false)
      g.strokePath()
      g.lineBetween(-8, 0, 8, 0)
      break
    case 'vendor':
      g.beginPath()
      g.moveTo(0, -10)
      g.lineTo(10, -5)
      g.lineTo(10, 5)
      g.lineTo(0, 10)
      g.lineTo(-10, 5)
      g.lineTo(-10, -5)
      g.closePath()
      g.strokePath()
      g.lineBetween(0, -10, 0, 0)
      g.lineBetween(-10, -5, 0, 0)
      g.lineBetween(10, -5, 0, 0)
      g.lineBetween(0, 0, 0, 10)
      break
    case 'insider':
      g.strokeCircle(0, -5, 4)
      g.beginPath()
      g.arc(0, 9, 7.5, Math.PI * 1.1, Math.PI * 1.9, false)
      g.strokePath()
      g.fillCircle(6.5, -6, 1.4)
      break
  }
}

function drawActionIcon(
  g: Phaser.GameObjects.Graphics,
  action: ActionKind | null,
  color: number,
): void {
  g.lineStyle(1.7, color, 0.95)
  if (!action) {
    g.lineBetween(-5, 0, 5, 0)
    g.lineBetween(0, -5, 0, 5)
    return
  }
  switch (action) {
    case 'isolate':
      g.strokeCircle(-4.5, 0, 4.5)
      g.strokeCircle(4.5, 0, 4.5)
      g.lineBetween(-8, 7, 8, -7)
      break
    case 'patch':
      shieldGlyph(g, 15)
      g.lineBetween(-3, 0, -0.6, 3)
      g.lineBetween(-0.6, 3, 4, -3)
      break
    case 'restore':
      g.beginPath()
      g.arc(0, 0, 7, -Math.PI * 0.4, Math.PI * 1.5, false)
      g.strokePath()
      g.lineBetween(5.4, -4.5, 7.6, -4.2)
      g.lineBetween(5.4, -4.5, 5.8, -7)
      g.fillCircle(0, 0, 1.4)
      break
    case 'scan':
      g.beginPath()
      g.arc(0, 2, 9, Math.PI * 1.15, Math.PI * 1.85, false)
      g.strokePath()
      g.beginPath()
      g.arc(0, 2, 5.5, Math.PI * 1.18, Math.PI * 1.82, false)
      g.strokePath()
      g.fillCircle(0, 3, 1.8)
      break
    case 'cascade':
      shieldGlyph(g, 15)
      g.fillCircle(-3.5, 2, 1.2)
      g.fillCircle(3.5, 2, 1.2)
      g.lineBetween(-3.5, 2, 3.5, 2)
      break
    case 'seize':
      lockGlyph(g, 14)
      break
    case 'calm':
      bubbleGlyph(g, 14)
      break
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
      case 'tap':
        this.tone(520, 0.035, 'sine', 0.035)
        break
      case 'role':
        this.tone(720, 0.05, 'triangle', 0.035)
        break
      case 'isolate':
        this.tone(180, 0.1, 'triangle', 0.05)
        this.tone(110, 0.16, 'square', 0.025, 0.04)
        break
      case 'patch':
        this.tone(420, 0.07, 'sine', 0.04)
        this.tone(620, 0.09, 'sine', 0.035, 0.06)
        break
      case 'restore':
        this.tone(392, 0.09, 'sine', 0.035)
        this.tone(523, 0.09, 'sine', 0.035, 0.07)
        this.tone(659, 0.14, 'sine', 0.03, 0.14)
        break
      case 'pulse':
        this.tone(74, 0.18, 'sawtooth', 0.035)
        break
      case 'infect':
        this.tone(112, 0.16, 'square', 0.04, 0, 68)
        break
      case 'calm':
        this.tone(660, 0.08, 'sine', 0.03)
        this.tone(880, 0.1, 'sine', 0.02, 0.05)
        break
      case 'block':
        this.tone(130, 0.06, 'square', 0.03)
        break
      case 'win':
        this.tone(523, 0.12, 'sine', 0.04)
        this.tone(659, 0.12, 'sine', 0.04, 0.1)
        this.tone(784, 0.22, 'sine', 0.045, 0.2)
        break
      case 'lose':
        this.tone(190, 0.2, 'triangle', 0.045)
        this.tone(95, 0.35, 'sine', 0.04, 0.16)
        break
      case 'insider':
        this.tone(140, 0.18, 'sawtooth', 0.03, 0, 96)
        this.tone(140, 0.18, 'sawtooth', 0.03, 0.22, 96)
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

class ZeroDayMapScene extends Phaser.Scene {
  private readonly levelIndex: number
  private readonly autoStart: boolean
  private readonly onState: (snapshot: Snapshot) => void
  private readonly sfx: (name: SoundName) => void
  private readonly reduced: boolean

  private run: RunState
  private level: LevelDef
  private L: Layout
  private views: Partial<Record<NodeId, NodeView>> = {}
  private dock: Partial<Record<RoleId, DockView>> = {}
  private actionObjects: Phaser.GameObjects.GameObject[] = []
  private started = false
  private busy = false
  private selected: NodeId | null = null
  private armedRole: RoleId | null = null
  private notice = ''
  private announce = ''
  private dragRole: RoleId | null = null
  private dragMoved = false
  private dragStartX = 0
  private dragStartY = 0

  private backdrop!: Phaser.GameObjects.Graphics
  private edgesGfx!: Phaser.GameObjects.Graphics
  private haloGfx!: Phaser.GameObjects.Graphics
  private clockGfx!: Phaser.GameObjects.Graphics
  private minutesText!: Phaser.GameObjects.Text
  private pulseText!: Phaser.GameObjects.Text
  private twistText!: Phaser.GameObjects.Text
  private tickText!: Phaser.GameObjects.Text
  private dockLabel!: Phaser.GameObjects.Text
  private toast!: Phaser.GameObjects.Text
  private toastTimer?: Phaser.Time.TimerEvent

  constructor(
    levelIndex: number,
    autoStart: boolean,
    onState: (snapshot: Snapshot) => void,
    sfx: (name: SoundName) => void,
    reduced: boolean,
  ) {
    super('zero-day-map')
    this.levelIndex = levelIndex
    this.autoStart = autoStart
    this.onState = onState
    this.sfx = sfx
    this.reduced = reduced
    this.level = levelFor(createRun(levelIndex))
    this.run = createRun(levelIndex)
    this.L = {
      w: 800,
      h: 600,
      pad: 20,
      hudH: 52,
      dockTop: 500,
      dockH: 96,
      mapLeft: 20,
      mapTop: 52,
      mapW: 760,
      mapH: 430,
      mapRight: 780,
      mapBottom: 482,
      tile: 52,
      actionR: 56,
      actionBtn: 22,
      nodePos: {} as Record<NodeId, Point>,
    }
  }

  create(): void {
    this.level = levelFor(this.run)
    this.cameras.main.setBackgroundColor(C.bg)
    this.input.topOnly = true
    this.input.on('pointermove', this.onDragMove, this)
    this.input.on('pointerup', this.onDragEnd, this)
    this.scale.on('resize', this.onResize, this)
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this)
      this.input.off('pointermove', this.onDragMove, this)
      this.input.off('pointerup', this.onDragEnd, this)
      this.tweens.killAll()
    })
    this.rebuild()
    if (this.autoStart) {
      this.begin()
    } else {
      this.report()
    }
  }

  begin(): void {
    if (this.started) return
    this.started = true
    this.announce = ''
    const infected = allInfected(this.run)
      .map((id) => NODE_BY_ID[id].label)
      .join(', ')
    this.notice = `${infected} ⚠ · ${waitForPulse(this.run)} MIN`
    this.showToast(this.notice)
    this.report()
  }

  private onResize = (): void => {
    this.rebuild()
  }

  private layout(): Layout {
    const w = Math.max(340, Math.round(this.scale.width || 800))
    const h = Math.max(430, Math.round(this.scale.height || 620))
    const small = w < 560
    const hudH = small ? 46 : 54
    const dockH = small ? 88 : 98
    const pad = small ? 10 : 22
    const mapW = Math.min(w - pad * 2, 1080)
    const mapLeft = (w - mapW) * 0.5
    const mapTop = hudH
    const mapBottom = h - dockH - 4
    const mapH = Math.max(230, mapBottom - mapTop)
    const tile = small ? 46 : w < 900 ? 54 : 62
    const innerTop = mapTop + 16
    const innerH = Math.max(120, mapH - 34)
    const nodePos = {} as Record<NodeId, Point>

    for (const node of NODES) {
      nodePos[node.id] = {
        x: mapLeft + node.x * mapW,
        y: innerTop + node.y * innerH,
      }
    }

    return {
      w,
      h,
      pad,
      hudH,
      dockTop: h - dockH,
      dockH,
      mapLeft,
      mapTop,
      mapW,
      mapH,
      mapRight: mapLeft + mapW,
      mapBottom,
      tile,
      actionR: tile * 0.5 + (small ? 28 : 34),
      actionBtn: small ? 23 : w < 900 ? 24 : 26,
      nodePos,
    }
  }

  private rebuild(): void {
    this.tweens.killAll()
    this.toastTimer?.remove(false)
    this.toastTimer = undefined
    this.actionObjects = []
    this.views = {}
    this.dock = {}
    this.dragRole = null
    this.dragMoved = false
    this.children.removeAll(true)
    this.L = this.layout()

    this.backdrop = this.add.graphics().setDepth(0)
    this.drawBackdrop()

    this.edgesGfx = this.add.graphics().setDepth(1)
    this.haloGfx = this.add.graphics().setDepth(2)
    this.addHud()
    this.addNodes()
    this.addDock()
    this.addToast()
    this.paint()
  }

  private drawBackdrop(): void {
    const L = this.L
    this.backdrop.clear()
    this.backdrop.fillStyle(C.bg, 1)
    this.backdrop.fillRect(0, 0, L.w, L.h)

    const grid = L.w < 560 ? 28 : 34
    this.backdrop.lineStyle(1, 0x244248, 0.26)
    for (let x = L.mapLeft; x <= L.mapRight; x += grid) {
      this.backdrop.lineBetween(x, L.mapTop, x, L.mapBottom)
    }
    for (let y = L.mapTop; y <= L.mapBottom; y += grid) {
      this.backdrop.lineBetween(L.mapLeft, y, L.mapRight, y)
    }

    this.backdrop.lineStyle(1, 0x627c7c, 0.3)
    this.backdrop.strokeRoundedRect(L.mapLeft - 4, L.mapTop + 10, L.mapW + 8, L.mapH - 12, 12)
    this.backdrop.lineStyle(1, 0x627c7c, 0.12)
    this.backdrop.strokeRoundedRect(L.mapLeft + 1, L.mapTop + 15, L.mapW - 2, L.mapH - 22, 9)

    this.backdrop.lineStyle(1, 0x4a6567, 0.34)
    const wallX = L.mapLeft + L.mapW * 0.4
    this.backdrop.lineBetween(wallX, L.mapTop + 24, wallX, L.mapTop + L.mapH * 0.44)
    this.backdrop.lineBetween(wallX, L.mapTop + L.mapH * 0.54, wallX, L.mapBottom - 16)
    const wallY = L.mapTop + L.mapH * 0.66
    this.backdrop.lineBetween(L.mapLeft + L.mapW * 0.45, wallY, L.mapRight - 10, wallY)
    this.backdrop.lineStyle(1, 0x4a6567, 0.16)
    this.backdrop.lineBetween(L.mapLeft + L.mapW * 0.45, wallY + 5, L.mapRight - 10, wallY + 5)

    this.backdrop.lineStyle(1, 0x6d8482, 0.2)
    this.backdrop.lineBetween(L.mapLeft + 10, L.mapBottom - 12, L.mapLeft + 52, L.mapBottom - 12)
    this.backdrop.lineBetween(L.mapLeft + 10, L.mapBottom - 16, L.mapLeft + 10, L.mapBottom - 8)
    this.backdrop.lineBetween(L.mapLeft + 31, L.mapBottom - 16, L.mapLeft + 31, L.mapBottom - 8)
    this.backdrop.lineBetween(L.mapLeft + 52, L.mapBottom - 16, L.mapLeft + 52, L.mapBottom - 8)

    const northX = L.mapRight - 74
    const northY = L.mapBottom - 38
    this.backdrop.lineStyle(1.2, 0x8fa6a1, 0.45)
    this.backdrop.lineBetween(northX, northY + 7, northX, northY - 7)
    this.backdrop.lineBetween(northX, northY - 7, northX - 3, northY - 2)
    this.backdrop.lineBetween(northX, northY - 7, northX + 3, northY - 2)

    const zoneStyle = textStyle(L.w < 560 ? 6 : 7, cssColor(C.muted, 0.34))
    this.add
      .text(L.mapLeft + 14, L.mapTop + 20, 'ПЕРЕГОВОРНАЯ', zoneStyle)
      .setDepth(0)
      .setAlpha(0.9)
    this.add
      .text(L.mapLeft + L.mapW * 0.62, L.mapTop + 20, 'СЕРВЕРНАЯ', zoneStyle)
      .setDepth(0)
      .setAlpha(0.9)
    this.add
      .text(L.mapLeft + 14, L.mapBottom - 28, 'ОТКРЫТЫЙ ОФИС', zoneStyle)
      .setDepth(0)
      .setAlpha(0.9)
    this.add
      .text(
        L.mapRight - 12,
        L.mapBottom - 16,
        'ПЛАН ЭТАЖА · 3',
        textStyle(6, cssColor(C.muted, 0.35)),
      )
      .setOrigin(1, 0)
      .setDepth(0)
    this.add
      .text(northX, northY - 20, 'С', textStyle(6, cssColor(C.muted, 0.45)))
      .setOrigin(0.5, 0)
      .setDepth(0)
    this.add
      .text(L.mapLeft + 10, L.mapBottom - 27, '10 М', textStyle(6, cssColor(C.muted, 0.38)))
      .setDepth(0)
  }

  private addHud(): void {
    const L = this.L
    const small = L.w < 560
    const big = L.w >= 900
    const clockX = L.mapRight - (small ? 18 : big ? 28 : 24)
    const clockY = big ? 28 : small ? 22 : 26
    const radius = small ? 16 : big ? 22 : 20
    this.add
      .text(
        L.mapLeft,
        small ? 9 : 11,
        'ОФИС · СЕВЕРНЫЙ ВЕТЕР',
        textStyle(small ? 7 : big ? 9 : 8, cssColor(C.muted, 0.85)),
      )
      .setDepth(5)
    this.add
      .text(
        L.mapLeft,
        small ? 21 : 25,
        `${String(this.level.id).padStart(2, '0')} · ${this.level.name}`,
        textStyle(small ? 11 : big ? 15 : 13, cssColor(C.paper, 0.95), 'serif'),
      )
      .setDepth(5)

    this.clockGfx = this.add.graphics().setDepth(5)
    this.clockGfx.setPosition(clockX, clockY)
    this.minutesText = this.add
      .text(
        clockX,
        clockY - (big ? 3 : 2),
        '0',
        textStyle(small ? 11 : big ? 15 : 13, cssColor(C.paper), 'mono', 'bold'),
      )
      .setOrigin(0.5)
      .setDepth(6)
    this.add
      .text(
        clockX,
        clockY + (small ? 10 : big ? 13 : 11),
        'мин',
        textStyle(big ? 7 : 6, cssColor(C.muted)),
      )
      .setOrigin(0.5)
      .setDepth(6)
    this.pulseText = this.add
      .text(
        L.mapRight,
        clockY + radius + (small ? 8 : big ? 12 : 10),
        'ИМПУЛЬС',
        textStyle(small ? 6.5 : big ? 9 : 8, cssColor(C.amber)),
      )
      .setOrigin(1, 0)
      .setDepth(5)
    this.twistText = this.add
      .text(
        L.mapRight,
        L.dockTop + (small ? 8 : 10),
        '',
        textStyle(small ? 7.5 : big ? 8.5 : 8, cssColor(C.teal)),
      )
      .setOrigin(1, 0)
      .setDepth(41)
    this.tickText = this.add
      .text(
        clockX - radius - (big ? 16 : 12),
        clockY - 5,
        'ТИК 00',
        textStyle(big ? 8 : 7, cssColor(C.muted, 0.8)),
      )
      .setOrigin(1, 0)
      .setDepth(5)

    this.add
      .line(0, 0, L.mapLeft, L.hudH - 5, L.mapRight, L.hudH - 5, 0x617a7a, 0.26)
      .setOrigin(0, 0)
      .setDepth(4)
  }

  private addNodes(): void {
    const L = this.L
    const tile = L.tile
    const labelSize = L.w < 560 ? 7.5 : L.w < 900 ? 8 : 9
    for (const meta of NODES) {
      const pos = L.nodePos[meta.id]
      const container = this.add.container(pos.x, pos.y).setDepth(10)
      const ring = this.add.graphics()
      const tileGfx = this.add.graphics()
      const icon = this.add.graphics()
      const label = this.add
        .text(0, tile / 2 + 8, MAP_LABEL[meta.id], textStyle(labelSize, cssColor(C.muted), 'mono'))
        .setOrigin(0.5, 0)
        .setResolution(2)
      const badge = this.add.graphics()
      const badgeIcon = this.add.graphics()
      const roleBadge = this.add.graphics()
      const roleText = this.add
        .text(tile / 2 - 3, tile / 2 - 3, '', textStyle(6, cssColor(C.bg), 'mono', 'bold'))
        .setOrigin(0.5)
        .setResolution(2)
      const zone = this.add.zone(0, 0, tile + 26, tile + 36)
      zone.setInteractive({ useHandCursor: true })
      zone.on('pointerover', () => this.hoverNode(meta.id, true))
      zone.on('pointerout', () => this.hoverNode(meta.id, false))
      zone.on('pointerdown', () => this.onNodePointer(meta.id))
      const tag = this.add
        .text(tile / 2 - 2, -tile / 2 + 1, '', textStyle(7, cssColor(C.amber), 'mono', 'bold'))
        .setOrigin(1, 0)
        .setResolution(2)
      container.add([ring, tileGfx, icon, label, badge, badgeIcon, roleBadge, roleText, tag, zone])
      this.views[meta.id] = {
        id: meta.id,
        container,
        ring,
        tile: tileGfx,
        icon,
        label,
        badge,
        badgeIcon,
        roleBadge,
        roleText,
        tag,
        zone,
      }
    }
  }

  private addDock(): void {
    const L = this.L
    const small = L.w < 560
    const big = L.w >= 900
    const spacing = small ? L.mapW / 4 : 78
    const groupCenter = L.mapLeft + L.mapW / 2
    const firstCenter = small ? L.mapLeft : groupCenter - spacing * 1.5
    this.add
      .line(0, 0, L.mapLeft, L.dockTop, L.mapRight, L.dockTop, 0x6b8583, 0.28)
      .setOrigin(0, 0)
      .setDepth(40)
    this.dockLabel = this.add
      .text(
        small ? L.mapLeft : groupCenter,
        L.dockTop + 12,
        small ? 'РОЛИ · ТАПНИТЕ' : 'РОЛИ · ТАЩИТЕ ИЛИ КЛАВИШИ 1–4',
        textStyle(small ? 7 : big ? 8 : 7.5, cssColor(C.muted, 0.9)),
      )
      .setOrigin(small ? 0 : 0.5, 0)
      .setDepth(41)

    const tokenY = L.dockTop + (small ? 52 : 57)
    const radius = small ? 19 : big ? 23 : 21
    ROLE_IDS.forEach((role, index) => {
      const homeX = small
        ? L.mapLeft + (L.mapW * (index + 0.5)) / 4
        : firstCenter + index * spacing
      const container = this.add.container(homeX, tokenY).setDepth(45)
      const disc = this.add.graphics()
      const mark = this.add
        .text(
          0,
          -3,
          ROLE_DOCK_LABEL[role],
          textStyle(small ? 7.5 : big ? 8 : 7, cssColor(C.paper), 'mono', 'bold'),
        )
        .setOrigin(0.5)
        .setResolution(2)
      const verb = this.add
        .text(
          0,
          small ? 8 : big ? 10 : 9,
          ROLE_VERB[role],
          textStyle(small ? 6.5 : big ? 7 : 6.5, cssColor(C.muted, 0.85)),
        )
        .setOrigin(0.5)
        .setResolution(2)
      container.add([disc, mark, verb])
      container.setSize(radius * 2 + 16, radius * 2 + 16)
      container.setInteractive({ useHandCursor: true })
      container.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.beginTokenDrag(role, pointer)
      })
      this.dock[role] = { role, container, disc, mark, verb, homeX, homeY: tokenY }
    })
  }

  private addToast(): void {
    const L = this.L
    this.toast = this.add
      .text(L.mapLeft + L.mapW / 2, L.mapBottom - 18, '', {
        ...textStyle(L.w < 560 ? 8 : L.w < 900 ? 9 : 10, cssColor(C.paper)),
        backgroundColor: '#0a1c20',
        padding: { x: 10, y: 5 },
        align: 'center',
        wordWrap: { width: Math.max(220, L.mapW - 30), useAdvancedWrap: true },
      })
      .setOrigin(0.5, 1)
      .setDepth(60)
      .setAlpha(0)
      .setResolution(2)
  }

  private paint(): void {
    if (!this.toast) return
    this.paintEdges()
    this.paintHalos()
    for (const id of NODE_IDS) this.paintNode(id)
    this.paintHud()
    this.paintDock()
    if (this.busy) this.clearRing()
    else this.openRing()
  }

  private paintEdges(): void {
    const L = this.L
    const g = this.edgesGfx
    if (!g) return
    g.clear()
    const risk = new Set(atRisk(this.run))
    const scanned = new Set(this.run.scanPreview)

    for (const [aId, bId] of EDGES) {
      if (!isNodeVisible(this.run, aId) || !isNodeVisible(this.run, bId)) continue
      const a = this.run.nodes[aId]
      const b = this.run.nodes[bId]
      const points = edgePoints(L.nodePos[aId], L.nodePos[bId])
      const containedA = a.isolated || a.seized
      const containedB = b.isolated || b.seized
      const bothInfected = a.infected && b.infected
      const oneInfected = a.infected !== b.infected
      const target = a.infected ? bId : aId
      const isScanned = scanned.has(target) && oneInfected
      const isRisk = risk.has(target) && oneInfected

      if (containedA || containedB) {
        g.lineStyle(1, C.line, 0.32)
        for (let i = 1; i < points.length; i += 1) {
          g.lineBetween(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y)
        }
        const cutT = containedA ? 0.3 : 0.7
        const cut = pointOnPolyline(points, cutT)
        g.lineStyle(1.6, C.teal, 0.65)
        g.lineBetween(cut.x - 5, cut.y - 5, cut.x + 5, cut.y + 5)
        g.lineBetween(cut.x - 5, cut.y + 5, cut.x + 5, cut.y - 5)
        continue
      }

      if (isScanned) {
        dashedPolyline(g, points, C.red, 0.9, 1.6)
      } else if (isRisk) {
        dashedPolyline(g, points, C.amber, 0.55, 1.1)
      } else if (bothInfected) {
        g.lineStyle(1.8, C.red, 0.55)
        for (let i = 1; i < points.length; i += 1) {
          g.lineBetween(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y)
        }
      } else if (oneInfected) {
        g.lineStyle(1.4, C.red, 0.32)
        for (let i = 1; i < points.length; i += 1) {
          g.lineBetween(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y)
        }
      } else {
        g.lineStyle(1.15, C.line, a.patched || b.patched ? 0.42 : 0.55)
        for (let i = 1; i < points.length; i += 1) {
          g.lineBetween(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y)
        }
      }
    }
  }

  private paintHalos(): void {
    const L = this.L
    const g = this.haloGfx
    if (!g) return
    g.clear()
    const risk = new Set(atRisk(this.run))
    const scanned = new Set(this.run.scanPreview)

    for (const id of NODE_IDS) {
      if (!isNodeVisible(this.run, id)) continue
      const pos = L.nodePos[id]
      g.setPosition(pos.x, pos.y)
      if (this.armedRole) {
        g.lineStyle(1, ROLE_META[this.armedRole].color, 0.24)
        g.beginPath()
        g.arc(0, 0, L.tile / 2 + 11, 0, Math.PI * 2, false)
        g.strokePath()
      }
      if (risk.has(id)) {
        g.lineStyle(1, C.amber, 0.48)
        const segments = 10
        const step = (Math.PI * 2) / segments
        for (let i = 0; i < segments; i += 1) {
          g.beginPath()
          g.arc(0, 0, L.tile / 2 + 6, i * step, i * step + step * 0.5, false)
          g.strokePath()
        }
      }
      if (scanned.has(id)) {
        g.lineStyle(1.4, C.red, 0.9)
        const segments = 8
        const step = (Math.PI * 2) / segments
        for (let i = 0; i < segments; i += 1) {
          g.beginPath()
          g.arc(0, 0, L.tile / 2 + 10, i * step, i * step + step * 0.42, false)
          g.strokePath()
        }
        g.lineStyle(1.4, C.red, 0.85)
        g.lineBetween(0, -L.tile / 2 - 18, 0, -L.tile / 2 - 12)
        g.lineBetween(-L.tile / 2 - 18, 0, -L.tile / 2 - 12, 0)
        g.lineBetween(L.tile / 2 + 12, 0, L.tile / 2 + 18, 0)
      }
    }
    g.setPosition(0, 0)
  }

  private paintNode(id: NodeId): void {
    const view = this.views[id]
    if (!view) return
    const visible = isNodeVisible(this.run, id)
    view.container.setVisible(visible)
    if (!visible) return
    const L = this.L
    const node = this.run.nodes[id]
    const tile = L.tile
    const selected = this.selected === id
    const risk = !node.infected && atRisk(this.run).includes(id)
    const scanned = this.run.scanPreview.includes(id)
    const border = node.infected
      ? C.red
      : node.isolated || node.patched
        ? C.teal
        : node.seized
          ? C.gold
          : risk
            ? C.amber
            : 0x3b585e
    const fill = node.infected
      ? C.tileInfected
      : node.isolated || node.patched
        ? 0x0a1f21
        : node.seized
          ? 0x231811
          : C.tile

    const ring = view.ring
    const tileGfx = view.tile
    const icon = view.icon
    ring.clear()
    tileGfx.clear()
    icon.clear()
    view.badge.clear()
    view.badgeIcon.clear()
    view.roleBadge.clear()
    view.roleText.setVisible(false)
    view.tag.setVisible(false)

    if (node.shield) {
      dashedCircle(ring, tile / 2 + 8, C.teal, 0.75, 1.2, 14)
    }
    if (risk) {
      dashedCircle(ring, tile / 2 + 5, C.amber, 0.62, 1.1, 12)
    }
    if (scanned) {
      dashedCircle(ring, tile / 2 + 10, C.red, 0.85, 1.4, 10)
    }
    if (selected) {
      brackets(ring, tile / 2 + 5, C.paper, 0.95, 2)
      ring.lineStyle(1, C.paper, 0.3)
      ring.beginPath()
      ring.arc(0, 0, tile / 2 + 13, 0, Math.PI * 2, false)
      ring.strokePath()
    }

    tileGfx.fillStyle(fill, 1)
    tileGfx.fillRoundedRect(-tile / 2, -tile / 2, tile, tile, 9)
    tileGfx.lineStyle(selected ? 2 : 1.4, border, node.infected ? 0.95 : 0.75)
    tileGfx.strokeRoundedRect(-tile / 2, -tile / 2, tile, tile, 9)
    tileGfx.lineStyle(1, C.paper, 0.06)
    tileGfx.lineBetween(-tile / 2 + 9, -tile / 2 + 1, tile / 2 - 9, -tile / 2 + 1)

    if (node.infected) {
      tileGfx.lineStyle(1, C.redSoft, 0.18)
      for (let i = 1; i <= 3; i += 1) {
        const offset = -tile / 2 + (tile / 4) * i
        tileGfx.lineBetween(-tile / 2 + 5, offset + 9, tile / 2 - 6, offset - 9)
      }
      tileGfx.lineStyle(1.4, C.redSoft, 0.75)
      tileGfx.beginPath()
      tileGfx.moveTo(-tile * 0.28, -tile * 0.38)
      tileGfx.lineTo(-tile * 0.08, -tile * 0.13)
      tileGfx.lineTo(-tile * 0.2, tile * 0.02)
      tileGfx.lineTo(tile * 0.02, tile * 0.16)
      tileGfx.lineTo(tile * 0.16, tile * 0.38)
      tileGfx.strokePath()
      tileGfx.fillStyle(C.red, 0.85)
      tileGfx.fillTriangle(tile / 2 - 1, -tile / 2, tile / 2 - 12, -tile / 2, tile / 2, -tile / 2 + 12)
    }

    const iconColor = node.infected ? C.redSoft : node.isolated || node.patched ? 0xb9ded7 : C.paper
    icon.setPosition(0, -1)
    drawNodeIcon(icon, id, iconColor)
    icon.setScale(tile / 54)
    icon.setAlpha(node.infected ? 0.85 : 0.9)

    view.label.setText(MAP_LABEL[id])
    view.label.setColor(
      node.infected
        ? cssColor(C.redSoft)
        : node.isolated || node.patched
          ? cssColor(C.teal)
          : risk
            ? cssColor(C.amber, 0.9)
            : cssColor(C.muted),
    )
    view.label.setFontSize(L.w < 560 ? 7.5 : L.w < 900 ? 8 : 9)

    const sb = Math.max(8, tile * 0.16)
    const sx = -tile / 2 + sb + 1
    const sy = -tile / 2 + sb + 1
    view.badgeIcon.clear()
    view.badgeIcon.setPosition(sx, sy)
    if (node.isolated) {
      view.badge.fillStyle(0x0b2224, 1)
      view.badge.lineStyle(1, C.teal, 0.9)
      view.badge.fillCircle(sx, sy, sb)
      view.badge.strokeCircle(sx, sy, sb)
      view.badgeIcon.lineStyle(1.4, C.teal, 0.95)
      view.badgeIcon.lineBetween(-sb * 0.45, -sb * 0.45, sb * 0.45, sb * 0.45)
      view.badgeIcon.lineBetween(sb * 0.45, -sb * 0.45, -sb * 0.45, sb * 0.45)
    } else if (node.seized) {
      view.badge.fillStyle(0x2a1c0e, 1)
      view.badge.lineStyle(1, C.gold, 0.9)
      view.badge.fillCircle(sx, sy, sb)
      view.badge.strokeCircle(sx, sy, sb)
      view.badgeIcon.lineStyle(1.3, C.gold, 0.95)
      lockGlyph(view.badgeIcon, sb * 1.05)
    } else if (node.patched) {
      view.badge.fillStyle(0x0b2224, 1)
      view.badge.lineStyle(1, C.teal, 0.9)
      view.badge.fillCircle(sx, sy, sb)
      view.badge.strokeCircle(sx, sy, sb)
      view.badgeIcon.lineStyle(1.2, C.teal, 0.95)
      shieldGlyph(view.badgeIcon, sb * 1.15)
    } else if (node.shield) {
      view.badge.fillStyle(0x0b2224, 1)
      view.badge.lineStyle(1, C.teal, 0.8)
      view.badge.fillCircle(sx, sy, sb)
      view.badge.strokeCircle(sx, sy, sb)
      view.badgeIcon.lineStyle(1.2, C.teal, 0.9)
      bubbleGlyph(view.badgeIcon, sb)
    }

    if (node.role) {
      const color = ROLE_META[node.role].color
      const rb = Math.max(8.5, tile * 0.16)
      view.roleBadge.fillStyle(color, 1)
      view.roleBadge.lineStyle(1.5, C.bg, 0.95)
      view.roleBadge.fillCircle(tile / 2 - 3, tile / 2 - 3, rb)
      view.roleBadge.strokeCircle(tile / 2 - 3, tile / 2 - 3, rb)
      view.roleText.setPosition(tile / 2 - 3, tile / 2 - 3)
      view.roleText.setFontSize(tile < 50 ? 6 : tile < 58 ? 6.5 : 7)
      view.roleText.setText(ROLE_MARK[node.role])
      view.roleText.setColor(cssColor(C.bg))
      view.roleText.setVisible(true)
    }

    const supply = id === 'vendor' && supplyActive(this.run)
    const moleTicks = id === 'insider' ? insiderTicksLeft(this.run) : null
    if (supply || moleTicks !== null) {
      view.tag.setText(supply ? '+1' : String(moleTicks).padStart(2, '0'))
      view.tag.setColor(cssColor(node.infected ? C.redSoft : C.amber))
      view.tag.setVisible(true)
    }
  }

  private paintHud(): void {
    if (!this.clockGfx) return
    const L = this.L
    const small = L.w < 560
    const big = L.w >= 900
    const left = minutesLeft(this.run)
    const fraction = clamp(left / Math.max(1, this.level.budget), 0, 1)
    const color = left <= this.level.budget * 0.25 ? C.red : C.paper
    const clockX = L.mapRight - (small ? 18 : big ? 28 : 24)
    const clockY = big ? 28 : small ? 22 : 26
    const radius = small ? 16 : big ? 22 : 20
    this.clockGfx.clear()
    this.clockGfx.fillStyle(0x0a1c20, 1)
    this.clockGfx.fillCircle(clockX, clockY, radius)
    this.clockGfx.lineStyle(2, 0x28464c, 0.9)
    this.clockGfx.strokeCircle(clockX, clockY, radius)
    if (fraction > 0) {
      this.clockGfx.lineStyle(2, color, 0.9)
      this.clockGfx.beginPath()
      this.clockGfx.arc(
        clockX,
        clockY,
        radius - 1,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * fraction,
        false,
      )
      this.clockGfx.strokePath()
    }
    this.minutesText.setText(String(left))
    this.tickText.setText(`ТИК ${String(this.run.ticks).padStart(2, '0')}`)

    const active = activeInfected(this.run).length
    const secure = missingSecure(this.run)
    if (active === 0 && secure.length === 0) {
      this.pulseText.setText('СЕТЬ ✓')
      this.pulseText.setColor(cssColor(C.teal))
    } else if (active === 0 && secure.length > 0) {
      const parts = secure.map((id) =>
        isNodeVisible(this.run, id) ? `${NODE_BY_ID[id].short} ✕` : `${NODE_BY_ID[id].short} ?`,
      )
      this.pulseText.setText(parts.join(' · '))
      this.pulseText.setColor(cssColor(C.amber))
    } else {
      const wait = waitForPulse(this.run)
      this.pulseText.setText(wait <= 1 ? `ИМПУЛЬС ${wait}` : `ИМПУЛЬС ${wait} МИН`)
      this.pulseText.setColor(cssColor(wait <= 1 ? C.red : C.amber))
    }
    this.pulseText.setFontSize(small ? 7.5 : big ? 9 : 8)

    const supply = supplyActive(this.run)
    const mole = insiderTicksLeft(this.run)
    const twist: string[] = []
    if (supply) twist.push('SUP +1')
    if (mole !== null) twist.push(`MOLE ${String(mole).padStart(2, '0')}`)
    this.twistText.setText(twist.join(' · '))
    this.twistText.setColor(cssColor(mole !== null && mole <= 1 ? C.red : C.teal))
    this.twistText.setFontSize(small ? 7.5 : big ? 8.5 : 8)
  }

  private paintDock(): void {
    const L = this.L
    const small = L.w < 560
    const big = L.w >= 900
    const radius = small ? 19 : big ? 23 : 21
    for (const role of ROLE_IDS) {
      const view = this.dock[role]
      if (!view) continue
      const meta = ROLE_META[role]
      const assigned = this.roleNode(role) !== null
      const armed = this.armedRole === role
      const disc = view.disc
      disc.clear()
      disc.fillStyle(armed ? meta.color : 0x0b1d21, armed ? 0.24 : 0.85)
      disc.fillCircle(0, 0, radius)
      disc.lineStyle(armed ? 2 : 1.2, meta.color, armed ? 0.95 : 0.75)
      disc.strokeCircle(0, 0, radius)
      if (assigned) {
        disc.fillStyle(meta.color, 1)
        disc.fillCircle(radius * 0.72, -radius * 0.72, 3)
      }
      view.mark.setAlpha(armed || !assigned ? 1 : 0.75)
      view.verb.setAlpha(armed || !assigned ? 0.85 : 0.45)
    }
    if (this.dockLabel) {
      const groupCenter = L.mapLeft + L.mapW / 2
      this.dockLabel.setText(
        this.armedRole
          ? `${ROLE_META[this.armedRole].label} →`
          : small
            ? 'ROLE'
            : 'ROLE · 1–4',
      )
      this.dockLabel.setColor(
        this.armedRole ? cssColor(ROLE_META[this.armedRole].color) : cssColor(C.muted, 0.9),
      )
      this.dockLabel.setX(small ? L.mapLeft : groupCenter)
      this.dockLabel.setOrigin(small ? 0 : 0.5, 0)
    }
  }

  private roleNode(role: RoleId): NodeId | null {
    for (const id of NODE_IDS) {
      if (this.run.nodes[id].role === role) return id
    }
    return null
  }

  private openRing(): void {
    this.clearRing()
    if (!this.started || this.busy || this.run.status !== 'playing' || !this.selected) return
    if (!isNodeVisible(this.run, this.selected)) return
    const L = this.L
    const pos = L.nodePos[this.selected]
    const node = this.run.nodes[this.selected]
    const role = node.role
    const roleAction = role ? ROLE_META[role].action : null
    const entries: { action: ActionKind | null; role: RoleId | null }[] = [
      { action: 'isolate', role: null },
      { action: 'patch', role: null },
      { action: 'restore', role: null },
      { action: roleAction, role },
    ]

    const connector = this.add.graphics().setDepth(24)
    connector.lineStyle(1, C.paper, 0.12)
    connector.beginPath()
    connector.arc(pos.x, pos.y, L.actionR, 0, Math.PI * 2, false)
    connector.strokePath()

    const offsets = [
      { x: -1, y: -1 },
      { x: 1, y: -1 },
      { x: 1, y: 1 },
      { x: -1, y: 1 },
    ]
    const minX = L.mapLeft + L.actionBtn + 4
    const maxX = L.mapRight - L.actionBtn - 4
    const minY = L.mapTop + L.actionBtn + 4
    const maxY = L.mapBottom - L.actionBtn - 4

    this.actionObjects.push(connector)
    entries.forEach((entry, index) => {
      const offset = offsets[index]
      const bx = clamp(pos.x + offset.x * L.actionR, minX, maxX)
      const by = clamp(pos.y + offset.y * L.actionR, minY, maxY)
      connector.lineStyle(1, C.paper, 0.1)
      connector.lineBetween(pos.x, pos.y, bx, by)

      const cost = entry.action ? ACTIONS[entry.action].minutes : 0
      const check = entry.action
        ? canPerform(this.run, entry.action, this.selected as NodeId)
        : { ok: false, reason: 'Поставьте роль на узел.' }
      const enabled = entry.action ? check.ok : false
      const borderColor = entry.role
        ? ROLE_META[entry.role].color
        : enabled
          ? C.paper
          : C.muted
      const button = this.add.container(bx, by).setDepth(30)
      const disc = this.add.graphics()
      disc.fillStyle(0x0a1c20, 0.97)
      disc.fillCircle(0, 0, L.actionBtn)
      disc.lineStyle(entry.role ? 1.6 : 1.2, borderColor, enabled ? 0.9 : 0.32)
      disc.strokeCircle(0, 0, L.actionBtn)
      const pillY = L.actionBtn * 0.36
      const pillH = L.actionBtn * 0.48
      disc.fillStyle(0x061114, 0.96)
      disc.fillRoundedRect(-L.actionBtn * 0.58, pillY, L.actionBtn * 1.16, pillH, 4)
      disc.lineStyle(1, C.paper, enabled ? 0.18 : 0.08)
      disc.strokeRoundedRect(-L.actionBtn * 0.58, pillY, L.actionBtn * 1.16, pillH, 4)
      if (entry.action && this.run.minutes + cost >= this.run.nextPulseAt) {
        disc.lineStyle(1.5, C.amber, 0.9)
        disc.beginPath()
        disc.arc(0, 0, L.actionBtn + 3, Math.PI * 1.1, Math.PI * 1.65, false)
        disc.strokePath()
      }

      const icon = this.add.graphics()
      drawActionIcon(icon, entry.action, enabled ? borderColor : C.dim)
      icon.setAlpha(enabled ? 0.95 : 0.5)

      const costText = this.add
        .text(
          0,
          pillY + pillH * 0.52,
          entry.action ? `${cost}м` : '—',
          textStyle(L.w < 560 ? 9 : L.w < 900 ? 9 : 9.5, enabled ? cssColor(C.paper, 0.98) : cssColor(C.dim), 'mono', 'bold'),
        )
        .setOrigin(0.5)
        .setResolution(2)

      button.add([disc, icon, costText])
      button.setSize(L.actionBtn * 2 + 8, L.actionBtn * 2 + 8)
      const zone = this.add.zone(0, 0, L.actionBtn * 2 + 10, L.actionBtn * 2 + 10)
      zone.setInteractive({ useHandCursor: true })
      button.add(zone)
      zone.on('pointerover', () => {
        if (!this.reduced) this.tweens.add({ targets: button, scale: 1.08, duration: 90 })
        this.showToast(
          entry.action
            ? `${ACTIONS[entry.action].label} · ${cost} MIN`
            : 'ROLE?',
        )
      })
      zone.on('pointerout', () => {
        this.tweens.add({ targets: button, scale: 1, duration: 90 })
        if (this.notice) this.showToast(this.notice)
      })
      zone.on('pointerdown', () => {
        this.time.delayedCall(0, () => {
          if (!entry.action) {
            this.flashAllDocks()
            this.notice = 'DRAG ROLE'
            this.showToast(this.notice)
            this.report()
            return
          }
          if (!check.ok) {
            this.notice = '✕'
            this.showToast(this.notice)
            this.sfx('block')
            if ('role' in check && check.role) this.flashDock(check.role)
            this.report()
            return
          }
          this.perform(entry.action)
        })
      })
      this.actionObjects.push(button)
    })
  }

  private clearRing(): void {
    for (const object of this.actionObjects) object.destroy()
    this.actionObjects = []
  }

  private onNodePointer(id: NodeId): void {
    if (!this.started || this.busy || this.run.status !== 'playing') return
    if (!isNodeVisible(this.run, id)) return
    this.announce = ''
    if (this.armedRole) {
      this.placeRoleAt(this.armedRole, id)
      return
    }
    if (this.selected === id) {
      this.selected = null
      this.notice = ''
      this.clearRing()
      this.paintNode(id)
      this.report()
      return
    }
    this.selected = id
    const node = this.run.nodes[id]
    const health = node.infected
      ? 'заражён'
      : node.isolated
        ? 'изолирован'
        : node.patched
          ? 'защищён'
          : node.seized
            ? 'изъят'
            : 'чист'
    this.notice = `${NODE_BY_ID[id].label} · ${health}`
    this.showToast(this.notice)
    this.sfx('tap')
    this.paint()
    this.report()
  }

  private hoverNode(id: NodeId, over: boolean): void {
    const view = this.views[id]
    if (!view || this.busy || !this.started) return
    if (this.reduced) return
    const target = over ? 1.04 : 1
    this.tweens.add({ targets: view.container, scale: target, duration: 100 })
  }

  private nearestNode(x: number, y: number): NodeId | null {
    let best: NodeId | null = null
    let bestDistance = Number.POSITIVE_INFINITY
    for (const id of NODE_IDS) {
      if (!isNodeVisible(this.run, id)) continue
      const pos = this.L.nodePos[id]
      const distance = Phaser.Math.Distance.Between(x, y, pos.x, pos.y)
      if (distance < bestDistance) {
        bestDistance = distance
        best = id
      }
    }
    return bestDistance <= this.L.tile / 2 + 26 ? best : null
  }

  private beginTokenDrag(role: RoleId, pointer: Phaser.Input.Pointer): void {
    if (!this.started || this.busy || this.run.status !== 'playing') return
    const view = this.dock[role]
    if (view) this.tweens.killTweensOf(view.container)
    this.dragRole = role
    this.dragMoved = false
    this.dragStartX = pointer.x
    this.dragStartY = pointer.y
  }

  private onDragMove(pointer: Phaser.Input.Pointer): void {
    if (!this.dragRole) return
    if (!pointer.isDown) {
      this.cancelTokenDrag()
      return
    }
    const view = this.dock[this.dragRole]
    if (!view) return
    if (
      !this.dragMoved &&
      Phaser.Math.Distance.Between(this.dragStartX, this.dragStartY, pointer.x, pointer.y) > 7
    ) {
      this.dragMoved = true
      this.armedRole = this.dragRole
      view.container.setDepth(100)
      view.container.setScale(1.12)
      this.paintHalos()
      this.paintDock()
    }
    if (this.dragMoved) {
      view.container.setPosition(pointer.x, pointer.y)
    }
  }

  private onDragEnd(pointer: Phaser.Input.Pointer): void {
    const role = this.dragRole
    if (!role) return
    const view = this.dock[role]
    this.dragRole = null
    if (!view) return
    view.container.setDepth(45)
    view.container.setScale(1)
    this.tweens.add({
      targets: view.container,
      x: view.homeX,
      y: view.homeY,
      duration: this.reduced ? 0 : 150,
      ease: 'Quad.Out',
    })
    if (!this.dragMoved) {
      this.dragMoved = false
      this.toggleArmRole(role)
      return
    }
    this.dragMoved = false
    const target = this.nearestNode(pointer.x, pointer.y)
    if (target) {
      this.placeRoleAt(role, target)
      return
    }
    this.armedRole = null
    this.notice = '✕'
    this.showToast(this.notice)
    this.paintHalos()
    this.paintDock()
    this.report()
  }

  private cancelTokenDrag(): void {
    const role = this.dragRole
    if (!role) return
    const view = this.dock[role]
    this.dragRole = null
    this.dragMoved = false
    this.armedRole = null
    if (!view) return
    view.container.setDepth(45)
    view.container.setScale(1)
    this.tweens.add({
      targets: view.container,
      x: view.homeX,
      y: view.homeY,
      duration: this.reduced ? 0 : 150,
      ease: 'Quad.Out',
    })
    this.paintHalos()
    this.paintDock()
  }

  private toggleArmRole(role: RoleId): void {
    if (!this.started || this.busy || this.run.status !== 'playing') return
    this.armedRole = this.armedRole === role ? null : role
    this.notice = this.armedRole
      ? `${ROLE_META[role].label} →`
      : 'ROLE'
    this.showToast(this.notice)
    this.paintDock()
    this.paintHalos()
    this.report()
  }

  private placeRoleAt(role: RoleId, id: NodeId): void {
    const step = placeRole(this.run, role, id)
    if (step.state === this.run) return
    this.announce = ''
    this.run = step.state
    this.armedRole = null
    this.selected = id
    this.sfx('role')
    this.notice = `${ROLE_META[role].label} → ${NODE_BY_ID[id].label}`
    this.showToast(this.notice)
    this.paint()
    this.report()
  }

  private perform(action: ActionKind): void {
    if (!this.started || this.busy || this.run.status !== 'playing' || !this.selected) return
    const step = performAction(this.run, action, this.selected)
    if (step.state.status === 'playing' && step.events[0]?.kind === 'blocked') {
      const event = step.events[0]
      this.notice = '✕'
      this.announce = event.reason
      this.showToast(this.notice)
      this.sfx('block')
      if (event.role) this.flashDock(event.role)
      this.report()
      return
    }
    this.commit(step, action)
  }

  actionByKeyboard(action: ActionKind): void {
    if (!this.selected) {
      this.notice = '✕'
      this.showToast(this.notice)
      this.sfx('block')
      this.report()
      return
    }
    this.perform(action)
  }

  roleActionByKeyboard(): void {
    this.performRoleAction()
  }

  private performRoleAction(): void {
    if (!this.selected) {
      this.notice = '✕'
      this.showToast(this.notice)
      this.report()
      return
    }
    const role = this.run.nodes[this.selected].role
    if (!role) {
      this.notice = 'NO ROLE'
      this.showToast(this.notice)
      this.sfx('block')
      this.flashAllDocks()
      this.report()
      return
    }
    this.perform(ROLE_META[role].action)
  }

  assignRole(role: RoleId): void {
    if (!this.started || this.busy || this.run.status !== 'playing') return
    if (!this.selected) {
      this.notice = '✕'
      this.showToast(this.notice)
      this.sfx('block')
      this.flashDock(role)
      this.report()
      return
    }
    this.placeRoleAt(role, this.selected)
  }

  advanceTick(): void {
    if (!this.started || this.busy || this.run.status !== 'playing') return
    const step = nextTick(this.run)
    if (step.state === this.run) {
      const event = step.events[0]
      this.notice = event?.kind === 'blocked' ? '✕' : 'LOCK'
      this.announce = event?.kind === 'blocked' ? event.reason : ''
      this.showToast(this.notice)
      this.sfx('block')
      this.report()
      return
    }
    this.commit(step)
  }

  moveSelection(direction: 1 | -1): void {
    if (!this.started || this.busy || this.run.status !== 'playing') return
    this.announce = ''
    const visible = NODES.filter((node) => isNodeVisible(this.run, node.id)).map((node) => node.id)
    if (visible.length === 0) return
    const current = this.selected ? visible.indexOf(this.selected) : -1
    const next = current === -1 ? (direction > 0 ? 0 : visible.length - 1) : (current + direction + visible.length) % visible.length
    this.selected = visible[next]
    this.notice = `${NODE_BY_ID[this.selected].label} ✓`
    this.showToast(this.notice)
    this.sfx('tap')
    this.paint()
    this.report()
  }

  clearSelection(): void {
    if (!this.selected) return
    this.announce = ''
    this.selected = null
    this.armedRole = null
    this.clearRing()
    this.paint()
    this.report()
  }

  private commit(step: Step, action?: ActionKind): void {
    this.run = step.state
    this.busy = true
    this.announce = ''
    this.notice = this.describe(step.events, action)
    this.showToast(this.notice)
    if (this.run.status !== 'playing') this.selected = null
    this.paint()
    this.report(true)
    this.playEvents(step.events)
    const duration = this.eventDuration(step.events)
    const unlock = this.reduced ? 40 : Math.min(520, Math.max(220, duration * 0.55))
    this.time.delayedCall(unlock, () => {
      this.busy = false
      if (this.run.status !== 'playing') this.selected = null
      this.paint()
      this.report(false)
    })
  }

  private describe(events: GameEvent[], action?: ActionKind): string {
    const blocked = events.find((event) => event.kind === 'blocked')
    if (blocked && blocked.kind === 'blocked') return '✕'
    const lost = events.find((event) => event.kind === 'lose')
    if (lost && lost.kind === 'lose') return '✕'
    const won = events.find((event) => event.kind === 'win')
    if (won && won.kind === 'win') return '✓'

    const actionEvent = events.find((event) => event.kind === 'action')
    let actionText = ''
    if (actionEvent && actionEvent.kind === 'action') {
      const label = NODE_BY_ID[actionEvent.node].label
      switch (actionEvent.action) {
        case 'isolate':
          actionText = `ISO ${label}`
          break
        case 'patch':
          actionText = `PATCH ${label}`
          break
        case 'restore':
          actionText = `RESTORE ${label}`
          break
        case 'scan':
          actionText = actionEvent.revealed?.length
            ? 'SCAN ✓'
            : `SCAN ${actionEvent.targets?.[0] ? NODE_BY_ID[actionEvent.targets[0]].label : '—'}`
          break
        case 'cascade':
          actionText = `CASCADE ${actionEvent.patched?.length ?? 0}`
          break
        case 'seize':
          actionText = `SEIZE ${label}`
          break
        case 'calm':
          actionText = `CALM ${label}`
          break
      }
    }

    const pulse = events.find((event) => event.kind === 'pulse')
    let pulseText = ''
    if (pulse && pulse.kind === 'pulse') {
      pulseText =
        pulse.infected.length > 0
          ? `PULSE ${pulse.tick} · ${pulse.infected.length}`
          : `PULSE ${pulse.tick}`
      if (pulse.supply) pulseText += ' · SUP +1'
    }

    const insider = events.find((event) => event.kind === 'insider')
    if (insider && insider.kind === 'insider') {
      const target = insider.target ? NODE_BY_ID[insider.target].label : '—'
      return `MOLE → ${target}`
    }

    if (actionText && pulseText) return `${actionText} · ${pulseText}`
    if (pulseText) return pulseText
    if (actionText) return actionText
    if (action) return ACTIONS[action].label
    return ''
  }

  private eventDuration(events: GameEvent[]): number {
    if (this.reduced) return 60
    let total = 0
    for (const event of events) {
      if (event.kind === 'pulse') total += 620
      else if (event.kind === 'win' || event.kind === 'lose') total += 260
      else total += 260
    }
    return Math.min(1800, Math.max(240, total))
  }

  private playEvents(events: GameEvent[]): void {
    let offset = 0
    for (const event of events) {
      const at = offset
      if (event.kind === 'action') {
        this.time.delayedCall(at, () => {
          this.fxAction(event)
          this.sfx(event.action === 'calm' ? 'calm' : event.action === 'seize' ? 'isolate' : event.action === 'scan' ? 'role' : event.action === 'restore' ? 'restore' : event.action === 'patch' || event.action === 'cascade' ? 'patch' : 'isolate')
        })
        offset += 260
      } else if (event.kind === 'pulse') {
        this.time.delayedCall(at, () => {
          this.sfx('pulse')
          this.fxPulse(event)
        })
        offset += 620
      } else if (event.kind === 'win') {
        this.time.delayedCall(at, () => {
          this.sfx('win')
          this.fxWin()
        })
        offset += 260
      } else if (event.kind === 'insider') {
        this.time.delayedCall(at, () => {
          this.sfx('insider')
          const mole = this.L.nodePos.insider
          if (mole) this.ripple(mole.x, mole.y, C.amber, 8, this.L.tile * 2, 420)
          if (event.target) {
            const target = this.L.nodePos[event.target]
            if (target) {
              this.ripple(target.x, target.y, C.red, 10, this.L.tile * 1.8, 360)
              if (!this.reduced) this.particles(target.x, target.y, C.red, 8, 1)
            }
          }
        })
        offset += 320
      } else if (event.kind === 'lose') {
        this.time.delayedCall(at, () => {
          this.sfx('lose')
          this.fxLose()
        })
        offset += 260
      }
    }
  }

  private fxAction(event: Extract<GameEvent, { kind: 'action' }>): void {
    const pos = this.L.nodePos[event.node]
    if (!pos) return
    const color =
      event.action === 'patch' || event.action === 'cascade'
        ? C.teal
        : event.action === 'restore'
          ? C.green
          : event.action === 'seize'
            ? C.gold
            : event.action === 'calm'
              ? C.teal
              : event.action === 'scan'
                ? C.teal
                : C.blue
    if (event.action === 'scan') {
      this.ripple(pos.x, pos.y, C.teal, this.L.tile * 0.4, this.L.tile * 2.4, 420)
      if (!this.reduced) this.screenFlash(C.teal, 0.05)
      return
    }
    if (event.action === 'cascade') {
      this.ripple(pos.x, pos.y, C.teal, this.L.tile * 0.4, this.L.tile * 1.8, 320)
      for (const id of event.patched ?? []) {
        if (id === event.node) continue
        const p = this.L.nodePos[id]
        if (!p) continue
        this.ripple(p.x, p.y, C.teal, 8, this.L.tile * 1.2, 300)
      }
      return
    }
    this.ripple(pos.x, pos.y, color, this.L.tile * 0.35, this.L.tile * 1.5, 300)
    if (!this.reduced) {
      if (event.action === 'restore') this.particles(pos.x, pos.y, C.green, 8, -1)
      else if (event.action === 'isolate') this.particles(pos.x, pos.y, C.blue, 6, 1)
      else if (event.action === 'seize') this.particles(pos.x, pos.y, C.gold, 6, 1)
    }
  }

  private fxPulse(event: Extract<GameEvent, { kind: 'pulse' }>): void {
    if (event.infected.length > 0) {
      for (const link of event.links) {
        const from = this.L.nodePos[link.from]
        const to = this.L.nodePos[link.to]
        if (!from || !to) continue
        this.travelPulse(from, to, C.red)
      }
      this.time.delayedCall(this.reduced ? 0 : 240, () => {
        for (const id of event.infected) {
          const pos = this.L.nodePos[id]
          if (!pos) continue
          this.ripple(pos.x, pos.y, C.red, 12, this.L.tile * 1.8, 360)
          this.particles(pos.x, pos.y, C.red, 10, 1)
        }
        event.infected.slice(0, 2).forEach((id, index) => {
          this.complaintBubble(id, event.tick + index)
        })
        this.sfx('infect')
        if (!this.reduced) {
          this.cameras.main.shake(140, 0.0026)
          this.screenFlash(C.red, 0.06)
        }
      })
    }
    if (event.shielded.length > 0) {
      this.time.delayedCall(this.reduced ? 0 : 200, () => {
        for (const id of event.shielded) {
          const pos = this.L.nodePos[id]
          if (!pos) continue
          this.ripple(pos.x, pos.y, C.teal, 10, this.L.tile * 1.7, 420)
        }
        this.sfx('calm')
      })
    }
    for (const id of event.calmSources) {
      const pos = this.L.nodePos[id]
      if (!pos) continue
      this.ripple(pos.x, pos.y, C.teal, 8, this.L.tile * 1.2, 340)
    }
  }

  private travelPulse(from: Point, to: Point, color: number): void {
    if (this.reduced) return
    const points = edgePoints(from, to)
    const dot = this.add.circle(from.x, from.y, 4, color, 0.95).setDepth(22)
    const glow = this.add.circle(from.x, from.y, 8, color, 0.16).setDepth(21)
    const tween = this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 260,
      ease: 'Sine.InOut',
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0
        const point = pointOnPolyline(points, t)
        dot.setPosition(point.x, point.y)
        glow.setPosition(point.x, point.y)
      },
      onComplete: () => {
        dot.destroy()
        glow.destroy()
      },
    })
    if (!tween) {
      dot.destroy()
      glow.destroy()
    }
  }

  private fxWin(): void {
    if (this.reduced) return
    this.cameras.main.flash(220, 91, 196, 180, false)
    for (const id of NODE_IDS) {
      if (!isNodeVisible(this.run, id)) continue
      const pos = this.L.nodePos[id]
      if (!pos) continue
      this.ripple(pos.x, pos.y, C.teal, 6, this.L.tile * 1.1, 480)
      this.particles(pos.x, pos.y, C.teal, 4, -1)
    }
  }

  private fxLose(): void {
    if (this.reduced) return
    this.cameras.main.shake(260, 0.006)
    this.cameras.main.flash(220, 120, 22, 10, false)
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
    const ring = this.add.circle(x, y, from, color, 0).setStrokeStyle(2, color, 0.8).setDepth(21)
    this.tweens.add({
      targets: ring,
      scale: to / from,
      alpha: 0,
      duration,
      ease: 'Quad.Out',
      onComplete: () => ring.destroy(),
    })
  }

  private complaintBubble(id: NodeId, seed: number): void {
    const pos = this.L.nodePos[id]
    if (!pos) return
    const phrases = ['не открывается', 'где файлы?', 'что происходит?', 'пароль не тот']
    const text = this.add
      .text(
        0,
        0,
        phrases[Math.abs(seed) % phrases.length],
        textStyle(this.L.w < 560 ? 6.5 : this.L.w < 900 ? 7 : 7.5, '#151a21', 'mono'),
      )
      .setOrigin(0.5)
      .setResolution(2)
    const width = Math.max(46, text.width + 12)
    const height = text.height + 8
    const g = this.add.graphics()
    g.fillStyle(C.paper, 0.96)
    g.fillRoundedRect(-width / 2, -height / 2, width, height, 5)
    g.fillTriangle(-width / 2 + 8, height / 2 - 1, -width / 2 + 16, height / 2 - 1, -width / 2 + 9, height / 2 + 7)
    const x = clamp(pos.x + this.L.tile * 0.55, this.L.mapLeft + width / 2 + 6, this.L.mapRight - width / 2 - 6)
    const y = clamp(pos.y - this.L.tile * 0.7, this.L.mapTop + 20, this.L.mapBottom - 24)
    const container = this.add.container(x, y, [g, text]).setDepth(70)
    if (this.reduced) {
      this.time.delayedCall(1500, () => container.destroy())
      return
    }
    this.tweens.add({
      targets: container,
      y: y - 7,
      alpha: 0,
      duration: 1650,
      delay: 220,
      ease: 'Quad.Out',
      onComplete: () => container.destroy(),
    })
  }

  private particles(x: number, y: number, color: number, count: number, direction: 1 | -1): void {
    if (this.reduced) return
    for (let i = 0; i < count; i += 1) {
      const angle = Phaser.Math.FloatBetween(-Math.PI, 0) + (direction < 0 ? 0 : Math.PI)
      const distance = Phaser.Math.Between(18, 54)
      const dot = this.add
        .rectangle(x, y, Phaser.Math.Between(2, 4), Phaser.Math.Between(2, 4), color, 0.8)
        .setDepth(23)
      this.tweens.add({
        targets: dot,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance + (direction < 0 ? -12 : 8),
        alpha: 0,
        duration: Phaser.Math.Between(300, 650),
        ease: 'Quad.Out',
        onComplete: () => dot.destroy(),
      })
    }
  }

  private screenFlash(color: number, alpha: number): void {
    if (this.reduced) return
    const overlay = this.add
      .rectangle(this.L.w / 2, this.L.h / 2, this.L.w, this.L.h, color, alpha)
      .setDepth(80)
    this.tweens.add({
      targets: overlay,
      alpha: 0,
      duration: 180,
      onComplete: () => overlay.destroy(),
    })
  }

  private flashDock(role: RoleId): void {
    const view = this.dock[role]
    if (!view) return
    this.tweens.add({
      targets: view.container,
      scale: 1.16,
      duration: 90,
      yoyo: true,
      ease: 'Quad.Out',
    })
  }

  private flashAllDocks(): void {
    for (const role of ROLE_IDS) this.flashDock(role)
  }

  private showToast(text: string): void {
    if (!this.toast) return
    this.toast.setText(text)
    this.toast.setAlpha(1)
    this.toastTimer?.remove(false)
    this.toastTimer = this.time.delayedCall(2600, () => {
      if (!this.toast) return
      this.tweens.add({ targets: this.toast, alpha: 0, duration: this.reduced ? 0 : 260 })
    })
  }

  private report(busy = this.busy): void {
    const active = activeInfected(this.run).length
    this.onState({
      levelIndex: this.levelIndex,
      started: this.started,
      busy,
      status: this.run.status,
      failure: this.run.failure,
      winReason: this.run.winReason,
      minutes: this.run.minutes,
      minutesLeft: minutesLeft(this.run),
      budget: this.level.budget,
      wait: waitForPulse(this.run),
      ticks: this.run.ticks,
      red: allInfected(this.run).length,
      active,
      stars: this.run.stars,
      score: this.run.score,
      selected: this.selected,
      revealed: [...this.run.revealed],
      secureMissing: missingSecure(this.run).length > 0,
      notice: this.announce || this.notice,
      roles: roleNodeMap(this.run),
      supply: supplyActive(this.run),
      insiderFlipped: this.run.insiderFlipped,
      insiderLeft: insiderTicksLeft(this.run),
      boss: Boolean(this.level.boss),
    })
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

function Stars({ count }: { count: number }) {
  return (
    <div className="zdm-stars" role="img" aria-label={`${count} из 3 звёзд`}>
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

function PulseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M3 12h4l2.2-5 3.6 10L15 12h6" />
    </svg>
  )
}

function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v6h-6" />
    </svg>
  )
}

function MapIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z" />
      <path d="M9 4v14M15 6v14" />
    </svg>
  )
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 5l11 7-11 7V5z" />
    </svg>
  )
}

function NextIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12h15" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function ExportIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 16V4" />
      <path d="M8 8l4-4 4 4" />
      <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </svg>
  )
}

function ImportIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4v12" />
      <path d="M8 12l4 4 4-4" />
      <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </svg>
  )
}

function ResetIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12a8 8 0 1 1 2.34 5.66" />
      <path d="M4 20v-6h6" />
    </svg>
  )
}

function HelpIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.2a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.8" />
      <path d="M12 17h.01" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5.5" y="10.5" width="13" height="9" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </svg>
  )
}

function StarGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function MiniStars({ count }: { count: number }) {
  return (
    <span className="zdm-mini-stars" aria-hidden="true">
      {[1, 2, 3].map((value) => (
        <svg key={value} viewBox="0 0 24 24" className={value <= count ? 'is-filled' : ''}>
          <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
        </svg>
      ))}
    </span>
  )
}

function TwistGlyph({ twist }: { twist: 'backup' | 'supply' | 'insider' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {twist === 'backup' ? (
        <>
          <ellipse cx="12" cy="7" rx="7" ry="3" />
          <path d="M5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7" />
          <path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
        </>
      ) : twist === 'supply' ? (
        <>
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
          <path d="M12 12l8-4.5M12 12L4 7.5M12 12v9" />
        </>
      ) : (
        <>
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  )
}

function IncidentGlyph({ id }: { id: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {id === 1 && (
        <>
          <rect x="3.5" y="6" width="17" height="12" rx="2" />
          <path d="M4 7.5l8 5.5 8-5.5" />
        </>
      )}
      {id === 2 && (
        <>
          <circle cx="8" cy="12" r="4" />
          <path d="M12 12h8M17 12v3M20 12v2" />
        </>
      )}
      {id === 3 && (
        <>
          <ellipse cx="12" cy="6" rx="7" ry="3" />
          <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
          <path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
        </>
      )}
      {id === 4 && (
        <>
          <circle cx="12" cy="12" r="3" />
          <circle cx="5" cy="6" r="1.6" />
          <circle cx="19" cy="6" r="1.6" />
          <circle cx="5" cy="18" r="1.6" />
          <circle cx="19" cy="18" r="1.6" />
          <path d="M6.2 7.2l3.4 3M17.8 7.2l-3.4 3M6.2 16.8l3.4-3M17.8 16.8l-3.4-3" />
        </>
      )}
      {id === 5 && (
        <>
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
          <path d="M12 12l8-4.5M12 12L4 7.5M12 12v9" />
        </>
      )}
      {id === 6 && (
        <>
          <path d="M3 16V8h10v8H3z" />
          <path d="M13 11h4l4 4v1h-8" />
          <circle cx="7" cy="18" r="1.6" />
          <circle cx="17" cy="18" r="1.6" />
        </>
      )}
      {id === 7 && (
        <>
          <path d="M4 12a8 8 0 0 1 13.6-5.7" />
          <path d="M20 4v5h-5" />
          <path d="M20 12a8 8 0 0 1-13.6 5.7" />
          <path d="M4 20v-5h5" />
        </>
      )}
      {id === 8 && (
        <>
          <path d="M9 8H7a4 4 0 0 0 0 8h2" />
          <path d="M15 8h2a4 4 0 0 1 0 8h-2" />
          <path d="M8 12h8" />
        </>
      )}
      {id === 9 && (
        <>
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
      {id === 10 && (
        <>
          <circle cx="9" cy="9" r="4" />
          <circle cx="15" cy="15" r="4" />
          <path d="M12 12l0 0" />
        </>
      )}
      {id === 11 && (
        <>
          <path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17" />
          <circle cx="14" cy="12" r="1.4" />
          <path d="M4 21h16" />
        </>
      )}
      {id === 12 && (
        <>
          <rect x="3" y="5" width="18" height="12" rx="2" />
          <path d="M8 21h8M12 17v4" />
          <path d="M7 9h4M7 12h6M15 9h2M15 12h2" />
        </>
      )}
    </svg>
  )
}


type Screen = 'map' | 'play' | 'board'
type FileNotice = { text: string; tone: 'ok' | 'error' }

const pad2 = (value: number) => String(value).padStart(2, '0')

export default function ZeroDayMap() {
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<ZeroDayMapScene | null>(null)
  const soundRef = useRef<SoundKit | null>(null)
  const overlayPrimaryRef = useRef<HTMLButtonElement>(null)
  const mapFocusRef = useRef<HTMLButtonElement>(null)
  const dialogFocusRef = useRef<HTMLButtonElement>(null)
  const importInputRef = useRef<HTMLInputElement>(null)
  const importButtonRef = useRef<HTMLButtonElement>(null)
  const retryRef = useRef(false)
  const recordedRef = useRef(new Set<string>())

  const reducedMotion = useReducedMotion()
  const [progress, setProgress] = useState<ZdmProgress>(() => loadProgress())
  const [screen, setScreen] = useState<Screen>('map')
  const [levelIndex, setLevelIndex] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const runKey = `${levelIndex}:${attempt}`
  const [snapshotState, setSnapshotState] = useState<{ key: string; value: Snapshot }>(() => ({
    key: '0:0',
    value: emptySnapshot(0),
  }))
  const snapshot =
    snapshotState.key === runKey ? snapshotState.value : emptySnapshot(levelIndex)
  const [muted, setMuted] = useState(false)
  const [resultState, setResultState] = useState<{ key: string; ready: boolean }>({
    key: '',
    ready: false,
  })
  const resultReady = resultState.key === runKey && resultState.ready
  const [pending, setPending] = useState<ZdmProgress | null>(null)
  const [resetAsk, setResetAsk] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [fileNotice, setFileNotice] = useState<FileNotice | null>(null)

  const level = LEVELS[levelIndex]
  const showBrief = screen === 'play' && !snapshot.started && snapshot.status === 'playing'
  const showResult =
    screen === 'play' && resultReady && (snapshot.status === 'won' || snapshot.status === 'lost')
  const currentId = nextLevel(progress)
  const allComplete = boardUnlocked(progress)
  const focusId = allComplete ? LEVELS.length : currentId

  useEffect(() => {
    if (!soundRef.current) soundRef.current = new SoundKit()
    return () => {
      soundRef.current?.dispose()
      soundRef.current = null
    }
  }, [])

  useEffect(() => {
    if (screen !== 'play') return
    const host = hostRef.current
    if (!host) return
    let alive = true
    const scene = new ZeroDayMapScene(
      levelIndex,
      retryRef.current,
      (next) => {
        if (!alive) return
        setSnapshotState({ key: runKey, value: next })
      },
      (name) => soundRef.current?.play(name),
      reducedMotion,
    )
    retryRef.current = false
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host,
      width: Math.max(340, host.clientWidth),
      height: Math.max(430, host.clientHeight),
      backgroundColor: '#061114',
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
  }, [screen, levelIndex, attempt, reducedMotion, runKey])

  useEffect(() => {
    if (screen !== 'play' || snapshot.status === 'playing') return
    if (recordedRef.current.has(runKey)) return
    recordedRef.current.add(runKey)
    setProgress((current) => {
      const next = recordResult(current, levelIndex + 1, {
        won: snapshot.status === 'won',
        stars: snapshot.stars,
        score: snapshot.score,
      })
      saveProgress(next)
      return next
    })
  }, [screen, snapshot.status, snapshot.stars, snapshot.score, levelIndex, runKey])

  useEffect(() => {
    if (screen !== 'play' || snapshot.status === 'playing') return
    const timer = window.setTimeout(
      () => setResultState({ key: runKey, ready: true }),
      reducedMotion ? 0 : 700,
    )
    return () => window.clearTimeout(timer)
  }, [screen, snapshot.status, runKey, reducedMotion])

  useEffect(() => {
    if (showBrief || showResult) overlayPrimaryRef.current?.focus({ preventScroll: true })
  }, [showBrief, showResult])

  useEffect(() => {
    if (screen === 'map') mapFocusRef.current?.focus({ preventScroll: true })
  }, [screen])

  useEffect(() => {
    if (helpOpen || pending || resetAsk) {
      dialogFocusRef.current?.focus({ preventScroll: true })
    }
  }, [helpOpen, pending, resetAsk])

  const modalReturnRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (helpOpen || pending || resetAsk) return
    modalReturnRef.current?.focus({ preventScroll: true })
    modalReturnRef.current = null
  }, [helpOpen, pending, resetAsk])

  useEffect(() => {
    if (!helpOpen && !pending && !resetAsk) return
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (helpOpen) setHelpOpen(false)
      else if (pending) setPending(null)
      else setResetAsk(false)
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [helpOpen, pending, resetAsk])

  useEffect(() => {
    if (!fileNotice) return
    const timer = window.setTimeout(() => setFileNotice(null), 3800)
    return () => window.clearTimeout(timer)
  }, [fileNotice])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (helpOpen || pending || resetAsk) return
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
      if (!snapshot.started || snapshot.status !== 'playing' || snapshot.busy) return
      const scene = sceneRef.current
      if (!scene) return
      const key = event.key.toLowerCase()
      if (key === 'arrowleft' || key === 'arrowup') {
        event.preventDefault()
        scene.moveSelection(-1)
      } else if (key === 'arrowright' || key === 'arrowdown') {
        event.preventDefault()
        scene.moveSelection(1)
      } else if (key === 'escape') {
        event.preventDefault()
        scene.clearSelection()
      } else if (key === 'i') {
        event.preventDefault()
        scene.actionByKeyboard('isolate')
      } else if (key === 'p') {
        event.preventDefault()
        scene.actionByKeyboard('patch')
      } else if (key === 'r') {
        event.preventDefault()
        scene.actionByKeyboard('restore')
      } else if (key === 'e') {
        event.preventDefault()
        scene.roleActionByKeyboard()
      } else if (key === 'n') {
        event.preventDefault()
        scene.advanceTick()
      } else if (key >= '1' && key <= '4') {
        event.preventDefault()
        scene.assignRole(ROLE_IDS[Number(key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [snapshot.started, snapshot.status, snapshot.busy, helpOpen, pending, resetAsk])

  const start = () => {
    soundRef.current?.unlock()
    sceneRef.current?.begin()
    stageRef.current?.focus({ preventScroll: true })
  }

  const toggleSound = () => {
    const next = !muted
    setMuted(next)
    soundRef.current?.setMuted(next)
    if (!next) soundRef.current?.unlock()
  }

  const retry = () => {
    retryRef.current = true
    setAttempt((value) => value + 1)
    setResultState({ key: '', ready: false })
    window.setTimeout(() => stageRef.current?.focus({ preventScroll: true }), 60)
  }

  const openLevel = (index: number) => {
    if (!isLevelUnlocked(progress, index + 1)) return
    soundRef.current?.unlock()
    setLevelIndex(index)
    setAttempt(0)
    setResultState({ key: '', ready: false })
    setSnapshotState({ key: `${index}:0`, value: emptySnapshot(index) })
    retryRef.current = false
    setScreen('play')
  }

  const showMap = () => {
    setScreen('map')
    setHelpOpen(false)
    setResultState({ key: '', ready: false })
  }

  const showBoard = () => {
    if (!allComplete) return
    setScreen('board')
    setResultState({ key: '', ready: false })
  }

  const advance = () => {
    if (levelIndex + 1 >= LEVELS.length) {
      showBoard()
      return
    }
    openLevel(levelIndex + 1)
  }

  const toggleHelp = () => {
    if (!helpOpen) {
      modalReturnRef.current = (document.activeElement as HTMLElement | null) ?? null
    }
    setHelpOpen((value) => !value)
  }

  const exportProgress = () => {
    const text = serializeProgress(progress, true)
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = ZDM_EXPORT_FILE
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
    setFileNotice({ text: 'JSON ✓', tone: 'ok' })
  }

  const onImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > 1_000_000) {
      setFileNotice({ text: 'Файл больше 1 МБ.', tone: 'error' })
      return
    }
    try {
      const text = await file.text()
      modalReturnRef.current = importButtonRef.current
      setPending(parseProgress(text))
      setFileNotice(null)
    } catch (error) {
      setFileNotice({
        text: error instanceof Error ? error.message : 'Файл не прочитан.',
        tone: 'error',
      })
    }
  }

  const applyPending = (mode: ZdmImportMode) => {
    if (!pending) return
    const next = applyImport(progress, pending, mode)
    setProgress(next)
    saveProgress(next)
    setPending(null)
    setFileNotice({ text: mode === 'merge' ? 'СЛИТО ✓' : 'ЗАМЕНЕНО ✓', tone: 'ok' })
    showMap()
  }

  const doReset = () => {
    const next = resetProgress()
    setProgress(next)
    setPending(null)
    setResetAsk(false)
    setFileNotice({ text: 'СБРОС ✓', tone: 'ok' })
    showMap()
  }

  const tickLabel = snapshot.active === 0 ? 'Проверить сеть' : 'Следующий тик'
  const tickCost = snapshot.active === 0 ? '0' : `+${Math.max(1, snapshot.wait)}`
  const resultFailure = snapshot.failure ? FAILURE_TEXT[snapshot.failure] : FAILURE_TEXT.time
  const resultWin = WIN_TEXT[snapshot.winReason ?? 'contained']
  const canTick =
    snapshot.started && snapshot.status === 'playing' && !snapshot.busy
  const levelTwists = [
    ...((level.hidden ?? []).includes('backup')
      ? [{ id: 'backup' as const, label: 'СКРЫТЫЙ РЕЗЕРВ' }]
      : []),
    ...(level.vendor ? [{ id: 'supply' as const, label: 'ПОСТАВКА' }] : []),
    ...(level.insider ? [{ id: 'insider' as const, label: 'КРОТ' }] : []),
  ]
  const bossWin = level.boss || levelIndex === LEVELS.length - 1

  return (
    <main className="zdm-shell" data-motion={reducedMotion ? 'reduced' : 'full'}>
      <header className="zdm-head">
        <div className="zdm-brand">
          <a className="zdm-back" href="#/games/zero-day" aria-label="Назад к Zero Day">
            <BackIcon />
          </a>
          <span className="zdm-wordmark">ZERO DAY</span>
          <span className="zdm-sub">CRISIS MAP</span>
        </div>
        <div className="zdm-head-right">
          <div className="zdm-tally" role="group" aria-label="Прогресс кампании">
            <span
              className="zdm-tally-cell"
              role="img"
              aria-label={`${totalStars(progress)} из ${ZDM_MAX_STARS} звёзд`}
            >
              <StarGlyph />
              <b>{totalStars(progress)}</b>
              <small aria-hidden="true">/{ZDM_MAX_STARS}</small>
            </span>
            <span
              className="zdm-tally-cell"
              role="img"
              aria-label={`Сумма лучших счетов ${totalScore(progress)}`}
            >
              <b>{totalScore(progress)}</b>
              <small aria-hidden="true">PTS</small>
            </span>
          </div>
          <div className="zdm-tools" role="group" aria-label="Прогресс">
            <button
              type="button"
              className="zdm-icon-btn"
              onClick={exportProgress}
              aria-label="Экспорт прогресса"
            >
              <ExportIcon />
            </button>
            <button
              ref={importButtonRef}
              type="button"
              className="zdm-icon-btn"
              onClick={() => importInputRef.current?.click()}
              aria-label="Импорт прогресса"
            >
              <ImportIcon />
            </button>
            <button
              type="button"
              className="zdm-icon-btn"
              onClick={() => {
                modalReturnRef.current =
                  (document.activeElement as HTMLElement | null) ?? null
                setResetAsk(true)
              }}
              aria-label="Сбросить прогресс"
            >
              <ResetIcon />
            </button>
            <input
              ref={importInputRef}
              className="zdm-file"
              type="file"
              accept=".json,application/json"
              tabIndex={-1}
              aria-hidden="true"
              onChange={onImportFile}
            />
          </div>
          <button
            type="button"
            className="zdm-sound"
            onClick={toggleSound}
            aria-pressed={!muted}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <SoundIcon muted={muted} />
          </button>
        </div>
      </header>

      {fileNotice && (
        <p
          className={`zdm-file-notice is-${fileNotice.tone}`}
          role={fileNotice.tone === 'error' ? 'alert' : 'status'}
        >
          {fileNotice.text}
        </p>
      )}

      {screen === 'map' && (
        <div className="zdm-main zdm-main-map">
          <section className="zdm-campaign" aria-label="Карта инцидентов">
            <div className="zdm-campaign-bar">
              <span
                className="zdm-campaign-count"
                role="img"
                aria-label={`Пройдено ${completedCount(progress)} из ${LEVELS.length}`}
              >
                <b>{completedCount(progress)}</b>
                <span aria-hidden="true">/{LEVELS.length}</span>
              </span>
              <div className="zdm-campaign-progress" aria-hidden="true">
                {LEVELS.map((item) => {
                  const lp = getLevelProgress(progress, item.id)
                  const cls =
                    lp.status === 'completed'
                      ? 'is-done'
                      : item.id === currentId
                        ? 'is-current'
                        : isLevelUnlocked(progress, item.id)
                          ? 'is-open'
                          : ''
                  return <i key={item.id} className={cls} />
                })}
              </div>
              <button
                type="button"
                className="zdm-icon-btn"
                onClick={showBoard}
                disabled={!allComplete}
                aria-label="Итоговая доска"
              >
                <MapIcon />
              </button>
            </div>

            <ol className="zdm-chapters">
              {CHAPTERS.map((entry) => {
                const levels = LEVELS.filter((item) => item.chapter === entry.id)
                return (
                  <li className="zdm-chapter" key={entry.id}>
                    <div className="zdm-chapter-head">
                      <span className="zdm-chapter-id" aria-hidden="true">
                        0{entry.id}
                      </span>
                      <span className="zdm-chapter-name">{entry.name}</span>
                      <span className="zdm-chapter-twist" aria-hidden="true">
                        <TwistGlyph twist={entry.twist} />
                        {entry.twistLabel}
                      </span>
                      <span
                        className="zdm-chapter-stars"
                        role="img"
                        aria-label={`${chapterStars(progress, entry.id)} из 12 звёзд, пройдено ${chapterCompleted(progress, entry.id)} из 4`}
                      >
                        <StarGlyph />
                        <b>{chapterStars(progress, entry.id)}</b>
                        <small aria-hidden="true">/12</small>
                      </span>
                    </div>
                    <ol className="zdm-nodes">
                      {levels.map((item) => {
                        const lp = getLevelProgress(progress, item.id)
                        const unlocked = isLevelUnlocked(progress, item.id)
                        const isCurrent = item.id === focusId && !allComplete
                        return (
                          <li className="zdm-node-item" key={item.id}>
                            <button
                              type="button"
                              ref={item.id === focusId ? mapFocusRef : undefined}
                              className={`zdm-node is-${lp.status}${isCurrent ? ' is-current' : ''}`}
                              disabled={!unlocked}
                              aria-current={isCurrent ? 'step' : undefined}
                              aria-label={
                                lp.status === 'completed'
                                  ? `Инцидент ${pad2(item.id)}, ${item.name}. ${lp.stars} из 3 звёзд. Лучший счёт ${lp.bestScore}.`
                                  : unlocked
                                    ? `Инцидент ${pad2(item.id)}, ${item.name}. Доступен.`
                                    : `Инцидент ${pad2(item.id)}, ${item.name}. Закрыт.`
                              }
                              onClick={() => openLevel(item.id - 1)}
                            >
                              <span className="zdm-node-glyph" aria-hidden="true">
                                <IncidentGlyph id={item.id} />
                              </span>
                              <span className="zdm-node-no" data-no={pad2(item.id)} aria-hidden="true" />
                              <span className="zdm-node-status" aria-hidden="true">
                                {unlocked ? <MiniStars count={lp.stars} /> : <LockIcon />}
                              </span>
                              <span
                                className={`zdm-node-score${lp.bestScore > 0 ? '' : ' is-empty'}`}
                                data-score={lp.bestScore > 0 ? String(lp.bestScore) : ''}
                                aria-hidden="true"
                              />
                            </button>
                          </li>
                        )
                      })}
                    </ol>
                  </li>
                )
              })}
            </ol>
          </section>
        </div>
      )}

      {screen === 'play' && (
        <>
          <div className="zdm-main">
            <section className="zdm-stage-wrap" aria-label="Кризисная карта">
              <div
                ref={stageRef}
                className="zdm-stage"
                tabIndex={0}
                role="application"
                aria-label="Карта офисной сети"
                aria-describedby="zdm-instructions"
                onPointerDown={() => stageRef.current?.focus({ preventScroll: true })}
              >
                <div ref={hostRef} className="zdm-canvas" />
                {(showBrief || showResult) && (
                  <div className="zdm-overlay">
                    <div
                      className="zdm-card"
                      role="dialog"
                      aria-modal="false"
                      aria-labelledby="zdm-card-title"
                    >
                      {showBrief ? (
                        <>
                          <p className="zdm-kicker">
                            CASE {pad2(level.id)} / {LEVELS.length}
                          </p>
                          <h1 id="zdm-card-title">{level.name}</h1>
                          {levelTwists.length > 0 && (
                            <div className="zdm-twists">
                              {levelTwists.map((twist) => (
                                <span className="zdm-twist" key={twist.id}>
                                  <TwistGlyph twist={twist.id} />
                                  <span>{twist.label}</span>
                                </span>
                              ))}
                            </div>
                          )}
                          <p id="zdm-brief" className="zdm-brief visually-hidden">
                            {level.brief}
                          </p>
                          <p id="zdm-hint" className="zdm-hint visually-hidden">
                            {level.hint}
                          </p>
                          <ul className="zdm-facts" aria-label="Условия инцидента">
                            <li aria-label={`Очагов ${level.seeds.length}`}>
                              <span aria-hidden="true">⚠</span> {level.seeds.length}
                            </li>
                            <li aria-label={`Бюджет ${level.budget} минут`}>
                              <span aria-hidden="true">⏱</span> {level.budget}
                            </li>
                            <li aria-label={`Порог трёх звёзд 85`}>
                              <span aria-hidden="true">★</span> 85
                            </li>
                          </ul>
                          <div className="zdm-card-actions">
                            <button
                              ref={overlayPrimaryRef}
                              type="button"
                              className="zdm-primary"
                              onClick={start}
                              aria-label="Играть"
                              aria-describedby="zdm-brief zdm-hint"
                            >
                              <PlayIcon />
                            </button>
                            <button
                              type="button"
                              className="zdm-secondary"
                              onClick={showMap}
                              aria-label="К карте"
                            >
                              <MapIcon />
                            </button>
                            <span className="zdm-card-meta" aria-hidden="true">
                              {level.seeds.length} ⚠ · {level.budget} MIN
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="zdm-kicker">
                            CASE {pad2(level.id)} {snapshot.status === 'won' ? '✓' : '✕'}
                          </p>
                          <h1 id="zdm-card-title">
                            <span aria-hidden="true">
                              {snapshot.status === 'won' ? '✓' : '✕'}
                            </span>
                            <span className="visually-hidden">
                              {snapshot.status === 'won' ? resultWin.title : resultFailure.title}
                            </span>
                          </h1>
                          <p className="zdm-brief visually-hidden">
                            {snapshot.status === 'won' ? resultWin.line : resultFailure.line}
                          </p>
                          {snapshot.status === 'won' && <Stars count={snapshot.stars} />}
                          <p className="zdm-result-line">
                            {snapshot.status === 'won'
                              ? `${snapshot.score} PTS · ${snapshot.minutesLeft} MIN · ${snapshot.red} ⚠`
                              : `${snapshot.minutesLeft} MIN · ${snapshot.red} ⚠`}
                          </p>
                          <div className="zdm-card-actions">
                            {snapshot.status === 'won' ? (
                              <>
                                <button
                                  ref={overlayPrimaryRef}
                                  type="button"
                                  className="zdm-primary"
                                  onClick={advance}
                                  aria-label={bossWin ? 'Итоговая доска' : 'Дальше'}
                                >
                                  {bossWin ? <MapIcon /> : <NextIcon />}
                                </button>
                                <button
                                  type="button"
                                  className="zdm-secondary"
                                  onClick={retry}
                                  aria-label="Ещё раз"
                                >
                                  <RestartIcon />
                                </button>
                                <button
                                  type="button"
                                  className="zdm-secondary"
                                  onClick={showMap}
                                  aria-label="К карте"
                                >
                                  <MapIcon />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  ref={overlayPrimaryRef}
                                  type="button"
                                  className="zdm-primary"
                                  onClick={retry}
                                  aria-label="Ещё раз"
                                >
                                  <RestartIcon />
                                </button>
                                <button
                                  type="button"
                                  className="zdm-secondary"
                                  onClick={showMap}
                                  aria-label="К карте"
                                >
                                  <MapIcon />
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <p id="zdm-instructions" className="zdm-sr">
                Карта офисной сети из десяти узлов. Заражённые узлы отмечены красным. Выберите
                узел стрелками, изолируйте клавишей I, ставьте патч P, восстанавливайте R,
                вызывайте действие роли E, запускайте следующий тик N. Роли: 1 SOC, 2 инженер,
                3 юрист, 4 коммуникации. Крот и поставка отмечены на узлах. Пробел и Enter
                активируют элементы управления.
              </p>
              <p className="zdm-live" role="status" aria-live="polite" aria-atomic="true">
                {snapshot.notice}
              </p>
            </section>
          </div>

          <footer className="zdm-foot">
            <div className="zdm-keys" aria-hidden="true">
              <span className="zdm-keys-desktop">
                <span className="zdm-key">1–4</span> ROLE
                <span className="zdm-sep">·</span>
                <span className="zdm-key">I</span> ⊘
                <span className="zdm-sep">·</span>
                <span className="zdm-key">P</span> ▲
                <span className="zdm-sep">·</span>
                <span className="zdm-key">R</span> ↻
                <span className="zdm-sep">·</span>
                <span className="zdm-key">N</span> ⏭
              </span>
              <span className="zdm-keys-mobile">ROLE 1–4 · N ⏭</span>
            </div>
            <div className="zdm-actions">
              <button
                type="button"
                className="zdm-restart"
                onClick={retry}
                disabled={showBrief || showResult}
                aria-label="Начать уровень заново"
              >
                <RestartIcon />
              </button>
              <button
                type="button"
                className="zdm-icon-btn"
                onClick={toggleHelp}
                aria-label="Управление"
              >
                <HelpIcon />
              </button>
              <button
                type="button"
                className="zdm-icon-btn"
                onClick={showMap}
                aria-label="К карте"
              >
                <MapIcon />
              </button>
              <button
                type="button"
                className="zdm-tick"
                onClick={() => sceneRef.current?.advanceTick()}
                disabled={!canTick}
                aria-label={`${tickLabel} ${tickCost}`}
              >
                <PulseIcon />
                <span className="zdm-tick-cost" aria-hidden="true">
                  {tickCost}
                </span>
              </button>
            </div>
          </footer>
        </>
      )}

      {screen === 'board' && (
        <div className="zdm-main zdm-main-board">
          <section className="zdm-board" aria-labelledby="zdm-board-title">
            <p className="zdm-kicker">BOARD · {LEVELS.length}/{LEVELS.length}</p>
            <h1 id="zdm-board-title">СОВЕТ</h1>
            <div className="zdm-board-hero">
              <div
                className="zdm-board-stat"
                role="img"
                aria-label={`${totalStars(progress)} из ${ZDM_MAX_STARS} звёзд`}
              >
                <StarGlyph />
                <b>{totalStars(progress)}</b>
                <span aria-hidden="true">/{ZDM_MAX_STARS}</span>
              </div>
              <div
                className="zdm-board-stat"
                role="img"
                aria-label={`Сумма лучших счетов ${totalScore(progress)}`}
              >
                <b>{totalScore(progress)}</b>
                <span aria-hidden="true">PTS</span>
              </div>
            </div>
            <ol className="zdm-board-list">
              {CHAPTERS.map((entry) => {
                const stars = chapterStars(progress, entry.id)
                return (
                  <li key={entry.id}>
                    <span className="zdm-board-chapter" aria-hidden="true">
                      0{entry.id} {entry.name}
                    </span>
                    <span
                      className="zdm-board-pips"
                      role="img"
                      aria-label={`${stars} из 12 звёзд`}
                    >
                      {Array.from({ length: 12 }, (_, index) => (
                        <i key={index} className={index < stars ? 'is-filled' : ''} />
                      ))}
                    </span>
                    <span className="zdm-board-value" aria-hidden="true">
                      {stars}/12
                    </span>
                  </li>
                )
              })}
            </ol>
            <div className="zdm-board-actions">
              <button
                type="button"
                className="zdm-primary"
                onClick={showMap}
                aria-label="К карте"
              >
                <MapIcon />
              </button>
              <button
                type="button"
                className="zdm-secondary"
                onClick={() => openLevel(LEVELS.length - 1)}
                aria-label="Ещё раз финал"
              >
                <RestartIcon />
              </button>
            </div>
          </section>
        </div>
      )}

      {helpOpen && (
        <div className="zdm-modal">
          <div
            className="zdm-card zdm-help"
            role="dialog"
            aria-modal="true"
            aria-labelledby="zdm-help-title"
          >
            <p className="zdm-kicker">KEYS</p>
            <h2 id="zdm-help-title">УПРАВЛЕНИЕ</h2>
            <ul className="zdm-help-list">
              <li>
                <span className="zdm-key">1–4</span> <span aria-hidden="true">◎</span>
                <span className="visually-hidden">Выбрать роль</span>
              </li>
              <li>
                <span className="zdm-key">I</span> <span aria-hidden="true">⊘</span>
                <span className="visually-hidden">Изолировать</span>
              </li>
              <li>
                <span className="zdm-key">P</span> <span aria-hidden="true">▲</span>
                <span className="visually-hidden">Патч</span>
              </li>
              <li>
                <span className="zdm-key">R</span> <span aria-hidden="true">↻</span>
                <span className="visually-hidden">Восстановить</span>
              </li>
              <li>
                <span className="zdm-key">E</span> <span aria-hidden="true">◈</span>
                <span className="visually-hidden">Действие роли</span>
              </li>
              <li>
                <span className="zdm-key">N</span> <span aria-hidden="true">⏭</span>
                <span className="visually-hidden">Следующий тик</span>
              </li>
              <li>
                <span className="zdm-key">←→</span> <span aria-hidden="true">▣</span>
                <span className="visually-hidden">Выбор узла</span>
              </li>
              <li>
                <span className="zdm-key">ESC</span> <span aria-hidden="true">✕</span>
                <span className="visually-hidden">Снять выбор</span>
              </li>
            </ul>
            <div className="zdm-card-actions">
              <button
                ref={dialogFocusRef}
                type="button"
                className="zdm-primary"
                onClick={toggleHelp}
                aria-label="Закрыть"
              >
                <CloseIcon />
              </button>
            </div>
          </div>
        </div>
      )}

      {pending && (
        <div className="zdm-modal">
          <div
            className="zdm-card zdm-help"
            role="dialog"
            aria-modal="true"
            aria-labelledby="zdm-import-title"
          >
            <p className="zdm-kicker">JSON</p>
            <h2 id="zdm-import-title">ИМПОРТ</h2>
            <div className="zdm-card-actions">
              <button
                ref={dialogFocusRef}
                type="button"
                className="zdm-primary"
                onClick={() => applyPending('merge')}
                aria-label="Слить прогресс"
              >
                СЛИТЬ
              </button>
              <button
                type="button"
                className="zdm-secondary"
                onClick={() => applyPending('replace')}
                aria-label="Заменить прогресс"
              >
                ЗАМЕНИТЬ
              </button>
              <button
                type="button"
                className="zdm-secondary"
                onClick={() => setPending(null)}
                aria-label="Отмена"
              >
                <CloseIcon />
              </button>
            </div>
          </div>
        </div>
      )}

      {resetAsk && (
        <div className="zdm-modal">
          <div
            className="zdm-card zdm-help"
            role="dialog"
            aria-modal="true"
            aria-labelledby="zdm-reset-title"
          >
            <p className="zdm-kicker">RESET</p>
            <h2 id="zdm-reset-title">СБРОС</h2>
            <div className="zdm-card-actions">
              <button
                type="button"
                className="zdm-primary"
                onClick={doReset}
                aria-label="Сбросить прогресс"
              >
                <CheckIcon />
              </button>
              <button
                ref={dialogFocusRef}
                type="button"
                className="zdm-secondary"
                onClick={() => setResetAsk(false)}
                aria-label="Отмена"
              >
                <CloseIcon />
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import Phaser from 'phaser'
import {
  CHAPTERS,
  LEVELS,
  MIN_TILES,
  PENALTY_MS,
  REASON_COPY,
  TARGET,
  TOTAL_LEVELS,
  chapterById,
  evaluate,
  formatClock,
  isBossLevel,
  scoreForLevel,
  scoreNoun,
  starsFor,
  tileNoun,
} from './bridge-gap-arcade'
import type {
  ChapterId,
  Glyph,
  Level,
  Mood,
  Phase,
  Tile,
  TileRole,
  Verdict,
} from './bridge-gap-arcade'
import {
  MAX_STARS,
  downloadBridgeProgress,
  getBridgeChapterStars,
  getBridgeLevelView,
  getBridgeNextLevel,
  getBridgeTotalBestScore,
  getBridgeTotalStars,
  loadBridgeProgress,
  mergeBridgeProgress,
  parseBridgeProgress,
  recordBridgeResult,
  replaceBridgeProgress,
  resetBridgeProgress,
  saveBridgeProgress,
} from './bridge-gap-progress'
import type { BridgeProgress } from './bridge-gap-progress'
import './bridge-gap.css'

type SceneCallbacks = {
  onStats: (stats: BridgeStats) => void
  onExit: () => void
  reducedMotion: boolean
}

type SceneData = {
  level?: number
}

type TileStat = {
  id: string
  label: string
  role: TileRole
  selected: boolean
}

type BridgeStats = {
  level: number
  levelId: number
  chapter: ChapterId
  phase: Phase
  tiles: TileStat[]
  selectedCount: number
  understanding: number
  attempts: number
  stars: number
  score: number
  maxTiles: number
  lastLine: string
  goal: string
  audience: string
  role: string
  tag: string
  gender: 'm' | 'f'
  secondName: string
  secondRole: string
  secondTag: string
  notice: string
  boss: boolean
}

type TileView = {
  tile: Tile
  container: Phaser.GameObjects.Container
  bg: Phaser.GameObjects.Graphics
  glyph: Phaser.GameObjects.Graphics
  label: Phaser.GameObjects.Text
  badge: Phaser.GameObjects.Text
  zone: Phaser.GameObjects.Zone
  baseY: number
  height: number
  glyphRadius: number
  hovered: boolean
}

const W = 640
const H = 720
const BUBBLE_W = 320
const C = {
  bg: 0x0c1720,
  paper: 0xf4f0e7,
  paper2: 0xeae3d5,
  card: 0xfffcf5,
  ink: 0x151a21,
  muted: 0x5e665f,
  line: 0xd7cfc0,
  accent: 0xd65a3a,
  accentDark: 0xb44327,
  teal: 0x0e6f6b,
  gold: 0xa2761c,
  green: 0x3d6b4f,
  red: 0xa33d2a,
  cream: 0xf4f0e7,
  pale: 0x93a29e,
  darkLine: 0x22333b,
}

const HEX = {
  cream: '#f4f0e7',
  muted: '#93a29e',
  dim: '#566663',
  ink: '#151a21',
  accent: '#d65a3a',
  accentDark: '#9a351e',
  teal: '#0e6f6b',
  gold: '#a2761c',
  green: '#24513d',
  red: '#7a2f1f',
}

const FONT_SANS = "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"
const FONT_SERIF = "Georgia, 'Times New Roman', serif"
const FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace"

function chapterRoman(chapter: ChapterId): string {
  return chapter === 1 ? 'Ⅰ' : chapter === 2 ? 'Ⅱ' : 'Ⅲ'
}

/**
 * Line-art pictograms. Everything is drawn relative to a 32x32 box so the
 * same glyph can be a 26px tile icon or a 20px concern bubble icon.
 */
function drawGlyph(
  g: Phaser.GameObjects.Graphics,
  glyph: Glyph,
  cx: number,
  cy: number,
  size: number,
  color: number,
  alpha = 1,
) {
  const u = size / 32
  const x = (v: number) => cx + v * u
  const y = (v: number) => cy + v * u
  const width = Math.max(1.4, 2.2 * u)
  g.lineStyle(width, color, alpha)
  g.fillStyle(color, alpha)

  switch (glyph) {
    case 'gauge': {
      g.beginPath()
      g.arc(x(0), y(3), 10 * u, Math.PI, 0, false)
      g.strokePath()
      g.lineBetween(x(0), y(3), x(6), y(-5))
      g.fillCircle(x(0), y(3), 2 * u)
      break
    }
    case 'fuse': {
      g.strokeRoundedRect(x(-9), y(-4), 18 * u, 8 * u, 3 * u)
      g.lineBetween(x(-13), y(0), x(-9), y(0))
      g.lineBetween(x(9), y(0), x(13), y(0))
      g.beginPath()
      g.moveTo(x(-5), y(0))
      g.lineTo(x(-2), y(-2))
      g.lineTo(x(1), y(2))
      g.lineTo(x(4), y(-2))
      g.lineTo(x(6), y(0))
      g.strokePath()
      break
    }
    case 'clock': {
      g.strokeCircle(x(0), y(1), 10 * u)
      g.lineBetween(x(0), y(1), x(0), y(-5))
      g.lineBetween(x(0), y(1), x(5), y(3))
      g.fillCircle(x(0), y(1), 1.6 * u)
      break
    }
    case 'calendar': {
      g.strokeRoundedRect(x(-10), y(-8), 20 * u, 17 * u, 2 * u)
      g.lineBetween(x(-10), y(-3), x(10), y(-3))
      g.lineBetween(x(-5), y(-11), x(-5), y(-6))
      g.lineBetween(x(5), y(-11), x(5), y(-6))
      g.beginPath()
      g.moveTo(x(-4), y(2))
      g.lineTo(x(-1), y(5))
      g.lineTo(x(5), y(-1))
      g.strokePath()
      break
    }
    case 'chart': {
      g.lineBetween(x(-10), y(9), x(10), y(9))
      g.lineBetween(x(-10), y(9), x(-10), y(-9))
      g.beginPath()
      g.moveTo(x(-6), y(4))
      g.lineTo(x(-1), y(-2))
      g.lineTo(x(3), y(1))
      g.lineTo(x(9), y(-8))
      g.strokePath()
      g.fillCircle(x(9), y(-8), 2 * u)
      break
    }
    case 'coin': {
      g.strokeCircle(x(0), y(0), 9 * u)
      g.strokeCircle(x(0), y(0), 6 * u)
      g.lineBetween(x(-4), y(-2), x(4), y(-2))
      g.lineBetween(x(-4), y(2), x(4), y(2))
      break
    }
    case 'receipt': {
      g.beginPath()
      g.moveTo(x(-8), y(-10))
      g.lineTo(x(8), y(-10))
      g.lineTo(x(8), y(8))
      g.lineTo(x(5), y(6))
      g.lineTo(x(2), y(9))
      g.lineTo(x(-1), y(6))
      g.lineTo(x(-4), y(9))
      g.lineTo(x(-8), y(6))
      g.closePath()
      g.strokePath()
      g.lineBetween(x(-4), y(-4), x(4), y(-4))
      g.lineBetween(x(-4), y(0), x(4), y(0))
      break
    }
    case 'car': {
      g.beginPath()
      g.moveTo(x(-11), y(3))
      g.lineTo(x(-11), y(-1))
      g.lineTo(x(-6), y(-2))
      g.lineTo(x(-2), y(-7))
      g.lineTo(x(5), y(-7))
      g.lineTo(x(9), y(-2))
      g.lineTo(x(11), y(-1))
      g.lineTo(x(11), y(3))
      g.closePath()
      g.strokePath()
      g.strokeCircle(x(-5), y(5), 2.5 * u)
      g.strokeCircle(x(6), y(5), 2.5 * u)
      g.strokeRoundedRect(x(-2), y(-11), 4 * u, 2.5 * u, 1 * u)
      break
    }
    case 'hourglass': {
      g.lineBetween(x(-7), y(-10), x(7), y(-10))
      g.lineBetween(x(-7), y(10), x(7), y(10))
      g.beginPath()
      g.moveTo(x(-6), y(-9))
      g.lineTo(x(6), y(-9))
      g.lineTo(x(0), y(0))
      g.lineTo(x(6), y(9))
      g.lineTo(x(-6), y(9))
      g.lineTo(x(0), y(0))
      g.closePath()
      g.strokePath()
      g.beginPath()
      g.moveTo(x(-3), y(5))
      g.lineTo(x(3), y(5))
      g.lineTo(x(0), y(2))
      g.closePath()
      g.fillPath()
      break
    }
    case 'gate': {
      g.lineBetween(x(-8), y(-8), x(-8), y(9))
      g.lineBetween(x(8), y(-8), x(8), y(9))
      g.beginPath()
      g.arc(x(0), y(-2), 8 * u, Math.PI, 0, false)
      g.strokePath()
      g.lineBetween(x(-11), y(5), x(11), y(5))
      g.fillCircle(x(0), y(-2), 1.8 * u)
      break
    }
    case 'cloud': {
      g.strokeCircle(x(-5), y(1), 6 * u)
      g.strokeCircle(x(2), y(-2), 7 * u)
      g.strokeCircle(x(7), y(2), 4.5 * u)
      g.lineBetween(x(-10), y(6), x(10), y(6))
      break
    }
    case 'rocket': {
      g.beginPath()
      g.moveTo(x(0), y(-11))
      g.lineTo(x(6), y(-2))
      g.lineTo(x(5), y(6))
      g.lineTo(x(0), y(9))
      g.lineTo(x(-5), y(6))
      g.lineTo(x(-6), y(-2))
      g.closePath()
      g.strokePath()
      g.strokeCircle(x(0), y(-2), 2.4 * u)
      g.lineBetween(x(-6), y(3), x(-10), y(8))
      g.lineBetween(x(6), y(3), x(10), y(8))
      g.lineBetween(x(-2), y(10), x(0), y(13))
      g.lineBetween(x(2), y(10), x(0), y(13))
      break
    }
    case 'lock': {
      g.strokeRoundedRect(x(-8), y(-2), 16 * u, 12 * u, 2 * u)
      g.beginPath()
      g.arc(x(0), y(-2), 6 * u, Math.PI, 0, false)
      g.strokePath()
      g.lineBetween(x(-6), y(-2), x(-6), y(1))
      g.lineBetween(x(6), y(-2), x(6), y(1))
      g.fillCircle(x(0), y(3), 1.8 * u)
      g.lineBetween(x(0), y(3), x(0), y(6))
      break
    }
    case 'phone': {
      g.strokeRoundedRect(x(-7), y(-11), 14 * u, 22 * u, 3 * u)
      g.lineBetween(x(-3), y(-8), x(3), y(-8))
      g.fillCircle(x(0), y(8), 1.5 * u)
      break
    }
    case 'sms': {
      g.strokeRoundedRect(x(-9), y(-7), 14 * u, 17 * u, 2 * u)
      g.lineBetween(x(-7), y(-4), x(-1), y(-4))
      g.fillCircle(x(-5), y(5), 1.4 * u)
      g.fillStyle(color, alpha)
      g.fillRoundedRect(x(2), y(-11), 9 * u, 8 * u, 2 * u)
      g.fillStyle(C.paper, 1)
      g.fillCircle(x(5), y(-7), 0.9 * u)
      g.fillCircle(x(7), y(-7), 0.9 * u)
      g.fillCircle(x(9), y(-7), 0.9 * u)
      break
    }
    case 'key': {
      g.strokeCircle(x(-5), y(-3), 4.5 * u)
      g.lineBetween(x(-1), y(1), x(9), y(9))
      g.lineBetween(x(5), y(5), x(8), y(2))
      g.lineBetween(x(7), y(7), x(10), y(4))
      break
    }
    case 'shield': {
      g.beginPath()
      g.moveTo(x(0), y(-11))
      g.lineTo(x(8), y(-6))
      g.lineTo(x(8), y(2))
      g.lineTo(x(0), y(10))
      g.lineTo(x(-8), y(2))
      g.lineTo(x(-8), y(-6))
      g.closePath()
      g.strokePath()
      g.beginPath()
      g.moveTo(x(-4), y(0))
      g.lineTo(x(-1), y(3))
      g.lineTo(x(5), y(-3))
      g.strokePath()
      break
    }
    case 'question': {
      g.strokeCircle(x(0), y(0), 10 * u)
      g.beginPath()
      g.arc(x(0), y(-3), 4 * u, Math.PI * 0.9, Math.PI * 2.2, false)
      g.strokePath()
      g.lineBetween(x(1), y(1), x(0), y(4))
      g.fillCircle(x(0), y(7), 1.6 * u)
      break
    }
    case 'warning': {
      g.beginPath()
      g.moveTo(x(0), y(-10))
      g.lineTo(x(10), y(8))
      g.lineTo(x(-10), y(8))
      g.closePath()
      g.strokePath()
      g.lineBetween(x(0), y(-3), x(0), y(3))
      g.fillCircle(x(0), y(6), 1.5 * u)
      break
    }
    case 'switch': {
      g.strokeRoundedRect(x(-8), y(-10), 16 * u, 20 * u, 3 * u)
      g.lineBetween(x(0), y(-3), x(0), y(5))
      g.fillCircle(x(0), y(5), 2 * u)
      g.lineBetween(x(-3), y(-6), x(3), y(-6))
      break
    }
    case 'stamp': {
      g.strokeRoundedRect(x(-8), y(6), 16 * u, 4 * u, 1 * u)
      g.lineBetween(x(-3), y(6), x(-3), y(-5))
      g.lineBetween(x(3), y(6), x(3), y(-5))
      g.strokeRoundedRect(x(-6), y(-10), 12 * u, 5 * u, 2 * u)
      break
    }
    case 'check': {
      g.beginPath()
      g.moveTo(x(-9), y(0))
      g.lineTo(x(-3), y(6))
      g.lineTo(x(9), y(-7))
      g.strokePath()
      break
    }
  }
}

class BridgeScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean
  private readonly startLevelIndex: number

  private levelIndex = 0
  private level: Level = LEVELS[0]

  private phase: Phase = 'pick'
  private timeLeftMs = LEVELS[0].seconds * 1000
  private lastSecond = LEVELS[0].seconds
  private selected = new Set<string>()
  private understanding = 0
  private attempts = 0
  private stars = 0
  private levelScore = 0
  private notice = ''
  private lastLine = ''
  private verdict: Verdict | null = null

  private timerText!: Phaser.GameObjects.Text
  private meterGfx!: Phaser.GameObjects.Graphics
  private meterValueText!: Phaser.GameObjects.Text
  private statusText!: Phaser.GameObjects.Text
  private selectedText!: Phaser.GameObjects.Text

  private presenter!: Phaser.GameObjects.Container
  private audienceContainer!: Phaser.GameObjects.Container
  private faceGfx!: Phaser.GameObjects.Graphics
  private bubble!: Phaser.GameObjects.Container
  private bubbleBg!: Phaser.GameObjects.Graphics
  private bubbleText!: Phaser.GameObjects.Text
  private thinkingDots!: Phaser.GameObjects.Container
  private thinkingTweens: Phaser.Tweens.Tween[] = []
  private concern!: Phaser.GameObjects.Container

  private propDynamic!: Phaser.GameObjects.Graphics
  private lever: Phaser.GameObjects.Container | null = null
  private stamp: Phaser.GameObjects.Container | null = null
  private actionValue = 0.92
  private actionDone = false

  private tiles: TileView[] = []
  private overlay: Phaser.GameObjects.Container | null = null
  private flowCalls: Phaser.Time.TimerEvent[] = []
  private timerPulse?: Phaser.Tweens.Tween

  private muted = false
  private audio: AudioContext | null = null
  private alive = true

  constructor(callbacks: SceneCallbacks, startLevel = 0) {
    super('bridge-gap')
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
    this.startLevelIndex = Phaser.Math.Clamp(Math.round(startLevel), 0, LEVELS.length - 1)
    this.levelIndex = this.startLevelIndex
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = Phaser.Math.Clamp(
      Math.round(payload.level ?? this.startLevelIndex),
      0,
      LEVELS.length - 1,
    )
  }

  create() {
    this.alive = true
    this.level = LEVELS[this.levelIndex]
    this.phase = 'pick'
    this.timeLeftMs = this.level.seconds * 1000
    this.lastSecond = this.level.seconds
    this.selected = new Set()
    this.understanding = 0
    this.attempts = 0
    this.stars = 0
    this.levelScore = 0
    this.notice = ''
    this.lastLine = ''
    this.verdict = null
    this.actionValue = 0.92
    this.actionDone = false
    this.overlay = null
    this.flowCalls = []
    this.thinkingTweens = []
    this.timerPulse = undefined
    this.tiles = []
    this.lever = null
    this.stamp = null

    this.cameras.main.setBackgroundColor(C.bg)
    this.drawChrome()
    this.drawStage()
    this.buildPresenter()
    this.buildAudience()
    this.drawDesk()
    this.buildConcern()
    this.buildBubble()
    this.buildProp()
    this.buildTiles()
    this.bindInput()

    this.drawMeter(0)
    this.updateHud()
    this.updateStatus()
    this.report()
  }

  update(_time: number, delta: number) {
    if (this.phase !== 'pick' && this.phase !== 'explaining') return
    const step = Math.min(delta, 100)
    this.timeLeftMs = Math.max(0, this.timeLeftMs - step)
    const second = Math.ceil(this.timeLeftMs / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      this.updateTimer()
    }
    if (this.timeLeftMs <= 0) {
      this.fail()
    }
  }

  setMuted(muted: boolean) {
    if (!this.alive) return
    this.muted = muted
  }

  requestExplain() {
    if (!this.alive) return
    if (this.phase !== 'pick') return
    if (this.selected.size < MIN_TILES) {
      this.notice = `${MIN_TILES} MIN`
      this.updateStatus()
      this.playDeny()
      return
    }
    if (this.selected.size > this.level.maxTiles) return

    const picked = this.level.tiles
      .filter((tile) => this.selected.has(tile.id))
      .map((tile) => tile.id)
    this.verdict = evaluate(this.level, picked)
    this.attempts += 1
    this.phase = 'explaining'
    this.notice = ''
    this.lastLine = ''
    this.setTilesEnabled(false)
    this.hideConcern()
    this.updateStatus()
    this.report()
    this.playExplain()
    this.presenterGesture()

    const selectedViews = this.tiles.filter((view) => this.selected.has(view.tile.id))
    this.flyTokens(selectedViews)

    const lead = this.reducedMotion ? 0 : 360
    this.later(lead, () => {
      if (this.verdict) this.showThinking()
    })
    this.later(lead + (this.reducedMotion ? 0 : 440), () => {
      if (this.verdict) this.showRetell(this.verdict)
    })
    this.later(lead + (this.reducedMotion ? 0 : 880), () => {
      this.applyVerdict()
    })
  }

  advance() {
    if (!this.alive) return
    if (this.phase === 'failed') {
      this.retryLevel()
      return
    }
    if (this.phase !== 'clear') return
    if (isBossLevel(this.level)) {
      this.callbacks.onExit()
      return
    }
    this.scene.restart({
      level: this.levelIndex + 1,
    })
  }

  retryLevel() {
    if (!this.alive) return
    this.scene.restart({
      level: this.levelIndex,
    })
  }

  toggleTile(id: string) {
    if (!this.alive || this.phase !== 'pick') return
    const view = this.tiles.find((entry) => entry.tile.id === id)
    if (!view) return
    if (this.selected.has(id)) {
      this.selected.delete(id)
      this.notice = ''
      this.playTile(false)
    } else if (this.selected.size >= this.level.maxTiles) {
      this.notice = `${this.level.maxTiles} MAX`
      this.updateStatus()
      this.playDeny()
      return
    } else {
      this.selected.add(id)
      this.notice = ''
      this.playTile(true)
    }
    this.tiles.forEach((entry) => this.drawTile(entry))
    const lift = this.selected.has(id) ? 2 : 0
    if (!this.reducedMotion) {
      this.tweens.killTweensOf(view.container)
      this.tweens.add({
        targets: view.container,
        y: view.baseY - lift,
        duration: 120,
        ease: 'Cubic.easeOut',
      })
      this.tweens.add({
        targets: view.container,
        scale: 1.015,
        duration: 90,
        yoyo: true,
        ease: 'Sine.easeOut',
      })
    }
    this.updateStatus()
    this.report()
  }

  private later(ms: number, callback: () => void) {
    const event = this.time.delayedCall(ms, () => {
      if (this.alive) callback()
    })
    this.flowCalls.push(event)
  }

  private bindInput() {
    this.input.on('pointerdown', this.onPointerDown, this)
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)
  }

  private detachInput() {
    this.input?.off('pointerdown', this.onPointerDown, this)
    this.input?.keyboard?.off('keydown', this.onKeyDown, this)
  }

  private onShutdown() {
    this.alive = false
    this.detachInput()
    this.flowCalls.forEach((event) => event.remove(false))
    this.flowCalls = []
    this.thinkingTweens.forEach((tween) => tween.stop())
    this.thinkingTweens = []
    this.timerPulse?.stop()
    this.timerPulse = undefined
    this.overlay?.destroy(true)
    this.overlay = null
  }

  private onDestroy() {
    this.alive = false
    this.detachInput()
    void this.audio?.close()
    this.audio = null
  }

  private onPointerDown(_pointer: Phaser.Input.Pointer) {
    if (!this.alive) return
    if (
      (this.phase === 'clear' || this.phase === 'failed') &&
      this.overlay
    ) {
      this.advance()
    }
  }

  private onKeyDown(event: KeyboardEvent) {
    if (!this.alive) return
    const target = event.target as HTMLElement | null
    const active = document.activeElement as HTMLElement | null
    const tag = target?.tagName
    const activeTag = active?.tagName
    const formTags = ['INPUT', 'TEXTAREA', 'SELECT']
    if (tag && formTags.includes(tag)) return
    if (activeTag && formTags.includes(activeTag)) return
    if (target?.isContentEditable || active?.isContentEditable) return

    if (event.code === 'Space' || event.code === 'Enter') {
      if (tag === 'BUTTON' || activeTag === 'BUTTON') return
      event.preventDefault()
      if (event.repeat) return
      if (this.phase === 'pick') this.requestExplain()
      else if (this.phase !== 'explaining') this.advance()
      return
    }

    if (/^[1-8]$/.test(event.key) && !event.repeat && this.phase === 'pick') {
      const index = Number(event.key) - 1
      const view = this.tiles[index]
      if (view) {
        event.preventDefault()
        this.toggleTile(view.tile.id)
      }
      return
    }

    if ((event.key === 'r' || event.key === 'R') && !event.repeat) {
      if (this.phase !== 'explaining') this.retryLevel()
      return
    }

    if ((event.key === 'm' || event.key === 'M' || event.key === 'Escape') && !event.repeat) {
      event.preventDefault()
      this.callbacks.onExit()
    }
  }

  private drawChrome() {
    const g = this.add.graphics()
    const gap = 4
    const segWidth = (600 - gap * 11) / 12
    LEVELS.forEach((_, index) => {
      const completed = index < this.levelIndex
      const current = index === this.levelIndex
      g.fillStyle(completed ? C.teal : current ? C.accent : C.darkLine, current ? 1 : 0.75)
      g.fillRoundedRect(20 + index * (segWidth + gap), 6, segWidth, 4, 2)
    })

    this.add.text(
      24,
      18,
      `ПЕРЕСКАЗ · ${chapterRoman(this.level.chapter)} · ${String(this.level.id).padStart(2, '0')} / ${TOTAL_LEVELS}`,
      {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        color: HEX.muted,
      },
    )
    this.add.text(24, 36, this.level.audience.name, {
      fontFamily: FONT_SERIF,
      fontSize: '27px',
      color: HEX.cream,
    })
    this.add.text(24, 69, this.level.audience.role, {
      fontFamily: FONT_SANS,
      fontSize: '11px',
      color: HEX.muted,
    })
    this.timerText = this.add
      .text(616, 10, formatClock(this.timeLeftMs), {
        fontFamily: FONT_MONO,
        fontSize: '32px',
        color: HEX.cream,
      })
      .setOrigin(1, 0)
    this.meterValueText = this.add.text(380, 43, '0', {
      fontFamily: FONT_MONO,
      fontSize: '11px',
      color: HEX.muted,
    })
    this.add
      .text(616, 45, 'ПОНИМАНИЕ', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: HEX.muted,
      })
      .setOrigin(1, 0)
    this.meterGfx = this.add.graphics()
  }

  private drawStage() {
    const g = this.add.graphics()
    g.fillStyle(C.paper, 1)
    g.fillRoundedRect(20, 92, 600, 278, 18)
    g.lineStyle(1, C.line, 1)
    g.strokeRoundedRect(20, 92, 600, 278, 18)

    for (let y = 124; y < 300; y += 34) {
      g.lineStyle(1, C.line, 0.3)
      g.lineBetween(40, y, 600, y)
    }

    g.fillStyle(C.paper2, 1)
    g.fillRoundedRect(524, 118, 88, 72, 4)
    g.lineStyle(2, 0xffffff, 0.9)
    g.strokeRoundedRect(530, 124, 76, 60, 2)
    g.fillStyle(C.teal, 0.85)
    g.fillCircle(558, 150, 18)
    g.fillStyle(C.accent, 0.85)
    g.beginPath()
    g.arc(582, 164, 16, Math.PI, Math.PI * 2, false)
    g.lineTo(582, 164)
    g.closePath()
    g.fillPath()
    g.lineStyle(2, C.gold, 0.9)
    g.lineBetween(538, 176, 596, 140)
    g.fillStyle(C.paper, 1)
    g.fillCircle(558, 150, 7)
  }

  private drawDesk() {
    const g = this.add.graphics()
    g.fillStyle(C.ink, 0.06)
    g.fillEllipse(140, 360, 170, 10)
    g.fillEllipse(490, 360, 170, 10)

    g.fillStyle(0xe4dccd, 1)
    g.fillRoundedRect(32, 326, 576, 34, 7)
    g.lineStyle(1, C.line, 1)
    g.lineBetween(40, 326, 600, 326)
    g.fillStyle(0xf7f2e8, 1)
    g.fillRoundedRect(32, 326, 576, 6, 3)
    g.fillStyle(0xded4c1, 1)
    g.fillRoundedRect(32, 342, 576, 16, 5)
    g.lineStyle(1, 0xffffff, 0.45)
    g.lineBetween(42, 344, 598, 344)

    g.fillStyle(C.card, 1)
    g.fillRoundedRect(76, 306, 24, 22, 4)
    g.lineStyle(2, C.card, 1)
    g.beginPath()
    g.arc(102, 316, 7, -Math.PI / 2, Math.PI / 2, false)
    g.strokePath()
    g.fillStyle(0x6b4a3a, 0.9)
    g.fillEllipse(88, 308, 18, 4)
    g.lineStyle(1.5, C.muted, 0.45)
    g.beginPath()
    g.moveTo(84, 300)
    g.lineTo(81, 292)
    g.strokePath()
    g.beginPath()
    g.moveTo(92, 300)
    g.lineTo(90, 290)
    g.strokePath()

    g.fillStyle(0xa88a64, 1)
    g.fillRoundedRect(316, 306, 30, 20, 4)
    g.fillStyle(0x3d6b4f, 0.95)
    g.fillEllipse(322, 295, 14, 28)
    g.fillEllipse(334, 290, 13, 33)
    g.fillEllipse(345, 300, 12, 24)
    g.lineStyle(1.5, 0x2f5540, 1)
    g.lineBetween(331, 310, 331, 287)

    g.fillStyle(0xffffff, 0.85)
    g.fillRoundedRect(394, 310, 54, 7, 2)
    g.fillStyle(0xf3ecdf, 1)
    g.fillRoundedRect(397, 304, 54, 7, 2)
    g.fillStyle(0xffffff, 0.95)
    g.fillRoundedRect(392, 316, 54, 7, 2)
    g.lineStyle(1, C.line, 1)
    g.lineBetween(400, 318, 430, 318)
  }

  private buildPresenter() {
    const container = this.add.container(128, 344)
    const g = this.add.graphics()

    g.fillStyle(C.accent, 1)
    g.fillRoundedRect(-44, -78, 88, 82, 22)
    g.fillStyle(C.accentDark, 1)
    g.fillRoundedRect(-44, -24, 88, 28, 14)
    g.fillStyle(0xffffff, 0.12)
    g.fillRoundedRect(-38, -72, 22, 40, 10)

    g.fillStyle(C.cream, 0.95)
    g.fillTriangle(-12, -78, 12, -78, 0, -63)

    g.fillStyle(0xd9a77c, 1)
    g.fillRoundedRect(-7, -90, 14, 18, 4)

    g.fillCircle(25, -106, 5)
    g.fillCircle(4, -110, 30)

    g.fillStyle(0x2a211b, 1)
    g.beginPath()
    g.arc(4, -114, 30, Math.PI * 0.93, Math.PI * 2.07, false)
    g.lineTo(4, -114)
    g.closePath()
    g.fillPath()
    g.fillRoundedRect(-18, -142, 42, 12, 6)
    g.fillRoundedRect(-25, -120, 8, 18, 3)
    g.lineStyle(1.5, 0xffffff, 0.14)
    g.beginPath()
    g.arc(4, -116, 28, Math.PI * 1.15, Math.PI * 1.55, false)
    g.strokePath()

    g.lineStyle(2.2, C.ink, 0.9)
    g.lineBetween(9, -116, 17, -116)
    g.lineBetween(20, -116, 27, -116)
    g.fillStyle(C.ink, 1)
    g.fillCircle(13, -110, 2.3)
    g.fillCircle(24, -110, 2.3)
    g.lineStyle(1.8, C.ink, 0.8)
    g.beginPath()
    g.moveTo(29, -104)
    g.lineTo(34, -101)
    g.lineTo(29, -98)
    g.strokePath()
    g.beginPath()
    g.arc(14, -96, 7, 0.2, Math.PI * 0.8, false)
    g.strokePath()
    g.fillStyle(0xd9a77c, 1)
    g.fillCircle(-23, -106, 4.5)

    g.lineStyle(16, C.accent, 1)
    g.lineBetween(38, -58, 78, -38)
    g.fillStyle(0xd9a77c, 1)
    g.fillCircle(85, -35, 9)
    g.lineStyle(2, 0xffffff, 0.6)
    g.lineBetween(82, -42, 89, -39)

    g.lineStyle(14, C.accentDark, 1)
    g.lineBetween(-38, -56, -47, -24)
    g.fillStyle(0xd9a77c, 1)
    g.fillCircle(-48, -21, 7)

    container.add(g)
    this.presenter = container
  }

  private buildAudience() {
    const audience = this.level.audience
    const container = this.add.container(486, 344)
    const g = this.add.graphics()

    g.fillStyle(audience.outfit, 1)
    g.fillRoundedRect(-47, -80, 94, 86, 26)
    g.fillStyle(audience.outfitDark, 1)
    g.fillRoundedRect(-45, -28, 90, 30, 14)
    g.fillStyle(0xffffff, 0.08)
    g.fillRoundedRect(-40, -74, 22, 36, 10)

    g.fillStyle(C.cream, 0.95)
    g.fillTriangle(-12, -80, 12, -80, 0, -65)

    if (audience.tie) {
      g.fillStyle(C.gold, 0.95)
      g.fillTriangle(-5, -78, 5, -78, 0, -54)
      g.lineStyle(1, 0x7a5a14, 0.6)
      g.lineBetween(0, -74, 0, -57)
    }
    if (audience.pearls) {
      g.fillStyle(0xf3e9d6, 1)
      for (let index = 0; index < 9; index += 1) {
        const angle = Math.PI * 0.12 + (index / 8) * Math.PI * 0.76
        g.fillCircle(Math.cos(angle) * 19, -80 + Math.sin(angle) * 7, 2.1)
      }
      g.lineStyle(1.4, audience.outfitDark, 1)
      g.lineBetween(-2, -80, -2, -24)
      g.fillStyle(0xf3e9d6, 1)
      g.fillCircle(-2, -48, 2.2)
      g.fillCircle(-2, -38, 2.2)
    }
    if (!audience.tie && !audience.pearls) {
      g.lineStyle(2, C.cream, 0.55)
      g.lineBetween(-16, -80, -8, -52)
      g.lineBetween(16, -80, 8, -52)
      g.fillStyle(C.cream, 0.95)
      g.fillRoundedRect(-25, -58, 16, 20, 3)
      g.fillStyle(C.teal, 0.9)
      g.fillRoundedRect(-22, -54, 10, 3, 1)
      g.fillStyle(C.card, 1)
      g.fillCircle(-18, -45, 2)
    }

    g.fillStyle(audience.skin, 1)
    g.fillRoundedRect(-7, -92, 14, 20, 4)
    g.fillCircle(26, -106, 5)
    g.fillCircle(0, -108, 30)

    g.fillStyle(audience.hair, 1)
    if (audience.hairStyle === 'bun') {
      g.fillCircle(0, -142, 12)
    }
    g.beginPath()
    g.moveTo(-28, -114)
    g.lineTo(-25, -129)
    g.lineTo(-12, -136)
    g.lineTo(8, -135)
    g.lineTo(23, -126)
    g.lineTo(29, -113)
    g.lineTo(20, -118)
    g.lineTo(6, -120)
    g.lineTo(-10, -116)
    g.closePath()
    g.fillPath()
    g.fillRoundedRect(-29, -122, 8, 20, 3)
    if (audience.hairStyle === 'gray') {
      g.fillRoundedRect(21, -122, 8, 18, 3)
      g.lineStyle(1.5, 0xffffff, 0.22)
      g.beginPath()
      g.arc(0, -112, 25, Math.PI * 1.15, Math.PI * 1.6, false)
      g.strokePath()
    }
    if (audience.pearls) {
      g.fillStyle(C.gold, 0.9)
      g.fillCircle(24, -101, 2)
    }

    g.lineStyle(2.5, audience.outfitDark, 1)
    g.fillStyle(audience.outfitDark, 1)
    g.fillRoundedRect(-40, -42, 80, 16, 8)
    g.fillRoundedRect(-36, -27, 72, 13, 6)
    g.fillStyle(audience.skin, 1)
    g.fillCircle(-31, -35, 5)
    g.fillCircle(31, -31, 5)
    g.lineStyle(1.4, 0xffffff, 0.18)
    g.lineBetween(-34, -39, 34, -39)

    this.faceGfx = this.add.graphics()
    container.add(g)
    container.add(this.faceGfx)
    this.audienceContainer = container
    this.paintMood('thought')

    if (!this.reducedMotion) {
      container.setAlpha(0)
      container.setY(354)
      this.tweens.add({
        targets: container,
        alpha: 1,
        y: 344,
        duration: 380,
        ease: 'Cubic.easeOut',
      })
    }
  }

  private paintMood(mood: Mood) {
    const audience = this.level.audience
    const g = this.faceGfx
    g.clear()
    g.lineStyle(2.2, C.ink, 0.92)
    g.fillStyle(C.ink, 0.95)

    const eyeY = -114
    if (mood === 'happy') {
      g.beginPath()
      g.arc(-18, eyeY + 1, 4.8, Math.PI * 1.05, Math.PI * 1.95, false)
      g.strokePath()
      g.beginPath()
      g.arc(-5, eyeY + 1, 4.8, Math.PI * 1.05, Math.PI * 1.95, false)
      g.strokePath()
    } else if (mood === 'confused') {
      g.strokeCircle(-18, eyeY, 4.4)
      g.fillCircle(-18, eyeY, 1.8)
      g.lineBetween(-9, eyeY, -1, eyeY)
    } else if (mood === 'annoyed') {
      g.lineBetween(-23, eyeY - 1, -13, eyeY + 1)
      g.lineBetween(-10, eyeY + 1, 0, eyeY - 1)
    } else {
      g.fillCircle(-18, eyeY, 2.4)
      g.fillCircle(-5, eyeY, 2.4)
    }

    g.lineStyle(2, C.ink, 0.8)
    if (mood === 'thought') {
      g.lineBetween(-26, eyeY - 10, -15, eyeY - 13)
      g.lineBetween(-10, eyeY - 10, 0, eyeY - 10)
    } else if (mood === 'confused') {
      g.lineBetween(-26, eyeY - 10, -14, eyeY - 14)
      g.lineBetween(-10, eyeY - 14, 0, eyeY - 10)
    } else if (mood === 'annoyed') {
      g.lineBetween(-26, eyeY - 14, -14, eyeY - 10)
      g.lineBetween(-10, eyeY - 10, 0, eyeY - 14)
    } else if (mood === 'happy') {
      g.lineBetween(-26, eyeY - 13, -14, eyeY - 15)
      g.lineBetween(-10, eyeY - 15, 0, eyeY - 12)
    } else {
      g.lineBetween(-26, eyeY - 11, -14, eyeY - 11)
      g.lineBetween(-10, eyeY - 11, 0, eyeY - 11)
    }

    g.lineStyle(2.1, C.ink, 0.85)
    if (mood === 'happy') {
      g.beginPath()
      g.arc(-13, -99, 8, 0.15, Math.PI * 0.85, false)
      g.strokePath()
    } else if (mood === 'confused') {
      g.beginPath()
      g.moveTo(-23, -95)
      g.lineTo(-18, -97)
      g.lineTo(-14, -95)
      g.lineTo(-9, -97)
      g.lineTo(-5, -95)
      g.strokePath()
    } else if (mood === 'annoyed') {
      g.beginPath()
      g.moveTo(-22, -94)
      g.lineTo(-12, -98)
      g.strokePath()
    } else if (mood === 'thought') {
      g.strokeCircle(-14, -96, 3)
    } else {
      g.lineBetween(-22, -97, -8, -97)
    }

    g.lineStyle(1.6, C.muted, 0.9)
    g.beginPath()
    g.moveTo(-31, -111)
    g.lineTo(-24, -106)
    g.strokePath()

    if (audience.glasses) {
      g.lineStyle(1.6, C.gold, 0.95)
      g.strokeCircle(-18, eyeY, 7.5)
      g.strokeCircle(-5, eyeY, 7)
      g.lineBetween(-11, eyeY, -9, eyeY)
      g.lineBetween(-25, eyeY - 1, -31, eyeY - 2)
      g.lineBetween(2, eyeY - 1, 24, eyeY - 3)
    }
  }

  private react(mood: Mood) {
    this.paintMood(mood)
    if (this.reducedMotion) return
    this.tweens.killTweensOf(this.audienceContainer)
    if (mood === 'happy') {
      this.tweens.add({
        targets: this.audienceContainer,
        y: 332,
        scaleX: 1.02,
        scaleY: 1.02,
        duration: 160,
        yoyo: true,
        ease: 'Sine.easeOut',
      })
    } else if (mood === 'annoyed') {
      this.tweens.add({
        targets: this.audienceContainer,
        angle: 2,
        duration: 90,
        yoyo: true,
        repeat: 2,
        ease: 'Sine.easeInOut',
        onComplete: () => this.audienceContainer.setAngle(0),
      })
    } else if (mood === 'confused') {
      this.tweens.add({
        targets: this.audienceContainer,
        angle: -2,
        duration: 110,
        yoyo: true,
        repeat: 1,
        ease: 'Sine.easeInOut',
        onComplete: () => this.audienceContainer.setAngle(0),
      })
    } else {
      this.tweens.add({
        targets: this.audienceContainer,
        y: 338,
        duration: 150,
        yoyo: true,
        ease: 'Sine.easeOut',
      })
    }
  }

  private presenterGesture() {
    if (this.reducedMotion) return
    this.tweens.killTweensOf(this.presenter)
    this.tweens.add({
      targets: this.presenter,
      x: 140,
      y: 338,
      angle: -1.2,
      duration: 220,
      yoyo: true,
      ease: 'Sine.easeInOut',
    })
  }

  private buildConcern() {
    const container = this.add.container(320, 132)
    const g = this.add.graphics()
    container.add(g)
    const two = Boolean(this.level.second)

    const drawCard = (
      x: number,
      width: number,
      title: string,
      glyphs: Glyph[],
    ) => {
      g.fillStyle(C.card, 1)
      g.fillRoundedRect(x, -34, width, 68, 15)
      g.lineStyle(1.4, C.line, 1)
      g.strokeRoundedRect(x, -34, width, 68, 15)
      container.add(
        this.add.text(x + 12, -27, title, {
          fontFamily: FONT_MONO,
          fontSize: '9px',
          color: HEX.dim,
        }),
      )

      const chips: Glyph[] = [...glyphs, 'question']
      const step = 38
      const start = x + width / 2 - ((chips.length - 1) * step) / 2
      chips.forEach((glyph, index) => {
        const cx = start + index * step
        const isQuestion = glyph === 'question'
        g.fillStyle(isQuestion ? 0xf8e6df : C.paper2, 1)
        g.fillCircle(cx, 11, 15)
        g.lineStyle(1, isQuestion ? C.accent : C.line, isQuestion ? 0.55 : 1)
        g.strokeCircle(cx, 11, 15)
        drawGlyph(g, glyph, cx, 11, 19, isQuestion ? C.accentDark : C.ink, 0.95)
      })
      g.fillStyle(C.line, 0.9)
      g.fillCircle(x + width - 14, 38, 3)
      g.fillCircle(x + width - 5, 46, 2)
    }

    if (two && this.level.second) {
      drawCard(-200, 196, this.level.audience.tag, this.level.concern)
      drawCard(4, 196, this.level.second.tag, this.level.second.concern)
    } else {
      drawCard(-98, 196, this.level.audience.tag, this.level.concern)
    }

    this.concern = container
    if (!this.reducedMotion) {
      container.setAlpha(0)
      container.setScale(0.9)
      this.tweens.add({
        targets: container,
        alpha: 1,
        scale: 1,
        duration: 260,
        delay: 280,
        ease: 'Back.easeOut',
      })
    }
  }

  private hideConcern() {
    if (!this.concern.visible) return
    this.tweens.killTweensOf(this.concern)
    if (this.reducedMotion) {
      this.concern.setVisible(false)
      return
    }
    this.tweens.add({
      targets: this.concern,
      alpha: 0,
      duration: 150,
      onComplete: () => this.concern.setVisible(false),
    })
  }

  private buildBubble() {
    this.bubble = this.add.container(280, 106).setVisible(false)
    this.bubbleBg = this.add.graphics()
    this.bubbleText = this.add.text(18, 16, '', {
      fontFamily: FONT_SANS,
      fontSize: '20px',
      color: HEX.ink,
      wordWrap: { width: BUBBLE_W - 34, useAdvancedWrap: true },
      lineSpacing: 3,
    })
    this.thinkingDots = this.add.container(0, 0).setVisible(false)
    for (let index = 0; index < 3; index += 1) {
      const dot = this.add.circle(30 + index * 22, 34, 5, C.muted, 0.8)
      this.thinkingDots.add(dot)
    }
    this.bubble.add([this.bubbleBg, this.bubbleText, this.thinkingDots])
  }

  private popBubble() {
    if (this.reducedMotion) {
      this.bubble.setAlpha(1).setScale(1)
      return
    }
    this.tweens.killTweensOf(this.bubble)
    this.bubble.setAlpha(0)
    this.bubble.setScale(0.92)
    this.tweens.add({
      targets: this.bubble,
      alpha: 1,
      scale: 1,
      duration: 190,
      ease: 'Back.easeOut',
    })
  }

  private showThinking() {
    this.bubble.setVisible(true)
    this.bubbleText.setVisible(false)
    this.thinkingDots.setVisible(true)
    this.drawBubbleBg(60, 'neutral')
    this.bubble.setY(214 - 60)
    this.popBubble()
    this.startThinkingDots()
    this.playListen()
  }

  private startThinkingDots() {
    if (this.reducedMotion) return
    this.thinkingTweens.forEach((tween) => tween.stop())
    this.thinkingTweens = []
    this.thinkingDots.each((child: Phaser.GameObjects.GameObject, index: number) => {
      const dot = child as Phaser.GameObjects.Arc
      const tween = this.tweens.add({
        targets: dot,
        alpha: 0.25,
        scale: 0.7,
        duration: 320,
        delay: index * 110,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
      this.thinkingTweens.push(tween)
    })
  }

  private showRetell(verdict: Verdict) {
    this.thinkingTweens.forEach((tween) => tween.stop())
    this.thinkingTweens = []
    this.thinkingDots.setVisible(false)
    this.bubbleText.setVisible(true)
    this.bubbleText.setText(this.level.retell[verdict.reason])
    this.bubbleText.setColor(
      verdict.success ? HEX.green : verdict.score >= 60 ? HEX.ink : HEX.red,
    )
    const height = Phaser.Math.Clamp(this.bubbleText.height + 26, 76, 132)
    const tone = verdict.success ? 'clear' : verdict.score >= TARGET ? 'neutral' : 'wrong'
    this.drawBubbleBg(height, tone)
    this.bubble.setY(214 - height)
    this.lastLine = this.level.retell[verdict.reason]
    this.popBubble()
  }

  private drawBubbleBg(height: number, tone: 'neutral' | 'clear' | 'wrong') {
    const fill = tone === 'clear' ? 0xe8f1ea : tone === 'wrong' ? 0xf9e8e1 : C.card
    const stroke = tone === 'clear' ? C.green : tone === 'wrong' ? C.accent : C.line
    const g = this.bubbleBg
    const tailX = 238
    g.clear()
    g.fillStyle(fill, 1)
    g.fillRoundedRect(0, 0, BUBBLE_W, height, 16)
    g.fillTriangle(tailX, height - 1, tailX + 22, height - 1, tailX + 11, height + 14)
    g.lineStyle(1.4, stroke, 0.9)
    g.strokeRoundedRect(0, 0, BUBBLE_W, height, 16)
    g.lineBetween(tailX, height - 1, tailX + 11, height + 14)
    g.lineBetween(tailX + 11, height + 14, tailX + 22, height - 1)
  }

  private applyVerdict() {
    const verdict = this.verdict
    if (!verdict) return
    this.animateMeter(verdict.score)
    if (verdict.success) {
      this.react('happy')
    } else if (verdict.reason === 'jargon' || verdict.reason === 'noise') {
      this.react('annoyed')
    } else if (verdict.reason === 'missingAsk') {
      this.react('thought')
    } else {
      this.react('confused')
    }

    if (verdict.success) {
      this.phase = 'clear'
      this.timerPulse?.stop()
      this.timerPulse = undefined
      this.stars = starsFor(this.attempts)
      this.levelScore = scoreForLevel(verdict, this.timeLeftMs, this.attempts)
      this.timeLeftMs = Math.max(this.timeLeftMs, 0)
      this.notice = ''
      this.lastSecond = Math.ceil(this.timeLeftMs / 1000)
      this.updateTimer()
      this.updateStatus()
      this.report()
      this.playClear()
      this.playPropAction()
      this.burstSuccess()
      this.later(650, () => this.showClearOverlay())
      return
    }

    this.timeLeftMs = Math.max(0, this.timeLeftMs - PENALTY_MS)
    this.lastSecond = Math.ceil(this.timeLeftMs / 1000)
    this.updateTimer()
    this.showPenalty()
    this.playFail()
    if (!this.reducedMotion) this.cameras.main.shake(120, 0.004)
    this.notice = REASON_COPY[verdict.reason]
    this.updateStatus()
    this.report()

    if (this.timeLeftMs <= 0) {
      this.later(900, () => this.fail())
      return
    }

    this.later(780, () => {
      this.phase = 'pick'
      this.setTilesEnabled(true)
      this.updateStatus()
      this.report()
    })
  }

  private showPenalty() {
    if (this.reducedMotion) return
    const label = this.add
      .text(596, 34, '−5 с', {
        fontFamily: FONT_MONO,
        fontSize: '15px',
        color: '#f0a184',
      })
      .setOrigin(1, 0)
    this.tweens.add({
      targets: label,
      y: 18,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    })
  }

  private animateMeter(target: number) {
    const from = this.understanding
    this.understanding = target
    if (this.reducedMotion || Math.abs(target - from) < 1) {
      this.drawMeter(target)
      return
    }
    const proxy = { value: from }
    this.tweens.add({
      targets: proxy,
      value: target,
      duration: 720,
      ease: 'Cubic.easeOut',
      onUpdate: () => this.drawMeter(proxy.value),
      onComplete: () => this.drawMeter(target),
    })
  }

  private drawMeter(value: number) {
    const g = this.meterGfx
    g.clear()
    const left = 380
    const top = 62
    const width = 236
    const gap = 2
    const segment = (width - gap * 9) / 10
    const color = value >= TARGET ? C.teal : value >= 45 ? C.gold : C.accent
    for (let index = 0; index < 10; index += 1) {
      const x = left + index * (segment + gap)
      g.fillStyle(0x2a3a41, 1)
      g.fillRoundedRect(x, top, segment, 8, 2)
      const fill = Phaser.Math.Clamp((value - index * 10) / 10, 0, 1)
      if (fill > 0) {
        g.fillStyle(color, 1)
        g.fillRoundedRect(x, top, Math.max(2, segment * fill), 8, 2)
      }
    }
    const markerX = left + width * 0.8
    g.lineStyle(1, C.cream, 0.45)
    g.lineBetween(markerX, top - 3, markerX, top + 11)
    this.meterValueText.setText(String(Math.round(value)))
    this.meterValueText.setColor(
      value >= TARGET ? '#8fd0c2' : value >= 45 ? '#e8b86a' : '#f0a184',
    )
  }

  private updateTimer() {
    this.timerText.setText(formatClock(this.timeLeftMs))
    const low = this.timeLeftMs <= 10_000
    this.timerText.setColor(low ? '#f0a184' : HEX.cream)
    if (low && !this.timerPulse && !this.reducedMotion) {
      this.timerPulse = this.tweens.add({
        targets: this.timerText,
        scale: 1.05,
        duration: 480,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      })
    }
  }

  private updateHud() {
    this.updateTimer()
    this.drawMeter(this.understanding)
    this.selectedText.setText(`${this.selected.size} / ${this.level.maxTiles}`)
  }

  private updateStatus() {
    this.selectedText.setText(`${this.selected.size} / ${this.level.maxTiles}`)
    let text = ''
    if (this.notice) {
      text = this.notice
    } else if (this.phase === 'pick') {
      if (this.selected.size === 0) text = `${MIN_TILES}–${this.level.maxTiles}`
      else if (this.selected.size < MIN_TILES) text = `+${MIN_TILES - this.selected.size}`
      else text = '▶'
    } else if (this.phase === 'explaining') {
      text = '…'
    } else if (this.phase === 'clear') {
      text = '✓'
    } else {
      text = 'TIME'
    }
    this.statusText.setText(text)
    this.statusText.setColor(this.notice && this.phase === 'pick' ? '#f0a184' : HEX.cream)
  }

  private buildProp() {
    const g = this.add.graphics()
    const dynamic = this.add.graphics()
    this.propDynamic = dynamic

    if (this.level.prop === 'switch') {
      g.fillStyle(0x1c2b31, 1)
      g.fillRoundedRect(558, 214, 54, 68, 9)
      g.lineStyle(1.2, 0x36505a, 1)
      g.strokeRoundedRect(558, 214, 54, 68, 9)
      g.fillStyle(0x2b3f46, 1)
      g.fillRoundedRect(566, 224, 38, 46, 5)
      dynamic.setPosition(585, 0)
      this.drawLoad(0.92)
      g.fillStyle(0xe88a6d, 1)
      g.fillCircle(568, 222, 3.5)
      const lever = this.add.container(585, 276).setAngle(-26)
      const leverArm = this.add.rectangle(0, -11, 5, 22, C.cream, 1).setOrigin(0.5, 0)
      leverArm.setStrokeStyle(1, C.ink, 0.2)
      const knob = this.add.circle(0, -23, 5, C.accent, 1)
      lever.add([leverArm, knob])
      this.lever = lever
    } else if (this.level.prop === 'stamp') {
      g.fillStyle(C.paper2, 1)
      g.fillRoundedRect(550, 300, 60, 30, 4)
      g.lineStyle(1, C.line, 1)
      g.strokeRoundedRect(550, 300, 60, 30, 4)
      g.fillStyle(0xffffff, 0.6)
      g.fillRect(556, 306, 30, 3)
      g.fillRect(556, 312, 20, 3)
      dynamic.setPosition(580, 292)
      this.drawBill(0.92)
      this.stamp = this.add.container(592, 286)
      const stampG = this.add.graphics()
      stampG.fillStyle(0x6b4a3a, 1)
      stampG.fillRoundedRect(-3, -18, 6, 18, 2)
      stampG.fillStyle(0x8a634f, 1)
      stampG.fillRoundedRect(-11, 0, 22, 8, 2)
      stampG.fillStyle(0x9c7259, 1)
      stampG.fillRoundedRect(-6, -23, 12, 6, 2)
      this.stamp.add(stampG)
    } else {
      g.fillStyle(0x1c2b31, 1)
      g.fillRoundedRect(567, 282, 38, 56, 8)
      g.lineStyle(1.2, 0x36505a, 1)
      g.strokeRoundedRect(567, 282, 38, 56, 8)
      g.fillStyle(0xdbe8e4, 1)
      g.fillRoundedRect(571, 287, 30, 42, 4)
      dynamic.setPosition(586, 306)
      this.drawPhoneLock()
      g.fillStyle(C.cream, 0.5)
      g.fillCircle(586, 333, 2)
    }
  }

  private drawLoad(value: number) {
    const g = this.propDynamic
    g.clear()
    g.fillStyle(value > 0.6 ? 0xe88a6d : C.teal, 1)
    g.fillCircle(-17, 222, 3.5)
    const x = 0
    const base = 246
    for (let index = 0; index < 5; index += 1) {
      const h = 8 + value * (8 + index * 4)
      g.fillStyle(value > 0.6 ? C.accent : C.teal, 0.85)
      g.fillRoundedRect(x - 16 + index * 8, base - h, 5, h, 1.5)
    }
  }

  private drawBill(value: number) {
    const g = this.propDynamic
    g.clear()
    for (let index = 0; index < 4; index += 1) {
      const h = 5 + value * (8 + index * 5)
      g.fillStyle(value > 0.7 ? C.accent : C.teal, 0.9)
      g.fillRoundedRect(-24 + index * 13, 19 - h, 8, h, 2)
    }
    if (this.actionDone) {
      g.lineStyle(3, C.green, 1)
      g.beginPath()
      g.moveTo(4, -8)
      g.lineTo(11, -1)
      g.lineTo(22, -16)
      g.strokePath()
    }
  }

  private drawPhoneLock() {
    const g = this.propDynamic
    g.clear()
    if (this.actionDone) {
      g.lineStyle(3, C.green, 1)
      g.beginPath()
      g.moveTo(-8, -2)
      g.lineTo(-2, 5)
      g.lineTo(10, -9)
      g.strokePath()
      g.lineStyle(2, C.green, 0.9)
      g.strokeCircle(0, 0, 20)
    } else {
      g.lineStyle(2.2, C.muted, 1)
      g.strokeRoundedRect(-7, 1, 14, 11, 2)
      g.beginPath()
      g.arc(0, 1, 5, Math.PI, 0, false)
      g.strokePath()
      g.fillStyle(C.muted, 1)
      g.fillCircle(0, 6, 1.5)
    }
  }

  private playPropAction() {
    this.actionDone = true
    if (this.level.prop === 'switch') {
      if (this.lever) {
        this.tweens.add({
          targets: this.lever,
          angle: 28,
          duration: 320,
          ease: 'Back.easeOut',
        })
      }
      const proxy = { value: this.actionValue }
      this.tweens.add({
        targets: proxy,
        value: 0.24,
        duration: 780,
        ease: 'Cubic.easeOut',
        onUpdate: () => this.drawLoad(proxy.value),
        onComplete: () => {
          this.actionValue = 0.24
          this.drawLoad(0.24)
        },
      })
    } else if (this.level.prop === 'stamp') {
      if (this.stamp) {
        this.tweens.add({
          targets: this.stamp,
          y: 310,
          duration: 180,
          ease: 'Cubic.easeIn',
          yoyo: true,
          hold: 90,
          onYoyo: () => {
            this.actionDone = true
            this.drawBill(0.62)
          },
        })
      }
    } else {
      this.actionDone = false
      this.drawPhoneLock()
      this.later(160, () => {
        this.actionDone = true
        this.drawPhoneLock()
        if (!this.reducedMotion) {
          this.tweens.add({
            targets: this.propDynamic,
            alpha: 0.35,
            duration: 180,
            yoyo: true,
            ease: 'Sine.easeOut',
          })
        }
      })
    }
  }

  private burstSuccess() {
    if (this.reducedMotion) return
    const colors = [C.accent, C.teal, C.gold, C.cream]
    for (let index = 0; index < 14; index += 1) {
      const angle = (index / 14) * Math.PI * 2
      const distance = 34 + (index % 4) * 10
      const bit = this.add.circle(484, 238, 2.6 + (index % 3), colors[index % colors.length], 1)
      this.tweens.add({
        targets: bit,
        x: 484 + Math.cos(angle) * distance,
        y: 238 + Math.sin(angle) * distance,
        alpha: 0,
        duration: 520 + (index % 5) * 40,
        ease: 'Cubic.easeOut',
        onComplete: () => bit.destroy(),
      })
    }
    const ring = this.add
      .circle(484, 244, 30)
      .setStrokeStyle(2, C.teal, 0.8)
      .setFillStyle(C.teal, 0)
    this.tweens.add({
      targets: ring,
      scale: 2.2,
      alpha: 0,
      duration: 560,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    })
  }

  private buildTiles() {
    const count = this.level.tiles.length
    const rows = Math.ceil(count / 2)
    const compact = rows >= 4
    const tileHeight = compact ? 58 : 76
    const step = compact ? 66 : 88
    const firstY = compact ? 436 : 446

    this.add.text(22, 382, `ПЛИТКИ · ${MIN_TILES}–${this.level.maxTiles}`, {
      fontFamily: FONT_MONO,
      fontSize: '10px',
      color: HEX.muted,
    })
    this.selectedText = this.add
      .text(618, 382, `0 / ${this.level.maxTiles}`, {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        color: HEX.muted,
      })
      .setOrigin(1, 0)

    this.level.tiles.forEach((tile, index) => {
      const row = Math.floor(index / 2)
      const column = index % 2
      const lastOdd = index === count - 1 && count % 2 === 1
      const cx = lastOdd ? 320 : 168 + column * 304
      const baseY = firstY + row * step
      const container = this.add.container(cx, baseY)
      const bg = this.add.graphics()
      const glyphRadius = compact ? 19 : 24
      const glyph = this.add.graphics().setPosition(-112, 0)
      const label = this.add
        .text(-78, 0, tile.label, {
          fontFamily: FONT_SANS,
          fontSize: compact ? '19px' : '21px',
          color: HEX.ink,
          wordWrap: { width: 188, useAdvancedWrap: true },
        })
        .setOrigin(0, 0.5)
      const badge = this.add
        .text(130, -tileHeight / 2 + 9, String(index + 1), {
          fontFamily: FONT_MONO,
          fontSize: '10px',
          color: HEX.dim,
          padding: { x: 4, y: 2 },
        })
        .setOrigin(1, 0.5)
      container.add([bg, glyph, label, badge])
      const zone = this.add
        .zone(cx, baseY, 292, tileHeight + 8)
        .setInteractive({ useHandCursor: true })
      zone.on('pointerdown', () => this.toggleTile(tile.id))
      zone.on('pointerover', () => this.hoverTile(tile.id, true))
      zone.on('pointerout', () => this.hoverTile(tile.id, false))

      const view: TileView = {
        tile,
        container,
        bg,
        glyph,
        label,
        badge,
        zone,
        baseY,
        height: tileHeight,
        glyphRadius,
        hovered: false,
      }
      this.tiles.push(view)
      this.drawTile(view)
    })

    this.statusText = this.add.text(22, 692, '', {
      fontFamily: FONT_SANS,
      fontSize: '16px',
      color: HEX.cream,
    })
  }

  private drawTile(view: TileView) {
    const selected = this.selected.has(view.tile.id)
    const dimmed =
      this.phase === 'pick' &&
      this.selected.size >= this.level.maxTiles &&
      !selected
    const g = view.bg
    const width = 292
    const height = view.height
    g.clear()
    g.fillStyle(selected ? 0xfff4e9 : C.card, 1)
    g.fillRoundedRect(-width / 2, -height / 2, width, height, 12)
    g.lineStyle(
      selected ? 2.4 : 1.2,
      selected ? C.accent : view.hovered ? C.gold : C.line,
      1,
    )
    g.strokeRoundedRect(-width / 2, -height / 2, width, height, 12)
    if (selected) {
      g.fillStyle(C.accent, 1)
      g.fillRoundedRect(-width / 2 + 8, -height / 2 + 14, 4, height - 28, 2)
    }
    g.fillStyle(selected ? C.accent : C.paper2, 1)
    g.fillCircle(-112, 0, view.glyphRadius)
    g.lineStyle(1, selected ? C.accentDark : C.line, 0.9)
    g.strokeCircle(-112, 0, view.glyphRadius)

    view.glyph.clear()
    drawGlyph(
      view.glyph,
      view.tile.glyph,
      0,
      0,
      view.glyphRadius + 6,
      selected ? C.cream : C.ink,
      0.95,
    )
    view.label.setColor(selected ? HEX.accentDark : HEX.ink)
    view.badge.setText(String(this.level.tiles.indexOf(view.tile) + 1))
    view.badge.setColor(selected ? '#fffaf1' : HEX.dim)
    view.badge.setBackgroundColor(selected ? '#b44327' : 'rgba(0,0,0,0)')
    view.container.setAlpha(dimmed ? 0.5 : 1)
  }

  private hoverTile(id: string, hovered: boolean) {
    if (!this.alive || this.phase !== 'pick') return
    const view = this.tiles.find((entry) => entry.tile.id === id)
    if (!view) return
    const dimmed = this.selected.size >= this.level.maxTiles && !this.selected.has(id)
    if (dimmed) return
    view.hovered = hovered
    this.drawTile(view)
    if (this.reducedMotion) return
    this.tweens.killTweensOf(view.container)
    const lift = (hovered ? 3 : 0) + (this.selected.has(id) ? 2 : 0)
    this.tweens.add({
      targets: view.container,
      y: view.baseY - lift,
      duration: 110,
      ease: 'Cubic.easeOut',
    })
  }

  private setTilesEnabled(enabled: boolean) {
    if (!this.alive) return
    this.tiles.forEach((view) => {
      if (enabled) view.zone.setInteractive({ useHandCursor: true })
      else view.zone.disableInteractive()
      this.drawTile(view)
    })
  }

  private showClearOverlay() {
    if (this.phase !== 'clear') return
    this.showOverlay(isBossLevel(this.level) ? 'final' : 'clear')
  }

  private fail() {
    if (this.phase === 'failed' || this.phase === 'clear') return
    this.phase = 'failed'
    this.flowCalls.forEach((event) => event.remove(false))
    this.flowCalls = []
    this.timerPulse?.stop()
    this.timerPulse = undefined
    this.setTilesEnabled(false)
    this.updateStatus()
    this.report()
    this.playTimeout()
    if (!this.reducedMotion) this.cameras.main.shake(200, 0.006)
    this.showOverlay('failed')
  }

  private showOverlay(kind: 'clear' | 'failed' | 'final') {
    this.overlay?.destroy(true)
    const container = this.add.container(0, 0).setDepth(50)
    const scrim = this.add.rectangle(0, 0, W, H, 0x08131a, 0.62).setOrigin(0, 0)
    container.add(scrim)

    const cx = W / 2
    const cy = 360
    const width = 400
    const height = 282
    const plate = this.add.graphics()
    plate.fillStyle(C.paper, 1)
    plate.fillRoundedRect(cx - width / 2, cy - height / 2, width, height, 20)
    plate.lineStyle(
      1.5,
      kind === 'failed' ? C.accent : kind === 'final' ? C.gold : C.teal,
      0.8,
    )
    plate.strokeRoundedRect(cx - width / 2, cy - height / 2, width, height, 20)
    container.add(plate)

    const eyebrow =
      kind === 'final' ? 'ФИНАЛ' : kind === 'failed' ? 'ВРЕМЯ' : `СЛУШАТЕЛЬ · ${chapterRoman(this.level.chapter)}`
    container.add(
      this.add
        .text(cx, cy - 104, eyebrow, {
          fontFamily: FONT_MONO,
          fontSize: '10px',
          color: kind === 'failed' ? '#9a351e' : '#4b675d',
        })
        .setOrigin(0.5),
    )

    const title = kind === 'failed' ? '✕' : kind === 'final' ? '★' : '✓'
    container.add(
      this.add
        .text(cx, cy - 72, title, {
          fontFamily: FONT_SERIF,
          fontSize: '36px',
          color: HEX.ink,
        })
        .setOrigin(0.5),
    )

    const subtitle =
      kind === 'failed'
        ? 'TIME'
        : kind === 'final'
          ? `${this.level.action} · ${this.levelScore} ${scoreNoun(this.levelScore)}`
          : this.level.action
    container.add(
      this.add
        .text(cx, cy - 24, subtitle, {
          fontFamily: FONT_SANS,
          fontSize: '16px',
          color: kind === 'failed' ? HEX.red : '#24513d',
          align: 'center',
          wordWrap: { width: 340, useAdvancedWrap: true },
        })
        .setOrigin(0.5),
    )

    const starsGfx = this.add.graphics()
    if (kind === 'failed') {
      container.add(
        this.add
          .text(cx, cy + 24, '0 / 3', {
            fontFamily: FONT_MONO,
            fontSize: '11px',
            color: '#8a6a58',
          })
          .setOrigin(0.5),
      )
    } else {
      for (let index = 0; index < 3; index += 1) {
        this.drawStar(starsGfx, cx - 42 + index * 42, cy + 26, 13, index < this.stars)
      }
    }
    container.add(starsGfx)

    const hint = kind === 'failed' ? '↻' : kind === 'final' ? '▦' : '▶'
    container.add(
      this.add
        .text(cx, cy + 96, hint, {
          fontFamily: FONT_MONO,
          fontSize: '16px',
          color: '#6f7d75',
        })
        .setOrigin(0.5),
    )

    if (!this.reducedMotion) {
      container.setAlpha(0)
      container.setScale(0.95)
      this.tweens.add({
        targets: container,
        alpha: 1,
        scale: 1,
        duration: 220,
        ease: 'Back.easeOut',
      })
    }
    this.overlay = container
  }

  private drawStar(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    radius: number,
    filled: boolean,
  ) {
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
      g.lineStyle(1.4, 0x8b947f, 0.7)
      g.strokePath()
    }
  }

  private flyTokens(views: TileView[]) {
    if (this.reducedMotion) return
    views.forEach((view, index) => {
      const token = this.add.container(view.container.x, view.container.y)
      const circle = this.add.circle(0, 0, 15, C.accent, 0.95)
      const glyph = this.add.graphics()
      drawGlyph(glyph, view.tile.glyph, 0, 0, 18, C.cream, 1)
      token.add([circle, glyph])
      token.setDepth(40)
      this.tweens.add({
        targets: token,
        x: 484,
        y: 218,
        scale: 0.72,
        alpha: 0.4,
        duration: 440,
        delay: index * 55,
        ease: 'Cubic.easeIn',
        onComplete: () => token.destroy(),
      })
    })
  }

  private report() {
    this.callbacks.onStats({
      level: this.levelIndex,
      levelId: this.level.id,
      chapter: this.level.chapter,
      phase: this.phase,
      tiles: this.level.tiles.map((tile) => ({
        id: tile.id,
        label: tile.label,
        role: tile.role,
        selected: this.selected.has(tile.id),
      })),
      selectedCount: this.selected.size,
      understanding: Math.round(this.understanding),
      attempts: this.attempts,
      stars: this.stars,
      score: this.levelScore,
      maxTiles: this.level.maxTiles,
      lastLine: this.lastLine,
      goal: this.level.goal,
      audience: this.level.audience.name,
      role: this.level.audience.role,
      tag: this.level.audience.tag,
      gender: this.level.audience.gender,
      secondName: this.level.second?.name ?? '',
      secondRole: this.level.second?.role ?? '',
      secondTag: this.level.second?.tag ?? '',
      notice: this.notice,
      boss: Boolean(this.level.boss),
    })
  }

  private ensureAudio(): AudioContext | null {
    if (!this.alive || this.muted) return null
    try {
      if (!this.audio || this.audio.state === 'closed') this.audio = new AudioContext()
      if (this.audio.state === 'suspended') {
        this.audio.resume().catch(() => undefined)
      }
      return this.audio
    } catch {
      return null
    }
  }

  private toneLater(ms: number, callback: () => void) {
    this.time.delayedCall(ms, () => {
      if (this.alive) callback()
    })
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

  private playTile(on: boolean) {
    if (on) this.tone(540, 0.05, 'triangle', 0.026, 700)
    else this.tone(420, 0.05, 'triangle', 0.022, 330)
  }

  private playDeny() {
    this.tone(180, 0.12, 'sine', 0.03, 140)
  }

  private playExplain() {
    this.tone(180, 0.32, 'sine', 0.032, 760)
  }

  private playListen() {
    this.toneLater(120, () => this.tone(620, 0.04, 'sine', 0.012))
    this.toneLater(260, () => this.tone(680, 0.04, 'sine', 0.01))
  }

  private playClear() {
    const notes = [523, 659, 784, 1046]
    notes.forEach((note, index) => {
      this.toneLater(index * 85, () => this.tone(note, 0.2, 'triangle', 0.03))
    })
  }

  private playFail() {
    this.tone(220, 0.24, 'sine', 0.034, 150)
  }

  private playTimeout() {
    this.tone(190, 0.45, 'sine', 0.038, 62)
  }
}

type BridgeApi = {
  explain: () => void
  advance: () => void
  retry: () => void
  toggleTile: (id: string) => void
  setMuted: (muted: boolean) => void
}

function initialStats(levelIndex: number): BridgeStats {
  const level = LEVELS[levelIndex] ?? LEVELS[0]
  return {
    level: levelIndex,
    levelId: level.id,
    chapter: level.chapter,
    phase: 'pick',
    tiles: level.tiles.map((tile) => ({
      id: tile.id,
      label: tile.label,
      role: tile.role,
      selected: false,
    })),
    selectedCount: 0,
    understanding: 0,
    attempts: 0,
    stars: 0,
    score: 0,
    maxTiles: level.maxTiles,
    lastLine: '',
    goal: level.goal,
    audience: level.audience.name,
    role: level.audience.role,
    tag: level.audience.tag,
    gender: level.audience.gender,
    secondName: level.second?.name ?? '',
    secondRole: level.second?.role ?? '',
    secondTag: level.second?.tag ?? '',
    notice: '',
    boss: Boolean(level.boss),
  }
}

type IconName =
  | 'back'
  | 'star'
  | 'sound'
  | 'mute'
  | 'export'
  | 'merge'
  | 'replace'
  | 'reset'
  | 'lock'
  | 'play'
  | 'next'
  | 'retry'
  | 'map'
  | 'check'
  | 'close'
  | 'clock'
  | 'eye'
  | 'reply'
  | 'users'

function Icon({
  name,
  filled = false,
}: {
  name: IconName
  filled?: boolean
}) {
  const paths: Record<IconName, ReactNode> = {
    back: <path d="M15 5l-7 7 7 7" />,
    star: (
      <path
        d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z"
        fill={filled ? 'currentColor' : 'none'}
      />
    ),
    sound: (
      <>
        <path d="M4 9v6h4l5 4V5L8 9H4z" />
        <path d="M16 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 6a8 8 0 0 1 0 12" />
      </>
    ),
    mute: (
      <>
        <path d="M4 9v6h4l5 4V5L8 9H4z" />
        <path d="M16 9l5 6M21 9l-5 6" />
      </>
    ),
    export: (
      <>
        <path d="M12 3v12" />
        <path d="M8 11l4 4 4-4" />
        <path d="M4 17v3h16v-3" />
      </>
    ),
    merge: (
      <>
        <path d="M4 6h5l4 6 4 6h3" />
        <path d="M4 18h5l3-4" />
        <path d="M17 15l3 3-3 3" />
      </>
    ),
    replace: (
      <>
        <path d="M4 8h13l-3-3M20 16H7l3 3" />
      </>
    ),
    reset: (
      <>
        <path d="M4 12a8 8 0 1 0 2.4-5.7" />
        <path d="M4 4v5h5" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="10" width="14" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </>
    ),
    play: <path d="M8 5l11 7-11 7V5z" fill="currentColor" />,
    next: <path d="M5 12h13M13 7l5 5-5 5" />,
    retry: (
      <>
        <path d="M20 12a8 8 0 1 1-2.4-5.7" />
        <path d="M20 4v5h-5" />
      </>
    ),
    map: (
      <>
        <rect x="4" y="4" width="6" height="6" rx="1" />
        <rect x="14" y="4" width="6" height="6" rx="1" />
        <rect x="4" y="14" width="6" height="6" rx="1" />
        <rect x="14" y="14" width="6" height="6" rx="1" />
      </>
    ),
    check: <path d="M5 12l4 4L19 6" />,
    close: <path d="M6 6l12 12M18 6L6 18" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4l3 2" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    reply: (
      <>
        <path d="M9 7L4 12l5 5" />
        <path d="M4 12h9a6 6 0 0 1 6 6v1" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="9" r="3" />
        <circle cx="17" cy="10" r="2.5" />
        <path d="M3 20a6 6 0 0 1 12 0" />
        <path d="M15 20a5 5 0 0 1 6-4.8" />
      </>
    ),
  }

  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  )
}

const TWIST_ICON: Record<'concern' | 'answer' | 'council', IconName> = {
  concern: 'eye',
  answer: 'reply',
  council: 'users',
}

function StarRow({ stars, small = false }: { stars: number; small?: boolean }) {
  return (
    <span className={small ? 'bridge-stars is-small' : 'bridge-stars'} aria-hidden="true">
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
  level: Level
  progress: BridgeProgress
  current: boolean
  onPlay: () => void
}) {
  const view = getBridgeLevelView(progress, level.id)
  const boss = isBossLevel(level)
  const printed = String(level.id).padStart(2, '0')
  const scoreText = view.unlocked ? String(view.completed ? view.bestScore : 0) : ''
  const status = view.unlocked
    ? view.completed
      ? `${view.stars} из 3 звёзд`
      : 'доступен'
    : 'закрыт'
  const description = `${printed}${scoreText ? ` ${scoreText}` : ''}${boss ? ' босс' : ''}. Уровень ${level.id}${
    boss ? ', босс' : ''
  }. ${status}.`

  return (
    <button
      type="button"
      className={`bridge-node ${view.completed ? 'is-done' : ''} ${
        !view.unlocked ? 'is-locked' : ''
      } ${current ? 'is-current' : ''} ${boss ? 'is-boss' : ''}`}
      onClick={onPlay}
      disabled={!view.unlocked}
      aria-current={current ? 'step' : undefined}
      aria-label={description}
    >
      <span className="bridge-node-id">{printed}</span>
      {view.unlocked ? (
        <>
          <StarRow stars={view.stars} small />{' '}
          <span className="bridge-node-score">{view.completed ? view.bestScore : 0}</span>
        </>
      ) : (
        <span className="bridge-node-lock">
          <Icon name="lock" />
        </span>
      )}
      {current && <span className="bridge-current" aria-hidden="true" />}
    </button>
  )
}

function CampaignMap({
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
  progress: BridgeProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: (mode: 'merge' | 'replace') => void
  onReset: () => void
  resetArmed: boolean
  notice: { kind: 'ok' | 'error' | 'info'; text: string } | null
  muted: boolean
  onToggleMute: () => void
}) {
  const nextLevel = getBridgeNextLevel(progress)
  const totalStars = getBridgeTotalStars(progress)
  const totalBest = getBridgeTotalBestScore(progress)

  return (
    <main className="bridge-shell">
      <header className="bridge-top">
        <a href="#/" className="bridge-icon-btn" aria-label="В меню SkillForge">
          <Icon name="back" />
        </a>
        <div className="bridge-brand">
          <span className="bridge-brand-mark" aria-hidden="true">
            ⇄
          </span>
          <span>BRIDGE THE GAP</span>
        </div>
        <div className="bridge-top-actions">
          <span
            className="bridge-stat"
            role="img"
            aria-label={`${totalStars}/${MAX_STARS} звёзд, сумма лучших очков ${totalBest}`}
          >
            <Icon name="star" filled />
            <b>
              {totalStars}/{MAX_STARS}
            </b>
          </span>
          <button
            type="button"
            className="bridge-icon-btn"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <h1 className="visually-hidden">Bridge the Gap — карта кампании</h1>

      <section className="bridge-map" aria-label="Карта уровней Bridge the Gap">
        <div className="bridge-map-bar">
          <div className="bridge-map-tools" role="group" aria-label="Прогресс">
            <button type="button" className="bridge-icon-btn" onClick={onExport} aria-label="Экспорт прогресса">
              <Icon name="export" />
            </button>
            <button
              type="button"
              className="bridge-icon-btn"
              onClick={() => onImport('merge')}
              aria-label="Импорт: объединить"
            >
              <Icon name="merge" />
            </button>
            <button
              type="button"
              className="bridge-icon-btn"
              onClick={() => onImport('replace')}
              aria-label="Импорт: заменить"
            >
              <Icon name="replace" />
            </button>
            <button
              type="button"
              className={`bridge-icon-btn ${resetArmed ? 'is-armed' : ''}`}
              onClick={onReset}
              aria-label={resetArmed ? 'Подтвердить сброс прогресса' : 'Сбросить прогресс'}
            >
              <Icon name="reset" />
            </button>
          </div>
          <span className="bridge-map-best" aria-hidden="true">
            ∑ {totalBest}
          </span>
        </div>

        {notice && (
          <p className={`bridge-notice is-${notice.kind}`} role="status">
            {notice.text}
          </p>
        )}

        {CHAPTERS.map((chapter) => {
          const levels = LEVELS.filter((level) => level.chapter === chapter.id)
          return (
            <section
              className="bridge-chapter"
              key={chapter.id}
              aria-labelledby={`bridge-chapter-${chapter.id}`}
            >
              <div className="bridge-chapter-head">
                <h2 className="bridge-chapter-title" id={`bridge-chapter-${chapter.id}`}>
                  <span className="bridge-chapter-num" aria-hidden="true">
                    {chapterRoman(chapter.id)}
                  </span>
                  <span>{chapter.name}</span>
                </h2>
                <span
                  className={`bridge-twist twist-${chapter.twist}`}
                  role="img"
                  aria-label={chapter.twistLabel}
                  title={chapter.twistLabel}
                >
                  <Icon name={TWIST_ICON[chapter.twist]} />
                </span>
                <span
                  className="bridge-chapter-stars"
                  role="img"
                  aria-label={`${getBridgeChapterStars(progress, chapter.id)}/12 звёзд`}
                >
                  <Icon name="star" filled />
                  <b>{getBridgeChapterStars(progress, chapter.id)}/12</b>
                </span>
              </div>
              <div className="bridge-nodes">
                {levels.map((level) => (
                  <MapNode
                    key={level.id}
                    level={level}
                    progress={progress}
                    current={level.id === nextLevel}
                    onPlay={() => onPlay(level.id)}
                  />
                ))}
              </div>
            </section>
          )
        })}
        <p className="visually-hidden">
          Уровень открывается после звезды на предыдущем. Клавиши на уровне: 1–8 — плитки,
          Space — объяснить, R — заново, M — карта.
        </p>
      </section>
    </main>
  )
}

export default function BridgeGapGame() {
  const host = useRef<HTMLDivElement>(null)
  const apiRef = useRef<BridgeApi | null>(null)
  const mutedRef = useRef(false)
  const resolvedRef = useRef(false)
  const mergeInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const importModeRef = useRef<'merge' | 'replace'>('merge')

  const [progress, setProgress] = useState<BridgeProgress>(() => loadBridgeProgress())
  const progressRef = useRef<BridgeProgress>(progress)
  const [screen, setScreen] = useState<'map' | 'run'>('map')
  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [stats, setStats] = useState<BridgeStats>(() => initialStats(0))
  const [muted, setMuted] = useState(false)
  const [resetArmed, setResetArmed] = useState(false)
  const [notice, setNotice] = useState<{
    kind: 'ok' | 'error' | 'info'
    text: string
  } | null>(null)

  const chapter = chapterById(stats.chapter)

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
    const scene = new BridgeScene(
      {
        onStats: (next) => {
          if (cancelled) return
          setStats(next)
          if (next.phase === 'pick') {
            resolvedRef.current = false
            return
          }
          if (next.phase !== 'clear' || resolvedRef.current) return
          resolvedRef.current = true
          const updated = recordBridgeResult(
            progressRef.current,
            next.levelId,
            next.stars,
            next.score,
          )
          if (updated !== progressRef.current) {
            progressRef.current = updated
            saveBridgeProgress(updated)
            setProgress(updated)
          }
        },
        onExit: () => {
          if (!cancelled) setScreen('map')
        },
        reducedMotion,
      },
      levelIndex,
    )
    scene.setMuted(mutedRef.current)
    apiRef.current = {
      explain: () => scene.requestExplain(),
      advance: () => scene.advance(),
      retry: () => scene.retryLevel(),
      toggleTile: (id) => scene.toggleTile(id),
      setMuted: (value) => scene.setMuted(value),
    }
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: W,
      height: H,
      backgroundColor: '#0c1720',
      scene,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
      render: { antialias: true },
    })
    return () => {
      cancelled = true
      game.destroy(true)
      apiRef.current = null
    }
  }, [screen, levelIndex, round])

  useEffect(() => {
    progressRef.current = progress
  }, [progress])

  function startLevel(levelId: number) {
    const safeIndex = Math.max(0, Math.min(LEVELS.length - 1, levelId - 1))
    resolvedRef.current = false
    setLevelIndex(safeIndex)
    setStats(initialStats(safeIndex))
    setRound((value) => value + 1)
    setScreen('run')
    setNotice(null)
  }

  function exitToMap() {
    setScreen('map')
    setResetArmed(false)
  }

  function retryLevel() {
    apiRef.current?.retry()
  }

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    apiRef.current?.setMuted(next)
  }

  function primaryAction() {
    if (stats.phase === 'clear' || stats.phase === 'failed') {
      apiRef.current?.advance()
      return
    }
    apiRef.current?.explain()
  }

  function exportProgress() {
    downloadBridgeProgress(progress)
    setNotice({ kind: 'ok', text: 'Экспорт готов.' })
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
      const incoming = parseBridgeProgress(text)
      const next =
        importModeRef.current === 'merge'
          ? mergeBridgeProgress(progress, incoming)
          : replaceBridgeProgress(incoming)
      saveBridgeProgress(next)
      setProgress(next)
      setNotice({ kind: 'ok', text: 'Импорт готов.' })
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Файл не прочитан.',
      })
    }
  }

  function resetProgress() {
    if (!resetArmed) {
      setResetArmed(true)
      setNotice({ kind: 'info', text: 'Нажмите сброс ещё раз.' })
      return
    }
    const next = resetBridgeProgress()
    setProgress(next)
    setResetArmed(false)
    setNotice({ kind: 'ok', text: 'Прогресс сброшен.' })
  }

  if (screen === 'map') {
    return (
      <>
        <CampaignMap
          progress={progress}
          onPlay={startLevel}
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

  const busy = stats.phase === 'explaining'
  const canExplain = stats.phase === 'pick' && stats.selectedCount >= MIN_TILES
  const primaryDisabled = stats.phase === 'explaining' || (stats.phase === 'pick' && !canExplain)
  const primaryLabel =
    stats.phase === 'clear'
      ? stats.boss
        ? 'К карте'
        : 'Дальше'
      : stats.phase === 'failed'
        ? 'Ещё раз'
        : busy
          ? 'Слушает'
          : 'Объяснить'
  const primaryIcon: IconName =
    stats.phase === 'clear' ? (stats.boss ? 'map' : 'next') : stats.phase === 'failed' ? 'retry' : busy ? 'clock' : 'play'
  const primaryHint =
    stats.phase === 'pick'
      ? `${stats.selectedCount}/${stats.maxTiles}`
      : stats.phase === 'clear'
        ? `${stats.stars}★`
        : stats.phase === 'failed'
          ? '↻'
          : '…'

  const announcement =
    stats.phase === 'clear'
      ? `${stats.audience}${stats.secondName ? ` и ${stats.secondName}` : ''} ${
          stats.gender === 'f' ? 'поняла' : 'понял'
        }. ${stats.lastLine} ${stats.stars} из 3 звёзд, ${stats.score} ${scoreNoun(stats.score)}.`
      : stats.phase === 'failed'
        ? 'Время вышло. Нажмите R, чтобы попробовать снова.'
        : stats.phase === 'explaining'
          ? `${stats.audience} пересказывает.`
          : `Выбрано ${stats.selectedCount} ${tileNoun(stats.selectedCount)}. ${
              stats.notice ? `${stats.notice} ` : ''
            }${stats.lastLine ? `Пересказ: ${stats.lastLine} ` : ''}Понимание ${
              stats.understanding
            } из 100.`

  const tileList = stats.tiles
    .map((tile, index) => `${index + 1}. ${tile.label} — ${tile.selected ? 'выбрана' : 'нет'}`)
    .join('. ')
  const totalStars = getBridgeTotalStars(progress)

  return (
    <main className="bridge-shell">
      <header className="bridge-top bridge-run-top">
        <button
          type="button"
          className="bridge-icon-btn"
          onClick={exitToMap}
          aria-label="К карте уровней"
        >
          <Icon name="map" />
        </button>
        <div className="bridge-brand">
          <span className="bridge-brand-mark" aria-hidden="true">
            ⇄
          </span>
          <span>BRIDGE</span>
        </div>
        <span className="bridge-run-meta" aria-hidden="true">
          {chapterRoman(chapter.id)} · {String(stats.levelId).padStart(2, '0')}/{TOTAL_LEVELS}
        </span>
        <div className="bridge-top-actions">
          <span
            className="bridge-stat"
            role="img"
            aria-label={`${totalStars}/${MAX_STARS} звёзд`}
          >
            <Icon name="star" filled />
            <b>
              {totalStars}/{MAX_STARS}
            </b>
          </span>
          <button
            type="button"
            className="bridge-icon-btn"
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <h1 className="visually-hidden">
        Bridge the Gap — уровень {stats.levelId}: {stats.goal}
        {stats.secondName ? ` Второй слушатель: ${stats.secondName}.` : ''}
      </h1>

      <section
        className="bridge-stage"
        ref={host}
        aria-label={`Сцена разговора. Собеседник: ${stats.audience}, ${stats.role}.`}
        aria-describedby="bridge-help"
      >
        <div id="bridge-help" className="visually-hidden">
          <p>
            {stats.goal} Собеседник перескажет выбранные плитки. Выберите от {MIN_TILES} до{' '}
            {stats.maxTiles} плиток клавишами 1–8. Нажмите Space или кнопку «Объяснить».
            R — попробовать уровень заново, M — карта. Плитки: {tileList}.
          </p>
          {stats.secondName && (
            <p>
              Второй слушатель: {stats.secondName}, {stats.secondRole}. Нужны обе просьбы.
            </p>
          )}
        </div>
      </section>

      <div className="bridge-console">
        <div className="bridge-goal">
          <span className="bridge-goal-kicker">
            {chapter.name} ·{' '}
            {stats.secondName
              ? `${stats.audience} + ${stats.secondName}`
              : chapter.twistLabel}
          </span>
          <p>{stats.goal}</p>
          {(stats.notice || stats.phase === 'failed') && (
            <p className="bridge-reason" role="status">
              {stats.notice || 'Время вышло.'}
            </p>
          )}
        </div>

        <button
          type="button"
          className="bridge-cta"
          onClick={primaryAction}
          disabled={primaryDisabled}
          aria-label={`${primaryLabel} ${primaryHint}`}
        >
          <Icon name={primaryIcon} />
          <small aria-hidden="true">{primaryHint}</small>
        </button>

        <div className="bridge-tools">
          <button
            type="button"
            className="bridge-tool"
            onClick={retryLevel}
            aria-label="Начать уровень заново"
          >
            <Icon name="retry" />
          </button>
        </div>
      </div>

      <div
        className="bridge-dock"
        role="group"
        aria-label={`Плитки. Выберите от ${MIN_TILES} до ${stats.maxTiles}`}
      >
        {stats.tiles.map((tile, index) => {
          const selected = tile.selected
          const unavailable =
            stats.phase !== 'pick' ||
            (!selected && stats.selectedCount >= stats.maxTiles)
          return (
            <button
              key={tile.id}
              type="button"
              className={`bridge-tile ${selected ? 'is-selected' : ''}`}
              onClick={() => apiRef.current?.toggleTile(tile.id)}
              disabled={unavailable}
              aria-pressed={selected}
              aria-label={`${index + 1}. ${tile.label}${selected ? ', выбрана' : ''}`}
            >
              <span aria-hidden="true">{index + 1}</span>
            </button>
          )
        })}
      </div>

      <p className="bridge-keys visually-hidden">
        1–8 плитки · Space объяснить · R заново · M карта · максимум {stats.maxTiles}
      </p>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </main>
  )
}

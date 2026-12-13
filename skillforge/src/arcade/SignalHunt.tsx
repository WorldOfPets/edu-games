import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import Phaser from 'phaser'
import {
  CHAPTERS,
  DEFAULT_WINDOW_INDEX,
  LEVELS,
  MAX_STARS,
  SAMPLE_COUNT,
  SWEEP_MS,
  TOTAL_LEVELS,
  WINDOWS,
  applyWrongClaim,
  buildTrace,
  chapterTwist,
  clamp,
  clampWindowIndex,
  comboAfterClaim,
  formatClock,
  isBossLevel,
  isSolved,
  resolveClaim,
  revealMsFor,
  scoreLevel,
  starsFor,
} from './signal-hunt'
import type { Candidate, SignalLevel, Trace } from './signal-hunt'
import {
  downloadSignalProgress,
  getSignalChapterStars,
  getSignalLevelView,
  getSignalNextLevel,
  getSignalTotalBestScore,
  getSignalTotalStars,
  loadSignalProgress,
  mergeSignalProgress,
  parseSignalProgress,
  recordSignalResult,
  resetSignalProgress,
  saveSignalProgress,
} from './signal-hunt-progress'
import type { SignalProgress } from './signal-hunt-progress'
import './signal-hunt.css'

type Phase = 'playing' | 'revealing' | 'resolved' | 'failed'

type HuntStats = {
  level: number
  timeLeftMs: number
  evidence: number
  evidenceTarget: number
  combo: number
  pulses: number
  pulsesMax: number
  windowIndex: number
  phase: Phase
  candidates: number
  markers: number[]
  wrongClaims: number
  levelScore: number
  levelStars: number
  failReason: 'time' | 'pulses'
}

type SceneCallbacks = {
  onStats: (stats: HuntStats) => void
  onNext: () => void
  reducedMotion: boolean
}

type SceneData = {
  level?: number
  windowIndex?: number
}

type Marker = {
  halo: Phaser.GameObjects.Arc
  ring: Phaser.GameObjects.Arc
  core: Phaser.GameObjects.Arc
  label: Phaser.GameObjects.Text
  candidateIndex: number
  channel: 0 | 1
  ordinal: number
  x: number
  y: number
  radius: number
}

type SignalApi = {
  scan: () => void
  setWindow: (index: number) => void
  setMuted: (muted: boolean) => void
  claim: (ordinal: number) => void
}

const PANEL = { x: 40, y: 112, width: 640, height: 416 }
const CHART = {
  left: 56,
  right: 664,
  top: 128,
  bottom: 512,
  width: 608,
  height: 384,
}
const MIN_VALUE = 20
const MAX_VALUE = 100
const MARKER_TAP = 60

const COLORS = {
  bg: 0x0b1820,
  panel: 0x0e1d25,
  cream: 0xf8f5ee,
  teal: 0x8fd0c2,
  blue: 0x8fb4e8,
  gold: 0xe8b86a,
  coral: 0xe88a6d,
  line: 0x2a3d44,
}

const FONT_MONO = "'Cascadia Mono', 'IBM Plex Mono', Consolas, monospace"
const FONT_SERIF = "Georgia, 'Times New Roman', serif"

function initialStats(levelIndex: number): HuntStats {
  const level = LEVELS[levelIndex] ?? LEVELS[0]
  return {
    level: levelIndex,
    timeLeftMs: level.seconds * 1000,
    evidence: 0,
    evidenceTarget: level.evidenceTarget,
    combo: 1,
    pulses: level.pulses,
    pulsesMax: level.pulses,
    windowIndex: DEFAULT_WINDOW_INDEX,
    phase: 'playing',
    candidates: 0,
    markers: [],
    wrongClaims: 0,
    levelScore: 0,
    levelStars: 0,
    failReason: 'time',
  }
}

class SignalScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean

  private levelIndex = 0
  private readonly startLevelIndex: number
  private level: SignalLevel = LEVELS[0]

  private phase: Phase = 'playing'
  private timeLeftMs = LEVELS[0].seconds * 1000
  private elapsedSeconds = 0
  private pulsesLeft = LEVELS[0].pulses
  private evidence = 0
  private combo = 0
  private comboMax = 0
  private wrongClaims = 0
  private levelScore = 0
  private levelStars = 0
  private windowIndex = DEFAULT_WINDOW_INDEX
  private revealMs = 2000

  private trace!: Trace
  private frozen: Trace | null = null
  private markers: Marker[] = []
  private claimed: number[] = []
  private candidates: Candidate[] = []
  private sweepDone = false
  private revealLeftMs = 2000
  private noticeText = ''
  private noticeUntil = 0
  private failReason: 'time' | 'pulses' = 'time'
  private lastSecond = LEVELS[0].seconds

  private traceGfx!: Phaser.GameObjects.Graphics
  private meterGfx!: Phaser.GameObjects.Graphics
  private revealGfx!: Phaser.GameObjects.Graphics
  private markerLayer!: Phaser.GameObjects.Container
  private fxLayer!: Phaser.GameObjects.Container
  private sweepBand!: Phaser.GameObjects.Rectangle
  private sweepLine!: Phaser.GameObjects.Rectangle

  private statusText!: Phaser.GameObjects.Text
  private timerText!: Phaser.GameObjects.Text
  private comboText!: Phaser.GameObjects.Text
  private windowLabel!: Phaser.GameObjects.Text
  private evidencePips: Phaser.GameObjects.Rectangle[] = []
  private pulsePips: Phaser.GameObjects.Arc[] = []

  private overlay: Phaser.GameObjects.Container | null = null

  private muted = false
  private audio: AudioContext | null = null

  constructor(callbacks: SceneCallbacks, startLevel = 0) {
    super('signal-hunt')
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
    this.startLevelIndex = clamp(Math.round(startLevel), 0, LEVELS.length - 1)
    this.levelIndex = this.startLevelIndex
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = clamp(
      Math.round(payload.level ?? this.startLevelIndex),
      0,
      LEVELS.length - 1,
    )
    this.windowIndex = clampWindowIndex(payload.windowIndex ?? DEFAULT_WINDOW_INDEX)
  }

  create() {
    this.level = LEVELS[this.levelIndex]
    this.revealMs = revealMsFor(this.level)
    this.phase = 'playing'
    this.timeLeftMs = this.level.seconds * 1000
    this.elapsedSeconds = 0
    this.pulsesLeft = this.level.pulses
    this.evidence = 0
    this.combo = 0
    this.comboMax = 0
    this.wrongClaims = 0
    this.levelScore = 0
    this.levelStars = 0
    this.claimed = []
    this.markers = []
    this.candidates = []
    this.frozen = null
    this.sweepDone = false
    this.revealLeftMs = this.revealMs
    this.noticeText = ''
    this.noticeUntil = 0
    this.failReason = 'time'
    this.lastSecond = this.level.seconds
    this.overlay = null

    this.cameras.main.setBackgroundColor(COLORS.bg)
    this.drawBackground()
    this.trace = buildTrace(this.level, 0, this.windowIndex)
    this.buildLayers()
    this.buildHud()
    this.bindInput()
    this.drawTrace()
    this.drawMeter()
    this.updateHud()
    this.updateStatus()
    this.report()
  }

  update(time: number, delta: number) {
    if (this.phase !== 'playing' && this.phase !== 'revealing') return
    const step = Math.min(delta, 100)
    this.timeLeftMs = Math.max(0, this.timeLeftMs - step)

    if (this.phase === 'playing') {
      this.elapsedSeconds += step / 1000
    } else if (this.sweepDone) {
      this.revealLeftMs = Math.max(0, this.revealLeftMs - step)
      this.drawRevealBar()
      if (this.revealLeftMs <= 0) this.endReveal()
    }

    if (this.timeLeftMs <= 0) {
      this.fail('time')
      return
    }

    const second = Math.ceil(this.timeLeftMs / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      this.updateHud()
      this.report()
    }

    if (this.noticeUntil > 0 && time > this.noticeUntil) {
      this.noticeUntil = 0
      this.noticeText = ''
      this.updateStatus()
    }
  }

  requestScan() {
    if (this.phase !== 'playing' || this.pulsesLeft <= 0) return
    this.pulsesLeft -= 1
    this.claimed = []
    this.frozen = buildTrace(this.level, this.elapsedSeconds, this.windowIndex)
    this.candidates = this.frozen.candidates
    this.phase = 'revealing'
    this.sweepDone = false
    this.revealLeftMs = this.revealMs
    this.noticeText = ''
    this.noticeUntil = 0
    this.drawTrace()
    this.drawRevealBar()
    this.updateHud()
    this.updateStatus()
    this.playScan()
    this.report()
    this.startSweep()
  }

  setWindowIndex(index: number) {
    if (this.phase !== 'playing') return
    this.windowIndex = clampWindowIndex(index)
    this.trace = buildTrace(this.level, this.elapsedSeconds, this.windowIndex)
    this.drawTrace()
    this.drawMeter()
    this.report()
  }

  setMuted(muted: boolean) {
    this.muted = muted
  }

  claimMarker(ordinal: number) {
    if (this.phase !== 'revealing' || !this.sweepDone || !this.frozen) return
    const marker = this.markers.find((entry) => entry.ordinal === ordinal)
    if (!marker) return

    const outcome = resolveClaim(this.frozen, marker.candidateIndex, this.claimed, marker.channel)
    if (outcome.correct) {
      this.claimed.push(outcome.anomalyIndex)
      this.evidence += 1
      this.combo = comboAfterClaim(this.combo, true)
      this.comboMax = Math.max(this.comboMax, this.combo)
      this.secureMarker(marker)
      this.playCorrect(this.combo)
      this.noticeText = '+1'
      this.noticeUntil = this.time.now + 900
      this.updateHud()
      this.updateStatus()
      this.report()
      if (isSolved(this.evidence, this.level.evidenceTarget)) this.finishLevel()
      return
    }

    this.wrongClaims += 1
    this.timeLeftMs = applyWrongClaim(this.timeLeftMs)
    this.combo = comboAfterClaim(this.combo, false)
    this.playWrong()
    this.rejectMarker(marker)
    this.updateHud()
    this.report()

    this.noticeText = '−4s'
    this.noticeUntil = this.time.now + 1300
    this.updateStatus()

    if (this.timeLeftMs <= 0) this.fail('time')
  }

  private buildLayers() {
    this.traceGfx = this.add.graphics()
    this.sweepBand = this.add
      .rectangle(CHART.left, CHART.top, 46, CHART.height, COLORS.gold, 0.055)
      .setOrigin(0, 0)
      .setVisible(false)
    this.sweepLine = this.add
      .rectangle(CHART.left, CHART.top, 2, CHART.height, COLORS.gold, 0.9)
      .setOrigin(0, 0)
      .setVisible(false)
    this.markerLayer = this.add.container(0, 0)
    this.fxLayer = this.add.container(0, 0)
  }

  private buildHud() {
    this.add.text(52, 18, `${String(this.levelIndex + 1).padStart(2, '0')}/${TOTAL_LEVELS}`, {
      fontFamily: FONT_MONO,
      fontSize: '18px',
      color: '#9fb0ad',
    })
    this.add.text(122, 22, this.level.title, {
      fontFamily: FONT_MONO,
      fontSize: '12px',
      color: '#9fb0ad',
    })
    this.timerText = this.add
      .text(668, 4, formatClock(this.timeLeftMs), {
        fontFamily: FONT_MONO,
        fontSize: '36px',
        color: '#f8f5ee',
      })
      .setOrigin(1, 0)

    this.statusText = this.add.text(52, 42, '', {
      fontFamily: FONT_MONO,
      fontSize: '30px',
      color: '#f8f5ee',
    })

    this.add.text(52, 76, '⚡', {
      fontFamily: FONT_MONO,
      fontSize: '14px',
      color: '#9fb0ad',
    })
    this.comboText = this.add.text(52, 88, '×1', {
      fontFamily: FONT_MONO,
      fontSize: '24px',
      color: '#9fb0ad',
    })

    this.add.text(520, 76, '◆', {
      fontFamily: FONT_MONO,
      fontSize: '14px',
      color: '#9fb0ad',
    })
    this.evidencePips = Array.from({ length: this.level.evidenceTarget }, (_, index) => {
      const pip = this.add
        .rectangle(522 + index * 22, 100, 12, 12, COLORS.gold, 0)
        .setAngle(45)
      pip.setStrokeStyle(1.5, 0x647774, 0.65)
      return pip
    })

    this.add.text(620, 76, '◎', {
      fontFamily: FONT_MONO,
      fontSize: '14px',
      color: '#9fb0ad',
    })
    this.pulsePips = Array.from({ length: this.level.pulses }, (_, index) => {
      const pip = this.add.circle(624 + index * 17, 100, 7, COLORS.bg, 0)
      pip.setStrokeStyle(1.5, COLORS.teal, 0.9)
      return pip
    })

    this.meterGfx = this.add.graphics()
    this.revealGfx = this.add.graphics()
    this.add.text(52, 540, '∿', {
      fontFamily: FONT_MONO,
      fontSize: '14px',
      color: '#9fb0ad',
    })
    this.windowLabel = this.add.text(74, 538, `MA ${WINDOWS[this.windowIndex]}`, {
      fontFamily: FONT_MONO,
      fontSize: '16px',
      color: '#f8f5ee',
    })
  }

  private bindInput() {
    this.input.on('pointerdown', this.onPointerDown, this)
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)
  }

  private onShutdown() {
    this.input.off('pointerdown', this.onPointerDown, this)
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.overlay?.destroy(true)
    this.overlay = null
  }

  private onDestroy() {
    this.audio?.close()
    this.audio = null
  }

  private onPointerDown(pointer: Phaser.Input.Pointer) {
    if (this.phase === 'resolved') {
      this.callbacks.onNext()
      return
    }
    if (this.phase === 'failed') {
      this.retryLevel()
      return
    }
    if (this.phase === 'playing') {
      if (this.insideChart(pointer.x, pointer.y)) this.requestScan()
      return
    }
    if (this.phase === 'revealing' && this.sweepDone) {
      const ordinal = this.nearestMarker(pointer.x, pointer.y)
      if (ordinal >= 0) this.claimMarker(ordinal)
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

    if (event.code === 'Space' || event.code === 'Enter') {
      if (tag === 'BUTTON' || activeTag === 'BUTTON') return
      event.preventDefault()
      if (event.repeat) return
      if (this.phase === 'playing') this.requestScan()
      else if (this.phase === 'failed') this.retryLevel()
      else if (this.phase === 'resolved') this.callbacks.onNext()
      return
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if (this.phase !== 'playing') return
      event.preventDefault()
      this.setWindowIndex(this.windowIndex + (event.key === 'ArrowLeft' ? -1 : 1))
      return
    }

    if (event.key === 'r' || event.key === 'R') {
      if (event.repeat) return
      if (this.phase === 'resolved') this.callbacks.onNext()
      else this.retryLevel()
      return
    }

    if (/^[1-9]$/.test(event.key) && this.phase === 'revealing' && this.sweepDone) {
      this.claimMarker(Number(event.key) - 1)
    }
  }

  private startSweep() {
    if (this.reducedMotion) {
      this.finishSweep()
      return
    }
    this.sweepLine.setVisible(true).setPosition(CHART.left, CHART.top)
    this.sweepBand.setVisible(true).setPosition(CHART.left, CHART.top)
    this.tweens.add({
      targets: this.sweepLine,
      x: CHART.right - 2,
      duration: SWEEP_MS,
      ease: 'Sine.easeInOut',
    })
    this.tweens.add({
      targets: this.sweepBand,
      x: CHART.right - 46,
      duration: SWEEP_MS,
      ease: 'Sine.easeInOut',
      onComplete: () => this.finishSweep(),
    })
  }

  private finishSweep() {
    if (this.phase !== 'revealing') return
    this.sweepLine.setVisible(false)
    this.sweepBand.setVisible(false)
    this.sweepDone = true
    this.revealLeftMs = this.revealMs
    this.spawnMarkers()
    this.drawRevealBar()
    this.updateStatus()
    this.report()
  }

  private spawnMarkers() {
    this.clearMarkers()
    const trace = this.frozen
    if (!trace) return

    trace.candidates.forEach((candidate, ordinal) => {
      const channel = candidate.channel ?? 0
      const series = trace.channels[channel]?.fullSmooth ?? trace.fullSmooth
      const point = this.project(candidate.index, series[candidate.index], channel)
      const radius = 10 + clamp(candidate.prominence * 0.3, 0, 13)
      const halo = this.add.circle(point.x, point.y, radius + 7)
      halo.setStrokeStyle(1, COLORS.gold, 0.18)
      const ring = this.add.circle(point.x, point.y, radius)
      ring.setStrokeStyle(2, COLORS.gold, 0.95)
      ring.setFillStyle(COLORS.gold, 0.07)
      const core = this.add.circle(point.x, point.y, 2.5, COLORS.gold, 1)
      const label = this.add
        .text(point.x, point.y - radius - 12, String(ordinal + 1), {
          fontFamily: FONT_MONO,
          fontSize: '16px',
          color: '#f8f5ee',
          backgroundColor: '#0b1820',
          padding: { x: 4, y: 1 },
        })
        .setOrigin(0.5)

      this.markerLayer.add(halo)
      this.markerLayer.add(ring)
      this.markerLayer.add(core)
      this.markerLayer.add(label)

      const marker: Marker = {
        halo,
        ring,
        core,
        label,
        candidateIndex: candidate.index,
        channel,
        ordinal,
        x: point.x,
        y: point.y,
        radius,
      }
      this.markers.push(marker)

      if (!this.reducedMotion) {
        ring.setScale(0.35)
        core.setScale(0.35)
        halo.setScale(0.35)
        label.setAlpha(0)
        this.tweens.add({
          targets: [ring, core, halo],
          scale: 1,
          duration: 220,
          delay: ordinal * 35,
          ease: 'Back.easeOut',
        })
        this.tweens.add({
          targets: label,
          alpha: 1,
          duration: 200,
          delay: ordinal * 35,
        })
      }
    })

    this.drawRevealBar()
  }

  private clearMarkers() {
    this.markers.forEach((marker) => {
      this.tweens.killTweensOf([marker.halo, marker.ring, marker.core, marker.label])
    })
    this.markers = []
    this.markerLayer.removeAll(true)
  }

  private nearestMarker(x: number, y: number): number {
    let best = -1
    let bestDistance = MARKER_TAP
    this.markers.forEach((marker) => {
      const distance = Phaser.Math.Distance.Between(x, y, marker.x, marker.y)
      if (distance < bestDistance) {
        bestDistance = distance
        best = marker.ordinal
      }
    })
    return best
  }

  private secureMarker(marker: Marker) {
    this.releaseMarker(marker)
    const burst = this.add
      .circle(marker.x, marker.y, marker.radius)
      .setStrokeStyle(2, COLORS.teal, 0.9)
      .setFillStyle(COLORS.teal, 0)
    this.fxLayer.add(burst)
    if (this.reducedMotion) {
      this.time.delayedCall(240, () => burst.destroy())
    } else {
      this.tweens.add({
        targets: burst,
        scale: 2.6,
        alpha: 0,
        duration: 430,
        ease: 'Cubic.easeOut',
        onComplete: () => burst.destroy(),
      })
      for (let index = 0; index < 7; index += 1) {
        const angle = (index / 7) * Math.PI * 2
        const spark = this.add.circle(marker.x, marker.y, 2.4, COLORS.teal, 1)
        this.fxLayer.add(spark)
        this.tweens.add({
          targets: spark,
          x: marker.x + Math.cos(angle) * (30 + marker.radius),
          y: marker.y + Math.sin(angle) * (30 + marker.radius),
          alpha: 0,
          duration: 360 + index * 14,
          ease: 'Cubic.easeOut',
          onComplete: () => spark.destroy(),
        })
      }
    }
  }

  private rejectMarker(marker: Marker) {
    this.releaseMarker(marker)
    const crossA = this.add.rectangle(marker.x, marker.y, marker.radius * 1.7, 2, COLORS.coral, 0.95)
    crossA.setAngle(45)
    const crossB = this.add.rectangle(marker.x, marker.y, marker.radius * 1.7, 2, COLORS.coral, 0.95)
    crossB.setAngle(-45)
    const loss = this.add
      .text(marker.x, marker.y - marker.radius - 18, '−4s', {
        fontFamily: FONT_MONO,
        fontSize: '14px',
        color: '#e88a6d',
      })
      .setOrigin(0.5)
    this.fxLayer.add(crossA)
    this.fxLayer.add(crossB)
    this.fxLayer.add(loss)

    if (this.reducedMotion) {
      this.time.delayedCall(320, () => {
        crossA.destroy()
        crossB.destroy()
        loss.destroy()
      })
    } else {
      this.cameras.main.shake(120, 0.005)
      this.tweens.add({
        targets: [crossA, crossB, loss],
        alpha: 0,
        y: '-=14',
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          crossA.destroy()
          crossB.destroy()
          loss.destroy()
        },
      })
    }
  }

  private releaseMarker(marker: Marker) {
    this.tweens.killTweensOf([marker.halo, marker.ring, marker.core, marker.label])
    this.markers = this.markers.filter((entry) => entry !== marker)
    marker.halo.destroy()
    marker.ring.destroy()
    marker.core.destroy()
    marker.label.destroy()
  }

  private endReveal() {
    if (this.phase !== 'revealing') return
    this.phase = 'playing'
    this.frozen = null
    this.sweepDone = false
    this.candidates = []
    this.clearMarkers()
    this.revealGfx.clear()
    this.sweepLine.setVisible(false)
    this.sweepBand.setVisible(false)
    this.trace = buildTrace(this.level, this.elapsedSeconds, this.windowIndex)
    this.drawTrace()
    this.updateStatus()
    this.report()
    if (this.pulsesLeft <= 0) this.fail('pulses')
  }

  private finishLevel() {
    this.phase = 'resolved'
    this.clearMarkers()
    this.revealGfx.clear()
    this.sweepLine.setVisible(false)
    this.sweepBand.setVisible(false)
    this.levelScore = scoreLevel({
      solved: true,
      timeLeftMs: this.timeLeftMs,
      pulsesLeft: this.pulsesLeft,
      comboMax: this.comboMax,
      wrongClaims: this.wrongClaims,
      evidenceTarget: this.level.evidenceTarget,
    })
    this.levelStars = starsFor(this.levelScore, this.level.evidenceTarget)
    this.playClear()
    this.noticeText = ''
    this.noticeUntil = 0
    this.updateStatus()
    this.showOverlay('✓', `${this.levelScore}`, this.levelStars, '▶')
    this.report()
  }

  private fail(reason: 'time' | 'pulses') {
    if (this.phase === 'failed' || this.phase === 'resolved') return
    this.phase = 'failed'
    this.failReason = reason
    this.clearMarkers()
    this.revealGfx.clear()
    this.sweepLine.setVisible(false)
    this.sweepBand.setVisible(false)
    this.playFail()
    if (!this.reducedMotion) this.cameras.main.shake(220, 0.007)
    this.noticeText = ''
    this.noticeUntil = 0
    this.updateStatus()
    this.showOverlay('✕', reason === 'time' ? '0:00' : '0 ◎', null, '↻')
    this.report()
  }

  private retryLevel() {
    this.scene.restart({
      level: this.levelIndex,
      windowIndex: this.windowIndex,
    })
  }

  private showOverlay(
    title: string,
    subtitle: string,
    stars: number | null,
    hint: string,
  ) {
    this.overlay?.destroy(true)
    const container = this.add.container(0, 0).setDepth(30)
    const cx = 360
    const cy = 318
    const good = this.phase === 'resolved'
    const plate = this.add.graphics()
    plate.fillStyle(0x09161d, 0.96)
    plate.fillRoundedRect(cx - 236, cy - 118, 472, 236, 18)
    plate.lineStyle(1.5, good ? COLORS.gold : COLORS.coral, 0.55)
    plate.strokeRoundedRect(cx - 236, cy - 118, 472, 236, 18)
    container.add(plate)

    const eyebrow = this.add
      .text(cx, cy - 86, `${String(this.levelIndex + 1).padStart(2, '0')}/${TOTAL_LEVELS}`, {
        fontFamily: FONT_MONO,
        fontSize: '12px',
        color: '#9fb0ad',
      })
      .setOrigin(0.5)
    container.add(eyebrow)

    const heading = this.add
      .text(cx, cy - 46, title, {
        fontFamily: FONT_SERIF,
        fontSize: '44px',
        color: good ? '#f8f5ee' : '#e88a6d',
      })
      .setOrigin(0.5)
    container.add(heading)

    if (stars !== null) {
      const starGfx = this.add.graphics()
      for (let index = 0; index < 3; index += 1) {
        this.drawStar(starGfx, cx - 46 + index * 46, cy + 8, 14, index < stars)
      }
      container.add(starGfx)
    }

    const caption = this.add
      .text(cx, cy + 42, subtitle, {
        fontFamily: FONT_MONO,
        fontSize: '19px',
        color: good ? '#e8b86a' : '#e88a6d',
      })
      .setOrigin(0.5)
    container.add(caption)

    const hintText = this.add
      .text(cx, cy + 80, hint, {
        fontFamily: FONT_MONO,
        fontSize: '16px',
        color: '#9fb0ad',
      })
      .setOrigin(0.5)
    container.add(hintText)

    if (!this.reducedMotion) {
      container.setAlpha(0)
      container.setScale(0.94)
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
      g.fillStyle(COLORS.gold, 1)
      g.fillPath()
    } else {
      g.lineStyle(1.5, 0x647774, 0.7)
      g.strokePath()
    }
  }

  private laneFor(channel: number): { top: number; bottom: number } {
    if (this.level.channels < 2) {
      return { top: CHART.top + 10, bottom: CHART.bottom - 10 }
    }
    const gap = 34
    const laneHeight = (CHART.height - gap) / 2
    const top = CHART.top + channel * (laneHeight + gap) + 8
    return { top, bottom: top + laneHeight - 16 }
  }

  private drawBackground() {
    const bgGfx = this.add.graphics()
    bgGfx.fillStyle(COLORS.panel, 1)
    bgGfx.fillRoundedRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height, 16)
    bgGfx.lineStyle(1, COLORS.line, 0.9)
    bgGfx.strokeRoundedRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height, 16)

    for (let index = 0; index <= 6; index += 1) {
      const x = CHART.left + (index / 6) * CHART.width
      bgGfx.lineStyle(1, COLORS.cream, 0.035)
      bgGfx.lineBetween(x, CHART.top, x, CHART.bottom)
    }

    for (let channel = 0; channel < this.level.channels; channel += 1) {
      const lane = this.laneFor(channel)
      for (let index = 0; index <= 2; index += 1) {
        const y = lane.top + (index / 2) * (lane.bottom - lane.top)
        bgGfx.lineStyle(1, COLORS.teal, index === 2 ? 0.14 : 0.06)
        bgGfx.lineBetween(CHART.left, y, CHART.right, y)
      }
      const baselineY = this.valueToY(54, channel)
      bgGfx.lineStyle(1, COLORS.cream, 0.08)
      for (let x = CHART.left; x < CHART.right; x += 14) {
        bgGfx.lineBetween(x, baselineY, Math.min(x + 6, CHART.right), baselineY)
      }
      if (this.level.channels > 1) {
        this.add.text(CHART.left + 4, lane.top + 2, channel === 0 ? 'A' : 'B', {
          fontFamily: FONT_MONO,
          fontSize: '10px',
          color: channel === 0 ? '#8fd0c2' : '#8fb4e8',
        })
        if (channel === 1) {
          bgGfx.lineStyle(1, COLORS.cream, 0.05)
          bgGfx.lineBetween(CHART.left, CHART.top + CHART.height / 2, CHART.right, CHART.top + CHART.height / 2)
        }
      }
    }

    const ticks = [0, 15, 30, 45, 60]
    ticks.forEach((tick) => {
      const x = CHART.left + (tick / 60) * CHART.width
      bgGfx.lineStyle(1, COLORS.cream, 0.18)
      bgGfx.lineBetween(x, CHART.bottom, x, CHART.bottom + 5)
    })
  }

  private drawTrace() {
    const showingScan = this.phase === 'revealing' && this.frozen !== null
    const trace = this.frozen ?? this.trace
    const g = this.traceGfx
    g.clear()

    trace.channels.forEach((channelTrace, channel) => {
      const series = showingScan ? channelTrace.fullSmooth : channelTrace.noiseSmooth
      const color = channel === 0 ? COLORS.teal : COLORS.blue
      const lane = this.laneFor(channel)
      g.fillStyle(color, showingScan ? 0.055 : 0.03)
      g.beginPath()
      g.moveTo(CHART.left, lane.bottom)
      series.forEach((value, index) => {
        const point = this.project(index, value, channel)
        g.lineTo(point.x, point.y)
      })
      g.lineTo(CHART.right, lane.bottom)
      g.closePath()
      g.fillPath()

      if (showingScan) {
        this.strokeSeries(g, channelTrace.fullSeries, 1, COLORS.cream, 0.14, channel)
      }
      this.strokeSeries(g, series, 7, color, 0.08, channel)
      this.strokeSeries(g, series, 2, color, 0.92, channel)

      const endpoint = this.project(SAMPLE_COUNT - 1, series[SAMPLE_COUNT - 1], channel)
      g.fillStyle(color, 1)
      g.fillCircle(endpoint.x, endpoint.y, 3)
    })
  }

  private strokeSeries(
    g: Phaser.GameObjects.Graphics,
    series: number[],
    width: number,
    color: number,
    alpha: number,
    channel: number,
  ) {
    g.lineStyle(width, color, alpha)
    g.beginPath()
    series.forEach((value, index) => {
      const point = this.project(index, value, channel)
      if (index === 0) g.moveTo(point.x, point.y)
      else g.lineTo(point.x, point.y)
    })
    g.strokePath()
  }

  private project(index: number, value: number, channel = 0) {
    const x = CHART.left + (index / (SAMPLE_COUNT - 1)) * CHART.width
    return { x, y: this.valueToY(value, channel) }
  }

  private valueToY(value: number, channel = 0): number {
    const lane = this.laneFor(channel)
    const normalized = (clamp(value, MIN_VALUE, MAX_VALUE) - MIN_VALUE) / (MAX_VALUE - MIN_VALUE)
    return lane.bottom - normalized * (lane.bottom - lane.top)
  }

  private insideChart(x: number, y: number): boolean {
    return x >= CHART.left - 8 && x <= CHART.right + 8 && y >= CHART.top - 8 && y <= CHART.bottom + 8
  }

  private drawRevealBar() {
    this.revealGfx.clear()
    if (this.phase !== 'revealing') return
    const ratio = this.sweepDone ? clamp(this.revealLeftMs / this.revealMs, 0, 1) : 1
    this.revealGfx.fillStyle(0x22343c, 1)
    this.revealGfx.fillRoundedRect(CHART.left, 580, CHART.width, 3, 1.5)
    this.revealGfx.fillStyle(COLORS.gold, 0.9)
    this.revealGfx.fillRoundedRect(CHART.left, 580, CHART.width * ratio, 3, 1.5)
  }

  private drawMeter() {
    this.meterGfx.clear()
    const baseX = 160
    const baseY = 553
    WINDOWS.forEach((_, index) => {
      const active = index === this.windowIndex
      const height = 5 + index * 2.4
      this.meterGfx.fillStyle(active ? COLORS.teal : 0x3a4a4f, active ? 1 : 0.65)
      this.meterGfx.fillRoundedRect(baseX + index * 17, baseY - height / 2, 10, height, 2)
    })
    this.windowLabel.setText(`MA ${WINDOWS[this.windowIndex]}`)
  }

  private updateHud() {
    this.timerText.setText(formatClock(this.timeLeftMs))
    this.timerText.setColor(this.timeLeftMs <= 10_000 ? '#e88a6d' : '#f8f5ee')
    this.comboText.setText(`×${Math.max(1, this.combo)}`)
    this.comboText.setColor(this.combo > 1 ? '#e8b86a' : '#9fb0ad')

    this.evidencePips.forEach((pip, index) => {
      const filled = index < this.evidence
      pip.setFillStyle(filled ? COLORS.gold : COLORS.bg, filled ? 1 : 0)
      pip.setStrokeStyle(1.5, filled ? COLORS.gold : 0x647774, filled ? 1 : 0.65)
    })
    this.pulsePips.forEach((pip, index) => {
      const available = index < this.pulsesLeft
      pip.setFillStyle(available ? COLORS.teal : COLORS.bg, available ? 1 : 0)
      pip.setStrokeStyle(1.5, available ? COLORS.teal : 0x647774, available ? 1 : 0.55)
    })
  }

  private updateStatus() {
    if (this.noticeText && this.time.now < this.noticeUntil) {
      this.statusText.setText(this.noticeText)
      this.statusText.setColor(this.noticeText.startsWith('−') ? '#e88a6d' : '#8fd0c2')
      return
    }
    let glyph = '◌'
    if (this.phase === 'revealing') {
      if (!this.sweepDone) glyph = '▸'
      else if (this.candidates.length === 0) glyph = '∅'
      else glyph = '◎'
    } else if (this.phase === 'resolved') {
      glyph = '✓'
    } else if (this.phase === 'failed') {
      glyph = '✕'
    } else if (this.evidence > 0) {
      glyph = '⚡'
    }
    this.statusText.setText(glyph)
    this.statusText.setColor(this.phase === 'failed' ? '#e88a6d' : '#f8f5ee')
  }

  private report() {
    this.callbacks.onStats({
      level: this.levelIndex,
      timeLeftMs: this.timeLeftMs,
      evidence: this.evidence,
      evidenceTarget: this.level.evidenceTarget,
      combo: Math.max(1, this.combo),
      pulses: this.pulsesLeft,
      pulsesMax: this.level.pulses,
      windowIndex: this.windowIndex,
      phase: this.phase,
      candidates: this.phase === 'revealing' ? this.candidates.length : 0,
      markers:
        this.phase === 'revealing' && this.sweepDone
          ? this.markers.map((marker) => marker.ordinal + 1).sort((a, b) => a - b)
          : [],
      wrongClaims: this.wrongClaims,
      levelScore: this.levelScore,
      levelStars: this.levelStars,
      failReason: this.failReason,
    })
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

  private playScan() {
    this.tone(160, 0.3, 'sine', 0.032, 760)
  }

  private playCorrect(combo: number) {
    this.tone(540 + combo * 55, 0.11, 'triangle', 0.04)
    this.time.delayedCall(75, () => this.tone(820 + combo * 55, 0.14, 'triangle', 0.032))
  }

  private playWrong() {
    this.tone(130, 0.2, 'sawtooth', 0.035, 74)
  }

  private playClear() {
    const notes = [523, 659, 784, 1046]
    notes.forEach((note, index) => {
      this.time.delayedCall(index * 90, () => this.tone(note, 0.2, 'triangle', 0.032))
    })
  }

  private playFail() {
    this.tone(190, 0.45, 'sine', 0.04, 62)
  }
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
  | 'pulse'
  | 'wave'
  | 'drift'
  | 'decoy'
  | 'multi'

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
    pulse: (
      <g {...stroke}>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3.2" />
        <circle cx="12" cy="12" r="0.8" fill="currentColor" />
      </g>
    ),
    wave: <path d="M3 12c2.2-5 4.4-5 6.6 0s4.4 5 6.6 0 4.4-5 4.8 0" {...stroke} />,
    drift: (
      <g {...stroke}>
        <path d="M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0" />
        <path d="M18 8l2 4-2 4" />
      </g>
    ),
    decoy: (
      <g {...stroke}>
        <path d="M12 3l8 9-8 9-8-9z" />
        <path d="M12 8v5M12 16.5v.1" />
      </g>
    ),
    multi: (
      <g {...stroke}>
        <path d="M3 8c2-3 4-3 6 0s4 3 6 0 4-3 6 0" />
        <path d="M3 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0" />
      </g>
    ),
  }

  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  )
}

const TWIST_ICON: Record<'drift' | 'decoy' | 'multi', IconName> = {
  drift: 'drift',
  decoy: 'decoy',
  multi: 'multi',
}

const TWIST_LABEL: Record<'drift' | 'decoy' | 'multi', string> = {
  drift: 'движущиеся аномалии',
  decoy: 'ложные пики',
  multi: 'два канала',
}

function StarRow({ stars, small = false }: { stars: number; small?: boolean }) {
  return (
    <span className={small ? 'hunt-stars is-small' : 'hunt-stars'} aria-hidden="true">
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
  level: SignalLevel
  progress: SignalProgress
  current: boolean
  onPlay: () => void
}) {
  const view = getSignalLevelView(progress, level.id)
  const boss = isBossLevel(level)
  const printed = String(level.id).padStart(2, '0')
  const description = `Уровень ${level.id}${boss ? ', босс' : ''}. ${
    view.unlocked
      ? view.completed
        ? `${view.stars} из 3 звёзд, лучший счёт ${view.bestScore}`
        : 'доступен'
      : 'закрыт'
  }.`

  return (
    <button
      type="button"
      className={`hunt-node ${view.completed ? 'is-done' : ''} ${
        !view.unlocked ? 'is-locked' : ''
      } ${current ? 'is-current' : ''} ${boss ? 'is-boss' : ''}`}
      onClick={onPlay}
      disabled={!view.unlocked}
      aria-current={current ? 'step' : undefined}
    >
      <span className="hunt-node-id">{printed}</span>
      {view.unlocked ? (
        <>
          <StarRow stars={view.stars} small />
          <span className="hunt-node-score">{view.completed ? view.bestScore : '·'}</span>
        </>
      ) : (
        <span className="hunt-node-lock">
          <Icon name="lock" />
        </span>
      )}
      {current && <span className="hunt-current" aria-hidden="true" />}
      <span className="visually-hidden">{description}</span>
    </button>
  )
}

function SignalMap({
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
  progress: SignalProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: (mode: 'merge' | 'replace') => void
  onReset: () => void
  resetArmed: boolean
  notice: { kind: 'ok' | 'error' | 'info'; text: string } | null
  muted: boolean
  onToggleMute: () => void
}) {
  const nextLevel = getSignalNextLevel(progress)
  const totalStars = getSignalTotalStars(progress)
  const totalBest = getSignalTotalBestScore(progress)

  return (
    <main className="hunt-shell">
      <header className="hunt-top">
        <a href="#/" className="hunt-icon-btn" aria-label="В меню SkillForge">
          <Icon name="back" />
        </a>
        <div className="hunt-brand">
          <span className="hunt-brand-mark" aria-hidden="true">
            ◎
          </span>
          <span>SIGNAL HUNT</span>
        </div>
        <div className="hunt-top-actions">
          <span
            className="hunt-stat"
            aria-label={`${totalStars} из ${MAX_STARS} звёзд, сумма лучших очков ${totalBest}`}
          >
            <Icon name="star" filled />
            <b>
              {totalStars}/{MAX_STARS}
            </b>
          </span>
          <button
            type="button"
            className="hunt-icon-btn"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <section className="hunt-map" aria-label="Карта уровней Signal Hunt">
        <div className="hunt-map-bar">
          <div className="hunt-map-tools" role="group" aria-label="Прогресс">
            <button type="button" className="hunt-icon-btn" onClick={onExport} aria-label="Экспорт прогресса">
              <Icon name="export" />
            </button>
            <button
              type="button"
              className="hunt-icon-btn"
              onClick={() => onImport('merge')}
              aria-label="Импорт: объединить"
            >
              <Icon name="merge" />
            </button>
            <button
              type="button"
              className="hunt-icon-btn"
              onClick={() => onImport('replace')}
              aria-label="Импорт: заменить"
            >
              <Icon name="replace" />
            </button>
            <button
              type="button"
              className={`hunt-icon-btn ${resetArmed ? 'is-armed' : ''}`}
              onClick={onReset}
              aria-label={resetArmed ? 'Подтвердить сброс прогресса' : 'Сбросить прогресс'}
            >
              <Icon name="reset" />
            </button>
          </div>
          <span className="hunt-map-best" aria-hidden="true">
            ∑ {totalBest}
          </span>
        </div>

        {notice && (
          <p className={`hunt-notice is-${notice.kind}`} role="status">
            {notice.text}
          </p>
        )}

        {CHAPTERS.map((chapter) => {
          const levels = LEVELS.filter((level) => level.chapter === chapter.id)
          return (
            <section
              className="hunt-chapter"
              key={chapter.id}
              aria-label={`Глава ${chapter.id}: ${TWIST_LABEL[chapter.twist]}`}
            >
              <div className="hunt-chapter-head">
                <span className="hunt-chapter-num" aria-hidden="true">
                  {chapter.id === 1 ? 'Ⅰ' : chapter.id === 2 ? 'Ⅱ' : 'Ⅲ'}
                </span>
                <span className={`hunt-twist twist-${chapter.twist}`} aria-hidden="true">
                  <Icon name={TWIST_ICON[chapter.twist]} />
                </span>
                <span
                  className="hunt-chapter-stars"
                  aria-label={`${getSignalChapterStars(progress, chapter.id)} из 12 звёзд`}
                >
                  <Icon name="star" filled />
                  <b>{getSignalChapterStars(progress, chapter.id)}/12</b>
                </span>
              </div>
              <div className="hunt-nodes">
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
          Клавиши на уровне: пробел — скан, стрелки — фильтр, R — заново, цифры — отметки.
        </p>
      </section>
    </main>
  )
}

export default function SignalHunt() {
  const [progress, setProgress] = useState<SignalProgress>(() => loadSignalProgress())
  const [screen, setScreen] = useState<'map' | 'run'>('map')
  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [stats, setStats] = useState<HuntStats>(() => initialStats(0))
  const [muted, setMuted] = useState(false)
  const [resetArmed, setResetArmed] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(
    null,
  )

  const host = useRef<HTMLDivElement>(null)
  const apiRef = useRef<SignalApi | null>(null)
  const mutedRef = useRef(false)
  const resolvedRef = useRef(false)
  const nextRef = useRef<() => void>(() => {})
  const mergeInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const importModeRef = useRef<'merge' | 'replace'>('merge')

  const level = LEVELS[levelIndex] ?? LEVELS[0]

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
    const scene = new SignalScene(
      {
        onStats: (next) => {
          if (!cancelled) setStats(next)
        },
        onNext: () => nextRef.current(),
        reducedMotion,
      },
      levelIndex,
    )
    scene.setMuted(mutedRef.current)
    apiRef.current = {
      scan: () => scene.requestScan(),
      setWindow: (index) => scene.setWindowIndex(index),
      setMuted: (value) => scene.setMuted(value),
      claim: (ordinal) => scene.claimMarker(ordinal),
    }
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: 720,
      height: 620,
      backgroundColor: '#0b1820',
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
    if (screen !== 'run') return
    if (stats.phase !== 'resolved') {
      resolvedRef.current = false
      return
    }
    if (resolvedRef.current) return
    resolvedRef.current = true
    const next = recordSignalResult(
      progress,
      levelIndex + 1,
      stats.levelStars,
      stats.levelScore,
    )
    saveSignalProgress(next)
    setProgress(next)
  }, [screen, stats.phase, stats.levelStars, stats.levelScore, levelIndex, progress])

  function startLevel(index: number) {
    const safeIndex = Math.max(0, Math.min(LEVELS.length - 1, index))
    resolvedRef.current = false
    setLevelIndex(safeIndex)
    setStats(initialStats(safeIndex))
    setRound((value) => value + 1)
    setScreen('run')
    setNotice(null)
  }

  function retryLevel() {
    resolvedRef.current = false
    setStats(initialStats(levelIndex))
    setRound((value) => value + 1)
  }

  function exitToMap() {
    setScreen('map')
    setResetArmed(false)
  }

  function nextLevel() {
    if (stats.phase !== 'resolved') return
    if (levelIndex >= LEVELS.length - 1) {
      exitToMap()
      return
    }
    startLevel(levelIndex + 1)
  }

  useEffect(() => {
    nextRef.current = nextLevel
  })

  function chooseWindow(next: number) {
    apiRef.current?.setWindow(next)
    setStats((current) => ({ ...current, windowIndex: next }))
  }

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    apiRef.current?.setMuted(next)
  }

  function exportProgress() {
    downloadSignalProgress(progress)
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
      const incoming = parseSignalProgress(text)
      const next =
        importModeRef.current === 'merge'
          ? mergeSignalProgress(progress, incoming)
          : incoming
      saveSignalProgress(next)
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
    const next = resetSignalProgress()
    setProgress(next)
    setResetArmed(false)
    setNotice({ kind: 'ok', text: 'Прогресс сброшен.' })
  }

  if (screen === 'map') {
    return (
      <>
        <SignalMap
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
  const canScan = stats.phase === 'playing' && stats.pulses > 0
  const twist = chapterTwist(level.chapter)
  const boss = isBossLevel(level)
  const maxStars = MAX_STARS
  const totalStars = getSignalTotalStars(progress)

  const announcement =
    stats.phase === 'revealing'
      ? `Скан. ${stats.candidates} отметок. ${stats.evidence} из ${stats.evidenceTarget}. Ошибок: ${stats.wrongClaims}.`
      : stats.phase === 'failed'
        ? stats.failReason === 'pulses'
          ? 'Импульсы кончились. Повторите уровень.'
          : 'Время вышло. Повторите уровень.'
        : stats.phase === 'resolved'
          ? `Уровень пройден. ${stats.levelStars} звёзд, ${stats.levelScore} очков.`
          : `Уровень ${levelIndex + 1}. ${level.title}. ${stats.evidence} из ${stats.evidenceTarget}. Импульсов: ${stats.pulses}.`

  return (
    <main className="hunt-shell hunt-run">
      <header className="hunt-top">
        <button type="button" className="hunt-icon-btn" onClick={exitToMap} aria-label="К карте уровней">
          <Icon name="map" />
        </button>
        <div className="hunt-run-meta">
          <b>{String(levelIndex + 1).padStart(2, '0')}</b>
          <span>/{TOTAL_LEVELS}</span>
          <span className={`hunt-twist twist-${twist}`} aria-hidden="true">
            <Icon name={TWIST_ICON[twist]} />
          </span>
          {boss && (
            <span className="hunt-boss-mark" aria-label="Босс">
              ✦
            </span>
          )}
        </div>
        <div className="hunt-top-actions">
          <span
            className="hunt-stat"
            aria-label={`${totalStars} из ${maxStars} звёзд`}
          >
            <Icon name="star" filled />
            <b>
              {totalStars}/{maxStars}
            </b>
          </span>
          <button
            type="button"
            className="hunt-icon-btn"
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <section
        className="hunt-stage"
        ref={host}
        aria-label={`Signal Hunt, уровень ${levelIndex + 1}: ${level.title}`}
        aria-describedby="signal-hunt-help"
      >
        <p id="signal-hunt-help" className="visually-hidden">
          Трасса визуальная. Выберите окно фильтра и нажмите скан. Кольца пронумерованы;
          отмечайте кнопками с номером. В главе два — ложные узкие пики. В главе три — два
          канала, A сверху и B снизу. R — заново.
        </p>
      </section>

      <div className="hunt-console">
        <label className={`hunt-filter ${locked ? 'is-locked' : ''}`}>
          <span className="hunt-filter-head">
            <span className="hunt-filter-icon" aria-hidden="true">
              <Icon name="wave" />
            </span>
            <b>{WINDOWS[stats.windowIndex]}</b>
          </span>
          <input
            type="range"
            min={0}
            max={WINDOWS.length - 1}
            step={1}
            value={stats.windowIndex}
            disabled={locked}
            onChange={(event) => chooseWindow(Number(event.target.value))}
            onKeyDown={(event) => {
              if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault()
                apiRef.current?.scan()
              }
            }}
            aria-label={`Окно скользящего среднего: ${WINDOWS[stats.windowIndex]} сэмплов`}
            aria-valuetext={`${WINDOWS[stats.windowIndex]} сэмплов`}
          />
          <span className="hunt-filter-scale" aria-hidden="true">
            <span>∿</span>
            <span>≈</span>
          </span>
        </label>

        <button
          type="button"
          className="hunt-pulse"
          onClick={() => apiRef.current?.scan()}
          disabled={!canScan}
          aria-label={`Скан. Осталось импульсов: ${stats.pulses}.`}
        >
          <Icon name="pulse" />
          <small>{stats.pulses}</small>
        </button>

        <div className="hunt-tools">
          <button
            type="button"
            className="hunt-icon-btn"
            onClick={retryLevel}
            aria-label="Повторить уровень"
          >
            <Icon name="retry" />
          </button>
        </div>
      </div>

      {stats.phase === 'revealing' && stats.markers.length > 0 && (
        <div className="hunt-claims" role="group" aria-label="Отметки сигнала">
          {stats.markers.map((ordinal) => (
            <button
              key={ordinal}
              type="button"
              className="hunt-claim"
              onClick={() => apiRef.current?.claim(ordinal - 1)}
              aria-label={`Отметка ${ordinal}`}
            >
              {ordinal}
            </button>
          ))}
        </div>
      )}

      {(stats.phase === 'resolved' || stats.phase === 'failed') && (
        <div className="hunt-result">
          <span className="hunt-result-glyph" aria-hidden="true">
            {stats.phase === 'resolved' ? '✓' : '✕'}
          </span>
          {stats.phase === 'resolved' && (
            <>
              <StarRow stars={stats.levelStars} />
              <span className="hunt-result-score">{stats.levelScore}</span>
            </>
          )}
          <span className="hunt-result-spacer" />
          <button
            type="button"
            className="hunt-icon-btn"
            onClick={retryLevel}
            aria-label="Повторить уровень"
          >
            <Icon name="retry" />
          </button>
          {stats.phase === 'resolved' && levelIndex < TOTAL_LEVELS - 1 && (
            <button
              type="button"
              className="hunt-icon-btn is-primary"
              onClick={nextLevel}
              aria-label="Следующий уровень"
            >
              <Icon name="next" />
            </button>
          )}
          <button
            type="button"
            className="hunt-icon-btn"
            onClick={exitToMap}
            aria-label="К карте уровней"
          >
            <Icon name="map" />
          </button>
        </div>
      )}

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  )
}

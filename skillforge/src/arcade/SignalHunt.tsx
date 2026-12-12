import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import {
  DEFAULT_WINDOW_INDEX,
  EVIDENCE_TARGET,
  LEVEL_SECONDS,
  LEVELS,
  PULSES_PER_LEVEL,
  REVEAL_MS,
  SAMPLE_COUNT,
  SWEEP_MS,
  WINDOWS,
  applyWrongClaim,
  buildTrace,
  clamp,
  clampWindowIndex,
  comboAfterClaim,
  formatClock,
  isSolved,
  resolveClaim,
  scoreLevel,
  starsFor,
} from './signal-hunt'
import type { Candidate, SignalLevel, Trace } from './signal-hunt'
import './signal-hunt.css'

type Phase = 'playing' | 'revealing' | 'resolved' | 'failed' | 'complete'

type HuntStats = {
  level: number
  timeLeftMs: number
  evidence: number
  combo: number
  pulses: number
  windowIndex: number
  phase: Phase
  candidates: number
  wrongClaims: number
  levelScore: number
  levelStars: number
  runStars: number
  failReason: 'time' | 'pulses'
}

type SceneCallbacks = {
  onStats: (stats: HuntStats) => void
  reducedMotion: boolean
}

type SceneData = {
  level?: number
  windowIndex?: number
  run?: { score?: number; stars?: number }
}

type Marker = {
  halo: Phaser.GameObjects.Arc
  ring: Phaser.GameObjects.Arc
  core: Phaser.GameObjects.Arc
  label: Phaser.GameObjects.Text
  candidateIndex: number
  ordinal: number
  x: number
  y: number
  radius: number
  claimed: boolean
}

const INITIAL_STATS: HuntStats = {
  level: 0,
  timeLeftMs: LEVEL_SECONDS * 1000,
  evidence: 0,
  combo: 1,
  pulses: PULSES_PER_LEVEL,
  windowIndex: DEFAULT_WINDOW_INDEX,
  phase: 'playing',
  candidates: 0,
  wrongClaims: 0,
  levelScore: 0,
  levelStars: 0,
  runStars: 0,
  failReason: 'time',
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

const COLORS = {
  bg: 0x0b1820,
  panel: 0x0e1d25,
  cream: 0xf8f5ee,
  teal: 0x8fd0c2,
  gold: 0xe8b86a,
  coral: 0xe88a6d,
  line: 0x2a3d44,
}

const FONT_MONO = "'Cascadia Mono', 'IBM Plex Mono', Consolas, monospace"
const FONT_SERIF = "Georgia, 'Times New Roman', serif"

class SignalScene extends Phaser.Scene {
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean

  private levelIndex = 0
  private level: SignalLevel = LEVELS[0]
  private runScore = 0
  private runStars = 0

  private phase: Phase = 'playing'
  private timeLeftMs = LEVEL_SECONDS * 1000
  private elapsedSeconds = 0
  private pulsesLeft = PULSES_PER_LEVEL
  private evidence = 0
  private combo = 0
  private comboMax = 0
  private wrongClaims = 0
  private levelScore = 0
  private levelStars = 0
  private windowIndex = DEFAULT_WINDOW_INDEX

  private trace!: Trace
  private frozen: Trace | null = null
  private markers: Marker[] = []
  private claimed: number[] = []
  private candidates: Candidate[] = []
  private sweepDone = false
  private revealLeftMs = REVEAL_MS
  private noticeText = ''
  private noticeUntil = 0
  private failReason: 'time' | 'pulses' = 'time'
  private lastSecond = LEVEL_SECONDS

  private bgGfx!: Phaser.GameObjects.Graphics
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
  private nextEvent?: Phaser.Time.TimerEvent

  private muted = false
  private audio: AudioContext | null = null

  constructor(callbacks: SceneCallbacks) {
    super('signal-hunt')
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
  }

  init(data?: object) {
    const payload = (data ?? {}) as SceneData
    this.levelIndex = clamp(Math.round(payload.level ?? 0), 0, LEVELS.length - 1)
    this.windowIndex = clampWindowIndex(payload.windowIndex ?? DEFAULT_WINDOW_INDEX)
    this.runScore = Math.max(0, payload.run?.score ?? 0)
    this.runStars = Math.max(0, payload.run?.stars ?? 0)
  }

  create() {
    this.level = LEVELS[this.levelIndex]
    this.phase = 'playing'
    this.timeLeftMs = LEVEL_SECONDS * 1000
    this.elapsedSeconds = 0
    this.pulsesLeft = PULSES_PER_LEVEL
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
    this.revealLeftMs = REVEAL_MS
    this.noticeText = ''
    this.noticeUntil = 0
    this.failReason = 'time'
    this.nextEvent = undefined
    this.lastSecond = LEVEL_SECONDS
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
      if (this.revealLeftMs <= 0) {
        this.endReveal()
      }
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
    this.revealLeftMs = REVEAL_MS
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
    this.add.text(
      52,
      22,
      `CASE 0${this.levelIndex + 1} / 0${LEVELS.length}`,
      { fontFamily: FONT_MONO, fontSize: '14px', color: '#9fb0ad' },
    )
    this.timerText = this.add
      .text(668, 8, formatClock(this.timeLeftMs), {
        fontFamily: FONT_MONO,
        fontSize: '32px',
        color: '#f8f5ee',
      })
      .setOrigin(1, 0)

    this.statusText = this.add.text(52, 46, '', {
      fontFamily: FONT_MONO,
      fontSize: '20px',
      color: '#f8f5ee',
    })

    const micro = { fontFamily: FONT_MONO, fontSize: '12px', color: '#71817e' }
    this.add.text(52, 76, 'CHAIN', micro)
    this.add.text(520, 76, 'EVIDENCE', micro)
    this.add.text(620, 76, 'PULSES', micro)

    this.comboText = this.add.text(52, 87, '×1', {
      fontFamily: FONT_MONO,
      fontSize: '22px',
      color: '#9fb0ad',
    })

    this.evidencePips = Array.from({ length: EVIDENCE_TARGET }, (_, index) => {
      const pip = this.add
        .rectangle(526 + index * 24, 100, 12, 12, COLORS.gold, 0)
        .setAngle(45)
      pip.setStrokeStyle(1.5, 0x647774, 0.65)
      return pip
    })

    this.pulsePips = Array.from({ length: PULSES_PER_LEVEL }, (_, index) => {
      const pip = this.add.circle(630 + index * 19, 100, 7, COLORS.bg, 0)
      pip.setStrokeStyle(1.5, COLORS.teal, 0.9)
      return pip
    })

    this.meterGfx = this.add.graphics()
    this.revealGfx = this.add.graphics()
    this.add.text(52, 536, 'WINDOW', {
      fontFamily: FONT_MONO,
      fontSize: '10px',
      color: '#71817e',
    })
    this.windowLabel = this.add.text(52, 548, `MA ${WINDOWS[this.windowIndex]}`, {
      fontFamily: FONT_MONO,
      fontSize: '15px',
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
    this.nextEvent?.remove(false)
    this.nextEvent = undefined
    this.overlay?.destroy(true)
    this.overlay = null
  }

  private onDestroy() {
    this.audio?.close()
    this.audio = null
  }

  private onPointerDown(pointer: Phaser.Input.Pointer) {
    if (this.phase === 'resolved' || this.phase === 'failed' || this.phase === 'complete') {
      this.advance()
      return
    }
    if (this.phase === 'playing') {
      if (this.insideChart(pointer.x, pointer.y)) this.requestScan()
      return
    }
    if (this.phase === 'revealing' && this.sweepDone) {
      const ordinal = this.nearestMarker(pointer.x, pointer.y)
      if (ordinal >= 0) this.claim(ordinal)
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
      else if (this.phase !== 'revealing') this.advance()
      return
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if (this.phase !== 'playing') return
      event.preventDefault()
      this.setWindowIndex(this.windowIndex + (event.key === 'ArrowLeft' ? -1 : 1))
      return
    }

    if (event.key === 'r' || event.key === 'R') {
      if (event.repeat || this.phase === 'revealing') return
      if (this.phase === 'resolved' || this.phase === 'complete') this.advance()
      else this.retryLevel()
      return
    }

    if (/^[1-9]$/.test(event.key) && this.phase === 'revealing' && this.sweepDone) {
      this.claim(Number(event.key) - 1)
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
    this.revealLeftMs = REVEAL_MS
    this.spawnMarkers()
    this.drawRevealBar()
    this.updateStatus()
  }

  private spawnMarkers() {
    this.clearMarkers()
    const trace = this.frozen
    if (!trace) return

    trace.candidates.forEach((candidate, ordinal) => {
      const point = this.project(candidate.index, trace.fullSmooth[candidate.index])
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
        ordinal,
        x: point.x,
        y: point.y,
        radius,
        claimed: false,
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
    let bestDistance = 46
    this.markers.forEach((marker) => {
      const distance = Phaser.Math.Distance.Between(x, y, marker.x, marker.y)
      if (distance < bestDistance) {
        bestDistance = distance
        best = marker.ordinal
      }
    })
    return best
  }

  private claim(ordinal: number) {
    if (this.phase !== 'revealing' || !this.sweepDone || !this.frozen) return
    const marker = this.markers.find((entry) => entry.ordinal === ordinal)
    if (!marker || marker.claimed) return
    marker.claimed = true

    const outcome = resolveClaim(this.frozen, marker.candidateIndex, this.claimed)
    if (outcome.correct) {
      this.claimed.push(outcome.anomalyIndex)
      this.evidence += 1
      this.combo = comboAfterClaim(this.combo, true)
      this.comboMax = Math.max(this.comboMax, this.combo)
      this.secureMarker(marker)
      this.playCorrect(this.combo)
      this.noticeText = 'Evidence secured.'
      this.noticeUntil = this.time.now + 900
      this.updateHud()
      this.updateStatus()
      this.report()
      if (isSolved(this.evidence)) this.finishLevel()
      return
    }

    this.wrongClaims += 1
    this.timeLeftMs = applyWrongClaim(this.timeLeftMs)
    this.combo = comboAfterClaim(this.combo, false)
    this.playWrong()
    this.rejectMarker(marker)
    this.updateHud()
    this.report()

    this.noticeText = outcome.decoy
      ? 'Decoy. Four seconds lost.'
      : 'Noise. Four seconds lost.'
    this.noticeUntil = this.time.now + 1300
    this.updateStatus()

    if (this.timeLeftMs <= 0) this.fail('time')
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
    })
    this.levelStars = starsFor(this.levelScore)
    this.runScore += this.levelScore
    this.runStars += this.levelStars
    this.playClear()
    this.noticeText = ''
    this.noticeUntil = 0
    this.updateStatus()
    this.showOverlay(
      `CASE 0${this.levelIndex + 1} CLOSED`,
      `${this.levelScore} pts`,
      this.levelStars,
      this.levelIndex < LEVELS.length - 1 ? 'NEXT CASE…' : 'RUN COMPLETE',
    )
    this.report()
    this.nextEvent = this.time.delayedCall(1700, () => {
      this.nextEvent = undefined
      this.advance()
    })
  }

  private fail(reason: 'time' | 'pulses') {
    if (this.phase === 'failed' || this.phase === 'resolved' || this.phase === 'complete') return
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
    this.showOverlay(
      reason === 'time' ? 'TIME OUT' : 'NO PULSES',
      reason === 'time' ? 'The trace went cold.' : 'The trail went quiet.',
      null,
      'TAP TO RETRY',
    )
    this.report()
  }

  private advance() {
    if (this.nextEvent) {
      this.nextEvent.remove(false)
      this.nextEvent = undefined
    }
    if (this.phase === 'failed') {
      this.retryLevel()
      return
    }
    if (this.phase === 'complete') {
      this.restartRun()
      return
    }
    if (this.phase !== 'resolved') return
    if (this.levelIndex < LEVELS.length - 1) {
      this.scene.restart({
        level: this.levelIndex + 1,
        windowIndex: this.windowIndex,
        run: { score: this.runScore, stars: this.runStars },
      })
      return
    }
    this.phase = 'complete'
    this.noticeText = ''
    this.noticeUntil = 0
    this.updateStatus()
    this.showOverlay(
      'RUN CLEAR',
      `${this.runStars}/9 stars · ${this.runScore} pts`,
      null,
      'R TO RUN AGAIN',
    )
    this.report()
  }

  private retryLevel() {
    this.scene.restart({
      level: this.levelIndex,
      windowIndex: this.windowIndex,
      run: { score: this.runScore, stars: this.runStars },
    })
  }

  private restartRun() {
    this.scene.restart({
      level: 0,
      windowIndex: DEFAULT_WINDOW_INDEX,
      run: { score: 0, stars: 0 },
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
    const good = this.phase === 'resolved' || this.phase === 'complete'
    const plate = this.add.graphics()
    plate.fillStyle(0x09161d, 0.96)
    plate.fillRoundedRect(cx - 236, cy - 118, 472, 236, 18)
    plate.lineStyle(1.5, good ? COLORS.gold : COLORS.coral, 0.55)
    plate.strokeRoundedRect(cx - 236, cy - 118, 472, 236, 18)
    container.add(plate)

    const eyebrow = this.add
      .text(cx, cy - 84, `CASE 0${this.levelIndex + 1} / 0${LEVELS.length}`, {
        fontFamily: FONT_MONO,
        fontSize: '12px',
        color: '#9fb0ad',
      })
      .setOrigin(0.5)
    container.add(eyebrow)

    const heading = this.add
      .text(cx, cy - 48, title, {
        fontFamily: FONT_SERIF,
        fontSize: '32px',
        color: '#f8f5ee',
        align: 'center',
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
        fontSize: '17px',
        color: good ? '#e8b86a' : '#e88a6d',
      })
      .setOrigin(0.5)
    container.add(caption)

    const hintText = this.add
      .text(cx, cy + 78, hint, {
        fontFamily: FONT_MONO,
        fontSize: '13px',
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

  private drawBackground() {
    this.bgGfx = this.add.graphics()
    this.bgGfx.fillStyle(COLORS.panel, 1)
    this.bgGfx.fillRoundedRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height, 16)
    this.bgGfx.lineStyle(1, COLORS.line, 0.9)
    this.bgGfx.strokeRoundedRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height, 16)

    for (let index = 0; index <= 4; index += 1) {
      const y = CHART.top + (index / 4) * CHART.height
      this.bgGfx.lineStyle(1, COLORS.teal, index === 4 ? 0.14 : 0.06)
      this.bgGfx.lineBetween(CHART.left, y, CHART.right, y)
    }
    for (let index = 0; index <= 6; index += 1) {
      const x = CHART.left + (index / 6) * CHART.width
      this.bgGfx.lineStyle(1, COLORS.cream, 0.035)
      this.bgGfx.lineBetween(x, CHART.top, x, CHART.bottom)
    }

    const baselineY = this.valueToY(54)
    this.bgGfx.lineStyle(1, COLORS.cream, 0.08)
    for (let x = CHART.left; x < CHART.right; x += 14) {
      this.bgGfx.lineBetween(x, baselineY, Math.min(x + 6, CHART.right), baselineY)
    }

    const ticks = [0, 15, 30, 45, 60]
    ticks.forEach((tick) => {
      const x = CHART.left + (tick / 60) * CHART.width
      this.bgGfx.lineStyle(1, COLORS.cream, 0.18)
      this.bgGfx.lineBetween(x, CHART.bottom, x, CHART.bottom + 5)
    })
  }

  private drawTrace() {
    const showingScan = this.phase === 'revealing' && this.frozen !== null
    const trace = this.frozen ?? this.trace
    const series = showingScan ? trace.fullSmooth : trace.noiseSmooth
    const color = showingScan ? COLORS.gold : COLORS.teal
    const g = this.traceGfx
    g.clear()

    g.fillStyle(color, showingScan ? 0.055 : 0.03)
    g.beginPath()
    g.moveTo(CHART.left, CHART.bottom)
    series.forEach((value, index) => {
      const point = this.project(index, value)
      g.lineTo(point.x, point.y)
    })
    g.lineTo(CHART.right, CHART.bottom)
    g.closePath()
    g.fillPath()

    if (showingScan) {
      this.strokeSeries(g, trace.fullSeries, 1, COLORS.cream, 0.14)
    }
    this.strokeSeries(g, series, 7, color, 0.08)
    this.strokeSeries(g, series, 2, color, 0.92)

    const endpoint = this.project(SAMPLE_COUNT - 1, series[SAMPLE_COUNT - 1])
    g.fillStyle(color, 1)
    g.fillCircle(endpoint.x, endpoint.y, 3)
  }

  private strokeSeries(
    g: Phaser.GameObjects.Graphics,
    series: number[],
    width: number,
    color: number,
    alpha: number,
  ) {
    g.lineStyle(width, color, alpha)
    g.beginPath()
    series.forEach((value, index) => {
      const point = this.project(index, value)
      if (index === 0) g.moveTo(point.x, point.y)
      else g.lineTo(point.x, point.y)
    })
    g.strokePath()
  }

  private project(index: number, value: number) {
    const x = CHART.left + (index / (SAMPLE_COUNT - 1)) * CHART.width
    return { x, y: this.valueToY(value) }
  }

  private valueToY(value: number): number {
    const normalized = (clamp(value, MIN_VALUE, MAX_VALUE) - MIN_VALUE) / (MAX_VALUE - MIN_VALUE)
    return CHART.bottom - normalized * CHART.height
  }

  private insideChart(x: number, y: number): boolean {
    return x >= CHART.left - 8 && x <= CHART.right + 8 && y >= CHART.top - 8 && y <= CHART.bottom + 8
  }

  private drawRevealBar() {
    this.revealGfx.clear()
    if (this.phase !== 'revealing') return
    const ratio = this.sweepDone ? clamp(this.revealLeftMs / REVEAL_MS, 0, 1) : 1
    this.revealGfx.fillStyle(0x22343c, 1)
    this.revealGfx.fillRoundedRect(CHART.left, 580, CHART.width, 3, 1.5)
    this.revealGfx.fillStyle(COLORS.gold, 0.9)
    this.revealGfx.fillRoundedRect(CHART.left, 580, CHART.width * ratio, 3, 1.5)
  }

  private drawMeter() {
    this.meterGfx.clear()
    const baseX = 120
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
      return
    }
    let text = 'Pick a filter. Pulse the trace.'
    if (this.phase === 'revealing') {
      if (!this.sweepDone) text = 'Scanning the trace…'
      else if (this.candidates.length === 0) text = 'That window erased every spike.'
      else text = 'Claim a ring — or press its number.'
    } else if (this.phase === 'resolved') {
      text = 'Case closed.'
    } else if (this.phase === 'failed') {
      text = this.failReason === 'pulses' ? 'No pulses left.' : 'Time ran out.'
    } else if (this.phase === 'complete') {
      text = 'Run complete.'
    } else if (this.evidence > 0) {
      text = 'Keep the chain. Pulse again.'
    }
    this.statusText.setText(text)
  }

  private report() {
    this.callbacks.onStats({
      level: this.levelIndex,
      timeLeftMs: this.timeLeftMs,
      evidence: this.evidence,
      combo: Math.max(1, this.combo),
      pulses: this.pulsesLeft,
      windowIndex: this.windowIndex,
      phase: this.phase,
      candidates: this.phase === 'revealing' ? this.candidates.length : 0,
      wrongClaims: this.wrongClaims,
      levelScore: this.levelScore,
      levelStars: this.levelStars,
      runStars: this.runStars,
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

type SignalApi = {
  scan: () => void
  setWindow: (index: number) => void
  setMuted: (muted: boolean) => void
}

export default function SignalHunt() {
  const host = useRef<HTMLDivElement>(null)
  const apiRef = useRef<SignalApi | null>(null)
  const mutedRef = useRef(false)
  const [stats, setStats] = useState<HuntStats>(INITIAL_STATS)
  const [muted, setMuted] = useState(false)
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!host.current) return
    let cancelled = false
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const scene = new SignalScene({
      onStats: (next) => {
        if (!cancelled) setStats(next)
      },
      reducedMotion,
    })
    scene.setMuted(mutedRef.current)
    apiRef.current = {
      scan: () => scene.requestScan(),
      setWindow: (index) => scene.setWindowIndex(index),
      setMuted: (value) => scene.setMuted(value),
    }
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: 720,
      height: 620,
      backgroundColor: '#0b1820',
      scene,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true },
    })
    return () => {
      cancelled = true
      game.destroy(true)
      apiRef.current = null
    }
  }, [round])

  const windowIndex = stats.windowIndex
  const locked = stats.phase !== 'playing'
  const canScan = stats.phase === 'playing' && stats.pulses > 0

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

  function restartRun() {
    setStats(INITIAL_STATS)
    setRound((value) => value + 1)
  }

  const announcement =
    stats.phase === 'revealing'
      ? `${stats.candidates} claim targets revealed. ${stats.evidence} of 3 evidence. ${stats.wrongClaims} wrong claims.`
      : stats.phase === 'failed'
        ? stats.failReason === 'pulses'
          ? 'No pulses left. Press R or tap the overlay to retry.'
          : 'Time ran out. Press R or tap the overlay to retry.'
        : stats.phase === 'resolved'
          ? `Case closed. ${stats.levelStars} stars.`
          : stats.phase === 'complete'
            ? `Run complete. ${stats.runStars} stars. Press R to run again.`
            : `Case ${stats.level + 1}. ${stats.evidence} of 3 evidence. Chain ${stats.combo}. ${stats.pulses} ${stats.pulses === 1 ? 'pulse' : 'pulses'} left. ${stats.wrongClaims} wrong claims.`

  return (
    <main className="hunt-shell">
      <header className="hunt-head">
        <a href="#/" className="hunt-back" aria-label="Назад">
          ←
        </a>
        <span>SIGNAL HUNT</span>
      </header>

      <section
        className="hunt-stage"
        ref={host}
        aria-label="Signal Hunt"
        aria-describedby="signal-hunt-help"
      >
        <p id="signal-hunt-help" className="visually-hidden">
          The trace is visual. Choose a moving average window, then press Space to pulse.
          Revealed rings are numbered left to right; press a number key to claim one. Press R
          to retry.
        </p>
      </section>

      <div className="hunt-console">
        <label className={`hunt-filter ${locked ? 'is-locked' : ''}`}>
          <span className="hunt-filter-head">
            <span>Filter</span>
            <b>{WINDOWS[windowIndex]}</b>
          </span>
          <input
            type="range"
            min={0}
            max={WINDOWS.length - 1}
            step={1}
            value={windowIndex}
            disabled={locked}
            onChange={(event) => chooseWindow(Number(event.target.value))}
            onKeyDown={(event) => {
              if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault()
                apiRef.current?.scan()
              }
            }}
            aria-label="Moving average window"
            aria-valuetext={`${WINDOWS[windowIndex]} samples`}
          />
          <span className="hunt-filter-scale" aria-hidden="true">
            <span>raw</span>
            <span>smooth</span>
          </span>
        </label>

        <button
          type="button"
          className="hunt-pulse"
          onClick={() => apiRef.current?.scan()}
          disabled={!canScan}
        >
          <span className="hunt-pulse-dot" aria-hidden="true" />
          <span aria-hidden="true">◎</span>
          <small>{stats.pulses}</small>
        </button>

        <div className="hunt-tools">
          <button
            type="button"
            className="hunt-tool"
            onClick={toggleMute}
            aria-pressed={!muted}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button type="button" className="hunt-tool" onClick={restartRun} aria-label="Заново">
            ↻
          </button>
        </div>
      </div>


      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  )
}

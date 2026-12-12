import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Phaser from 'phaser'
import {
  DAY_SHORT,
  LOOP_LEVELS,
  LOOP_LEVEL_SECONDS,
  LOOP_MAX_STARS,
  LOOP_TOTAL_LEVELS,
  cardById,
  clamp,
  clearPlan,
  createWeekState,
  formatClock,
  placeCard,
  planCount,
  projectWeek,
  removeDay,
  riskLabel,
  simulateWeek,
  usedCardIds,
} from './learning-loop-game-model'
import type {
  Carry,
  LearningCard,
  LoopLevel,
  MetricKey,
  Metrics,
  Risk,
  WeekPlan,
  WeekResult,
  WeekState,
} from './learning-loop-game-model'
import './learning-loop-game.css'

const SERIF = 'Georgia, "Times New Roman", serif'
const SANS = '"IBM Plex Sans", "Segoe UI", Arial, sans-serif'
const MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace'

const BEST_KEY = 'skillforge.learning-loop.arcade.v1'

type Phase = 'planning' | 'running' | 'won' | 'lost' | 'complete'

type HistoryEntry = {
  levelIndex: number
  plan: WeekPlan
  result: WeekResult
}

type Snapshot = {
  levelIndex: number
  phase: Phase
  plan: WeekPlan
  metrics: Metrics
  dueReviews: number
  seconds: number
  selectedCardId: string | null
  cursorDay: number
  message: string
  messageTone: 'neutral' | 'good' | 'bad'
  projected: Metrics
  risk: Risk
  result: WeekResult | null
  reason: string
  stars: number
  score: number
  planCount: number
  usedCardIds: string[]
}

type SoundCue =
  | 'pick'
  | 'place'
  | 'reject'
  | 'run'
  | 'tick'
  | 'good'
  | 'bad'
  | 'win'
  | 'lose'
  | 'time'

const CUES: Record<SoundCue, Array<[number, number, number, OscillatorType, number]>> = {
  pick: [[460, 0, 0.05, 'sine', 0.022]],
  place: [
    [390, 0, 0.055, 'triangle', 0.028],
    [620, 0.04, 0.075, 'sine', 0.02],
  ],
  reject: [[150, 0, 0.09, 'sawtooth', 0.018]],
  run: [
    [240, 0, 0.05, 'triangle', 0.022],
    [320, 0.055, 0.05, 'triangle', 0.022],
    [410, 0.11, 0.07, 'triangle', 0.022],
  ],
  tick: [[680, 0, 0.03, 'sine', 0.012]],
  good: [
    [540, 0, 0.08, 'sine', 0.026],
    [760, 0.07, 0.11, 'sine', 0.022],
  ],
  bad: [
    [190, 0, 0.09, 'triangle', 0.022],
    [135, 0.09, 0.13, 'triangle', 0.022],
  ],
  win: [
    [523, 0, 0.11, 'sine', 0.028],
    [659, 0.09, 0.11, 'sine', 0.025],
    [784, 0.18, 0.13, 'sine', 0.023],
    [1046, 0.29, 0.2, 'sine', 0.021],
  ],
  lose: [
    [230, 0, 0.11, 'triangle', 0.023],
    [185, 0.1, 0.13, 'triangle', 0.023],
    [125, 0.23, 0.2, 'triangle', 0.023],
  ],
  time: [
    [310, 0, 0.08, 'square', 0.014],
    [230, 0.11, 0.1, 'square', 0.014],
    [150, 0.23, 0.16, 'square', 0.014],
  ],
}

let audioContext: AudioContext | null = null
let soundEnabled = true

function playCue(cue: SoundCue) {
  if (!soundEnabled || typeof window === 'undefined') return
  try {
    audioContext ??= new AudioContext()
    if (audioContext.state === 'suspended') void audioContext.resume()
    const now = audioContext.currentTime
    for (const [frequency, offset, duration, type, volume] of CUES[cue]) {
      const oscillator = audioContext.createOscillator()
      const gain = audioContext.createGain()
      oscillator.type = type
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, now + offset)
      gain.gain.linearRampToValueAtTime(volume, now + offset + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration)
      oscillator.connect(gain)
      gain.connect(audioContext.destination)
      oscillator.start(now + offset)
      oscillator.stop(now + offset + duration + 0.03)
    }
  } catch {
    // Sound is an enhancement; the game is fully playable without it.
  }
}

const METRIC_META: Record<MetricKey, { label: string; color: number; hex: string }> = {
  skill: { label: 'SKILL', color: 0x2a8f86, hex: '#2a8f86' },
  energy: { label: 'ENERGY', color: 0xe0b04a, hex: '#e0b04a' },
  retention: { label: 'RETENTION', color: 0x4b6f8a, hex: '#4b6f8a' },
}

const RISK_HEX: Record<Risk, string> = {
  low: '#8fd0a5',
  warn: '#e0b04a',
  high: '#f0b49f',
  critical: '#ff8b73',
}

const KIND_COLOR: Record<LearningCard['kind'], number> = {
  theory: 0x4b6f8a,
  practice: 0x2a8f86,
  review: 0x6f5a9e,
  rest: 0x4f8a5f,
  trap: 0xb3422b,
}

const KIND_TINT: Record<LearningCard['kind'], number> = {
  theory: 0xe5ebef,
  practice: 0xdcece7,
  review: 0xeee5f2,
  rest: 0xe5eddf,
  trap: 0xf4ded6,
}

type Rect = { x: number; y: number; w: number; h: number }

type Layout = {
  portrait: boolean
  width: number
  height: number
  title: { x: number; y: number }
  timer: { x: number; y: number }
  metrics: Record<MetricKey, Rect>
  board: Rect
  weeks: Rect[]
  dayRects: Rect[][]
  hand: Rect
  owl: { x: number; y: number; scale: number }
  run: Rect | null
}

function layoutFor(width: number, height: number, portrait: boolean): Layout {
  if (portrait) {
    const weeks: Rect[] = [
      { x: 16, y: 176, w: 136, h: 344 },
      { x: 159, y: 176, w: 136, h: 344 },
      { x: 302, y: 176, w: 136, h: 344 },
    ]
    const dayRects = weeks.map((week) =>
      Array.from({ length: 7 }, (_, day) => ({
        x: week.x + 5,
        y: week.y + 30 + day * 46,
        w: week.w - 10,
        h: 43,
      })),
    )
    return {
      portrait,
      width,
      height,
      title: { x: 14, y: 8 },
      timer: { x: 446, y: 8 },
      metrics: {
        skill: { x: 8, y: 66, w: 144, h: 74 },
        energy: { x: 156, y: 66, w: 144, h: 74 },
        retention: { x: 304, y: 66, w: 144, h: 74 },
      },
      board: { x: 8, y: 148, w: 444, h: 384 },
      weeks,
      dayRects,
      hand: { x: 8, y: 540, w: 444, h: 198 },
      owl: { x: 438, y: 520, scale: 0.72 },
      run: { x: 8, y: 748, w: 444, h: 52 },
    }
  }

  const weeks: Rect[] = [
    { x: 180, y: 104, w: 240, h: 358 },
    { x: 430, y: 104, w: 240, h: 358 },
    { x: 680, y: 104, w: 240, h: 358 },
  ]
  const dayRects = weeks.map((week) =>
    Array.from({ length: 7 }, (_, day) => ({
      x: week.x + 8,
      y: week.y + 30 + day * 48,
      w: week.w - 16,
      h: 45,
    })),
  )
  return {
    portrait,
    width,
    height,
    title: { x: 24, y: 8 },
    timer: { x: 936, y: 6 },
    metrics: {
      skill: { x: 22, y: 76, w: 128, h: 128 },
      energy: { x: 22, y: 212, w: 128, h: 142 },
      retention: { x: 22, y: 362, w: 128, h: 110 },
    },
    board: { x: 160, y: 76, w: 780, h: 400 },
    weeks,
    dayRects,
    hand: { x: 20, y: 486, w: 920, h: 100 },
    owl: { x: 930, y: 452, scale: 1 },
    run: null,
  }
}

function snapshotFor(levelIndex: number, carry: Carry | null): Snapshot {
  const level = LOOP_LEVELS[levelIndex]
  const state = createWeekState(levelIndex, carry)
  const projection = projectWeek(level, state)
  return {
    levelIndex,
    phase: 'planning',
    plan: state.plan,
    metrics: state.metrics,
    dueReviews: state.dueReviews,
    seconds: LOOP_LEVEL_SECONDS,
    selectedCardId: null,
    cursorDay: 0,
    message:
      state.dueReviews > 0
        ? `${state.dueReviews} reviews are due. Pick a card.`
        : 'Drag a card onto a day.',
    messageTone: 'neutral',
    projected: projection.final,
    risk: projection.risk,
    result: null,
    reason: '',
    stars: 0,
    score: 0,
    planCount: 0,
    usedCardIds: [],
  }
}

type SceneCallbacks = {
  onStats: (snapshot: Snapshot) => void
  onContinue: () => void
  reducedMotion: boolean
  muted: boolean
}

type CardView = {
  card: LearningCard
  container: Phaser.GameObjects.Container
  highlight: Phaser.GameObjects.Graphics
  homeX: number
  homeY: number
  w: number
  h: number
  dragging: boolean
}

type GaugeView = {
  key: MetricKey
  rect: Rect
  fill: Phaser.GameObjects.Graphics
  value: Phaser.GameObjects.Text
  now: Phaser.GameObjects.Text
  target: Phaser.GameObjects.Text
  risk: Phaser.GameObjects.Text | null
}

type RunView = {
  container: Phaser.GameObjects.Container
  bg: Phaser.GameObjects.Graphics
  label: Phaser.GameObjects.Text
  enabled: boolean
}

class LearningScene extends Phaser.Scene {
  private readonly levelIndex: number
  private readonly carry: Carry | null
  private readonly history: HistoryEntry[]
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean

  private level: LoopLevel
  private state: WeekState
  private layout!: Layout
  private phase: Phase = 'planning'
  private seconds = LOOP_LEVEL_SECONDS
  private selectedCardId: string | null = null
  private cursorDay = 0
  private hoverDay = -1
  private hoveredCardId: string | null = null
  private message = ''
  private messageTone: 'neutral' | 'good' | 'bad' = 'neutral'
  private result: WeekResult | null = null
  private reason = ''
  private metrics: Metrics
  private projected: Metrics
  private risk: Risk = 'low'
  private muted: boolean

  private boardLayer!: Phaser.GameObjects.Container
  private handLayer!: Phaser.GameObjects.Container
  private cursorGfx!: Phaser.GameObjects.Graphics
  private dropGfx!: Phaser.GameObjects.Graphics
  private runGfx!: Phaser.GameObjects.Graphics
  private timerGfx!: Phaser.GameObjects.Graphics
  private timerText!: Phaser.GameObjects.Text
  private statusText!: Phaser.GameObjects.Text
  private handCountText!: Phaser.GameObjects.Text
  private owlAlert!: Phaser.GameObjects.Text
  private owl!: Phaser.GameObjects.Container
  private timerEvent?: Phaser.Time.TimerEvent
  private runTimers: Phaser.Time.TimerEvent[] = []
  private overlay: Phaser.GameObjects.Container | null = null
  private dayZones: Phaser.GameObjects.Zone[][] = []
  private cardViews = new Map<string, CardView>()
  private gaugeViews = new Map<MetricKey, GaugeView>()
  private runView: RunView | null = null

  constructor(data: {
    levelIndex: number
    carry: Carry | null
    history: HistoryEntry[]
    callbacks: SceneCallbacks
  }) {
    super('learning-loop')
    this.levelIndex = Math.max(0, Math.min(LOOP_TOTAL_LEVELS - 1, data.levelIndex))
    this.carry = data.carry
    this.history = data.history
    this.callbacks = data.callbacks
    this.reducedMotion = data.callbacks.reducedMotion
    this.muted = data.callbacks.muted
    this.level = LOOP_LEVELS[this.levelIndex]
    this.state = createWeekState(this.levelIndex, data.carry)
    this.metrics = { ...this.state.metrics }
    this.projected = { ...this.state.metrics }
    this.message = this.state.dueReviews > 0 ? `${this.state.dueReviews} reviews are due.` : 'Drag a card onto a day.'
  }

  create() {
    this.level = LOOP_LEVELS[this.levelIndex]
    this.state = createWeekState(this.levelIndex, this.carry)
    this.metrics = { ...this.state.metrics }
    this.syncProjection()
    this.layout = layoutFor(this.scale.width, this.scale.height, this.layoutPortrait())
    this.cameras.main.setBackgroundColor('#0d1918')
    if (this.muted) soundEnabled = false

    this.drawDesk()
    this.drawHeader()
    this.drawGauges()
    this.drawBoardFrame()
    this.buildBoard()
    this.buildHand()
    this.buildRunButton()
    this.buildOwl()
    this.bindInput()
    this.createTimer()
    this.refreshAll()
    this.emit()
    this.intro()
  }

  private layoutPortrait(): boolean {
    return this.scale.width < 600
  }

  public setMuted(muted: boolean) {
    this.muted = muted
    soundEnabled = !muted
  }

  public selectCard(cardId: string) {
    if (this.phase !== 'planning' || !this.level.hand.includes(cardId)) return
    if (usedCardIds(this.state.plan).has(cardId)) return
    this.selectedCardId = this.selectedCardId === cardId ? null : cardId
    this.hoverDay = -1
    this.refreshHand()
    this.refreshBoard()
    this.drawCursor()
    this.drawDrop()
    this.setMessage(
      this.selectedCardId
        ? `${cardById(cardId)?.title ?? 'Card'} selected. Pick a day.`
        : 'Card released.',
      'neutral',
    )
    playCue('pick')
  }

  public placeSelected(day?: number) {
    if (this.phase !== 'planning') return
    if (!this.selectedCardId) {
      this.setMessage('Pick a card first.', 'bad')
      playCue('reject')
      return
    }
    const target = day ?? this.firstFreeDay()
    if (target < 0) {
      this.setMessage('The week is full.', 'bad')
      playCue('reject')
      return
    }
    this.placeCardAt(this.selectedCardId, target)
  }

  public removeAt(day: number) {
    if (this.phase !== 'planning') return
    if (!this.state.plan[day]) return
    this.state = removeDay(this.state, day)
    this.selectedCardId = null
    this.syncProjection()
    this.refreshAll()
    this.setMessage('Day cleared.', 'neutral')
    playCue('pick')
  }

  public clearWeek() {
    if (this.phase !== 'planning') return
    if (planCount(this.state.plan) === 0) return
    this.state = clearPlan(this.state)
    this.selectedCardId = null
    this.syncProjection()
    this.refreshAll()
    this.setMessage('Week cleared. Start again.', 'neutral')
    playCue('pick')
  }

  public runWeek() {
    if (this.phase !== 'planning') return
    if (planCount(this.state.plan) === 0) {
      this.setMessage('Place at least one card.', 'bad')
      playCue('reject')
      return
    }
    const result = simulateWeek(this.level, this.state)
    this.result = result
    this.phase = 'running'
    this.selectedCardId = null
    this.reason = result.reason
    this.syncProjection()
    this.refreshAll()
    this.emit()
    playCue('run')

    if (this.reducedMotion) {
      this.metrics = { ...result.final }
      this.syncGauges()
      this.time.delayedCall(40, () => this.finishRun(result))
      return
    }
    this.runTimers.push(this.time.delayedCall(260, () => this.runStep(result, 0)))
  }

  private runStep(result: WeekResult, index: number) {
    if (this.phase !== 'running') return
    if (index >= result.days.length) {
      this.finishRun(result)
      return
    }
    const day = result.days[index]
    this.metrics = {
      skill: day.skill,
      energy: day.energy,
      retention: day.retention,
    }
    this.syncGauges()
    this.drawRunDay(day.day)
    if (day.notes.length > 0) {
      this.message = day.notes[0]
      this.messageTone = day.notes.some((note) => note.includes('zero') || note.includes('returned'))
        ? 'bad'
        : 'neutral'
    } else {
      const card = day.cardId ? cardById(day.cardId) : undefined
      this.message = card ? `${card.title} on ${DAY_SHORT[day.day]}.` : `${DAY_SHORT[day.day]} passes.`
      this.messageTone = 'neutral'
    }
    this.statusText.setText(this.message)
    playCue(day.energy <= 0 ? 'bad' : 'tick')

    if (day.energy <= 0) {
      this.runTimers.push(this.time.delayedCall(440, () => this.finishRun(result)))
      return
    }
    this.runTimers.push(
      this.time.delayedCall(index === result.days.length - 1 ? 260 : 170, () =>
        this.runStep(result, index + 1),
      ),
    )
  }

  private finishRun(result: WeekResult) {
    if (this.phase !== 'running') return
    this.result = result
    this.metrics = { ...result.final }
    this.phase =
      result.goalMet && this.levelIndex === LOOP_TOTAL_LEVELS - 1
        ? 'complete'
        : result.goalMet
          ? 'won'
          : 'lost'
    this.reason = result.reason
    this.syncProjection()
    this.refreshAll()
    this.drawRunDay(-1)
    this.updateOwl()
    this.showOverlay(result)
    this.emit()

    if (result.goalMet) {
      playCue('win')
      this.confetti(this.phase === 'complete' ? 54 : 34)
      if (result.missedReviews > 0) this.flyDueCards(result.missedReviews)
    } else {
      playCue('lose')
      if (!this.reducedMotion) this.cameras.main.shake(240, 0.006)
    }
  }

  private failTime() {
    if (this.phase !== 'planning') return
    this.phase = 'lost'
    this.result = null
    this.reason = 'Time. The week was not run.'
    this.selectedCardId = null
    this.syncProjection()
    this.refreshAll()
    this.showOverlay(null)
    this.emit()
    playCue('time')
  }

  private placeCardAt(cardId: string, day: number): boolean {
    if (this.phase !== 'planning') return false
    const result = placeCard(this.level, this.state, cardId, day)
    if (result.error) {
      this.reject(result.error)
      return false
    }
    this.state = result.state
    this.selectedCardId = null
    this.hoverDay = -1
    this.cursorDay = day
    this.syncProjection()
    this.refreshAll()
    const count = planCount(this.state.plan)
    this.setMessage(
      count >= this.level.maxCards ? 'Week full. Run it.' : 'Placed. Add another.',
      'good',
    )
    playCue('place')
    this.owlReact()
    return true
  }

  private firstFreeDay(): number {
    return this.state.plan.findIndex((id) => id === null)
  }

  private reject(text: string) {
    this.setMessage(text, 'bad')
    playCue('reject')
    if (!this.reducedMotion) this.cameras.main.shake(90, 0.0025)
  }

  private setMessage(text: string, tone: 'neutral' | 'good' | 'bad') {
    this.message = text
    this.messageTone = tone
    this.statusText?.setText(text)
    this.statusText?.setColor(tone === 'bad' ? '#f0b49f' : tone === 'good' ? '#8fd0a5' : '#a9c0ba')
    this.emit()
  }

  private syncProjection() {
    if (this.result) {
      this.projected = { ...this.result.final }
      this.risk = this.result.risk
      return
    }
    const projection = projectWeek(this.level, this.state)
    this.projected = projection.final
    this.risk = projection.risk
  }

  private targetFor(key: MetricKey): number {
    if (key === 'skill') return this.level.target
    if (key === 'retention') return this.level.retentionGoal
    return this.level.energyGoal
  }

  private emit() {
    const projection = this.result
      ? this.result.final
      : projectWeek(this.level, this.state).final
    const risk = this.result ? this.result.risk : projectWeek(this.level, this.state).risk
    this.callbacks.onStats({
      levelIndex: this.levelIndex,
      phase: this.phase,
      plan: [...this.state.plan],
      metrics: { ...this.metrics },
      dueReviews: this.state.dueReviews,
      seconds: this.seconds,
      selectedCardId: this.selectedCardId,
      cursorDay: this.cursorDay,
      message: this.message,
      messageTone: this.messageTone,
      projected: { ...projection },
      risk,
      result: this.result,
      reason: this.reason,
      stars: this.result?.stars ?? 0,
      score: this.result?.score ?? 0,
      planCount: planCount(this.state.plan),
      usedCardIds: [...usedCardIds(this.state.plan)],
    })
  }

  private refreshAll() {
    this.refreshBoard()
    this.refreshHand()
    this.refreshRunButton()
    this.syncGauges()
    this.updateTimer()
    this.syncZones()
    this.drawCursor()
    this.drawDrop()
    this.updateOwl()
  }

  private drawDesk() {
    const { width, height, portrait } = this.layout
    const g = this.add.graphics()
    g.fillStyle(0x0d1918, 1).fillRect(0, 0, width, height)
    g.fillStyle(0x122421, 1).fillRect(0, 0, width, portrait ? 60 : 64)
    g.lineStyle(1, 0xf4eddc, 0.025)
    for (let x = 0; x < width; x += 48) g.lineBetween(x, 0, x, height)
    for (let y = 0; y < height; y += 48) g.lineBetween(0, y, width, y)

    const lampX = portrait ? 362 : 790
    g.fillStyle(0xf0c987, 0.045).fillCircle(lampX, 22, portrait ? 150 : 210)
    g.fillStyle(0xf0c987, 0.08).fillCircle(lampX, 24, portrait ? 70 : 96)
    g.lineStyle(1, 0xf4eddc, 0.18).lineBetween(lampX, 0, lampX, 28)
    g.fillStyle(0x243a34, 1).fillTriangle(lampX - 22, 28, lampX + 22, 28, lampX, 48)
    g.fillStyle(0xffe7b7, 0.9).fillCircle(lampX, 52, 4)

    g.lineStyle(1, 0xf4eddc, 0.05)
    if (!portrait) {
      g.strokeCircle(48, height - 24, 22)
      g.strokeCircle(48, height - 24, 18)
    }

    g.fillStyle(0x08110f, 0.5).fillRoundedRect(
      this.layout.board.x + 5,
      this.layout.board.y + 8,
      this.layout.board.w,
      this.layout.board.h,
      14,
    )
    g.fillStyle(0xf4eddc, 1).fillRoundedRect(
      this.layout.board.x,
      this.layout.board.y,
      this.layout.board.w,
      this.layout.board.h,
      14,
    )
    g.lineStyle(1, 0xd4c7b1, 1).strokeRoundedRect(
      this.layout.board.x,
      this.layout.board.y,
      this.layout.board.w,
      this.layout.board.h,
      14,
    )
    g.fillStyle(0xe7dcc8, 1).fillRoundedRect(
      this.layout.board.x + 6,
      this.layout.board.y + 6,
      this.layout.board.w - 12,
      this.layout.board.h - 12,
      10,
    )
    g.fillStyle(0xfffaf0, 1).fillRoundedRect(
      this.layout.board.x + 10,
      this.layout.board.y + 10,
      this.layout.board.w - 20,
      this.layout.board.h - 20,
      8,
    )

    const tapeColor = portrait ? 0x2a8f86 : 0x2a8f86
    const tape = this.add
      .rectangle(this.layout.board.x + 44, this.layout.board.y + 7, 58, 16, tapeColor, 0.8)
      .setAngle(-7)
    const tape2 = this.add
      .rectangle(
        this.layout.board.x + this.layout.board.w - 54,
        this.layout.board.y + 5,
        50,
        14,
        0xd65a3a,
        0.62,
      )
      .setAngle(6)
    tape.setDepth(3)
    tape2.setDepth(3)

    g.fillStyle(0xd7c9b2, 0.8)
    for (let hole = 0; hole < 3; hole += 1) {
      g.fillCircle(this.layout.board.x + 7, this.layout.board.y + 54 + hole * 54, 2.5)
    }
  }

  private drawHeader() {
    const { title, portrait, width } = this.layout
    this.add
      .text(title.x, title.y, 'LEARNING LOOP', {
        fontFamily: SERIF,
        fontSize: portrait ? '19px' : '26px',
        color: '#f4eddc',
      })
      .setShadow(0, 2, '#000000', 5, false, true)
    this.add.text(title.x + 1, title.y + (portrait ? 24 : 30), '3 WEEKS · ONE LOOP', {
      fontFamily: MONO,
      fontSize: portrait ? '7px' : '8px',
      color: '#7f9a91',
    })

    this.statusText = this.add.text(title.x, title.y + (portrait ? 37 : 44), this.message, {
      fontFamily: MONO,
      fontSize: portrait ? '8.5px' : '9.5px',
      color: '#a9c0ba',
      wordWrap: { width: portrait ? width - 118 : width - 220 },
    })

    this.timerText = this.add
      .text(this.layout.timer.x, this.layout.timer.y, formatClock(this.seconds), {
        fontFamily: MONO,
        fontSize: portrait ? '25px' : '29px',
        color: '#f4eddc',
      })
      .setOrigin(1, 0)
    this.add
      .text(this.layout.timer.x, this.layout.timer.y + (portrait ? 31 : 35), 'SECONDS', {
        fontFamily: MONO,
        fontSize: '7px',
        color: '#7f9a91',
      })
      .setOrigin(1, 0)

    this.timerGfx = this.add.graphics()
    this.drawTimerBar()
  }

  private drawTimerBar() {
    if (!this.timerGfx) return
    const { width, portrait } = this.layout
    const y = portrait ? 60 : 66
    const x = portrait ? 14 : 24
    const w = width - x * 2
    const ratio = clamp((this.seconds / LOOP_LEVEL_SECONDS) * 100) / 100
    this.timerGfx.clear()
    this.timerGfx.fillStyle(0x243b35, 1).fillRoundedRect(x, y, w, 2, 1)
    this.timerGfx
      .fillStyle(this.seconds <= 10 ? 0xd65a3a : 0xe0b04a, 0.9)
      .fillRoundedRect(x, y, Math.max(2, w * ratio), 2, 1)
  }

  private drawGauges() {
    const keys: MetricKey[] = ['skill', 'energy', 'retention']
    for (const key of keys) {
      const rect = this.layout.metrics[key]
      const meta = METRIC_META[key]
      const panel = this.add.graphics()
      panel.fillStyle(0x10201d, 0.95).fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
      panel.lineStyle(1, 0x2d443e, 0.9).strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
      panel.fillStyle(meta.color, 0.12).fillRoundedRect(rect.x + 10, rect.y + 5, rect.w - 20, 2, 1)

      this.add.text(rect.x + 10, rect.y + 7, meta.label, {
        fontFamily: MONO,
        fontSize: this.layout.portrait ? '7.5px' : '9px',
        color: '#8ea69f',
      })

      const fill = this.add.graphics()
      const value = this.add
        .text(rect.x + rect.w - 10, rect.y + 2, '0', {
          fontFamily: SERIF,
          fontSize: this.layout.portrait ? '21px' : '27px',
          color: '#f4eddc',
        })
        .setOrigin(1, 0)
      const target = this.add.text(rect.x + 10, rect.y + (this.layout.portrait ? 28 : 34), 'TARGET', {
        fontFamily: MONO,
        fontSize: this.layout.portrait ? '7.5px' : '9px',
        color: '#b9a77f',
      })
      const now = this.add
        .text(rect.x + rect.w - 10, rect.y + (this.layout.portrait ? 26 : 32), '', {
          fontFamily: MONO,
          fontSize: this.layout.portrait ? '6.5px' : '7.5px',
          color: '#6f8a82',
        })
        .setOrigin(1, 0)
      const risk =
        key === 'energy'
          ? this.add.text(
              rect.x + 10,
              rect.y + rect.h - (this.layout.portrait ? 11 : 12),
              '',
              {
                fontFamily: MONO,
                fontSize: this.layout.portrait ? '7px' : '8px',
                color: RISK_HEX.low,
              },
            )
          : null

      this.gaugeViews.set(key, { key, rect, fill, value, now, target, risk })
    }
    this.syncGauges()
  }

  private syncGauges() {
    for (const key of this.gaugeViews.keys()) this.redrawGauge(key)
  }

  private redrawGauge(key: MetricKey) {
    const view = this.gaugeViews.get(key)
    if (!view) return
    const meta = METRIC_META[key]
    const rect = view.rect
    const current = clamp(this.metrics[key])
    const projected = clamp(this.projected[key])
    const value = this.phase === 'planning' ? projected : current
    const target = this.targetFor(key)
    const barH = 6
    const barY = rect.y + rect.h - (key === 'energy' ? 25 : 18)
    const barX = rect.x + 10
    const barW = rect.w - 20

    view.fill.clear()
    view.fill.fillStyle(0x0a1714, 0.95).fillRoundedRect(barX, barY, barW, barH, 3)
    if (projected > 0) {
      view.fill
        .fillStyle(meta.color, 0.25)
        .fillRoundedRect(barX, barY, Math.max(3, (projected / 100) * barW), barH, 3)
    }
    if (value > 0) {
      const color =
        key === 'energy' && (this.risk === 'high' || this.risk === 'critical')
          ? 0xd65a3a
          : meta.color
      view.fill
        .fillStyle(color, 1)
        .fillRoundedRect(barX, barY, Math.max(3, (value / 100) * barW), barH, 3)
    }
    const markerX = barX + (Math.min(100, target) / 100) * barW
    view.fill.lineStyle(1.5, 0xd8b46a, 0.95).lineBetween(markerX, barY - 3, markerX, barY + barH + 3)

    view.value.setText(String(value))
    view.now.setText(`NOW ${current}`)
    view.now.setVisible(this.phase === 'planning' && current !== value)
    const color =
      key === 'skill'
        ? value >= target
          ? '#8fd0a5'
          : '#f0b49f'
        : key === 'retention'
          ? value >= target
            ? '#a9c8d8'
            : '#f0b49f'
          : this.risk === 'critical'
            ? '#ff8b73'
            : '#f4eddc'
    view.value.setColor(color)
    view.target.setText(`TARGET ${target}`)
    if (view.risk) {
      view.risk.setText(this.riskText())
      view.risk.setColor(RISK_HEX[this.risk])
    }
  }

  private riskText(): string {
    if (
      (this.phase === 'won' || this.phase === 'complete') &&
      this.risk !== 'low'
    ) {
      return 'TIGHT FINISH'
    }
    return riskLabel(this.risk)
  }

  private drawBoardFrame() {
    const { board, portrait } = this.layout
    this.add.text(board.x + 18, board.y + 17, '3-WEEK CALENDAR', {
      fontFamily: MONO,
      fontSize: portrait ? '7.5px' : '8px',
      color: '#8a7a60',
    })
    this.add
      .text(board.x + board.w - 18, board.y + 17, portrait ? 'TAP A DAY' : 'DRAG → DAY', {
        fontFamily: MONO,
        fontSize: portrait ? '7.5px' : '8px',
        color: '#a4442c',
      })
      .setOrigin(1, 0)
  }

  private buildBoard() {
    this.boardLayer = this.add.container(0, 0)
    this.cursorGfx = this.add.graphics()
    this.dropGfx = this.add.graphics()
    this.runGfx = this.add.graphics()
    this.buildDayZones()
  }

  private buildDayZones() {
    this.dayZones = this.layout.dayRects.map((week, weekIndex) =>
      week.map((rect, day) => {
        const zone = this.add.zone(rect.x, rect.y, rect.w, rect.h).setOrigin(0)
        zone.setInteractive()
        zone.on('pointerover', () => {
          if (weekIndex !== this.levelIndex || this.phase !== 'planning') return
          this.hoverDay = day
          this.drawDrop()
        })
        zone.on('pointerout', () => {
          if (this.hoverDay === day) {
            this.hoverDay = -1
            this.drawDrop()
          }
        })
        zone.on('pointerdown', () => {
          if (this.phase === 'won' || this.phase === 'lost' || this.phase === 'complete') {
            this.callbacks.onContinue()
            return
          }
          if (weekIndex !== this.levelIndex || this.phase !== 'planning') return
          this.cursorDay = day
          if (this.state.plan[day]) this.removeAt(day)
          else if (this.selectedCardId) this.placeCardAt(this.selectedCardId, day)
          else this.setMessage('Pick a card first.', 'bad')
        })
        return zone
      }),
    )
    this.syncZones()
  }

  private syncZones() {
    this.dayZones.forEach((week, weekIndex) => {
      for (const zone of week) {
        if (zone.input) zone.input.enabled = weekIndex === this.levelIndex && this.phase === 'planning'
      }
    })
  }

  private refreshBoard() {
    this.boardLayer.removeAll(true)
    const { weeks, dayRects, portrait } = this.layout

    weeks.forEach((week, weekIndex) => {
      const current = weekIndex === this.levelIndex
      const past = weekIndex < this.levelIndex
      const entry = past
        ? this.history.find((item) => item.levelIndex === weekIndex) ?? null
        : null
      const plan = current ? this.state.plan : entry?.plan ?? null
      const futureLevel = LOOP_LEVELS[weekIndex]

      const header = this.add.graphics()
      header.fillStyle(current ? 0xfff4df : past ? 0xece2cf : 0xe4dac7, current ? 1 : 0.72)
      header.fillRoundedRect(week.x, week.y, week.w, 26, 6)
      header.lineStyle(1, current ? 0xd8c092 : 0xd4c7b1, 0.85)
      header.strokeRoundedRect(week.x, week.y, week.w, 26, 6)
      this.boardLayer.add(header)

      const title = current ? `WEEK ${weekIndex + 1} · NOW` : `WEEK ${weekIndex + 1}`
      this.boardLayer.add(
        this.add.text(week.x + 8, week.y + 6, title, {
          fontFamily: MONO,
          fontSize: portrait ? '8.5px' : '8.5px',
          color: current ? '#a83a20' : past ? '#4f6f5b' : '#8d8273',
        }),
      )
      const status = past
        ? entry
          ? `★ ${entry.result.stars}`
          : '—'
        : current
          ? `T ${this.level.target}`
          : `T ${futureLevel.target}`
      this.boardLayer.add(
        this.add
          .text(week.x + week.w - 8, week.y + 6, status, {
            fontFamily: MONO,
            fontSize: portrait ? '8px' : '8px',
            color: past ? '#4f6f5b' : current ? '#a83a20' : '#8d8273',
          })
          .setOrigin(1, 0),
      )
      if (current && this.state.dueReviews > 0) {
        const pill = this.add.graphics()
        pill.fillStyle(0xb3422b, 0.92)
        pill.fillRoundedRect(week.x + week.w - 42, week.y + 14, 34, 10, 4)
        this.boardLayer.add(pill)
        this.boardLayer.add(
          this.add
            .text(week.x + week.w - 25, week.y + 15, `${this.state.dueReviews} DUE`, {
              fontFamily: MONO,
              fontSize: '6px',
              color: '#fff4ea',
            })
            .setOrigin(0.5, 0),
        )
      }

      dayRects[weekIndex].forEach((rect, day) => {
        const cell = this.add.graphics()
        const fill = current ? 0xfffaf0 : past ? 0xeee5d4 : 0xe4dac7
        cell.fillStyle(fill, current ? 1 : past ? 0.9 : 0.55)
        cell.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 5)
        cell.lineStyle(1, current ? 0xd4c3a3 : 0xd8cbb6, current ? 0.95 : 0.55)
        cell.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 5)
        this.boardLayer.add(cell)

        this.boardLayer.add(
          this.add.text(rect.x + 6, rect.y + 4, DAY_SHORT[day].toUpperCase(), {
            fontFamily: MONO,
            fontSize: portrait ? '7.5px' : '8.5px',
            color: current ? '#8a7a60' : '#9a8f7d',
          }),
        )

        const cardId = plan?.[day] ?? null
        const card = cardId ? cardById(cardId) : undefined
        if (card) {
          this.drawCardToken(rect, card, orientationAlpha(past))
        } else if (current) {
          this.boardLayer.add(
            this.add
              .text(rect.x + rect.w - 10, rect.y + rect.h / 2 - 7, '+', {
                fontFamily: MONO,
                fontSize: '11px',
                color: '#b7a98f',
              })
              .setOrigin(0.5, 0),
          )
        }

        const event =
          (current || past) &&
          (current ? this.level.events : futureLevel.events).find((item) => item.day === day)
        if (event) {
          const dot = this.add.graphics()
          dot.fillStyle(0xb3422b, 0.9).fillCircle(rect.x + 7, rect.y + rect.h - 7, 2.2)
          this.boardLayer.add(dot)
          if (!card && current && !portrait) {
            this.boardLayer.add(
              this.add.text(rect.x + 13, rect.y + rect.h - 12, event.title, {
                fontFamily: SANS,
                fontSize: '6px',
                color: '#a4442c',
              }),
            )
          }
        }
      })

      if (past && !entry) {
        this.boardLayer.add(
          this.add
            .text(week.x + week.w / 2, week.y + week.h / 2, 'not played', {
              fontFamily: MONO,
              fontSize: '7px',
              color: '#a2937c',
            })
            .setOrigin(0.5)
            .setAlpha(0.7),
        )
      }
      if (!past && !current) {
        this.boardLayer.add(
          this.add
            .text(week.x + week.w / 2, week.y + week.h / 2 + 4, futureLevel.title, {
              fontFamily: SERIF,
              fontSize: portrait ? '10px' : '12px',
              color: '#8d8273',
              align: 'center',
              wordWrap: { width: week.w - 20 },
            })
            .setOrigin(0.5)
            .setAlpha(0.62),
        )
      }
    })
  }

  private drawCardToken(rect: Rect, card: LearningCard, alpha: number) {
    const tokenY = rect.y + 15
    const tokenH = rect.h - 18
    const g = this.add.graphics()
    g.fillStyle(KIND_TINT[card.kind], alpha).fillRoundedRect(rect.x + 4, tokenY, rect.w - 8, tokenH, 4)
    g.fillStyle(KIND_COLOR[card.kind], alpha).fillRoundedRect(rect.x + 4, tokenY, 3, tokenH, 2)
    if (card.kind === 'trap') {
      g.lineStyle(1, 0xb3422b, alpha).strokeRoundedRect(rect.x + 4, tokenY, rect.w - 8, tokenH, 4)
    }
    this.boardLayer.add(g)
    this.boardLayer.add(
      this.add.text(rect.x + 10, tokenY + 2, card.title, {
        fontFamily: SANS,
        fontSize: this.layout.portrait ? '9px' : '10.5px',
        color: '#26302b',
      }),
    )
    this.boardLayer.add(
      this.add
        .text(rect.x + rect.w - 7, tokenY + 2, effectLine(card), {
          fontFamily: MONO,
          fontSize: this.layout.portrait ? '6.8px' : '7.8px',
          color: '#6f6a5f',
        })
        .setOrigin(1, 0)
        .setAlpha(alpha),
    )
  }

  private buildHand() {
    this.handLayer = this.add.container(0, 0)
    const { hand, portrait } = this.layout
    const panel = this.add.graphics()
    panel.fillStyle(0x10201d, 0.96).fillRoundedRect(hand.x, hand.y, hand.w, hand.h, 12)
    panel.lineStyle(1, 0x2d443e, 0.9).strokeRoundedRect(hand.x, hand.y, hand.w, hand.h, 12)
    panel.fillStyle(0xe0b04a, 0.35).fillRoundedRect(hand.x + 10, hand.y + 5, 22, 2, 1)
    this.handLayer.add(panel)
    this.handLayer.add(
      this.add.text(hand.x + 10, hand.y + 10, 'HAND', {
        fontFamily: MONO,
        fontSize: portrait ? '8px' : '9px',
        color: '#a9c0ba',
      }),
    )
    this.handCountText = this.add
      .text(hand.x + hand.w - 10, hand.y + 10, '0 / 3', {
        fontFamily: MONO,
        fontSize: portrait ? '8px' : '9px',
        color: '#7f9a91',
      })
      .setOrigin(1, 0)
    this.handLayer.add(this.handCountText)
    if (!portrait) {
      this.handLayer.add(
        this.add
          .text(hand.x + hand.w - 54, hand.y + 10, 'DRAG OR TAP', {
            fontFamily: MONO,
            fontSize: '7px',
            color: '#5f7a72',
          })
          .setOrigin(1, 0),
      )
    }

    const cards = this.level.hand
      .map((id) => cardById(id))
      .filter((card): card is LearningCard => Boolean(card))
    const perRow = portrait ? 4 : 8
    const gap = portrait ? 8 : 7
    const rows = Math.ceil(cards.length / perRow)
    const cardH = portrait ? 74 : 68
    const slotW = portrait
      ? (hand.w - 20 - (perRow - 1) * gap) / perRow
      : (hand.w - 20 - (perRow - 1) * gap) / perRow
    const usedRows = rows
    const totalH = usedRows * cardH + (usedRows - 1) * (portrait ? 12 : 0)
    const startY = hand.y + (hand.h - totalH) / 2 + 8

    cards.forEach((card, index) => {
      const row = Math.floor(index / perRow)
      const inRow = Math.min(perRow, cards.length - row * perRow)
      const rowW = inRow * slotW + (inRow - 1) * gap
      const startX = hand.x + (hand.w - rowW) / 2
      const col = index % perRow
      const x = startX + col * (slotW + gap) + slotW / 2
      const y = startY + row * (cardH + 12) + cardH / 2
      this.createCardView(card, x, y, slotW, cardH)
    })
  }

  private buildRunButton() {
    const rect = this.layout.run
    if (!rect) return
    const container = this.add.container(rect.x + rect.w / 2, rect.y + rect.h / 2)
    const bg = this.add.graphics()
    const label = this.add
      .text(0, 0, 'RUN WEEK  →', {
        fontFamily: MONO,
        fontSize: '12px',
        color: '#fff8ec',
      })
      .setOrigin(0.5)
    container.add([bg, label])
    container.setSize(rect.w, rect.h)
    container.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, rect.w, rect.h),
      Phaser.Geom.Rectangle.Contains,
    )
    container.on('pointerdown', () => {
      if (this.phase === 'planning') this.runWeek()
    })
    this.runView = { container, bg, label, enabled: true }
    this.refreshRunButton()
  }

  private refreshRunButton() {
    const view = this.runView
    const rect = this.layout.run
    if (!view || !rect) return
    const enabled = this.phase === 'planning' && planCount(this.state.plan) > 0
    view.enabled = enabled
    view.bg.clear()
    view.bg.fillStyle(0x000000, 0.25).fillRoundedRect(-rect.w / 2 + 1, -rect.h / 2 + 3, rect.w, rect.h, 10)
    view.bg
      .fillStyle(enabled ? 0xd65a3a : 0x314640, 1)
      .fillRoundedRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h, 10)
    view.bg
      .lineStyle(1, enabled ? 0xf0b49f : 0x475c55, 0.8)
      .strokeRoundedRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h, 10)
    view.label.setText(
      this.phase === 'running' ? 'RUNNING…' : this.phase === 'planning' ? 'RUN WEEK  →' : 'RUN WEEK',
    )
    view.label.setColor(enabled ? '#fff8ec' : 'rgba(244,237,220,0.42)')
    view.container.setAlpha(enabled ? 1 : 0.78)
    if (view.container.input) view.container.input.enabled = enabled
  }

  private createCardView(card: LearningCard, x: number, y: number, w: number, h: number) {
    const container = this.add.container(x, y)
    const view: CardView = {
      card,
      container,
      highlight: this.add.graphics(),
      homeX: x,
      homeY: y,
      w,
      h,
      dragging: false,
    }

    const bg = this.add.graphics()
    bg.fillStyle(0x000000, 0.28).fillRoundedRect(-w / 2 + 1, -h / 2 + 3, w, h, 8)
    bg.fillStyle(0xfffaf0, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 8)
    bg.lineStyle(1, card.kind === 'trap' ? 0xc08a7a : 0xd7c9b2, 1).strokeRoundedRect(
      -w / 2,
      -h / 2,
      w,
      h,
      8,
    )
    bg.fillStyle(KIND_COLOR[card.kind], 1).fillRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, 4, 2)
    container.add(bg)

    const title = this.add.text(-w / 2 + 8, -h / 2 + 9, card.title, {
      fontFamily: SANS,
      fontSize: this.layout.portrait ? '11px' : '12px',
      color: '#1d2723',
      wordWrap: { width: w - 30 },
      lineSpacing: 1,
    })
    container.add(title)
    container.add(
      this.add
        .text(w / 2 - 7, -h / 2 + 9, card.minutes > 0 ? `${card.minutes}m` : 'rest', {
          fontFamily: MONO,
          fontSize: this.layout.portrait ? '7.5px' : '8.5px',
          color: '#8a8172',
        })
        .setOrigin(1, 0),
    )

    const effect = this.add.text(-w / 2 + 8, h / 2 - 26, effectLine(card, true), {
      fontFamily: MONO,
      fontSize: this.layout.portrait ? '7.5px' : '8.8px',
      color: card.kind === 'trap' ? '#a4442c' : '#5d665e',
      lineSpacing: 1,
    })
    container.add(effect)

    if (card.kind === 'trap') {
      container.add(
        this.add
          .text(w / 2 - 7, h / 2 - 13, 'TRAP', {
            fontFamily: MONO,
            fontSize: this.layout.portrait ? '6px' : '7px',
            color: '#b3422b',
          })
          .setOrigin(1, 0),
      )
    }

    container.add(view.highlight)
    container.setSize(w, h)
    container.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains)
    container.setData('cardId', card.id)
    this.input.setDraggable(container)
    this.cardViews.set(card.id, view)
    this.handLayer.add(container)

    container.on('pointerover', () => {
      if (this.phase !== 'planning' || usedCardIds(this.state.plan).has(card.id)) return
      this.hoveredCardId = card.id
      if (!view.dragging) container.setScale(1.025)
      this.highlightCards()
    })
    container.on('pointerout', () => {
      this.hoveredCardId = null
      if (!view.dragging) container.setScale(1)
      this.highlightCards()
    })
    container.on('pointerdown', () => {
      if (this.phase !== 'planning' || usedCardIds(this.state.plan).has(card.id)) return
      if (this.selectedCardId !== card.id) this.selectCard(card.id)
    })
    container.on('dragstart', () => {
      if (this.phase !== 'planning' || usedCardIds(this.state.plan).has(card.id)) return
      view.dragging = true
      this.children.bringToTop(container)
      container.setScale(1.05)
      container.setAlpha(0.98)
      if (this.selectedCardId !== card.id) this.selectCard(card.id)
    })
    container.on('drag', (pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      if (!view.dragging) return
      container.x = dragX
      container.y = dragY
      const day = this.dayAt(pointer.x, pointer.y)
      if (day !== this.hoverDay) {
        this.hoverDay = day
        this.drawDrop()
      }
    })
    container.on('dragend', (pointer: Phaser.Input.Pointer) => {
      if (!view.dragging) return
      view.dragging = false
      container.setScale(1)
      container.setAlpha(1)
      const day = this.dayAt(pointer.x, pointer.y)
      if (day >= 0 && this.placeCardAt(card.id, day)) return
      this.hoverDay = -1
      this.drawDrop()
      this.tweens.add({
        targets: container,
        x: view.homeX,
        y: view.homeY,
        duration: this.reducedMotion ? 0 : 180,
        ease: 'Cubic.Out',
      })
    })
  }

  private refreshHand() {
    const used = usedCardIds(this.state.plan)
    this.handCountText?.setText(`${used.size} / ${this.level.maxCards}`)
    for (const [id, view] of this.cardViews) {
      const isUsed = used.has(id)
      const enabled = this.phase === 'planning' && !isUsed
      view.container.setAlpha(isUsed ? 0.24 : enabled ? 1 : 0.58)
      if (view.container.input) view.container.input.enabled = enabled
      this.input.setDraggable(view.container, enabled)
      if (!view.dragging) {
        view.container.setPosition(view.homeX, view.homeY)
        view.container.setScale(1)
      }
    }
    this.highlightCards()
  }

  private highlightCards() {
    for (const [id, view] of this.cardViews) {
      view.highlight.clear()
      if (usedCardIds(this.state.plan).has(id)) continue
      const selected = this.selectedCardId === id
      const hovered = this.hoveredCardId === id
      if (!selected && !hovered) continue
      view.highlight.lineStyle(selected ? 2.5 : 1.5, selected ? 0xd65a3a : 0xe0b04a, 1)
      view.highlight.strokeRoundedRect(-view.w / 2 + 1, -view.h / 2 + 1, view.w - 2, view.h - 2, 8)
    }
  }

  private dayAt(x: number, y: number): number {
    const rects = this.layout.dayRects[this.levelIndex]
    for (let day = 0; day < rects.length; day += 1) {
      const rect = rects[day]
      if (Phaser.Geom.Rectangle.Contains(new Phaser.Geom.Rectangle(rect.x, rect.y, rect.w, rect.h), x, y)) {
        return day
      }
    }
    return -1
  }

  private drawCursor() {
    this.cursorGfx?.clear()
    if (this.phase !== 'planning') return
    const rect = this.layout.dayRects[this.levelIndex][this.cursorDay]
    if (!rect) return
    this.cursorGfx.lineStyle(2, this.selectedCardId ? 0xd65a3a : 0x2a8f86, 0.92)
    this.cursorGfx.strokeRoundedRect(rect.x - 1, rect.y - 1, rect.w + 2, rect.h + 2, 5)
  }

  private drawDrop() {
    this.dropGfx?.clear()
    if (this.phase !== 'planning' || this.hoverDay < 0) return
    const rect = this.layout.dayRects[this.levelIndex][this.hoverDay]
    if (!rect) return
    this.dropGfx.fillStyle(0xe0b04a, 0.12).fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 5)
    this.dropGfx.lineStyle(1.5, 0xe0b04a, 0.8).strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 5)
  }

  private drawRunDay(day: number) {
    this.runGfx?.clear()
    if (day < 0) return
    const rect = this.layout.dayRects[this.levelIndex][day]
    if (!rect) return
    this.runGfx.fillStyle(0xe0b04a, 0.14).fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 5)
    this.runGfx.lineStyle(2, 0xe0b04a, 0.8).strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 5)
  }

  private createTimer() {
    this.timerEvent = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (this.phase !== 'planning') return
        this.seconds = Math.max(0, this.seconds - 1)
        this.updateTimer()
        this.emit()
        if (this.seconds <= 0) this.failTime()
      },
    })
  }

  private updateTimer() {
    this.timerText?.setText(formatClock(this.seconds))
    this.timerText?.setColor(this.seconds <= 10 ? '#f0b49f' : '#f4eddc')
    this.drawTimerBar()
  }

  private buildOwl() {
    const { owl } = this.layout
    this.owl = this.add.container(owl.x, owl.y).setScale(owl.scale)
    const g = this.add.graphics()
    g.fillStyle(0x000000, 0.22).fillEllipse(0, 18, 42, 10)
    g.fillStyle(0x8a5a33, 1).fillEllipse(0, 2, 34, 38)
    g.fillStyle(0xb9824f, 1).fillEllipse(0, 4, 28, 30)
    g.fillStyle(0xf0dfc2, 1).fillEllipse(0, 11, 20, 17)
    g.fillStyle(0xb9824f, 1).fillCircle(-14, -14, 13)
    g.fillStyle(0xb9824f, 1).fillCircle(14, -14, 13)
    g.fillStyle(0xb9824f, 1).fillCircle(0, -10, 15)
    g.fillStyle(0xf7ead4, 1).fillCircle(-7, -13, 7)
    g.fillStyle(0xf7ead4, 1).fillCircle(7, -13, 7)
    g.fillStyle(0x1d2723, 1).fillCircle(-6, -12, 2.6)
    g.fillStyle(0x1d2723, 1).fillCircle(8, -12, 2.6)
    g.fillStyle(0xe0b04a, 1).fillTriangle(-3, -5, 4, -5, 0.5, 1)
    g.fillStyle(0x2a8f86, 1).fillRoundedRect(-17, 10, 9, 4, 2)
    g.fillStyle(0x2a8f86, 1).fillRoundedRect(8, 10, 9, 4, 2)
    g.fillStyle(0xd65a3a, 1).fillRoundedRect(13, -2, 5, 24, 2)
    this.owl.add(g)

    this.owlAlert = this.add
      .text(0, -38, '!', {
        fontFamily: MONO,
        fontSize: '14px',
        color: '#ffb29f',
        backgroundColor: '#6d2418',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setVisible(false)
    this.owl.add(this.owlAlert)

    if (!this.reducedMotion) {
      this.tweens.add({
        targets: this.owl,
        y: owl.y - 2,
        duration: 1400,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      })
    }
    this.updateOwl()
  }

  private updateOwl() {
    if (!this.owlAlert) return
    const alert =
      (this.risk === 'high' || this.risk === 'critical') &&
      (this.phase === 'planning' || this.phase === 'running')
    this.owlAlert.setVisible(alert)
    if (alert && !this.reducedMotion) {
      this.owlAlert.setScale(1 + Math.sin(this.time.now / 180) * 0.04)
    }
  }

  private owlReact() {
    if (this.reducedMotion || !this.owl) return
    this.tweens.add({
      targets: this.owl,
      scaleX: this.owl.scaleX * 1.08,
      scaleY: this.owl.scaleY * 1.08,
      duration: 90,
      yoyo: true,
    })
  }

  private bindInput() {
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
  }

  private onShutdown() {
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.timerEvent?.remove()
    for (const timer of this.runTimers) timer.remove()
    this.runTimers = []
    this.overlay?.destroy(true)
    this.overlay = null
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null
    const tag = target?.tagName
    const formTags = ['INPUT', 'TEXTAREA', 'SELECT']
    if (tag && formTags.includes(tag)) return
    const buttonFocused = tag === 'BUTTON' || tag === 'SUMMARY' || tag === 'A'
    if (buttonFocused && (event.code === 'Space' || event.code === 'Enter')) return

    if (event.code === 'Enter' || event.code === 'Space') {
      if (event.repeat) return
      event.preventDefault()
      if (this.phase === 'won' || this.phase === 'lost' || this.phase === 'complete') {
        this.callbacks.onContinue()
      } else if (this.phase === 'planning') {
        if (this.selectedCardId) this.placeSelected(this.cursorDay)
        else if (this.state.plan[this.cursorDay]) this.removeAt(this.cursorDay)
        else if (planCount(this.state.plan) > 0) this.runWeek()
        else this.setMessage('Pick a card first.', 'bad')
      }
      return
    }

    if (this.phase !== 'planning') {
      if (event.key === 'r' || event.key === 'R') {
        if (this.phase !== 'running') this.callbacks.onContinue()
      }
      return
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      this.cursorDay = (this.cursorDay + 6) % 7
      this.drawCursor()
      return
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      this.cursorDay = (this.cursorDay + 1) % 7
      this.drawCursor()
      return
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      if (this.state.plan[this.cursorDay]) {
        event.preventDefault()
        this.removeAt(this.cursorDay)
      }
      return
    }
    if (event.key === 'r' || event.key === 'R') {
      if (event.repeat) return
      this.runWeek()
      return
    }
    if (event.key === 'c' || event.key === 'C') {
      if (event.repeat) return
      this.clearWeek()
      return
    }
    if (event.key === 'Escape') {
      this.selectedCardId = null
      this.refreshHand()
      this.drawCursor()
      this.setMessage('Card released.', 'neutral')
      return
    }
    if (/^[1-8]$/.test(event.key)) {
      const id = this.level.hand[Number(event.key) - 1]
      if (id) this.selectCard(id)
    }
  }

  private intro() {
    if (this.reducedMotion) return
    for (const view of this.cardViews.values()) {
      view.container.setAlpha(0).setY(view.homeY + 18)
      this.tweens.add({
        targets: view.container,
        alpha: 1,
        y: view.homeY,
        duration: 320,
        delay: 40 + [...this.cardViews.keys()].indexOf(view.card.id) * 28,
        ease: 'Cubic.Out',
      })
    }
  }

  private showOverlay(result: WeekResult | null) {
    this.overlay?.destroy(true)
    const { width, height, portrait } = this.layout
    const won = this.phase === 'won' || this.phase === 'complete'
    const compact = portrait
    const panelW = compact ? width - 34 : 520
    const panelH = compact ? 286 : 262
    const panelX = (width - panelW) / 2
    const panelY = (height - panelH) / 2
    const overlay = this.add.container(0, 0).setDepth(80)
    const dim = this.add.rectangle(0, 0, width, height, 0x06100f, 0.74).setOrigin(0)
    dim.setInteractive(new Phaser.Geom.Rectangle(0, 0, width, height), Phaser.Geom.Rectangle.Contains)
    dim.on('pointerdown', () => this.callbacks.onContinue())
    overlay.add(dim)

    const panel = this.add.graphics()
    panel.fillStyle(0x081310, 0.55).fillRoundedRect(panelX + 4, panelY + 6, panelW, panelH, 16)
    panel.fillStyle(0xf4eddc, 1).fillRoundedRect(panelX, panelY, panelW, panelH, 16)
    panel.lineStyle(2, won ? 0x4f8a5f : 0xb3422b, 0.72).strokeRoundedRect(
      panelX,
      panelY,
      panelW,
      panelH,
      16,
    )
    overlay.add(panel)

    const kicker = won
      ? this.phase === 'complete'
        ? 'THREE WEEKS'
        : `WEEK ${this.levelIndex + 1} / ${LOOP_TOTAL_LEVELS}`
      : `WEEK ${this.levelIndex + 1} / ${LOOP_TOTAL_LEVELS}`
    overlay.add(
      this.add
        .text(panelX + panelW / 2, panelY + 20, kicker, {
          fontFamily: MONO,
          fontSize: '8px',
          color: won ? '#4f6f5b' : '#a4442c',
        })
        .setOrigin(0.5),
    )
    overlay.add(
      this.add
        .text(panelX + panelW / 2, panelY + 40, result ? result.headline : 'TIME OUT', {
          fontFamily: SERIF,
          fontSize: compact ? '27px' : '32px',
          color: '#1d2723',
        })
        .setOrigin(0.5),
    )

    const starGfx = this.add.graphics()
    const stars = result?.stars ?? 0
    for (let star = 0; star < 3; star += 1) {
      this.drawStar(starGfx, panelX + panelW / 2 + (star - 1) * 30, panelY + 88, 13, star < stars)
    }
    overlay.add(starGfx)

    overlay.add(
      this.add
        .text(panelX + panelW / 2, panelY + 112, this.reason, {
          fontFamily: SANS,
          fontSize: compact ? '11px' : '12px',
          color: won ? '#4b514b' : '#81412f',
          align: 'center',
          wordWrap: { width: panelW - 48 },
          lineSpacing: 2,
        })
        .setOrigin(0.5, 0),
    )

    if (result) {
      const line = `SKILL ${result.final.skill}/${this.level.target}   ·   RETENTION ${result.final.retention}/${this.level.retentionGoal}   ·   ENERGY ${result.final.energy}/${this.level.energyGoal}`
      overlay.add(
        this.add
          .text(panelX + panelW / 2, panelY + panelH - 54, line, {
            fontFamily: MONO,
            fontSize: compact ? '7px' : '8px',
            color: '#766d5f',
          })
          .setOrigin(0.5),
      )
    }

    const hint = won
      ? this.phase === 'complete'
        ? 'CLICK TO PLAY AGAIN'
        : 'CLICK FOR NEXT WEEK →'
      : 'CLICK TO RETRY'
    overlay.add(
      this.add
        .text(panelX + panelW / 2, panelY + panelH - 28, hint, {
          fontFamily: MONO,
          fontSize: '8px',
          color: won ? '#a4442c' : '#a4442c',
        })
        .setOrigin(0.5),
    )

    if (!this.reducedMotion) {
      overlay.setAlpha(0)
      this.tweens.add({ targets: overlay, alpha: 1, duration: 200, ease: 'Cubic.Out' })
    }
    this.overlay = overlay
  }

  private drawStar(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    radius: number,
    filled: boolean,
  ) {
    const inner = radius * 0.44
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
      g.fillStyle(0xc08a2e, 1)
      g.fillPath()
    } else {
      g.lineStyle(1.5, 0xb7a98f, 0.9)
      g.strokePath()
    }
  }

  private confetti(count: number) {
    if (this.reducedMotion) return
    const { width, height } = this.layout
    const colors = [0xd65a3a, 0x2a8f86, 0xe0b04a, 0xf4eddc, 0x4f8a5f]
    for (let index = 0; index < count; index += 1) {
      const piece = this.add
        .rectangle(
          width / 2 + (Math.random() - 0.5) * 180,
          height / 2 - 70 + Math.random() * 30,
          4 + Math.random() * 4,
          7 + Math.random() * 5,
          colors[index % colors.length],
          0.95,
        )
        .setDepth(90)
        .setAngle(Math.random() * 180)
      this.tweens.add({
        targets: piece,
        x: piece.x + (Math.random() - 0.5) * 380,
        y: height * 0.4 + Math.random() * height * 0.55,
        angle: piece.angle + 140 + Math.random() * 300,
        alpha: 0,
        duration: 1300 + Math.random() * 800,
        delay: Math.random() * 300,
        ease: 'Quad.Out',
        onComplete: () => piece.destroy(),
      })
    }
  }

  private flyDueCards(count: number) {
    if (this.reducedMotion || this.levelIndex >= LOOP_TOTAL_LEVELS - 1) return
    const from = this.layout.weeks[this.levelIndex]
    const to = this.layout.weeks[this.levelIndex + 1]
    for (let index = 0; index < Math.min(3, count); index += 1) {
      const ticket = this.add
        .rectangle(from.x + from.w / 2, from.y + 34 + index * 14, 42, 16, 0xb3422b, 0.92)
        .setDepth(85)
      this.tweens.add({
        targets: ticket,
        x: to.x + to.w / 2,
        y: to.y + 34 + index * 14,
        duration: 620,
        delay: index * 110,
        ease: 'Cubic.InOut',
        onComplete: () => {
          this.tweens.add({
            targets: ticket,
            alpha: 0,
            duration: 240,
            onComplete: () => ticket.destroy(),
          })
        },
      })
    }
  }
}

function orientationAlpha(past: boolean): number {
  return past ? 0.72 : 1
}

function effectLine(card: LearningCard, multiline = false): string {
  const parts: string[] = []
  if (card.energy !== 0) parts.push(`${card.energy > 0 ? '+' : '−'}${Math.abs(card.energy)}E`)
  if (card.skill !== 0) parts.push(`${card.skill > 0 ? '+' : '−'}${Math.abs(card.skill)}S`)
  if (card.retention !== 0) {
    parts.push(`${card.retention > 0 ? '+' : '−'}${Math.abs(card.retention)}R`)
  }
  if (multiline && parts.length > 2) {
    return `${parts[0]} ${parts[1]}\n${parts.slice(2).join(' ')}`
  }
  return parts.join(' ')
}

type LoopApi = {
  selectCard: (cardId: string) => void
  placeSelected: (day?: number) => void
  removeAt: (day: number) => void
  clearWeek: () => void
  runWeek: () => void
  setMuted: (muted: boolean) => void
}

function loadBest(): Record<string, number> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(BEST_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const best: Record<string, number> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (/^[1-3]$/.test(key) && typeof value === 'number' && value >= 0 && value <= 3) {
        best[key] = Math.round(value)
      }
    }
    return best
  } catch {
    return {}
  }
}

function saveBest(best: Record<string, number>) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(best))
  } catch {
    // Progress stays in memory when storage is blocked.
  }
}

function StarRow({ stars, label }: { stars: number; label?: string }) {
  return (
    <span className="loop-stars" role="img" aria-label={label ?? `${stars} of 3 stars`}>
      {[1, 2, 3].map((value) => (
        <span key={value} className={value <= stars ? 'is-on' : ''} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  )
}

export default function LearningLoopGame() {
  const host = useRef<HTMLDivElement>(null)
  const apiRef = useRef<LoopApi | null>(null)
  const snapshotRef = useRef<Snapshot>(snapshotFor(0, null))
  const continueRef = useRef<() => void>(() => {})
  const recordedRef = useRef('')
  const resultRef = useRef<HTMLDivElement>(null)

  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [carry, setCarry] = useState<Carry | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [snapshot, setSnapshot] = useState<Snapshot>(() => snapshotFor(0, null))
  const [best, setBest] = useState<Record<string, number>>(() => loadBest())
  const [sound, setSound] = useState(true)
  const soundRef = useRef(true)
  const [portrait, setPortrait] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches,
  )
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  const level = LOOP_LEVELS[levelIndex]
  const ended =
    snapshot.phase === 'won' || snapshot.phase === 'lost' || snapshot.phase === 'complete'
  const selectedCard = snapshot.selectedCardId
    ? cardById(snapshot.selectedCardId) ?? null
    : null
  const canRun = snapshot.phase === 'planning' && snapshot.planCount > 0
  const planCards = useMemo(
    () =>
      snapshot.plan.map((id, day) => ({
        day,
        card: id ? cardById(id) ?? null : null,
      })),
    [snapshot.plan],
  )

  const handleState = useCallback(
    (next: Snapshot) => {
      snapshotRef.current = next
      setSnapshot(next)
      if (next.phase !== 'won' && next.phase !== 'complete') return
      const key = `${next.levelIndex}-${round}`
      if (recordedRef.current === key) return
      recordedRef.current = key
      setBest((current) => {
        const levelKey = String(LOOP_LEVELS[next.levelIndex].id)
        const previous = current[levelKey] ?? 0
        if (next.stars <= previous) return current
        return { ...current, [levelKey]: next.stars }
      })
    },
    [round],
  )

  useEffect(() => {
    saveBest(best)
  }, [best])

  useEffect(() => {
    soundRef.current = sound
  }, [sound])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(max-width: 760px)')
    const onChange = (event: MediaQueryListEvent) => setPortrait(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!host.current) return
    recordedRef.current = ''
    setSnapshot(snapshotFor(levelIndex, carry))
    const scene = new LearningScene({
      levelIndex,
      carry,
      history,
      callbacks: {
        onStats: handleState,
        onContinue: () => continueRef.current(),
        reducedMotion,
        muted: !soundRef.current,
      },
    })
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: portrait ? 460 : 960,
      height: portrait ? 820 : 600,
      backgroundColor: '#0d1918',
      scene,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      render: { antialias: true, roundPixels: false },
    })
    apiRef.current = {
      selectCard: (cardId) => scene.selectCard(cardId),
      placeSelected: (day) => scene.placeSelected(day),
      removeAt: (day) => scene.removeAt(day),
      clearWeek: () => scene.clearWeek(),
      runWeek: () => scene.runWeek(),
      setMuted: (muted) => scene.setMuted(muted),
    }
    scene.setMuted(!soundRef.current)
    return () => {
      apiRef.current = null
      game.destroy(true)
    }
    // The scene is rebuilt only when the level, run, layout or carry changes.
  }, [levelIndex, round, carry, history, portrait, reducedMotion, handleState])

  useEffect(() => {
    if (ended) resultRef.current?.focus({ preventScroll: false })
  }, [ended])

  useEffect(() => {
    continueRef.current = () => {
      const current = snapshotRef.current
      if (current.phase === 'won' && current.levelIndex < LOOP_TOTAL_LEVELS - 1) {
        nextLevel()
      } else if (current.phase === 'complete') {
        restartRun()
      } else if (current.phase === 'lost') {
        retry()
      }
    }
  })

  function chooseLevel(nextIndex: number) {
    if (nextIndex === levelIndex) return
    setLevelIndex(nextIndex)
    setCarry(null)
    setHistory([])
    setRound((value) => value + 1)
  }

  function retry() {
    setRound((value) => value + 1)
  }

  function nextLevel() {
    const result = snapshotRef.current.result
    if (!result) return
    setHistory((current) => [
      ...current.filter((entry) => entry.levelIndex !== levelIndex),
      { levelIndex, plan: snapshotRef.current.plan, result },
    ])
    setCarry({ nextDue: result.nextDue })
    setLevelIndex((current) => Math.min(LOOP_TOTAL_LEVELS - 1, current + 1))
    setRound((value) => value + 1)
  }

  function restartRun() {
    setLevelIndex(0)
    setCarry(null)
    setHistory([])
    setRound((value) => value + 1)
  }

  function toggleMute() {
    const next = !sound
    soundRef.current = next
    setSound(next)
    apiRef.current?.setMuted(!next)
  }

  function chooseKeyboardDay(day: number) {
    if (snapshot.phase !== 'planning') return
    if (snapshot.plan[day]) {
      apiRef.current?.removeAt(day)
      return
    }
    if (!snapshot.selectedCardId) {
      apiRef.current?.placeSelected(day)
      return
    }
    apiRef.current?.placeSelected(day)
  }

  const announcement =
    snapshot.phase === 'running'
      ? 'The week is running.'
      : snapshot.phase === 'won'
        ? `Week cleared. ${snapshot.stars} stars. ${snapshot.reason}`
        : snapshot.phase === 'complete'
          ? `Run complete. ${snapshot.reason}`
          : snapshot.phase === 'lost'
            ? `Week failed. ${snapshot.reason}`
            : `Week ${snapshot.levelIndex + 1}. ${level.brief} ${snapshot.planCount} cards placed. Projected skill ${snapshot.projected.skill}, target ${level.target}. ${riskLabel(snapshot.risk)}. ${snapshot.dueReviews} reviews due.`

  const bestTotal = LOOP_LEVELS.reduce((sum, item) => sum + (best[String(item.id)] ?? 0), 0)
  const riskText =
    ended && snapshot.phase !== 'lost' && snapshot.risk !== 'low'
      ? 'TIGHT FINISH'
      : riskLabel(snapshot.risk)

  return (
    <main className="loop-shell">
      <header className="loop-head">
        <a href="#/games/learning-loop" className="loop-back">
          ← Learning Loop
        </a>
        <div className="loop-brand">
          <span className="loop-mark" aria-hidden="true">
            LL
          </span>
          <span>
            <b>Learning Loop</b>
            <small>SkillForge · arcade prototype</small>
          </span>
        </div>

        <nav className="loop-levels" aria-label="Weeks">
          {LOOP_LEVELS.map((item, index) => {
            const stars = best[String(item.id)] ?? 0
            return (
              <button
                key={item.id}
                type="button"
                className={index === levelIndex ? 'is-active' : ''}
                aria-pressed={index === levelIndex}
                onClick={() => chooseLevel(index)}
              >
                <span className="visually-hidden">Week {index + 1}: </span>
                <span>0{index + 1}</span>{' '}
                <small>{item.title}</small>
                {stars > 0 && <b aria-hidden="true">★{stars}</b>}
              </button>
            )
          })}
        </nav>

        <div className="loop-hud">
          <span
            className={`loop-timer ${snapshot.seconds <= 10 ? 'is-low' : ''}`}
            role="timer"
            aria-label={`${snapshot.seconds} seconds left`}
          >
            {formatClock(snapshot.seconds)}
          </span>
          <button
            type="button"
            className="loop-sound"
            aria-pressed={sound}
            title={sound ? 'Mute sound' : 'Unmute sound'}
            onClick={toggleMute}
          >
            <span aria-hidden="true">{sound ? '♪' : '×'}</span>
            <span>{sound ? 'Sound' : 'Muted'}</span>
          </button>
        </div>
      </header>

      <div className="loop-timerbar" aria-hidden="true">
        <span
          style={{
            width: `${Math.max(0, Math.min(100, (snapshot.seconds / LOOP_LEVEL_SECONDS) * 100))}%`,
          }}
        />
      </div>

      <section className="loop-main">
        <div className="loop-stage-wrap">
          <div
            className={`loop-stage ${portrait ? 'is-portrait' : 'is-landscape'}`}
            ref={host}
            role="img"
            aria-label={`Learning Loop. Week ${levelIndex + 1} of 3, ${level.title}. Target ${level.target} skill. ${snapshot.dueReviews} reviews due. ${snapshot.planCount} cards placed.`}
            aria-describedby="loop-help"
          />
        </div>

        <p id="loop-help" className="visually-hidden">
          A three week calendar board. Drag a practice card onto a day, or use number keys
          to pick a card, arrow keys to move the day cursor, Enter to place, R to run the week
          and C to clear. Space or Enter also advances a result. The keyboard console below
          repeats every action.
        </p>

        <section className="loop-console" aria-label="Game console">
          <div className="loop-console-top">
            <div className="loop-copy">
              <p className="loop-kicker">
                WEEK {levelIndex + 1} / {LOOP_TOTAL_LEVELS} · {level.title.toUpperCase()}
              </p>
              <h1 className="loop-brief">{level.brief}</h1>
              <div className="loop-goal" role="group" aria-label="Goals">
                <span className="loop-chip">
                  <i className="is-skill" aria-hidden="true" />
                  SKILL ≥ {level.target}
                </span>
                <span className="loop-chip">
                  <i className="is-retention" aria-hidden="true" />
                  KEEP ≥ {level.retentionGoal} R
                </span>
                <span className="loop-chip">
                  <i className="is-energy" aria-hidden="true" />
                  FINISH ≥ {level.energyGoal} E
                </span>
                <span className={`loop-chip ${snapshot.dueReviews > 0 ? 'is-due' : 'is-quiet'}`}>
                  {snapshot.dueReviews > 0 ? `${snapshot.dueReviews} REVIEWS DUE` : 'LOOP CLEAR'}
                </span>
                <span className={`loop-chip risk-${snapshot.risk}`}>
                  {riskText}
                </span>
              </div>
              <p className={`loop-message tone-${snapshot.messageTone}`} aria-live={ended ? 'off' : 'polite'}>
                {snapshot.message}
              </p>
              <div className="loop-projections" role="group" aria-label="Projection">
                <span>
                  S <b>{snapshot.projected.skill}</b>
                </span>
                <span>
                  R <b>{snapshot.projected.retention}</b>
                </span>
                <span>
                  E <b>{snapshot.projected.energy}</b>
                </span>
                <span className="loop-mini">
                  {snapshot.planCount}/{level.maxCards} cards
                </span>
              </div>
            </div>

            <div className="loop-actions">
              {ended ? (
                <div
                  className={`loop-result ${snapshot.phase === 'lost' ? 'is-loss' : 'is-win'}`}
                  role="status"
                  ref={resultRef}
                  tabIndex={-1}
                >
                  <div className="loop-result-head">
                    <StarRow stars={snapshot.stars} />
                    <strong>
                      {snapshot.phase === 'lost'
                        ? 'Week not cleared'
                        : snapshot.phase === 'complete'
                          ? 'Run complete'
                          : 'Week cleared'}
                    </strong>
                  </div>
                  <p>{snapshot.reason}</p>
                  <div className="loop-result-meta">
                    <span>{snapshot.score} pts</span>
                    {snapshot.result && snapshot.phase !== 'complete' && (
                      <span>next due {snapshot.result.nextDue}</span>
                    )}
                  </div>
                  <div className="loop-result-buttons">
                    {snapshot.phase === 'won' && (
                      <button type="button" className="loop-primary" onClick={nextLevel}>
                        Next week →
                      </button>
                    )}
                    {snapshot.phase === 'complete' && (
                      <button type="button" className="loop-primary" onClick={restartRun}>
                        Play again
                      </button>
                    )}
                    {snapshot.phase === 'lost' && (
                      <button type="button" className="loop-primary" onClick={retry}>
                        Retry week
                      </button>
                    )}
                    {snapshot.phase !== 'lost' && (
                      <button type="button" className="loop-secondary" onClick={retry}>
                        Replay week
                      </button>
                    )}
                    {snapshot.phase === 'lost' && (
                      <button type="button" className="loop-secondary" onClick={restartRun}>
                        Restart run
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="loop-primary loop-run"
                    onClick={() => apiRef.current?.runWeek()}
                    disabled={!canRun}
                  >
                    {snapshot.phase === 'running' ? 'Running week…' : 'Run week'}
                  </button>
                  <span className="loop-run-note">
                    {snapshot.phase === 'running'
                      ? 'Watching the days move.'
                      : snapshot.planCount === 0
                        ? 'Place at least one card.'
                        : snapshot.planCount < level.maxCards
                          ? `${level.maxCards - snapshot.planCount} more card slot${level.maxCards - snapshot.planCount === 1 ? '' : 's'}.`
                          : 'Week is full.'}
                  </span>
                </>
              )}
            </div>
          </div>

          <details className="loop-keyboard">
            <summary>
              <span>Keyboard console</span>
              <small>
                {snapshot.phase === 'planning'
                  ? 'pick a card, then a day'
                  : 'result actions below'}
              </small>
            </summary>
            <div className="loop-keyboard-body">
              <div className="loop-keyboard-cards" role="group" aria-label="Practice cards">
                {level.hand.map((id, index) => {
                  const card = cardById(id)
                  if (!card) return null
                  const used = snapshot.usedCardIds.includes(id)
                  const disabled = snapshot.phase !== 'planning' || used
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`loop-card-option kind-${card.kind} ${
                        snapshot.selectedCardId === id ? 'is-selected' : ''
                      } ${used ? 'is-used' : ''}`}
                      aria-pressed={snapshot.selectedCardId === id}
                      disabled={disabled}
                      onClick={() => apiRef.current?.selectCard(id)}
                    >
                      <span className="loop-card-option-head">
                        <b>
                          {index + 1}. {card.title}
                        </b>
                        <span>{card.minutes > 0 ? `${card.minutes}m` : 'rest'}</span>
                      </span>
                      <span className="loop-card-option-meta">
                        {card.kind} · {used ? 'placed' : disabled ? 'locked' : 'in hand'}
                      </span>
                      <span className="loop-card-effects">
                        <span className={card.energy > 0 ? 'is-up' : 'is-down'}>
                          {card.energy > 0 ? '+' : '−'}
                          {Math.abs(card.energy)} E
                        </span>
                        {card.skill !== 0 && (
                          <span className="is-up">
                            +{card.skill} S
                          </span>
                        )}
                        <span className={card.retention > 0 ? 'is-up' : 'is-down'}>
                          {card.retention > 0 ? '+' : '−'}
                          {Math.abs(card.retention)} R
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="loop-weekledger">
                <div className="loop-weekhead">
                  <strong>Week {levelIndex + 1}</strong>
                  <span>
                    {snapshot.planCount}/{level.maxCards} cards · {snapshot.dueReviews} due
                  </span>
                </div>
                <div className="loop-days" role="group" aria-label="Days of the week">
                  {planCards.map(({ day, card }) => {
                    const event = level.events.find((item) => item.day === day)
                    return (
                      <button
                        key={day}
                        type="button"
                        className={`loop-day ${card ? 'is-filled' : ''}`}
                        disabled={snapshot.phase !== 'planning'}
                        onClick={() => chooseKeyboardDay(day)}
                        aria-label={`${DAY_SHORT[day]}: ${card ? `${card.title}. Activate to remove.` : event ? `${event.title}. Activate to place selected card.` : 'Empty. Activate to place selected card.'}`}
                      >
                        <b>{DAY_SHORT[day]}</b>
                        <span>{card ? card.title : event ? event.title : '—'}</span>
                        {card && <i aria-hidden="true">×</i>}
                      </button>
                    )
                  })}
                </div>
                <div className="loop-keyboard-actions">
                  <button
                    type="button"
                    className="loop-secondary"
                    disabled={!selectedCard || snapshot.phase !== 'planning'}
                    onClick={() => apiRef.current?.placeSelected()}
                  >
                    {selectedCard ? `Place ${selectedCard.title}` : 'Pick a card'}
                  </button>
                  <button
                    type="button"
                    className="loop-secondary"
                    disabled={snapshot.phase !== 'planning' || snapshot.planCount === 0}
                    onClick={() => apiRef.current?.clearWeek()}
                  >
                    Clear
                  </button>
                  <span className="loop-selected" aria-live="polite">
                    {selectedCard ? `Selected: ${selectedCard.title}` : 'No card selected'}
                  </span>
                </div>
                <p className="loop-keys">
                  1–8 card · ← → day · Enter place/run · R run · C clear
                </p>
              </div>
            </div>
          </details>
        </section>
      </section>

      <footer className="loop-foot">
        <span>3 weeks · 60 s · spaced reviews return · no backend</span>
        <span>
          Best {bestTotal} / {LOOP_MAX_STARS} stars
        </span>
      </footer>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  )
}

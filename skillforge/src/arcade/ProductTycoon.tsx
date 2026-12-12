import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Phaser from 'phaser'
import {
  CAPACITY_PER_WEEK,
  CONFLICT_TRUST_PENALTY,
  LEVEL_SECONDS,
  METRIC_KEYS,
  METRIC_META,
  MIN_CARDS_PER_WEEK,
  TEAM_META,
  TYCOON_LEVELS,
  WEEK_COUNT,
  canPlaceCard,
  capacityUsed,
  cloneMetrics,
  conflictTeamsFor,
  emptyPlan,
  evaluateLevel,
  getWeekCards,
  placeCard as addCardToPlan,
  removeCard as removeCardFromPlan,
  simulateWeek,
  usedCardIds,
} from './product-tycoon-model'
import type {
  ExperimentCard,
  LevelVerdict,
  MetricKey,
  Metrics,
  Plan,
  RunFlags,
  TycoonLevel,
  WeekOutcome,
} from './product-tycoon-model'
import './product-tycoon.css'

const SERIF = 'Georgia, "Times New Roman", serif'
const SANS = '"IBM Plex Sans", "Segoe UI", Arial, sans-serif'
const MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace'

type Phase = 'planning' | 'running' | 'won' | 'lost'

type Snapshot = {
  levelIndex: number
  week: number
  phase: Phase
  plan: Plan
  metrics: Metrics
  seconds: number
  selectedCardId: string | null
  message: string
  messageTone: 'neutral' | 'good' | 'bad'
  stars: number
  score: number
  reason: string
  flags: RunFlags
  usedCardIds: string[]
}

type Rect = { x: number; y: number; w: number; h: number }

type Layout = {
  portrait: boolean
  width: number
  height: number
  title: { x: number; y: number }
  run: Rect
  metrics: Record<MetricKey, Rect>
  board: Rect
  weeks: Rect[]
  bubble: Rect
  legend: { x: number; y: number }
  deckLabel: { x: number; y: number }
  deck: Rect
  perRow: number
  cardW: number
  cardH: number
  cardGap: number
  rowGap: number
  stakeholder: { x: number; y: number } | null
}

type CardView = {
  card: ExperimentCard
  container: Phaser.GameObjects.Container
  highlight: Phaser.GameObjects.Graphics
  homeX: number
  homeY: number
  w: number
  h: number
  dragging: boolean
}

type WeekView = {
  rect: Rect
  bg: Phaser.GameObjects.Graphics
  title: Phaser.GameObjects.Text
  hint: Phaser.GameObjects.Text
  conflict: Phaser.GameObjects.Text
  zone: Phaser.GameObjects.Zone
  tokens: Phaser.GameObjects.Container[]
}

type MetricView = {
  rect: Rect
  fill: Phaser.GameObjects.Graphics
  value: Phaser.GameObjects.Text
  target: Phaser.GameObjects.Text
}

type RunView = {
  container: Phaser.GameObjects.Container
  bg: Phaser.GameObjects.Graphics
  label: Phaser.GameObjects.Text
  enabled: boolean
}

type SoundCue =
  | 'pick'
  | 'place'
  | 'reject'
  | 'run'
  | 'good'
  | 'bad'
  | 'churn'
  | 'win'
  | 'lose'

const CUES: Record<SoundCue, Array<[number, number, number, OscillatorType, number]>> = {
  pick: [[420, 0, 0.06, 'sine', 0.025]],
  place: [
    [380, 0, 0.06, 'triangle', 0.03],
    [620, 0.04, 0.08, 'sine', 0.02],
  ],
  reject: [[170, 0, 0.09, 'sawtooth', 0.02]],
  run: [
    [260, 0, 0.05, 'triangle', 0.025],
    [330, 0.06, 0.05, 'triangle', 0.025],
    [400, 0.12, 0.07, 'triangle', 0.025],
  ],
  good: [
    [520, 0, 0.08, 'sine', 0.03],
    [660, 0.08, 0.12, 'sine', 0.025],
  ],
  bad: [
    [190, 0, 0.1, 'triangle', 0.025],
    [140, 0.1, 0.14, 'triangle', 0.025],
  ],
  churn: [
    [120, 0, 0.12, 'square', 0.018],
    [92, 0.1, 0.18, 'square', 0.018],
  ],
  win: [
    [523, 0, 0.12, 'sine', 0.03],
    [659, 0.1, 0.12, 'sine', 0.028],
    [784, 0.2, 0.14, 'sine', 0.026],
    [1046, 0.32, 0.22, 'sine', 0.024],
  ],
  lose: [
    [220, 0, 0.12, 'triangle', 0.025],
    [185, 0.12, 0.14, 'triangle', 0.025],
    [130, 0.26, 0.2, 'triangle', 0.025],
  ],
}

let audioContext: AudioContext | null = null
let soundEnabled = true

function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled
}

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
      gain.gain.linearRampToValueAtTime(volume, now + offset + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration)
      oscillator.connect(gain)
      gain.connect(audioContext.destination)
      oscillator.start(now + offset)
      oscillator.stop(now + offset + duration + 0.03)
    }
  } catch {
    // Audio is an enhancement, never a blocker.
  }
}

const IDLE_LINES = [
  'Покажи, что неделя дала продукту.',
  'Мне нужны цифры, а не активность.',
  'Совет ждёт цель, не отчёт.',
]

const NEXT_LINES = [
  '',
  'Неделя 2. Что меняем?',
  'Неделя 3. Последний шанс.',
]

function idleMessage(levelIndex: number): string {
  return IDLE_LINES[levelIndex] ?? IDLE_LINES[0]
}

function initialSnapshot(levelIndex: number): Snapshot {
  const index = Math.max(0, Math.min(TYCOON_LEVELS.length - 1, levelIndex))
  const level = TYCOON_LEVELS[index]
  return {
    levelIndex: index,
    week: 0,
    phase: 'planning',
    plan: emptyPlan(),
    metrics: cloneMetrics(level.baseline),
    seconds: LEVEL_SECONDS,
    selectedCardId: null,
    message: idleMessage(index),
    messageTone: 'neutral',
    stars: 0,
    score: 0,
    reason: '',
    flags: { conflicts: 0, churns: 0 },
    usedCardIds: [],
  }
}

function layoutFor(width: number, height: number, portrait: boolean): Layout {
  if (portrait) {
    return {
      portrait,
      width,
      height,
      title: { x: 16, y: 12 },
      run: { x: 292, y: 12, w: 112, h: 40 },
      metrics: {
        activation: { x: 12, y: 68, w: 192, h: 56 },
        retention: { x: 216, y: 68, w: 192, h: 56 },
        revenue: { x: 12, y: 130, w: 192, h: 56 },
        trust: { x: 216, y: 130, w: 192, h: 56 },
      },
      board: { x: 10, y: 196, w: 400, h: 308 },
      weeks: [
        { x: 22, y: 246, w: 120, h: 248 },
        { x: 150, y: 246, w: 120, h: 248 },
        { x: 278, y: 246, w: 120, h: 248 },
      ],
      bubble: { x: 12, y: 512, w: 396, h: 64 },
      legend: { x: 16, y: 188 },
      deckLabel: { x: 16, y: 582 },
      deck: { x: 14, y: 596, w: 392, h: 232 },
      perRow: 4,
      cardW: 92,
      cardH: 108,
      cardGap: 8,
      rowGap: 8,
      stakeholder: null,
    }
  }

  return {
    portrait,
    width,
    height,
    title: { x: 24, y: 18 },
    run: { x: 744, y: 18, w: 196, h: 40 },
    metrics: {
      activation: { x: 20, y: 92, w: 196, h: 62 },
      retention: { x: 20, y: 166, w: 196, h: 62 },
      revenue: { x: 20, y: 240, w: 196, h: 62 },
      trust: { x: 20, y: 314, w: 196, h: 62 },
    },
    board: { x: 232, y: 78, w: 488, h: 344 },
    weeks: [
      { x: 248, y: 136, w: 146, h: 272 },
      { x: 402, y: 136, w: 146, h: 272 },
      { x: 556, y: 136, w: 146, h: 272 },
    ],
    bubble: { x: 724, y: 80, w: 216, h: 104 },
    legend: { x: 20, y: 428 },
    deckLabel: { x: 22, y: 446 },
    deck: { x: 20, y: 460, w: 920, h: 150 },
    perRow: 8,
    cardW: (920 - 7 * 7) / 8,
    cardH: 150,
    cardGap: 7,
    rowGap: 0,
    stakeholder: { x: 832, y: 290 },
  }
}

function valueColor(value: number, target: number | undefined): string {
  if (target === undefined) return '#f8f5ee'
  return value < target ? '#e88a6d' : '#f8f5ee'
}

class TycoonScene extends Phaser.Scene {
  private readonly levelIndex: number
  private readonly report: (snapshot: Snapshot) => void
  private readonly reducedMotion: boolean

  private level: TycoonLevel
  private layout!: Layout
  private week = 0
  private phase: Phase = 'planning'
  private plan: Plan = emptyPlan()
  private metrics: Metrics
  private seconds = LEVEL_SECONDS
  private selectedCardId: string | null = null
  private message = ''
  private messageTone: 'neutral' | 'good' | 'bad' = 'neutral'
  private stars = 0
  private score = 0
  private reason = ''
  private flags: RunFlags = { conflicts: 0, churns: 0 }
  private churnWeeks = new Set<number>()
  private ended = false
  private timer?: Phaser.Time.TimerEvent

  private weekViews: WeekView[] = []
  private cardViews = new Map<string, CardView>()
  private metricViews = new Map<MetricKey, MetricView>()
  private runView?: RunView
  private weekLabel?: Phaser.GameObjects.Text
  private messageText?: Phaser.GameObjects.Text
  private messageName?: Phaser.GameObjects.Text
  private messageBubble?: Phaser.GameObjects.Graphics
  private avatar?: Phaser.GameObjects.Container
  private hoveredCardId: string | null = null

  constructor(levelIndex: number, report: (snapshot: Snapshot) => void, reducedMotion: boolean) {
    super('product-tycoon')
    this.levelIndex = levelIndex
    this.report = report
    this.reducedMotion = reducedMotion
    this.level = TYCOON_LEVELS[levelIndex] ?? TYCOON_LEVELS[0]
    this.metrics = cloneMetrics(this.level.baseline)
  }

  create() {
    const width = this.scale.width
    const height = this.scale.height
    this.layout = layoutFor(width, height, width < 600)
    this.level = TYCOON_LEVELS[this.levelIndex] ?? TYCOON_LEVELS[0]
    this.metrics = cloneMetrics(this.level.baseline)
    this.message = idleMessage(this.levelIndex)

    this.cameras.main.setBackgroundColor('#122126')
    this.drawRoom()
    this.drawHeader()
    this.drawMetrics()
    this.drawBoard()
    this.drawDeck()
    this.drawLegend()
    this.drawStakeholder()
    this.drawDesk()
    this.drawMessageBubble()
    this.createRunButton()
    this.refreshWeeks()
    this.refreshCards()
    this.updateRunButton()
    this.createTimer()
    this.emit()
    this.intro()
  }

  public selectCard(cardId: string) {
    if (this.ended || this.phase !== 'planning') return
    if (usedCardIds(this.plan).has(cardId)) return
    if (!this.level.deck.some((card) => card.id === cardId)) return
    this.selectedCardId = this.selectedCardId === cardId ? null : cardId
    this.highlightCards()
    this.updateWeekZones()
    this.emit()
    playCue('pick')
  }

  public placeCard(cardId: string) {
    if (this.ended || this.phase !== 'planning') return false
    const next = addCardToPlan(this.plan, this.week, cardId, this.level)
    if (!next) {
      const card = this.level.deck.find((entry) => entry.id === cardId)
      this.reject(
        card && capacityUsed(this.plan, this.week, this.level.deck) + card.cost > CAPACITY_PER_WEEK
          ? 'Не влезает: мощность команды — 3.'
          : 'Эта карта уже сыграна.',
      )
      return false
    }

    this.plan = next
    this.selectedCardId = null
    this.planFeedback()
    this.refreshWeeks()
    this.refreshCards()
    this.updateRunButton()
    this.pulseWeek()
    this.emit()
    playCue('place')
    return true
  }

  public removeCard(cardId: string) {
    if (this.ended || this.phase !== 'planning') return
    if (!getWeekCards(this.plan, this.week).includes(cardId)) return
    this.plan = removeCardFromPlan(this.plan, this.week, cardId)
    this.selectedCardId = null
    this.planFeedback()
    this.refreshWeeks()
    this.refreshCards()
    this.updateRunButton()
    this.emit()
    playCue('pick')
  }

  public runWeek() {
    if (this.ended || this.phase !== 'planning') return
    const ids = getWeekCards(this.plan, this.week)
    if (ids.length < MIN_CARDS_PER_WEEK) {
      this.reject('Нужно минимум две карты на неделю.')
      return
    }

    const outcome = simulateWeek(this.level, this.plan, this.week, this.metrics)
    this.phase = 'running'
    this.selectedCardId = null
    this.setMessage(outcome.conflict ? 'Две роли в одну неделю. Смотрим.' : 'Смотрю, что изменилось.')
    this.refreshWeeks()
    this.refreshCards()
    this.updateRunButton()
    this.emit()
    playCue('run')

    const tokens = this.weekViews[this.week]?.tokens ?? []
    if (!this.reducedMotion) {
      tokens.forEach((token, index) => {
        this.tweens.add({
          targets: token,
          alpha: 0.38,
          y: token.y - 5,
          duration: 180,
          delay: index * 70,
          yoyo: true,
          hold: 120,
        })
      })
    }

    const delay = this.reducedMotion ? 0 : 260
    const duration = this.reducedMotion ? 0 : 800
    if (delay === 0) {
      this.beginMetricAnimation(outcome, duration)
    } else {
      this.time.delayedCall(delay, () => this.beginMetricAnimation(outcome, duration))
    }
  }

  private beginMetricAnimation(outcome: WeekOutcome, duration: number) {
    const after = outcome.after
    if (this.reducedMotion || duration === 0) {
      for (const key of METRIC_KEYS) this.setGauge(key, after[key])
    } else {
      METRIC_KEYS.forEach((key, index) => {
        const from = outcome.before[key]
        const to = after[key]
        if (from === to) {
          this.setGauge(key, to)
          return
        }
        this.tweens.addCounter({
          from,
          to,
          duration,
          delay: index * 45,
          ease: 'Cubic.Out',
          onUpdate: (tween) => {
            const value = tween.getValue()
            this.setGauge(key, value ?? to)
          },
        })
      })
    }

    this.time.delayedCall(duration + (this.reducedMotion ? 20 : 130), () => this.finishWeek(outcome))
  }

  private finishWeek(outcome: WeekOutcome) {
    if (this.ended) return
    this.metrics = outcome.after
    for (const key of METRIC_KEYS) this.setGauge(key, outcome.after[key])

    if (outcome.conflict) {
      this.flags.conflicts += 1
      this.setMessage('Команды мешают друг другу: эффект −25%.', 'bad')
      if (!this.reducedMotion) this.cameras.main.shake(110, 0.003)
    }

    if (outcome.churn) {
      this.flags.churns += 1
      this.churnWeeks.add(this.week)
      this.showChurn()
    } else if (!outcome.conflict) {
      const positive = METRIC_KEYS.reduce((sum, key) => sum + Math.max(0, outcome.deltas[key]), 0)
      this.setMessage(
        positive > 8 ? 'Неделя сдвинула продукт. Продолжаем.' : 'Неделя съела мощность, но не цифры.',
        positive > 8 ? 'good' : 'bad',
      )
    }

    if (!this.reducedMotion) {
      for (const key of METRIC_KEYS) this.showDelta(key, outcome.deltas[key])
    }

    playCue(outcome.churn ? 'churn' : outcome.deltas.trust < 0 ? 'bad' : 'good')
    this.emit()

    const trustFailed = outcome.after.trust < this.level.trustFloor
    this.time.delayedCall(outcome.churn ? 560 : 340, () => {
      if (this.ended) return
      if (trustFailed) {
        this.finish('trust')
        return
      }
      if (this.week >= WEEK_COUNT - 1) {
        this.finish('goal')
        return
      }
      if (this.seconds <= 0) {
        this.finish('time')
        return
      }
      this.advanceWeek(outcome)
    })
  }

  private advanceWeek(outcome: WeekOutcome) {
    this.week += 1
    this.phase = 'planning'
    this.selectedCardId = null
    const nextLine = NEXT_LINES[this.week] ?? 'Ещё одна неделя.'
    if (outcome.churn) {
      this.setMessage(`Отток был. ${nextLine}`, 'bad')
    } else if (outcome.conflict) {
      this.setMessage(`Конфликт стоил доверия. ${nextLine}`, 'bad')
    } else {
      this.setMessage(nextLine)
    }
    this.refreshWeeks()
    this.refreshCards()
    this.updateRunButton()
    this.emit()
  }

  private finish(kind: 'goal' | 'time' | 'trust') {
    if (this.ended) return
    this.ended = true
    this.timer?.remove()
    const verdict = evaluateLevel(this.level, this.metrics, this.flags)
    let final: LevelVerdict = verdict
    if (kind === 'time') {
      final = {
        ...verdict,
        won: false,
        stars: 0,
        score: 0,
        reason: 'Время вышло — неделя не закрыта.',
      }
    } else if (kind === 'trust') {
      final = {
        ...verdict,
        won: false,
        stars: 0,
        score: 0,
        reason: 'Доверие сгорело: стейкхолдер вышел из игры.',
      }
    }

    this.phase = final.won ? 'won' : 'lost'
    this.stars = final.stars
    this.score = final.score
    this.reason = final.reason
    this.selectedCardId = null
    this.setMessage(final.reason, final.won ? 'good' : 'bad')
    this.refreshWeeks()
    this.refreshCards()
    this.updateRunButton()
    this.emit()
    this.showEnd(final)
    playCue(final.won ? 'win' : 'lose')
  }

  private emit() {
    this.report({
      levelIndex: this.levelIndex,
      week: this.week,
      phase: this.phase,
      plan: { ...this.plan },
      metrics: cloneMetrics(this.metrics),
      seconds: this.seconds,
      selectedCardId: this.selectedCardId,
      message: this.message,
      messageTone: this.messageTone,
      stars: this.stars,
      score: this.score,
      reason: this.reason,
      flags: { ...this.flags },
      usedCardIds: [...usedCardIds(this.plan)],
    })
  }

  private createTimer() {
    this.timer = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (this.ended) return
        this.seconds = Math.max(0, this.seconds - 1)
        this.emit()
        if (this.seconds <= 0 && this.phase === 'planning') this.finish('time')
      },
    })
  }

  private planFeedback() {
    const count = getWeekCards(this.plan, this.week).length
    if (count === 0) this.setMessage(idleMessage(this.levelIndex))
    else if (count < MIN_CARDS_PER_WEEK) this.setMessage('Нужно ещё минимум одну карту.')
    else this.setMessage('Неделя собрана. Запускай.', 'good')
  }

  private reject(text: string) {
    this.setMessage(text, 'bad')
    this.emit()
    playCue('reject')
    if (!this.reducedMotion) this.cameras.main.shake(90, 0.0025)
  }

  private setMessage(text: string, tone: 'neutral' | 'good' | 'bad' = 'neutral') {
    if (this.message === text && this.messageTone === tone) return
    this.message = text
    this.messageTone = tone
    this.messageText?.setText(text)
    this.drawMessageBubble()
    if (!this.reducedMotion && this.messageText) {
      this.messageText.setScale(0.97)
      this.tweens.add({
        targets: this.messageText,
        scaleX: 1,
        scaleY: 1,
        duration: 140,
        ease: 'Back.Out',
      })
    }
    this.emit()
  }

  private intro() {
    if (this.reducedMotion) return
    let order = 0
    this.cardViews.forEach((view) => {
      view.container.setAlpha(0).setY(view.homeY + 26)
      this.tweens.add({
        targets: view.container,
        alpha: 1,
        y: view.homeY,
        duration: 360,
        delay: 60 + order * 36,
        ease: 'Cubic.Out',
      })
      order += 1
    })
  }

  private pulseWeek() {
    const view = this.weekViews[this.week]
    if (!view || this.reducedMotion) return
    this.tweens.add({
      targets: view.title,
      scaleX: 1.08,
      scaleY: 1.08,
      duration: 100,
      yoyo: true,
    })
  }

  private drawRoom() {
    const { width, height, portrait, deck } = this.layout
    const g = this.add.graphics()
    g.fillStyle(0x13242a, 1).fillRect(0, 0, width, height)
    g.lineStyle(1, 0xf8f5ee, 0.032)
    for (let x = 0; x < width; x += 64) g.lineBetween(x, 0, x, height)
    for (let y = 0; y < height; y += 64) g.lineBetween(0, y, width, y)

    const floorY = portrait ? 578 : 436
    g.fillStyle(0x0d1b1f, 1).fillRect(0, floorY, width, height - floorY)
    g.lineStyle(1, 0xf8f5ee, 0.04)
    for (let x = -200; x < width + 200; x += 90) {
      g.lineBetween(x, height, width / 2, floorY)
    }
    g.lineStyle(1, 0xf8f5ee, 0.08).lineBetween(0, floorY, width, floorY)

    const lampX = portrait ? 210 : 476
    g.lineStyle(1, 0xf8f5ee, 0.22).lineBetween(lampX, 0, lampX, 54)
    g.fillStyle(0xf0c987, 0.035).fillCircle(lampX, 98, 150)
    g.fillStyle(0xf0c987, 0.08).fillCircle(lampX, 98, 74)
    g.fillStyle(0x24383e, 1).fillTriangle(lampX - 24, 54, lampX + 24, 54, lampX, 82)
    g.fillStyle(0xffe7b7, 0.95).fillCircle(lampX, 86, 5)

    const shelf = deck
    g.fillStyle(0x0a171b, 1).fillRoundedRect(shelf.x - 6, shelf.y + shelf.h - 14, shelf.w + 12, 24, 8)
    g.lineStyle(1, 0xf8f5ee, 0.08).lineBetween(shelf.x, shelf.y + shelf.h - 6, shelf.x + shelf.w, shelf.y + shelf.h - 6)

    if (!portrait) {
      g.fillStyle(0x0a171b, 0.9).fillCircle(918, 414, 26)
      g.fillStyle(0x2a534a, 1).fillEllipse(906, 390, 20, 38)
      g.fillStyle(0x37695b, 1).fillEllipse(922, 382, 18, 44)
      g.fillStyle(0x21433d, 1).fillEllipse(934, 397, 18, 32)
      g.fillStyle(0xa46b3f, 1).fillRoundedRect(905, 410, 28, 18, 4)
    }
  }

  private drawHeader() {
    const { title, portrait, width } = this.layout
    this.add
      .text(title.x, title.y, 'PRODUCT TYCOON', {
        fontFamily: SERIF,
        fontSize: portrait ? '18px' : '22px',
        color: '#f8f5ee',
      })
      .setShadow(0, 2, '#000000', 5, false, true)

    this.add.text(
      title.x,
      title.y + (portrait ? 24 : 31),
      `${this.level.title} · ${this.level.stakeholder.name}`,
      {
        fontFamily: MONO,
        fontSize: portrait ? '9px' : '9px',
        color: '#8fb3ae',
      },
    )

    if (portrait) {
      this.weekLabel = this.add.text(title.x, 46, 'НЕДЕЛЯ 1 / 3', {
        fontFamily: MONO,
        fontSize: '9px',
        color: '#e0b04a',
      })
    } else {
      this.weekLabel = this.add
        .text(width - 236, 32, 'НЕДЕЛЯ 1 / 3', {
          fontFamily: MONO,
          fontSize: '10px',
          color: '#e0b04a',
        })
        .setOrigin(1, 0)
    }
  }

  private drawMetrics() {
    for (const key of METRIC_KEYS) {
      const rect = this.layout.metrics[key]
      const meta = METRIC_META[key]
      const target = this.level.targets[key]
      const panel = this.add.graphics()
      panel.fillStyle(0x172b31, 1).fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
      panel.lineStyle(1, 0x31505a, 0.85).strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
      panel.fillStyle(0x0f2025, 0.8).fillRoundedRect(rect.x + 11, rect.y + rect.h - 21, rect.w - 22, 7, 4)

      this.add.text(rect.x + 12, rect.y + 7, `${meta.symbol}  ${meta.label}`, {
        fontFamily: MONO,
        fontSize: this.layout.portrait ? '9px' : '9px',
        color: '#a9c0ba',
      })

      const targetText =
        target === undefined
          ? 'без цели'
          : key === 'retention'
            ? `цель ${target} · отток <40`
            : `цель ${target}`
      const targetLabel = this.add.text(rect.x + 12, rect.y + rect.h - 36, targetText, {
        fontFamily: MONO,
        fontSize: this.layout.portrait ? '8px' : '8px',
        color: target === undefined ? '#6d827e' : '#e0b04a',
      })

      const value = this.add
        .text(rect.x + rect.w - 12, rect.y + 4, String(this.metrics[key]), {
          fontFamily: SERIF,
          fontSize: this.layout.portrait ? '22px' : '23px',
          color: '#f8f5ee',
        })
        .setOrigin(1, 0)

      const barX = rect.x + 11
      const barW = rect.w - 22
      if (target !== undefined) {
        const markerX = barX + (Math.min(100, target) / 100) * barW
        const marker = this.add.graphics()
        marker
          .lineStyle(2, 0xf0c987, 0.9)
          .lineBetween(markerX, rect.y + rect.h - 25, markerX, rect.y + rect.h - 10)
      }
      if (key === 'retention') {
        const churnX = barX + 0.4 * barW
        const churnMark = this.add.graphics()
        churnMark
          .lineStyle(2, 0xc86448, 0.85)
          .lineBetween(churnX, rect.y + rect.h - 26, churnX, rect.y + rect.h - 9)
      }

      const fill = this.add.graphics()
      this.metricViews.set(key, { rect, fill, value, target: targetLabel })
      this.redrawGauge(key, this.metrics[key])
    }
  }

  private setGauge(key: MetricKey, value: number) {
    const clamped = Math.max(0, Math.min(100, value))
    this.metrics[key] = Math.round(clamped)
    this.redrawGauge(key, clamped)
  }

  private redrawGauge(key: MetricKey, rawValue: number) {
    const view = this.metricViews.get(key)
    if (!view) return
    const { rect } = view
    const value = Math.max(0, Math.min(100, Math.round(rawValue)))
    const target = this.level.targets[key]
    const barX = rect.x + 11
    const barY = rect.y + rect.h - 21
    const barW = rect.w - 22
    view.fill.clear()
    view.fill.fillStyle(0x0f2025, 1).fillRoundedRect(barX, barY, barW, 7, 4)
    if (value > 0) {
      const fillColor =
        key === 'retention' && value < 40
          ? 0xc86448
          : Phaser.Display.Color.HexStringToColor(METRIC_META[key].color).color
      view.fill
        .fillStyle(fillColor, 1)
        .fillRoundedRect(barX, barY, Math.max(4, (value / 100) * barW), 7, 4)
    }
    view.value.setText(String(value))
    view.value.setColor(valueColor(value, target))
  }

  private drawBoard() {
    const { board, portrait } = this.layout
    const frame = this.add.graphics()
    frame.fillStyle(0x000000, 0.22).fillRoundedRect(board.x + 3, board.y + 5, board.w, board.h, 14)
    frame.fillStyle(0x3a4c48, 1).fillRoundedRect(board.x, board.y, board.w, board.h, 14)
    frame.fillStyle(0xd5bd95, 1).fillRoundedRect(board.x + 5, board.y + 5, board.w - 10, board.h - 10, 11)
    frame.fillStyle(0xf1e7d4, 1).fillRoundedRect(board.x + 9, board.y + 9, board.w - 18, board.h - 18, 8)

    this.add.text(board.x + 20, board.y + (portrait ? 12 : 14), 'НЕДЕЛИ', {
      fontFamily: MONO,
      fontSize: portrait ? '10px' : '10px',
      color: '#8a6a3f',
    })
    this.add.text(
      board.x + 20,
      board.y + (portrait ? 27 : 31),
      '2–3 карты · мощность 3',
      {
        fontFamily: MONO,
        fontSize: '8px',
        color: '#8d8273',
      },
    )

    this.layout.weeks.forEach((rect, index) => {
      const bg = this.add.graphics()
      const title = this.add.text(rect.x + 10, rect.y + 8, `НЕД ${index + 1}`, {
        fontFamily: MONO,
        fontSize: portrait ? '9px' : '9px',
        color: '#6f6658',
      })
      const hint = this.add.text(rect.x + 10, rect.y + 38, '', {
        fontFamily: SANS,
        fontSize: portrait ? '9px' : '9px',
        color: '#8d8273',
        wordWrap: { width: rect.w - 20 },
      })
      const conflict = this.add.text(rect.x + 10, rect.y + rect.h - 20, '', {
        fontFamily: MONO,
        fontSize: portrait ? '7px' : '7px',
        color: '#b3422b',
        wordWrap: { width: rect.w - 20 },
      })
      const zone = this.add
        .zone(rect.x, rect.y, rect.w, rect.h)
        .setOrigin(0)
        .setInteractive(
          new Phaser.Geom.Rectangle(0, 0, rect.w, rect.h),
          Phaser.Geom.Rectangle.Contains,
        )
      zone.on('pointerdown', () => {
        if (this.phase === 'planning' && index === this.week && this.selectedCardId) {
          this.placeCard(this.selectedCardId)
        }
      })
      this.weekViews.push({ rect, bg, title, hint, conflict, zone, tokens: [] })
    })
  }

  private refreshWeeks() {
    this.weekLabel?.setText(`НЕДЕЛЯ ${Math.min(this.week + 1, WEEK_COUNT)} / ${WEEK_COUNT}`)
    this.layout.weeks.forEach((rect, index) => {
      const view = this.weekViews[index]
      if (!view) return
      const isCurrent = index === this.week && this.phase === 'planning'
      const isPast = index < this.week
      const isDone = isPast || (index === this.week && (this.phase === 'won' || this.phase === 'lost'))
      const ids = getWeekCards(this.plan, index)
      const cards = ids
        .map((id) => this.level.deck.find((card) => card.id === id))
        .filter((card): card is ExperimentCard => Boolean(card))
      const used = cards.reduce((sum, card) => sum + card.cost, 0)
      const conflicts = conflictTeamsFor(this.plan, index, this.level.deck)

      view.bg.clear()
      view.bg.fillStyle(isCurrent ? 0xfffaf0 : isDone ? 0xe9dfcc : 0xf0e8d8, isCurrent ? 1 : 0.72)
      view.bg.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 8)
      view.bg.lineStyle(
        isCurrent ? 2 : 1,
        isCurrent ? 0xd65a3a : conflicts.length > 0 ? 0xb3422b : 0xcfc2aa,
        isCurrent ? 1 : 0.8,
      )
      view.bg.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 8)
      for (let pip = 0; pip < CAPACITY_PER_WEEK; pip += 1) {
        const pipX = rect.x + rect.w - 13 - pip * 10
        if (pip < used) {
          view.bg.fillStyle(isCurrent ? 0xd65a3a : 0x4f8a5f, 0.9).fillCircle(pipX, rect.y + 13, 3)
        } else {
          view.bg.lineStyle(1, 0x9a8f7d, 0.5).strokeCircle(pipX, rect.y + 13, 3)
        }
      }

      view.title.setColor(isCurrent ? '#a83a20' : isDone ? '#4f6f5b' : '#7d7465')
      view.title.setText(isDone ? `НЕД ${index + 1} ✓` : `НЕД ${index + 1}`)
      view.hint.setText(
        ids.length === 0 && isCurrent
          ? '↓ перетащи 2–3'
          : ids.length === 1 && isCurrent
            ? 'нужна ещё 1 карта'
            : isCurrent && ids.length >= MIN_CARDS_PER_WEEK
              ? 'можно запускать'
              : '',
      )
      view.hint.setVisible(isCurrent)
      view.conflict.setText(
        this.churnWeeks.has(index)
          ? 'отток · −7 T'
          : conflicts.length > 0
            ? this.phase === 'planning'
              ? 'конфликт: −25%'
              : '−25% · −3 T'
            : '',
      )

      view.tokens.forEach((token) => token.destroy())
      view.tokens = []

      const tokenH = this.layout.portrait ? 38 : 40
      const tokenGap = 5
      const startY = rect.y + (this.layout.portrait ? 56 : 57)
      cards.forEach((card, cardIndex) => {
        const tokenW = rect.w - 16
        const token = this.add.container(rect.x + 8, startY + cardIndex * (tokenH + tokenGap))
        const tokenBg = this.add.graphics()
        const conflicted = conflicts.includes(card.team)
        tokenBg.fillStyle(0xfffaf0, 1).fillRoundedRect(0, 0, tokenW, tokenH, 6)
        tokenBg.lineStyle(1, conflicted ? 0xb3422b : 0xd5c7af, 1).strokeRoundedRect(0, 0, tokenW, tokenH, 6)
        tokenBg.fillStyle(Phaser.Display.Color.HexStringToColor(TEAM_META[card.team].color).color, 1)
        tokenBg.fillRect(0, 4, 3, tokenH - 8)
        token.add(tokenBg)

        const name = this.add.text(8, 4, card.name, {
          fontFamily: SANS,
          fontSize: this.layout.portrait ? '10px' : '9.5px',
          color: '#25302c',
        })
        const meta = this.add.text(8, tokenH - 14, `${TEAM_META[card.team].short} · ${card.cost}`, {
          fontFamily: MONO,
          fontSize: this.layout.portrait ? '7px' : '6.5px',
          color: '#7b8177',
        })
        const close = this.add.text(tokenW - 17, 2, '×', {
          fontFamily: SANS,
          fontSize: this.layout.portrait ? '14px' : '14px',
          color: '#a35a45',
        })
        token.add([name, meta, close])
        if (isPast) token.setAlpha(0.62)

        if (isCurrent) {
          token.setInteractive(
            new Phaser.Geom.Rectangle(0, 0, tokenW, tokenH),
            Phaser.Geom.Rectangle.Contains,
          )
          token.on('pointerdown', (_pointer: unknown, _x: unknown, _y: unknown, event: { stopPropagation: () => void }) => {
            event.stopPropagation()
            this.removeCard(card.id)
          })
          token.on('pointerover', () => token.setAlpha(0.82))
          token.on('pointerout', () => token.setAlpha(1))
        }
        view.tokens.push(token)
      })

    })
    this.updateWeekZones()
    this.highlightCards()
  }

  private updateWeekZones() {
    this.weekViews.forEach((view, index) => {
      if (view.zone.input) {
        view.zone.input.enabled =
          index === this.week && this.phase === 'planning' && Boolean(this.selectedCardId)
      }
    })
  }

  private drawDeck() {
    const { deck, deckLabel, portrait } = this.layout
    this.add.text(deckLabel.x, deckLabel.y, 'ЭКСПЕРИМЕНТЫ', {
      fontFamily: MONO,
      fontSize: portrait ? '9px' : '9px',
      color: '#8fb3ae',
    })
    this.add
      .text(deck.x + deck.w, deckLabel.y, 'тяни в неделю', {
        fontFamily: MONO,
        fontSize: portrait ? '7px' : '8px',
        color: '#5e7774',
      })
      .setOrigin(1, 0)

    const ghosts = this.add.graphics()
    this.level.deck.forEach((card, index) => {
      const row = Math.floor(index / this.layout.perRow)
      const col = index % this.layout.perRow
      const x =
        deck.x + this.layout.cardW / 2 + col * (this.layout.cardW + this.layout.cardGap)
      const y =
        deck.y + this.layout.cardH / 2 + row * (this.layout.cardH + this.layout.rowGap)
      ghosts
        .fillStyle(0x0b181c, 0.42)
        .fillRoundedRect(
          x - this.layout.cardW / 2,
          y - this.layout.cardH / 2,
          this.layout.cardW,
          this.layout.cardH,
          10,
        )
        .lineStyle(1, 0xf8f5ee, 0.16)
        .strokeRoundedRect(
          x - this.layout.cardW / 2,
          y - this.layout.cardH / 2,
          this.layout.cardW,
          this.layout.cardH,
          10,
        )
      this.createCardView(card, x, y)
    })
  }

  private drawLegend() {
    const { legend, portrait } = this.layout
    const dots = this.add.graphics()
    let x = legend.x
    for (const key of METRIC_KEYS) {
      const meta = METRIC_META[key]
      dots
        .fillStyle(Phaser.Display.Color.HexStringToColor(meta.color).color, 1)
        .fillCircle(x + 3, legend.y + 4, 2.5)
      const label = this.add.text(x + 8, legend.y, `${meta.symbol} ${meta.label}`, {
        fontFamily: MONO,
        fontSize: portrait ? '8px' : '8px',
        color: '#87a29d',
      })
      x += label.width + (portrait ? 7 : 11)
    }
    dots.fillStyle(0xe0b04a, 0.9).fillCircle(x + 3, legend.y + 4, 2.5)
    dots.fillCircle(x + 9, legend.y + 4, 2.5)
    this.add.text(x + 14, legend.y, 'мощность', {
      fontFamily: MONO,
      fontSize: '8px',
      color: '#87a29d',
    })
  }

  private createCardView(card: ExperimentCard, x: number, y: number) {
    const { cardW: w, cardH: h, portrait } = this.layout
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
    bg.fillStyle(0x000000, 0.28).fillRoundedRect(-w / 2 + 1, -h / 2 + 4, w, h, 10)
    bg.fillStyle(0xfffaf0, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 10)
    bg.lineStyle(1, 0xd7c9b2, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 10)
    bg.fillStyle(Phaser.Display.Color.HexStringToColor(TEAM_META[card.team].color).color, 1)
    bg.fillRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, 5, 3)
    container.add(bg)

    const costDots = this.add.graphics()
    for (let dot = 0; dot < 2; dot += 1) {
      const dotX = w / 2 - 12 - dot * 10
      if (dot < card.cost) {
        costDots.fillStyle(0x3a4743, 0.9).fillCircle(dotX, -h / 2 + 14, 3)
      } else {
        costDots.lineStyle(1, 0x8b988f, 0.7).strokeCircle(dotX, -h / 2 + 14, 3)
      }
    }
    container.add(costDots)

    const name = this.add.text(-w / 2 + 9, -h / 2 + 13, card.name, {
      fontFamily: SANS,
      fontSize: portrait ? '11.5px' : '12px',
      color: '#1d2723',
      wordWrap: { width: w - 30 },
      lineSpacing: 1,
    })
    container.add(name)

    const effectKeys = METRIC_KEYS.filter((key) => card.effects[key] !== undefined)
    const effectStart = -h / 2 + (portrait ? 44 : 52)
    const effectStep = portrait ? 12.5 : 16
    effectKeys.forEach((key, index) => {
      const delta = card.effects[key] ?? 0
      const meta = METRIC_META[key]
      const rowY = effectStart + index * effectStep
      const dot = this.add.graphics()
      dot.fillStyle(Phaser.Display.Color.HexStringToColor(meta.color).color, 1).fillCircle(-w / 2 + 13, rowY + 5, 3)
      const text = this.add.text(
        -w / 2 + 20,
        rowY,
        `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${meta.symbol}`,
        {
          fontFamily: MONO,
          fontSize: portrait ? '9px' : '9px',
          color: delta < 0 ? '#a74e38' : '#2b3934',
        },
      )
      container.add([dot, text])
    })

    const team = this.add.text(
      -w / 2 + 9,
      h / 2 - (portrait ? 12 : 14),
      `${TEAM_META[card.team].short} · ${card.cost}`,
      {
        fontFamily: MONO,
        fontSize: portrait ? '7px' : '7px',
        color: '#7b8177',
      },
    )
    container.add(team)

    container.add(view.highlight)
    container.setData('cardId', card.id)
    container.setSize(w, h)
    container.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, w, h),
      Phaser.Geom.Rectangle.Contains,
    )
    this.input.setDraggable(container)
    this.cardViews.set(card.id, view)

    container.on('pointerover', () => {
      if (this.phase !== 'planning' || usedCardIds(this.plan).has(card.id)) return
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
      if (
        this.phase === 'planning' &&
        !usedCardIds(this.plan).has(card.id) &&
        this.selectedCardId !== card.id
      ) {
        this.selectCard(card.id)
      }
    })
    container.on('dragstart', () => {
      if (this.phase !== 'planning' || usedCardIds(this.plan).has(card.id)) return
      view.dragging = true
      this.children.bringToTop(container)
      container.setScale(1.035)
      container.setAlpha(0.96)
      if (this.selectedCardId !== card.id) {
        this.selectCard(card.id)
      }
    })
    container.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      if (!view.dragging) return
      container.x = dragX
      container.y = dragY
    })
    container.on('dragend', (pointer: Phaser.Input.Pointer) => {
      if (!view.dragging) return
      view.dragging = false
      container.setScale(1)
      container.setAlpha(1)
      const weekRect = this.layout.weeks[this.week]
      const dropped = Phaser.Geom.Rectangle.Contains(
        new Phaser.Geom.Rectangle(weekRect.x, weekRect.y, weekRect.w, weekRect.h),
        pointer.x,
        pointer.y,
      )
      if (dropped && this.placeCard(card.id)) return
      if (!dropped) {
        this.tweens.add({
          targets: container,
          x: view.homeX,
          y: view.homeY,
          duration: this.reducedMotion ? 0 : 180,
          ease: 'Cubic.Out',
        })
      } else {
        container.x = view.homeX
        container.y = view.homeY
      }
      this.highlightCards()
    })
  }

  private refreshCards() {
    const used = usedCardIds(this.plan)
    for (const [id, view] of this.cardViews) {
      const isUsed = used.has(id)
      const enabled = this.phase === 'planning' && !isUsed && !this.ended
      view.container.setVisible(!isUsed)
      if (view.container.input) view.container.input.enabled = enabled
      this.input.setDraggable(view.container, enabled)
      if (!isUsed) {
        if (!view.dragging) {
          view.container.setPosition(view.homeX, view.homeY)
          view.container.setScale(1)
          view.container.setAlpha(1)
        }
      }
    }
    this.highlightCards()
  }

  private highlightCards() {
    const used = usedCardIds(this.plan)
    for (const [id, view] of this.cardViews) {
      view.highlight.clear()
      if (used.has(id)) continue
      const selected = this.selectedCardId === id
      const hovered = this.hoveredCardId === id
      if (!selected && !hovered) continue
      view.highlight.lineStyle(selected ? 2.5 : 1.5, selected ? 0xd65a3a : 0xe0b04a, 1)
      view.highlight.strokeRoundedRect(-view.w / 2 + 1, -view.h / 2 + 1, view.w - 2, view.h - 2, 10)
    }
  }

  private createRunButton() {
    const rect = this.layout.run
    const container = this.add.container(rect.x + rect.w / 2, rect.y + rect.h / 2)
    const bg = this.add.graphics()
    const label = this.add
      .text(0, 0, this.layout.portrait ? 'ЗАПУСК  →' : 'ЗАПУСТИТЬ НЕДЕЛЮ  →', {
        fontFamily: MONO,
        fontSize: this.layout.portrait ? '11px' : '11px',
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
      if (this.phase === 'planning' && getWeekCards(this.plan, this.week).length >= MIN_CARDS_PER_WEEK) {
        this.runWeek()
      } else if (this.phase === 'planning') {
        this.reject('Нужно минимум две карты на неделю.')
      }
    })
    container.on('pointerover', () => {
      if (this.runView?.enabled) container.setScale(1.025)
    })
    container.on('pointerout', () => container.setScale(1))
    this.runView = { container, bg, label, enabled: false }
  }

  private updateRunButton() {
    if (!this.runView) return
    const count = getWeekCards(this.plan, this.week).length
    const enabled = this.phase === 'planning' && count >= MIN_CARDS_PER_WEEK && !this.ended
    this.runView.enabled = enabled
    this.runView.container.setAlpha(enabled ? 1 : 0.46)
    this.runView.bg.clear()
    this.runView.bg.fillStyle(enabled ? 0xd65a3a : 0x33464a, 1).fillRoundedRect(
      -this.layout.run.w / 2,
      -this.layout.run.h / 2,
      this.layout.run.w,
      this.layout.run.h,
      20,
    )
    this.runView.bg.lineStyle(1, enabled ? 0xf0b49f : 0x4d6264, 0.9).strokeRoundedRect(
      -this.layout.run.w / 2,
      -this.layout.run.h / 2,
      this.layout.run.w,
      this.layout.run.h,
      20,
    )
    this.runView.label.setColor(enabled ? '#fff8ec' : '#a9c0ba')
    if (!enabled) {
      this.tweens.killTweensOf(this.runView.label)
      this.runView.label.setX(0)
      this.runView.container.setData('pulsing', false)
      return
    }
    if (!this.reducedMotion && !this.runView.container.getData('pulsing')) {
      this.runView.container.setData('pulsing', true)
      this.tweens.add({
        targets: this.runView.label,
        x: 2,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      })
    }
  }

  private drawStakeholder() {
    const spot = this.layout.stakeholder
    if (!spot || this.layout.portrait) return
    const container = this.add.container(spot.x, spot.y)
    const blazer =
      this.levelIndex === 0 ? 0x285e57 : this.levelIndex === 1 ? 0x2f4f68 : 0x383f48
    const hair = this.levelIndex === 0 ? 0x3c2b22 : this.levelIndex === 1 ? 0x4a3b2c : 0x2b2b2c
    const skin = 0xe7b58d

    const body = this.add.graphics()
    body.fillStyle(blazer, 1).fillRoundedRect(-36, -4, 72, 70, 16)
    body.fillStyle(0xf1e6d3, 1).fillTriangle(-9, -4, 9, -4, 0, 18)
    body.fillStyle(0x243b3d, 1).fillTriangle(0, -4, -9, 20, 0, 18)
    body.fillStyle(0x243b3d, 1).fillTriangle(0, -4, 9, 20, 0, 18)
    body.fillStyle(skin, 1).fillRect(-7, -19, 14, 18)
    body.fillStyle(hair, 1).fillEllipse(0, -50, 50, 28)
    body.fillStyle(hair, 1).fillRoundedRect(-27, -45, 12, 30, 6)
    body.fillStyle(hair, 1).fillRoundedRect(15, -45, 12, 30, 6)
    body.fillStyle(skin, 1).fillCircle(0, -35, 21)
    body.fillStyle(hair, 1).fillEllipse(-2, -51, 44, 15)
    body.fillStyle(0x222a27, 1).fillCircle(-7, -36, 1.8)
    body.fillStyle(0x222a27, 1).fillCircle(7, -36, 1.8)
    body.lineStyle(1.4, 0x7b4d38, 0.9).arc(0, -27, 6, 0.15, Math.PI - 0.15, false).strokePath()

    if (this.levelIndex === 1) {
      body.lineStyle(1.2, 0x2e2d2a, 0.9).strokeCircle(-7, -36, 6.5)
      body.strokeCircle(7, -36, 6.5)
      body.lineBetween(-1, -36, 1, -36)
    }
    if (this.levelIndex === 2) {
      body.fillStyle(0x1d2528, 1).fillRect(-13, 12, 26, 5)
      body.fillStyle(0xc9a56a, 1).fillCircle(0, 20, 2)
    }

    container.add(body)
    this.avatar = container
    if (!this.reducedMotion) {
      this.tweens.add({
        targets: container,
        y: spot.y - 2,
        duration: 2300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      })
    }
  }

  private drawDesk() {
    if (this.layout.portrait || !this.layout.stakeholder) return
    const g = this.add.graphics()
    g.fillStyle(0x000000, 0.22).fillRoundedRect(716, 346, 230, 22, 6)
    g.fillStyle(0x2a3d42, 1).fillRoundedRect(716, 338, 230, 14, 5)
    g.fillStyle(0x1a2d31, 1).fillRect(724, 352, 214, 48)
    g.fillStyle(0x0e1d21, 1).fillRect(736, 400, 8, 28)
    g.fillStyle(0x0e1d21, 1).fillRect(916, 400, 8, 28)
    g.fillStyle(0x0b1417, 1).fillRoundedRect(884, 301, 48, 30, 3)
    g.fillStyle(0x173033, 1).fillRoundedRect(887, 304, 42, 22, 2)
    g.lineStyle(2, 0x8fd0c2, 0.8)
    g.beginPath()
    g.moveTo(890, 319)
    g.lineTo(898, 311)
    g.lineTo(906, 318)
    g.lineTo(918, 308)
    g.strokePath()
    g.fillStyle(0x1a2d31, 1).fillRect(904, 331, 8, 7)
    g.fillRect(896, 338, 24, 3)
    g.fillStyle(0xf4eddc, 0.9).fillRoundedRect(770, 356, 78, 15, 2)
    g.fillStyle(0xc86448, 0.9).fillCircle(922, 352, 5)
    g.lineStyle(1, 0xf8f5ee, 0.2).strokeCircle(922, 352, 5)
    this.add.text(778, 359, this.level.stakeholder.name.toUpperCase(), {
      fontFamily: MONO,
      fontSize: '6.5px',
      color: '#6b5a40',
    })
  }

  private drawMessageBubble() {
    const rect = this.layout.bubble
    const toneColor = this.messageTone === 'good' ? 0x4f8a5f : this.messageTone === 'bad' ? 0xc86448 : 0xb9a98f
    if (!this.messageBubble) {
      this.messageBubble = this.add.graphics()
      this.messageName = this.add.text(rect.x + 12, rect.y + 6, '', {
        fontFamily: MONO,
        fontSize: this.layout.portrait ? '8.5px' : '8px',
        color: '#a83a20',
      })
      this.messageText = this.add.text(rect.x + 12, rect.y + (this.layout.portrait ? 20 : 26), '', {
        fontFamily: SANS,
        fontSize: this.layout.portrait ? '11.5px' : '11.5px',
        color: '#29322d',
        wordWrap: { width: rect.w - 24 },
        lineSpacing: 2,
      })
    }
    this.messageBubble.clear()
    this.messageBubble.fillStyle(0x000000, 0.2).fillRoundedRect(rect.x + 2, rect.y + 4, rect.w, rect.h, 12)
    this.messageBubble.fillStyle(0xf8f1e1, 1).fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 12)
    this.messageBubble.lineStyle(1.5, toneColor, 0.95).strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 12)
    if (!this.layout.portrait) {
      this.messageBubble.fillStyle(0xf8f1e1, 1).fillTriangle(
        rect.x + rect.w - 42,
        rect.y + rect.h - 1,
        rect.x + rect.w - 24,
        rect.y + rect.h - 1,
        rect.x + rect.w - 36,
        rect.y + rect.h + 15,
      )
    }
    this.messageName?.setText(`${this.level.stakeholder.name} · ${this.level.stakeholder.role}`)
    this.messageText?.setText(this.message)

    if (this.layout.portrait) {
      const avatarX = rect.x + 26
      const avatarY = rect.y + rect.h / 2
      if (!this.avatar) {
        const mini = this.add.container(avatarX, avatarY)
        const face = this.add.graphics()
        face.fillStyle(0xf8f1e1, 0).fillCircle(0, 0, 18)
        face.fillStyle(0x2a8f86, 1).fillCircle(0, 0, 16)
        face.fillStyle(0xe7b58d, 1).fillCircle(0, -1, 10)
        face.fillStyle(0x3c2b22, 1).fillEllipse(0, -8, 22, 8)
        face.fillStyle(0x222a27, 1).fillCircle(-3.5, -1, 1.2)
        face.fillStyle(0x222a27, 1).fillCircle(3.5, -1, 1.2)
        face.lineStyle(1, 0x7b4d38, 0.9).arc(0, 4, 3.5, 0.2, Math.PI - 0.2, false).strokePath()
        mini.add(face)
        this.avatar = mini
      }
      this.messageName?.setX(rect.x + 52)
      this.messageText?.setX(rect.x + 52)
      this.messageText?.setWordWrapWidth(rect.w - 64)
    }
  }

  private showDelta(key: MetricKey, delta: number) {
    if (delta === 0 || this.reducedMotion) return
    const rect = this.layout.metrics[key]
    const color = delta > 0 ? '#8fd0a5' : '#f0b49f'
    const label = `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${METRIC_META[key].symbol}`
    const text = this.add
      .text(rect.x + rect.w - 14, rect.y + rect.h - 4, label, {
        fontFamily: MONO,
        fontSize: '11px',
        color,
      })
      .setOrigin(1, 0)
    this.tweens.add({
      targets: text,
      y: text.y - 22,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.Out',
      onComplete: () => text.destroy(),
    })
  }

  private showChurn() {
    this.setMessage('Отток: клиенты ушли, доверие просело.', 'bad')
    if (this.reducedMotion) return
    this.cameras.main.shake(220, 0.006)
    const rect = this.layout.metrics.retention
    for (let index = 0; index < 16; index += 1) {
      const dot = this.add.circle(
        rect.x + 18 + Math.random() * (rect.w - 36),
        rect.y + 10 + Math.random() * 20,
        2 + Math.random() * 3,
        0xc86448,
        0.9,
      )
      this.tweens.add({
        targets: dot,
        y: dot.y + 60 + Math.random() * 90,
        x: dot.x + (Math.random() - 0.5) * 40,
        alpha: 0,
        duration: 700 + Math.random() * 500,
        delay: index * 25,
        onComplete: () => dot.destroy(),
      })
    }
    const stamp = this.add
      .text(rect.x + rect.w / 2, rect.y + rect.h / 2, 'ОТТОК', {
        fontFamily: MONO,
        fontSize: '12px',
        color: '#c86448',
      })
      .setOrigin(0.5)
      .setAngle(-8)
    this.tweens.add({
      targets: stamp,
      alpha: 0,
      scaleX: 1.25,
      scaleY: 1.25,
      duration: 900,
      onComplete: () => stamp.destroy(),
    })
  }

  private showEnd(verdict: LevelVerdict) {
    const { width, height, portrait } = this.layout
    const layer = this.add.container(0, 0).setDepth(200).setAlpha(0)
    const veil = this.add.rectangle(0, 0, width, height, 0x071114, 0.82).setOrigin(0)
    layer.add(veil)

    const panelW = portrait ? width - 42 : 520
    const panelH = portrait ? 300 : 286
    const panelX = (width - panelW) / 2
    const panelY = (height - panelH) / 2
    const panel = this.add.graphics()
    panel.fillStyle(0x000000, 0.3).fillRoundedRect(panelX + 4, panelY + 6, panelW, panelH, 18)
    panel.fillStyle(0xf4eddc, 1).fillRoundedRect(panelX, panelY, panelW, panelH, 18)
    panel.lineStyle(2, verdict.won ? 0x4f8a5f : 0xc86448, 0.75).strokeRoundedRect(
      panelX,
      panelY,
      panelW,
      panelH,
      18,
    )
    layer.add(panel)

    const kicker = this.add
      .text(width / 2, panelY + 22, verdict.won ? 'НЕДЕЛИ СОШЛИСЬ' : 'НЕДЕЛИ НЕ СОШЛИСЬ', {
        fontFamily: MONO,
        fontSize: portrait ? '8px' : '9px',
        color: verdict.won ? '#4f8a5f' : '#b3422b',
      })
      .setOrigin(0.5)
    layer.add(kicker)

    const title = this.add
      .text(width / 2, panelY + 44, verdict.won ? 'ЦЕЛЬ ВЗЯТА' : 'ЦЕЛЬ НЕ СОБРАНА', {
        fontFamily: SERIF,
        fontSize: portrait ? '27px' : '32px',
        color: '#1b2421',
      })
      .setOrigin(0.5)
    layer.add(title)

    for (let star = 0; star < 3; star += 1) {
      const mark = this.add
        .text(width / 2 + (star - 1) * 30, panelY + 86, '★', {
          fontFamily: SANS,
          fontSize: portrait ? '26px' : '30px',
          color: star < verdict.stars ? '#c08a2e' : '#c9bca6',
        })
        .setOrigin(0.5)
        .setAlpha(star < verdict.stars ? 1 : 0.38)
      layer.add(mark)
    }

    const reason = this.add
      .text(width / 2, panelY + 128, verdict.reason, {
        fontFamily: SANS,
        fontSize: portrait ? '11px' : '12px',
        color: '#4b514b',
        align: 'center',
        wordWrap: { width: panelW - 44 },
        lineSpacing: 3,
      })
      .setOrigin(0.5, 0)
    layer.add(reason)

    const metricLine = METRIC_KEYS.map((key) => `${METRIC_META[key].symbol} ${this.metrics[key]}`).join('   ·   ')
    const scores = this.add
      .text(width / 2, panelY + panelH - 58, metricLine, {
        fontFamily: MONO,
        fontSize: portrait ? '8.5px' : '9.5px',
        color: '#766d5f',
      })
      .setOrigin(0.5)
    layer.add(scores)

    const hint = this.add
      .text(width / 2, panelY + panelH - 32, verdict.won ? 'ЗАБЕРИ ИТОГ ПОД ПОЛЕМ' : 'ПЕРЕИГРАЙ НЕДЕЛИ', {
        fontFamily: MONO,
        fontSize: portrait ? '7px' : '8px',
        color: '#a83a20',
      })
      .setOrigin(0.5)
    layer.add(hint)

    if (this.reducedMotion) {
      layer.setAlpha(1)
    } else {
      this.tweens.add({
        targets: layer,
        alpha: 1,
        duration: 260,
        ease: 'Cubic.Out',
      })
    }

    if (verdict.won) {
      this.confetti(width, height)
    } else if (!this.reducedMotion) {
      this.cameras.main.flash(180, 110, 25, 20, false)
    }
  }

  private confetti(width: number, height: number) {
    if (this.reducedMotion) return
    const colors = [0xd65a3a, 0x2a8f86, 0xe0b04a, 0xf4eddc, 0x4f8a5f]
    for (let index = 0; index < 38; index += 1) {
      const piece = this.add
        .rectangle(
          width / 2 + (Math.random() - 0.5) * 160,
          height / 2 - 80 + Math.random() * 40,
          4 + Math.random() * 3,
          8 + Math.random() * 4,
          colors[index % colors.length],
          0.95,
        )
        .setDepth(240)
        .setAngle(Math.random() * 180)
      this.tweens.add({
        targets: piece,
        x: piece.x + (Math.random() - 0.5) * 360,
        y: height * 0.35 + Math.random() * height * 0.55,
        angle: piece.angle + 180 + Math.random() * 300,
        alpha: 0,
        duration: 1500 + Math.random() * 900,
        delay: Math.random() * 420,
        ease: 'Quad.Out',
        onComplete: () => piece.destroy(),
      })
    }
  }
}

type BestMap = Record<string, number>
const BEST_KEY = 'skillforge.product-tycoon.arcade.v1'

function loadBest(): BestMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(BEST_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const best: BestMap = {}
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

function saveBest(best: BestMap) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(best))
  } catch {
    // The prototype is fully playable without storage.
  }
}

function starText(stars: number): string {
  if (stars <= 0) return '0 из 3'
  return `${stars} из 3`
}

function StarRow({ stars, label }: { stars: number; label?: string }) {
  return (
    <span className="tycoon-stars" role="img" aria-label={label ?? starText(stars)}>
      {[1, 2, 3].map((value) => (
        <span key={value} className={value <= stars ? 'is-on' : ''} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  )
}

export type ProductTycoonResult = {
  levelId: number
  stars: 0 | 1 | 2 | 3
  score: number
}

type ProductTycoonProps = {
  onResult?: (result: ProductTycoonResult) => void
}

export default function ProductTycoon({ onResult }: ProductTycoonProps = {}) {
  const host = useRef<HTMLDivElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<TycoonScene | null>(null)
  const onResultRef = useRef(onResult)
  const recordedRef = useRef('')
  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [snapshot, setSnapshot] = useState<Snapshot>(() => initialSnapshot(0))
  const [best, setBest] = useState<BestMap>(() => loadBest())
  const [sound, setSound] = useState(true)
  const [portrait, setPortrait] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches,
  )
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  const level = TYCOON_LEVELS[levelIndex] ?? TYCOON_LEVELS[0]
  const ended = snapshot.phase === 'won' || snapshot.phase === 'lost'
  const currentWeekCards = getWeekCards(snapshot.plan, snapshot.week)
  const currentCapacity = capacityUsed(snapshot.plan, snapshot.week, level.deck)
  const currentConflicts = conflictTeamsFor(snapshot.plan, snapshot.week, level.deck)
  const selectedCard = level.deck.find((card) => card.id === snapshot.selectedCardId) ?? null
  const targets = useMemo(
    () => METRIC_KEYS.filter((key) => level.targets[key] !== undefined),
    [level],
  )

  const handleState = useCallback(
    (next: Snapshot) => {
      setSnapshot(next)
      if (next.phase !== 'won' && next.phase !== 'lost') return
      const key = `${levelIndex}-${round}`
      if (recordedRef.current === key) return
      recordedRef.current = key
      if (next.phase === 'won') {
        setBest((current) => {
          const levelKey = String(level.id)
          const previous = current[levelKey] ?? 0
          if (next.stars <= previous) return current
          return { ...current, [levelKey]: next.stars }
        })
      }
      onResultRef.current?.({
        levelId: level.id,
        stars: next.stars as 0 | 1 | 2 | 3,
        score: next.score,
      })
    },
    [level.id, levelIndex, round],
  )

  useEffect(() => {
    onResultRef.current = onResult
  }, [onResult])

  useEffect(() => {
    saveBest(best)
  }, [best])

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
    setSoundEnabled(sound)
  }, [sound])

  useEffect(() => {
    if (!host.current) return
    recordedRef.current = ''
    setSnapshot(initialSnapshot(levelIndex))
    const scene = new TycoonScene(levelIndex, handleState, reducedMotion)
    sceneRef.current = scene
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: portrait ? 420 : 960,
      height: portrait ? 840 : 640,
      backgroundColor: '#122126',
      scene,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      render: { antialias: true, roundPixels: false },
    })
    return () => {
      sceneRef.current = null
      game.destroy(true)
    }
  }, [levelIndex, round, portrait, reducedMotion, handleState])

  useEffect(() => {
    if (ended) resultRef.current?.focus({ preventScroll: false })
  }, [ended])

  function chooseLevel(nextIndex: number) {
    if (nextIndex === levelIndex) return
    setLevelIndex(nextIndex)
    setSnapshot(initialSnapshot(nextIndex))
    setRound((value) => value + 1)
  }

  function restart() {
    setSnapshot(initialSnapshot(levelIndex))
    setRound((value) => value + 1)
  }

  function nextLevel() {
    if (levelIndex < TYCOON_LEVELS.length - 1) {
      setLevelIndex(levelIndex + 1)
      setSnapshot(initialSnapshot(levelIndex + 1))
      setRound((value) => value + 1)
    } else {
      setLevelIndex(0)
      setSnapshot(initialSnapshot(0))
      setRound((value) => value + 1)
    }
  }

  const canRun = snapshot.phase === 'planning' && currentWeekCards.length >= MIN_CARDS_PER_WEEK
  const currentPlacement = selectedCard
    ? canPlaceCard(snapshot.plan, snapshot.week, selectedCard.id, level)
    : false

  return (
    <main className="tycoon-shell">
      <header className="tycoon-head">
        <div className="tycoon-brand">
          <span className="tycoon-mark" aria-hidden="true">
            PT
          </span>
          <span>
            <b>Product Tycoon</b>
            <small>SkillForge · tycoon</small>
          </span>
        </div>

        <nav className="tycoon-levels" aria-label="Уровни">
          {TYCOON_LEVELS.map((item, index) => {
            const stars = best[String(item.id)] ?? 0
            return (
              <button
                key={item.id}
                type="button"
                className={index === levelIndex ? 'is-active' : ''}
                aria-pressed={index === levelIndex}
                aria-label={`Уровень ${index + 1}: ${item.title}. ${stars > 0 ? `${starText(stars)}` : 'не пройден'}.`}
                onClick={() => chooseLevel(index)}
              >
                <span>0{index + 1}</span>
                <small>{item.title}</small>
                {stars > 0 && <b aria-hidden="true">★{stars}</b>}
              </button>
            )
          })}
        </nav>

        <div className="tycoon-hud">
          <span
            className={`tycoon-timer ${snapshot.seconds <= 15 ? 'is-low' : ''}`}
            role="timer"
            aria-label={`Осталось ${snapshot.seconds} секунд`}
          >
            {snapshot.seconds}с
          </span>
          <button
            type="button"
            className="tycoon-sound"
            aria-pressed={sound}
            aria-label={sound ? 'Выключить звук' : 'Включить звук'}
            onClick={() => setSound((value) => !value)}
          >
            <span aria-hidden="true">{sound ? '♪' : '×'}</span>
            <span>{sound ? 'Звук' : 'Тихо'}</span>
          </button>
        </div>
      </header>

      <div className="tycoon-timerbar" aria-hidden="true">
        <span style={{ width: `${Math.max(0, Math.min(100, (snapshot.seconds / LEVEL_SECONDS) * 100))}%` }} />
      </div>

      <section className="tycoon-main">
        <div className="tycoon-stage-wrap">
          <div
            className={`tycoon-stage ${portrait ? 'is-portrait' : 'is-landscape'}`}
            ref={host}
            role="img"
            aria-label={`Product Tycoon. ${level.title}. Неделя ${Math.min(snapshot.week + 1, WEEK_COUNT)} из ${WEEK_COUNT}.`}
          />
        </div>

        <p id="tycoon-help" className="visually-hidden">
          Перетащи две или три карты экспериментов в текущую неделю и нажми «Запустить неделю».
          Карты одной команды в одну неделю дают штраф. Клавиатурный пульт ниже повторяет
          перетаскивание.
        </p>

        <section className="tycoon-console" aria-label="Пульт игры">
          <div className="tycoon-console-top">
            <div className="tycoon-copy">
              <p className="tycoon-brief">{level.brief}</p>
              <div className="tycoon-goal" aria-label="Цель уровня">
                <span className="tycoon-goal-label">Цель</span>
                {targets.map((key) => (
                  <span key={key} className={`tycoon-chip tone-${key}`}>
                    <i style={{ background: METRIC_META[key].color }} aria-hidden="true" />
                    {METRIC_META[key].symbol} ≥ {level.targets[key]}
                  </span>
                ))}
                <span className="tycoon-chip is-quiet">T &lt; {level.trustFloor} — провал</span>
              </div>
              <p
                className={`tycoon-message tone-${snapshot.messageTone}`}
                aria-live={ended ? 'off' : 'polite'}
              >
                {snapshot.message}
              </p>
            </div>

            <div className="tycoon-actions">
              {ended ? (
                <div
                  className={`tycoon-result ${snapshot.phase === 'won' ? 'is-win' : 'is-loss'}`}
                  role="status"
                  ref={resultRef}
                  tabIndex={-1}
                >
                  <div className="tycoon-result-head">
                    <StarRow stars={snapshot.stars} />
                    <strong>{snapshot.phase === 'won' ? 'Цель взята' : 'Не собралось'}</strong>
                  </div>
                  <p>{snapshot.reason}</p>
                  <div className="tycoon-result-buttons">
                    {snapshot.phase === 'won' ? (
                      <button type="button" className="tycoon-primary" onClick={nextLevel}>
                        {levelIndex < TYCOON_LEVELS.length - 1 ? 'Следующий уровень' : 'Начать заново'}
                      </button>
                    ) : (
                      <button type="button" className="tycoon-primary" onClick={restart}>
                        Ещё раз
                      </button>
                    )}
                    {snapshot.phase === 'won' && (
                      <button type="button" className="tycoon-secondary" onClick={restart}>
                        Ещё раз
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="tycoon-primary tycoon-run"
                    onClick={() => sceneRef.current?.runWeek()}
                    disabled={!canRun}
                  >
                    {snapshot.phase === 'running' ? 'Неделя идёт…' : 'Запустить неделю'}
                  </button>
                  <span className="tycoon-run-note">
                    {snapshot.phase === 'running'
                      ? 'Смотрим последствия.'
                      : currentWeekCards.length < MIN_CARDS_PER_WEEK
                        ? `Нужно ещё карт: ${MIN_CARDS_PER_WEEK - currentWeekCards.length}`
                        : currentConflicts.length > 0
                          ? 'Есть конфликт команд'
                          : 'Можно запускать'}
                  </span>
                </>
              )}
            </div>
          </div>

          <details className="tycoon-keyboard">
            <summary>
              <span>Клавиатурный пульт</span>
              <small>{snapshot.phase === 'planning' ? 'выбрать и поставить карту' : 'ход недели'}</small>
            </summary>
            <div className="tycoon-keyboard-body">
              <div className="tycoon-keyboard-cards" role="group" aria-label="Эксперименты">
                {level.deck.map((card) => {
                  const used = snapshot.usedCardIds.includes(card.id)
                  const placeable = canPlaceCard(snapshot.plan, snapshot.week, card.id, level)
                  const disabled = snapshot.phase !== 'planning' || used || !placeable
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`tycoon-card-option team-${card.team} ${
                        snapshot.selectedCardId === card.id ? 'is-selected' : ''
                      } ${used ? 'is-used' : ''}`}
                      aria-pressed={snapshot.selectedCardId === card.id}
                      disabled={disabled}
                      onClick={() => sceneRef.current?.selectCard(card.id)}
                    >
                      <span className="tycoon-card-option-head">
                        <b>{card.name}</b>
                        <span>{card.cost}⚡</span>
                      </span>
                      <span className="tycoon-card-option-meta">
                        {TEAM_META[card.team].short} · {used ? 'сыграна' : placeable ? 'можно взять' : 'нет мощности'}
                      </span>
                      <span className="tycoon-card-effects">
                        {METRIC_KEYS.map((key) => {
                          const delta = card.effects[key]
                          if (delta === undefined) return null
                          return (
                            <span key={key} className={delta > 0 ? 'is-up' : 'is-down'}>
                              {delta > 0 ? '+' : '−'}
                              {Math.abs(delta)} {METRIC_META[key].symbol}
                            </span>
                          )
                        })}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="tycoon-weekledger">
                <div className="tycoon-weekhead">
                  <strong>Неделя {Math.min(snapshot.week + 1, WEEK_COUNT)}</strong>
                  <span>
                    {currentCapacity}/{CAPACITY_PER_WEEK} мощности
                  </span>
                </div>
                <div className="tycoon-placed">
                  {currentWeekCards.length === 0 && <span className="tycoon-empty">Пусто.</span>}
                  {currentWeekCards.map((id) => {
                    const card = level.deck.find((item) => item.id === id)
                    if (!card) return null
                    return (
                      <button
                        key={id}
                        type="button"
                        className="tycoon-placed-card"
                        disabled={snapshot.phase !== 'planning'}
                        onClick={() => sceneRef.current?.removeCard(id)}
                        aria-label={`Убрать ${card.name} из недели`}
                      >
                        <span>{card.name}</span>
                        <b aria-hidden="true">×</b>
                      </button>
                    )
                  })}
                </div>
                {currentConflicts.length > 0 && (
                  <p className="tycoon-warn">
                    Одна команда дважды: эффект −25%, доверие −{CONFLICT_TRUST_PENALTY}.
                  </p>
                )}
                <div className="tycoon-keyboard-actions">
                  <button
                    type="button"
                    className="tycoon-secondary"
                    disabled={!selectedCard || !currentPlacement || snapshot.phase !== 'planning'}
                    onClick={() => sceneRef.current?.placeCard(snapshot.selectedCardId ?? '')}
                  >
                    Поставить{selectedCard ? `: ${selectedCard.name}` : ''}
                  </button>
                  <span aria-live="polite" className="tycoon-selected">
                    {selectedCard ? `Выбрано: ${selectedCard.name}` : 'Карта не выбрана'}
                  </span>
                </div>
              </div>
            </div>
          </details>
        </section>
      </section>

      <footer className="tycoon-foot">
        <span>3 недели · 3 эксперимента максимум · локальный прогресс</span>
        <span>Без таблиц. Только офис, карты и цифры.</span>
      </footer>
    </main>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import Phaser from 'phaser'
import {
  CHAPTERS,
  LEVELS,
  MAX_STARS,
  TOTAL_LEVELS,
  chapterTwist,
  clearJoinKey,
  emptyPipeline,
  evaluateQuery,
  findFilter,
  findKey,
  findTable,
  isBossLevel,
  nextSlot,
  placeCard as placePipelineCard,
  removeFilter as removePipelineFilter,
  removeJoin as removePipelineJoin,
  scoreLevel,
  starsFor,
  undoStep,
} from './data-query-model'
import type {
  BaseFlow,
  DockCard,
  DockCardKind,
  EvidenceRow,
  Pipeline,
  QueryLevel,
  QueryTwist,
  QueryVerdict,
  SlotView,
} from './data-query-model'
import {
  applyDqImport,
  downloadDqProgress,
  getDqChapterStars,
  getDqCompletedCount,
  getDqLevelView,
  getDqNextLevel,
  getDqTotalBestScore,
  getDqTotalStars,
  loadDqProgress,
  parseDqProgress,
  recordDqResult,
  resetDqProgress,
  saveDqProgress,
} from './data-query-progress'
import type { DqProgress } from './data-query-progress'
import './data-query.css'

const MONO = "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace"
const SANS = "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"

const COLORS = {
  bg: 0x0b141a,
  panel: 0x0e1b22,
  panelAlt: 0x122028,
  cream: 0xf4efe3,
  muted: 0x7f9691,
  line: 0x273b42,
  teal: 0x7fc4b2,
  gold: 0xe8b86a,
  coral: 0xe07a5f,
  ink: 0x071014,
}

type DqPhase = 'planning' | 'running' | 'won' | 'failed' | 'lost'

type DqSnapshot = {
  level: number
  phase: DqPhase
  seconds: number
  attempts: number
  pipeline: Pipeline
  slot: SlotView
  verdict: QueryVerdict | null
  levelScore: number
  levelStars: number
  failReason: 'time' | null
}

type SceneCallbacks = {
  onState: (snapshot: DqSnapshot) => void
  onNext: () => void
  onRetry: () => void
  reducedMotion: boolean
}

type Rect = { x: number; y: number; w: number; h: number }
type Point = { x: number; y: number }
type OverlayKind = 'won' | 'failed' | 'lost'

type Layout = {
  portrait: boolean
  width: number
  height: number
  from: Rect
  joinTables: Rect[]
  joinKeys: Rect[]
  filters: Rect[]
  tray: Rect
  dock: Rect
  dockTitle: Point
  trayRowH: number
  maxTrayRows: number
  pipeY: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function centerOf(rect: Rect): Point {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
}

function inside(rect: Rect, x: number, y: number, pad = 0): boolean {
  return (
    x >= rect.x - pad &&
    x <= rect.x + rect.w + pad &&
    y >= rect.y - pad &&
    y <= rect.y + rect.h + pad
  )
}

function ellipsis(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function twistGlyph(twist: QueryTwist): string {
  if (twist === 'fanout') return '×2'
  if (twist === 'coldkey') return '∅'
  return '⛓'
}

function buildLayout(portrait: boolean, maxJoins: number, maxFilters: number): Layout {
  if (portrait) {
    const stackTop = 136
    const stackBottom = 420
    const compactJoin = maxJoins >= 3
    const compactFilter = maxFilters >= 3
    const joinHeight = compactJoin ? 48 : compactFilter ? 62 : 72
    const keyHeight = compactJoin ? 38 : compactFilter ? 46 : 54
    const joinGap = compactJoin ? 54 : compactFilter ? 76 : 88
    const filterHeight = compactFilter ? 34 : 44
    const filterGap = compactFilter ? 40 : 52
    const joinSpan = maxJoins > 0 ? (maxJoins - 1) * joinGap + joinHeight : 0
    const filterSpan = maxFilters > 0 ? (maxFilters - 1) * filterGap + filterHeight : 0
    const middleGap = maxJoins > 0 && maxFilters > 0 ? 8 : 0
    const total = joinSpan + middleGap + filterSpan
    const slack = Math.max(0, stackBottom - stackTop - total)
    const start = stackTop + Math.min(16, slack / 4)
    const filterStart = start + joinSpan + middleGap
    return {
      portrait: true,
      width: 400,
      height: 760,
      from: { x: 16, y: 76, w: 368, h: 56 },
      joinTables: Array.from({ length: maxJoins }, (_, index) => ({
        x: 16,
        y: start + index * joinGap,
        w: 148,
        h: joinHeight,
      })),
      joinKeys: Array.from({ length: maxJoins }, (_, index) => ({
        x: 172,
        y: start + index * joinGap + 8,
        w: 212,
        h: keyHeight,
      })),
      filters: Array.from({ length: maxFilters }, (_, index) => ({
        x: 16,
        y: filterStart + index * filterGap,
        w: 368,
        h: filterHeight,
      })),
      tray: { x: 16, y: 424, w: 368, h: 168 },
      dock: { x: 16, y: 610, w: 368, h: 138 },
      dockTitle: { x: 16, y: 600 },
      trayRowH: 20,
      maxTrayRows: 5,
      pipeY: 128,
    }
  }

  return {
    portrait: false,
    width: 960,
    height: 680,
    from: { x: 24, y: 240, w: 142, h: 112 },
    joinTables: Array.from({ length: maxJoins }, (_, index) => ({
      x: 186,
      y: maxJoins === 1 ? 248 : 188 + index * 120,
      w: 116,
      h: 76,
    })),
    joinKeys: Array.from({ length: maxJoins }, (_, index) => ({
      x: 310,
      y: (maxJoins === 1 ? 248 : 188 + index * 120) + 12,
      w: 148,
      h: 52,
    })),
    filters: Array.from({ length: maxFilters }, (_, index) => ({
      x: 474,
      y: maxFilters === 1 ? 274 : 269 + index * 62,
      w: 206,
      h: 52,
    })),
    tray: { x: 700, y: 100, w: 236, h: 460 },
    dock: { x: 24, y: 588, w: 912, h: 80 },
    dockTitle: { x: 24, y: 572 },
    trayRowH: 38,
    maxTrayRows: 8,
    pipeY: 430,
  }
}

function snapshotFor(levelIndex: number): DqSnapshot {
  const index = clamp(Math.round(levelIndex), 0, LEVELS.length - 1)
  const level = LEVELS[index]
  const pipeline = emptyPipeline()
  return {
    level: index,
    phase: 'planning',
    seconds: level.seconds,
    attempts: 0,
    pipeline,
    slot: nextSlot(level, pipeline),
    verdict: null,
    levelScore: 0,
    levelStars: 0,
    failReason: null,
  }
}

class DataQueryScene extends Phaser.Scene {
  private readonly levelIndex: number
  private readonly portrait: boolean
  private readonly callbacks: SceneCallbacks
  private readonly reducedMotion: boolean

  private level: QueryLevel = LEVELS[0]
  private layout!: Layout
  private pipeline: Pipeline = emptyPipeline()
  private phase: DqPhase = 'planning'
  private timeLeftMs = 60_000
  private attempts = 0
  private verdict: QueryVerdict | null = null
  private pendingRows: EvidenceRow[] | null = null
  private landed = new Set<number>()
  private rowQueues = new Map<number, number[]>()
  private levelScore = 0
  private levelStars = 0
  private failReason: 'time' | null = null
  private lastSecond = 60
  private runStartedAt = 0
  private alive = true
  private muted = false
  private audio: AudioContext | null = null
  private overlay: Phaser.GameObjects.Container | null = null
  private overlayReadyAt = 0
  private dragMoved = false

  private chrome!: Phaser.GameObjects.Graphics
  private dropGlow!: Phaser.GameObjects.Graphics
  private fromLayer!: Phaser.GameObjects.Container
  private joinLayer!: Phaser.GameObjects.Container
  private filterLayer!: Phaser.GameObjects.Container
  private trayLayer!: Phaser.GameObjects.Container
  private dockLayer!: Phaser.GameObjects.Container
  private fxLayer!: Phaser.GameObjects.Container

  private caseText!: Phaser.GameObjects.Text
  private timerText!: Phaser.GameObjects.Text
  private timerFill!: Phaser.GameObjects.Rectangle
  private trayCount!: Phaser.GameObjects.Text
  private dockTitle!: Phaser.GameObjects.Text

  constructor(levelIndex: number, portrait: boolean, callbacks: SceneCallbacks) {
    super('data-query')
    this.levelIndex = clamp(Math.round(levelIndex), 0, LEVELS.length - 1)
    this.portrait = portrait
    this.callbacks = callbacks
    this.reducedMotion = callbacks.reducedMotion
  }

  create() {
    this.alive = true
    this.level = LEVELS[this.levelIndex]
    this.layout = buildLayout(this.portrait, this.level.maxJoins, this.level.maxFilters)
    this.pipeline = emptyPipeline()
    this.phase = 'planning'
    this.timeLeftMs = this.level.seconds * 1000
    this.lastSecond = this.level.seconds
    this.attempts = 0
    this.verdict = null
    this.pendingRows = null
    this.landed.clear()
    this.levelScore = 0
    this.levelStars = 0
    this.failReason = null
    this.overlay = null

    this.cameras.main.setBackgroundColor(COLORS.bg)
    this.chrome = this.add.graphics().setDepth(0)
    this.dropGlow = this.add.graphics().setDepth(4)
    this.fromLayer = this.add.container(0, 0).setDepth(2)
    this.joinLayer = this.add.container(0, 0).setDepth(2)
    this.filterLayer = this.add.container(0, 0).setDepth(2)
    this.trayLayer = this.add.container(0, 0).setDepth(2)
    this.dockLayer = this.add.container(0, 0).setDepth(3)
    this.fxLayer = this.add.container(0, 0).setDepth(6)

    this.drawChrome()
    this.buildHud()
    this.bindInput()
    this.renderAll()
    this.report()
  }

  update(_time: number, delta: number) {
    if (this.phase !== 'planning' || !this.alive) return
    this.timeLeftMs = Math.max(0, this.timeLeftMs - Math.min(delta, 100))
    this.updateTimerBar()
    if (this.timeLeftMs <= 0) {
      this.timeOut()
      return
    }
    const second = Math.ceil(this.timeLeftMs / 1000)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      this.updateHud()
      this.report()
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
  }

  /* ------------------------------------------------------------- public API */

  placeCard(kind: DockCardKind, id: string) {
    if (this.phase !== 'planning' || !this.alive) return
    const next = placePipelineCard(this.level, this.pipeline, kind, id)
    if (!next) {
      this.playWrong()
      return
    }
    this.pipeline = next
    this.resetBoardState()
    this.playPlace()
    this.renderAll()
    this.report()
  }

  undo() {
    if (this.phase !== 'planning' || !this.alive) return
    if (this.pipeline.joins.length === 0 && this.pipeline.filters.length === 0) return
    this.pipeline = undoStep(this.level, this.pipeline)
    this.resetBoardState()
    this.playPick()
    this.renderAll()
    this.report()
  }

  clear() {
    if (this.phase !== 'planning' || !this.alive) return
    this.pipeline = emptyPipeline()
    this.resetBoardState()
    this.playPick()
    this.renderAll()
    this.report()
  }

  removeJoin(index: number) {
    if (this.phase !== 'planning' || !this.alive) return
    this.pipeline = removePipelineJoin(this.level, this.pipeline, index)
    this.resetBoardState()
    this.renderAll()
    this.report()
  }

  removeFilter(id: string) {
    if (this.phase !== 'planning' || !this.alive) return
    this.pipeline = removePipelineFilter(this.pipeline, id)
    this.resetBoardState()
    this.renderAll()
    this.report()
  }

  removeKey(index: number) {
    if (this.phase !== 'planning' || !this.alive) return
    this.pipeline = clearJoinKey(this.pipeline, index)
    this.resetBoardState()
    this.renderAll()
    this.report()
  }

  run() {
    if (this.phase !== 'planning' || !this.alive) return
    this.overlay?.destroy(true)
    this.overlay = null
    this.phase = 'running'
    this.attempts += 1
    this.runStartedAt = performance.now()
    this.verdict = null
    this.pendingRows = null
    this.landed.clear()
    this.failReason = null
    this.renderAll()
    this.updateHud()
    this.report()
    this.playStart()

    const verdict = evaluateQuery(this.level, this.pipeline)
    this.pendingRows = verdict.rows
    this.rowQueues.clear()
    verdict.rows.forEach((row, index) => {
      const queue = this.rowQueues.get(row.baseId) ?? []
      queue.push(index)
      this.rowQueues.set(row.baseId, queue)
    })

    if (this.reducedMotion) {
      this.time.delayedCall(260, () => this.finishRun(verdict))
      return
    }
    void this.playRun(verdict)
  }

  retryQuery() {
    if (this.phase !== 'failed' || !this.alive) return
    this.overlay?.destroy(true)
    this.overlay = null
    this.pipeline = emptyPipeline()
    this.phase = 'planning'
    this.verdict = null
    this.pendingRows = null
    this.landed.clear()
    this.failReason = null
    this.playPick()
    this.renderAll()
    this.report()
  }

  /* ------------------------------------------------------------------ setup */

  private bindInput() {
    this.input.dragDistanceThreshold = 8
    this.input.keyboard?.on('keydown', this.onKeyDown, this)
    this.events.once('shutdown', this.onShutdown, this)
    this.events.once('destroy', this.onDestroy, this)
  }

  private onShutdown() {
    this.alive = false
    this.input.keyboard?.off('keydown', this.onKeyDown, this)
    this.tweens.killAll()
  }

  private onDestroy() {
    this.audio?.close()
    this.audio = null
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null
    if (target) {
      const tag = target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return
      }
      if ((event.key === 'Enter' || event.key === ' ') && (tag === 'BUTTON' || tag === 'SUMMARY')) {
        return
      }
    }
    if (event.repeat) return

    if (/^[1-4]$/.test(event.key) && this.phase === 'planning') {
      const slot = nextSlot(this.level, this.pipeline)
      const card = slot.cards[Number(event.key) - 1]
      if (card) {
        event.preventDefault()
        this.placeCard(card.kind, card.id)
      }
      return
    }

    if (event.key === 'Backspace') {
      event.preventDefault()
      this.undo()
      return
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (this.phase === 'planning') this.run()
      else this.advanceOverlay()
      return
    }

    if (event.key === 'r' || event.key === 'R') {
      if (this.phase === 'planning') this.clear()
      else if (this.phase === 'failed') this.retryQuery()
      else if (this.phase === 'lost') this.callbacks.onRetry()
      return
    }

    if ((event.key === 'c' || event.key === 'C') && this.phase === 'planning') {
      this.clear()
    }
  }

  private schedule(action: () => void) {
    if (!this.alive) return
    this.time.delayedCall(0, action)
  }

  private resetBoardState() {
    this.verdict = null
    this.pendingRows = null
    this.landed.clear()
  }

  /* ----------------------------------------------------------------- visuals */

  private drawChrome() {
    const { width, height, from, joinTables, filters, tray, dock, pipeY } = this.layout
    const g = this.chrome
    g.clear()

    g.fillStyle(COLORS.bg, 1)
    g.fillRect(0, 0, width, height)

    for (let x = 12; x < width; x += 28) {
      for (let y = 10; y < height; y += 28) {
        g.fillStyle(COLORS.teal, 0.045)
        g.fillCircle(x, y, 1)
      }
    }

    g.lineStyle(1, COLORS.line, 0.9)
    g.lineBetween(16, this.portrait ? 62 : 84, width - 16, this.portrait ? 62 : 84)

    g.fillStyle(COLORS.panel, 0.5)
    g.fillRoundedRect(12, this.portrait ? 72 : 94, width - 24, this.portrait ? height - 84 : 478, 14)

    g.lineStyle(2, COLORS.line, 0.55)
    if (this.portrait) {
      g.lineBetween(width / 2, 148, width / 2, tray.y - 8)
      g.fillStyle(COLORS.teal, 0.2)
      g.fillCircle(width / 2, 148, 3)
    } else {
      g.lineBetween(from.x + from.w, pipeY, tray.x, pipeY)
      g.lineBetween(from.x + from.w, centerOf(from).y, from.x + from.w, pipeY)
      joinTables.forEach((rect) => {
        g.lineStyle(1, COLORS.line, 0.5)
        g.lineBetween(centerOf(rect).x, pipeY, centerOf(rect).x, centerOf(rect).y)
      })
      filters.forEach((rect) => {
        g.lineStyle(1, COLORS.line, 0.5)
        g.lineBetween(centerOf(rect).x, pipeY, centerOf(rect).x, centerOf(rect).y)
      })
      g.fillStyle(COLORS.teal, 0.22)
      g.fillCircle(from.x + from.w, pipeY, 3)
      g.fillCircle(tray.x, pipeY, 3)
    }

    g.fillStyle(COLORS.panelAlt, 0.96)
    g.fillRoundedRect(tray.x, tray.y, tray.w, tray.h, 14)
    g.lineStyle(1, COLORS.line, 1)
    g.strokeRoundedRect(tray.x, tray.y, tray.w, tray.h, 14)
    g.fillStyle(COLORS.gold, 0.55)
    g.fillRoundedRect(tray.x, tray.y + 12, 3, 22, 1.5)

    g.fillStyle(COLORS.panel, 0.78)
    g.fillRoundedRect(dock.x, dock.y, dock.w, dock.h, 12)
    g.lineStyle(1, COLORS.line, 0.85)
    g.strokeRoundedRect(dock.x, dock.y, dock.w, dock.h, 12)

    const labelStyle = {
      fontFamily: MONO,
      fontSize: this.portrait ? '8px' : '9px',
      color: '#728883',
    }
    if (this.portrait) {
      this.add.text(from.x, 64, 'FROM', labelStyle)
    } else {
      const labelY = 92
      this.add.text(from.x, labelY, 'FROM', labelStyle)
      this.add.text(joinTables[0]?.x ?? 186, labelY, 'JOIN', labelStyle)
      this.add.text(filters[0]?.x ?? 474, labelY, 'WHERE', labelStyle)
      this.add.text(tray.x, labelY, 'EVIDENCE', labelStyle)
    }
  }

  private buildHud() {
    const { width, tray, dockTitle } = this.layout
    this.caseText = this.add.text(
      this.portrait ? 16 : 24,
      this.portrait ? 8 : 12,
      `${this.level.caseLabel} ${twistGlyph(chapterTwist(this.level.chapter))} / ${TOTAL_LEVELS}`,
      { fontFamily: MONO, fontSize: '11px', color: '#9fb0ad' },
    )
    this.add.text(
      this.portrait ? 16 : 24,
      this.portrait ? 26 : 34,
      this.level.title,
      {
        fontFamily: MONO,
        fontSize: this.portrait ? '9px' : '10px',
        color: '#8fa39e',
        letterSpacing: 1,
      },
    )
    this.timerText = this.add
      .text(width - (this.portrait ? 16 : 24), this.portrait ? 4 : 6, '1:00', {
        fontFamily: MONO,
        fontSize: this.portrait ? '26px' : '30px',
        color: '#f4efe3',
      })
      .setOrigin(1, 0)

    const barY = this.portrait ? 60 : 78
    this.add
      .rectangle(this.portrait ? 16 : 24, barY, width - (this.portrait ? 32 : 48), 3, 0x22343c, 1)
      .setOrigin(0, 0.5)
    this.timerFill = this.add
      .rectangle(this.portrait ? 16 : 24, barY, width - (this.portrait ? 32 : 48), 3, COLORS.teal, 0.95)
      .setOrigin(0, 0.5)

    this.add.text(tray.x + 14, tray.y + 12, 'RESULT', {
      fontFamily: MONO,
      fontSize: '9px',
      color: '#8fa39e',
    })
    this.trayCount = this.add
      .text(tray.x + tray.w - 12, tray.y + 12, `0 / ${this.level.target.length}`, {
        fontFamily: MONO,
        fontSize: '10px',
        color: '#7f9691',
      })
      .setOrigin(1, 0)

    this.dockTitle = this.add.text(dockTitle.x, dockTitle.y, '', {
      fontFamily: MONO,
      fontSize: '9px',
      color: '#8fa39e',
    })

    this.updateHud()
  }

  private updateHud() {
    const seconds = Math.ceil(this.timeLeftMs / 1000)
    this.timerText.setText(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`)
    this.timerText.setColor(seconds <= 10 ? '#e07a5f' : '#f4efe3')
    this.updateTimerBar()
    this.caseText.setText(
      `${this.level.caseLabel} ${twistGlyph(chapterTwist(this.level.chapter))} / ${TOTAL_LEVELS}`,
    )
  }

  private updateTimerBar() {
    const ratio = clamp(this.timeLeftMs / (this.level.seconds * 1000), 0, 1)
    this.timerFill.setScale(ratio, 1)
    this.timerFill.setFillStyle(ratio <= 1 / 6 ? COLORS.coral : COLORS.teal, 0.95)
  }

  private renderAll() {
    if (!this.alive) return
    this.fromLayer.removeAll(true)
    this.joinLayer.removeAll(true)
    this.filterLayer.removeAll(true)
    this.trayLayer.removeAll(true)
    this.dockLayer.removeAll(true)
    this.renderFrom()
    this.renderJoins()
    this.renderFilters()
    this.renderTray()
    this.renderDock()
    this.updateHud()
  }

  private renderFrom() {
    const table = findTable(this.level, this.level.fromTable)
    if (!table) return
    const rect = this.layout.from
    const g = this.add.graphics()
    g.fillStyle(COLORS.panelAlt, 0.98)
    g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 12)
    g.lineStyle(1, table.accent, 0.55)
    g.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 12)
    g.fillStyle(table.accent, 0.9)
    g.fillRoundedRect(rect.x + 1, rect.y + 10, 3, rect.h - 20, 1.5)
    this.fromLayer.add(g)

    this.fromLayer.add(
      this.add.text(rect.x + 14, rect.y + 12, table.label, {
        fontFamily: MONO,
        fontSize: this.portrait ? '13px' : '14px',
        color: '#f4efe3',
      }),
    )
    this.fromLayer.add(
      this.add.text(rect.x + 14, rect.y + 34, `${table.rows.length}`, {
        fontFamily: MONO,
        fontSize: '9px',
        color: '#8fa39e',
      }),
    )
    const baseTag = this.add
      .text(rect.x + rect.w - 12, rect.y + 12, 'BASE', {
        fontFamily: MONO,
        fontSize: '7px',
        color: '#7f9691',
      })
      .setOrigin(1, 0)
    this.fromLayer.add(baseTag)

    const tickY = rect.y + rect.h - (this.portrait ? 18 : 24)
    for (let index = 0; index < 4; index += 1) {
      g.fillStyle(COLORS.cream, 0.16 - index * 0.02)
      g.fillRoundedRect(
        rect.x + 14,
        tickY + index * 4,
        (rect.w - 30) * (1 - index * 0.18),
        1.5,
        0.75,
      )
    }
  }

  private renderJoins() {
    const slot = nextSlot(this.level, this.pipeline)
    for (let index = 0; index < this.level.maxJoins; index += 1) {
      const tableRect = this.layout.joinTables[index]
      const keyRect = this.layout.joinKeys[index]
      if (!tableRect || !keyRect) continue
      const join = this.pipeline.joins[index]
      const table = join ? findTable(this.level, join.table) : null
      const key = join && join.keyId ? findKey(this.level, join.keyId) : null
      const activeTable = slot.stage === 'join-table' && slot.joinIndex === index
      const activeKey = slot.stage === 'join-key' && slot.joinIndex === index

      const g = this.add.graphics()
      this.joinLayer.add(g)
      this.drawSlotFrame(g, tableRect, activeTable, table?.accent ?? COLORS.teal, !table)
      this.drawSlotFrame(g, keyRect, activeKey, COLORS.gold, !key)

      if (table && join) {
        this.drawTableCard(tableRect, table.label, `${table.rows.length} rows`, table.accent, () =>
          this.removeJoin(index),
        )
        g.lineStyle(1, table.accent, 0.5)
        g.lineBetween(tableRect.x + tableRect.w, centerOf(tableRect).y, keyRect.x, centerOf(tableRect).y)
        g.fillStyle(table.accent, 0.7)
        g.fillCircle(tableRect.x + tableRect.w, centerOf(tableRect).y, 2)
        g.fillCircle(keyRect.x, centerOf(tableRect).y, 2)
      } else {
        this.joinLayer.add(
          this.add
            .text(centerOf(tableRect).x, centerOf(tableRect).y - 6, '+ TABLE', {
              fontFamily: MONO,
              fontSize: '10px',
              color: activeTable ? '#e8b86a' : '#667b77',
            })
            .setOrigin(0.5),
        )
        this.joinLayer.add(
          this.add
            .text(centerOf(tableRect).x, centerOf(tableRect).y + 12, '', {
              fontFamily: MONO,
              fontSize: '7px',
              color: '#526662',
            })
            .setOrigin(0.5),
        )
      }

      if (key && join) {
        this.drawKeyCard(keyRect, key.left, key.right, () => this.removeKey(index))
      } else {
        this.joinLayer.add(
          this.add
            .text(centerOf(keyRect).x, centerOf(keyRect).y - 7, '+ KEY', {
              fontFamily: MONO,
              fontSize: '9px',
              color: activeKey ? '#e8b86a' : '#667b77',
            })
            .setOrigin(0.5),
        )
        this.joinLayer.add(
          this.add
            .text(centerOf(keyRect).x, centerOf(keyRect).y + 9, '=', {
              fontFamily: MONO,
              fontSize: '7px',
              color: '#526662',
            })
            .setOrigin(0.5),
        )
      }
    }
  }

  private renderFilters() {
    const slot = nextSlot(this.level, this.pipeline)
    for (let index = 0; index < this.level.maxFilters; index += 1) {
      const rect = this.layout.filters[index]
      if (!rect) continue
      const filter = this.pipeline.filters[index]
      const definition = filter ? findFilter(this.level, filter) : null
      const active = slot.stage === 'filter' && slot.filterIndex === index
      const g = this.add.graphics()
      this.filterLayer.add(g)
      this.drawSlotFrame(g, rect, active, COLORS.teal, !definition)

      if (definition) {
        this.drawFilterCard(rect, definition.table, definition.column, definition.value, () =>
          this.removeFilter(definition.id),
        )
      } else {
        this.filterLayer.add(
          this.add
            .text(centerOf(rect).x, centerOf(rect).y - 6, '+ FILTER', {
              fontFamily: MONO,
              fontSize: '10px',
              color: active ? '#7fc4b2' : '#667b77',
            })
            .setOrigin(0.5),
        )
        this.filterLayer.add(
          this.add
            .text(centerOf(rect).x, centerOf(rect).y + 11, '', {
              fontFamily: MONO,
              fontSize: '7px',
              color: '#526662',
            })
            .setOrigin(0.5),
        )
      }
    }
  }

  private renderTray() {
    const targetCount = this.level.target.length
    const rows = this.pendingRows ?? this.verdict?.rows ?? []
    const shown = this.phase === 'running' ? this.landed.size : rows.length
    this.trayCount.setText(`${shown} / ${targetCount}`)
    const trayAccent = this.verdict?.ok
      ? COLORS.teal
      : this.verdict
        ? COLORS.coral
        : '#7f9691'
    this.trayCount.setColor(typeof trayAccent === 'number' ? `#${trayAccent.toString(16).padStart(6, '0')}` : trayAccent)

    if (rows.length === 0) {
      const ghosts = Math.min(targetCount, this.layout.maxTrayRows)
      for (let index = 0; index < ghosts; index += 1) {
        const rect = this.trayRowRect(index)
        if (!rect) break
        const g = this.add.graphics()
        g.fillStyle(COLORS.cream, 0.025)
        g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 7)
        g.lineStyle(1, COLORS.line, 0.65)
        g.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 7)
        this.trayLayer.add(g)
        this.trayLayer.add(
          this.add
            .text(rect.x + 10, rect.y + rect.h / 2, '?', {
              fontFamily: MONO,
              fontSize: '10px',
              color: '#41534f',
            })
            .setOrigin(0, 0.5),
        )
      }
      return
    }

    rows.forEach((row) => {
      if (this.phase === 'running' && !this.landed.has(row.index)) return
      const rect = this.trayRowRect(row.index)
      if (!rect) return
      this.drawEvidenceRow(rect, row)
    })

    if (rows.length > this.layout.maxTrayRows) {
      this.trayLayer.add(
        this.add
          .text(
            this.layout.tray.x + this.layout.tray.w - 12,
            this.layout.tray.y + this.layout.tray.h - 14,
            `+${rows.length - this.layout.maxTrayRows} more`,
            { fontFamily: MONO, fontSize: '8px', color: '#8fa39e' },
          )
          .setOrigin(1, 1),
      )
    }
  }

  private trayRowRect(index: number): Rect | null {
    if (index < 0 || index >= this.layout.maxTrayRows) return null
    const tray = this.layout.tray
    return {
      x: tray.x + 10,
      y: tray.y + 42 + index * (this.layout.trayRowH + 6),
      w: tray.w - 20,
      h: this.layout.trayRowH,
    }
  }

  private drawEvidenceRow(rect: Rect, row: EvidenceRow) {
    const g = this.add.graphics()
    g.fillStyle(row.duplicate ? 0x2a1c19 : 0x18262d, 0.98)
    g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 7)
    g.lineStyle(1, row.duplicate ? COLORS.coral : COLORS.line, row.duplicate ? 0.9 : 0.9)
    g.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 7)
    g.fillStyle(row.duplicate ? COLORS.coral : COLORS.teal, 0.75)
    g.fillRoundedRect(rect.x + 1, rect.y + 5, 2.5, rect.h - 10, 1.25)
    this.trayLayer.add(g)

    const idText = this.add
      .text(rect.x + 9, rect.y + rect.h / 2, `#${row.baseId}`, {
        fontFamily: MONO,
        fontSize: this.portrait ? '9px' : '10px',
        color: row.duplicate ? '#e07a5f' : '#f4efe3',
      })
      .setOrigin(0, 0.5)
    this.trayLayer.add(idText)

    const value = row.values.map((entry) => entry ?? '???').join(' · ')
    const max = this.portrait ? 42 : 27
    this.trayLayer.add(
      this.add
        .text(rect.x + (this.portrait ? 40 : 44), rect.y + rect.h / 2, ellipsis(value, max), {
          fontFamily: MONO,
          fontSize: this.portrait ? '8px' : '8.5px',
          color: row.duplicate ? '#e6b3a6' : '#b9c7c2',
        })
        .setOrigin(0, 0.5),
    )

    if (row.duplicate) {
      this.trayLayer.add(
        this.add
          .text(rect.x + rect.w - 8, rect.y + rect.h / 2, '×2', {
            fontFamily: MONO,
            fontSize: '8px',
            color: '#e07a5f',
          })
          .setOrigin(1, 0.5),
      )
    }
  }

  private renderDock() {
    const slot = nextSlot(this.level, this.pipeline)
    const title =
      this.phase === 'planning'
        ? slot.title.split('·')[0].trim()
        : this.phase === 'running'
          ? 'FLIGHT'
          : this.phase === 'won'
            ? '✓'
            : this.phase === 'failed'
              ? '✕'
              : 'TIME'
    this.dockTitle.setText(title.toUpperCase())

    if (this.phase !== 'planning' || slot.cards.length === 0) {
      const message =
        this.phase === 'planning'
          ? '▶'
          : this.phase === 'running'
            ? '…'
            : this.phase === 'won'
              ? '✓'
              : this.phase === 'failed'
                ? '✕'
                : 'TIME'
      this.dockLayer.add(
        this.add
          .text(centerOf(this.layout.dock).x, centerOf(this.layout.dock).y, message, {
            fontFamily: MONO,
            fontSize: this.portrait ? '9px' : '10px',
            color: '#8fa39e',
          })
          .setOrigin(0.5),
      )
      return
    }

    const cards = slot.cards.slice(0, 4)
    const gap = 10
    const perRow = this.portrait ? (cards.length > 2 ? 2 : cards.length) : cards.length
    const rowCount = Math.ceil(cards.length / perRow)
    const available = (this.layout.dock.w - gap * (perRow - 1)) / perRow
    const cardW = Math.min(300, available)
    const cardH = rowCount > 1 ? 52 : this.portrait ? 58 : 56
    const rowWidth = cardW * perRow + gap * (perRow - 1)
    const startX = this.layout.dock.x + (this.layout.dock.w - rowWidth) / 2
    const stackH = rowCount * cardH + (rowCount - 1) * 8
    const startY = this.layout.dock.y + (this.layout.dock.h - stackH) / 2
    cards.forEach((card, index) => {
      const col = index % perRow
      const row = Math.floor(index / perRow)
      const rect: Rect = {
        x: startX + col * (cardW + gap),
        y: startY + row * (cardH + 8),
        w: cardW,
        h: cardH,
      }
      this.makeDockCard(card, index, rect)
    })
  }

  private drawSlotFrame(
    g: Phaser.GameObjects.Graphics,
    rect: Rect,
    active: boolean,
    accent: number,
    ghost: boolean,
  ) {
    g.fillStyle(accent, active ? 0.09 : 0.028)
    g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
    if (ghost) {
      g.lineStyle(1, accent, active ? 0.85 : 0.22)
      const corner = 9
      const corners: [number, number, number, number][] = [
        [rect.x, rect.y, 1, 1],
        [rect.x + rect.w, rect.y, -1, 1],
        [rect.x, rect.y + rect.h, 1, -1],
        [rect.x + rect.w, rect.y + rect.h, -1, -1],
      ]
      corners.forEach(([x, y, dx, dy]) => {
        g.lineBetween(x, y, x + corner * dx, y)
        g.lineBetween(x, y, x, y + corner * dy)
      })
    } else {
      g.lineStyle(active ? 1.8 : 1, accent, active ? 0.9 : 0.4)
      g.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
    }
  }

  private drawTableCard(rect: Rect, label: string, sub: string, accent: number, onClick: () => void) {
    const g = this.add.graphics()
    g.fillStyle(COLORS.panelAlt, 1)
    g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
    g.lineStyle(1, accent, 0.65)
    g.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 10)
    g.fillStyle(accent, 0.9)
    g.fillRoundedRect(rect.x + 8, rect.y + 8, 4, 16, 2)
    this.joinLayer.add(g)
    this.joinLayer.add(
      this.add.text(rect.x + 18, rect.y + 12, label, {
        fontFamily: MONO,
        fontSize: this.portrait ? '11px' : '10px',
        color: '#f4efe3',
      }),
    )
    this.joinLayer.add(
      this.add.text(rect.x + 10, rect.y + rect.h - 20, sub, {
        fontFamily: MONO,
        fontSize: '8px',
        color: '#8fa39e',
      }),
    )
    this.joinLayer.add(
      this.add
        .text(rect.x + rect.w - 8, rect.y + 8, '×', {
          fontFamily: MONO,
          fontSize: '10px',
          color: '#667b77',
        })
        .setOrigin(1, 0),
    )
    this.joinLayer.add(this.makeHit(rect, onClick))
  }

  private drawKeyCard(rect: Rect, left: string, right: string, onClick: () => void) {
    const g = this.add.graphics()
    g.fillStyle(0x18242a, 1)
    g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 9)
    g.lineStyle(1, COLORS.gold, 0.55)
    g.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 9)
    this.joinLayer.add(g)
    this.joinLayer.add(
      this.add
        .text(rect.x + 9, rect.y + 9, ellipsis(left, this.portrait ? 26 : 22), {
          fontFamily: MONO,
          fontSize: this.portrait ? '8px' : '8.5px',
          color: '#f4efe3',
        })
        .setOrigin(0, 0),
    )
    this.joinLayer.add(
      this.add
        .text(rect.x + 9, rect.y + 25, `= ${ellipsis(right, this.portrait ? 24 : 20)}`, {
          fontFamily: MONO,
          fontSize: this.portrait ? '8px' : '8.5px',
          color: '#cfae79',
        })
        .setOrigin(0, 0),
    )
    this.joinLayer.add(
      this.add
        .text(rect.x + rect.w - 7, rect.y + 7, '×', {
          fontFamily: MONO,
          fontSize: '9px',
          color: '#667b77',
        })
        .setOrigin(1, 0),
    )
    this.joinLayer.add(this.makeHit(rect, onClick))
  }

  private drawFilterCard(rect: Rect, table: string, column: string, value: string | number, onClick: () => void) {
    const g = this.add.graphics()
    g.fillStyle(0x15252a, 1)
    g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, 9)
    g.lineStyle(1, COLORS.teal, 0.55)
    g.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, 9)
    g.fillStyle(COLORS.teal, 0.75)
    g.beginPath()
    g.moveTo(rect.x + 12, rect.y + rect.h / 2 - 6)
    g.lineTo(rect.x + 22, rect.y + rect.h / 2 - 6)
    g.lineTo(rect.x + 18, rect.y + rect.h / 2)
    g.lineTo(rect.x + 16, rect.y + rect.h / 2 + 5)
    g.lineTo(rect.x + 14, rect.y + rect.h / 2 + 5)
    g.lineTo(rect.x + 14, rect.y + rect.h / 2)
    g.closePath()
    g.fillPath()
    this.filterLayer.add(g)
    this.filterLayer.add(
      this.add
        .text(rect.x + 30, rect.y + (this.portrait ? 9 : 10), ellipsis(`${table}.${column}`, this.portrait ? 34 : 26), {
          fontFamily: MONO,
          fontSize: this.portrait ? '8.5px' : '9px',
          color: '#f4efe3',
        })
        .setOrigin(0, 0),
    )
    this.filterLayer.add(
      this.add
        .text(rect.x + 30, rect.y + (this.portrait ? 25 : 27), `= ${value}`, {
          fontFamily: MONO,
          fontSize: '8px',
          color: '#8fd0c2',
        })
        .setOrigin(0, 0),
    )
    this.filterLayer.add(
      this.add
        .text(rect.x + rect.w - 7, rect.y + 7, '×', {
          fontFamily: MONO,
          fontSize: '9px',
          color: '#667b77',
        })
        .setOrigin(1, 0),
    )
    this.filterLayer.add(this.makeHit(rect, onClick))
  }

  private makeHit(rect: Rect, action: () => void): Phaser.GameObjects.Rectangle {
    const hit = this.add
      .rectangle(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w, rect.h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerup', () => this.schedule(action))
    return hit
  }

  private cardTone(card: DockCard): number {
    if (card.kind === 'key') return COLORS.gold
    if (card.kind === 'filter') return COLORS.teal
    return findTable(this.level, card.id)?.accent ?? COLORS.teal
  }

  private makeDockCard(card: DockCard, index: number, rect: Rect) {
    const accent = this.cardTone(card)
    const container = this.add.container(rect.x + rect.w / 2, rect.y + rect.h / 2)
    this.dockLayer.add(container)

    const bg = this.add.graphics()
    bg.fillStyle(0x000000, 0.22)
    bg.fillRoundedRect(-rect.w / 2 + 1, -rect.h / 2 + 3, rect.w, rect.h, 9)
    bg.fillStyle(0x14242b, 1)
    bg.fillRoundedRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h, 9)
    bg.lineStyle(1, accent, 0.55)
    bg.strokeRoundedRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h, 9)
    bg.fillStyle(accent, 0.85)
    bg.fillRoundedRect(-rect.w / 2 + 1, -rect.h / 2 + 8, 3, rect.h - 16, 1.5)
    container.add(bg)

    const kind = card.kind === 'table' ? 'TABLE' : card.kind === 'key' ? 'KEY' : 'WHERE'
    container.add(
      this.add.text(-rect.w / 2 + 11, -rect.h / 2 + 7, kind, {
        fontFamily: MONO,
        fontSize: '7px',
        color: `#${accent.toString(16).padStart(6, '0')}`,
      }),
    )
    container.add(
      this.add.text(-rect.w / 2 + 11, -rect.h / 2 + 20, ellipsis(card.title, this.portrait ? 26 : 30), {
        fontFamily: MONO,
        fontSize: this.portrait ? '9px' : '10px',
        color: '#f4efe3',
      }),
    )
    container.add(
      this.add.text(-rect.w / 2 + 11, rect.h / 2 - 15, ellipsis(card.sub, this.portrait ? 28 : 34), {
        fontFamily: MONO,
        fontSize: '8px',
        color: '#8fa39e',
      }),
    )
    const badge = this.add.circle(rect.w / 2 - 13, -rect.h / 2 + 12, 8, accent, 0.18)
    badge.setStrokeStyle(1, accent, 0.6)
    container.add(badge)
    container.add(
      this.add
        .text(rect.w / 2 - 13, -rect.h / 2 + 12, String(index + 1), {
          fontFamily: MONO,
          fontSize: '8px',
          color: '#f4efe3',
        })
        .setOrigin(0.5),
    )

    container.setSize(rect.w, rect.h)
    container.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, rect.w, rect.h),
      Phaser.Geom.Rectangle.Contains,
    )
    this.input.setDraggable(container)

    const homeX = container.x
    const homeY = container.y
    container.on('pointerover', () => {
      if (this.phase !== 'planning') return
      container.setScale(1.02)
    })
    container.on('pointerout', () => {
      container.setScale(1)
    })
    container.on('pointerdown', () => {
      this.dragMoved = false
    })
    container.on('dragstart', () => {
      if (this.phase !== 'planning') return
      this.dragMoved = true
      this.children.bringToTop(container)
      container.setScale(1.03)
      container.setAlpha(0.96)
    })
    container.on('drag', (pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      if (!this.dragMoved) return
      container.x = dragX
      container.y = dragY
      this.drawDropGlow(pointer)
    })
    container.on('dragend', (pointer: Phaser.Input.Pointer) => {
      container.setScale(1)
      container.setAlpha(1)
      this.dropGlow.clear()
      const target = this.activeRect()
      if (target && inside(target, pointer.x, pointer.y, 16)) {
        this.schedule(() => this.placeCard(card.kind, card.id))
        return
      }
      if (!this.reducedMotion) {
        this.tweens.add({
          targets: container,
          x: homeX,
          y: homeY,
          duration: 180,
          ease: 'Cubic.easeOut',
        })
      } else {
        container.setPosition(homeX, homeY)
      }
    })
    container.on('pointerup', () => {
      if (this.dragMoved || this.phase !== 'planning') return
      this.schedule(() => this.placeCard(card.kind, card.id))
    })
  }

  private activeRect(): Rect | null {
    const slot = nextSlot(this.level, this.pipeline)
    if (slot.stage === 'join-table') return this.layout.joinTables[slot.joinIndex] ?? null
    if (slot.stage === 'join-key') return this.layout.joinKeys[slot.joinIndex] ?? null
    if (slot.stage === 'filter') return this.layout.filters[slot.filterIndex] ?? null
    return null
  }

  private drawDropGlow(pointer: Phaser.Input.Pointer) {
    this.dropGlow.clear()
    const target = this.activeRect()
    if (!target) return
    if (!inside(target, pointer.x, pointer.y, 18)) return
    this.dropGlow.fillStyle(COLORS.gold, 0.12)
    this.dropGlow.fillRoundedRect(target.x - 3, target.y - 3, target.w + 6, target.h + 6, 12)
    this.dropGlow.lineStyle(2, COLORS.gold, 0.95)
    this.dropGlow.strokeRoundedRect(target.x - 3, target.y - 3, target.w + 6, target.h + 6, 12)
  }

  /* -------------------------------------------------------------- animation */

  private async playRun(verdict: QueryVerdict) {
    const joinPath = this.joinWaypoints()
    const filterPath = this.filterWaypoints()
    const start = centerOf(this.layout.from)
    const flows = verdict.flows

    await Promise.all(
      flows.map((flow, index) => this.animateFlow(flow, index, start, joinPath, filterPath)),
    )

    if (!this.alive) return
    await this.delay(180)
    this.finishRun(verdict)
  }

  private joinWaypoints(): Point[] {
    const points: Point[] = []
    this.pipeline.joins.forEach((_, index) => {
      const table = this.layout.joinTables[index]
      const key = this.layout.joinKeys[index]
      if (table) {
        const center = centerOf(table)
        points.push(this.portrait ? center : { x: center.x, y: this.layout.pipeY })
      }
      if (key) {
        const center = centerOf(key)
        points.push(this.portrait ? center : { x: center.x, y: this.layout.pipeY })
      }
    })
    return points
  }

  private filterWaypoints(): Point[] {
    return this.pipeline.filters
      .map((_, index) => this.layout.filters[index])
      .filter((rect): rect is Rect => rect !== undefined)
      .map((rect) => {
        const center = centerOf(rect)
        return this.portrait ? center : { x: center.x, y: this.layout.pipeY }
      })
  }

  private async animateFlow(
    flow: BaseFlow,
    order: number,
    start: Point,
    joinPath: Point[],
    filterPath: Point[],
  ) {
    await this.delay(order * 45)
    if (!this.alive) return

    const capsule = this.makeCapsule(flow.baseId)
    capsule.setPosition(start.x, start.y)
    this.fxLayer.add(capsule)

    for (const point of joinPath) {
      await this.moveGroup([capsule], point, 140)
      if (!this.alive) return
    }

    if (flow.afterJoin === 0) {
      const gate = joinPath[joinPath.length - 1] ?? start
      this.zapGroup([capsule], gate, 'NO MATCH')
      return
    }

    const copies = [capsule]
    const visual = Math.min(flow.afterJoin, 5)
    if (visual > 1) {
      const gate = joinPath[joinPath.length - 1] ?? start
      this.flash(`×${flow.afterJoin}`, gate, COLORS.coral)
      if (!this.reducedMotion) this.cameras.main.shake(110, 0.003)
      this.playSplit()
      for (let index = 1; index < visual; index += 1) {
        const clone = this.makeCapsule(flow.baseId)
        clone.setPosition(gate.x, gate.y + index * 6)
        clone.setAlpha(0.9)
        this.fxLayer.add(clone)
        copies.push(clone)
      }
    }

    for (const point of filterPath) {
      await this.moveGroup(copies, point, 130)
      if (!this.alive) return
    }

    if (flow.final === 0) {
      const gate = filterPath[filterPath.length - 1] ?? start
      this.zapGroup(copies, gate, 'FILTERED')
      return
    }

    const keep = Math.min(flow.final, copies.length)
    const dropped = copies.slice(keep)
    if (dropped.length > 0) {
      const gate = filterPath[filterPath.length - 1] ?? start
      this.zapGroup(dropped, gate, 'FILTERED')
    }

    const queue = this.rowQueues.get(flow.baseId) ?? []
    const landing = copies.slice(0, keep)
    await Promise.all(
      landing.map(async (copy, index) => {
        const rowIndex = queue[index]
        if (rowIndex === undefined) {
          copy.destroy()
          return
        }
        const slot = this.trayRowRect(rowIndex)
        if (!slot) {
          copy.destroy()
          return
        }
        await this.moveGroup([copy], { x: slot.x + slot.w - 14, y: slot.y + slot.h / 2 }, 150)
        copy.destroy()
        if (!this.alive) return
        this.landed.add(rowIndex)
        this.renderTray()
        this.playLand()
      }),
    )
  }

  private makeCapsule(baseId: number): Phaser.GameObjects.Container {
    const width = this.portrait ? 27 : 32
    const height = this.portrait ? 13 : 16
    const container = this.add.container(0, 0)
    const g = this.add.graphics()
    g.fillStyle(COLORS.cream, 0.94)
    g.fillRoundedRect(-width / 2, -height / 2, width, height, 4)
    g.lineStyle(1, COLORS.gold, 0.55)
    g.strokeRoundedRect(-width / 2, -height / 2, width, height, 4)
    container.add(g)
    container.add(
      this.add
        .text(0, 0, `#${baseId}`, {
          fontFamily: MONO,
          fontSize: '7.5px',
          color: '#152027',
        })
        .setOrigin(0.5),
    )
    return container
  }

  private moveGroup(targets: Phaser.GameObjects.Container[], point: Point, duration: number): Promise<void> {
    if (!this.alive) return Promise.resolve()
    const count = targets.length
    return Promise.all(
      targets.map((target, index) => {
        const offset = count > 1 ? (index - (count - 1) / 2) * 7 : 0
        return this.moveTo(target, point.x, point.y + offset, duration)
      }),
    ).then(() => undefined)
  }

  private moveTo(
    target: Phaser.GameObjects.Container,
    x: number,
    y: number,
    duration: number,
  ): Promise<void> {
    if (!this.alive) return Promise.resolve()
    if (this.reducedMotion || duration <= 0) {
      target.setPosition(x, y)
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      this.tweens.add({
        targets: target,
        x,
        y,
        duration,
        ease: 'Sine.easeInOut',
        onComplete: () => resolve(),
      })
    })
  }

  private delay(ms: number): Promise<void> {
    if (!this.alive) return Promise.resolve()
    return new Promise((resolve) => {
      this.time.delayedCall(ms, resolve)
    })
  }

  private zapGroup(group: Phaser.GameObjects.Container[], gate: Point, label: string) {
    if (group.length === 0) return
    group.forEach((target) => {
      const { x, y } = target
      target.destroy()
      const crossA = this.add.rectangle(x, y, 12, 1.5, COLORS.coral, 0.95).setAngle(45)
      const crossB = this.add.rectangle(x, y, 12, 1.5, COLORS.coral, 0.95).setAngle(-45)
      this.fxLayer.add(crossA)
      this.fxLayer.add(crossB)
      if (this.reducedMotion) {
        this.time.delayedCall(180, () => {
          crossA.destroy()
          crossB.destroy()
        })
      } else {
        this.tweens.add({
          targets: [crossA, crossB],
          alpha: 0,
          scale: 1.8,
          duration: 280,
          ease: 'Cubic.easeOut',
          onComplete: () => {
            crossA.destroy()
            crossB.destroy()
          },
        })
      }
    })
    this.flash(label, gate, COLORS.coral)
    this.playZap()
  }

  private flash(text: string, point: Point, color: number) {
    const label = this.add
      .text(point.x, point.y - 18, text, {
        fontFamily: MONO,
        fontSize: '9px',
        color: `#${color.toString(16).padStart(6, '0')}`,
        backgroundColor: '#0b141a',
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5)
    this.fxLayer.add(label)
    if (this.reducedMotion) {
      this.time.delayedCall(320, () => label.destroy())
      return
    }
    this.tweens.add({
      targets: label,
      y: label.y - 12,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    })
  }

  private finishRun(verdict: QueryVerdict) {
    if (!this.alive) return
    if (this.runStartedAt > 0) {
      const spent = Math.max(0, performance.now() - this.runStartedAt)
      this.timeLeftMs = Math.max(0, this.timeLeftMs - spent)
      this.runStartedAt = 0
    }
    this.verdict = verdict
    this.pendingRows = null
    this.landed.clear()
    this.failReason = null

    if (verdict.ok) {
      this.phase = 'won'
      this.levelScore = scoreLevel({ timeLeftMs: this.timeLeftMs, attempts: this.attempts })
      this.levelStars = starsFor(this.levelScore)
      this.playWin()
    } else {
      this.timeLeftMs = Math.max(0, this.timeLeftMs - 5000)
      if (this.timeLeftMs <= 0) {
        this.phase = 'lost'
        this.failReason = 'time'
      } else {
        this.phase = 'failed'
      }
      this.playFail(this.phase === 'lost')
    }

    this.renderAll()
    this.updateHud()
    this.report()
    this.showOverlay(
      this.phase === 'won' ? 'won' : this.phase === 'lost' ? 'lost' : 'failed',
    )
  }

  private timeOut() {
    if (this.phase !== 'planning' || !this.alive) return
    this.timeLeftMs = 0
    this.phase = 'lost'
    this.failReason = 'time'
    this.pendingRows = null
    this.landed.clear()
    this.renderAll()
    this.updateHud()
    this.report()
    this.playFail(true)
    this.showOverlay('lost')
  }

  /* ---------------------------------------------------------------- overlay */

  private showOverlay(kind: OverlayKind) {
    this.overlay?.destroy(true)
    const { width, height, portrait } = this.layout
    const container = this.add.container(0, 0).setDepth(30)
    const dim = this.add.rectangle(0, 0, width, height, 0x03080a, 0.66).setOrigin(0)
    dim.setInteractive()
    dim.on('pointerdown', () => this.advanceOverlay())
    container.add(dim)

    const plateW = portrait ? 340 : 440
    const plateH = portrait ? 286 : 238
    const cx = width / 2
    const cy = height / 2
    const good = kind === 'won'
    const plate = this.add.graphics()
    plate.fillStyle(0x0a151b, 0.98)
    plate.fillRoundedRect(cx - plateW / 2, cy - plateH / 2, plateW, plateH, 18)
    plate.lineStyle(1.5, good ? COLORS.gold : COLORS.coral, 0.6)
    plate.strokeRoundedRect(cx - plateW / 2, cy - plateH / 2, plateW, plateH, 18)
    plate.fillStyle(good ? COLORS.gold : COLORS.coral, 0.9)
    plate.fillRoundedRect(cx - 24, cy - plateH / 2 + 16, 48, 2, 1)
    container.add(plate)

    container.add(
      this.add
        .text(cx, cy - plateH / 2 + 34, this.level.caseLabel, {
          fontFamily: MONO,
          fontSize: '9px',
          color: '#8fa39e',
        })
        .setOrigin(0.5),
    )

    const title =
      kind === 'won' ? '✓' : kind === 'lost' ? 'TIME' : '✕'
    container.add(
      this.add
        .text(cx, cy - plateH / 2 + 64, title, {
          fontFamily: SANS,
          fontSize: portrait ? '26px' : '30px',
          color: '#f4efe3',
        })
        .setOrigin(0.5),
    )

    if (kind === 'won') {
      const stars = this.add.graphics()
      for (let index = 0; index < 3; index += 1) {
        this.drawStar(stars, cx - 44 + index * 44, cy + 12, 14, index < this.levelStars)
      }
      container.add(stars)
      container.add(
        this.add
          .text(cx, cy + 44, `${this.levelScore} pts · ${this.levelStars} / 3`, {
            fontFamily: MONO,
            fontSize: '11px',
            color: '#e8b86a',
          })
          .setOrigin(0.5),
      )
    } else {
      container.add(
        this.add
          .text(cx, cy + 2, kind === 'lost' ? 'The clock ran out.' : this.verdict?.reason ?? 'No rows.', {
            fontFamily: SANS,
            fontSize: portrait ? '11px' : '12px',
            color: '#e6c3b8',
            align: 'center',
            wordWrap: { width: plateW - 64 },
          })
          .setOrigin(0.5),
      )
      container.add(
        this.add
          .text(cx, cy + 48, kind === 'lost' ? '↻' : '−5s', {
            fontFamily: MONO,
            fontSize: '10px',
            color: '#e07a5f',
          })
          .setOrigin(0.5),
      )
    }

    container.add(
      this.add
        .text(
          cx,
          cy + plateH / 2 - 28,
          kind === 'won'
            ? this.levelIndex < LEVELS.length - 1
              ? '→'
              : '▦'
            : kind === 'failed'
              ? '↻'
              : '↻',
          { fontFamily: MONO, fontSize: '9px', color: '#8fa39e' },
        )
        .setOrigin(0.5),
    )

    this.overlayReadyAt = this.time.now + 320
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

  private advanceOverlay() {
    if (this.time.now < this.overlayReadyAt) return
    if (this.phase === 'won') this.callbacks.onNext()
    else if (this.phase === 'failed') this.retryQuery()
    else if (this.phase === 'lost') this.callbacks.onRetry()
  }

  private drawStar(g: Phaser.GameObjects.Graphics, cx: number, cy: number, radius: number, filled: boolean) {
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
      g.lineStyle(1.5, 0x647774, 0.75)
      g.strokePath()
    }
  }

  /* ----------------------------------------------------------------- report */

  private report() {
    if (!this.alive) return
    this.callbacks.onState({
      level: this.levelIndex,
      phase: this.phase,
      seconds: Math.ceil(this.timeLeftMs / 1000),
      attempts: this.attempts,
      pipeline: {
        joins: this.pipeline.joins.map((join) => ({ ...join })),
        filters: [...this.pipeline.filters],
      },
      slot: nextSlot(this.level, this.pipeline),
      verdict: this.verdict,
      levelScore: this.levelScore,
      levelStars: this.levelStars,
      failReason: this.failReason,
    })
  }

  /* ------------------------------------------------------------------ audio */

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

  private tone(frequency: number, duration: number, type: OscillatorType, gain: number, slideTo?: number) {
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
    this.tone(360, 0.06, 'triangle', 0.028)
  }

  private playPlace() {
    this.tone(440, 0.08, 'triangle', 0.034)
    this.time.delayedCall(55, () => this.tone(620, 0.08, 'triangle', 0.024))
  }

  private playWrong() {
    this.tone(150, 0.16, 'sawtooth', 0.03, 92)
  }

  private playStart() {
    this.tone(150, 0.26, 'sine', 0.032, 520)
  }

  private playSplit() {
    this.tone(460, 0.07, 'square', 0.02)
    this.time.delayedCall(70, () => this.tone(690, 0.09, 'square', 0.016))
  }

  private playZap() {
    this.tone(210, 0.14, 'sawtooth', 0.024, 80)
  }

  private playLand() {
    this.tone(520, 0.05, 'triangle', 0.018)
  }

  private playWin() {
    const notes = [523, 659, 784, 1046]
    notes.forEach((note, index) => {
      this.time.delayedCall(index * 90, () => this.tone(note, 0.18, 'triangle', 0.03))
    })
  }

  private playFail(lost: boolean) {
    this.tone(lost ? 130 : 180, 0.35, 'sine', 0.035, lost ? 58 : 96)
  }
}

/* ---------------------------------------------------------------- React shell */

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
  | 'play'
  | 'clear'
  | 'undo'
  | 'join'
  | 'filter'
  | 'fan'
  | 'cold'
  | 'chain'
  | 'keyboard'
  | 'boss'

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
    play: <path d="M7 4l13 8-13 8z" fill="currentColor" />,
    clear: (
      <g {...stroke}>
        <path d="M5 5l14 14M19 5L5 19" />
      </g>
    ),
    undo: (
      <g {...stroke}>
        <path d="M9 7L4 12l5 5" />
        <path d="M4 12h9a6 6 0 0 1 6 6v1" />
      </g>
    ),
    join: (
      <g {...stroke}>
        <rect x="2.5" y="6" width="8" height="12" rx="2" />
        <rect x="13.5" y="6" width="8" height="12" rx="2" />
        <path d="M8 12h8" />
      </g>
    ),
    filter: (
      <g {...stroke}>
        <path d="M3 5h18l-7 8v6l-4 2v-8z" />
      </g>
    ),
    fan: (
      <g {...stroke}>
        <path d="M4 12h5M9 12l6-6h5M9 12l6 6h5" />
        <circle cx="4" cy="12" r="1.6" fill="currentColor" />
      </g>
    ),
    cold: (
      <g {...stroke}>
        <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
        <circle cx="12" cy="12" r="3.2" />
      </g>
    ),
    chain: (
      <g {...stroke}>
        <rect x="2.5" y="8" width="8" height="8" rx="4" transform="rotate(-35 6.5 12)" />
        <rect x="13.5" y="8" width="8" height="8" rx="4" transform="rotate(-35 17.5 12)" />
      </g>
    ),
    keyboard: (
      <g {...stroke}>
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <path d="M6 10h.1M10 10h.1M14 10h.1M18 10h.1M6 14h.1M18 14h.1M9 14h6" />
      </g>
    ),
    boss: <path d="M12 2.5l3 7 7.5.7-5.7 5 1.7 7.3-6.5-3.8-6.5 3.8 1.7-7.3-5.7-5 7.5-.7z" fill="currentColor" />,
  }

  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  )
}

const TWIST_ICON: Record<QueryTwist, IconName> = {
  fanout: 'fan',
  coldkey: 'cold',
  chain: 'chain',
}

const TWIST_LABEL: Record<QueryTwist, string> = {
  fanout: 'Fan-out',
  coldkey: 'Cold key',
  chain: 'Chain',
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia(query).matches
  })
  useEffect(() => {
    if (typeof window === 'undefined') return
    const media = window.matchMedia(query)
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])
  return matches
}

function StarRow({ stars, small = false }: { stars: number; small?: boolean }) {
  return (
    <span className={small ? 'dq-stars is-small' : 'dq-stars'} aria-hidden="true">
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
  level: QueryLevel
  progress: DqProgress
  current: boolean
  onPlay: () => void
}) {
  const view = getDqLevelView(progress, level.id)
  const boss = isBossLevel(level)
  const printed = String(level.id).padStart(2, '0')
  const description = `Case ${level.id}${boss ? ', boss' : ''}. ${
    view.unlocked
      ? view.completed
        ? `${view.stars} of 3 stars, best score ${view.bestScore}`
        : 'unlocked'
      : 'locked'
  }.`

  return (
    <button
      type="button"
      className={`dq-node ${view.completed ? 'is-done' : ''} ${
        !view.unlocked ? 'is-locked' : ''
      } ${current ? 'is-current' : ''} ${boss ? 'is-boss' : ''}`}
      onClick={onPlay}
      disabled={!view.unlocked}
      aria-current={current ? 'step' : undefined}
    >
      <span className="dq-node-id" aria-hidden="true">
        {printed}
      </span>
      {view.unlocked ? (
        <>
          <StarRow stars={view.stars} small />
          <span className="dq-node-score" aria-hidden="true">
            {view.completed ? view.bestScore : boss ? '✦' : '·'}
          </span>
        </>
      ) : (
        <span className="dq-node-lock">
          <Icon name="lock" />
        </span>
      )}
      {current && <span className="dq-current" aria-hidden="true" />}
      <span className="visually-hidden">{description}</span>
    </button>
  )
}

function DataQueryMap({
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
  progress: DqProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: (mode: 'merge' | 'replace') => void
  onReset: () => void
  resetArmed: boolean
  notice: { kind: 'ok' | 'error' | 'info'; text: string } | null
  muted: boolean
  onToggleMute: () => void
}) {
  const nextLevel = getDqNextLevel(progress)
  const completed = getDqCompletedCount(progress)
  const totalStars = getDqTotalStars(progress)
  const totalBest = getDqTotalBestScore(progress)
  const allDone = completed >= TOTAL_LEVELS

  return (
    <main className="dq-shell">
      <header className="dq-top">
        <a href="#/" className="dq-icon-btn" aria-label="Back to SkillForge">
          <Icon name="back" />
        </a>
        <div className="dq-brand">
          <span className="dq-mark" aria-hidden="true">
            DQ
          </span>
          <span>QUERY BOARD</span>
        </div>
        <div className="dq-top-actions">
          <span className="dq-stat">
            <Icon name="star" filled />
            <b aria-hidden="true">
              {totalStars}/{MAX_STARS}
            </b>
            <span className="visually-hidden">
              {totalStars} of {MAX_STARS} stars
            </span>
          </span>
          <button
            type="button"
            className="dq-icon-btn"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <section className="dq-map" aria-label="Data Detective campaign map">
        <div className="dq-map-bar">
          <div className="dq-map-tools" role="group" aria-label="Progress files">
            <button type="button" className="dq-icon-btn" onClick={onExport} aria-label="Export progress">
              <Icon name="export" />
            </button>
            <button
              type="button"
              className="dq-icon-btn"
              onClick={() => onImport('merge')}
              aria-label="Import progress, merge"
            >
              <Icon name="merge" />
            </button>
            <button
              type="button"
              className="dq-icon-btn"
              onClick={() => onImport('replace')}
              aria-label="Import progress, replace"
            >
              <Icon name="replace" />
            </button>
            <button
              type="button"
              className={`dq-icon-btn ${resetArmed ? 'is-armed' : ''}`}
              onClick={onReset}
              aria-label={resetArmed ? 'Confirm progress reset' : 'Reset progress'}
            >
              <Icon name="reset" />
            </button>
          </div>
          <span className="dq-map-best">
            <span aria-hidden="true">∑</span> <b aria-hidden="true">{totalBest}</b>
            <span className="visually-hidden">Total best score {totalBest}</span>
          </span>
        </div>

        {notice && (
          <p className={`dq-notice is-${notice.kind}`} role="status">
            {notice.text}
          </p>
        )}

        {CHAPTERS.map((chapter) => {
          const levels = LEVELS.filter((level) => level.chapter === chapter.id)
          const chapterStars = getDqChapterStars(progress, chapter.id)
          return (
            <section
              className="dq-chapter"
              key={chapter.id}
              aria-label={`Chapter ${chapter.id}: ${TWIST_LABEL[chapter.twist]}`}
            >
              <div className="dq-chapter-head">
                <span className="dq-chapter-num" aria-hidden="true">
                  {chapter.id === 1 ? 'Ⅰ' : chapter.id === 2 ? 'Ⅱ' : 'Ⅲ'}
                </span>
                <span className={`dq-twist twist-${chapter.twist}`} aria-hidden="true">
                  <Icon name={TWIST_ICON[chapter.twist]} />
                </span>
                <span className="dq-chapter-name" aria-hidden="true">
                  {TWIST_LABEL[chapter.twist]}
                </span>
                <span className="dq-chapter-stars">
                  <Icon name="star" filled />
                  <b aria-hidden="true">{chapterStars}/12</b>
                  <span className="visually-hidden">{chapterStars} of 12 stars</span>
                </span>
              </div>
              <div className="dq-nodes">
                {levels.map((level) => (
                  <MapNode
                    key={level.id}
                    level={level}
                    progress={progress}
                    current={!allDone && level.id === nextLevel}
                    onPlay={() => onPlay(level.id)}
                  />
                ))}
              </div>
            </section>
          )
        })}

        <p className="visually-hidden">
          Keys: drag a card into the glowing slot, or press 1 to 4. Enter runs the query,
          Backspace undoes, C clears, R restarts. The keyboard console below the board
          repeats every action as a button.
        </p>
      </section>
    </main>
  )
}

export default function DataQueryGame() {
  const [progress, setProgress] = useState<DqProgress>(() => loadDqProgress())
  const [screen, setScreen] = useState<'map' | 'run'>('map')
  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [snapshotState, setSnapshotState] = useState<{ key: string; value: DqSnapshot }>(
    () => ({ key: '', value: snapshotFor(0) }),
  )
  const [muted, setMuted] = useState(false)
  const [resetArmed, setResetArmed] = useState(false)
  const [notice, setNotice] = useState<{
    kind: 'ok' | 'error' | 'info'
    text: string
  } | null>(null)

  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<DataQueryScene | null>(null)
  const mutedRef = useRef(false)
  const resolvedRef = useRef('')
  const nextRef = useRef<() => void>(() => {})
  const retryRef = useRef<() => void>(() => {})
  const mergeInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const importModeRef = useRef<'merge' | 'replace'>('merge')

  const portrait = useMediaQuery('(max-width: 760px)')
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const runKey = `${levelIndex}:${round}`
  const level = LEVELS[levelIndex] ?? LEVELS[0]
  const snapshot =
    snapshotState.key === runKey ? snapshotState.value : snapshotFor(levelIndex)
  const totalStars = getDqTotalStars(progress)
  const running = snapshot.phase === 'running'
  const twist = chapterTwist(level.chapter)
  const boss = isBossLevel(level)

  const handleState = useCallback(
    (next: DqSnapshot) => {
      setSnapshotState({ key: runKey, value: next })
      if (next.phase === 'won' && resolvedRef.current !== runKey) {
        resolvedRef.current = runKey
        const levelId = next.level + 1
        setProgress((current) => {
          const updated = recordDqResult(
            current,
            levelId,
            next.levelStars,
            next.levelScore,
          )
          saveDqProgress(updated)
          return updated
        })
      }
    },
    [runKey],
  )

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
    if (screen !== 'run') return
    const element = host.current
    if (!element) return
    let alive = true
    const scene = new DataQueryScene(levelIndex, portrait, {
      onState: (next) => {
        if (alive) handleState(next)
      },
      onNext: () => nextRef.current(),
      onRetry: () => retryRef.current(),
      reducedMotion,
    })
    scene.setMuted(mutedRef.current)
    sceneRef.current = scene

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: element,
      width: portrait ? 400 : 960,
      height: portrait ? 760 : 680,
      backgroundColor: '#0b141a',
      scene,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true },
    })
    game.canvas?.setAttribute('aria-hidden', 'true')
    game.canvas?.setAttribute('tabindex', '-1')

    return () => {
      alive = false
      sceneRef.current = null
      game.destroy(true)
    }
  }, [screen, levelIndex, round, portrait, reducedMotion, handleState])

  function startLevel(index: number) {
    const safe = Math.max(0, Math.min(TOTAL_LEVELS - 1, index))
    const unlocked = getDqLevelView(progress, safe + 1).unlocked
    if (!unlocked && safe !== levelIndex + 1) return
    resolvedRef.current = ''
    setLevelIndex(safe)
    setRound((value) => value + 1)
    setScreen('run')
    setNotice(null)
  }

  function exitToMap() {
    setScreen('map')
    setResetArmed(false)
  }

  function retryLevel() {
    resolvedRef.current = ''
    setRound((value) => value + 1)
  }

  useEffect(() => {
    nextRef.current = () => {
      if (levelIndex >= TOTAL_LEVELS - 1) {
        exitToMap()
        return
      }
      startLevel(levelIndex + 1)
    }
    retryRef.current = () => retryLevel()
  })

  function onPrimary() {
    if (snapshot.phase === 'planning') {
      sceneRef.current?.run()
    } else if (snapshot.phase === 'failed') {
      sceneRef.current?.retryQuery()
    } else if (snapshot.phase === 'won') {
      nextRef.current()
    } else if (snapshot.phase === 'lost') {
      retryRef.current()
    }
  }

  function onSecondary() {
    if (running) return
    if (snapshot.phase === 'planning') sceneRef.current?.clear()
    else if (snapshot.phase === 'failed') sceneRef.current?.retryQuery()
    else retryRef.current()
  }

  function toggleMute() {
    const value = !muted
    mutedRef.current = value
    setMuted(value)
    sceneRef.current?.setMuted(value)
  }

  function exportProgress() {
    downloadDqProgress(progress)
    setNotice({ kind: 'ok', text: 'Progress exported.' })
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
      const incoming = parseDqProgress(text)
      const next = applyDqImport(progress, incoming, importModeRef.current)
      saveDqProgress(next)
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
    const next = resetDqProgress()
    setProgress(next)
    setResetArmed(false)
    setNotice({ kind: 'ok', text: 'Progress reset.' })
  }

  if (screen === 'map') {
    return (
      <>
        <DataQueryMap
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

  const joins = snapshot.pipeline.joins.map((join) => ({
    step: join,
    table: findTable(level, join.table),
    key: join.keyId ? findKey(level, join.keyId) : null,
  }))
  const filters = snapshot.pipeline.filters
    .map((id) => findFilter(level, id))
    .filter((filter): filter is NonNullable<typeof filter> => filter !== null)
  const fromTable = findTable(level, level.fromTable)

  const announcement =
    snapshot.phase === 'won'
      ? `Case cleared. ${snapshot.levelStars} of 3 stars. ${snapshot.verdict?.reason ?? ''}`
      : snapshot.phase === 'failed'
        ? `Query failed. ${snapshot.verdict?.reason ?? ''} ${snapshot.seconds} seconds left.`
        : snapshot.phase === 'lost'
          ? 'Time out. Retry the case.'
          : snapshot.phase === 'running'
            ? 'Running the query. Rows are moving to the tray.'
            : `Case ${level.id}, ${level.title}. ${snapshot.slot.title}. ${snapshot.slot.hint} ${snapshot.slot.cards.length} cards available.`

  const trayRows = snapshot.verdict?.rows ?? []
  const timeWidth = Math.max(0, Math.min(100, (snapshot.seconds / level.seconds) * 100))
  const primaryIcon: IconName =
    snapshot.phase === 'won'
      ? levelIndex >= TOTAL_LEVELS - 1
        ? 'map'
        : 'next'
      : snapshot.phase === 'failed' || snapshot.phase === 'lost'
        ? 'retry'
        : 'play'
  const primaryLabel =
    snapshot.phase === 'won'
      ? levelIndex >= TOTAL_LEVELS - 1
        ? 'Finish campaign'
        : 'Next case'
      : snapshot.phase === 'failed'
        ? 'Retry query'
        : snapshot.phase === 'lost'
          ? 'Retry case'
          : 'Run query'
  const secondaryLabel =
    snapshot.phase === 'planning'
      ? 'Clear pipeline'
      : snapshot.phase === 'failed'
        ? 'Retry query'
        : 'Restart case'

  return (
    <main className="dq-shell dq-run">
      <header className="dq-top">
        <button
          type="button"
          className="dq-icon-btn"
          onClick={exitToMap}
          aria-label="Back to campaign map"
        >
          <Icon name="map" />
        </button>
        <div className="dq-run-meta">
          <b>{String(levelIndex + 1).padStart(2, '0')}</b>
          <span>/{TOTAL_LEVELS}</span>
          <span className={`dq-twist twist-${twist}`} aria-hidden="true">
            <Icon name={TWIST_ICON[twist]} />
          </span>
          {boss && (
            <span className="dq-boss-mark" aria-hidden="true">
              ✦
            </span>
          )}
        </div>
        <div className="dq-top-actions">
          <span className="dq-stat">
            <Icon name="star" filled />
            <b aria-hidden="true">
              {totalStars}/{MAX_STARS}
            </b>
            <span className="visually-hidden">
              {totalStars} of {MAX_STARS} stars
            </span>
          </span>
          <button
            type="button"
            className="dq-icon-btn"
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      <section
        className="dq-stage-wrap"
        aria-label={`Query board, case ${level.id}: ${level.title}`}
        aria-describedby="dq-help"
      >
        <div className="dq-stage" ref={host} />
      </section>

      <p className="visually-hidden">{level.goal}</p>
      <p id="dq-help" className="visually-hidden">
        Drag a table card from the deck into the JOIN slot, then drag a key card. Add filters
        to WHERE. Press Run query, or press Enter. Number keys 1 to 4 place the matching deck
        card. Backspace removes the last step, C clears the pipeline, R restarts the case.
        After a run, the result tray lists evidence rows; duplicates and hidden columns are
        announced. {level.hint}
      </p>

      <section className="dq-runbar" aria-label="Query controls">
        <div
          className="dq-run-count"
          role="group"
          aria-label={`${snapshot.pipeline.joins.length} of ${level.maxJoins} joins`}
        >
          <Icon name="join" />
          <b>
            {snapshot.pipeline.joins.length}/{level.maxJoins}
          </b>
        </div>
        <div
          className="dq-run-count"
          role="group"
          aria-label={`${snapshot.pipeline.filters.length} of ${level.maxFilters} filters`}
        >
          <Icon name="filter" />
          <b>
            {snapshot.pipeline.filters.length}/{level.maxFilters}
          </b>
        </div>
        <span
          className={`dq-timer ${snapshot.seconds <= 10 ? 'is-low' : ''}`}
          role="timer"
          aria-label={`${snapshot.seconds} seconds left`}
        >
          {snapshot.seconds}s
        </span>
        <div className="dq-run-actions">
          <button
            type="button"
            className="dq-icon-btn is-primary"
            onClick={onPrimary}
            disabled={running}
            aria-label={primaryLabel}
            aria-describedby="dq-help"
          >
            <Icon name={primaryIcon} />
          </button>
          <button
            type="button"
            className="dq-icon-btn"
            onClick={onSecondary}
            disabled={running}
            aria-label={secondaryLabel}
          >
            <Icon name={snapshot.phase === 'planning' ? 'clear' : 'retry'} />
          </button>
        </div>
      </section>

      <div className="dq-timebar" aria-hidden="true">
        <span className={snapshot.seconds <= 10 ? 'is-low' : ''} style={{ width: `${timeWidth}%` }} />
      </div>

      {(snapshot.phase === 'won' || snapshot.phase === 'failed' || snapshot.phase === 'lost') && (
        <div className="dq-result">
          <span className="dq-result-glyph" aria-hidden="true">
            {snapshot.phase === 'won' ? '✓' : '✕'}
          </span>
          {snapshot.phase === 'won' && (
            <>
              <StarRow stars={snapshot.levelStars} />
              <span className="dq-result-score">{snapshot.levelScore}</span>
            </>
          )}
          <span className="dq-result-spacer" />
          <button
            type="button"
            className="dq-icon-btn"
            onClick={retryLevel}
            aria-label="Restart case"
          >
            <Icon name="retry" />
          </button>
          {snapshot.phase === 'won' && (
            <button
              type="button"
              className="dq-icon-btn is-primary"
              onClick={onPrimary}
              aria-label={primaryLabel}
            >
              <Icon name={primaryIcon} />
            </button>
          )}
          <button
            type="button"
            className="dq-icon-btn"
            onClick={exitToMap}
            aria-label="Back to campaign map"
          >
            <Icon name="map" />
          </button>
        </div>
      )}

      <details className="dq-keyboard">
        <summary>
          <span aria-hidden="true">
            <Icon name="keyboard" />
          </span>
          <span className="visually-hidden">Keyboard console</span>
        </summary>
        <div className="dq-keyboard-body">
          <div className="dq-pipeline" aria-label="Current pipeline">
            <span className="dq-chip is-locked">
              <b>FROM</b> {fromTable?.label ?? '—'}
            </span>
            {joins.map((entry, index) => (
              <span className="dq-chip" key={`join-${index}-${entry.step.table}`}>
                <b>JOIN</b> {entry.table?.label ?? entry.step.table}
                <small>
                  {entry.key ? `${entry.key.left} = ${entry.key.right}` : '!'}
                </small>
                <button
                  type="button"
                  aria-label={`Remove join ${entry.table?.label ?? entry.step.table}`}
                  onClick={() => sceneRef.current?.removeJoin(index)}
                >
                  ×
                </button>
              </span>
            ))}
            {filters.map((filter) => (
              <span className="dq-chip" key={`filter-${filter.id}`}>
                <b>WHERE</b> {filter.table}.{filter.column} {filter.op} {filter.value}
                <button
                  type="button"
                  aria-label={`Remove filter ${filter.column} ${filter.value}`}
                  onClick={() => sceneRef.current?.removeFilter(filter.id)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <div className="dq-cards" role="group" aria-label="Available cards">
            {snapshot.slot.cards.map((card, index) => (
              <button
                key={`${card.kind}-${card.id}`}
                type="button"
                className={`dq-card-option tone-${card.kind}`}
                disabled={snapshot.phase !== 'planning'}
                onClick={() => sceneRef.current?.placeCard(card.kind, card.id)}
              >
                <b>{index + 1}</b>
                <span>
                  {card.title}
                  <small>{card.sub}</small>
                </span>
              </button>
            ))}
            {snapshot.slot.stage === 'ready' && <span className="dq-ready">✓</span>}
          </div>

          <div className="dq-key-actions">
            <button
              type="button"
              disabled={snapshot.phase !== 'planning'}
              onClick={() => sceneRef.current?.undo()}
              aria-label="Undo step"
            >
              <Icon name="undo" />
            </button>
            <button
              type="button"
              disabled={snapshot.phase !== 'planning'}
              onClick={() => sceneRef.current?.clear()}
              aria-label="Clear pipeline"
            >
              <Icon name="clear" />
            </button>
            <button
              type="button"
              disabled={snapshot.phase !== 'planning'}
              onClick={() => sceneRef.current?.run()}
              aria-label="Run query"
            >
              <Icon name="play" />
            </button>
          </div>
        </div>
      </details>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>

      <ul className="visually-hidden" aria-label="Evidence tray">
        {trayRows.map((row) => (
          <li key={`tray-${row.index}-${row.baseId}`}>
            Row {row.baseId}: {row.values.map((value) => value ?? 'hidden').join(', ')}
            {row.duplicate ? ' — duplicate copy' : ''}
          </li>
        ))}
      </ul>
    </main>
  )
}

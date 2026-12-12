import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  DragEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import type {
  BoardPoint,
  Circuit,
  CircuitRun,
  GateEvaluation,
  GateInstance,
  GateType,
  LogicLevel,
  LogicProgress,
  PortRef,
  RowResult,
  ScoreResult,
  Wire,
} from './types'
import {
  GATE_SPECS,
  LOGIC_CHAPTERS,
  LOGIC_TOTAL_LEVELS,
  findLogicLevel,
  isGateType,
  logicGateLevels,
} from './levels'
import {
  evaluateCircuit,
  isSinkPort,
  isSourcePort,
  portKey,
  runCircuit,
  scoreCircuit,
} from './engine'
import {
  ACHIEVEMENTS,
  getLogicChapterStars,
  getLogicCompletedCount,
  getLogicLevelProgress,
  getLogicNextLevel,
  getLogicTotalStars,
  isLogicLevelUnlocked,
  loadLogicProgress,
  mergeLogicProgress,
  parseLogicProgress,
  recordLogicCompletion,
  saveLogicProgress,
  serializeLogicProgress,
} from './progress'
import './styles.css'

type Route = { name: 'map' } | { name: 'play'; levelId: number }
type Phase = 'build' | 'running' | 'solved' | 'failed'
type Mood = 'idle' | 'happy' | 'sad' | 'thinking'

const HUB_HASH = '#/games/logic-gate-lab'
const BOARD_WIDTH = 720
const BOARD_HEIGHT = 470
const GATE_WIDTH = 84
const GATE_HEIGHT = 64
const GATE_COLS = [132, 240, 348, 456, 564]
const GATE_ROWS = [78, 166, 254, 342]
const SWITCH_X = 18
const SWITCH_WIDTH = 76
const SWITCH_HEIGHT = 50
const LAMP_X = 660
const LAMP_HEIGHT = 54
const PORT_SIZE = 24
const SWITCH_TOPS: Record<number, number[]> = {
  1: [195],
  2: [148, 262],
  3: [108, 205, 302],
  4: [80, 170, 260, 350],
}
const LAMP_TOPS: Record<number, number[]> = {
  1: [193],
  2: [148, 262],
  3: [108, 208, 308],
  4: [80, 170, 260, 350],
}
const SLOT_CELLS = Array.from({ length: 20 }, (_, index) => ({
  col: index % 5,
  row: Math.floor(index / 5),
}))

const INITIAL_MESSAGE =
  'Перетащи вентиль на стенд, соедини выход со входом и нажми «Проверить».'

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/logic-gate-lab\/play\/(\d+)$/)
  if (match) {
    const levelId = Number(match[1])
    if (levelId >= 1 && levelId <= LOGIC_TOTAL_LEVELS) return { name: 'play', levelId }
  }
  return { name: 'map' }
}

function playHash(levelId: number): string {
  return `${HUB_HASH}/play/${levelId}`
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function sameBits(left: boolean[], right: boolean[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function bitsText(values: (boolean | null)[]): string {
  return values.map((value) => (value === null ? '—' : value ? '1' : '0')).join('')
}

function rowInputsText(level: LogicLevel, inputs: boolean[]): string {
  return level.inputs.map((label, index) => `${label}=${inputs[index] ? 1 : 0}`).join(' · ')
}

function failureText(level: LogicLevel, row: RowResult): string {
  return `${rowInputsText(level, row.inputs)}: ждали ${bitsText(row.expected)}, схема дала ${bitsText(row.outputs)}.`
}

function switchTop(count: number, index: number): number {
  const list = SWITCH_TOPS[count] ?? SWITCH_TOPS[3] ?? [126, 226, 326]
  return list[index] ?? list[0] ?? 200
}

function lampTop(count: number, index: number): number {
  const list = LAMP_TOPS[count] ?? LAMP_TOPS[3] ?? [130, 230, 330]
  return list[index] ?? list[0] ?? 200
}

function gatePoint(gate: GateInstance): BoardPoint {
  return {
    x: GATE_COLS[gate.x] ?? GATE_COLS[0] ?? 132,
    y: GATE_ROWS[gate.y] ?? GATE_ROWS[0] ?? 84,
  }
}

function gateInputOffset(arity: number, index: number): number {
  if (arity <= 1) return 32
  return index === 0 ? 18 : 46
}

function portPoint(port: PortRef, circuit: Circuit, level: LogicLevel): BoardPoint {
  switch (port.kind) {
    case 'switch':
      return {
        x: SWITCH_X + SWITCH_WIDTH,
        y: switchTop(level.inputs.length, port.index) + SWITCH_HEIGHT / 2,
      }
    case 'lamp':
      return {
        x: LAMP_X,
        y: lampTop(level.outputs.length, port.index) + LAMP_HEIGHT / 2,
      }
    case 'gate': {
      const gate = circuit.gates.find((candidate) => candidate.id === port.id)
      if (!gate) return { x: 0, y: 0 }
      const point = gatePoint(gate)
      if (port.port === 'out') return { x: point.x + GATE_WIDTH, y: point.y + 32 }
      return {
        x: point.x,
        y: point.y + gateInputOffset(GATE_SPECS[gate.type].arity, port.index),
      }
    }
  }
}

function wirePath(from: BoardPoint, to: BoardPoint): string {
  const gap = Math.abs(to.x - from.x)
  const bend = Math.max(26, Math.min(110, gap * 0.46))
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`
}

function gateDisplayName(circuit: Circuit, gateId: string): string {
  const index = circuit.gates.findIndex((gate) => gate.id === gateId)
  const gate = circuit.gates[index]
  if (!gate) return 'вентиль'
  return `${GATE_SPECS[gate.type].name} №${index + 1}`
}

function portDescription(port: PortRef, circuit: Circuit, level: LogicLevel): string {
  switch (port.kind) {
    case 'switch':
      return `вход ${level.inputs[port.index] ?? port.index + 1}`
    case 'lamp':
      return `лампа ${level.outputs[port.index] ?? port.index + 1}`
    case 'gate':
      return port.port === 'out'
        ? `выход ${gateDisplayName(circuit, port.id)}`
        : `вход ${port.index + 1} ${gateDisplayName(circuit, port.id)}`
  }
}

function wireTouchesGate(wire: Wire, gateId: string): boolean {
  return (
    (wire.from.kind === 'gate' && wire.from.id === gateId) ||
    (wire.to.kind === 'gate' && wire.to.id === gateId)
  )
}

function nearestIndex(values: number[], target: number): number {
  let best = 0
  let distance = Number.POSITIVE_INFINITY
  values.forEach((value, index) => {
    const nextDistance = Math.abs(value - target)
    if (nextDistance < distance) {
      best = index
      distance = nextDistance
    }
  })
  return best
}

function phaseLabel(phase: Phase): string {
  if (phase === 'running') return 'проверка'
  if (phase === 'solved') return 'принято'
  if (phase === 'failed') return 'ошибка'
  return 'сборка'
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'lgl-star is-filled' : 'lgl-star'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="lgl-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function ArrowIcon({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'lgl-arrow is-back' : 'lgl-arrow'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="lgl-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg className="lgl-play-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  )
}

function Mascot({ mood = 'idle' }: { mood?: Mood }) {
  const mouth =
    mood === 'happy'
      ? 'M32 42c3 3 10 3 13 0'
      : mood === 'sad'
        ? 'M33 45c2-2 7-2 9 0'
        : mood === 'thinking'
          ? 'M34 43h8'
          : 'M33 43c2 1 6 1 8 0'
  return (
    <svg className={`lgl-mascot is-${mood}`} viewBox="0 0 80 80" aria-hidden="true" focusable="false">
      <path className="lgl-mascot-antenna" d="M40 19V10" />
      <circle className="lgl-mascot-bulb" cx="40" cy="8" r="4" />
      <rect className="lgl-mascot-arm" x="6" y="40" width="10" height="8" rx="4" />
      <rect className="lgl-mascot-arm" x="64" y="40" width="10" height="8" rx="4" />
      <rect className="lgl-mascot-body" x="14" y="20" width="52" height="40" rx="13" />
      <rect className="lgl-mascot-face" x="22" y="27" width="36" height="21" rx="8" />
      <circle className="lgl-mascot-eye" cx="32" cy="36" r="2.7" />
      <circle className="lgl-mascot-eye" cx="48" cy="36" r="2.7" />
      <path className="lgl-mascot-mouth" d={mouth} />
      <rect className="lgl-mascot-leg" x="24" y="60" width="9" height="10" rx="4" />
      <rect className="lgl-mascot-leg" x="47" y="60" width="9" height="10" rx="4" />
      <circle className="lgl-mascot-badge" cx="61" cy="55" r="5" />
    </svg>
  )
}

function GateGlyph({ type }: { type: GateType }) {
  const spec = GATE_SPECS[type]
  return (
    <span className={`lgl-glyph is-${type.toLowerCase()}`} aria-hidden="true">
      <span className="lgl-glyph-mark">{spec.glyph}</span>
      {type === 'NAND' && <span className="lgl-glyph-bar" />}
    </span>
  )
}

function MapScreen({
  progress,
  onPlay,
  onExport,
  onImport,
}: {
  progress: LogicProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: () => void
}) {
  const completed = getLogicCompletedCount(progress)
  const stars = getLogicTotalStars(progress)
  const nextLevelId = getLogicNextLevel(progress)
  const next = findLogicLevel(nextLevelId) ?? logicGateLevels[0]
  const nextPalette = next.palette
  const unlockedAchievements = new Set(progress.games['logic-gate-lab'].achievements)

  return (
    <main className="lgl-map-main">
      <section className="lgl-hero">
        <div className="lgl-hero-copy">
          <span className="lgl-kicker">Логическая лаборатория · 12 опытов</span>
          <h1>
            Собери сигнал.
            <br />
            <em>Зажги лампу.</em>
          </h1>
          <p>
            Стенд, палитра вентилей, провода. Перетащи вентиль, соедини порты и запусти
            сигнал — таблица покажет, где схема врёт.
          </p>
          <div className="lgl-hero-actions">
            <button
              type="button"
              className="lgl-button lgl-button-primary"
              onClick={() => onPlay(next.id)}
            >
              {completed === 0 ? 'Начать опыт' : completed === LOGIC_TOTAL_LEVELS ? 'Переиграть финал' : 'Продолжить'}
              <ArrowIcon />
            </button>
            <button type="button" className="lgl-button lgl-button-ghost" onClick={onImport}>
              Импорт
            </button>
            <button type="button" className="lgl-button lgl-button-ghost" onClick={onExport}>
              Экспорт
            </button>
          </div>
          <div className="lgl-hero-stats">
            <div>
              <strong>{completed}/{LOGIC_TOTAL_LEVELS}</strong>
              <span>опытов</span>
            </div>
            <div>
              <strong>{stars}/{LOGIC_TOTAL_LEVELS * 3}</strong>
              <span>звёзд</span>
            </div>
            <div>
              <strong>{unlockedAchievements.size}/{ACHIEVEMENTS.length}</strong>
              <span>ачивок</span>
            </div>
          </div>
        </div>

        <aside className="lgl-hero-card">
          <div className="lgl-hero-mascot">
            <Mascot mood="happy" />
            <span>ЛОГИК · v1</span>
          </div>
          <div className="lgl-hero-card-copy">
            <span className="lgl-kicker">Следующий опыт</span>
            <h2>{next.title}</h2>
            <p>{next.objective}</p>
            <div className="lgl-hero-card-meta">
              <span>Глава {next.chapter}</span>
              <span>{next.inputs.length} вх. → {next.outputs.length} вых.</span>
              <span>par {next.parGates}</span>
            </div>
            <div className="lgl-hero-chips" aria-label="Доступные вентили">
              {nextPalette.map((type) => (
                <span key={type}>{GATE_SPECS[type].name}</span>
              ))}
            </div>
          </div>
        </aside>
      </section>

      <section className="lgl-paths" aria-label="Карта опытов">
        <header className="lgl-paths-head">
          <span className="lgl-kicker">Карта стенда</span>
          <h2>12 опытов, три главы</h2>
          <p>Один новый вентиль или приём за опыт. Финальный — мини-процессор.</p>
        </header>

        {LOGIC_CHAPTERS.map((chapter) => {
          const chapterLevels = logicGateLevels.filter((level) => level.chapter === chapter.id)
          const chapterStars = getLogicChapterStars(progress, chapter.id)
          return (
            <article className="lgl-chapter" key={chapter.id}>
              <header className="lgl-chapter-head">
                <div>
                  <span className="lgl-kicker">Глава {chapter.id}</span>
                  <h3>{chapter.title}</h3>
                  <p>{chapter.subtitle}</p>
                </div>
                <span className="lgl-chapter-stars">
                  {chapterStars}/12
                  <Stars
                    value={Math.round(chapterStars / 4)}
                    label={`${chapterStars} из 12 звёзд главы`}
                  />
                </span>
              </header>
              <div className="lgl-node-row">
                <span className="lgl-node-track" aria-hidden="true" />
                {chapterLevels.map((level) => {
                  const unlocked = isLogicLevelUnlocked(progress, level.id)
                  const saved = getLogicLevelProgress(progress, level.id)
                  const isCurrent =
                    level.id === next.id && unlocked && saved.status !== 'completed'
                  const isBoss = level.id === LOGIC_TOTAL_LEVELS
                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={`lgl-node${saved.status === 'completed' ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}${unlocked ? '' : ' is-locked'}`}
                      onClick={() => onPlay(level.id)}
                      disabled={!unlocked}
                      aria-label={`Опыт ${level.id}: ${level.title}${
                        saved.status === 'completed'
                          ? `, пройден, ${saved.stars} из 3 звёзд`
                          : unlocked
                            ? ', доступен'
                            : ', закрыт'
                      }`}
                    >
                      <span className="lgl-node-lamp" aria-hidden="true" />
                      <span className="lgl-node-index">{String(level.id).padStart(2, '0')}</span>
                      <span className="lgl-node-title">{level.title}</span>
                      <span className="lgl-node-foot">
                        {unlocked ? <Stars value={saved.stars} /> : <LockIcon />}
                        <span>
                          {unlocked
                            ? saved.status === 'completed'
                              ? `${saved.bestScore}/100`
                              : 'играть'
                            : 'закрыто'}
                        </span>
                      </span>
                      {isCurrent && <span className="lgl-node-here">ты здесь</span>}
                      {isBoss && <span className="lgl-node-boss">босс</span>}
                    </button>
                  )
                })}
              </div>
            </article>
          )
        })}
      </section>

      <section className="lgl-achievements" id="lgl-achievements" aria-labelledby="lgl-achievements-title">
        <header className="lgl-achievements-head">
          <div>
            <span className="lgl-kicker">Полка</span>
            <h2 id="lgl-achievements-title">Достижения лаборатории</h2>
          </div>
          <span className="lgl-achievements-count">
            {unlockedAchievements.size}/{ACHIEVEMENTS.length}
          </span>
        </header>
        <div className="lgl-achievement-grid">
          {ACHIEVEMENTS.map((achievement) => {
            const unlocked = unlockedAchievements.has(achievement.id)
            return (
              <article
                key={achievement.id}
                className={unlocked ? 'lgl-achievement is-unlocked' : 'lgl-achievement'}
              >
                <span className="lgl-achievement-lamp" aria-hidden="true" />
                <div>
                  <b>{achievement.label}</b>
                  <p>{achievement.description}</p>
                </div>
                <span className="lgl-achievement-state">{unlocked ? 'есть' : 'цель'}</span>
              </article>
            )
          })}
        </div>
      </section>
    </main>
  )
}

function TruthTable({
  level,
  phase,
  run,
  activeRow,
  testInputs,
  live,
}: {
  level: LogicLevel
  phase: Phase
  run: CircuitRun | null
  activeRow: number
  testInputs: boolean[]
  live: GateEvaluation
}) {
  return (
    <div className="lgl-table-shell">
      <table className="lgl-table">
        <caption className="visually-hidden">
          Таблица истинности: цель схемы и фактический сигнал
        </caption>
        <thead>
          <tr>
            <th scope="col" colSpan={level.inputs.length}>Входы</th>
            <th scope="col" colSpan={level.outputs.length}>Цель</th>
            <th scope="col" colSpan={level.outputs.length}>Схема</th>
            <th scope="col" rowSpan={2} className="lgl-table-status-head">✓</th>
          </tr>
          <tr>
            {level.inputs.map((label) => (
              <th scope="col" key={`in-${label}`}>{label}</th>
            ))}
            {level.outputs.map((label) => (
              <th scope="col" key={`target-${label}`}>{label}</th>
            ))}
            {level.outputs.map((label) => (
              <th scope="col" key={`actual-${label}`}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {level.target.map((row, index) => {
            const isManual = sameBits(row.inputs, testInputs)
            const rowRun = run?.rows[index]
            const actual =
              phase === 'build'
                ? isManual
                  ? live.outputs
                  : null
                : phase === 'running' && index > activeRow
                  ? null
                  : rowRun?.outputs ?? null
            let state: 'idle' | 'current' | 'pass' | 'fail' = 'idle'
            if (phase === 'build') {
              state = isManual ? 'current' : 'idle'
            } else if (phase === 'running') {
              state = index < activeRow ? (rowRun?.passed ? 'pass' : 'fail') : index === activeRow ? 'current' : 'idle'
            } else {
              state = rowRun?.passed ? 'pass' : 'fail'
            }
            const actualBits = actual ?? level.outputs.map(() => null)
            return (
              <tr
                key={`row-${index}`}
                className={`lgl-tr is-${state}`}
                data-row={index + 1}
              >
                {row.inputs.map((value, bitIndex) => (
                  <td key={`i-${bitIndex}`}>
                    <span className={value ? 'lgl-bit is-one' : 'lgl-bit'}>{value ? 1 : 0}</span>
                  </td>
                ))}
                {row.expected.map((value, bitIndex) => (
                  <td key={`e-${bitIndex}`}>
                    <span className={value ? 'lgl-bit is-target is-one' : 'lgl-bit is-target'}>
                      {value ? 1 : 0}
                    </span>
                  </td>
                ))}
                {actualBits.map((value, bitIndex) => (
                  <td key={`a-${bitIndex}`}>
                    <span
                      className={`lgl-bit is-actual${value === true ? ' is-one' : ''}${
                        state === 'fail' && rowRun?.failedOutputs.includes(bitIndex)
                          ? ' is-bad'
                          : ''
                      }`}
                    >
                      {value === null ? '·' : value ? 1 : 0}
                    </span>
                  </td>
                ))}
                <td className="lgl-table-status">
                  <span className={`lgl-row-state is-${state}`} aria-hidden="true">
                    {state === 'pass' ? '✓' : state === 'fail' ? '×' : state === 'current' ? '●' : '·'}
                  </span>
                  <span className="visually-hidden">
                    {state === 'pass'
                      ? 'строка сходится'
                      : state === 'fail'
                        ? 'строка не сходится'
                        : state === 'current'
                          ? 'текущая строка'
                          : 'ещё не проверена'}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function LevelScreen({
  level,
  progress,
  onBack,
  onNext,
  onComplete,
}: {
  level: LogicLevel
  progress: LogicProgress
  onBack: () => void
  onNext: () => void
  onComplete: (levelId: number, stars: 0 | 1 | 2 | 3, score: number, gates: number) => void
}) {
  const [circuit, setCircuit] = useState<Circuit>({ gates: [], wires: [] })
  const [paletteType, setPaletteType] = useState<GateType | null>(null)
  const [pendingPort, setPendingPort] = useState<PortRef | null>(null)
  const [testInputs, setTestInputs] = useState<boolean[]>(() => level.inputs.map(() => false))
  const [phase, setPhase] = useState<Phase>('build')
  const [run, setRun] = useState<CircuitRun | null>(null)
  const [activeRow, setActiveRow] = useState(-1)
  const [attempts, setAttempts] = useState(0)
  const [message, setMessage] = useState(INITIAL_MESSAGE)
  const [result, setResult] = useState<ScoreResult | null>(null)
  const [shaking, setShaking] = useState(false)
  const [flippedId, setFlippedId] = useState<string | null>(null)

  const gateSequence = useRef(1)
  const wireSequence = useRef(1)
  const attemptsRef = useRef(0)
  const recordedRef = useRef(false)
  const dragKindRef = useRef<'new' | 'move' | null>(null)
  const onCompleteRef = useRef(onComplete)
  const feedbackRef = useRef<HTMLElement>(null)
  const benchRef = useRef<HTMLElement>(null)
  const saved = getLogicLevelProgress(progress, level.id)
  const isBoss = level.id === LOGIC_TOTAL_LEVELS

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  useEffect(() => {
    if (!pendingPort) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setPendingPort(null)
      setMessage('Соединение отменено.')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pendingPort])

  const live = useMemo(
    () => evaluateCircuit(level, circuit, testInputs),
    [level, circuit, testInputs],
  )
  const freeSlots = useMemo(
    () =>
      SLOT_CELLS.filter(
        (slot) => !circuit.gates.some((gate) => gate.x === slot.col && gate.y === slot.row),
      ),
    [circuit.gates],
  )
  const rowForDisplay =
    phase !== 'build' && run && activeRow >= 0 ? run.rows[activeRow] : undefined
  const display = phase === 'build' ? live : rowForDisplay
  const failedOutputs =
    phase !== 'build' && rowForDisplay ? rowForDisplay.failedOutputs : []
  const currentInputs = phase === 'build' ? testInputs : rowForDisplay?.inputs ?? testInputs
  const mood: Mood =
    phase === 'solved' ? 'happy' : phase === 'failed' ? 'sad' : phase === 'running' ? 'thinking' : 'idle'
  const firstFailure =
    phase === 'failed' && run && run.firstFailIndex >= 0
      ? run.rows[run.firstFailIndex]
      : undefined

  useEffect(() => {
    if (phase !== 'running' || !run || run.rows.length === 0) return
    const rowCount = run.rows.length
    const fast = reducedMotion()
    const step = fast ? 26 : Math.max(90, Math.min(220, 1500 / rowCount))
    const timers: number[] = []

    run.rows.forEach((_, index) => {
      timers.push(
        window.setTimeout(() => {
          setActiveRow(index)
        }, step * (index + 1)),
      )
    })

    const finish = window.setTimeout(() => {
      if (run.passed) {
        const scored = scoreCircuit(run.gateCount, level.parGates, attemptsRef.current)
        setResult(scored)
        setPhase('solved')
        setActiveRow(rowCount - 1)
        setMessage(
          scored.stars === 3
            ? `Принято: ${rowCount} строк, ${run.gateCount} вентилей. Чистая схема.`
            : `Сигнал прошёл все ${rowCount} строк. Вентилей: ${run.gateCount} при par ${level.parGates}.`,
        )
        if (!recordedRef.current) {
          recordedRef.current = true
          onCompleteRef.current(level.id, scored.stars, scored.score, run.gateCount)
        }
      } else {
        const failIndex = run.firstFailIndex >= 0 ? run.firstFailIndex : 0
        const row = run.rows[failIndex]
        setPhase('failed')
        setActiveRow(failIndex)
        setMessage(row ? failureText(level, row) : run.error ?? 'Проверка не прошла.')
        startShake()
      }
      focusFeedback()
    }, step * rowCount + (fast ? 80 : 380))
    timers.push(finish)

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [phase, run, level])

  function startShake() {
    setShaking(false)
    window.setTimeout(() => setShaking(true), 20)
    window.setTimeout(() => setShaking(false), 540)
  }

  function focusFeedback() {
    window.setTimeout(() => {
      const feedback = feedbackRef.current
      if (!feedback) return
      feedback.scrollIntoView({ behavior: 'auto', block: 'center' })
      feedback.focus({ preventScroll: true })
    }, 80)
  }

  function resetRunState() {
    setRun(null)
    setActiveRow(-1)
    setPhase('build')
    setResult(null)
    setPendingPort(null)
    recordedRef.current = false
  }

  function placeGate(type: GateType, col: number, row: number): boolean {
    if (phase === 'running') return false
    if (circuit.gates.length >= level.limitGates) {
      setMessage(`На стенде максимум ${level.limitGates} вентилей. Убери лишний.`)
      return false
    }
    if (circuit.gates.some((gate) => gate.x === col && gate.y === row)) {
      setMessage('Это гнездо занято.')
      return false
    }
    const id = `g${gateSequence.current}`
    gateSequence.current += 1
    const gate: GateInstance = { id, type, x: col, y: row }
    setCircuit((current) => ({ ...current, gates: [...current.gates, gate] }))
    resetRunState()
    setMessage(`Вентиль ${GATE_SPECS[type].name} поставлен. Соедини его порты.`)
    window.setTimeout(() => {
      document.getElementById(`lgl-gate-body-${id}`)?.focus()
    }, 30)
    return true
  }

  function moveGateTo(gateId: string, col: number, row: number) {
    if (phase === 'running') return
    const gate = circuit.gates.find((candidate) => candidate.id === gateId)
    if (!gate) return
    if (gate.x === col && gate.y === row) return
    if (col < 0 || col >= GATE_COLS.length || row < 0 || row >= GATE_ROWS.length) {
      setMessage('За пределами стенда. Выбери гнездо внутри сетки.')
      return
    }
    if (
      circuit.gates.some(
        (candidate) => candidate.id !== gateId && candidate.x === col && candidate.y === row,
      )
    ) {
      setMessage('Это гнездо занято.')
      return
    }
    setCircuit((current) => ({
      ...current,
      gates: current.gates.map((candidate) =>
        candidate.id === gateId ? { ...candidate, x: col, y: row } : candidate,
      ),
    }))
    resetRunState()
    setMessage('Вентиль передвинут. Провода остались на месте.')
  }

  function moveGateBy(gateId: string, dx: number, dy: number) {
    const gate = circuit.gates.find((candidate) => candidate.id === gateId)
    if (!gate) return
    moveGateTo(gateId, gate.x + dx, gate.y + dy)
  }

  function removeGate(gateId: string) {
    if (phase === 'running') return
    const gate = circuit.gates.find((candidate) => candidate.id === gateId)
    setCircuit((current) => ({
      gates: current.gates.filter((candidate) => candidate.id !== gateId),
      wires: current.wires.filter((wire) => !wireTouchesGate(wire, gateId)),
    }))
    resetRunState()
    setMessage(`${gate ? GATE_SPECS[gate.type].name : 'Вентиль'} убран со стенда.`)
    window.setTimeout(() => {
      document.getElementById('lgl-palette-first')?.focus({ preventScroll: true })
    }, 30)
  }

  function cycleGate(gateId: string) {
    if (phase === 'running') return
    const gate = circuit.gates.find((candidate) => candidate.id === gateId)
    if (!gate) return
    const paletteIndex = level.palette.indexOf(gate.type)
    const nextType = level.palette[(paletteIndex + 1) % level.palette.length]
    if (!nextType) return
    if (nextType === gate.type) {
      setMessage(`В этом опыте доступен только ${GATE_SPECS[gate.type].name}.`)
      return
    }
    const arity = GATE_SPECS[nextType].arity
    const removedWires = circuit.wires.filter(
      (wire) =>
        wire.to.kind === 'gate' &&
        wire.to.id === gateId &&
        wire.to.port === 'in' &&
        wire.to.index >= arity,
    ).length
    setCircuit((current) => ({
      gates: current.gates.map((candidate) =>
        candidate.id === gateId ? { ...candidate, type: nextType } : candidate,
      ),
      wires: current.wires.filter(
        (wire) =>
          !(
            wire.to.kind === 'gate' &&
            wire.to.id === gateId &&
            wire.to.port === 'in' &&
            wire.to.index >= arity
          ),
      ),
    }))
    resetRunState()
    setFlippedId(gateId)
    window.setTimeout(() => setFlippedId(null), 280)
    setMessage(
      removedWires > 0
        ? `Тип изменён: ${GATE_SPECS[nextType].name}. Лишний провод снят.`
        : `Тип изменён: ${GATE_SPECS[nextType].name}.`,
    )
  }

  function toggleSwitch(index: number) {
    if (phase !== 'build') return
    const next = testInputs.map((value, bitIndex) => (bitIndex === index ? !value : value))
    setTestInputs(next)
    setMessage(`Вход ${level.inputs[index] ?? index + 1} = ${next[index] ? 1 : 0}.`)
  }

  function addWire(from: PortRef, to: PortRef) {
    if (
      from.kind === 'gate' &&
      to.kind === 'gate' &&
      from.id === to.id
    ) {
      setPendingPort(null)
      startShake()
      setMessage('Короткое замыкание: вентиль не может питать сам себя. Разорви петлю.')
      return
    }
    const duplicate = circuit.wires.some(
      (wire) => portKey(wire.from) === portKey(from) && portKey(wire.to) === portKey(to),
    )
    if (duplicate) {
      setPendingPort(null)
      setMessage('Такой провод уже есть.')
      return
    }
    const replaced = circuit.wires.filter((wire) => portKey(wire.to) !== portKey(to)).length
    const wire: Wire = { id: `w${wireSequence.current}`, from, to }
    wireSequence.current += 1
    setCircuit((current) => ({
      ...current,
      wires: [...current.wires.filter((item) => portKey(item.to) !== portKey(to)), wire],
    }))
    resetRunState()
    setMessage(
      replaced !== circuit.wires.length
        ? `Новый провод заменил старый: ${portDescription(to, circuit, level)}.`
        : `Соединено: ${portDescription(from, circuit, level)} → ${portDescription(to, circuit, level)}.`,
    )
  }

  function handlePortClick(port: PortRef) {
    if (phase === 'running') return
    if (!pendingPort) {
      setPendingPort(port)
      setMessage(
        `Выбран ${portDescription(port, circuit, level)}. Теперь выбери ${
          isSourcePort(port) ? 'вход' : 'выход'
        }.`,
      )
      return
    }
    if (portKey(pendingPort) === portKey(port)) {
      setPendingPort(null)
      setMessage('Соединение отменено.')
      return
    }
    const from = isSourcePort(pendingPort) ? pendingPort : isSourcePort(port) ? port : null
    const to = isSinkPort(pendingPort) ? pendingPort : isSinkPort(port) ? port : null
    if (from && to) {
      addWire(from, to)
      return
    }
    setPendingPort(port)
    setMessage('Соединять можно только выход со входом. Выбери другой порт.')
  }

  function removeWire(wireId: string) {
    if (phase === 'running') return
    setCircuit((current) => ({
      ...current,
      wires: current.wires.filter((wire) => wire.id !== wireId),
    }))
    resetRunState()
    setMessage('Провод снят.')
  }

  function clearCircuit() {
    if (phase === 'running') return
    setCircuit({ gates: [], wires: [] })
    setPaletteType(null)
    setPendingPort(null)
    setTestInputs(level.inputs.map(() => false))
    resetRunState()
    attemptsRef.current = 0
    setAttempts(0)
    setMessage('Стенд чист. Выбери вентиль в палитре или перетащи его на гнездо.')
    benchRef.current?.scrollIntoView({
      behavior: reducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    })
    window.setTimeout(() => {
      document.getElementById('lgl-palette-first')?.focus({ preventScroll: true })
    }, 120)
  }

  function checkCircuit() {
    if (phase === 'running') return
    attemptsRef.current += 1
    setAttempts(attemptsRef.current)
    recordedRef.current = false
    setResult(null)
    const nextRun = runCircuit(level, circuit)
    setRun(nextRun)
    if (nextRun.error) {
      setPhase('failed')
      setActiveRow(-1)
      setMessage(nextRun.error)
      startShake()
      focusFeedback()
      return
    }
    setPhase('running')
    setActiveRow(-1)
    setMessage(`Сигнал идёт. Проверяю ${nextRun.rows.length} ${plural(nextRun.rows.length, ['строку', 'строки', 'строк'])}…`)
  }

  function selectPalette(type: GateType) {
    setPaletteType((current) => (current === type ? null : type))
    setMessage(
      paletteType === type
        ? 'Палитра снята. Стенд остался как был.'
        : `${GATE_SPECS[type].name}: выбери свободное гнездо или перетащи вентиль на стенд.`,
    )
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (phase === 'running') return
    const raw = event.dataTransfer.getData('text/plain')
    dragKindRef.current = null
    if (!raw) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * BOARD_WIDTH
    const y = ((event.clientY - rect.top) / rect.height) * BOARD_HEIGHT
    const col = nearestIndex(GATE_COLS, x)
    const row = nearestIndex(GATE_ROWS, y)
    if (raw.startsWith('new:')) {
      const type = raw.slice(4)
      if (!isGateType(type)) return
      setPaletteType(type)
      placeGate(type, col, row)
      return
    }
    if (raw.startsWith('move:')) moveGateTo(raw.slice(5), col, row)
  }

  function handleGateDragStart(event: DragEvent<HTMLButtonElement>, gateId: string) {
    if (phase === 'running') {
      event.preventDefault()
      return
    }
    dragKindRef.current = 'move'
    event.dataTransfer.setData('text/plain', `move:${gateId}`)
    event.dataTransfer.effectAllowed = 'move'
  }

  function handleGateKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, gateId: string) {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      removeGate(gateId)
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      moveGateBy(gateId, -1, 0)
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      moveGateBy(gateId, 1, 0)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveGateBy(gateId, 0, -1)
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveGateBy(gateId, 0, 1)
    }
  }

  const savedBest = saved.status === 'completed'
  const wireCount = circuit.wires.length

  return (
    <main className="lgl-level-main">
      <header className="lgl-level-head">
        <button type="button" className="lgl-back" onClick={onBack}>
          <ArrowIcon back /> Карта
        </button>
        <div className="lgl-level-meta">
          <span>Глава {level.chapter}</span>
          <span>·</span>
          <span>Опыт {String(level.id).padStart(2, '0')} / {LOGIC_TOTAL_LEVELS}</span>
        </div>
        <div className="lgl-level-best">
          {savedBest ? (
            <>
              <Stars value={saved.stars} />
              <span>{saved.bestScore}/100</span>
            </>
          ) : (
            <span>первый запуск</span>
          )}
        </div>
      </header>

      <section className="lgl-brief">
        <div className="lgl-mentor">
          <div className="lgl-mentor-face">
            <Mascot mood="idle" />
          </div>
          <span className="lgl-mentor-name">Логик, лаборант</span>
        </div>
        <div className="lgl-brief-copy">
          <div className="lgl-brief-kicker">
            <span className="lgl-kicker">Опыт {String(level.id).padStart(2, '0')} · {LOGIC_CHAPTERS[level.chapter - 1]?.title}</span>
            {isBoss && <span className="lgl-boss-chip">финальный опыт</span>}
          </div>
          <h1>{level.title}</h1>
          <p>{level.brief}</p>
          <div className="lgl-brief-meta">
            <span className="lgl-concept"><b>Новое:</b> {level.concept}</span>
            <span className="lgl-goal"><b>Цель:</b> {level.goal}</span>
          </div>
        </div>
      </section>

      <div className="lgl-lab">
        <section className="lgl-bench" ref={benchRef} aria-label="Лабораторный стенд">
          <div className="lgl-bench-bar">
            <div className="lgl-bench-stats">
              <span className="lgl-kicker">Стенд</span>
              <span className="lgl-count">
                {circuit.gates.length}/{level.limitGates} вентилей
              </span>
              <span className="lgl-par">par {level.parGates}</span>
            </div>
            <div className="lgl-bench-actions">
              <button
                type="button"
                className="lgl-button lgl-button-primary lgl-run"
                onClick={checkCircuit}
                disabled={phase === 'running'}
              >
                {phase === 'running' ? 'Сигнал идёт…' : 'Проверить'}
                <PlayIcon />
              </button>
              <button
                type="button"
                className="lgl-button lgl-button-mini"
                onClick={clearCircuit}
                disabled={phase === 'running' || (circuit.gates.length === 0 && wireCount === 0)}
              >
                Сброс
              </button>
            </div>
          </div>

          <p className="lgl-scroll-hint">Стенд шире экрана — прокрути схему вбок.</p>

          <section className="lgl-palette" aria-label="Палитра вентилей">
            <div className="lgl-palette-head">
              <span className="lgl-kicker">Палитра</span>
              <span>{level.palette.length} {plural(level.palette.length, ['тип', 'типа', 'типов'])}</span>
            </div>
            <div className="lgl-palette-grid">
              {level.palette.map((type, index) => {
                const selected = paletteType === type
                return (
                  <button
                    key={type}
                    id={index === 0 ? 'lgl-palette-first' : undefined}
                    type="button"
                    className={`lgl-palette-item${selected ? ' is-selected' : ''}`}
                    onClick={() => selectPalette(type)}
                    onDragStart={(event) => {
                      dragKindRef.current = 'new'
                      event.dataTransfer.setData('text/plain', `new:${type}`)
                      event.dataTransfer.effectAllowed = 'copy'
                      setPaletteType(type)
                    }}
                    onDragEnd={() => {
                      dragKindRef.current = null
                    }}
                    draggable={phase !== 'running'}
                    disabled={phase === 'running'}
                    aria-pressed={selected}
                    aria-label={`Вентиль ${GATE_SPECS[type].name} (${type}). Нажми и выбери гнездо или перетащи.`}
                  >
                    <GateGlyph type={type} />
                    <span className="lgl-palette-copy">
                      <b>{GATE_SPECS[type].name}</b>
                      <small>{type} · {GATE_SPECS[type].arity} вх.</small>
                    </span>
                  </button>
                )
              })}
            </div>
            <p className="lgl-palette-hint">
              Перетащи вентиль на стенд или выбери его и нажми свободное гнездо.
              Клавиатура: Tab по портам, Enter — соединить, стрелки — сдвинуть, Delete — убрать.
            </p>
          </section>

          <div className="lgl-board-frame">
            <div
              className="lgl-board-scroll"
              tabIndex={0}
              role="region"
              aria-label="Схема стенда: прокручивается по горизонтали"
            >
              <div
                className={`lgl-board${shaking ? ' is-shaking' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  event.dataTransfer.dropEffect =
                    dragKindRef.current === 'move' ? 'move' : 'copy'
                }}
                onDrop={handleDrop}
              >
                <div className="lgl-board-brand" aria-hidden="true">
                  LOGIC BENCH · 01
                </div>
                {circuit.gates.length === 0 && !paletteType && (
                  <div className="lgl-board-empty" aria-hidden="true">
                    <span>перетащи вентиль сюда</span>
                    <small>или выбери его в палитре</small>
                  </div>
                )}
                <svg
                  className="lgl-wires"
                  viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
                  aria-hidden="true"
                >
                  {circuit.wires.map((wire) => {
                    const from = portPoint(wire.from, circuit, level)
                    const to = portPoint(wire.to, circuit, level)
                    const path = wirePath(from, to)
                    const hot = display?.wireValues[wire.id] === true
                    const fault =
                      failedOutputs.length > 0 &&
                      wire.to.kind === 'lamp' &&
                      failedOutputs.includes(wire.to.index)
                    return (
                      <g key={wire.id} className="lgl-wire-group">
                        <path
                          className={`lgl-wire${hot ? ' is-hot' : ''}${fault ? ' is-fault' : ''}`}
                          d={path}
                          onClick={() => removeWire(wire.id)}
                        >
                          <title>Снять провод</title>
                        </path>
                        <path
                          className={`lgl-wire-pulse${hot ? ' is-hot' : ''}${fault ? ' is-fault' : ''}`}
                          d={path}
                        />
                      </g>
                    )
                  })}
                </svg>

                {phase === 'build' && paletteType &&
                  freeSlots.map((slot) => (
                    <button
                      key={`slot-${slot.col}-${slot.row}`}
                      type="button"
                      className="lgl-slot"
                      style={{
                        left: GATE_COLS[slot.col],
                        top: GATE_ROWS[slot.row],
                        width: GATE_WIDTH,
                        height: GATE_HEIGHT,
                      }}
                      onClick={() => {
                        if (paletteType) placeGate(paletteType, slot.col, slot.row)
                      }}
                      aria-label={`Свободное гнездо ${slot.col + 1}-${slot.row + 1}: поставить ${GATE_SPECS[paletteType].name}`}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                  ))}

                {level.inputs.map((label, index) => {
                  const top = switchTop(level.inputs.length, index)
                  const value = currentInputs[index] ?? false
                  return (
                    <div
                      className={`lgl-switch${value ? ' is-on' : ''}`}
                      key={`switch-${label}`}
                      style={{ left: SWITCH_X, top, width: SWITCH_WIDTH, height: SWITCH_HEIGHT }}
                    >
                      <button
                        type="button"
                        className="lgl-switch-body"
                        onClick={() => toggleSwitch(index)}
                        disabled={phase !== 'build'}
                        aria-pressed={value}
                        aria-label={`Вход ${label}, значение ${value ? 1 : 0}. Нажми, чтобы переключить.`}
                      >
                        <span className="lgl-switch-label">{label}</span>
                        <span className="lgl-switch-track" aria-hidden="true">
                          <i />
                        </span>
                        <span className="lgl-switch-value">{value ? 1 : 0}</span>
                      </button>
                      <button
                        type="button"
                        className={`lgl-port lgl-port-switch${
                          pendingPort && portKey(pendingPort) === portKey({ kind: 'switch', index })
                            ? ' is-pending'
                            : ''
                        }`}
                        style={{ right: -PORT_SIZE / 2, top: SWITCH_HEIGHT / 2 - PORT_SIZE / 2 }}
                        onClick={() => handlePortClick({ kind: 'switch', index })}
                        disabled={phase === 'running'}
                        aria-label={`Выход входа ${label}: начать провод`}
                        aria-pressed={Boolean(
                          pendingPort && portKey(pendingPort) === portKey({ kind: 'switch', index }),
                        )}
                      />
                    </div>
                  )
                })}

                {circuit.gates.map((gate, gateIndex) => {
                  const point = gatePoint(gate)
                  const spec = GATE_SPECS[gate.type]
                  const arity = spec.arity
                  const outputWireValue = display?.gateValues[gate.id]
                  const portStyle = (index: number): CSSProperties => ({
                    left: -PORT_SIZE / 2,
                    top: gateInputOffset(arity, index) - PORT_SIZE / 2,
                  })
                  return (
                    <div
                      key={gate.id}
                      className={`lgl-gate is-${gate.type.toLowerCase()}${
                        flippedId === gate.id ? ' is-flipping' : ''
                      }${outputWireValue ? ' is-hot' : ''}`}
                      style={{ left: point.x, top: point.y, width: GATE_WIDTH, height: GATE_HEIGHT }}
                    >
                      <button
                        id={`lgl-gate-body-${gate.id}`}
                        type="button"
                        className="lgl-gate-body"
                        draggable={phase !== 'running'}
                        onDragStart={(event) => handleGateDragStart(event, gate.id)}
                        onDragEnd={() => {
                          dragKindRef.current = null
                        }}
                        onClick={() => cycleGate(gate.id)}
                        onKeyDown={(event) => handleGateKeyDown(event, gate.id)}
                        disabled={phase === 'running'}
                        aria-label={`Вентиль ${spec.name} №${gateIndex + 1}. Нажми, чтобы сменить тип. Стрелки — передвинуть, Delete — убрать.`}
                        title={`${spec.name}: ${spec.formula}. Нажми, чтобы сменить тип.`}
                      >
                        <span className="lgl-gate-name">{spec.name}</span>
                        <GateGlyph type={gate.type} />
                        <span className="lgl-gate-type">{gate.type}</span>
                        <span className="lgl-gate-readout" aria-hidden="true">
                          {outputWireValue === undefined ? '·' : outputWireValue ? 1 : 0}
                        </span>
                      </button>
                      {Array.from({ length: arity }).map((_, index) => {
                        const port: PortRef = { kind: 'gate', id: gate.id, port: 'in', index }
                        const isPending = Boolean(
                          pendingPort && portKey(pendingPort) === portKey(port),
                        )
                        return (
                          <button
                            key={`in-${gate.id}-${index}`}
                            type="button"
                            className={`lgl-port lgl-port-in${isPending ? ' is-pending' : ''}`}
                            style={portStyle(index)}
                            onClick={() => handlePortClick(port)}
                            disabled={phase === 'running'}
                            aria-label={`Вход ${index + 1} вентиля ${spec.name} №${gateIndex + 1}`}
                            aria-pressed={isPending}
                          >
                            <span aria-hidden="true">{index + 1}</span>
                          </button>
                        )
                      })}
                      <button
                        type="button"
                        className={`lgl-port lgl-port-out${
                          display?.gateValues[gate.id] ? ' is-hot' : ''
                        }${
                          pendingPort &&
                          portKey(pendingPort) ===
                            portKey({ kind: 'gate', id: gate.id, port: 'out' })
                            ? ' is-pending'
                            : ''
                        }`}
                        style={{ right: -PORT_SIZE / 2, top: 32 - PORT_SIZE / 2 }}
                        onClick={() => handlePortClick({ kind: 'gate', id: gate.id, port: 'out' })}
                        disabled={phase === 'running'}
                        aria-label={`Выход вентиля ${spec.name} №${gateIndex + 1}`}
                        aria-pressed={Boolean(
                          pendingPort &&
                            portKey(pendingPort) ===
                              portKey({ kind: 'gate', id: gate.id, port: 'out' }),
                        )}
                      />
                      <button
                        type="button"
                        className="lgl-gate-remove"
                        onClick={() => removeGate(gate.id)}
                        disabled={phase === 'running'}
                        aria-label={`Убрать вентиль ${spec.name} №${gateIndex + 1}`}
                        title="Убрать вентиль"
                      >
                        ×
                      </button>
                    </div>
                  )
                })}

                {level.outputs.map((label, index) => {
                  const top = lampTop(level.outputs.length, index)
                  const value = display?.outputs[index] ?? null
                  const fault = failedOutputs.includes(index)
                  const port: PortRef = { kind: 'lamp', index }
                  const isPending = Boolean(
                    pendingPort && portKey(pendingPort) === portKey(port),
                  )
                  return (
                    <div
                      key={`lamp-${label}`}
                      className={`lgl-lamp${value ? ' is-on' : ''}${fault ? ' is-fault' : ''}`}
                      style={{ left: LAMP_X, top, width: 54, height: LAMP_HEIGHT }}
                    >
                      <button
                        type="button"
                        className={`lgl-port lgl-port-lamp${isPending ? ' is-pending' : ''}`}
                        style={{ left: -PORT_SIZE / 2, top: LAMP_HEIGHT / 2 - PORT_SIZE / 2 }}
                        onClick={() => handlePortClick(port)}
                        disabled={phase === 'running'}
                        aria-label={`Вход лампы ${label}`}
                        aria-pressed={isPending}
                      />
                      <div
                        className="lgl-lamp-body"
                        role="img"
                        aria-label={`Лампа ${label}: ${
                          value === null ? 'нет сигнала' : value ? 'горит' : 'не горит'
                        }${fault ? ', ошибка' : ''}`}
                      >
                        <span className="lgl-lamp-bulb" aria-hidden="true" />
                        <span className="lgl-lamp-label">{label}</span>
                      </div>
                    </div>
                  )
                })}

                <div className="lgl-board-hole lgl-hole-1" aria-hidden="true" />
                <div className="lgl-board-hole lgl-hole-2" aria-hidden="true" />
                <div className="lgl-board-hole lgl-hole-3" aria-hidden="true" />
                <div className="lgl-board-hole lgl-hole-4" aria-hidden="true" />
              </div>
            </div>
          </div>

          <div className="lgl-console" role="status" aria-live="polite">
            <span className="lgl-console-mascot">
              <Mascot mood={mood} />
            </span>
            <p>{message}</p>
            <span className="lgl-console-phase">{phaseLabel(phase)}</span>
          </div>

          {wireCount > 0 && (
            <details className="lgl-wire-list">
              <summary>Провода · {wireCount}</summary>
              <ul>
                {circuit.wires.map((wire) => {
                  const label = `${portDescription(wire.from, circuit, level)} → ${portDescription(wire.to, circuit, level)}`
                  return (
                    <li key={wire.id}>
                      <span>{label}</span>
                      <button
                        type="button"
                        onClick={() => removeWire(wire.id)}
                        disabled={phase === 'running'}
                        aria-label={`Удалить провод: ${label}`}
                      >
                        ×
                      </button>
                    </li>
                  )
                })}
              </ul>
            </details>
          )}
        </section>

        <aside className="lgl-side">
          <section className="lgl-target-card" aria-labelledby="lgl-target-title">
            <header className="lgl-target-head">
              <div>
                <span className="lgl-kicker">Таблица истинности</span>
                <h2 id="lgl-target-title">{level.goal}</h2>
              </div>
              <span className="lgl-target-count">{level.target.length} строк</span>
            </header>
            <p className="lgl-target-note">
              Цель — что должна выдать схема. Схема — что она выдаёт. Строка с текущими
              входами подсвечена.
            </p>
            <TruthTable
              level={level}
              phase={phase}
              run={run}
              activeRow={activeRow}
              testInputs={testInputs}
              live={live}
            />
            <div className="lgl-target-foot">
              <span>3 ★ — не больше {level.parGates} вентилей</span>
              <span>{attempts > 0 ? `попыток: ${attempts}` : 'сборка'}</span>
            </div>
          </section>

          <section className="lgl-side-note" aria-label="Подсказка лаборанта">
            <Mascot mood="thinking" />
            <div>
              <span className="lgl-kicker">Если застрял</span>
              <p>{level.hint}</p>
            </div>
          </section>
        </aside>
      </div>

      {phase === 'failed' && run && (
        <section
          className="lgl-feedback is-fail"
          ref={feedbackRef}
          tabIndex={-1}
          aria-live="polite"
        >
          <div className="lgl-feedback-mark" aria-hidden="true">×</div>
          <div className="lgl-feedback-body">
            <span className="lgl-kicker">Проверка не прошла</span>
            <h2>
              {run.error
                ? 'Схема замкнулась'
                : firstFailure
                  ? `Строка ${(run.firstFailIndex >= 0 ? run.firstFailIndex : 0) + 1} не сошлась`
                  : 'Проверка не прошла'}
            </h2>
            <p>
              {run.error ??
                (firstFailure
                  ? failureText(level, firstFailure)
                  : 'Посмотри на красные строки и лампы.')}
            </p>
            {firstFailure && (
              <div className="lgl-feedback-bits" aria-label="Входы и сигналы ошибки">
                <span className="lgl-feedback-bits-label">Входы</span>
                <span className="lgl-feedback-bits-value">{rowInputsText(level, firstFailure.inputs)}</span>
                <span className="lgl-feedback-bits-label">Ждали</span>
                <span className="lgl-feedback-bits-value">{bitsText(firstFailure.expected)}</span>
                <span className="lgl-feedback-bits-label">Получили</span>
                <span className="lgl-feedback-bits-value">{bitsText(firstFailure.outputs)}</span>
              </div>
            )}
            <div className="lgl-feedback-hint">
              <b>Подсказка</b>
              <span>{level.hint}</span>
            </div>
            <div className="lgl-feedback-actions">
              <button type="button" className="lgl-button lgl-button-primary" onClick={checkCircuit}>
                Проверить снова
              </button>
              <button type="button" className="lgl-button lgl-button-quiet" onClick={clearCircuit}>
                Собрать заново
              </button>
              <button type="button" className="lgl-button lgl-button-quiet" onClick={onBack}>
                К карте
              </button>
            </div>
          </div>
        </section>
      )}

      {phase === 'solved' && run && result && (
        <section
          className="lgl-feedback is-solved"
          ref={feedbackRef}
          tabIndex={-1}
          aria-live="polite"
        >
          <div className="lgl-confetti" aria-hidden="true">
            {Array.from({ length: 20 }).map((_, index) => (
              <i key={index} style={{ '--i': index } as CSSProperties} />
            ))}
          </div>
          <div className="lgl-feedback-mark" aria-hidden="true">✓</div>
          <div className="lgl-feedback-body">
            <span className="lgl-kicker">Опыт принят</span>
            <h2>
              {result.stars === 3
                ? 'Чистая схема. Все строки сошлись.'
                : result.stars === 2
                  ? 'Работает. Можно собрать короче.'
                  : 'Сигнал есть. Схема тяжёлая.'}
            </h2>
            <p>{level.debrief}</p>
            <div className="lgl-result-stats">
              <div>
                <Stars value={result.stars} />
                <span>звёзды</span>
              </div>
              <div>
                <strong>{result.score}</strong>
                <span>/100</span>
              </div>
              <div>
                <strong>{run.gateCount}</strong>
                <span>вентилей при par {level.parGates}</span>
              </div>
            </div>
            <p className="lgl-result-tip">
              {result.stars === 3
                ? `Экономно: ровно ${run.gateCount} ${plural(run.gateCount, ['вентиль', 'вентиля', 'вентилей'])}.`
                : `До трёх звёзд не хватает ${Math.max(0, run.gateCount - level.parGates)} ${plural(Math.max(0, run.gateCount - level.parGates), ['вентиля', 'вентилей', 'вентилей'])}. Попробуй пересобрать.`}
            </p>
            <div className="lgl-feedback-actions">
              <button type="button" className="lgl-button lgl-button-primary" onClick={onNext}>
                {level.id === LOGIC_TOTAL_LEVELS ? 'К карте' : 'Следующий опыт'} <ArrowIcon />
              </button>
              <button type="button" className="lgl-button lgl-button-quiet" onClick={clearCircuit}>
                Пересобрать
              </button>
              <button type="button" className="lgl-button lgl-button-quiet" onClick={onBack}>
                К карте
              </button>
            </div>
          </div>
        </section>
      )}
    </main>
  )
}

export default function GameApp() {
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [progress, setProgress] = useState<LogicProgress>(() => loadLogicProgress())
  const [candidate, setCandidate] = useState<LogicProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'
    }
    const onHash = () => {
      setRoute(readRoute())
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveLogicProgress(progress)
  }, [progress])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'auto' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [route])

  useEffect(() => {
    if (!candidate && !importError) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setCandidate(null)
      setImportError('')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [candidate, importError])

  const activeLevel = route.name === 'play' ? findLogicLevel(route.levelId) : undefined
  const canPlay = activeLevel ? isLogicLevelUnlocked(progress, activeLevel.id) : false

  useEffect(() => {
    document.title = activeLevel
      ? `${activeLevel.title} — Logic Gate Lab — SkillForge`
      : 'Logic Gate Lab — SkillForge'
  }, [activeLevel])

  function play(levelId: number) {
    if (!isLogicLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function backToMap() {
    window.location.hash = HUB_HASH
  }

  function nextLevel() {
    if (!activeLevel) return
    if (activeLevel.id >= LOGIC_TOTAL_LEVELS) {
      backToMap()
      return
    }
    window.location.hash = playHash(activeLevel.id + 1)
  }

  function completeLevel(
    levelId: number,
    stars: 0 | 1 | 2 | 3,
    score: number,
    gates: number,
  ) {
    setProgress((current) => recordLogicCompletion(current, levelId, stars, score, gates))
  }

  function exportProgress() {
    const blob = new Blob([serializeLogicProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-logic-gate-lab-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  async function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) {
      setCandidate(null)
      setImportError('Файл больше 1 МБ. Это не похоже на файл прогресса.')
      return
    }
    try {
      const text = await file.text()
      setCandidate(parseLogicProgress(text))
      setImportError('')
    } catch (error) {
      setCandidate(null)
      setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) => (mode === 'replace' ? candidate : mergeLogicProgress(current, candidate)))
    setCandidate(null)
    setImportError('')
  }

  function trapDialogFocus(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== 'Tab') return
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    )
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
      return
    }
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <div className="lgl-shell">
      <header className="lgl-topbar">
        <a className="lgl-brand" href={HUB_HASH} aria-label="Logic Gate Lab — карта опытов">
          <span className="lgl-brand-mark" aria-hidden="true">LGL</span>
          <span>
            <b>Logic Gate Lab</b>
            <small>лаборатория логики</small>
          </span>
        </a>
        <span className="lgl-top-hint">Собери · Проверь · Упрости</span>
        <div className="lgl-top-actions">
          {route.name === 'play' && (
            <button type="button" className="lgl-button lgl-button-ghost" onClick={backToMap}>
              Карта
            </button>
          )}
          <button
            type="button"
            className="lgl-button lgl-button-ghost"
            onClick={() => fileRef.current?.click()}
          >
            Импорт
          </button>
          <button type="button" className="lgl-button lgl-button-ghost" onClick={exportProgress}>
            Экспорт
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="lgl-file"
            onChange={onImportFile}
            aria-label="Импорт прогресса Logic Gate Lab"
          />
        </div>
      </header>

      {route.name === 'play' && activeLevel && canPlay ? (
        <LevelScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={backToMap}
          onNext={nextLevel}
          onComplete={completeLevel}
        />
      ) : (
        <MapScreen
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={() => fileRef.current?.click()}
        />
      )}

      {(candidate || importError) && (
        <div className="lgl-modal-backdrop" role="presentation">
          <section
            className="lgl-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lgl-import-title"
            onKeyDown={trapDialogFocus}
          >
            <span className="lgl-kicker">JSON-прогресс</span>
            <h2 id="lgl-import-title">{importError ? 'Файл не подошёл' : 'Найден прогресс'}</h2>
            {importError ? (
              <p className="lgl-modal-error">{importError}</p>
            ) : (
              <p className="lgl-modal-copy">
                {Object.keys(candidate?.games['logic-gate-lab'].levels ?? {}).length}{' '}
                {plural(
                  Object.keys(candidate?.games['logic-gate-lab'].levels ?? {}).length,
                  ['уровень', 'уровня', 'уровней'],
                )}{' '}
                и {candidate?.games['logic-gate-lab'].achievements.length ?? 0} достижений.
                Слить с текущим прогрессом или заменить его?
              </p>
            )}
            <div className="lgl-modal-actions">
              {candidate && (
                <>
                  <button
                    type="button"
                    className="lgl-button lgl-button-primary"
                    onClick={() => applyImport('merge')}
                    autoFocus
                  >
                    Слить
                  </button>
                  <button
                    type="button"
                    className="lgl-button lgl-button-secondary"
                    onClick={() => applyImport('replace')}
                  >
                    Заменить
                  </button>
                </>
              )}
              <button
                type="button"
                className="lgl-button lgl-button-quiet"
                onClick={() => {
                  setCandidate(null)
                  setImportError('')
                }}
                autoFocus={Boolean(importError)}
              >
                {importError ? 'Закрыть' : 'Отмена'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

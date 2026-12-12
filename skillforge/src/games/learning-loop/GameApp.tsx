import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties, DragEvent, RefObject } from 'react'
import type {
  LearningProgress,
  LoopSummary,
  PracticeCard,
  WeekLevel,
  WeekPlan,
  WeekResult,
} from './types'
import {
  LEARNING_TOTAL_LEVELS,
  LEARNING_TOTAL_STARS,
  getLearningChapterLevels,
  learningChapters,
  learningLevels,
} from './levels'
import {
  DAY_LABELS,
  DAY_LONG,
  describeLoop,
  emptyPlan,
  findCard,
  normalizePlan,
  planFilled,
  simulateWeek,
} from './engine'
import {
  LEARNING_ACHIEVEMENTS,
  getLearningChapterCompleted,
  getLearningChapterStars,
  getLearningCompletedCount,
  getLearningGame,
  getLearningLevelProgress,
  getLearningNextLevel,
  getLearningStreak,
  getLearningTotalStars,
  isLearningLevelUnlocked,
  loadLearningProgress,
  mergeLearningProgress,
  parseLearningProgress,
  recordLearningAttempt,
  saveLearningProgress,
  serializeLearningProgress,
} from './progress'
import './styles.css'

type LearningRoute = { name: 'map' } | { name: 'play'; levelId: number }
type Phase = 'plan' | 'running' | 'result'
type MascotMood = 'calm' | 'focus' | 'tired' | 'happy'

const MAP_HASH = '#/games/learning-loop'

function readRoute(): LearningRoute {
  const hash = window.location.hash.replace(/^#/, '').replace(/\/+$/, '')
  const full = hash.match(/^\/games\/learning-loop\/play\/(\d+)$/)
  const short = hash.match(/^\/play\/(\d+)$/)
  const raw = full?.[1] ?? short?.[1]
  const levelId = raw ? Number(raw) : 0
  if (levelId >= 1 && levelId <= LEARNING_TOTAL_LEVELS) return { name: 'play', levelId }
  return { name: 'map' }
}

function playHash(levelId: number): string {
  return `#/games/learning-loop/play/${levelId}`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function weekWord(count: number): string {
  return plural(count, ['неделя', 'недели', 'недель'])
}

function pointWord(count: number): string {
  return plural(count, ['точка', 'точки', 'точек'])
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'll-star is-filled' : 'll-star'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="ll-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'll-arrow is-back' : 'll-arrow'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function Lock() {
  return (
    <svg className="ll-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function Check() {
  return (
    <svg className="ll-check-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4 4L19 6.5" />
    </svg>
  )
}

function Cross() {
  return (
    <svg className="ll-cross-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function Flame() {
  return (
    <svg className="ll-flame" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3c1.5 4 5.5 5.5 5.5 10a5.5 5.5 0 0 1-11 0c0-2.8 1.8-4.2 2.8-6.2.6 1.2 1.4 1.8 2.2 2.3.6-2 .4-4 .5-6.1z" />
    </svg>
  )
}

function LoopIcon() {
  return (
    <svg className="ll-loop-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 9a8 8 0 0 1 13.2-2.2L21 9M19 15a8 8 0 0 1-13.2 2.2L3 15" />
      <path d="M21 4v5h-5M3 20v-5h5" />
    </svg>
  )
}

function Mascot({ mood = 'calm' }: { mood?: MascotMood }) {
  return (
    <svg className={`ll-mascot is-${mood}`} viewBox="0 0 80 80" aria-hidden="true">
      <ellipse className="ll-mascot-shadow" cx="40" cy="72" rx="19" ry="4" />
      <path className="ll-mascot-tuft" d="M23 28L18 13l15 8z" />
      <path className="ll-mascot-tuft" d="M57 28l5-15-15 8z" />
      <ellipse className="ll-mascot-body" cx="40" cy="46" rx="24" ry="26" />
      <ellipse className="ll-mascot-belly" cx="40" cy="55" rx="15" ry="14" />
      <circle className="ll-mascot-eye-ring" cx="31" cy="39" r="8" />
      <circle className="ll-mascot-eye-ring" cx="49" cy="39" r="8" />
      <circle className="ll-mascot-eye" cx="31" cy="39" r="3.4" />
      <circle className="ll-mascot-eye" cx="49" cy="39" r="3.4" />
      <path className="ll-mascot-brow" d="M25 29c3-2 7-2 10 0M45 29c3-2 7-2 10 0" />
      <path className="ll-mascot-beak" d="M40 44l-4 4 4 4 4-4z" />
      <path className="ll-mascot-wing" d="M17 42c-3 8 0 16 7 19" />
      <path className="ll-mascot-wing" d="M63 42c3 8 0 16-7 19" />
      <path className="ll-mascot-feet" d="M32 70l-2 5M48 70l2 5" />
      <path className="ll-mascot-pencil" d="M61 20l6 6-9 9-6-6z" />
    </svg>
  )
}

function SkillTree({ progress }: { progress: LearningProgress }) {
  const completed = getLearningCompletedCount(progress)
  const next = getLearningNextLevel(progress)
  const leaves = learningLevels.map((level) => {
    const state = getLearningLevelProgress(progress, level.id)
    return {
      id: level.id,
      x: 100 + ((level.id - 1) % 4) * 34,
      y: 20 + Math.floor((level.id - 1) / 4) * 23,
      done: state.status === 'completed',
      current: level.id === next && state.status !== 'completed',
    }
  })

  return (
    <div className="ll-tree">
      <div className="ll-tree-head">
        <span className="ll-kicker">Дерево навыка</span>
        <b>
          {completed}/{LEARNING_TOTAL_LEVELS}
        </b>
      </div>
      <svg className="ll-tree-art" viewBox="0 0 240 90" aria-hidden="true">
        <path className="ll-tree-trunk" d="M26 88V44c0-10 7-18 17-18h20" />
        <path className="ll-tree-branch" d="M62 44h146" />
        <path className="ll-tree-branch" d="M62 44c8 0 12-23 20-23h16" />
        <path className="ll-tree-branch" d="M62 44c8 0 12 23 20 23h16" />
        {leaves.map((leaf) => (
          <g key={leaf.id}>
            <path className="ll-tree-twig" d={`M${leaf.x - 8} ${leaf.y}h8`} />
            <circle
              className={`ll-leaf${leaf.done ? ' is-done' : ''}${leaf.current ? ' is-current' : ''}`}
              cx={leaf.x}
              cy={leaf.y}
              r={leaf.current ? 6 : 4.5}
            />
          </g>
        ))}
      </svg>
      <p>Каждая неделя — лист. Собери все двенадцать, чтобы дерево зацвело.</p>
    </div>
  )
}

function MapScreen({
  progress,
  onPlay,
  onExport,
  onImport,
}: {
  progress: LearningProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: () => void
}) {
  const completed = getLearningCompletedCount(progress)
  const stars = getLearningTotalStars(progress)
  const nextId = getLearningNextLevel(progress)
  const next = learningLevels.find((level) => level.id === nextId) ?? learningLevels[0]
  const streak = getLearningStreak(progress)
  const earned = new Set(getLearningGame(progress).achievements)

  return (
    <main className="ll-map-main" id="ll-main">
      <section className="ll-hero">
        <div className="ll-hero-copy">
          <span className="ll-kicker">Семестр навыка · 12 недель</span>
          <h1>
            Двенадцать недель.
            <br />
            <em>Один навык.</em>
          </h1>
          <p>
            Ника учится SQL для продуктовой аналитики. Ты собираешь её неделю из
            практических карточек: теория, задача, повторение, отдых. Потом живёшь
            эту неделю и смотришь, что выросло, а что сгорело.
          </p>
          <div className="ll-hero-actions">
            <button
              type="button"
              className="ll-button ll-button-primary"
              onClick={() => onPlay(next.id)}
            >
              {completed === 0
                ? 'Собрать первую неделю'
                : completed === LEARNING_TOTAL_LEVELS
                  ? 'Переиграть экзамен'
                  : `Продолжить · неделя ${pad(next.id)}`}
              <Arrow />
            </button>
            <button type="button" className="ll-button ll-button-quiet" onClick={onImport}>
              Импорт
            </button>
            <button type="button" className="ll-button ll-button-quiet" onClick={onExport}>
              Экспорт
            </button>
          </div>
          <div className="ll-hero-stats">
            <div>
              <strong>
                {completed}/{LEARNING_TOTAL_LEVELS}
              </strong>
              <span>недель прожито</span>
            </div>
            <div>
              <strong>
                {stars}/{LEARNING_TOTAL_STARS}
              </strong>
              <span>звёзд собрано</span>
            </div>
            <div>
              <strong>
                <Flame /> {streak}
              </strong>
              <span>{streak === 0 ? 'серия ещё не начата' : `${weekWord(streak)} подряд`}</span>
            </div>
          </div>
          <p className="ll-hero-legend">
            Цель: 100 навыка к неделе 12 без выгорания. Звёзды: удержание · регулярность · КПД.
          </p>
        </div>

        <aside className="ll-hero-aside">
          <div className="ll-hero-pin" aria-hidden="true">
            <span>Семестр</span>
            <b>12</b>
            <small>недель</small>
          </div>
          <div className="ll-hero-mascot">
            <Mascot mood={completed === LEARNING_TOTAL_LEVELS ? 'happy' : 'calm'} />
            <span>Байт, учебный совёнок</span>
          </div>
          <SkillTree progress={progress} />
          <div className="ll-next-card">
            <span className="ll-kicker">Следующая неделя</span>
            <h2>{next.title}</h2>
            <p>{next.objective}</p>
            <div className="ll-next-meta">
              <span>Глава {next.chapter}</span>
              <span>{next.slots} {plural(next.slots, ['слот', 'слота', 'слотов'])}</span>
              <span>{next.dueReviews} {plural(next.dueReviews, ['долг', 'долга', 'долгов'])}</span>
            </div>
          </div>
        </aside>
      </section>

      <section className="ll-chapters" aria-label="Карта семестра">
        {learningChapters.map((chapter) => {
          const chapterLevels = getLearningChapterLevels(chapter.id)
          const chapterStars = getLearningChapterStars(progress, chapter.id)
          const chapterDone = getLearningChapterCompleted(progress, chapter.id)
          return (
            <article className="ll-chapter" key={chapter.id}>
              <header className="ll-chapter-head">
                <div>
                  <span className="ll-kicker">Глава {chapter.id}</span>
                  <h2>{chapter.title.replace(/^Глава \d+ · /, '')}</h2>
                  <p>{chapter.subtitle}</p>
                </div>
                <div className="ll-chapter-score">
                  <span>
                    {chapterDone}/4 · {chapterStars}/12
                  </span>
                  <Stars
                    value={Math.round(chapterStars / 4)}
                    label={`${chapterStars} из 12 звёзд в главе`}
                  />
                </div>
              </header>
              <div className="ll-week-row">
                {chapterLevels.map((level) => {
                  const unlocked = isLearningLevelUnlocked(progress, level.id)
                  const state = getLearningLevelProgress(progress, level.id)
                  const isCurrent =
                    level.id === nextId && unlocked && state.status !== 'completed'
                  const statusText =
                    state.status === 'completed'
                      ? 'Пройдена'
                      : unlocked
                        ? 'Доступна'
                        : 'Закрыта'
                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={`ll-week-tile${state.status === 'completed' ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}${!unlocked ? ' is-locked' : ''}`}
                      onClick={() => onPlay(level.id)}
                      disabled={!unlocked}
                      aria-label={`Неделя ${level.id}: ${level.title}. ${statusText}.`}
                    >
                      <span className="ll-week-index">Неделя {pad(level.id)}</span>
                      <span className="ll-week-title">{level.title}</span>
                      <span className="ll-week-foot">
                        {unlocked ? (
                          <Stars value={state.stars} label={`${state.stars} из 3 звёзд`} />
                        ) : (
                          <Lock />
                        )}
                        <span>{state.status === 'completed' ? 'прожита' : unlocked ? 'играть' : 'закрыта'}</span>
                      </span>
                      {level.boss && <span className="ll-week-boss">Босс</span>}
                      {isCurrent && <span className="ll-week-here">ты здесь</span>}
                    </button>
                  )
                })}
              </div>
            </article>
          )
        })}
      </section>

      <section className="ll-shelf" aria-labelledby="ll-shelf-title">
        <header className="ll-shelf-head">
          <div>
            <span className="ll-kicker">Полка семестра</span>
            <h2 id="ll-shelf-title">Достижения</h2>
          </div>
          <p>Они не дают навыка. Они напоминают, что петля собирается из недель.</p>
        </header>
        <ul className="ll-badges">
          {LEARNING_ACHIEVEMENTS.map((achievement) => {
            const unlocked = earned.has(achievement.id)
            return (
              <li key={achievement.id} className={unlocked ? 'll-badge is-earned' : 'll-badge'}>
                <span className="ll-badge-mark" aria-hidden="true">
                  {unlocked ? '★' : '·'}
                </span>
                <span>
                  <b>{achievement.title}</b>
                  <small>{achievement.detail}</small>
                </span>
              </li>
            )
          })}
        </ul>
      </section>
    </main>
  )
}

function Meter({
  label,
  value,
  target,
  tone,
  hint,
}: {
  label: string
  value: number
  target?: number
  tone: 'skill' | 'retention' | 'energy' | 'consistency'
  hint?: string
}) {
  return (
    <div className={`ll-meter is-${tone}`}>
      <div className="ll-meter-label">
        <span>{label}</span>
        <b>
          {value}
          {target !== undefined && <small> / {target}</small>}
        </b>
      </div>
      <div
        className="ll-meter-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={target !== undefined ? `${value} из ${target} цели` : `${value} из 100`}
      >
        <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
        {target !== undefined && (
          <i className="ll-meter-target" style={{ left: `${Math.min(99, target)}%` }} />
        )}
      </div>
      {hint && <span className="ll-meter-hint">{hint}</span>}
    </div>
  )
}

function LoopPanel({ loop }: { loop: LoopSummary }) {
  const nodes = [0, 1, 2, 3, 4, 5, 6]
  return (
    <div className={`ll-loop is-${loop.tone}`}>
      <div className="ll-loop-head">
        <span className="ll-kicker">
          <LoopIcon /> Петля повторений
        </span>
        <b>{loop.reviewDays.length} {pointWord(loop.reviewDays.length)}</b>
      </div>
      <div className="ll-loop-track" aria-hidden="true">
        {nodes.map((day) => {
          const review = loop.reviewDays.find((point) => point.day === day)
          const echo = loop.echoDays.includes(day)
          return (
            <span
              key={day}
              className={`ll-loop-node${review ? ' is-review' : ''}${echo ? ' is-echo' : ''}`}
            >
              <i />
              <small>{DAY_LABELS[day]}</small>
            </span>
          )
        })}
      </div>
      <p>{loop.status}</p>
      {loop.echoDays.length > 0 && (
        <span className="ll-loop-echo">
          Возвраты: {loop.echoDays.map((day) => DAY_LABELS[day]).join(', ')}
        </span>
      )}
    </div>
  )
}

function CardTile({
  card,
  placed,
  armed,
  disabled,
  onPick,
  onDragStart,
}: {
  card: PracticeCard
  placed: boolean
  armed: boolean
  disabled: boolean
  onPick: () => void
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
}) {
  const energy = card.effect.energy
  return (
    <button
      type="button"
      className={`ll-card is-${card.kind}${placed ? ' is-placed' : ''}${armed ? ' is-armed' : ''}`}
      onClick={onPick}
      disabled={disabled}
      aria-pressed={placed || armed}
      aria-label={`Карточка: ${card.title}. ${card.detail} ${card.minutes > 0 ? `${card.minutes} минут.` : ''} ${energy < 0 ? `Стоит ${Math.abs(energy)} энергии.` : `Даёт ${energy} энергии.`}${placed ? ' Уже в плане.' : ''}`}
      draggable={!disabled}
      onDragStart={onDragStart}
    >
      <span className="ll-card-top">
        <span className="ll-card-kind">{cardKindLabel(card.kind)}</span>
        <span className={`ll-card-energy${energy > 0 ? ' is-plus' : ''}`}>
          {energy > 0 ? `+${energy}` : energy} э
        </span>
      </span>
      <b className="ll-card-title">{card.title}</b>
      <span className="ll-card-detail">{card.detail}</span>
      <span className="ll-card-effects">
        {card.effect.skill > 0 && <em>+{card.effect.skill} нав</em>}
        {card.effect.retention > 0 && <em>+{card.effect.retention} уд</em>}
        {card.effect.consistency > 0 && <em>+{card.effect.consistency} рег</em>}
        {card.effect.retention < 0 && <em className="is-bad">{card.effect.retention} уд</em>}
        {card.effect.consistency < 0 && <em className="is-bad">{card.effect.consistency} рег</em>}
      </span>
      {card.requiresSkill !== undefined && (
        <span className="ll-card-req">нужно {card.requiresSkill} навыка</span>
      )}
      {card.kind === 'exam' && <span className="ll-card-req">сила зависит от удержания</span>}
      {placed && <span className="ll-card-flag">в плане</span>}
    </button>
  )
}

function cardKindLabel(kind: PracticeCard['kind']): string {
  if (kind === 'theory') return 'теория'
  if (kind === 'practice') return 'практика'
  if (kind === 'review') return 'повторение'
  if (kind === 'project') return 'проект'
  if (kind === 'rest') return 'отдых'
  return 'экзамен'
}

function WeekScreen({
  level,
  progress,
  onBack,
  onNext,
  onAttempt,
}: {
  level: WeekLevel
  progress: LearningProgress
  onBack: () => void
  onNext: () => void
  onAttempt: (levelId: number, stars: 0 | 1 | 2 | 3, score: number) => void
}) {
  const [plan, setPlan] = useState<WeekPlan>(() => emptyPlan(level))
  const [phase, setPhase] = useState<Phase>('plan')
  const [run, setRun] = useState<WeekResult | null>(null)
  const [visibleDay, setVisibleDay] = useState(0)
  const [armed, setArmed] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [errorFlash, setErrorFlash] = useState(false)
  const resultRef = useRef<HTMLElement>(null)
  const slotRefs = useRef<Array<HTMLButtonElement | null>>([])
  const recordedRef = useRef(false)
  const attemptCallback = useRef(onAttempt)

  const saved = getLearningLevelProgress(progress, level.id)
  const chapter = learningChapters.find((item) => item.id === level.chapter)
  const loop = useMemo(() => describeLoop(level, plan), [level, plan])
  const filled = planFilled(plan)

  useEffect(() => {
    attemptCallback.current = onAttempt
  }, [onAttempt])

  const liveDay = phase === 'plan' ? null : run?.days[visibleDay] ?? null
  const metrics =
    phase === 'result' && run
      ? run.final
      : liveDay
        ? {
            skill: liveDay.skill,
            retention: liveDay.retention,
            energy: liveDay.energy,
            consistency: liveDay.consistency,
          }
        : level.baseline

  const mascotMood: MascotMood =
    phase === 'running'
      ? metrics.energy < 30
        ? 'tired'
        : 'focus'
      : phase === 'result' && run
        ? run.goalMet
          ? 'happy'
          : run.burnout
            ? 'tired'
            : 'focus'
        : 'calm'

  useEffect(() => {
    if (phase !== 'running' || !run) return
    let index = 0
    const timer = window.setInterval(() => {
      index += 1
      if (index >= run.days.length) {
        window.clearInterval(timer)
        setVisibleDay(run.days.length - 1)
        setPhase('result')
        if (!recordedRef.current) {
          recordedRef.current = true
          attemptCallback.current(level.id, run.stars, run.score)
        }
        window.setTimeout(() => resultRef.current?.focus(), 30)
      } else {
        setVisibleDay(index)
      }
    }, 430)
    return () => window.clearInterval(timer)
  }, [phase, run, level.id])

  function resetToPlanning() {
    if (phase === 'running') return
    if (phase === 'result') {
      setPhase('plan')
      setRun(null)
      setVisibleDay(0)
      recordedRef.current = false
      setMessage('')
    }
  }

  function placeCard(cardId: string, slotIndex: number) {
    if (phase === 'running') return
    resetToPlanning()
    setPlan((current) => {
      const next = normalizePlan(level, current)
      const existing = next.indexOf(cardId)
      if (existing >= 0) next[existing] = null
      next[slotIndex] = cardId
      return next
    })
    setArmed(null)
    setMessage(`${findCard(level, cardId)?.title ?? 'Карточка'} встала в ${DAY_LONG[level.slotDays[slotIndex]]}.`)
  }

  function removeAt(slotIndex: number) {
    if (phase === 'running') return
    resetToPlanning()
    setPlan((current) => {
      const next = [...current]
      next[slotIndex] = null
      return next
    })
    setMessage('Слот снова свободен.')
  }

  function pickCard(cardId: string) {
    if (phase === 'running') return
    resetToPlanning()
    if (plan.includes(cardId)) {
      removeAt(plan.indexOf(cardId))
      return
    }
    if (armed === cardId) {
      const empty = plan.findIndex((id) => id === null)
      if (empty < 0) {
        setMessage('Все дни заняты. Освободи слот или перетащи карточку.')
        setErrorFlash(true)
        window.setTimeout(() => setErrorFlash(false), 320)
        return
      }
      placeCard(cardId, empty)
      return
    }
    setArmed(cardId)
    setMessage(
      `Выбрана карточка «${findCard(level, cardId)?.title ?? ''}». Нажми на день в календаре или ещё раз на карточку.`,
    )
    const empty = plan.findIndex((id) => id === null)
    if (empty >= 0) {
      window.setTimeout(() => slotRefs.current[empty]?.focus(), 20)
    }
  }

  function handleSlotClick(slotIndex: number) {
    if (phase === 'running') return
    if (plan[slotIndex]) {
      removeAt(slotIndex)
      return
    }
    if (!armed) {
      setMessage('Сначала выбери карточку внизу, потом день в календаре.')
      return
    }
    placeCard(armed, slotIndex)
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>, slotIndex: number) {
    event.preventDefault()
    const cardId = event.dataTransfer.getData('text/plain') || dragging
    setDragging(null)
    if (!cardId || !findCard(level, cardId)) return
    placeCard(cardId, slotIndex)
  }

  function startWeek() {
    if (phase === 'running') return
    const normalized = normalizePlan(level, plan)
    const result = simulateWeek(level, normalized)
    setRun(result)
    setVisibleDay(0)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setVisibleDay(result.days.length - 1)
      setPhase('result')
      recordedRef.current = true
      attemptCallback.current(level.id, result.stars, result.score)
      window.setTimeout(() => resultRef.current?.focus(), 20)
      return
    }
    setPhase('running')
    setMessage(result.goalMet ? 'Неделя пошла. Смотри, как двигаются метры.' : 'Неделя пошла. Посмотрим, где сорвётся.')
  }

  function replay() {
    setPlan(emptyPlan(level))
    setPhase('plan')
    setRun(null)
    setVisibleDay(0)
    setArmed(null)
    setMessage('')
    recordedRef.current = false
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function clearPlan() {
    if (phase === 'running') return
    resetToPlanning()
    setPlan(emptyPlan(level))
    setArmed(null)
    setMessage('Доска очищена. Можно собрать неделю заново.')
  }

  const dayStates = level.slotDays.map((day, index) => ({ day, index }))
  const eventByDay = new Map(level.events.map((event) => [event.day, event]))

  return (
    <main className="ll-week-main" id="ll-main">
      <header className="ll-week-head">
        <button type="button" className="ll-back" onClick={onBack}>
          <Arrow back /> Карта
        </button>
        <div className="ll-week-meta">
          <span>Глава {level.chapter}</span>
          <span>·</span>
          <span>
            Неделя {pad(level.id)} / {LEARNING_TOTAL_LEVELS}
          </span>
        </div>
        <div className="ll-week-best">
          {saved.status === 'completed' ? (
            <>
              <Stars value={saved.stars} />
              <span>{saved.bestScore}/100</span>
            </>
          ) : (
            <span>
              {saved.attempts > 0
                ? `${saved.attempts} ${plural(saved.attempts, ['попытка', 'попытки', 'попыток'])}`
                : 'первая попытка'}
            </span>
          )}
        </div>
      </header>

      <section className="ll-brief">
        <div className="ll-brief-mascot">
          <Mascot mood={mascotMood} />
          <span>Байт</span>
        </div>
        <div className="ll-brief-copy">
          <span className="ll-kicker">
            {chapter ? chapter.title : `Глава ${level.chapter}`} · неделя {pad(level.id)}
          </span>
          <h1>{level.title}</h1>
          <p>{level.brief}</p>
          <div className="ll-brief-chips">
            <span>
              <b>Цель:</b> {level.objective}
            </span>
            <span className={level.dueReviews > 0 ? 'is-debt' : ''}>
              <b>Долг:</b> {level.dueReviews} {plural(level.dueReviews, ['повторение', 'повторения', 'повторений'])}
            </span>
          </div>
          <details className="ll-brief-details">
            <summary>Правило недели и подсказка</summary>
            <p>{level.rule}</p>
            <p>{level.hint}</p>
          </details>
        </div>
      </section>

      <section className="ll-board" aria-label="Доска недели">
        <header className="ll-board-head">
          <div>
            <span className="ll-kicker">Семестровая доска</span>
            <h2>
              Неделя {pad(level.id)} <small>· {level.slots} {plural(level.slots, ['слот', 'слота', 'слотов'])}</small>
            </h2>
          </div>
          <div
            className={`ll-debt${level.dueReviews > 0 ? ' is-open' : ''}${level.dueReviews > 0 && loop.reviewDays.length === 0 ? ' is-warning' : ''}`}
          >
            <LoopIcon />
            <span>
              {level.dueReviews > 0
                ? `${level.dueReviews} ${plural(level.dueReviews, ['старое повторение', 'старых повторения', 'старых повторений'])} · ${loop.reviewDays.length > 0 ? 'в петле' : 'не закрыто'}`
                : 'долга нет'}
            </span>
          </div>
        </header>

        <div className="ll-board-grid">
          <div className="ll-calendar-wrap">
            <div className="ll-week-scroll">
              <div className="ll-week-grid">
                {Array.from({ length: 7 }, (_, day) => {
                  const slot = dayStates.find((item) => item.day === day)
                  const card = slot ? findCard(level, plan[slot.index]) : undefined
                  const echo = loop.echoDays.includes(day)
                  const event = eventByDay.get(day)
                  const isToday = phase !== 'plan' && liveDay?.day === day
                  const snapshot =
                    run && phase !== 'plan' && day <= visibleDay ? run.days[day] ?? null : null
                  return (
                    <div
                      className={`ll-day${slot ? ' is-slot' : ''}${isToday ? ' is-today' : ''}${event ? ' has-event' : ''}`}
                      key={day}
                    >
                      <span className="ll-day-name">
                        <b>{DAY_LABELS[day]}</b>
                        <small>{pad(day + 1)}</small>
                      </span>
                      {slot ? (
                        <button
                          type="button"
                          ref={(node) => {
                            slotRefs.current[slot.index] = node
                          }}
                          className={`ll-drop${card ? ` has-card is-${card.kind}` : ''}${armed ? ' is-ready' : ''}${dragging ? ' is-over' : ''}`}
                          onClick={() => handleSlotClick(slot.index)}
                          onDragOver={(event) => {
                            event.preventDefault()
                            event.dataTransfer.dropEffect = 'move'
                          }}
                          onDrop={(event) => handleDrop(event, slot.index)}
                          disabled={phase === 'running'}
                          aria-label={
                            card
                              ? `${DAY_LONG[day]}: ${card.title}. Убрать карточку.`
                              : `${DAY_LONG[day]}: пустой слот.${armed ? ` Поставить ${findCard(level, armed)?.title ?? 'карточку'}.` : ' Сначала выбери карточку.'}`
                          }
                        >
                          {card ? (
                            <>
                              <span className="ll-drop-kind">{cardKindLabel(card.kind)}</span>
                              <b>{card.title}</b>
                              <span className="ll-drop-energy">
                                {card.effect.energy > 0 ? `+${card.effect.energy}` : card.effect.energy} энергии
                              </span>
                              <span className="ll-drop-x" aria-hidden="true">
                                ×
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="ll-drop-plus" aria-hidden="true">
                                +
                              </span>
                              <span>перетащи карточку</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <span className="ll-day-rest">
                          {event ? 'событие' : echo ? 'возврат' : 'восстановление'}
                        </span>
                      )}
                      {echo && <span className="ll-echo">↺ повтор</span>}
                      {event && (
                        <span className="ll-day-event" title={`${event.title}: ${event.detail}`}>
                          {event.title}
                        </span>
                      )}
                      {snapshot && (
                        <span className="ll-day-snapshot">
                          {snapshot.skill} нав · {snapshot.energy} э
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="ll-stats">
              <Meter label="Навык" value={metrics.skill} target={level.targets.skill} tone="skill" />
              <Meter
                label="Удержание"
                value={metrics.retention}
                target={level.targets.retention}
                tone="retention"
              />
              <Meter
                label="Энергия"
                value={metrics.energy}
                tone="energy"
                hint={metrics.energy < 30 ? 'на грани' : metrics.energy < 50 ? 'береги силы' : 'есть запас'}
              />
              <Meter
                label="Регулярность"
                value={metrics.consistency}
                target={level.targets.consistency}
                tone="consistency"
              />
            </div>

            <div className="ll-target-line">
              <span>Цель недели: навык ≥ {level.targets.skill}</span>
              <span>удержание ≥ {level.targets.retention}</span>
              <span>КПД ≥ {level.targets.efficiency}</span>
            </div>
          </div>

          <aside className="ll-board-side">
            <LoopPanel loop={loop} />
            <div className="ll-rule-note">
              <span className="ll-kicker">Правило</span>
              <p>{level.rule}</p>
            </div>
            <div className="ll-mascot-note">
              <Mascot mood={mascotMood} />
              <p>
                {phase === 'running'
                  ? 'Байт листает карточки и следит за энергией.'
                  : phase === 'result' && run
                    ? run.goalMet
                      ? 'Байт доволен: петля выдержала неделю.'
                      : 'Байт показывает, где план просел. Переиграй.'
                    : 'Байт ждёт план. Сначала выбери карточки, потом жми «Прожить неделю».'}
              </p>
            </div>
          </aside>
        </div>

        <div className="ll-run-row">
          <p className="ll-run-hint" aria-live="polite">
            {phase === 'running'
              ? `${DAY_LONG[Math.min(visibleDay, 6)]}. ${liveDay?.notes[0] ?? 'Метры двигаются, календарь листается.'}`
              : message ||
                (filled === 0
                  ? 'Пустая неделя тоже результат. Но сначала попробуй собрать хотя бы один день.'
                  : `Занято ${filled} из ${level.slots}. Можно прожить неделю.`)}
          </p>
          <div className="ll-run-actions">
            {phase === 'result' ? (
              <>
                <button type="button" className="ll-button ll-button-quiet" onClick={replay}>
                  Прожить иначе
                </button>
                <button
                  type="button"
                  className="ll-button ll-button-primary"
                  onClick={run?.goalMet && level.id < LEARNING_TOTAL_LEVELS ? onNext : onBack}
                >
                  {run?.goalMet && level.id < LEARNING_TOTAL_LEVELS
                    ? 'Следующая неделя'
                    : run?.goalMet
                      ? 'К карте'
                      : 'К карте'}
                  <Arrow />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="ll-button ll-button-quiet"
                  onClick={clearPlan}
                  disabled={phase === 'running' || filled === 0}
                >
                  Очистить
                </button>
                <button
                  type="button"
                  className={`ll-button ll-button-primary ll-run${errorFlash ? ' is-flash' : ''}`}
                  onClick={startWeek}
                  disabled={phase === 'running'}
                >
                  {phase === 'running' ? 'Неделя идёт…' : 'Прожить неделю'}
                  <span className="ll-play" aria-hidden="true">
                    ▶
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="ll-hand" aria-label="Карточки практики">
        <header className="ll-hand-head">
          <div>
            <span className="ll-kicker">Карточки недели</span>
            <h2>Собери практику</h2>
          </div>
          <p>
            Перетащи карточку в день. Или нажми на неё, потом на слот. В руке {level.hand.length}{' '}
            {plural(level.hand.length, ['карточка', 'карточки', 'карточек'])}.
          </p>
        </header>
        <div className="ll-hand-grid">
          {level.hand.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              placed={plan.includes(card.id)}
              armed={armed === card.id}
              disabled={phase === 'running'}
              onPick={() => pickCard(card.id)}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', card.id)
                event.dataTransfer.effectAllowed = 'move'
                setDragging(card.id)
                if (armed) setArmed(null)
              }}
            />
          ))}
        </div>
      </section>

      {phase === 'result' && run && (
        <ResultPanel
          level={level}
          run={run}
          resultRef={resultRef}
          onReplay={replay}
          onBack={onBack}
          onNext={onNext}
        />
      )}
    </main>
  )
}

function ResultPanel({
  level,
  run,
  resultRef,
  onReplay,
  onBack,
  onNext,
}: {
  level: WeekLevel
  run: WeekResult
  resultRef: RefObject<HTMLElement | null>
  onReplay: () => void
  onBack: () => void
  onNext: () => void
}) {
  const criteria = [
    {
      id: 'retention',
      label: 'Удержание',
      value: run.final.retention,
      target: level.targets.retention,
      met: run.criteria.retention,
    },
    {
      id: 'consistency',
      label: 'Регулярность',
      value: run.final.consistency,
      target: level.targets.consistency,
      met: run.criteria.consistency,
    },
    {
      id: 'efficiency',
      label: 'КПД',
      value: run.efficiency,
      target: level.targets.efficiency,
      met: run.criteria.efficiency,
    },
  ]
  const highlights = run.log.filter((entry) => entry.tone !== 'neutral').slice(0, 8)

  return (
    <section
      className={`ll-result${run.goalMet ? ' is-pass' : ' is-fail'}${run.burnout ? ' is-burnout' : ''}`}
      ref={resultRef}
      tabIndex={-1}
      aria-live="polite"
      aria-labelledby="ll-result-title"
    >
      {run.goalMet && run.stars >= 2 && (
        <div className="ll-confetti" aria-hidden="true">
          {Array.from({ length: 14 }, (_, index) => (
            <i key={index} style={{ '--i': index } as CSSProperties} />
          ))}
        </div>
      )}
      <div className="ll-result-top">
        <div>
          <span className="ll-kicker">
            {run.goalMet ? 'Неделя прожита' : 'Неделя не засчитана'} · {level.title}
          </span>
          <h2 id="ll-result-title">{run.headline}</h2>
          <p>{run.verdict}</p>
        </div>
        <div className="ll-result-score">
          <Stars value={run.stars} />
          <strong>{run.score}</strong>
          <span>/100</span>
        </div>
      </div>

      <div className="ll-result-metrics">
        <div>
          <span>Навык</span>
          <b>
            {run.final.skill}
            <small> / {level.targets.skill}</small>
          </b>
        </div>
        <div>
          <span>Удержание</span>
          <b>{run.final.retention}</b>
        </div>
        <div>
          <span>Энергия</span>
          <b>{run.final.energy}</b>
        </div>
        <div>
          <span>КПД</span>
          <b>{run.efficiency}</b>
        </div>
      </div>

      <div className="ll-criteria">
        {criteria.map((criterion) => (
          <div className={criterion.met ? 'll-criterion is-met' : 'll-criterion'} key={criterion.id}>
            <span className="ll-criterion-mark" aria-hidden="true">
              {criterion.met ? <Check /> : <Cross />}
            </span>
            <span>
              <b>{criterion.label}</b>
              <small>
                {criterion.value} / цель {criterion.target}
              </small>
            </span>
            <em>{criterion.met ? 'зачёт' : 'недобор'}</em>
          </div>
        ))}
      </div>

      <div className="ll-result-grid">
        <div className="ll-result-card">
          <span className="ll-kicker">Что сработало</span>
          {highlights.length > 0 ? (
            <ul className="ll-result-list">
              {highlights.map((entry, index) => (
                <li className={`is-${entry.tone}`} key={`${entry.day}-${index}`}>
                  <b>{DAY_LABELS[entry.day]}</b>
                  <span>{entry.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>Тихая неделя без взрывов. Тоже результат.</p>
          )}
        </div>
        <div className="ll-result-card">
          <span className="ll-kicker">Петля</span>
          <p>
            {run.reviewEchoes > 0
              ? `Повторения вернулись ${run.reviewEchoes} ${plural(run.reviewEchoes, ['раз', 'раза', 'раз'])}. ${run.spaced ? 'Интервалы сработали.' : run.crammed ? 'Точки стояли слишком близко.' : 'Петля держится на одной точке.'}`
              : 'Повторений не было. Удержание живёт на честном слове.'}
          </p>
          {run.missedReviews > 0 && (
            <p className="ll-warn-text">
              Просрочено {run.missedReviews} {plural(run.missedReviews, ['повторение', 'повторения', 'повторений'])}.
              Долг переносится дальше.
            </p>
          )}
          {level.examCardId && (
            <p className={run.examOnTime ? 'll-good-text' : 'll-warn-text'}>
              {run.examOnTime
                ? 'Экзамен сдан в воскресенье.'
                : 'Экзамен не сдан: он должен стоять в конце недели.'}
            </p>
          )}
          {run.burnout && <p className="ll-warn-text">Выгорание: неделя оборвалась.</p>}
        </div>
      </div>

      <details className="ll-diary">
        <summary>Дневник недели</summary>
        <ol>
          {run.log.map((entry, index) => (
            <li className={`is-${entry.tone}`} key={`${entry.day}-${index}`}>
              <b>{DAY_LABELS[entry.day]}</b>
              <span>{entry.text}</span>
            </li>
          ))}
        </ol>
      </details>

      <div className="ll-result-actions">
        {run.goalMet ? (
          <>
            {level.id < LEARNING_TOTAL_LEVELS && (
              <button type="button" className="ll-button ll-button-primary" onClick={onNext}>
                Следующая неделя <Arrow />
              </button>
            )}
            <button type="button" className="ll-button ll-button-quiet" onClick={onBack}>
              К карте
            </button>
            <button type="button" className="ll-button ll-button-quiet" onClick={onReplay}>
              Переиграть
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ll-button ll-button-primary" onClick={onReplay}>
              Переиграть неделю
            </button>
            <button type="button" className="ll-button ll-button-quiet" onClick={onBack}>
              К карте
            </button>
          </>
        )}
      </div>
      <p className="ll-debrief">{level.debrief}</p>
    </section>
  )
}

export default function LearningLoopApp() {
  const [route, setRoute] = useState<LearningRoute>(() => readRoute())
  const [progress, setProgress] = useState<LearningProgress>(() => loadLearningProgress())
  const [candidate, setCandidate] = useState<LearningProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveLearningProgress(progress)
  }, [progress])

  useEffect(() => {
    if (!candidate && !importError) return
    dialogRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCandidate(null)
        setImportError('')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [candidate, importError])

  const activeLevel =
    route.name === 'play' ? learningLevels.find((level) => level.id === route.levelId) : undefined
  const canPlay = activeLevel ? isLearningLevelUnlocked(progress, activeLevel.id) : false

  const play = useCallback((levelId: number) => {
    window.location.hash = playHash(levelId)
  }, [])

  const backToMap = useCallback(() => {
    window.location.hash = MAP_HASH
  }, [])

  const nextLevel = useCallback(() => {
    if (!activeLevel) return
    const next = Math.min(activeLevel.id + 1, LEARNING_TOTAL_LEVELS)
    window.location.hash = next === activeLevel.id ? MAP_HASH : playHash(next)
  }, [activeLevel])

  const recordAttempt = useCallback(
    (levelId: number, stars: 0 | 1 | 2 | 3, score: number) => {
      setProgress((current) => recordLearningAttempt(current, levelId, stars, score))
    },
    [],
  )

  function exportProgress() {
    const blob = new Blob([serializeLearningProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-learning-loop-progress.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        setCandidate(parseLearningProgress(String(reader.result ?? '')))
        setImportError('')
      } catch (error) {
        setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
      }
    }
    reader.readAsText(file)
  }

  const importedLevels = candidate
    ? Object.keys(candidate.games['learning-loop'].levels).length
    : 0

  return (
    <div className="ll-shell">
      <header className="ll-topbar">
        <a className="ll-brand" href="#/">
          <span className="ll-brand-mark">LL</span>
          <span>
            <b>Learning Loop</b>
            <small>семестр навыка</small>
          </span>
        </a>
        <div className="ll-topbar-hint">Собери неделю. Проживи. Вернись.</div>
        <div className="ll-topbar-actions">
          <button type="button" className="ll-button ll-button-quiet" onClick={() => fileRef.current?.click()}>
            Импорт
          </button>
          <button type="button" className="ll-button ll-button-quiet" onClick={exportProgress}>
            Экспорт
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="ll-file"
            onChange={onImportFile}
            aria-label="Импорт прогресса Learning Loop"
          />
        </div>
      </header>

      {route.name === 'play' && activeLevel && canPlay ? (
        <WeekScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={backToMap}
          onNext={nextLevel}
          onAttempt={recordAttempt}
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
        <div className="ll-modal-backdrop" role="presentation">
          <section
            className="ll-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ll-import-title"
            ref={dialogRef}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setCandidate(null)
                setImportError('')
              }
            }}
          >
            <span className="ll-kicker">JSON-прогресс</span>
            <h2 id="ll-import-title">{importError ? 'Файл не подошёл' : 'Найден прогресс'}</h2>
            {importError ? (
              <p className="ll-modal-copy">{importError}</p>
            ) : (
              <p className="ll-modal-copy">
                В файле {importedLevels} {plural(importedLevels, ['запись', 'записи', 'записей'])} о неделях.
                Слить с текущим прогрессом или заменить его?
              </p>
            )}
            <div className="ll-modal-actions">
              {candidate && (
                <>
                  <button
                    type="button"
                    className="ll-button ll-button-primary"
                    onClick={() => {
                      setProgress((current) => mergeLearningProgress(current, candidate))
                      setCandidate(null)
                    }}
                  >
                    Слить
                  </button>
                  <button
                    type="button"
                    className="ll-button ll-button-quiet"
                    onClick={() => {
                      setProgress(candidate)
                      setCandidate(null)
                    }}
                  >
                    Заменить
                  </button>
                </>
              )}
              <button
                type="button"
                className="ll-button ll-button-quiet"
                onClick={() => {
                  setCandidate(null)
                  setImportError('')
                }}
              >
                Отмена
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

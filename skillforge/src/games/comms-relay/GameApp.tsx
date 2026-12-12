import { useEffect, useRef, useState } from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
} from 'react'
import {
  COMMS_CHAPTERS,
  COMMS_ROLE_CAST,
  COMMS_TOTAL_LEVELS,
  COMMS_TOTAL_STARS,
  RELAY_LINKS,
  RELAY_NODES,
  commsRelayLevels,
  levelById,
} from './levels'
import {
  LINK_STATE_LABELS,
  createRelayState,
  formatClock,
  fragmentById,
  isFragmentUnlocked,
  missingRequirements,
  receivedFragments,
  simulateRelay,
  transmissionError,
  visibleFragments,
} from './engine'
import {
  COMMS_ACHIEVEMENT_LABELS,
  getRelayChapterCompleted,
  getRelayChapterStars,
  getRelayCompletedCount,
  getRelayGame,
  getRelayLevelProgress,
  getRelayNextLevel,
  getRelayTotalStars,
  isRelayLevelUnlocked,
  loadRelayProgress,
  mergeRelayProgress,
  parseRelayProgress,
  recordRelayAttempt,
  saveRelayProgress,
  serializeRelayProgress,
} from './progress'
import {
  LINK_LABELS,
  type Fragment,
  type FragmentKind,
  type LinkState,
  type NodeId,
  type RelayFrame,
  type RelayLevel,
  type RelayProgress,
  type RelayResult,
  type RelayState,
  type RoleId,
  type Transmission,
} from './types'
import './styles.css'

const HUB_HASH = '#/games/comms-relay'

type Route = { name: 'map' } | { name: 'play'; levelId: number }
type Phase = 'plan' | 'run' | 'result'
type FactStatus = 'ready' | 'queued' | 'locked' | 'sent'

const KIND_LABELS: Record<FragmentKind, string> = {
  map: 'карта',
  code: 'код',
  constraint: 'ограничение',
  signal: 'сигнал',
}

const NODE_KIND_LABELS: Record<NodeId, string> = {
  src: 'вход',
  sw: 'узел',
  core: 'ядро',
  out: 'клиент',
  alt: 'резерв',
  probe: 'эфир',
}

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/comms-relay\/play\/(\d+)$/)
  if (match) {
    const levelId = Number(match[1])
    if (levelId >= 1 && levelId <= COMMS_TOTAL_LEVELS) {
      return { name: 'play', levelId }
    }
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

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function useDialogFocus(
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previous =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    function focusable(): HTMLElement[] {
      return Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => !element.hasAttribute('disabled'))
    }

    focusable()[0]?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [dialogRef])
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      className={filled ? 'cr-star is-filled' : 'cr-star'}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="cr-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function LockIcon() {
  return (
    <svg className="cr-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function ArrowIcon({ back = false }: { back?: boolean }) {
  return (
    <svg
      className={back ? 'cr-arrow is-back' : 'cr-arrow'}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function KindIcon({ kind }: { kind: FragmentKind }) {
  if (kind === 'code') {
    return (
      <svg className="cr-kind-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 7l-5 5 5 5M15 7l5 5-5 5" />
      </svg>
    )
  }
  if (kind === 'constraint') {
    return (
      <svg className="cr-kind-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3l7 3v5c0 4-3 7-7 9-4-2-7-5-7-9V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    )
  }
  if (kind === 'signal') {
    return (
      <svg className="cr-kind-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 12h3l2-6 3 12 2-8 2 4h6" />
      </svg>
    )
  }
  return (
    <svg className="cr-kind-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="6" cy="6" r="2" />
      <circle cx="18" cy="6" r="2" />
      <circle cx="12" cy="18" r="2" />
      <path d="M8 6h8M7 8l4 8M17 8l-4 8" />
    </svg>
  )
}

function Dispatcher({
  mood = 'idle',
}: {
  mood?: 'idle' | 'talk' | 'happy' | 'sad'
}) {
  return (
    <svg className={`cr-rita is-${mood}`} viewBox="0 0 100 112" aria-hidden="true">
      <ellipse className="cr-rita-shadow" cx="50" cy="106" rx="27" ry="5" />
      <path
        className="cr-rita-body"
        d="M29 64h42c7 0 12 5 12 12v25H17V76c0-7 5-12 12-12z"
      />
      <path className="cr-rita-collar" d="M39 64l11 9 11-9" />
      <circle className="cr-rita-head" cx="50" cy="42" r="21" />
      <path className="cr-rita-hair" d="M31 43c-2-16 8-27 20-27s22 10 19 27c-3-9-8-13-19-13s-17 4-20 13z" />
      <circle className="cr-rita-bun" cx="70" cy="27" r="8" />
      <path className="cr-rita-headset" d="M29 42c0-15 9-24 21-24s21 9 21 24" />
      <rect className="cr-rita-ear" x="24" y="40" width="8" height="14" rx="4" />
      <rect className="cr-rita-ear" x="68" y="40" width="8" height="14" rx="4" />
      <path className="cr-rita-mic" d="M72 54c0 8-7 13-15 13" />
      <circle className="cr-rita-mic-tip" cx="56" cy="67" r="3" />
      <circle className="cr-rita-eye" cx="42" cy="42" r="2.2" />
      <circle className="cr-rita-eye" cx="58" cy="42" r="2.2" />
      <path className="cr-rita-mouth" d="M45 51c2 2 8 2 10 0" />
      <path className="cr-rita-arm" d="M24 76l-9 10M76 76l9 10" />
      <rect className="cr-rita-badge" x="63" y="77" width="13" height="9" rx="2" />
    </svg>
  )
}

function TopBar({
  onImport,
  onExport,
}: {
  onImport: () => void
  onExport: () => void
}) {
  return (
    <header className="cr-topbar">
      <a className="cr-brand" href={HUB_HASH}>
        <span className="cr-brand-mark" aria-hidden="true">
          CR
        </span>
        <span>
          <b>Comms Relay</b>
          <small>SkillForge · релейная смена</small>
        </span>
      </a>
      <span className="cr-topbar-hint">Один пульт. Один эфир. Говори только нужное.</span>
      <div className="cr-topbar-actions">
        <a className="cr-button cr-button-quiet" href="#/">
          К порталу
        </a>
        <button type="button" className="cr-button cr-button-quiet" onClick={onImport}>
          Импорт
        </button>
        <button type="button" className="cr-button cr-button-quiet" onClick={onExport}>
          Экспорт
        </button>
      </div>
    </header>
  )
}

function MapScreen({
  progress,
  onPlay,
  onImport,
  onExport,
}: {
  progress: RelayProgress
  onPlay: (levelId: number) => void
  onImport: () => void
  onExport: () => void
}) {
  const completed = getRelayCompletedCount(progress)
  const stars = getRelayTotalStars(progress)
  const nextLevel = getRelayNextLevel(progress)
  const next = levelById(nextLevel) ?? commsRelayLevels[0]
  const allDone = completed >= COMMS_TOTAL_LEVELS
  const earned = getRelayGame(progress).achievements
  const earnedLabels = Object.keys(COMMS_ACHIEVEMENT_LABELS).filter((id) =>
    earned.includes(id),
  )

  return (
    <main className="cr-map-main">
      <section className="cr-hero">
        <div className="cr-hero-copy">
          <span className="cr-kicker">12 смен · 3 главы · 3–4 пульта</span>
          <h1>
            Держи линию.
            <br />
            <em>Говори только нужное.</em>
          </h1>
          <p className="cr-hero-lead">
            На одном устройстве — три или четыре станции. Каждая видит свой кусок
            системы: карту, код, ограничение или живой сигнал. Переключай пульты и
            передавай в релейную линию только те факты, без которых маршрут не
            собирается.
          </p>
          <div className="cr-hero-actions">
            <button
              type="button"
              className="cr-button cr-button-primary"
              onClick={() => onPlay(nextLevel)}
            >
              {completed === 0
                ? 'Начать смену'
                : allDone
                  ? 'Переиграть босса'
                  : 'Продолжить смену'}
              <ArrowIcon />
            </button>
            <button type="button" className="cr-button cr-button-ghost" onClick={onImport}>
              Импорт
            </button>
            <button type="button" className="cr-button cr-button-ghost" onClick={onExport}>
              Экспорт
            </button>
          </div>
          <div className="cr-hero-stats">
            <div>
              <strong>{completed}/12</strong>
              <span>смен</span>
            </div>
            <div>
              <strong>{stars}/36</strong>
              <span>звёзд</span>
            </div>
            <div>
              <strong>{Math.round((stars / COMMS_TOTAL_STARS) * 100)}%</strong>
              <span>чистоты эфира</span>
            </div>
          </div>
        </div>

        <aside className="cr-hero-side">
          <div className="cr-hero-rita">
            <Dispatcher mood="happy" />
            <div>
              <span className="cr-kicker">Рита · диспетчер</span>
              <p>«Смена не ждёт. Сначала карта, потом ключ. Не наоборот.»</p>
            </div>
          </div>
          <button
            type="button"
            className="cr-next-card"
            onClick={() => onPlay(nextLevel)}
          >
            <span className="cr-kicker">
              {allDone ? 'Финальная смена пройдена' : 'Следующая смена'}
            </span>
            <strong>{next.title}</strong>
            <span>{next.objective}</span>
            <small>
              Глава {next.chapter} · {next.transmissionLimit}{' '}
              {plural(next.transmissionLimit, ['пакет', 'пакета', 'пакетов'])} ·{' '}
              {formatClock(next.secondsBudget)}
            </small>
          </button>
        </aside>
      </section>

      <section className="cr-map-section" aria-labelledby="cr-map-title">
        <header className="cr-map-head">
          <div>
            <span className="cr-kicker">Карта релейной сети</span>
            <h2 id="cr-map-title">12 смен, одна линия</h2>
            <p>
              Каждая глава добавляет новое: настройку, переговоры и тишину в эфире.
              Следующая смена открывается после собранного маршрута.
            </p>
          </div>
          <span className="cr-map-stars">
            <Stars value={Math.round(stars / 12)} />
            {stars}/36
          </span>
        </header>

        <div className="cr-chapters">
          {COMMS_CHAPTERS.map((chapter) => {
            const chapterLevels = commsRelayLevels.filter(
              (level) => level.chapter === chapter.id,
            )
            return (
              <article className="cr-chapter-map" key={chapter.id}>
                <header className="cr-chapter-head">
                  <div>
                    <span className="cr-kicker">Глава {chapter.id}</span>
                    <h3>{chapter.title}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="cr-chapter-stars">
                    {getRelayChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getRelayChapterStars(progress, chapter.id)}/12
                  </span>
                </header>
                <div className="cr-node-row">
                  {chapterLevels.map((level) => {
                    const unlocked = isRelayLevelUnlocked(progress, level.id)
                    const saved = getRelayLevelProgress(progress, level.id)
                    const current =
                      level.id === nextLevel && unlocked && saved.status !== 'completed'
                    return (
                      <button
                        key={level.id}
                        type="button"
                        className={`cr-map-node${saved.status === 'completed' ? ' is-done' : ''}${current ? ' is-current' : ''}${unlocked ? '' : ' is-locked'}`}
                        disabled={!unlocked}
                        onClick={() => onPlay(level.id)}
                        aria-label={`Смена ${level.id}: ${level.title}${unlocked ? '' : ', закрыта'}`}
                      >
                        <span className="cr-node-index">
                          {String(level.id).padStart(2, '0')}
                        </span>
                        <span className="cr-node-copy">
                          <b>{level.title}</b>
                          <small>
                            {saved.status === 'completed'
                              ? 'пройдено'
                              : unlocked
                                ? 'играть'
                                : 'закрыто'}
                          </small>
                        </span>
                        <span className="cr-node-foot">
                          {unlocked ? <Stars value={saved.stars} /> : <LockIcon />}
                          <span>
                            {saved.status === 'completed' ? `${saved.bestScore}/100` : ''}
                          </span>
                        </span>
                        {current && <span className="cr-node-here">ты здесь</span>}
                      </button>
                    )
                  })}
                </div>
              </article>
            )
          })}
        </div>

        <div className="cr-achievements">
          <div className="cr-achievements-head">
            <span className="cr-kicker">Достижения</span>
            <span>{earnedLabels.length}/10</span>
          </div>
          <div className="cr-achievement-list">
            {earnedLabels.length === 0 ? (
              <span className="cr-achievement-empty">
                Пока пусто. Первая собранная линия откроет счёт.
              </span>
            ) : (
              earnedLabels.map((id) => (
                <span className="cr-achievement" key={id}>
                  {COMMS_ACHIEVEMENT_LABELS[id]}
                </span>
              ))
            )}
          </div>
        </div>
      </section>
    </main>
  )
}

function FactBody({ fact }: { fact: Fragment }) {
  return (
    <>
      <span className="cr-fact-top">
        <span className="cr-fact-kind">
          <KindIcon kind={fact.kind} />
          {KIND_LABELS[fact.kind]}
        </span>
        <span className="cr-fact-cost">{fact.seconds} с</span>
      </span>
      <b className="cr-fact-title">{fact.title}</b>
      <span className="cr-fact-detail">{fact.detail}</span>
    </>
  )
}

function FactCard({
  fact,
  status,
  missing,
  inactive,
  inactiveLabel,
  onActivate,
  onDragStart,
  onDragEnd,
}: {
  fact: Fragment
  status: FactStatus
  missing: Fragment[]
  inactive: boolean
  inactiveLabel: string
  onActivate: () => void
  onDragStart: (event: ReactDragEvent<HTMLButtonElement>) => void
  onDragEnd: () => void
}) {
  const locked = status === 'locked'
  const queued = status === 'queued'
  const foot =
    status === 'sent'
      ? 'в эфире'
      : locked
        ? `нужен: ${missing.map((item) => `«${item.title}»`).join(', ')}`
        : queued
          ? 'в линии — нажми, чтобы снять'
          : inactive
            ? inactiveLabel
            : 'перетащи в линию'

  if (status === 'sent') {
    return (
      <article className={`cr-fact is-${fact.kind} is-sent`}>
        <FactBody fact={fact} />
        <span className="cr-fact-foot">в эфире</span>
      </article>
    )
  }

  return (
    <button
      type="button"
      className={`cr-fact is-${fact.kind}${locked ? ' is-locked' : ''}${queued ? ' is-queued' : ''}${inactive ? ' is-inactive' : ''}`}
      aria-pressed={queued ? true : status === 'ready' ? false : undefined}
      aria-disabled={locked || inactive}
      draggable={status === 'ready' && !inactive}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onActivate}
    >
      <FactBody fact={fact} />
      <span className="cr-fact-foot">
        {queued && <span className="cr-fact-grip" aria-hidden="true">×</span>}
        {foot}
      </span>
    </button>
  )
}

function ReceivedFact({
  fact,
  sourceMark,
  note,
}: {
  fact: Fragment
  sourceMark: string
  note: string
}) {
  return (
    <article className={`cr-fact is-${fact.kind} is-sent is-received`}>
      <FactBody fact={fact} />
      <span className="cr-fact-foot">
        <span className="cr-fact-source" aria-label="Источник">
          {sourceMark}
        </span>
        принято по реле
        {note ? ` · ${note}` : ''}
      </span>
    </article>
  )
}

function SystemDiagram({
  level,
  state,
  phase,
  lastFrame,
  pulseKey,
}: {
  level: RelayLevel
  state: RelayState
  phase: Phase
  lastFrame: RelayFrame | null
  pulseKey: number
}) {
  const routed = level.targets.every((id) => state.links[id] === 'active')
  const summary = RELAY_LINKS.map(
    (link) =>
      `${LINK_LABELS[link.id]} ${LINK_STATE_LABELS[state.links[link.id]]}`,
  ).join('; ')

  return (
    <div
      className={`cr-diagram${phase === 'run' ? ' is-running' : ''}${routed ? ' is-routed' : ''}${lastFrame?.status === 'failure' ? ' is-shock' : ''}`}
      role="img"
      aria-label={`Схема релейной линии. ${summary}.`}
    >
      <svg
        className="cr-diagram-lines"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {RELAY_LINKS.map((link) => {
          const from = RELAY_NODES.find((node) => node.id === link.from)
          const to = RELAY_NODES.find((node) => node.id === link.to)
          if (!from || !to) return null
          const status = state.links[link.id]
          return (
            <g key={link.id}>
              <line
                className={`cr-link-base is-${status}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                vectorEffect="non-scaling-stroke"
              />
              <line
                className={`cr-link-glow is-${status}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        })}
      </svg>

      {RELAY_LINKS.map((link) => {
        const from = RELAY_NODES.find((node) => node.id === link.from)
        const to = RELAY_NODES.find((node) => node.id === link.to)
        if (!from || !to) return null
        return (
          <span
            className={`cr-link-label is-${state.links[link.id]}`}
            key={link.id}
            style={{
              left: `${(from.x + to.x) / 2}%`,
              top: `${(from.y + to.y) / 2}%`,
            }}
          >
            {LINK_LABELS[link.id]}
          </span>
        )
      })}

      {RELAY_NODES.map((node) => {
        const attached = RELAY_LINKS.filter(
          (link) => link.from === node.id || link.to === node.id,
        )
        const fault = attached.some((link) => state.links[link.id] === 'fault')
        const active = attached.some((link) => state.links[link.id] === 'active')
        const status: 'fault' | 'active' | 'idle' = fault
          ? 'fault'
          : active
            ? 'active'
            : 'idle'
        return (
          <span
            className={`cr-node is-${status}`}
            key={node.id}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
          >
            <span className="cr-node-lamp" aria-hidden="true" />
            <b>{level.nodeLabels[node.id]}</b>
            <small>{NODE_KIND_LABELS[node.id]}</small>
          </span>
        )
      })}

      {phase === 'run' && (
        <span
          key={pulseKey}
          className={
            lastFrame?.status === 'failure' ? 'cr-fly is-lost' : 'cr-fly'
          }
          aria-hidden="true"
        />
      )}
    </div>
  )
}

function RelayLine({
  level,
  queue,
  remaining,
  phase,
  dragOver,
  message,
  pulse,
  chatter,
  onDragOver,
  onDragLeave,
  onDrop,
  onRemove,
  onClear,
  onTransmit,
}: {
  level: RelayLevel
  queue: string[]
  remaining: number
  phase: Phase
  dragOver: boolean
  message: string
  pulse: number
  chatter: number
  onDragOver: (event: ReactDragEvent<HTMLDivElement>) => void
  onDragLeave: () => void
  onDrop: (event: ReactDragEvent<HTMLDivElement>) => void
  onRemove: (factId: string) => void
  onClear: () => void
  onTransmit: () => void
}) {
  const facts = queue.flatMap((id) => {
    const fact = fragmentById(level, id)
    return fact ? [fact] : []
  })
  const emptyCount = Math.max(0, Math.min(3, remaining - queue.length))
  const canRun = phase === 'plan' && queue.length > 0

  return (
    <aside className="cr-relay" aria-labelledby="cr-relay-title">
      <header className="cr-relay-head">
        <div>
          <span className="cr-kicker">Эфир</span>
          <h2 id="cr-relay-title">Релейная линия</h2>
        </div>
        <span className="cr-relay-count">
          {queue.length > 0
            ? `${queue.length} в линии`
            : remaining > 0
              ? 'ждёт пакет'
              : 'закрыта'}
        </span>
      </header>

      <div
        className={`cr-line${dragOver ? ' is-over' : ''}${phase === 'run' ? ' is-running' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <span className="cr-line-cap" aria-hidden="true">
          ПУЛЬТ
        </span>
        <div className="cr-line-slots">
          {facts.map((fact) => {
            const cast = COMMS_ROLE_CAST[fact.owner]
            return (
              <button
                type="button"
                className={`cr-packet is-${fact.kind}`}
                key={fact.id}
                disabled={phase !== 'plan'}
                onClick={() => onRemove(fact.id)}
                aria-label={`Снять с линии: ${fact.title}`}
              >
                <span className="cr-packet-mark" aria-hidden="true">
                  {cast.mark}
                </span>
                <span className="cr-packet-title">{fact.title}</span>
                <span className="cr-packet-x" aria-hidden="true">
                  ×
                </span>
              </button>
            )
          })}
          {phase === 'result' ? (
            <span className="cr-line-empty is-closed">смена завершена</span>
          ) : (
            <>
              {Array.from({ length: emptyCount }).map((_, index) => (
                <span className="cr-line-empty" key={`empty-${index}`}>
                  пакет
                </span>
              ))}
              {remaining <= 0 && (
                <span className="cr-line-empty is-closed">эфир закрыт</span>
              )}
            </>
          )}
        </div>
        <span className="cr-line-cap" aria-hidden="true">
          ЭФИР
        </span>
        {phase === 'run' && <span key={pulse} className="cr-fly" aria-hidden="true" />}
      </div>

      <p className="cr-relay-hint" role="status" aria-live="polite">
        {message}
      </p>

      <div className="cr-relay-actions">
        <button
          type="button"
          className="cr-button cr-button-ghost cr-relay-clear"
          onClick={onClear}
          disabled={queue.length === 0 || phase !== 'plan'}
        >
          Снять
        </button>
        <button
          type="button"
          className="cr-button cr-button-primary cr-relay-run"
          onClick={onTransmit}
          disabled={!canRun}
        >
          {phase === 'run'
            ? 'Импульс идёт…'
            : queue.length === 0
              ? 'Передать пакет'
              : `Передать ${queue.length} ${plural(queue.length, ['пакет', 'пакета', 'пакетов'])}`}
          {phase !== 'run' && <span className="cr-play-mark" aria-hidden="true">▶</span>}
        </button>
      </div>
      <p className="cr-relay-budget">
        Пакеты: {remaining}/{level.transmissionLimit} · лишних {chatter}/
        {level.maxNoise} · эфир {formatClock(level.secondsBudget)}
      </p>
    </aside>
  )
}

function ResultPanel({
  result,
  level,
  resultRef,
  onReplay,
  onBack,
  onNext,
}: {
  result: RelayResult
  level: RelayLevel
  resultRef: RefObject<HTMLDivElement | null>
  onReplay: () => void
  onBack: () => void
  onNext: () => void
}) {
  const win = result.passed
  return (
    <section
      className={`cr-result${win ? ' is-pass' : ' is-fail'}`}
      ref={resultRef}
      tabIndex={-1}
      aria-live="polite"
    >
      {win && (
        <div className="cr-confetti" aria-hidden="true">
          {Array.from({ length: 18 }).map((_, index) => (
            <i key={index} style={{ '--i': index } as CSSProperties} />
          ))}
        </div>
      )}
      <div className="cr-result-top">
        <div>
          <span className="cr-kicker">
            {win ? 'Смена принята' : 'Сигнал потерян'}
          </span>
          <h2>{result.outcomeTitle}</h2>
        </div>
        <div className="cr-result-score">
          <Stars value={result.stars} />
          <strong>{result.score}</strong>
          <span>/100</span>
        </div>
      </div>
      <p className="cr-result-copy">{result.outcomeText}</p>
      <p className="cr-debrief">{level.debrief}</p>

      {!win && result.failureReasons.length > 0 && (
        <div className="cr-failure">
          <b>Что сломалось</b>
          <ul>
            {result.failureReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          <p>
            <b>Подсказка:</b> {level.hint}
          </p>
        </div>
      )}

      <details className="cr-breakdown">
        <summary>Разбор смены</summary>
        <div className="cr-dimensions">
          {result.dimensions.map((dimension) => (
            <div className="cr-dimension" key={dimension.key}>
              <span>{dimension.label}</span>
              <b>
                {dimension.points}/{dimension.max}
              </b>
              <small>{dimension.detail}</small>
            </div>
          ))}
        </div>
        <p className="cr-breakdown-meta">
          Пакетов: {result.used}/{result.limit} · целостность {result.integrity}% ·
          эфир {formatClock(result.seconds)} · лишних {result.chatter}
        </p>
      </details>

      <div className="cr-result-actions">
        {win ? (
          <>
            <button type="button" className="cr-button cr-button-primary" onClick={onNext}>
              {level.boss ? 'К карте' : 'Следующая смена'} <ArrowIcon />
            </button>
            <button type="button" className="cr-button cr-button-tonal" onClick={onReplay}>
              Ещё раз
            </button>
            <button type="button" className="cr-button cr-button-quiet-dark" onClick={onBack}>
              К карте
            </button>
          </>
        ) : (
          <>
            <button type="button" className="cr-button cr-button-primary" onClick={onReplay}>
              Повторить смену
            </button>
            <button type="button" className="cr-button cr-button-quiet-dark" onClick={onBack}>
              К карте
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function PlayScreen({
  level,
  progress,
  onBack,
  onNext,
  onComplete,
}: {
  level: RelayLevel
  progress: RelayProgress
  onBack: () => void
  onNext: () => void
  onComplete: (levelId: number, result: RelayResult) => void
}) {
  const [activeRole, setActiveRole] = useState<RoleId>(level.roleIds[0])
  const [frames, setFrames] = useState<RelayFrame[]>([])
  const [queue, setQueue] = useState<string[]>([])
  const [world, setWorld] = useState<RelayState>(() => createRelayState(level))
  const [phase, setPhase] = useState<Phase>('plan')
  const [message, setMessage] = useState(
    'Выбери пульт и перетащи факт в релейную линию. Нажми «Передать», чтобы увидеть последствия.',
  )
  const [pulse, setPulse] = useState(0)
  const [chatter, setChatter] = useState(0)
  const [lastFrame, setLastFrame] = useState<RelayFrame | null>(null)
  const [result, setResult] = useState<RelayResult | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [dragging, setDragging] = useState<string | null>(null)
  const timersRef = useRef<number[]>([])
  const recordedRef = useRef(false)
  const resultRef = useRef<HTMLDivElement | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  const saved = getRelayLevelProgress(progress, level.id)
  const chapterTitle =
    COMMS_CHAPTERS.find((chapter) => chapter.id === level.chapter)?.title ?? ''
  const cast = COMMS_ROLE_CAST[activeRole]
  const transmittedIds = frames.map((frame) => frame.factId)
  const transmittedSet = new Set(transmittedIds)
  const visible = visibleFragments(level, activeRole, transmittedIds)
  const ownFacts = visible.filter((fact) => fact.owner === activeRole)
  const received = receivedFragments(level, activeRole, transmittedIds)
  const remaining = level.transmissionLimit - frames.length
  const activeTargetCount = level.targets.filter(
    (id) => world.links[id] === 'active',
  ).length
  const integrityTone =
    world.integrity < level.integrityFloor
      ? 'bad'
      : world.integrity < level.integrityFloor + 15
        ? 'warn'
        : 'good'
  const mood =
    phase === 'run'
      ? 'talk'
      : phase === 'result'
        ? result?.passed
          ? 'happy'
          : 'sad'
        : 'idle'

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer))
    }
  }, [])

  function announce(text: string) {
    setMessage(text)
  }

  function stageFact(factId: string) {
    if (phase === 'run') {
      announce('Импульс идёт. Дождись ответа линии.')
      return
    }
    if (phase === 'result') return
    const fact = fragmentById(level, factId)
    if (!fact) return
    if (queue.includes(factId)) {
      setQueue((current) => current.filter((id) => id !== factId))
      announce(`«${fact.title}» снят с линии.`)
      return
    }
    if (fact.owner !== activeRole) {
      announce('Этот фрагмент остался на другом пульте.')
      return
    }
    if (transmittedSet.has(factId)) {
      announce('Этот фрагмент уже в эфире.')
      return
    }
    const error = transmissionError(level, world, factId, activeRole, transmittedSet)
    if (error) {
      announce(error)
      return
    }
    if (queue.length >= 3) {
      announce('В линии уже три пакета. Передай их.')
      return
    }
    if (frames.length + queue.length >= level.transmissionLimit) {
      announce('Пакеты смены закончились. Передай то, что уже в линии.')
      return
    }
    setQueue((current) => [...current, factId])
    announce(`«${fact.title}» в линии. Нажми «Передать».`)
  }

  function removePacket(factId: string) {
    if (phase !== 'plan') return
    const fact = fragmentById(level, factId)
    setQueue((current) => current.filter((id) => id !== factId))
    if (fact) announce(`«${fact.title}» снят с линии.`)
  }

  function clearQueue() {
    if (phase !== 'plan') return
    setQueue([])
    announce('Линия очищена. Выбери новые факты.')
  }

  function switchRole(role: RoleId) {
    if (phase === 'run') {
      announce('Импульс идёт. Дождись ответа линии, потом меняй пульт.')
      return
    }
    if (role === activeRole) return
    const hadPrepared = queue.length > 0
    setActiveRole(role)
    if (hadPrepared) {
      setQueue([])
      announce(
        `Пульт: ${COMMS_ROLE_CAST[role].name}. Подготовленные пакеты сняты с линии: до передачи их не видит другой пульт.`,
      )
      return
    }
    announce(
      `Пульт: ${COMMS_ROLE_CAST[role].name}. Видны только его факты и принятые по реле.`,
    )
  }

  function onTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (phase === 'run') return
    const length = level.roleIds.length
    let nextIndex = index
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + length) % length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = length - 1
    else return
    event.preventDefault()
    const role = level.roleIds[nextIndex]
    switchRole(role)
    tabRefs.current[nextIndex]?.focus()
  }

  function transmit() {
    if (phase !== 'plan' || queue.length === 0) return
    const base: Transmission[] = frames.map((frame) => ({
      factId: frame.factId,
      from: frame.from,
    }))
    const queued: Transmission[] = queue.flatMap((id) => {
      const fact = fragmentById(level, id)
      return fact ? [{ factId: id, from: fact.owner }] : []
    })
    const preview = simulateRelay(level, [...base, ...queued])
    const batch = preview.frames.slice(frames.length)
    setChatter(preview.chatter)

    timersRef.current.forEach((timer) => window.clearTimeout(timer))
    timersRef.current = []

    if (batch.length === 0) {
      setResult(preview)
      setPhase('result')
      return
    }

    setPhase('run')
    announce('Импульс пошёл по линии…')
    const reduced = prefersReducedMotion()
    const step = reduced ? 130 : 620

    batch.forEach((frame, index) => {
      const timer = window.setTimeout(() => {
        setFrames((current) => [...current, frame])
        setWorld({
          links: frame.linkStates,
          integrity: frame.integrity,
          used: frame.used,
          seconds: frame.seconds,
        })
        setLastFrame(frame)
        setPulse((current) => current + 1)
        setQueue((current) => current.filter((id) => id !== frame.factId))
        announce(`«${frame.title}»: ${frame.note}`)
      }, step * (index + 1))
      timersRef.current.push(timer)
    })

    const finish = window.setTimeout(
      () => {
        if (preview.passed || preview.failed) {
          setPhase('result')
          setResult(preview)
          setQueue([])
          if (preview.passed && !recordedRef.current) {
            recordedRef.current = true
            onComplete(level.id, preview)
          }
          const focusTimer = window.setTimeout(() => {
            resultRef.current?.focus()
          }, 40)
          timersRef.current.push(focusTimer)
        } else {
          setPhase('plan')
          setResult(null)
          announce(
            `Пакеты ушли. Осталось ${preview.limit - preview.used}. Проверь схему и продолжай.`,
          )
        }
      },
      step * batch.length + (reduced ? 100 : 320),
    )
    timersRef.current.push(finish)
  }

  function replay() {
    timersRef.current.forEach((timer) => window.clearTimeout(timer))
    timersRef.current = []
    recordedRef.current = false
    setFrames([])
    setQueue([])
    setWorld(createRelayState(level))
    setPhase('plan')
    setResult(null)
    setLastFrame(null)
    setPulse(0)
    setChatter(0)
    setActiveRole(level.roleIds[0])
    setMessage('Смена начата заново. Выбери пульт и собери линию.')
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    const timer = window.setTimeout(() => tabRefs.current[0]?.focus(), 60)
    timersRef.current.push(timer)
  }

  function onDragStart(
    event: ReactDragEvent<HTMLButtonElement>,
    factId: string,
  ) {
    event.dataTransfer.setData('text/plain', factId)
    event.dataTransfer.effectAllowed = 'move'
    setDragging(factId)
  }

  function onDragEnd() {
    setDragging(null)
    setDragOver(false)
  }

  function onLineDragOver(event: ReactDragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDragOver(true)
  }

  function onLineDrop(event: ReactDragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragOver(false)
    const factId = event.dataTransfer.getData('text/plain') || dragging
    setDragging(null)
    if (factId) stageFact(factId)
  }

  return (
    <main className="cr-play">
      <header className="cr-play-head">
        <button type="button" className="cr-back" onClick={onBack}>
          <ArrowIcon back /> Карта
        </button>
        <div className="cr-play-meta">
          <span>Глава {level.chapter}</span>
          <span aria-hidden="true">·</span>
          <span>
            Смена {String(level.id).padStart(2, '0')}/{COMMS_TOTAL_LEVELS}
          </span>
        </div>
        <div className="cr-play-best">
          {saved.status === 'completed' ? (
            <>
              <Stars value={saved.stars} />
              <span>{saved.bestScore}/100</span>
            </>
          ) : (
            <span>первая попытка</span>
          )}
        </div>
      </header>

      <section className="cr-shift">
        <div className="cr-shift-copy">
          <div className="cr-shift-rita">
            <Dispatcher mood={mood} />
            <span>Рита</span>
          </div>
          <div className="cr-shift-text">
            <span className="cr-kicker">
              Смена {level.code} · Глава {level.chapter} · {chapterTitle}
            </span>
            <h1>{level.title}</h1>
            <p className="cr-brief">{level.brief}</p>
            <p className="cr-objective">
              <span>Цель</span> {level.objective}
            </p>
          </div>
        </div>
        <div className="cr-readout" role="group" aria-label="Состояние смены">
          <div>
            <span>Пакеты</span>
            <b>
              {remaining}
              <small>/{level.transmissionLimit}</small>
            </b>
          </div>
          <div className={`is-${integrityTone}`}>
            <span>Целостность</span>
            <b>
              {world.integrity}
              <small>%</small>
            </b>
          </div>
          <div>
            <span>Эфир</span>
            <b>
              {formatClock(world.seconds)}
              <small>/{formatClock(level.secondsBudget)}</small>
            </b>
          </div>
        </div>
      </section>

      <section className="cr-world" aria-labelledby="cr-world-title">
        <header className="cr-world-head">
          <div>
            <span className="cr-kicker">Схема линии</span>
            <h2 id="cr-world-title">{level.objective}</h2>
          </div>
          <span
            className={`cr-world-state${activeTargetCount === level.targets.length ? ' is-routed' : ''}`}
          >
            {activeTargetCount === level.targets.length
              ? 'маршрут собран'
              : `${activeTargetCount}/${level.targets.length} каналов`}
          </span>
        </header>
        <SystemDiagram
          level={level}
          state={world}
          phase={phase}
          lastFrame={lastFrame}
          pulseKey={pulse}
        />
        <div className="cr-link-chips" aria-label="Состояние каналов">
          {RELAY_LINKS.map((link) => {
            const isTarget = level.targets.includes(link.id)
            const status: LinkState = world.links[link.id]
            return (
              <span
                className={`cr-link-chip is-${status}${isTarget ? ' is-target' : ''}`}
                key={link.id}
                aria-label={`${LINK_LABELS[link.id]}: ${LINK_STATE_LABELS[status]}${isTarget ? ', цель' : ''}`}
              >
                <i aria-hidden="true" />
                {LINK_LABELS[link.id]}
                <b>{LINK_STATE_LABELS[status]}</b>
              </span>
            )
          })}
        </div>
      </section>

      <div className="cr-console-grid">
        <section className="cr-station-console" aria-label="Пульты смены">
          <div className="cr-tabs" role="tablist" aria-label="Станции релейной смены">
            {level.roleIds.map((role, index) => {
              const roleCast = COMMS_ROLE_CAST[role]
              const active = role === activeRole
              const roleFacts = level.fragments.filter((fact) => fact.owner === role)
              return (
                <button
                  key={role}
                  id={`cr-tab-${role}`}
                  ref={(node) => {
                    tabRefs.current[index] = node
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="cr-station-panel"
                  tabIndex={active ? 0 : -1}
                  className={`cr-tab${active ? ' is-active' : ''}`}
                  onClick={() => switchRole(role)}
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                >
                  <span className="cr-tab-mark" aria-hidden="true">
                    {roleCast.mark}
                  </span>
                  <span className="cr-tab-copy">
                    <b>{roleCast.name}</b>
                    <small>
                      {roleFacts.length}{' '}
                      {plural(roleFacts.length, ['факт', 'факта', 'фактов'])}
                    </small>
                  </span>
                  <span className="cr-tab-lamp" aria-hidden="true" />
                </button>
              )
            })}
          </div>

          <div
            className="cr-station-panel"
            id="cr-station-panel"
            role="tabpanel"
            aria-labelledby={`cr-tab-${activeRole}`}
            tabIndex={-1}
          >
            <header className="cr-station-head">
              <span className="cr-role-mark" aria-hidden="true">
                {cast.mark}
              </span>
              <div className="cr-station-title">
                <span className="cr-kicker">{cast.focus}</span>
                <h2>{cast.name}</h2>
              </div>
              <p className="cr-station-note">{level.stationNotes[activeRole] ?? ''}</p>
            </header>
            <p className="cr-station-visibility">
              <b>Видит:</b> {cast.sees}. <b>Скрыто:</b> {cast.blind}.
            </p>

            <div className="cr-fact-block">
              <header className="cr-fact-block-head">
                <h3>Фрагменты пульта</h3>
                <span>{ownFacts.length}</span>
              </header>
              <div className="cr-facts">
                {ownFacts.map((fact) => {
                  const sent = transmittedSet.has(fact.id)
                  const queued = queue.includes(fact.id)
                  const unlocked = isFragmentUnlocked(fact, transmittedSet)
                  const missing = missingRequirements(level, fact, transmittedSet)
                  const status: FactStatus = sent
                    ? 'sent'
                    : queued
                      ? 'queued'
                      : unlocked
                        ? 'ready'
                        : 'locked'
                  return (
                    <FactCard
                      key={fact.id}
                      fact={fact}
                      status={status}
                      missing={missing}
                      inactive={phase !== 'plan'}
                      inactiveLabel={
                        phase === 'run' ? 'дождись ответа линии' : 'смена завершена'
                      }
                      onActivate={() => stageFact(fact.id)}
                      onDragStart={(event) => onDragStart(event, fact.id)}
                      onDragEnd={onDragEnd}
                    />
                  )
                })}
              </div>
            </div>

            {received.length > 0 && (
              <div className="cr-fact-block is-received">
                <header className="cr-fact-block-head">
                  <h3>Принято по реле</h3>
                  <span>{received.length}</span>
                </header>
                <div className="cr-facts">
                  {received.map((fact) => {
                    const frame = frames.find((item) => item.factId === fact.id)
                    return (
                      <ReceivedFact
                        key={fact.id}
                        fact={fact}
                        sourceMark={COMMS_ROLE_CAST[fact.owner].mark}
                        note={frame?.note ?? ''}
                      />
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        <RelayLine
          level={level}
          queue={queue}
          remaining={remaining}
          phase={phase}
          dragOver={dragOver}
          message={message}
          pulse={pulse}
          chatter={chatter}
          onDragOver={onLineDragOver}
          onDragLeave={() => setDragOver(false)}
          onDrop={onLineDrop}
          onRemove={removePacket}
          onClear={clearQueue}
          onTransmit={transmit}
        />
      </div>

      {phase === 'result' && result && (
        <ResultPanel
          result={result}
          level={level}
          resultRef={resultRef}
          onReplay={replay}
          onBack={onBack}
          onNext={onNext}
        />
      )}
    </main>
  )
}

function ImportDialog({
  candidate,
  error,
  dialogRef,
  onMerge,
  onReplace,
  onClose,
}: {
  candidate: RelayProgress | null
  error: string
  dialogRef: RefObject<HTMLDivElement | null>
  onMerge: () => void
  onReplace: () => void
  onClose: () => void
}) {
  useDialogFocus(dialogRef, onClose)
  const count = candidate
    ? Object.keys(candidate.games['comms-relay'].levels).length
    : 0

  return (
    <div className="cr-modal-backdrop" role="presentation">
      <div
        className="cr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cr-import-title"
        ref={dialogRef}
      >
        <span className="cr-kicker">JSON-прогресс</span>
        <h2 id="cr-import-title">
          {error ? 'Файл не подошёл' : 'Найден прогресс'}
        </h2>
        {error ? (
          <p className="cr-modal-copy" role="alert">
            {error}
          </p>
        ) : (
          <p className="cr-modal-copy">
            {count} {plural(count, ['смена', 'смены', 'смен'])} в файле. Слить с
            текущим прогрессом или заменить его?
          </p>
        )}
        <div className="cr-modal-actions">
          {candidate && (
            <>
              <button type="button" className="cr-button cr-button-primary" onClick={onMerge}>
                Слить
              </button>
              <button type="button" className="cr-button cr-button-tonal" onClick={onReplace}>
                Заменить
              </button>
            </>
          )}
          <button
            type="button"
            className="cr-button cr-button-quiet-dark"
            onClick={onClose}
          >
            {error ? 'Закрыть' : 'Отмена'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function CommsRelayApp() {
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [progress, setProgress] = useState<RelayProgress>(() => loadRelayProgress())
  const [candidate, setCandidate] = useState<RelayProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveRelayProgress(progress)
  }, [progress])

  const routeKey = route.name === 'play' ? `play-${route.levelId}` : 'map'
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [routeKey])

  const activeLevel =
    route.name === 'play' ? levelById(route.levelId) : undefined
  const canPlay = activeLevel
    ? isRelayLevelUnlocked(progress, activeLevel.id)
    : false

  useEffect(() => {
    const timer = window.setTimeout(() => {
      document.title =
        activeLevel && canPlay
          ? `${activeLevel.title} — Comms Relay — SkillForge`
          : 'Comms Relay — SkillForge'
    }, 0)
    return () => window.clearTimeout(timer)
  }, [activeLevel, canPlay])

  function play(levelId: number) {
    window.location.hash = playHash(levelId)
  }

  function backToMap() {
    window.location.hash = HUB_HASH
  }

  function nextLevel() {
    if (!activeLevel) return
    if (activeLevel.id >= COMMS_TOTAL_LEVELS) {
      backToMap()
      return
    }
    play(activeLevel.id + 1)
  }

  function finish(levelId: number, result: RelayResult) {
    setProgress((current) => recordRelayAttempt(current, levelId, result))
  }

  function openImport() {
    fileRef.current?.click()
  }

  function exportProgress() {
    const blob = new Blob([serializeRelayProgress(progress)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-comms-relay-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1_000_000) {
      setCandidate(null)
      setImportError('Файл больше 1 МБ. Выбери JSON прогресса меньше 1 МБ.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      try {
        setCandidate(parseRelayProgress(String(reader.result ?? '')))
        setImportError('')
      } catch (error) {
        setCandidate(null)
        setImportError(
          error instanceof Error ? error.message : 'Не удалось прочитать файл.',
        )
      }
    }
    reader.readAsText(file)
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) =>
      mode === 'merge' ? mergeRelayProgress(current, candidate) : candidate,
    )
    setCandidate(null)
    setImportError('')
  }

  const modalOpen = Boolean(candidate) || Boolean(importError)

  return (
    <div className="cr-shell">
      <TopBar onImport={openImport} onExport={exportProgress} />
      <input
        ref={fileRef}
        className="cr-file"
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        aria-label="Импорт прогресса Comms Relay"
        tabIndex={-1}
      />

      {activeLevel && canPlay ? (
        <PlayScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={backToMap}
          onNext={nextLevel}
          onComplete={finish}
        />
      ) : (
        <MapScreen
          progress={progress}
          onPlay={play}
          onImport={openImport}
          onExport={exportProgress}
        />
      )}

      {modalOpen && (
        <ImportDialog
          candidate={candidate}
          error={importError}
          dialogRef={dialogRef}
          onMerge={() => applyImport('merge')}
          onReplace={() => applyImport('replace')}
          onClose={() => {
            setCandidate(null)
            setImportError('')
          }}
        />
      )}
    </div>
  )
}

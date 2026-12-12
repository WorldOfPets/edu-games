import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import {
  CB_CHAPTERS,
  CB_ROLE_CAST,
  CB_TOTAL_LEVELS,
  CB_TOTAL_STARS,
  crisisBridgeLevels,
  severityLabel,
} from './levels'
import {
  HANDOFF_QUALITY_LABEL,
  METRIC_LABELS,
  METRIC_SHORT_LABELS,
  QUALITY_LABEL,
  ROLE_SHORT_LABELS,
  availableHandoffTargets,
  bestOption,
  choicesFromSteps,
  evaluateRun,
  factById,
  formatDuration,
  handoffTarget,
  handoffsFromSteps,
  isOptionAvailable,
  knowledgeFor,
  maskTimelineForRole,
  metricState,
  metricTone,
} from './engine'
import {
  CB_ACHIEVEMENT_LABELS,
  CB_GAME_ID,
  getCrisisChapterCompleted,
  getCrisisChapterStars,
  getCrisisCompletedCount,
  getCrisisGame,
  getCrisisLevelProgress,
  getCrisisNextLevel,
  getCrisisTotalStars,
  isCrisisLevelUnlocked,
  loadCrisisProgress,
  mergeCrisisProgress,
  parseCrisisProgress,
  recordCrisisAttempt,
  resetCrisisProgress,
  saveCrisisProgress,
  serializeCrisisProgress,
} from './progress'
import {
  METRIC_KEYS,
  ROLE_IDS,
  type CrisisLevel,
  type CrisisProgress,
  type CrisisResult,
  type Decision,
  type DecisionOption,
  type HandoffQuality,
  type MetricKey,
  type Metrics,
  type RoleId,
  type RunStep,
  type TimelineEntry,
} from './types'
import './styles.css'

const HUB_HASH = '#/games/crisis-bridge'

type CrisisRoute = { name: 'hub' } | { name: 'play'; level: number }

type HandoffFeedback = {
  title: string
  note: string
  quality: HandoffQuality
  effects?: Partial<Metrics>
}

function readCrisisRoute(): CrisisRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/crisis-bridge\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= CB_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
}

function playHash(level: number): string {
  return `#/games/crisis-bridge/play/${level}`
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function scrollToId(id: string) {
  const target = document.getElementById(id)
  if (!target) return
  target.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
}

function focusPanel(target: HTMLElement | null) {
  if (!target) return
  target.focus({ preventScroll: true })
  target.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
}

function useDialogFocus(
  open: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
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
  }, [open, dialogRef])
}

function StarIcon({ filled = true }: { filled?: boolean }) {
  return (
    <svg
      className={filled ? 'star star-filled' : 'star'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function StarRow({ stars }: { stars: number }) {
  return (
    <span className="star-row" role="img" aria-label={`${stars} из 3 звёзд`}>
      {[1, 2, 3].map((value) => (
        <StarIcon key={value} filled={value <= stars} />
      ))}
    </span>
  )
}

function ArrowIcon() {
  return (
    <svg className="arrow-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="lock-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function achievementLabel(id: string): string {
  return CB_ACHIEVEMENT_LABELS[id] ?? id
}

function tagLabel(tag: NonNullable<DecisionOption['tags']>[number]): string {
  switch (tag) {
    case 'escalation':
      return 'эскалация'
    case 'communication':
      return 'коммуникация'
    case 'runbook':
      return 'runbook'
    case 'legal':
      return 'право'
    default:
      return tag
  }
}

function EffectChips({ effects }: { effects: Partial<Metrics> }) {
  const entries = METRIC_KEYS.flatMap((key) => {
    const delta = effects[key]
    if (typeof delta !== 'number' || delta === 0) return []
    const inverted = key === 'dataLoss' || key === 'regulatory'
    const good = inverted ? delta < 0 : delta > 0
    return [{ key, delta, good }]
  })

  if (entries.length === 0) return null

  return (
    <span className="cb-effects" role="group" aria-label="Влияние на показатели">
      {entries.map(({ key, delta, good }) => (
        <span className={`cb-effect ${good ? 'is-good' : 'is-bad'}`} key={key}>
          <span aria-hidden="true">{delta < 0 ? '↓' : '↑'}</span>
          <span className="visually-hidden">
            {good ? 'улучшает' : 'ухудшает'}
          </span>
          {METRIC_SHORT_LABELS[key]} {Math.abs(delta)}
        </span>
      ))}
    </span>
  )
}

function MetricCard({ metricKey, value }: { metricKey: MetricKey; value: number }) {
  const tone = metricTone(metricKey, value)
  return (
    <div className={`cb-metric cb-tone-${tone}`}>
      <div className="cb-metric-top">
        <span>{METRIC_LABELS[metricKey]}</span>
        <strong>{value}</strong>
      </div>
      <p>{metricState(metricKey, value)}</p>
      <span className="cb-meter" aria-hidden="true">
        <i style={{ width: `${value}%` }} />
      </span>
    </div>
  )
}

function MetricGrid({ metrics, label }: { metrics: Metrics; label: string }) {
  return (
    <div className="cb-metrics" role="group" aria-label={label}>
      {METRIC_KEYS.map((key) => (
        <MetricCard key={key} metricKey={key} value={metrics[key]} />
      ))}
    </div>
  )
}

function LevelCard({
  level,
  progress,
  onPlay,
}: {
  level: CrisisLevel
  progress: CrisisProgress
  onPlay: (id: number) => void
}) {
  const state = getCrisisLevelProgress(progress, level.id)
  const unlocked = isCrisisLevelUnlocked(progress, level.id)

  return (
    <button
      type="button"
      className={`level-card cb-level-card ${
        state.status === 'completed' ? 'is-completed' : ''
      } ${!unlocked ? 'is-locked' : ''}`}
      disabled={!unlocked}
      onClick={() => onPlay(level.id)}
    >
      <span className="level-index">{String(level.id).padStart(2, '0')}</span>
      <span className="level-name">{level.title}</span>
      {unlocked ? (
        state.status === 'completed' ? (
          <StarRow stars={state.stars} />
        ) : (
          <span className="level-state">
            <ArrowIcon />
          </span>
        )
      ) : (
        <span className="level-state">
          <LockIcon />
        </span>
      )}
      <span className="cb-level-code">
        {level.incidentCode} · {level.severity}
      </span>
      {state.status === 'completed' && (
        <span className="level-score">{state.bestScore} / 100</span>
      )}
    </button>
  )
}

function MiniBridge() {
  return (
    <div className="cb-mini-bridge" aria-hidden="true">
      {ROLE_IDS.map((role) => (
        <div className={`cb-mini-node cb-mini-node-${role}`} key={role}>
          <span>{CB_ROLE_CAST[role].mark}</span>
          <b>{ROLE_SHORT_LABELS[role]}</b>
          <small>
            {role === 'engineer'
              ? 'метрики и логи'
              : role === 'commander'
                ? 'runbook и решения'
                : 'статус и право'}
          </small>
        </div>
      ))}
    </div>
  )
}

function CrisisHub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: CrisisProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getCrisisCompletedCount(progress)
  const stars = getCrisisTotalStars(progress)
  const next = getCrisisNextLevel(progress)
  const achievements = getCrisisGame(progress).achievements

  return (
    <div className="app-shell cb-shell">
      <header className="topbar">
        <a className="brand" href={HUB_HASH}>
          <span className="brand-mark">CB</span>
          <span>
            <b>Crisis Bridge</b>
            <small>SkillForge · hotseat incident response</small>
          </span>
        </a>
        <div className="topbar-actions">
          <a className="button button-quiet" href="#/">
            Signal / Noise
          </a>
          <button type="button" className="button button-quiet" onClick={onImport}>
            Импорт
          </button>
          <button type="button" className="button button-quiet" onClick={onExport}>
            Экспорт
          </button>
        </div>
      </header>

      <main>
        <section className="hub-hero cb-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 смен · 3 главы · один пульт</span>
            <h1>
              Три пульта.
              <br />
              <em>Одна ночь.</em>
            </h1>
            <p className="hero-lead">
              Инженер видит метрики, командир — runbook, связист — статус и право.
              Никто не видит всё. Передавайте факты между ролями, пока инцидент не
              перерос в кризис.
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="button button-primary"
                onClick={() => onPlay(next)}
              >
                {completed === CB_TOTAL_LEVELS
                  ? 'Переиграть финал'
                  : completed > 0
                    ? 'Продолжить смену'
                    : 'Открыть первую смену'}
                <ArrowIcon />
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => scrollToId('cb-how')}
              >
                Как играть
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <strong>
                  {completed}/{CB_TOTAL_LEVELS}
                </strong>
                <span>смен закрыто</span>
              </div>
              <div>
                <strong>
                  {stars}/{CB_TOTAL_STARS}
                </strong>
                <span>звёзд собрано</span>
              </div>
              <div>
                <strong>{achievements.length}</strong>
                <span>
                  {plural(achievements.length, ['достижение', 'достижения', 'достижений'])}
                </span>
              </div>
            </div>
          </div>

          <aside className="hero-case cb-hero-case">
            <span className="mono">Учебная смена · вымышленный провайдер</span>
            <h2>{`ООО «Меридиан»`}</h2>
            <p>
              Платёжный сервис для малого бизнеса. 26 тысяч мерчантов, один
              дежурный пульт и три роли, которые обязаны говорить друг с другом.
            </p>
            <MiniBridge />
            <ul className="case-list">
              <li>Факт не переходит между ролями сам.</li>
              <li>Пересадка скрывает предыдущий пульт.</li>
              <li>Счёт держится на времени, ущербе и точности моста.</li>
            </ul>
          </aside>
        </section>

        <section className="section" id="cb-progress">
          <div className="section-head">
            <span className="section-label">Ночь смен</span>
            <div>
              <h2>Карта смен</h2>
              <p>
                Три главы: сначала сигнал, потом мост, затем огонь. Двенадцатая
                смена — финальный босс на пятнадцать минут.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / CB_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {CB_CHAPTERS.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getCrisisChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getCrisisChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {crisisBridgeLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <LevelCard
                        key={level.id}
                        level={level}
                        progress={progress}
                        onPlay={onPlay}
                      />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="cb-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как держать мост</h2>
              <p>
                Это hotseat: один компьютер, один пульт. Роль переключается
                вручную, а данные предыдущей роли исчезают с экрана.
              </p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Смотри глазами роли</h3>
              <p>
                Инженер видит метрики и логи, командир — runbook и окно изменений,
                связист — статус, SLA и право. Всё остальное для этой роли скрыто.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Передай факт, не пересказ</h3>
              <p>
                Передача стоит минуты и открывает роли нужный вариант решения.
                Лишний факт — шум, ошибочный адресат — удар по доверию.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Уложись в бюджет</h3>
              <p>
                Три–пять решений на смену. Здоровье сервиса, данные, регуляторный
                риск, доверие и минуты — всё меняется одновременно.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Пульт помнит только это устройство</h2>
              <p>
                Никаких аккаунтов, сети и «настоящих» участников. Экспортируй JSON,
                чтобы перенести прогресс, или импортируй и продолжить с лучшего
                результата. Импорт не понижает звёзды и счёт.
              </p>
              {achievements.length > 0 ? (
                <div className="achievements" aria-label="Достижения" role="group">
                  {achievements.map((achievement) => (
                    <span className="achievement" key={achievement}>
                      {achievementLabel(achievement)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="cb-empty-note">Достижений пока нет.</p>
              )}
            </div>
            <div className="save-actions">
              <button type="button" className="button button-primary" onClick={onExport}>
                Экспорт JSON
              </button>
              <button type="button" className="button button-secondary" onClick={onImport}>
                Импорт JSON
              </button>
              <button type="button" className="button button-danger" onClick={onReset}>
                Сбросить прогресс
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>Crisis Bridge · SkillForge</span>
        <span>12 смен · hotseat · JSON v1</span>
      </footer>
    </div>
  )
}

function RoleTabs({
  activeRole,
  disabled,
  onRequest,
  tabRefs,
}: {
  activeRole: RoleId
  disabled: boolean
  onRequest: (role: RoleId) => void
  tabRefs: RefObject<Record<RoleId, HTMLButtonElement | null>>
}) {
  function onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % ROLE_IDS.length
    if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + ROLE_IDS.length) % ROLE_IDS.length
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = ROLE_IDS.length - 1
    if (nextIndex === null) return
    event.preventDefault()
    tabRefs.current[ROLE_IDS[nextIndex]]?.focus()
  }

  return (
    <div className="cb-role-tabs" role="tablist" aria-label="Роли на мосту">
      {ROLE_IDS.map((role, index) => {
        const active = activeRole === role
        return (
          <button
            type="button"
            key={role}
            ref={(node) => {
              tabRefs.current[role] = node
            }}
            id={`cb-tab-${role}`}
            role="tab"
            aria-selected={active}
            aria-controls="cb-role-panel"
            tabIndex={active ? 0 : -1}
            className={`cb-role-tab ${active ? 'is-active' : ''}`}
            onClick={() => onRequest(role)}
            onKeyDown={(event) => onKeyDown(event, index)}
            disabled={disabled}
          >
            <span className="cb-role-tab-mark" aria-hidden="true">
              {CB_ROLE_CAST[role].mark}
            </span>
            <span className="cb-role-tab-copy">
              <b>{ROLE_SHORT_LABELS[role]}</b>
              <small>
                {role === 'engineer'
                  ? 'метрики · логи'
                  : role === 'commander'
                    ? 'runbook · решения'
                    : 'статус · право'}
              </small>
            </span>
            {active && <span className="cb-role-tab-state">пульт</span>}
          </button>
        )
      })}
    </div>
  )
}

function FactCard({
  level,
  factId,
  role,
  handoffs,
  disabled,
  onHandoff,
}: {
  level: CrisisLevel
  factId: string
  role: RoleId
  handoffs: { factId: string; to: RoleId }[]
  disabled: boolean
  onHandoff: (factId: string, to: RoleId) => void
}) {
  const fact = factById(level, factId)
  if (!fact) return null
  const targets = availableHandoffTargets(level, role, fact, handoffs)
  const received = fact.owner !== role
  const kindLabel =
    fact.kind === 'signal' ? 'телеметрия' : fact.kind === 'runbook' ? 'runbook' : 'право'

  return (
    <article className={`cb-fact cb-fact-${fact.kind}`}>
      <div className="cb-fact-top">
        <span className={`cb-kind cb-kind-${fact.kind}`}>{kindLabel}</span>
        <span className="cb-fact-origin">
          {received ? 'передано по мосту' : 'у этой роли'}
        </span>
      </div>
      <h4>{fact.title}</h4>
      <p>{fact.detail}</p>
      <div className="cb-fact-actions">
        {targets.length > 0 ? (
          targets.map((target) => (
            <button
              type="button"
              className="cb-handoff-button"
              key={target.role}
              onClick={() => onHandoff(fact.id, target.role)}
              disabled={disabled}
            >
              <span>Передать роли «{ROLE_SHORT_LABELS[target.role]}»</span>
              <span className="cb-minutes">{target.minutes} мин</span>
            </button>
          ))
        ) : (
          <span className="cb-fact-note">
            {handoffs.some((handoff) => handoff.factId === fact.id)
              ? 'Все доступные роли уже получили этот факт.'
              : 'У этой роли нет доступной передачи по сценарию.'}
          </span>
        )}
      </div>
    </article>
  )
}

function RolePanel({
  level,
  role,
  handoffs,
  minutesUsed,
  hiddenCount,
  pendingHandoff,
  feedback,
  disabled,
  onRequestHandoff,
  onConfirmHandoff,
  onCancelHandoff,
  panelRef,
  confirmRef,
  feedbackRef,
}: {
  level: CrisisLevel
  role: RoleId
  handoffs: { factId: string; to: RoleId }[]
  minutesUsed: number
  hiddenCount: number
  pendingHandoff: { factId: string; to: RoleId } | null
  feedback: HandoffFeedback | null
  disabled: boolean
  onRequestHandoff: (factId: string, to: RoleId) => void
  onConfirmHandoff: () => void
  onCancelHandoff: () => void
  panelRef: RefObject<HTMLElement | null>
  confirmRef: RefObject<HTMLElement | null>
  feedbackRef: RefObject<HTMLDivElement | null>
}) {
  const cast = CB_ROLE_CAST[role]
  const brief = level.roles[role]
  const facts = knowledgeFor(level, role, handoffs)
  const fact = pendingHandoff ? factById(level, pendingHandoff.factId) : undefined
  const target = fact && pendingHandoff ? handoffTarget(fact, pendingHandoff.to) : undefined
  const remaining = level.timeBudget - minutesUsed

  return (
    <section
      className="panel cb-role-panel"
      id="cb-role-panel"
      role="tabpanel"
      aria-labelledby={`cb-tab-${role}`}
      tabIndex={-1}
      ref={panelRef}
    >
      <div className="cb-role-head">
        <span className="cb-role-avatar" aria-hidden="true">
          {cast.mark}
        </span>
        <div>
          <span className="mono">Активный пульт</span>
          <h2>
            {cast.name} <span>· {cast.title}</span>
          </h2>
        </div>
        <span className="cb-visible-count">
          {facts.length} {plural(facts.length, ['факт', 'факта', 'фактов'])} на пульте
        </span>
      </div>

      <div className="cb-role-brief">
        <div>
          <span className="mono">Фокус</span>
          <p>{brief.focus}</p>
        </div>
        <div>
          <span className="mono">Видит</span>
          <p>{brief.sees}</p>
        </div>
        <div>
          <span className="mono">Слепые зоны</span>
          <p>{brief.blind}</p>
        </div>
      </div>

      <p className="cb-hidden-note">
        На пульте только информация роли «{ROLE_SHORT_LABELS[role]}». Скрыто от неё:{' '}
        {hiddenCount} {plural(hiddenCount, ['факт', 'факта', 'фактов'])} у других ролей.
        {handoffs.length > 0 && ' Факты, переданные по мосту, доступны только получателю.'}
      </p>

      <div className="cb-facts-head">
        <h3>Карточки пульта</h3>
        <span>факт → действие → решение</span>
      </div>
      <div className="cb-facts">
        {facts.map((item) => (
          <FactCard
            key={item.id}
            level={level}
            factId={item.id}
            role={role}
            handoffs={handoffs}
            disabled={disabled}
            onHandoff={onRequestHandoff}
          />
        ))}
      </div>

      {fact && target && pendingHandoff && (
        <section
          className="cb-handoff-confirm"
          ref={confirmRef}
          tabIndex={-1}
          aria-labelledby="cb-handoff-title"
        >
          <div>
            <span className="mono">Проверь передачу</span>
            <h3 id="cb-handoff-title">
              «{fact.title}» → {ROLE_SHORT_LABELS[pendingHandoff.to]}
            </h3>
            <p>
              Факт появится у роли «{ROLE_SHORT_LABELS[pendingHandoff.to]}» за{' '}
              {formatDuration(target.minutes)}. У вас он останется. Качество передачи
              станет известно после подтверждения.
            </p>
            <p className="cb-handoff-warning">
              {target.minutes > remaining
                ? `Бюджет будет превышен: осталось ${formatDuration(
                    Math.max(0, remaining),
                  )}. Инцидент завершится провалом по времени.`
                : `После передачи останется ${formatDuration(
                    remaining - target.minutes,
                  )}.`}
            </p>
          </div>
          <div className="cb-handoff-confirm-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={onConfirmHandoff}
            >
              Передать факт
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={onCancelHandoff}
            >
              Отмена
            </button>
          </div>
        </section>
      )}

      {feedback && (
        <div
          className={`cb-handoff-feedback cb-feedback-${feedback.quality}`}
          ref={feedbackRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
        >
          <div>
            <span className="mono">
              {HANDOFF_QUALITY_LABEL[feedback.quality]} · {feedback.title}
            </span>
            <p>{feedback.note}</p>
          </div>
          {feedback.effects && <EffectChips effects={feedback.effects} />}
        </div>
      )}
    </section>
  )
}

function DecisionPanel({
  level,
  decision,
  index,
  total,
  activeRole,
  handoffs,
  pending,
  disabled,
  onSelect,
  onRequestRole,
  panelRef,
}: {
  level: CrisisLevel
  decision: Decision
  index: number
  total: number
  activeRole: RoleId
  handoffs: { factId: string; to: RoleId }[]
  pending: string | null
  disabled: boolean
  onSelect: (option: DecisionOption) => void
  onRequestRole: (role: RoleId) => void
  panelRef: RefObject<HTMLElement | null>
}) {
  const decisionRole = decision.role
  const waiting = activeRole !== decisionRole

  return (
    <section
      className="panel cb-decision"
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="cb-decision-title"
    >
      <div className="panel-label">
        <span className="mono">
          Ход {index + 1} / {total}
        </span>
        <span className="mono">
          {decision.at} · решает {ROLE_SHORT_LABELS[decisionRole]}
        </span>
      </div>
      <h2 id="cb-decision-title">{decision.prompt}</h2>
      <p className="cb-decision-context">{decision.context}</p>

      {waiting ? (
        <div className="cb-decision-waiting">
          <p>
            Сейчас активен пульт «{ROLE_SHORT_LABELS[activeRole]}». Это решение
            принимает роль «{ROLE_SHORT_LABELS[decisionRole]}».
          </p>
          <p className="cb-decision-waiting-note">
            Проверьте, не нужно ли передать командиру или инженеру факт, который есть
            только у вас. После пересадки предыдущий пульт скроется.
          </p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onRequestRole(decisionRole)}
          >
            Передать пульт роли «{ROLE_SHORT_LABELS[decisionRole]}»
            <ArrowIcon />
          </button>
        </div>
      ) : (
        <>
          <div className="cb-options">
            {decision.options.map((option) => {
              const available = isOptionAvailable(level, decision, option, handoffs)
              const selected = pending === option.id
              return (
                <button
                  type="button"
                  key={option.id}
                  className={`cb-option ${selected ? 'is-selected' : ''} ${
                    available ? '' : 'is-locked'
                  }`}
                  onClick={() => onSelect(option)}
                  disabled={disabled || pending !== null || !available}
                  aria-pressed={selected}
                >
                  <span className="cb-option-top">
                    <b>{option.label}</b>
                    <span className="cb-option-time">{formatDuration(option.minutes)}</span>
                  </span>
                  <span className="cb-option-detail">{option.detail}</span>
                  <span className="cb-option-meta">
                    {!available && (
                      <span className="cb-tag is-locked">
                        Нужен факт с другого пульта
                      </span>
                    )}
                    {(option.tags ?? []).map((tag) => (
                      <span className="cb-tag" key={tag}>
                        {tagLabel(tag)}
                      </span>
                    ))}
                  </span>
                  <EffectChips effects={option.effects} />
                </button>
              )
            })}
          </div>
          {pending === null && (
            <p className="cb-decision-note">
              Сначала выберите действие, затем подтвердите последствие. Факты можно
              передавать до выбора решения.
            </p>
          )}
        </>
      )}
    </section>
  )
}

function ConsequencePanel({
  option,
  role,
  isLast,
  onContinue,
  panelRef,
}: {
  option: DecisionOption
  role: RoleId
  isLast: boolean
  onContinue: () => void
  panelRef: RefObject<HTMLElement | null>
}) {
  return (
    <section
      className="panel cb-consequence"
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="cb-consequence-title"
    >
      <div className="panel-label">
        <span className="mono">Последствие · {ROLE_SHORT_LABELS[role]}</span>
        <span className="mono">зафиксировано</span>
      </div>
      <h2 id="cb-consequence-title">Что произошло</h2>
      <p className="cb-consequence-text">{option.feedback}</p>
      <EffectChips effects={option.effects} />
      <div className="cb-consequence-actions">
        <button type="button" className="button button-primary" onClick={onContinue}>
          {isLast ? 'Подвести итог' : 'Следующий ход'} <ArrowIcon />
        </button>
        <span className="cb-consequence-note">Решение нельзя отменить.</span>
      </div>
    </section>
  )
}

function BridgeMap({
  level,
  activeRole,
  handoffs,
}: {
  level: CrisisLevel
  activeRole: RoleId
  handoffs: { factId: string; to: RoleId }[]
}) {
  return (
    <section className="cb-aside-card cb-bridge-map-card" aria-labelledby="cb-map-title">
      <span className="mono">Кто что видит</span>
      <h2 id="cb-map-title">Мост</h2>
      <div className="cb-bridge-map">
        {ROLE_IDS.map((role) => {
          const facts = knowledgeFor(level, role, handoffs)
          const received = facts.filter((fact) => fact.owner !== role).length
          return (
            <div
              className={`cb-bridge-node ${activeRole === role ? 'is-active' : ''}`}
              key={role}
            >
              <span className="cb-bridge-node-mark">{CB_ROLE_CAST[role].mark}</span>
              <div>
                <b>{ROLE_SHORT_LABELS[role]}</b>
                <small>
                  {facts.length} {plural(facts.length, ['факт', 'факта', 'фактов'])}
                  {received > 0 ? ` · ${received} передано` : ''}
                </small>
              </div>
            </div>
          )
        })}
      </div>
      <p className="cb-aside-note">
        Активная роль видит только свои карточки. Переданные факты остаются у
        получателя до конца смены.
      </p>
    </section>
  )
}

function Timeline({ entries }: { entries: TimelineEntry[] }) {
  if (entries.length === 0) {
    return <p className="cb-aside-empty">Пока пусто. Первый факт или решение впереди.</p>
  }
  return (
    <ol className="cb-timeline">
      {entries.map((entry) => (
        <li className={`cb-timeline-${entry.tone}`} key={entry.id}>
          <span className="mono">
            {entry.at} · {entry.kind === 'handoff' ? 'факт' : 'решение'}
          </span>
          <b>{entry.title}</b>
        </li>
      ))}
    </ol>
  )
}

function ResultPanel({
  level,
  result,
  steps,
  nextUnlocked,
  onRetry,
  onNext,
  onBack,
  panelRef,
}: {
  level: CrisisLevel
  result: CrisisResult
  steps: RunStep[]
  nextUnlocked: boolean
  onRetry: () => void
  onNext: () => void
  onBack: () => void
  panelRef: RefObject<HTMLElement | null>
}) {
  const passed = result.passed
  const isLast = level.id === CB_TOTAL_LEVELS
  const choices = choicesFromSteps(steps)

  return (
    <section
      className={`panel result-panel cb-result ${passed ? 'is-correct' : 'is-wrong'}`}
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="cb-result-title"
    >
      <div className="result-top">
        <div>
          <span className="mono">{passed ? 'Смена закрыта' : 'Порог не пройден'}</span>
          <h2 id="cb-result-title">{result.outcomeTitle}</h2>
        </div>
        <div className="result-score">
          <strong>{result.score}</strong>
          <span>/ 100</span>
        </div>
      </div>
      <div className="result-stars">
        <StarRow stars={result.stars} />
        <span>
          {result.correct} из {result.decisionsTotal} сильных решений ·{' '}
          {formatDuration(result.minutesUsed)} при бюджете{' '}
          {formatDuration(level.timeBudget)}
        </span>
      </div>
      {result.overtime > 0 && (
        <p className="cb-overtime">
          Просрочка {formatDuration(result.overtime)}: смена вышла за бюджет и
          считается проваленной по времени.
        </p>
      )}
      {result.failureReasons.length > 0 && (
        <>
          <ul className="cb-failure-list" aria-label="Причины провала">
            {result.failureReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          <p className="cb-result-note">
            Счёт проваленной смены ограничен 45/100, звёзды не начисляются.
          </p>
        </>
      )}
      <p className="cb-outcome">{result.outcomeText}</p>

      <div className="cb-breakdown" aria-label="Разбор счёта" role="group">
        {result.dimensions.map((dimension) => (
          <div className="cb-breakdown-row" key={dimension.key}>
            <span>{dimension.label}</span>
            <span className="cb-breakdown-bar" aria-hidden="true">
              <i style={{ width: `${(dimension.points / dimension.max) * 100}%` }} />
            </span>
            <strong>
              {dimension.points}/{dimension.max}
            </strong>
            <small>{dimension.detail}</small>
          </div>
        ))}
      </div>

      <h3 className="cb-result-subtitle">Состояние после смены</h3>
      <MetricGrid metrics={result.metrics} label="Итоговые показатели смены" />

      <h3 className="cb-result-subtitle">Мост фактов</h3>
      {result.handoffReviews.length === 0 ? (
        <p className="cb-result-note">
          Ни один факт не передан между ролями. Каждая роль работала со своей
          половиной картины.
        </p>
      ) : (
        <ul className="cb-handoff-review">
          {result.handoffReviews.map((review, index) => (
            <li key={`${review.factId}-${review.to}-${index}`}>
              <div>
                <span className={`cb-quality is-${review.quality}`}>
                  {HANDOFF_QUALITY_LABEL[review.quality]}
                </span>
                <span className="mono">{formatDuration(review.minutes)}</span>
              </div>
              <b>
                {review.factTitle}: {ROLE_SHORT_LABELS[review.from]} →{' '}
                {ROLE_SHORT_LABELS[review.to]}
              </b>
              <p>{review.note}</p>
            </li>
          ))}
        </ul>
      )}

      <h3 className="cb-result-subtitle">Разбор решений</h3>
      <ol className="cb-review">
        {level.decisions.map((decision, index) => {
          const choice = choices.find((item) => item.decisionId === decision.id)
          const option = decision.options.find((item) => item.id === choice?.optionId)
          const stronger = bestOption(decision)
          return (
            <li key={decision.id}>
              <div className="cb-review-head">
                <span className="mono">
                  {String(index + 1).padStart(2, '0')} · {decision.at} ·{' '}
                  {ROLE_SHORT_LABELS[decision.role]}
                </span>
                {option && (
                  <span className={`cb-quality is-${option.quality}`}>
                    {QUALITY_LABEL[option.quality]}
                  </span>
                )}
              </div>
              <b>{option?.label ?? 'Решение не принято'}</b>
              {option && <p>{option.feedback}</p>}
              {option && option.quality !== 'best' && stronger && (
                <p className="cb-review-best">
                  Сильнее: {stronger.label}. {stronger.feedback}
                </p>
              )}
            </li>
          )
        })}
      </ol>

      <details className="cb-timeline-details">
        <summary>Хроника смены</summary>
        <Timeline entries={result.timeline} />
      </details>

      <p className="result-debrief">{level.debrief}</p>
      <div className="result-actions">
        {passed ? (
          isLast ? (
            <button type="button" className="button button-primary" onClick={onBack}>
              К карте смен <ArrowIcon />
            </button>
          ) : (
            <button
              type="button"
              className="button button-primary"
              onClick={onNext}
              disabled={!nextUnlocked}
            >
              Следующая смена <ArrowIcon />
            </button>
          )
        ) : (
          <button type="button" className="button button-primary" onClick={onRetry}>
            Пройти заново
          </button>
        )}
        {passed && (
          <button type="button" className="button button-secondary" onClick={onRetry}>
            Пройти заново
          </button>
        )}
        {!(passed && isLast) && (
          <button type="button" className="button button-secondary" onClick={onBack}>
            К карте
          </button>
        )}
      </div>
      {passed && !isLast && !nextUnlocked && (
        <p className="cb-result-note">
          Следующая смена откроется после сохранения результата.
        </p>
      )}
    </section>
  )
}

function RoleSwitchDialog({
  currentRole,
  targetRole,
  onConfirm,
  onCancel,
}: {
  currentRole: RoleId
  targetRole: RoleId
  onConfirm: () => void
  onCancel: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(true, dialogRef, onCancel)

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal cb-switch-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cb-switch-title"
        aria-describedby="cb-switch-copy"
        ref={dialogRef}
        tabIndex={-1}
      >
        <span className="mono">Смена пульта</span>
        <h2 id="cb-switch-title">
          Передать пульт роли «{ROLE_SHORT_LABELS[targetRole]}»?
        </h2>
        <p className="modal-copy" id="cb-switch-copy">
          Сейчас активен пульт «{ROLE_SHORT_LABELS[currentRole]}». Его карточки и
          факты исчезнут с экрана. Новая роль увидит только то, что ей успели
          передать.
        </p>
        <p className="cb-switch-note">
          Пересадка не тратит минуты. Но вернуться к старой роли можно только через
          такое же подтверждение.
        </p>
        <div className="modal-actions">
          <button type="button" className="button button-primary" onClick={onConfirm}>
            Передать пульт
          </button>
          <button type="button" className="button button-secondary" onClick={onCancel}>
            Остаться
          </button>
        </div>
      </div>
    </div>
  )
}

function ImportDialog({
  candidate,
  error,
  onMerge,
  onReplace,
  onClose,
}: {
  candidate: CrisisProgress | null
  error: string
  onMerge: () => void
  onReplace: () => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(true, dialogRef, onClose)
  const levels = candidate ? candidate.games[CB_GAME_ID].levels : {}

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal cb-import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cb-import-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <span className="mono">Импорт прогресса</span>
        <h2 id="cb-import-title">
          {error ? 'Файл не подошёл' : 'Проверь перед импортом'}
        </h2>
        {error ? (
          <p className="modal-error">{error}</p>
        ) : candidate ? (
          <>
            <p className="modal-copy">
              В файле: {Object.keys(levels).length}{' '}
              {plural(Object.keys(levels).length, ['смена', 'смены', 'смен'])} и{' '}
              {getCrisisTotalStars(candidate)}{' '}
              {plural(getCrisisTotalStars(candidate), [
                'звезда',
                'звезды',
                'звёзд',
              ])}
              . Можно слить с текущим прогрессом или заменить его.
            </p>
            <div className="import-summary">
              {crisisBridgeLevels.map((level) => {
                const imported = levels[String(level.id)]
                return (
                  <span key={level.id}>
                    {String(level.id).padStart(2, '0')} ·{' '}
                    {imported ? `${imported.stars}★ / ${imported.bestScore}` : '—'}
                  </span>
                )
              })}
            </div>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={onMerge}>
                Слить
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={onReplace}
              >
                Заменить
              </button>
              <button type="button" className="button button-quiet" onClick={onClose}>
                Отмена
              </button>
            </div>
          </>
        ) : null}
        {error && (
          <div className="modal-actions">
            <button type="button" className="button button-primary" onClick={onClose}>
              Закрыть
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function CrisisGame({
  level,
  progress,
  onBack,
  onFinish,
  onNext,
}: {
  level: CrisisLevel
  progress: CrisisProgress
  onBack: () => void
  onFinish: (levelId: number, result: CrisisResult) => void
  onNext: (levelId: number) => void
}) {
  const [activeRole, setActiveRole] = useState<RoleId>('commander')
  const [steps, setSteps] = useState<RunStep[]>([])
  const [pendingOption, setPendingOption] = useState<string | null>(null)
  const [pendingHandoff, setPendingHandoff] = useState<{
    factId: string
    to: RoleId
  } | null>(null)
  const [switchRole, setSwitchRole] = useState<RoleId | null>(null)
  const [feedback, setFeedback] = useState<HandoffFeedback | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const rolePanelRef = useRef<HTMLElement>(null)
  const decisionRef = useRef<HTMLElement>(null)
  const consequenceRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)
  const confirmRef = useRef<HTMLElement>(null)
  const tabRefs = useRef<Record<RoleId, HTMLButtonElement | null>>({
    engineer: null,
    commander: null,
    comms: null,
  })
  const justSwitched = useRef(false)

  const preview = useMemo(() => evaluateRun(level, steps), [level, steps])
  const handoffs = useMemo(() => handoffsFromSteps(steps), [steps])
  const choices = choicesFromSteps(steps)
  const choiceCount = choices.length
  const finished = choiceCount === level.decisions.length
  const result = finished ? preview : null
  const currentDecision = level.decisions[choiceCount]
  const currentOption = currentDecision?.options.find(
    (option) => option.id === pendingOption,
  )
  const display =
    pendingOption && currentDecision
      ? evaluateRun(level, [
          ...steps,
          {
            kind: 'choice',
            decisionId: currentDecision.id,
            optionId: pendingOption,
          },
        ])
      : preview
  const remaining = level.timeBudget - display.minutesUsed
  const stored = getCrisisLevelProgress(progress, level.id)
  const nextLevelId = Math.min(level.id + 1, CB_TOTAL_LEVELS)
  const nextUnlocked = isCrisisLevelUnlocked(progress, nextLevelId)
  const activeFacts = knowledgeFor(level, activeRole, handoffs)
  const hiddenCount = level.facts.length - activeFacts.length
  const visibleTimeline = maskTimelineForRole(
    level,
    activeRole,
    handoffs,
    display.timeline,
  )

  useEffect(() => {
    if (pendingOption) focusPanel(consequenceRef.current)
  }, [pendingOption])

  useEffect(() => {
    if (pendingHandoff) focusPanel(confirmRef.current)
  }, [pendingHandoff])

  useEffect(() => {
    if (feedback) focusPanel(feedbackRef.current)
  }, [feedback])

  useEffect(() => {
    if (result) focusPanel(resultRef.current)
  }, [result])

  useEffect(() => {
    if (choiceCount > 0 && !finished && pendingOption === null) {
      focusPanel(decisionRef.current)
    }
  }, [choiceCount, finished, pendingOption])

  useEffect(() => {
    if (!justSwitched.current) return
    justSwitched.current = false
    focusPanel(rolePanelRef.current)
  }, [activeRole])

  function requestRole(role: RoleId) {
    if (role === activeRole || result) return
    setSwitchRole(role)
  }

  function confirmRoleSwitch() {
    if (!switchRole) return
    const nextRole = switchRole
    justSwitched.current = true
    setActiveRole(nextRole)
    setSwitchRole(null)
    setPendingHandoff(null)
    setFeedback(null)
    setAnnouncement(`Пульт у роли «${ROLE_SHORT_LABELS[nextRole]}». Данные прошлой роли скрыты.`)
  }

  function cancelRoleSwitch() {
    setSwitchRole(null)
    tabRefs.current[activeRole]?.focus()
  }

  function requestHandoff(factId: string, to: RoleId) {
    if (result || pendingOption) return
    setPendingHandoff({ factId, to })
    setFeedback(null)
  }

  function cancelHandoff() {
    setPendingHandoff(null)
    tabRefs.current[activeRole]?.focus()
  }

  function confirmHandoff() {
    if (!pendingHandoff || result || pendingOption) return
    const fact = factById(level, pendingHandoff.factId)
    const target = fact ? handoffTarget(fact, pendingHandoff.to) : undefined
    if (!fact || !target) return

    const step: RunStep = {
      kind: 'handoff',
      factId: fact.id,
      to: pendingHandoff.to,
    }
    setSteps((current) => [...current, step])
    setFeedback({
      title: `${fact.title} → ${ROLE_SHORT_LABELS[pendingHandoff.to]}`,
      note: target.note,
      quality: target.quality,
      effects: target.effects,
    })
    setPendingHandoff(null)
    setAnnouncement(
      `Факт передан роли «${ROLE_SHORT_LABELS[pendingHandoff.to]}». Потрачено ${formatDuration(
        target.minutes,
      )}.`,
    )
  }

  function selectOption(option: DecisionOption) {
    if (!currentDecision || result || pendingOption !== null) return
    if (!isOptionAvailable(level, currentDecision, option, handoffs)) return
    setPendingOption(option.id)
    setPendingHandoff(null)
    setFeedback(null)
  }

  function continueDecision() {
    if (!pendingOption || !currentDecision || result) return
    const choice = {
      kind: 'choice' as const,
      decisionId: currentDecision.id,
      optionId: pendingOption,
    }
    const nextSteps = [...steps, choice]
    setSteps(nextSteps)
    setPendingOption(null)
    const nextRemaining = level.timeBudget - display.minutesUsed
    setAnnouncement(
      `Решение зафиксировано. Осталось ${formatDuration(Math.max(0, nextRemaining))}.`,
    )

    if (choiceCount + 1 === level.decisions.length) {
      const nextResult = evaluateRun(level, nextSteps)
      onFinish(level.id, nextResult)
    }
  }

  function retry() {
    setSteps([])
    setPendingOption(null)
    setPendingHandoff(null)
    setFeedback(null)
    setActiveRole('commander')
    setAnnouncement('Смена начата заново.')
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
  }

  return (
    <div className="app-shell game-shell cb-shell">
      <header className="topbar">
        <button
          type="button"
          className="back-link"
          onClick={onBack}
        >
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">
            Смена {String(level.id).padStart(2, '0')} / {CB_TOTAL_LEVELS}
          </span>
          <span className="top-sep" aria-hidden="true">
            ·
          </span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className={`cb-chip ${remaining < 0 ? 'is-over' : ''}`}>
            <span className="cb-chip-label">Осталось</span>{' '}
            {formatDuration(Math.max(0, remaining))}
          </span>
          <span className="cb-chip cb-chip-role">
            Пульт: {ROLE_SHORT_LABELS[activeRole]}
          </span>
        </div>
      </header>

      <main>
        <section className="cb-incident-head" aria-label="Состояние инцидента">
          <div className="cb-incident-id">
            <span className="mono">{level.incidentCode}</span>
            <strong>{level.title}</strong>
            <span>{level.service}</span>
          </div>
          <div className="cb-head-cell">
            <span className="mono">Критичность</span>
            <strong className="cb-sev">{level.severity}</strong>
            <span>{severityLabel(level.severity)}</span>
          </div>
          <div className="cb-head-cell">
            <span className="mono">Таймер</span>
            <strong className={remaining < 0 ? 'is-over' : ''}>
              {formatDuration(Math.max(0, remaining))}
            </strong>
            <span>
              {display.minutesUsed} из {level.timeBudget} мин
            </span>
          </div>
          <div className="cb-head-cell cb-head-health">
            <div>
              <span className="mono">Сервис</span>
              <strong>{display.metrics.health}/100</strong>
            </div>
            <span className={`cb-health-bar cb-tone-${metricTone('health', display.metrics.health)}`} aria-hidden="true">
              <i style={{ width: `${display.metrics.health}%` }} />
            </span>
            <span>{metricState('health', display.metrics.health)}</span>
          </div>
        </section>

        <div className="cb-game-hero">
          <div>
            <span className="eyebrow">
              Глава {level.chapter} · {level.clock} · {level.severity}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="cb-attempt">
            <span className="mono">Попытки</span>
            <strong>{stored.attempts}</strong>
            <span>{stored.bestScore > 0 ? `лучший ${stored.bestScore}/100` : 'ещё не закрыта'}</span>
          </div>
        </div>

        <div className="cb-layout">
          <div className="cb-main">
            <section className="panel cb-brief" aria-labelledby="cb-brief-title">
              <div className="panel-label">
                <span className="mono">Сводка смены</span>
                <span className="mono">
                  бюджет {formatDuration(level.timeBudget)} · {level.clock}
                </span>
              </div>
              <h2 className="cb-brief-title" id="cb-brief-title">
                {level.incidentCode}: {level.title}
              </h2>
              <p className="brief-text">{level.brief}</p>
              <div className="cb-severity-row">
                <span className="cb-sev-badge">{level.severity}</span>
                <span>{level.service}</span>
                <span>
                  {level.decisions.length}{' '}
                  {plural(level.decisions.length, ['решение', 'решения', 'решений'])} ·{' '}
                  {level.facts.length}{' '}
                  {plural(level.facts.length, ['факт', 'факта', 'фактов'])}
                </span>
              </div>
              {level.chapter === 3 && (
                <p className="cb-disclaimer">
                  Учебный сценарий: нормы 152-ФЗ и роли регулятора упрощены. Это не
                  юридическая консультация. Компания и инциденты вымышлены.
                </p>
              )}
              <MetricGrid metrics={display.metrics} label="Текущие показатели смены" />
            </section>

            {!result && (
              <RoleTabs
                activeRole={activeRole}
                disabled={pendingOption !== null}
                onRequest={requestRole}
                tabRefs={tabRefs}
              />
            )}

            {!result && (
              <RolePanel
                level={level}
                role={activeRole}
                handoffs={handoffs}
                minutesUsed={display.minutesUsed}
                hiddenCount={hiddenCount}
                pendingHandoff={pendingHandoff}
                feedback={feedback}
                disabled={pendingOption !== null}
                onRequestHandoff={requestHandoff}
                onConfirmHandoff={confirmHandoff}
                onCancelHandoff={cancelHandoff}
                panelRef={rolePanelRef}
                confirmRef={confirmRef}
                feedbackRef={feedbackRef}
              />
            )}

            {!result && currentDecision && (
              <>
                <DecisionPanel
                  level={level}
                  decision={currentDecision}
                  index={choiceCount}
                  total={level.decisions.length}
                  activeRole={activeRole}
                  handoffs={handoffs}
                  pending={pendingOption}
                  disabled={finished}
                  onSelect={selectOption}
                  onRequestRole={requestRole}
                  panelRef={decisionRef}
                />
                {currentOption && (
                  <ConsequencePanel
                    option={currentOption}
                    role={currentDecision.role}
                    isLast={choiceCount === level.decisions.length - 1}
                    onContinue={continueDecision}
                    panelRef={consequenceRef}
                  />
                )}
              </>
            )}

            {result && (
              <ResultPanel
                level={level}
                result={result}
                steps={steps}
                nextUnlocked={nextUnlocked}
                onRetry={retry}
                onNext={() => onNext(nextLevelId)}
                onBack={onBack}
                panelRef={resultRef}
              />
            )}
          </div>

          <aside className="cb-aside">
            <section className="cb-aside-card" aria-labelledby="cb-seconds-title">
              <span className="mono">Часы смены</span>
              <h2 id="cb-seconds-title" className={remaining < 0 ? 'is-over' : ''}>
                {formatDuration(display.minutesUsed)}
              </h2>
              <div className="cb-aside-progress">
                <span>бюджет</span>
                <strong>{formatDuration(level.timeBudget)}</strong>
              </div>
              <div className="cb-aside-meter" aria-hidden="true">
                <span
                  style={{
                    width: `${Math.min(
                      100,
                      (display.minutesUsed / Math.max(1, level.timeBudget)) * 100,
                    )}%`,
                  }}
                />
              </div>
              <p className="cb-aside-note">
                {remaining < 0
                  ? `Просрочка ${formatDuration(Math.abs(remaining))}. Смена уже не может быть зачтена.`
                  : `Осталось ${formatDuration(remaining)}. Передача факта и решение тратят минуты.`}
              </p>
            </section>

            <section className="cb-aside-card" aria-labelledby="cb-metrics-title">
              <span className="mono">Показатели</span>
              <h2 id="cb-metrics-title">Риски и доверие</h2>
              <div className="cb-aside-metrics">
                {METRIC_KEYS.map((key) => (
                  <div className={`cb-aside-metric cb-tone-${metricTone(key, display.metrics[key])}`} key={key}>
                    <span>{METRIC_SHORT_LABELS[key]}</span>
                    <strong>{display.metrics[key]}</strong>
                  </div>
                ))}
              </div>
              <p className="cb-aside-note">
                Здоровье и доверие важны сверху, потери данных и регуляторный риск —
                снизу. Порог провала виден в отчёте.
              </p>
            </section>

            <BridgeMap level={level} activeRole={activeRole} handoffs={handoffs} />

            <section className="cb-aside-card" aria-labelledby="cb-timeline-title">
              <span className="mono">Хроника</span>
              <h2 id="cb-timeline-title">Что уже случилось</h2>
              <Timeline entries={visibleTimeline} />
            </section>

            <section className="cb-aside-card cb-aside-rule">
              <span className="mono">Правило моста</span>
              <p>
                «Если факт не передан — для другой роли его не существует. Решение
                без факта — это ставка».
              </p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Crisis Bridge · hotseat · локальный прогресс · JSON v1</span>
      </footer>

      {switchRole && (
        <RoleSwitchDialog
          currentRole={activeRole}
          targetRole={switchRole}
          onConfirm={confirmRoleSwitch}
          onCancel={cancelRoleSwitch}
        />
      )}

      <div className="visually-hidden" role="status" aria-live="polite">
        {result
          ? `Смена завершена. Счёт ${result.score} из 100. ${result.stars} из 3 звёзд. ${result.outcomeTitle}.`
          : announcement}
      </div>
    </div>
  )
}

export default function CrisisBridgeApp() {
  const [progress, setProgress] = useState(() => loadCrisisProgress())
  const [route, setRoute] = useState<CrisisRoute>(() => readCrisisRoute())
  const [candidate, setCandidate] = useState<CrisisProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    saveCrisisProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHash = () => setRoute(readCrisisRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const routedLevel =
    route.name === 'play'
      ? crisisBridgeLevels.find((level) => level.id === route.level) ?? null
      : null
  const activeLevel =
    routedLevel && isCrisisLevelUnlocked(progress, routedLevel.id) ? routedLevel : null

  useEffect(() => {
    document.title = activeLevel
      ? `${activeLevel.title} — Crisis Bridge`
      : 'Crisis Bridge — SkillForge'
  }, [activeLevel])

  function play(levelId: number) {
    if (!isCrisisLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function hub() {
    window.location.hash = HUB_HASH
  }

  function finish(levelId: number, result: CrisisResult) {
    setProgress((current) => recordCrisisAttempt(current, levelId, result))
  }

  function exportProgress() {
    const blob = new Blob([serializeCrisisProgress(progress)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-crisis-bridge-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function openImport() {
    setImportError('')
    fileInput.current?.click()
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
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
      setCandidate(parseCrisisProgress(text))
      setImportError('')
    } catch (error) {
      setCandidate(null)
      setImportError(
        error instanceof Error ? error.message : 'Не удалось прочитать файл.',
      )
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) =>
      mode === 'replace' ? candidate : mergeCrisisProgress(current, candidate),
    )
    setCandidate(null)
    setImportError('')
  }

  function reset() {
    if (
      window.confirm(
        'Сбросить весь прогресс Crisis Bridge? Это действие нельзя отменить.',
      )
    ) {
      setProgress(resetCrisisProgress())
    }
  }

  const modalOpen = Boolean(candidate) || Boolean(importError)

  return (
    <>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        aria-label="Импорт прогресса Crisis Bridge"
        tabIndex={-1}
      />

      {activeLevel ? (
        <CrisisGame
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={hub}
          onFinish={finish}
          onNext={play}
        />
      ) : (
        <CrisisHub
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={openImport}
          onReset={reset}
        />
      )}

      {modalOpen && (
        <ImportDialog
          candidate={candidate}
          error={importError}
          onMerge={() => applyImport('merge')}
          onReplace={() => applyImport('replace')}
          onClose={() => {
            setCandidate(null)
            setImportError('')
          }}
        />
      )}
    </>
  )
}

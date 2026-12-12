import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import {
  ZD_CHAPTERS,
  ZD_ROLE_CAST,
  ZD_TOTAL_LEVELS,
  ZD_TOTAL_STARS,
  zeroDayLevels,
} from './levels'
import {
  METRIC_LABELS,
  METRIC_SHORT_LABELS,
  QUALITY_LABEL,
  ROLE_LABELS,
  bestOption,
  effectSummary,
  evaluateLevel,
  formatDuration,
  minutesForChoices,
  metricsForChoices,
  riskIndex,
  riskLabel,
  riskTone,
} from './engine'
import {
  ZD_ACHIEVEMENT_LABELS,
  ZD_GAME_ID,
  createZeroDayProgress,
  getZeroDayChapterCompleted,
  getZeroDayChapterStars,
  getZeroDayCompletedCount,
  getZeroDayGame,
  getZeroDayLevelProgress,
  getZeroDayNextLevel,
  getZeroDayTotalStars,
  isZeroDayLevelUnlocked,
  loadZeroDayProgress,
  mergeZeroDayProgress,
  parseZeroDayProgress,
  recordZeroDayAttempt,
  resetZeroDayProgress,
  saveZeroDayProgress,
  serializeZeroDayProgress,
} from './progress'
import {
  METRIC_KEYS,
  ROLE_IDS,
  type Choice,
  type Decision,
  type DecisionOption,
  type Metrics,
  type RoleId,
  type ZeroDayLevel,
  type ZeroDayResult,
} from './types'
import './styles.css'

const HUB_HASH = '#/games/zero-day'

type ZeroDayRoute = { name: 'hub' } | { name: 'play'; level: number }

function readZeroDayRoute(): ZeroDayRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/zero-day\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= ZD_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
}

function playHash(level: number): string {
  return `#/games/zero-day/play/${level}`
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
  return ZD_ACHIEVEMENT_LABELS[id] ?? id
}

function MetricGrid({ metrics, label }: { metrics: Metrics; label: string }) {
  return (
    <div className="zd-metrics" aria-label={label} role="group">
      {METRIC_KEYS.map((key) => {
        const value = metrics[key]
        return (
          <div className={`zd-metric zd-tone-${riskTone(value)}`} key={key}>
            <div className="zd-metric-head">
              <span>{METRIC_LABELS[key]}</span>
              <strong>{value}</strong>
            </div>
            <p className="zd-metric-state">{riskLabel(value)}</p>
            <span className="zd-meter" aria-hidden="true">
              <i style={{ width: `${value}%` }} />
            </span>
          </div>
        )
      })}
    </div>
  )
}

function EffectChips({ effects }: { effects: Partial<Metrics> }) {
  return (
    <span className="zd-effects" aria-label={effectSummary(effects)} role="group">
      {METRIC_KEYS.map((key) => {
        const delta = effects[key]
        if (typeof delta !== 'number' || delta === 0) return null
        const good = delta < 0
        return (
          <span className={`zd-effect ${good ? 'is-good' : 'is-bad'}`} key={key}>
            <span aria-hidden="true">{good ? '↓' : '↑'}</span>
            <span className="visually-hidden">
              {good ? 'снижает' : 'повышает'}
            </span>
            {METRIC_SHORT_LABELS[key]} {Math.abs(delta)}
          </span>
        )
      })}
    </span>
  )
}

function LevelCard({
  level,
  progress,
  onPlay,
}: {
  level: ZeroDayLevel
  progress: ReturnType<typeof createZeroDayProgress>
  onPlay: (id: number) => void
}) {
  const state = getZeroDayLevelProgress(progress, level.id)
  const unlocked = isZeroDayLevelUnlocked(progress, level.id)
  const label = unlocked
    ? `Инцидент ${level.id}: ${level.title}, ${level.incidentCode}. ${
        state.status === 'completed'
          ? `${state.stars} из 3 звёзд, лучший счёт ${state.bestScore}.`
          : 'Доступен.'
      }`
    : `Инцидент ${level.id}: ${level.title}, ${level.incidentCode}. Заблокирован.`

  return (
    <button
      type="button"
      className={`level-card zd-level-card ${
        state.status === 'completed' ? 'is-completed' : ''
      } ${!unlocked ? 'is-locked' : ''}`}
      disabled={!unlocked}
      onClick={() => onPlay(level.id)}
      aria-label={label}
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
      <span className="zd-level-code">{level.incidentCode}</span>
      {state.status === 'completed' && (
        <span className="level-score">{state.bestScore} / 100</span>
      )}
    </button>
  )
}

function ZeroDayHub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: ReturnType<typeof createZeroDayProgress>
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getZeroDayCompletedCount(progress)
  const stars = getZeroDayTotalStars(progress)
  const next = getZeroDayNextLevel(progress)
  const achievements = getZeroDayGame(progress).achievements

  return (
    <div className="app-shell zd-shell">
      <header className="topbar">
        <a className="brand" href={HUB_HASH} aria-label="Zero Day: Office — в меню">
          <span className="brand-mark">ZD</span>
          <span>
            <b>Zero Day: Office</b>
            <small>SkillForge · incident response</small>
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
        <section className="hub-hero zd-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 инцидентов · 3 главы · 4 роли</span>
            <h1>
              Один фишинг.
              <br />
              <em>Двенадцать последствий.</em>
            </h1>
            <p className="hero-lead">
              Ты — дежурный по инцидентам в «Северном Ветре». Подключай SOC, инженера,
              юриста и коммуникации, принимай решения по минутам и отвечай за данные,
              простой и закон.
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="button button-primary"
                onClick={() => onPlay(next)}
              >
                {completed === ZD_TOTAL_LEVELS
                  ? 'Переиграть финал'
                  : completed > 0
                    ? 'Продолжить смену'
                    : 'Открыть инцидент'}
                <ArrowIcon />
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => scrollToId('zd-how')}
              >
                Как играть
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <strong>
                  {completed}/{ZD_TOTAL_LEVELS}
                </strong>
                <span>инцидентов закрыто</span>
              </div>
              <div>
                <strong>
                  {stars}/{ZD_TOTAL_STARS}
                </strong>
                <span>звёзд собрано</span>
              </div>
              <div>
                <strong>{achievements.length}</strong>
                <span>{plural(achievements.length, ['достижение', 'достижения', 'достижений'])}</span>
              </div>
            </div>
          </div>

          <aside className="hero-case zd-hero-case">
            <span className="mono">Учебный инцидент · вымышленная компания</span>
            <h2>ООО «Северный Ветер»</h2>
            <p>
              Логистика, 840 сотрудников, два склада. Одно письмо запускает цепочку
              из двенадцати инцидентов — от фишинга до кризис-совета.
            </p>
            <div className="zd-console">
              <div>
                <span>INC-2409-01</span>
                <b>фишинг</b>
              </div>
              <div>
                <span>09:12</span>
                <b>первый звонок</b>
              </div>
              <div>
                <span>4 роли</span>
                <b>2–3 слота в штабе</b>
              </div>
            </div>
            <ul className="case-list">
              <li>Сначала факты, потом действия.</li>
              <li>Один выбор меняет риск, простой и закон.</li>
              <li>Три звезды — за связное решение, а не за скорость.</li>
            </ul>
          </aside>
        </section>

        <section className="section" id="zd-progress">
          <div className="section-head">
            <span className="section-label">Смена №003</span>
            <div>
              <h2>Карта инцидентов</h2>
              <p>
                Три главы добавляют новые последствия: сначала обнаружить, потом
                удержать, затем ответить перед людьми и регулятором.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / ZD_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {ZD_CHAPTERS.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getZeroDayChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getZeroDayChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {zeroDayLevels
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

        <section className="section section-how" id="zd-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как вести инцидент</h2>
              <p>Один экран — один выбор. Последствия видны сразу, отменить нельзя.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Читай сводку</h3>
              <p>
                Время, системы и пять рисков. Критичность — не единственный счёт:
                простой и регуляторный риск растут от разных решений.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Подключай роли</h3>
              <p>
                У SOC, инженера, юриста и коммуникаций разные факты. Слотов меньше,
                чем ролей, а некоторые действия без нужной роли недоступны.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Решай по минутам</h3>
              <p>
                Три–пять решений на инцидент. Быстрое действие может стоить простоя,
                осторожное — данных. Итог — счёт, звёзды и разбор.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Смена помнит только это устройство</h2>
              <p>
                Никаких аккаунтов и серверов. Экспортируй JSON, чтобы перенести прогресс,
                или импортируй и продолжить с лучшего результата. Импорт не понижает
                звёзды и счёт.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" aria-label="Достижения" role="group">
                  {achievements.map((achievement) => (
                    <span className="achievement" key={achievement}>
                      {achievementLabel(achievement)}
                    </span>
                  ))}
                </div>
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
        <span>Zero Day: Office · SkillForge</span>
        <span>12 инцидентов · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function RolePanel({
  level,
  consulted,
  disabled,
  onConsult,
}: {
  level: ZeroDayLevel
  consulted: RoleId[]
  disabled: boolean
  onConsult: (id: RoleId) => void
}) {
  const slotsFull = consulted.length >= level.roleSlots

  return (
    <section className="panel zd-roles" aria-labelledby="zd-roles-title">
      <div className="panel-label">
        <span className="mono">Штаб · роли</span>
        <span className="mono">
          {consulted.length}/{level.roleSlots} подключено
        </span>
      </div>
      <h2 id="zd-roles-title">Кого зовём в штаб?</h2>
      <p className="zd-role-intro">
        Скрытые факты открываются только после подключения. Слоты не восстанавливаются:
        выбирай, чья информация нужна для следующих решений.
      </p>
      <div className="zd-role-grid">
        {ROLE_IDS.map((id) => {
          const cast = ZD_ROLE_CAST[id]
          const brief = level.roles[id]
          const active = consulted.includes(id)
          return (
            <article
              id={`zd-role-${id}`}
              className={`zd-role ${active ? 'is-active' : ''}`}
              key={id}
              tabIndex={-1}
              aria-labelledby={`zd-role-name-${id}`}
            >
              <div className="zd-role-head">
                <span className="zd-role-mark" aria-hidden="true">
                  {cast.mark}
                </span>
                <div>
                  <b id={`zd-role-name-${id}`}>{cast.name}</b>
                  <span>{cast.title}</span>
                </div>
              </div>
              <p className="zd-role-focus">{brief.focus}</p>
              {active ? (
                <div className="zd-role-intel">
                  <span className="mono">Что известно</span>
                  <p>{brief.intel}</p>
                  <p className="zd-role-blind">Не видит: {brief.blindSpot}</p>
                </div>
              ) : (
                <button
                  type="button"
                  className="button button-secondary zd-role-button"
                  onClick={() => onConsult(id)}
                  disabled={disabled || slotsFull}
                  aria-label={`Подключить роль: ${cast.name}, ${cast.title}`}
                >
                  {slotsFull ? 'Слоты заняты' : 'Подключить'}
                  <span aria-hidden="true">+1</span>
                </button>
              )}
            </article>
          )
        })}
      </div>
      <p className="zd-role-note">
        {slotsFull
          ? 'Штаб заполнен. Остальные роли можно будет подключить в следующем инциденте.'
          : `Свободных слотов: ${level.roleSlots - consulted.length}.`}
      </p>
    </section>
  )
}

function DecisionPanel({
  decision,
  index,
  total,
  pending,
  consulted,
  onSelect,
  panelRef,
}: {
  decision: Decision
  index: number
  total: number
  pending: string | null
  consulted: RoleId[]
  onSelect: (option: DecisionOption) => void
  panelRef: RefObject<HTMLElement | null>
}) {
  return (
    <section
      className="panel zd-decision"
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="zd-decision-title"
    >
      <div className="panel-label">
        <span className="mono">
          Решение {index + 1} / {total}
        </span>
        <span className="mono">{decision.at}</span>
      </div>
      <h2 id="zd-decision-title">{decision.prompt}</h2>
      <p className="zd-decision-context">{decision.context}</p>
      <div className="zd-options">
        {decision.options.map((option) => {
          const requiredRole = option.requiresRole
          const locked = requiredRole ? !consulted.includes(requiredRole) : false
          const selected = pending === option.id
          return (
            <button
              type="button"
              key={option.id}
              className={`zd-option ${selected ? 'is-selected' : ''} ${
                locked ? 'is-locked' : ''
              }`}
              onClick={() => onSelect(option)}
              disabled={pending !== null || locked}
              aria-pressed={selected}
            >
              <span className="zd-option-top">
                <b>{option.label}</b>
                <span className="zd-option-time">{formatDuration(option.minutes)}</span>
              </span>
              <span className="zd-option-detail">{option.detail}</span>
              <span className="zd-option-meta">
                {option.requiresRole && (
                  <span className={`zd-tag ${locked ? 'is-locked' : 'is-role'}`}>
                    {locked
                      ? `Нужен ${ROLE_LABELS[option.requiresRole]}`
                      : `${ROLE_LABELS[option.requiresRole]} в штабе`}
                  </span>
                )}
                {option.tags?.includes('communication') && (
                  <span className="zd-tag">коммуникация</span>
                )}
                {option.tags?.includes('compliance') && (
                  <span className="zd-tag">комплаенс</span>
                )}
              </span>
              <EffectChips effects={option.effects} />
            </button>
          )
        })}
      </div>
      {pending === null && (
        <p className="zd-decision-note">
          Выбор фиксируется сразу. Сначала проверь, хватает ли роли и времени.
        </p>
      )}
    </section>
  )
}

function ConsequencePanel({
  option,
  isLast,
  onContinue,
  panelRef,
}: {
  option: DecisionOption
  isLast: boolean
  onContinue: () => void
  panelRef: RefObject<HTMLElement | null>
}) {
  return (
    <section
      className="panel zd-consequence"
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="zd-consequence-title"
    >
      <div className="panel-label">
        <span className="mono">Последствие</span>
        <span className="mono">зафиксировано</span>
      </div>
      <h2 id="zd-consequence-title">Что произошло</h2>
      <p className="zd-consequence-text">{option.feedback}</p>
      <EffectChips effects={option.effects} />
      <div className="zd-consequence-actions">
        <button type="button" className="button button-primary" onClick={onContinue}>
          {isLast ? 'Подвести итог' : 'Следующее решение'} <ArrowIcon />
        </button>
        <span className="zd-consequence-note">Решение нельзя отменить.</span>
      </div>
    </section>
  )
}

function ResultPanel({
  level,
  choices,
  result,
  nextUnlocked,
  onRetry,
  onNext,
  onBack,
  panelRef,
}: {
  level: ZeroDayLevel
  choices: Choice[]
  result: ZeroDayResult
  nextUnlocked: boolean
  onRetry: () => void
  onNext: () => void
  onBack: () => void
  panelRef: RefObject<HTMLElement | null>
}) {
  const passed = result.stars > 0
  const isLast = level.id === ZD_TOTAL_LEVELS

  return (
    <section
      className={`panel result-panel zd-result ${passed ? 'is-correct' : 'is-wrong'}`}
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="zd-result-title"
    >
      <div className="result-top">
        <div>
          <span className="mono">{passed ? 'Инцидент закрыт' : 'Порог не пройден'}</span>
          <h2 id="zd-result-title">{result.outcomeTitle}</h2>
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
          {formatDuration(result.minutesUsed)} при бюджете {formatDuration(level.timeBudget)}
        </span>
      </div>
      {result.overtime > 0 && (
        <p className="zd-overtime">
          Просрочка {formatDuration(result.overtime)}: штаб терял время, счёт снижен.
        </p>
      )}
      <p className="zd-outcome">{result.outcomeText}</p>

      <div className="zd-breakdown" aria-label="Разбор счёта" role="group">
        {result.dimensions.map((dimension) => (
          <div className="zd-breakdown-row" key={dimension.key}>
            <span>{dimension.label}</span>
            <span className="zd-breakdown-bar" aria-hidden="true">
              <i style={{ width: `${(dimension.points / dimension.max) * 100}%` }} />
            </span>
            <strong>
              {dimension.points}/{dimension.max}
            </strong>
            <small>{dimension.detail}</small>
          </div>
        ))}
      </div>

      <h3 className="zd-result-subtitle">Состояние после инцидента</h3>
      <MetricGrid metrics={result.metrics} label="Итоговые риски инцидента" />

      <h3 className="zd-result-subtitle">Разбор решений</h3>
      <ol className="zd-review">
        {level.decisions.map((decision, index) => {
          const choice = choices.find((item) => item.decisionId === decision.id)
          const option = decision.options.find((item) => item.id === choice?.optionId)
          const stronger = bestOption(decision)
          return (
            <li key={decision.id}>
              <div className="zd-review-head">
                <span className="mono">
                  {String(index + 1).padStart(2, '0')} · {decision.at}
                </span>
                {option && (
                  <span className={`zd-quality is-${option.quality}`}>
                    {QUALITY_LABEL[option.quality]}
                  </span>
                )}
              </div>
              <b>{option?.label ?? 'Решение не принято'}</b>
              {option && <p>{option.feedback}</p>}
              {option && option.quality !== 'best' && stronger && (
                <p className="zd-review-best">
                  Сильнее: {stronger.label}. {stronger.feedback}
                </p>
              )}
            </li>
          )
        })}
      </ol>

      <p className="result-debrief">{level.debrief}</p>
      <div className="result-actions">
        {passed ? (
          isLast ? (
            <button type="button" className="button button-primary" onClick={onBack}>
              К карте инцидентов <ArrowIcon />
            </button>
          ) : (
            <button
              type="button"
              className="button button-primary"
              onClick={onNext}
              disabled={!nextUnlocked}
            >
              Следующий инцидент <ArrowIcon />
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
    </section>
  )
}

function ZeroDayGame({
  level,
  progress,
  onBack,
  onFinish,
  onNext,
}: {
  level: ZeroDayLevel
  progress: ReturnType<typeof createZeroDayProgress>
  onBack: () => void
  onFinish: (levelId: number, result: ZeroDayResult) => void
  onNext: (levelId: number) => void
}) {
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [choices, setChoices] = useState<Choice[]>([])
  const [pending, setPending] = useState<string | null>(null)
  const [consulted, setConsulted] = useState<RoleId[]>([])
  const [result, setResult] = useState<ZeroDayResult | null>(null)

  const titleRef = useRef<HTMLHeadingElement>(null)
  const decisionRef = useRef<HTMLElement>(null)
  const consequenceRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const startRef = useRef<HTMLElement>(null)
  const hasStarted = useRef(false)
  const lastConsulted = consulted[consulted.length - 1]

  const stored = getZeroDayLevelProgress(progress, level.id)
  const currentDecision = level.decisions[index]
  const pendingOption = currentDecision?.options.find((option) => option.id === pending)
  const draftChoices =
    pending && currentDecision
      ? [...choices, { decisionId: currentDecision.id, optionId: pending }]
      : choices
  const metrics = metricsForChoices(level, draftChoices)
  const minutesUsed = minutesForChoices(level, draftChoices)
  const remaining = level.timeBudget - minutesUsed
  const nextLevelId = Math.min(level.id + 1, ZD_TOTAL_LEVELS)
  const nextUnlocked = isZeroDayLevelUnlocked(progress, nextLevelId)

  useEffect(() => {
    focusPanel(titleRef.current)
  }, [])

  useEffect(() => {
    if (result) focusPanel(resultRef.current)
  }, [result])

  useEffect(() => {
    if (pending) focusPanel(consequenceRef.current)
  }, [pending])

  useEffect(() => {
    if (started && !pending && !result) focusPanel(decisionRef.current)
  }, [started, index, pending, result])

  useEffect(() => {
    if (!started && !result && hasStarted.current) focusPanel(startRef.current)
  }, [started, result])

  useEffect(() => {
    if (!lastConsulted) return
    document.getElementById(`zd-role-${lastConsulted}`)?.focus({ preventScroll: true })
  }, [lastConsulted])

  function start() {
    hasStarted.current = true
    setStarted(true)
  }

  function consult(id: RoleId) {
    if (result || pending !== null) return
    if (consulted.includes(id) || consulted.length >= level.roleSlots) return
    setConsulted((current) => [...current, id])
  }

  function selectOption(option: DecisionOption) {
    if (pending !== null || result || !currentDecision) return
    if (option.requiresRole && !consulted.includes(option.requiresRole)) return
    setPending(option.id)
  }

  function continueDecision() {
    if (!pending || !currentDecision) return
    const choice: Choice = { decisionId: currentDecision.id, optionId: pending }
    const nextChoices = [...choices, choice]
    setChoices(nextChoices)
    setPending(null)

    if (index === level.decisions.length - 1) {
      const nextResult = evaluateLevel(level, nextChoices, consulted)
      setResult(nextResult)
      onFinish(level.id, nextResult)
      return
    }
    setIndex((current) => current + 1)
  }

  function retry() {
    setStarted(false)
    setIndex(0)
    setChoices([])
    setPending(null)
    setConsulted([])
    setResult(null)
  }

  return (
    <div className="app-shell game-shell zd-shell">
      <header className="topbar">
        <button
          type="button"
          className="back-link"
          onClick={onBack}
          aria-label="Вернуться к карте инцидентов"
        >
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">
            Инцидент {String(level.id).padStart(2, '0')} / {ZD_TOTAL_LEVELS}
          </span>
          <span className="top-sep" aria-hidden="true">
            ·
          </span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className={`zd-chip ${remaining < 0 ? 'is-over' : ''}`}>
            <span className="zd-chip-label">Осталось</span>{' '}
            {formatDuration(remaining)}
          </span>
          <span className="zd-chip zd-chip-secondary">
            Штаб {consulted.length}/{level.roleSlots}
          </span>
        </div>
      </header>

      <main>
        <section className="game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {level.incidentCode} · {level.clock}
            </span>
            <h1 ref={titleRef} tabIndex={-1}>
              {level.title}
            </h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус</span>
            <strong>{result ? 'Разбор' : started ? 'В работе' : 'Обнаружен'}</strong>
            <span>
              SEV {metrics.severity} · {riskLabel(metrics.severity)}
              {stored.attempts > 0 ? ` · попыток ${stored.attempts}` : ''}
            </span>
          </div>
        </section>

        <div className="game-layout">
          <div className="game-main">
            <section className="panel zd-brief" aria-labelledby="zd-brief-title">
              <div className="panel-label">
                <span className="mono">Сводка инцидента</span>
                <span className="mono">
                  бюджет {formatDuration(level.timeBudget)} · {level.clock}
                </span>
              </div>
              <h2 className="zd-brief-title" id="zd-brief-title">
                {level.incidentCode}: {level.title}
              </h2>
              <p className="brief-text">{level.brief}</p>
              <div className="zd-systems" aria-label="Затронутые системы" role="group">
                {level.systems.map((system) => (
                  <span className="zd-system" key={system}>
                    {system}
                  </span>
                ))}
              </div>
              {level.chapter === 3 && (
                <p className="zd-disclaimer">
                  Учебный сценарий: нормы 152-ФЗ и 187-ФЗ упрощены. Это не
                  юридическая консультация.
                </p>
              )}
              <MetricGrid metrics={metrics} label="Текущие риски инцидента" />
            </section>

            {!result && (
              <RolePanel
                level={level}
                consulted={consulted}
                disabled={pending !== null}
                onConsult={consult}
              />
            )}

            {!started && !result && (
              <section
                className="panel start-panel zd-start-panel"
                ref={startRef}
                tabIndex={-1}
                aria-labelledby="zd-start-title"
              >
                <div>
                  <span className="mono">Твой ход</span>
                  <h2 id="zd-start-title">Начни с фактов, а не с паники</h2>
                  <p>
                    У тебя {level.decisions.length}{' '}
                    {plural(level.decisions.length, ['решение', 'решения', 'решений'])} и{' '}
                    {formatDuration(level.timeBudget)}. Роли можно подключать по ходу, но
                    слоты не бесконечны.
                  </p>
                </div>
                <button type="button" className="button button-primary" onClick={start}>
                  Открыть первое решение <ArrowIcon />
                </button>
              </section>
            )}

            {started && !result && currentDecision && (
              <>
                <DecisionPanel
                  decision={currentDecision}
                  index={index}
                  total={level.decisions.length}
                  pending={pending}
                  consulted={consulted}
                  onSelect={selectOption}
                  panelRef={decisionRef}
                />
                {pendingOption && (
                  <ConsequencePanel
                    option={pendingOption}
                    isLast={index === level.decisions.length - 1}
                    onContinue={continueDecision}
                    panelRef={consequenceRef}
                  />
                )}
              </>
            )}

            {result && (
              <ResultPanel
                level={level}
                choices={choices}
                result={result}
                nextUnlocked={nextUnlocked}
                onRetry={retry}
                onNext={() => onNext(nextLevelId)}
                onBack={onBack}
                panelRef={resultRef}
              />
            )}
          </div>

          <aside className="game-aside">
            <section className="aside-card">
              <span className="mono">Часы инцидента</span>
              <h2 className={remaining < 0 ? 'is-over' : ''}>
                {formatDuration(minutesUsed)}
              </h2>
              <div className="aside-progress-label">
                <span>бюджет</span>
                <strong>{formatDuration(level.timeBudget)}</strong>
              </div>
              <div className="aside-meter" aria-hidden="true">
                <span
                  style={{
                    width: `${Math.min(
                      100,
                      (minutesUsed / Math.max(1, level.timeBudget)) * 100,
                    )}%`,
                  }}
                />
              </div>
              <p className="aside-note">
                {remaining < 0
                  ? `Просрочка ${formatDuration(Math.abs(remaining))}. Каждые десять минут сверх бюджета снижают счёт.`
                  : `Осталось ${formatDuration(remaining)}. Дорогие действия съедают окно быстрее.`}
              </p>
            </section>

            <section className="aside-card">
              <span className="mono">Штаб</span>
              <h2>
                {consulted.length}/{level.roleSlots}
              </h2>
              <div className="aside-meter" aria-hidden="true">
                <span
                  style={{
                    width: `${(consulted.length / Math.max(1, level.roleSlots)) * 100}%`,
                  }}
                />
              </div>
              <ul className="zd-aside-roles">
                {ROLE_IDS.map((id) => (
                  <li className={consulted.includes(id) ? 'is-active' : ''} key={id}>
                    <span>{ZD_ROLE_CAST[id].mark}</span>
                    {ZD_ROLE_CAST[id].name}
                  </li>
                ))}
              </ul>
              <p className="aside-note">
                {consulted.length === level.roleSlots
                  ? 'Слоты заняты. Решения без нужной роли будут недоступны.'
                  : 'Подключай роли до выбора действия: без них часть вариантов закрыта.'}
              </p>
            </section>

            <section className="aside-card">
              <span className="mono">Хроника</span>
              <h2>Решения</h2>
              {choices.length === 0 ? (
                <p className="zd-aside-empty">Пока пусто. Первое решение впереди.</p>
              ) : (
                <ol className="zd-timeline">
                  {choices.map((choice) => {
                    const decision = level.decisions.find(
                      (item) => item.id === choice.decisionId,
                    )
                    const option = decision?.options.find(
                      (item) => item.id === choice.optionId,
                    )
                    return (
                      <li key={choice.decisionId}>
                        <span className="mono">{decision?.at}</span>
                        <b>{option?.label}</b>
                      </li>
                    )
                  })}
                </ol>
              )}
              <p className="aside-note">
                Средний риск: {riskIndex(metrics)}/100 · {riskLabel(riskIndex(metrics))}
              </p>
            </section>

            <section className="aside-card aside-quote">
              <span className="mono">Правило</span>
              <p>«В инциденте нет идеального решения. Есть решение, за которое можно ответить.»</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Zero Day: Office · локальный прогресс · JSON v1</span>
      </footer>
      <div className="visually-hidden" role="status" aria-live="polite">
        {result
          ? `Инцидент завершён. Счёт ${result.score} из 100. ${result.stars} из 3 звёзд.`
          : ''}
      </div>
    </div>
  )
}

export default function ZeroDayApp() {
  const [progress, setProgress] = useState(() => loadZeroDayProgress())
  const [route, setRoute] = useState<ZeroDayRoute>(() => readZeroDayRoute())
  const [candidate, setCandidate] = useState<ReturnType<typeof createZeroDayProgress> | null>(
    null,
  )
  const [importError, setImportError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    saveZeroDayProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHash = () => setRoute(readZeroDayRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const activeLevel =
    route.name === 'play'
      ? zeroDayLevels.find((level) => level.id === route.level) ?? null
      : null

  useEffect(() => {
    document.title = activeLevel
      ? `${activeLevel.title} — Zero Day: Office`
      : 'Zero Day: Office — SkillForge'
  }, [activeLevel])

  const modalOpen = Boolean(candidate) || Boolean(importError)

  useEffect(() => {
    if (!modalOpen) return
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
        setCandidate(null)
        setImportError('')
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
  }, [modalOpen])

  function play(levelId: number) {
    if (!isZeroDayLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function hub() {
    window.location.hash = HUB_HASH
  }

  function finish(levelId: number, result: ZeroDayResult) {
    setProgress((current) => recordZeroDayAttempt(current, levelId, result))
  }

  function exportProgress() {
    const blob = new Blob([serializeZeroDayProgress(progress)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-zero-day-progress.json'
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
      setCandidate(parseZeroDayProgress(text))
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
      mode === 'replace' ? candidate : mergeZeroDayProgress(current, candidate),
    )
    setCandidate(null)
    setImportError('')
  }

  function reset() {
    if (
      window.confirm(
        'Сбросить весь прогресс Zero Day: Office? Это действие нельзя отменить.',
      )
    ) {
      setProgress(resetZeroDayProgress())
    }
  }

  return (
    <>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        aria-label="Импорт прогресса Zero Day: Office"
        tabIndex={-1}
      />

      {activeLevel && isZeroDayLevelUnlocked(progress, activeLevel.id) ? (
        <ZeroDayGame
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={hub}
          onFinish={finish}
          onNext={play}
        />
      ) : (
        <ZeroDayHub
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={openImport}
          onReset={reset}
        />
      )}

      {modalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="zd-import-title"
            ref={dialogRef}
            tabIndex={-1}
          >
            <span className="mono">Импорт прогресса</span>
            <h2 id="zd-import-title">
              {importError ? 'Файл не подошёл' : 'Проверь перед импортом'}
            </h2>
            {importError ? (
              <p className="modal-error">{importError}</p>
            ) : candidate ? (
              <>
                <p className="modal-copy">
                  Найдено {Object.keys(candidate.games[ZD_GAME_ID].levels).length}{' '}
                  {plural(
                    Object.keys(candidate.games[ZD_GAME_ID].levels).length,
                    ['уровень', 'уровня', 'уровней'],
                  )}
                  , {getZeroDayTotalStars(candidate)} звёзд. Можно слить с текущим
                  прогрессом или заменить его.
                </p>
                <div className="import-summary">
                  {zeroDayLevels.map((level) => {
                    const imported = candidate.games[ZD_GAME_ID].levels[String(level.id)]
                    return (
                      <span key={level.id}>
                        {String(level.id).padStart(2, '0')} ·{' '}
                        {imported ? `${imported.stars}★ / ${imported.bestScore}` : '—'}
                      </span>
                    )
                  })}
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => applyImport('merge')}
                  >
                    Слить
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => applyImport('replace')}
                  >
                    Заменить
                  </button>
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => setCandidate(null)}
                  >
                    Отмена
                  </button>
                </div>
              </>
            ) : null}
            {importError && (
              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setImportError('')}
                >
                  Закрыть
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

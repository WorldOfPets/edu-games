import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties, DragEvent } from 'react'
import type {
  CaseEntity,
  CaseEvaluation,
  DomainCase,
  DomainProgress,
  EntityField,
  LevelProgress,
  MechanismOption,
  SignalSelection,
} from './types'
import {
  DOMAIN_DETECTIVE_CHAPTERS,
  DOMAIN_DETECTIVE_TOTAL_LEVELS,
  domainDetectiveLevels,
  getDomainCase,
  getDomainChapter,
  signalChoiceLabel,
} from './levels'
import { evaluateCase } from './engine'
import {
  DOMAIN_ACHIEVEMENT_LABELS,
  getDomainChapterCompleted,
  getDomainChapterStars,
  getDomainCompletedCount,
  getDomainLevelProgress,
  getDomainNextLevel,
  getDomainTotalStars,
  isDomainLevelUnlocked,
  loadDomainProgress,
  mergeDomainProgress,
  parseDomainProgress,
  recordDomainRun,
  resetDomainProgress,
  saveDomainProgress,
  serializeDomainProgress,
} from './progress'
import './styles.css'

type GameRoute = { name: 'map' } | { name: 'play'; level: number }

type Phase = 'build' | 'running' | 'result'

type FoxMood = 'idle' | 'think' | 'alert' | 'happy'

type StatusKind = 'tp' | 'fp' | 'fn'

const HUB_HASH = '#/games/domain-detective'

const SIGNAL_KIND_LABELS = {
  cohort: 'когорта',
  feature: 'признак',
  threshold: 'порог',
} as const

const STATUS_LABELS: Record<StatusKind, string> = {
  tp: 'аномалия',
  fp: 'ложный след',
  fn: 'пропуск',
}

const DOMAIN_LABELS: Record<DomainCase['domain'], string> = {
  fintech: 'Финтех',
  retail: 'Ритейл',
  govtech: 'Госсек',
}

const ENTITY_FORMS: Record<string, [string, string, string]> = {
  'счёт': ['счёт', 'счёта', 'счетов'],
  'платёж': ['платёж', 'платежа', 'платежей'],
  'клиент': ['клиент', 'клиента', 'клиентов'],
  'строка': ['строка', 'строки', 'строк'],
  'запись': ['запись', 'записи', 'записей'],
  'операция': ['операция', 'операции', 'операций'],
  'заявка': ['заявка', 'заявки', 'заявок'],
}

function readRoute(): GameRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/domain-detective\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= DOMAIN_DETECTIVE_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'map' }
}

function playHash(level: number): string {
  return `${HUB_HASH}/play/${level}`
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function formatNumber(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

function formatValue(value: string | number | boolean | undefined, format: EntityField['format']): string {
  if (value === undefined) return '—'
  if (format === 'bool') return value ? 'да' : 'нет'
  if (format === 'money') return `${formatNumber(Number(value))} ₽`
  if (format === 'percent') return `${formatNumber(Number(value)).replace('-', '−')}%`
  if (format === 'number') return formatNumber(Number(value))
  return String(value)
}

function prefersReducedMotion(): boolean {
  if (typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function scrollToId(id: string): void {
  const node = document.getElementById(id)
  if (!node || typeof node.scrollIntoView !== 'function') return
  node.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
}

function scrollNode(node: HTMLElement | null): void {
  if (!node || typeof node.scrollIntoView !== 'function') return
  node.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
}

function starLabel(value: number): string {
  return `${value} из 3 звёзд`
}

function entityNoun(label: string, count: number): string {
  return plural(count, ENTITY_FORMS[label] ?? [label, label, label])
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'dd2-star is-filled' : 'dd2-star'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="dd2-stars" role="img" aria-label={label ?? starLabel(value)}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function ArrowIcon({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'dd2-arrow is-back' : 'dd2-arrow'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="dd2-lock-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function PinIcon({ kind = 'pin' }: { kind?: 'pin' | 'thread' | 'glass' }) {
  if (kind === 'glass') {
    return (
      <svg className="dd2-pin-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5L21 21" />
      </svg>
    )
  }
  if (kind === 'thread') {
    return (
      <svg className="dd2-pin-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 5c6 0 4 14 16 14" />
      </svg>
    )
  }
  return (
    <svg className="dd2-pin-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4v9" />
      <path d="M8 9l4 4 4-4" />
      <path d="M5 20h14" />
    </svg>
  )
}

function Fox({ mood = 'idle' }: { mood?: FoxMood }) {
  return (
    <svg className={`dd2-fox is-${mood}`} viewBox="0 0 120 124" aria-hidden="true" focusable="false">
      <path className="dd2-fox-tail" d="M27 94c-12 3-19-7-13-15 5-7 14-8 22-4" />
      <path className="dd2-fox-body" d="M38 57h44c10 0 18 8 18 18v27H20V75c0-10 8-18 18-18z" />
      <path className="dd2-fox-coat" d="M40 62l-6 40M80 62l6 40M60 64v38" />
      <path className="dd2-fox-head" d="M60 16l18 14 10-9 2 26c0 17-13 27-30 27S30 64 30 47l2-26 10 9z" />
      <path className="dd2-fox-ear" d="M38 30l-2-13 12 8M82 30l2-13-12 8" />
      <path className="dd2-fox-muzzle" d="M45 53c4 10 9 15 15 15s11-5 15-15c-9-3-21-3-30 0z" />
      <circle className="dd2-fox-eye" cx="48" cy="49" r="2.6" />
      <circle className="dd2-fox-eye" cx="72" cy="49" r="2.6" />
      <path className="dd2-fox-nose" d="M57 58h6l-3 4z" />
      <path className="dd2-fox-smile" d="M54 64c2 2 10 2 12 0" />
      <g className="dd2-fox-paw">
        <path d="M88 70c8-3 15 2 14 9" />
      </g>
      <g className="dd2-fox-glass">
        <circle cx="91" cy="62" r="13" />
        <path d="M100 72l9 9" />
      </g>
      <path className="dd2-fox-tie" d="M60 74l-5 9 5 5 5-5z" />
    </svg>
  )
}

function DomainStrip({ activeChapter }: { activeChapter?: 1 | 2 | 3 }) {
  return (
    <ol className="dd2-domain-strip" aria-label="Три домена бюро">
      {DOMAIN_DETECTIVE_CHAPTERS.map((chapter) => (
        <li
          key={chapter.id}
          className={`dd2-domain-stop is-${chapter.domain}${activeChapter === chapter.id ? ' is-active' : ''}${activeChapter && activeChapter > chapter.id ? ' is-passed' : ''}`}
        >
          <span className="dd2-domain-dot" aria-hidden="true" />
          <span className="dd2-domain-copy">
            <b>{chapter.label}</b>
            <small>{chapter.id === 1 ? 'fraud' : chapter.id === 2 ? 'churn' : 'watchlist'}</small>
          </span>
        </li>
      ))}
    </ol>
  )
}

function LevelCard({
  level,
  progress,
  unlocked,
  current,
  onPlay,
}: {
  level: DomainCase
  progress: LevelProgress
  unlocked: boolean
  current: boolean
  onPlay: (id: number) => void
}) {
  const completed = progress.status === 'completed'
  return (
    <button
      type="button"
      className={`dd2-case-card is-${level.domain}${completed ? ' is-completed' : ''}${!unlocked ? ' is-locked' : ''}${current ? ' is-current' : ''}`}
      onClick={() => onPlay(level.id)}
      disabled={!unlocked}
    >
      <span className="dd2-case-top">
        <span className="dd2-case-code">{level.caseCode}</span>
        {unlocked ? <Stars value={progress.stars} /> : <LockIcon />}
      </span>
      <span className="dd2-case-title">{level.title}</span>
      <span className="dd2-case-mech">{level.mechanic}</span>
      <span className="dd2-case-foot">
        {completed ? (
          <>
            <b>{progress.bestScore}</b>
            <span>/100 · точность</span>
          </>
        ) : unlocked ? (
          <span>{current ? 'следующее дело' : 'открыто'}</span>
        ) : (
          <span>закрой дело {level.id - 1}</span>
        )}
      </span>
      {current && <span className="dd2-case-here">здесь</span>}
    </button>
  )
}

function MapScreen({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: DomainProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const [resetArmed, setResetArmed] = useState(false)
  const completed = getDomainCompletedCount(progress)
  const stars = getDomainTotalStars(progress)
  const nextId = getDomainNextLevel(progress)
  const next = getDomainCase(nextId) ?? domainDetectiveLevels[0]
  const achievements = progress.games['domain-detective']?.achievements ?? []
  const allDone = completed === DOMAIN_DETECTIVE_TOTAL_LEVELS

  return (
    <main id="dd2-main" tabIndex={-1}>
      <section className="dd2-hero">
        <div className="dd2-hero-copy">
          <span className="dd2-kicker">Бюро доменной аналитики · 12 дел</span>
          <h1>
            Найди аномалию.
            <br />
            <em>Не обвини лишнего.</em>
          </h1>
          <p>
            Финтех, ритейл и госсек. Ставь признаки на доску гипотезы, проверяй порог и держи
            точность: лишний человек в списке — провал дела.
          </p>
          <div className="dd2-hero-actions">
            <button type="button" className="dd2-btn dd2-btn-primary" onClick={() => onPlay(next.id)}>
              {allDone ? 'Переиграть аудит' : completed > 0 ? 'Продолжить' : 'Открыть дело 01'}
              <ArrowIcon />
            </button>
            <button type="button" className="dd2-btn dd2-btn-outline" onClick={() => scrollToId('dd2-how')}>
              Как играть
            </button>
          </div>
          <div className="dd2-hero-stats">
            <div>
              <strong>{completed}/12</strong>
              <span>дел закрыто</span>
            </div>
            <div>
              <strong>{stars}/36</strong>
              <span>звёзд</span>
            </div>
            <div>
              <strong>{achievements.length}</strong>
              <span>{plural(achievements.length, ['отметка', 'отметки', 'отметок'])}</span>
            </div>
          </div>
        </div>

        <aside className="dd2-hero-card" aria-label="Следующее дело">
          <div className="dd2-hero-fox">
            <Fox mood={completed === 0 ? 'think' : 'idle'} />
            <span>Ким · аналитик</span>
          </div>
          <div className="dd2-hero-note">
            <span className="dd2-kicker">Следующее дело</span>
            <h2>{next.title}</h2>
            <p>{next.brief}</p>
            <div className="dd2-hero-meta">
              <span>Глава {next.chapter}</span>
              <span>{next.mechanic}</span>
              <span>{next.caseCode}</span>
            </div>
          </div>
        </aside>
      </section>

      <section className="dd2-map-section" aria-labelledby="dd2-map-title">
        <div className="dd2-section-head">
          <span className="dd2-section-no">01 / карта</span>
          <div>
            <h2 id="dd2-map-title">Три района, двенадцать дел</h2>
            <p>Каждый район — своя цена ошибки. Внутри — четыре дела и одна новая механика на дело.</p>
          </div>
        </div>
        <div className="dd2-map-route">
          <span className="dd2-map-thread" aria-hidden="true" />
          {DOMAIN_DETECTIVE_CHAPTERS.map((chapter) => (
            <button
              type="button"
              key={chapter.id}
              className={`dd2-map-stop is-${chapter.domain}`}
              onClick={() => scrollToId(`dd2-chapter-${chapter.id}`)}
            >
              <span className="dd2-map-pin" aria-hidden="true">
                {chapter.id}
              </span>
              <span className="dd2-map-stop-copy">
                <b>{chapter.label}</b>
                <span>{chapter.name}</span>
                <small>
                  {getDomainChapterCompleted(progress, chapter.id)}/4 ·{' '}
                  {getDomainChapterStars(progress, chapter.id)}★
                </small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="dd2-chapters">
        {DOMAIN_DETECTIVE_CHAPTERS.map((chapter) => {
          const chapterLevels = domainDetectiveLevels.filter((level) => level.chapter === chapter.id)
          return (
            <section className={`dd2-chapter is-${chapter.domain}`} id={`dd2-chapter-${chapter.id}`} key={chapter.id}>
              <header className="dd2-chapter-head">
                <div className="dd2-chapter-mark" aria-hidden="true">
                  {String(chapter.id).padStart(2, '0')}
                </div>
                <div className="dd2-chapter-copy">
                  <span className="dd2-kicker">
                    Глава {chapter.id} · {chapter.label}
                  </span>
                  <h3>{chapter.name}</h3>
                  <p>{chapter.subtitle}</p>
                </div>
                <div className="dd2-chapter-side">
                  <Stars value={Math.round(getDomainChapterStars(progress, chapter.id) / 4)} />
                  <span>{getDomainChapterStars(progress, chapter.id)}/12★</span>
                  <p>{chapter.note}</p>
                </div>
              </header>
              <div className="dd2-case-grid">
                {chapterLevels.map((level) => (
                  <LevelCard
                    key={level.id}
                    level={level}
                    progress={getDomainLevelProgress(progress, level.id)}
                    unlocked={isDomainLevelUnlocked(progress, level.id)}
                    current={level.id === nextId && getDomainLevelProgress(progress, level.id).status !== 'completed'}
                    onPlay={onPlay}
                  />
                ))}
              </div>
            </section>
          )
        })}
      </div>

      <section className="dd2-how" id="dd2-how" aria-labelledby="dd2-how-title">
        <div className="dd2-section-head">
          <span className="dd2-section-no">02 / протокол</span>
          <div>
            <h2 id="dd2-how-title">Как вести дело</h2>
            <p>Один экран, один запуск, одна версия. Если версия не держится — правь признаки, а не отчёт.</p>
          </div>
        </div>
        <div className="dd2-protocol">
          <article>
            <span>01</span>
            <h3>Поставь признаки</h3>
            <p>Перетащи карточки данных в слоты или нажми на них. Порог меняется прямо в слоте.</p>
          </article>
          <article>
            <span>02</span>
            <h3>Проверь гипотезу</h3>
            <p>Доска просканирует записи: аномалии получат штамп, ложные следы — свой, пропуски — свой.</p>
          </article>
          <article>
            <span>03</span>
            <h3>Держи точность</h3>
            <p>Три звезды — чистая точность, полная полнота и все обязательные признаки. Один лишний — уже не три.</p>
          </article>
        </div>
      </section>

      <section className="dd2-save" aria-labelledby="dd2-save-title">
        <div className="dd2-save-copy">
          <span className="dd2-kicker">Досье · localStorage</span>
          <h2 id="dd2-save-title">Прогресс остаётся на этом устройстве</h2>
          <p>
            Без аккаунтов и сервера. Экспорт — JSON-файл, импорт умеет BOM, слияние и замену.
            Ошибка в файле не стирает текущее досье.
          </p>
          {achievements.length > 0 ? (
            <div className="dd2-achievements" role="group" aria-label="Достижения">
              {achievements.map((achievement) => (
                <span className="dd2-achievement" key={achievement}>
                  {DOMAIN_ACHIEVEMENT_LABELS[achievement] ?? achievement}
                </span>
              ))}
            </div>
          ) : (
            <p className="dd2-save-empty">Первое дело откроет первую отметку.</p>
          )}
        </div>
        <div className="dd2-save-actions">
          <button type="button" className="dd2-btn dd2-btn-primary" onClick={onExport}>
            Экспорт JSON
          </button>
          <button type="button" className="dd2-btn dd2-btn-outline-dark" onClick={onImport}>
            Импорт JSON
          </button>
          {resetArmed ? (
            <div className="dd2-reset-confirm">
              <span>Стереть все дела?</span>
              <button
                type="button"
                className="dd2-btn dd2-btn-danger"
                onClick={() => {
                  onReset()
                  setResetArmed(false)
                }}
              >
                Стереть
              </button>
              <button type="button" className="dd2-btn dd2-btn-outline-dark" onClick={() => setResetArmed(false)}>
                Отмена
              </button>
            </div>
          ) : (
            <button type="button" className="dd2-btn dd2-btn-danger" onClick={() => setResetArmed(true)}>
              Сбросить прогресс
            </button>
          )}
        </div>
      </section>
    </main>
  )
}

function EntityCard({
  entity,
  fields,
  status,
  reveal,
  reading,
}: {
  entity: CaseEntity
  fields: EntityField[]
  status: StatusKind | null
  reveal: boolean
  reading: boolean
}) {
  const statusText = status ? STATUS_LABELS[status] : ''
  return (
    <article
      className={`dd2-entity${status && reveal ? ` is-${status}` : ''}${reading ? ' is-reading' : ''}`}
      aria-label={`${entity.name}. ${entity.context}.${status && reveal ? ` Результат: ${statusText}.` : ''}`}
    >
      <div className="dd2-entity-head">
        <span className="dd2-entity-code">{entity.code}</span>
        {status && reveal && <span className={`dd2-stamp is-${status}`}>{statusText}</span>}
      </div>
      <h3>{entity.name}</h3>
      <p className="dd2-entity-context">{entity.context}</p>
      <dl className="dd2-entity-fields">
        {fields.map((field) => (
          <div key={field.key}>
            <dt>{field.label}</dt>
            <dd>{formatValue(entity.attrs[field.key], field.format)}</dd>
          </div>
        ))}
      </dl>
      {status === 'tp' && reveal && <span className="dd2-card-thread" aria-hidden="true" />}
      {reading && <span className="dd2-reading-mark" aria-hidden="true" />}
    </article>
  )
}

function SignalCard({
  level,
  signalId,
  selected,
  disabled,
  onAdd,
  onDragStart,
  onDragEnd,
}: {
  level: DomainCase
  signalId: string
  selected: boolean
  disabled: boolean
  onAdd: (id: string) => void
  onDragStart: (event: DragEvent<HTMLButtonElement>, id: string) => void
  onDragEnd: () => void
}) {
  const signal = level.signals.find((item) => item.id === signalId)
  if (!signal) return null
  return (
    <button
      type="button"
      className={`dd2-signal is-${signal.kind}${selected ? ' is-selected' : ''}`}
      draggable={!disabled}
      onClick={() => onAdd(signal.id)}
      onDragStart={(event) => onDragStart(event, signal.id)}
      onDragEnd={onDragEnd}
      aria-pressed={selected}
      disabled={disabled}
    >
      <span className="dd2-signal-top">
        <span className={`dd2-kind is-${signal.kind}`}>{SIGNAL_KIND_LABELS[signal.kind]}</span>
        <span className="dd2-signal-mark" aria-hidden="true">
          {selected ? '✓' : '+'}
        </span>
      </span>
      <span className="dd2-signal-label">{signal.label}</span>
      <span className="dd2-signal-detail">{signal.detail}</span>
      <span className="dd2-signal-choice">
        {signal.choices.length > 1
          ? `${signal.choices.length} порога`
          : signal.kind === 'cohort'
            ? 'когорта'
            : 'один вариант'}
      </span>
    </button>
  )
}

function PinnedSignal({
  level,
  selection,
  disabled,
  onChangeChoice,
  onRemove,
}: {
  level: DomainCase
  selection: SignalSelection
  disabled: boolean
  onChangeChoice: (signalId: string, choiceIndex: number) => void
  onRemove: (signalId: string) => void
}) {
  const signal = level.signals.find((item) => item.id === selection.signalId)
  if (!signal) return null
  return (
    <div className={`dd2-pinned is-${signal.kind}`}>
      <div className="dd2-pinned-top">
        <span className={`dd2-kind is-${signal.kind}`}>{SIGNAL_KIND_LABELS[signal.kind]}</span>
        <button
          type="button"
          className="dd2-pinned-remove"
          onClick={() => onRemove(signal.id)}
          disabled={disabled}
          aria-label={`Убрать признак «${signal.label}» с доски`}
        >
          <svg className="dd2-close-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <b className="dd2-pinned-label">{signal.label}</b>
      {signal.choices.length > 1 ? (
        <div className="dd2-choice-row" role="group" aria-label={`Порог для «${signal.label}»`}>
          {signal.choices.map((choice, index) => (
            <button
              key={`${signal.id}-${choice.label}`}
              type="button"
              className={index === selection.choiceIndex ? 'dd2-choice is-active' : 'dd2-choice'}
              onClick={() => onChangeChoice(signal.id, index)}
              disabled={disabled}
              aria-pressed={index === selection.choiceIndex}
            >
              {choice.label}
            </button>
          ))}
        </div>
      ) : (
        <span className="dd2-choice-static">{signal.choices[0]?.label ?? '—'}</span>
      )}
    </div>
  )
}

function mechanismClass(
  option: MechanismOption,
  level: DomainCase,
  selected: string,
  evaluation: CaseEvaluation | null,
  phase: Phase,
): string {
  const classes = ['dd2-mechanism-option']
  if (option.id === selected) classes.push('is-selected')
  if (phase === 'result' && evaluation) {
    if (option.id === level.mechanism.correct) classes.push('is-correct')
    if (option.id === selected && !evaluation.mechanismOk) classes.push('is-wrong')
  }
  return classes.join(' ')
}

function LevelScreen({
  level,
  progress,
  onBack,
  onNext,
  onRun,
}: {
  level: DomainCase
  progress: DomainProgress
  onBack: () => void
  onNext: () => void
  onRun: (levelId: number, evaluation: CaseEvaluation) => void
}) {
  const [selections, setSelections] = useState<SignalSelection[]>([])
  const [mechanismId, setMechanismId] = useState('')
  const [phase, setPhase] = useState<Phase>('build')
  const [evaluation, setEvaluation] = useState<CaseEvaluation | null>(null)
  const [scanIndex, setScanIndex] = useState(0)
  const [notice, setNotice] = useState('')
  const [hintCount, setHintCount] = useState(0)
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropSlot, setDropSlot] = useState<number | null>(null)
  const [live, setLive] = useState('')
  const resultRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLElement>(null)
  const saved = getDomainLevelProgress(progress, level.id)
  const chapter = getDomainChapter(level.chapter)

  const selectedSignals = useMemo(
    () =>
      selections
        .map((selection) => {
          const signal = level.signals.find((item) => item.id === selection.signalId)
          return signal ? { signal, choiceIndex: selection.choiceIndex } : null
        })
        .filter((item): item is { signal: DomainCase['signals'][number]; choiceIndex: number } => item !== null),
    [level.signals, selections],
  )

  const selectedIds = selectedSignals.map((item) => item.signal.id)
  const hasBoard = selections.length > 0
  const canEdit = phase !== 'running'
  const meter = phase === 'result' && evaluation ? evaluation.score : 0
  const meterTone = phase !== 'result' || !evaluation ? 'idle' : evaluation.passed ? 'pass' : 'fail'
  const ruleText =
    selectedSignals.length === 0
      ? 'Пока пусто. Правило сработает, когда совпадут все признаки на доске.'
      : selectedSignals
          .map(({ signal, choiceIndex }) => `${signal.label}: ${signalChoiceLabel(signal, choiceIndex)}`)
          .join(' + ')

  function resetResult() {
    if (phase !== 'build') {
      setPhase('build')
      setEvaluation(null)
      setScanIndex(0)
    }
    setNotice('')
  }

  function addSignal(signalId: string) {
    if (!canEdit) return
    const signal = level.signals.find((item) => item.id === signalId)
    if (!signal) return
    resetResult()
    if (selections.some((item) => item.signalId === signalId)) {
      setSelections((current) => current.filter((item) => item.signalId !== signalId))
      setLive(`Признак «${signal.label}» убран с доски.`)
      return
    }
    if (selections.length >= level.slots) {
      setNotice(`На доске ${level.slots} слота. Убери признак или перетащи новый прямо в слот.`)
      setLive('Все слоты заняты.')
      return
    }
    setSelections((current) => [...current, { signalId, choiceIndex: 0 }])
    setLive(`Признак «${signal.label}» поставлен на доску.`)
    if (signal.choices.length > 1) {
      setNotice(`Порог для «${signal.label}» выбирается в слоте.`)
    }
  }

  function dropSignal(signalId: string, slotIndex?: number) {
    if (!canEdit) return
    const signal = level.signals.find((item) => item.id === signalId)
    if (!signal) return
    if (slotIndex !== undefined && selections[slotIndex]?.signalId === signalId) return
    resetResult()
    const without = selections.filter((item) => item.signalId !== signalId)
    let next = without
    if (slotIndex === undefined) {
      if (without.length >= level.slots) {
        setNotice(`На доске ${level.slots} слота. Перетащи признак в конкретный слот, чтобы заменить.`)
        return
      }
      next = [...without, { signalId, choiceIndex: 0 }]
    } else if (slotIndex < level.slots) {
      next = [...without]
      if (slotIndex < next.length) {
        next[slotIndex] = { signalId, choiceIndex: 0 }
      } else {
        next.push({ signalId, choiceIndex: 0 })
      }
      next = next.slice(0, level.slots)
    } else {
      next = [...without, { signalId, choiceIndex: 0 }].slice(0, level.slots)
    }
    setSelections(next)
    setNotice(
      signal.choices.length > 1
        ? `Порог для «${signal.label}» выбирается в слоте.`
        : '',
    )
    setLive(`Признак «${signal.label}» поставлен на доску.`)
  }

  function changeChoice(signalId: string, choiceIndex: number) {
    if (!canEdit) return
    resetResult()
    setSelections((current) =>
      current.map((item) => (item.signalId === signalId ? { ...item, choiceIndex } : item)),
    )
  }

  function removeSignal(signalId: string) {
    if (!canEdit) return
    resetResult()
    setSelections((current) => current.filter((item) => item.signalId !== signalId))
  }

  function clearBoard() {
    if (!canEdit) return
    setSelections([])
    setMechanismId('')
    setPhase('build')
    setEvaluation(null)
    setScanIndex(0)
    setNotice('')
    setHintCount(0)
    setLive('Доска очищена.')
  }

  function startRun() {
    if (phase === 'running') return
    if (selections.length === 0) {
      setNotice('Поставь хотя бы один признак на доску гипотезы.')
      setLive('Доска пуста.')
      return
    }
    if (!mechanismId) {
      setNotice('Выбери механизм: без объяснения дело не закрыть.')
      setLive('Механизм не выбран.')
      return
    }
    const next = evaluateCase(level, { signals: selections, mechanism: mechanismId })
    setEvaluation(next)
    setPhase('running')
    setScanIndex(0)
    setNotice('')
    setLive('Проверка идёт. Доска сканирует записи.')
    onRun(level.id, next)
    if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1120px)').matches) {
      scrollNode(boardRef.current)
    }
  }

  useEffect(() => {
    if (phase !== 'running' || !evaluation) return
    const total = level.entities.length
    const reduced = prefersReducedMotion()
    const timers: number[] = []

    if (reduced) {
      timers.push(
        window.setTimeout(() => {
          setScanIndex(total)
          setPhase('result')
          setLive(evaluation.passed ? 'Дело закрыто. Гипотеза держится.' : 'Проверка закончена. Версия не держится.')
          window.setTimeout(() => resultRef.current?.focus(), 30)
        }, 90),
      )
      return () => timers.forEach((timer) => window.clearTimeout(timer))
    }

    const step = Math.max(72, Math.min(120, 1300 / Math.max(1, total)))
    for (let index = 0; index < total; index += 1) {
      timers.push(
        window.setTimeout(() => {
          setScanIndex(index + 1)
        }, step * (index + 1)),
      )
    }
    timers.push(
      window.setTimeout(
        () => {
          setPhase('result')
          setLive(evaluation.passed ? 'Дело закрыто. Гипотеза держится.' : 'Проверка закончена. Версия не держится.')
          window.setTimeout(() => resultRef.current?.focus(), 30)
        },
        step * total + 420,
      ),
    )

    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [phase, evaluation, level.entities.length])

  function startDrag(event: DragEvent<HTMLButtonElement>, signalId: string) {
    event.dataTransfer.effectAllowed = 'copy'
    event.dataTransfer.setData('text/plain', signalId)
    setDragging(signalId)
  }

  function finishDrag() {
    setDragging(null)
    setDropSlot(null)
  }

  function dropOnSlot(event: DragEvent<HTMLDivElement>, slotIndex: number) {
    event.preventDefault()
    event.stopPropagation()
    const signalId = event.dataTransfer.getData('text/plain') || dragging
    setDropSlot(null)
    setDragging(null)
    if (signalId) dropSignal(signalId, slotIndex)
  }

  function dropOnBoard(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const signalId = event.dataTransfer.getData('text/plain') || dragging
    setDropSlot(null)
    setDragging(null)
    if (signalId) dropSignal(signalId)
  }

  function replay() {
    setSelections([])
    setMechanismId('')
    setPhase('build')
    setEvaluation(null)
    setScanIndex(0)
    setNotice('')
    setHintCount(0)
    setLive('Версия сброшена. Можно собрать новую.')
    scrollNode(boardRef.current)
    window.setTimeout(() => boardRef.current?.focus(), prefersReducedMotion() ? 0 : 320)
  }

  function revealHint() {
    setHintCount((current) => Math.min(current + 1, level.hints.length))
  }

  const displayedHint =
    hintCount > 0
      ? level.hints[Math.min(hintCount - 1, level.hints.length - 1)]
      : null
  const failHint =
    phase === 'result' && evaluation && !evaluation.passed
      ? level.hints[Math.min(hintCount, level.hints.length - 1)]
      : null
  const firstImprovement =
    phase === 'result' && evaluation?.passed && evaluation.stars < 3
      ? evaluation.evidence.decoys.length > 0
        ? 'Убери лишние признаки: они не входят в доказательство.'
        : !evaluation.evidence.complete
          ? 'Проверь обязательные признаки и их пороги — не все стоят на доске.'
          : 'В списке остались ложные следы. Точность должна быть 100%.'
      : null

  const resultHeadline = !evaluation
    ? ''
    : evaluation.passed
      ? evaluation.stars === 3
        ? 'Дело закрыто чисто'
        : 'Дело закрыто'
      : evaluation.leakUsed
        ? 'Признак из будущего'
        : !evaluation.ruleOk
          ? evaluation.falseNegatives.length > 0
            ? 'Аномалия прошла мимо'
            : evaluation.falsePositives.length > 0
              ? 'В списке лишние'
              : 'Версия не держится'
          : !evaluation.mechanismOk
            ? 'Механизм не тот'
            : 'Версия не держится'

  return (
    <main className="dd2-level" id="dd2-main" tabIndex={-1}>
      <header className="dd2-level-head">
        <button type="button" className="dd2-back" onClick={onBack}>
          <ArrowIcon back /> Карта
        </button>
        <div className="dd2-level-meta">
          <span>Дело {String(level.id).padStart(2, '0')} / 12</span>
          <span>·</span>
          <span>Глава {level.chapter}</span>
          <span>·</span>
          <span>{DOMAIN_LABELS[level.domain]}</span>
        </div>
        <div className="dd2-level-best">
          {saved.status === 'completed' ? (
            <>
              <Stars value={saved.stars} />
              <span>{saved.bestScore}/100</span>
            </>
          ) : (
            <span>{saved.attempts > 0 ? `${saved.attempts} ${plural(saved.attempts, ['попытка', 'попытки', 'попыток'])}` : 'первая версия'}</span>
          )}
        </div>
      </header>

      <section className="dd2-brief">
        <div className="dd2-mentor">
          <div className="dd2-mentor-fox">
            <Fox mood={phase === 'result' ? (evaluation?.passed ? 'happy' : 'alert') : phase === 'running' ? 'think' : 'idle'} />
          </div>
          <span>Ким · аналитик бюро</span>
        </div>
        <div className="dd2-brief-copy">
          <span className="dd2-kicker">
            {level.caseCode} · {chapter?.name ?? 'Домен'} · {level.mechanic}
          </span>
          <h1>{level.title}</h1>
          <p>{level.brief}</p>
          <div className="dd2-brief-meta">
            <span className="dd2-objective">Цель: {level.objective}</span>
            <span className="dd2-stakes">{level.stakes}</span>
          </div>
        </div>
      </section>

      <div className="dd2-domain-row">
        <DomainStrip activeChapter={level.chapter} />
        <span className="dd2-domain-note">{chapter?.subtitle}</span>
      </div>

      <div className="dd2-play">
        <section className="dd2-board" aria-labelledby="dd2-board-title" ref={boardRef} tabIndex={-1}>
          <header className="dd2-board-head">
            <div>
              <span className="dd2-kicker">Карта дела</span>
              <h2 id="dd2-board-title">
                {level.entities.length} {entityNoun(level.entityLabel, level.entities.length)}
              </h2>
            </div>
            <span className="dd2-board-count">{selectedIds.length}/{level.slots} на доске</span>
          </header>

          <div
            className={`dd2-board-grid${phase === 'running' ? ' is-running' : ''}`}
            role="group"
            aria-label={`Карточки дела: ${level.entities.length}. На узком экране прокручиваются по горизонтали.`}
            tabIndex={0}
          >
            {level.entities.map((entity, index) => {
              const status: StatusKind | null = !evaluation
                ? null
                : evaluation.truePositives.includes(entity.id)
                  ? 'tp'
                  : evaluation.falsePositives.includes(entity.id)
                    ? 'fp'
                    : evaluation.falseNegatives.includes(entity.id)
                      ? 'fn'
                      : null
              const reveal = phase === 'result' || (phase === 'running' && scanIndex > index)
              const reading = phase === 'running' && scanIndex === index
              return (
                <EntityCard
                  key={entity.id}
                  entity={entity}
                  fields={level.fields}
                  status={status}
                  reveal={reveal}
                  reading={reading}
                />
              )
            })}
          </div>

          {phase === 'result' && evaluation && (
            <div className={evaluation.passed ? 'dd2-board-stamp is-pass' : 'dd2-board-stamp is-fail'} aria-hidden="true">
              {evaluation.passed ? 'Дело закрыто' : 'Версия не держится'}
            </div>
          )}

          <footer className="dd2-board-foot">
            {phase === 'result' && evaluation ? (
              <div className="dd2-legend" role="list" aria-label="Обозначения на доске">
                <span className="is-tp" role="listitem">
                  <i aria-hidden="true" /> аномалия · {evaluation.truePositives.length}
                </span>
                <span className="is-fp" role="listitem">
                  <i aria-hidden="true" /> ложный след · {evaluation.falsePositives.length}
                </span>
                <span className="is-fn" role="listitem">
                  <i aria-hidden="true" /> пропуск · {evaluation.falseNegatives.length}
                </span>
              </div>
            ) : (
              <p className="dd2-board-note">
                {phase === 'running' ? 'Сканер идёт по записям…' : 'Сначала поставь признаки на доску гипотезы.'}
              </p>
            )}
            <span className="dd2-board-status" aria-live="polite">
              {phase === 'running' ? `${scanIndex}/${level.entities.length}` : phase === 'result' ? 'проверено' : 'ожидание'}
            </span>
          </footer>
        </section>

        <section className="dd2-hypo" aria-labelledby="dd2-hypo-title">
          <header className="dd2-hypo-head">
            <div>
              <span className="dd2-kicker">Доска гипотезы</span>
              <h2 id="dd2-hypo-title">Собери правило</h2>
            </div>
            <span className="dd2-hypo-count">
              {selections.length}/{level.slots}
            </span>
          </header>

          <div className="dd2-tray-head">
            <span>Карточки данных</span>
            <small>нажми или перетащи</small>
          </div>
          <div className="dd2-tray" role="group" aria-label="Карточки данных">
            {level.signals.map((signal) => (
              <SignalCard
                key={signal.id}
                level={level}
                signalId={signal.id}
                selected={selectedIds.includes(signal.id)}
                disabled={!canEdit}
                onAdd={addSignal}
                onDragStart={startDrag}
                onDragEnd={finishDrag}
              />
            ))}
          </div>

          <div
            className={`dd2-slots${dropSlot !== null ? ' is-dropping' : ''}`}
            onDragOver={(event) => {
              if (dragging || Array.from(event.dataTransfer.types).includes('text/plain')) {
                event.preventDefault()
                event.dataTransfer.dropEffect = 'copy'
              }
            }}
            onDrop={dropOnBoard}
            role="group"
            aria-label="Слоты гипотезы"
          >
            {Array.from({ length: level.slots }).map((_, index) => {
              const selection = selections[index]
              return (
                <div
                  key={`slot-${index}`}
                  className={`dd2-slot${selection ? ' is-filled' : ''}${dropSlot === index ? ' is-over' : ''}`}
                  onDragOver={(event) => {
                    if (!dragging && !Array.from(event.dataTransfer.types).includes('text/plain')) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'copy'
                    if (dropSlot !== index) setDropSlot(index)
                  }}
                  onDragLeave={() => {
                    if (dropSlot === index) setDropSlot(null)
                  }}
                  onDrop={(event) => dropOnSlot(event, index)}
                >
                  <span className="dd2-slot-index">{String(index + 1).padStart(2, '0')}</span>
                  {selection ? (
                    <PinnedSignal
                      level={level}
                      selection={selection}
                      disabled={!canEdit}
                      onChangeChoice={changeChoice}
                      onRemove={removeSignal}
                    />
                  ) : (
                    <span className="dd2-slot-empty">
                      <PinIcon /> перетащи признак
                    </span>
                  )}
                </div>
              )
            })}
          </div>

          <p className="dd2-rule-preview">
            <span>Правило</span>
            {ruleText}
          </p>

          <div className="dd2-mechanism">
            <h3>{level.mechanism.question}</h3>
            <div className="dd2-mechanism-list" role="group" aria-label="Версия механизма">
              {level.mechanism.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={mechanismClass(option, level, mechanismId, evaluation, phase)}
                  onClick={() => {
                    if (!canEdit) return
                    resetResult()
                    setMechanismId(option.id)
                  }}
                  disabled={!canEdit}
                  aria-pressed={mechanismId === option.id}
                >
                  <span className="dd2-mechanism-pin" aria-hidden="true" />
                  <span>
                    <b>{option.label}</b>
                    <small>{option.detail}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="dd2-meter">
            <div className="dd2-meter-label">
              <span>Дело</span>
              <strong>{meter}</strong>
              <span>/100</span>
            </div>
            <div
              className={`dd2-meter-bar is-${meterTone}`}
              role="progressbar"
              aria-label="Заполнение дела"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={meter}
            >
              <span style={{ width: `${meter}%` }} />
            </div>
            <p>
              {phase === 'result' && evaluation
                ? `Точность ${Math.round(evaluation.precision * 100)}% · полнота ${Math.round(evaluation.recall * 100)}%`
                : 'Точность и полнота появятся после проверки.'}
            </p>
          </div>

          <div className="dd2-run-row">
            <p className="dd2-run-hint" aria-live="polite">
              {notice ||
                (phase === 'running'
                  ? 'Сканер идёт по карте…'
                  : phase === 'result'
                    ? 'Проверь штампы на доске и поправь правило.'
                    : 'Поставь признаки, выбери механизм и проверь гипотезу.')}
            </p>
            <div className="dd2-run-actions">
              <button
                type="button"
                className="dd2-btn dd2-btn-primary dd2-run-btn"
                onClick={startRun}
                disabled={phase === 'running'}
              >
                {phase === 'running' ? 'Проверяю…' : phase === 'result' ? 'Проверить снова' : 'Проверить гипотезу'}
                <span className="dd2-run-play" aria-hidden="true">
                  ▶
                </span>
              </button>
              {hasBoard && (
                <button type="button" className="dd2-btn dd2-btn-outline-dark" onClick={clearBoard} disabled={!canEdit}>
                  Очистить
                </button>
              )}
            </div>
          </div>

          <div className="dd2-hint-row">
            <button
              type="button"
              className="dd2-hint-btn"
              onClick={revealHint}
              disabled={hintCount >= level.hints.length}
            >
              <PinIcon kind="glass" />
              {hintCount === 0 ? 'Подсказка' : hintCount >= level.hints.length ? 'Подсказки кончились' : `Подсказка ${hintCount + 1}`}
            </button>
            {displayedHint && phase !== 'result' && <p className="dd2-hint-text">{displayedHint}</p>}
          </div>
        </section>
      </div>

      {phase === 'result' && evaluation && (
        <section
          className={evaluation.passed ? 'dd2-result is-pass' : 'dd2-result is-fail'}
          ref={resultRef}
          tabIndex={-1}
          aria-labelledby="dd2-result-title"
        >
          {evaluation.passed && (
            <div className="dd2-confetti" aria-hidden="true">
              {Array.from({ length: 18 }).map((_, index) => (
                <i key={index} style={{ '--i': index } as CSSProperties} />
              ))}
            </div>
          )}
          <div className="dd2-result-top">
            <div>
              <span className="dd2-kicker">
                {evaluation.passed ? 'Проверка пройдена' : 'Проверка провалена'} · точность{' '}
                {Math.round(evaluation.precision * 100)}% · полнота {Math.round(evaluation.recall * 100)}%
              </span>
              <h2 id="dd2-result-title">{resultHeadline}</h2>
            </div>
            {evaluation.passed ? (
              <div className="dd2-result-score">
                <Stars value={evaluation.stars} />
                <strong>{evaluation.score}</strong>
                <span>/100</span>
              </div>
            ) : (
              <span className="dd2-result-bang" aria-hidden="true">
                !
              </span>
            )}
          </div>

          <p className="dd2-result-copy">
            {evaluation.passed ? level.debrief : evaluation.failures[0] ?? 'Версия не держится.'}
          </p>

          <div className="dd2-result-stats">
            <span>
              <b>{evaluation.truePositives.length}</b> найдено
            </span>
            <span>
              <b>{evaluation.falsePositives.length}</b> ложных
            </span>
            <span>
              <b>{evaluation.falseNegatives.length}</b> пропущено
            </span>
            <span>
              <b>{evaluation.evidence.selected}</b>/{evaluation.evidence.required} признаков
            </span>
          </div>

          {!evaluation.passed && (
            <div className="dd2-result-hint">
              <b>Следующий шаг</b>
              <span>{failHint}</span>
              {evaluation.mechanismOk === false && (
                <span className="dd2-result-sub">
                  Вернись к вопросу о механизме: признаки уже совпадают, но причина названа неверно.
                </span>
              )}
            </div>
          )}

          {firstImprovement && (
            <div className="dd2-result-upgrade">
              <b>До трёх звёзд</b>
              <span>{firstImprovement}</span>
            </div>
          )}

          {evaluation.passed && evaluation.stars === 3 && (
            <p className="dd2-result-perfect">Точность 100%, полнота 100%, доказательство собрано полностью.</p>
          )}

          <div className="dd2-result-actions">
            {evaluation.passed ? (
              <>
                <button type="button" className="dd2-btn dd2-btn-primary" onClick={onNext}>
                  {level.id === DOMAIN_DETECTIVE_TOTAL_LEVELS ? 'К карте' : 'Следующее дело'} <ArrowIcon />
                </button>
                <button type="button" className="dd2-btn dd2-btn-outline-dark" onClick={replay}>
                  Переиграть
                </button>
              </>
            ) : (
              <>
                <button type="button" className="dd2-btn dd2-btn-primary" onClick={replay}>
                  Пересобрать
                </button>
                <button type="button" className="dd2-btn dd2-btn-outline-dark" onClick={onBack}>
                  К карте
                </button>
              </>
            )}
          </div>
          <p className="visually-hidden" aria-live="polite">
            {live}
          </p>
        </section>
      )}

      {phase !== 'result' && (
        <p className="visually-hidden" aria-live="polite">
          {live}
        </p>
      )}
    </main>
  )
}

function LockedCase({ level, onBack }: { level: DomainCase; onBack: () => void }) {
  return (
    <main className="dd2-locked" id="dd2-main" tabIndex={-1}>
      <div className="dd2-locked-fox">
        <Fox mood="alert" />
      </div>
      <span className="dd2-kicker">Дело {level.caseCode} закрыто</span>
      <h1>Сначала предыдущее</h1>
      <p>Бюро не выдаёт новое дело, пока не закрыто дело {level.id - 1}.</p>
      <button type="button" className="dd2-btn dd2-btn-primary" onClick={onBack}>
        К карте <ArrowIcon />
      </button>
    </main>
  )
}

function ImportDialog({
  candidate,
  error,
  onMerge,
  onReplace,
  onClose,
}: {
  candidate: DomainProgress | null
  error: string
  onMerge: () => void
  onReplace: () => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const levelCount = candidate
    ? Object.keys(candidate.games['domain-detective'].levels).length
    : 0

  useEffect(() => {
    closeRef.current?.focus()
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="dd2-modal-backdrop" role="presentation">
      <div className="dd2-modal" role="dialog" aria-modal="true" aria-labelledby="dd2-import-title" ref={dialogRef}>
        <span className="dd2-kicker">JSON-досье</span>
        <h2 id="dd2-import-title">{error ? 'Файл не подошёл' : 'Найден прогресс'}</h2>
        {error ? (
          <p className="dd2-modal-copy is-error">{error}</p>
        ) : (
          <p className="dd2-modal-copy">
            {levelCount} {plural(levelCount, ['дело', 'дела', 'дел'])} в файле. Слить с текущим
            досье или заменить его целиком?
          </p>
        )}
        <div className="dd2-modal-actions">
          {candidate && (
            <>
              <button type="button" className="dd2-btn dd2-btn-primary" onClick={onMerge}>
                Слить
              </button>
              <button type="button" className="dd2-btn dd2-btn-outline-dark" onClick={onReplace}>
                Заменить
              </button>
            </>
          )}
          <button ref={closeRef} type="button" className="dd2-btn dd2-btn-outline-dark" onClick={onClose}>
            {error ? 'Закрыть' : 'Отмена'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function DomainDetectiveApp() {
  const [route, setRoute] = useState<GameRoute>(() => readRoute())
  const [progress, setProgress] = useState<DomainProgress>(() => loadDomainProgress())
  const [candidate, setCandidate] = useState<DomainProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const focusReturnRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveDomainProgress(progress)
  }, [progress])

  useEffect(() => {
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }, [route])

  const activeLevel = route.name === 'play' ? getDomainCase(route.level) : undefined
  const canPlay = activeLevel ? isDomainLevelUnlocked(progress, activeLevel.id) : false

  useEffect(() => {
    if (route.name === 'play' && activeLevel) {
      document.title = `${activeLevel.title} — Domain Detective — SkillForge`
    } else {
      document.title = 'Domain Detective — SkillForge'
    }
  }, [route.name, activeLevel])

  function play(level: number) {
    window.location.hash = playHash(level)
  }

  function backToMap() {
    window.location.hash = HUB_HASH
  }

  function nextLevel() {
    if (!activeLevel) return
    if (activeLevel.id >= DOMAIN_DETECTIVE_TOTAL_LEVELS) {
      backToMap()
      return
    }
    play(activeLevel.id + 1)
  }

  function handleRun(levelId: number, evaluation: CaseEvaluation) {
    setProgress((current) =>
      recordDomainRun(current, levelId, {
        passed: evaluation.passed,
        stars: evaluation.stars,
        score: evaluation.score,
      }),
    )
  }

  function exportProgress() {
    const blob = new Blob([serializeDomainProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-domain-detective-progress.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  function openImport() {
    focusReturnRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    fileRef.current?.click()
  }

  function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        setCandidate(parseDomainProgress(String(reader.result ?? '')))
        setImportError('')
      } catch (error) {
        setCandidate(null)
        setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
      }
    }
    reader.readAsText(file)
  }

  function closeDialog() {
    setCandidate(null)
    setImportError('')
    const target = focusReturnRef.current
    focusReturnRef.current = null
    if (target) window.setTimeout(() => target.focus(), 0)
  }

  return (
    <div className="dd2-shell">
      <button
        type="button"
        className="dd2-skip"
        onClick={() => {
          const main = document.getElementById('dd2-main')
          main?.focus()
          scrollNode(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="dd2-topbar">
        <a className="dd2-brand" href={HUB_HASH}>
          <span className="dd2-brand-mark">DD</span>
          <span>
            <b>Domain Detective</b>
            <small>бюро доменной аналитики</small>
          </span>
        </a>
        <span className="dd2-topbar-hint">Гипотеза. Проверка. Штамп.</span>
        <div className="dd2-topbar-actions">
          <a className="dd2-btn dd2-btn-quiet" href="#/">
            SkillForge
          </a>
          <button type="button" className="dd2-btn dd2-btn-quiet" onClick={openImport}>
            Импорт
          </button>
          <button type="button" className="dd2-btn dd2-btn-quiet" onClick={exportProgress}>
            Экспорт
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="dd2-file"
          onChange={onImportFile}
          aria-label="Импорт прогресса Domain Detective"
        />
      </header>

      {route.name === 'play' && activeLevel ? (
        canPlay ? (
          <LevelScreen
            key={activeLevel.id}
            level={activeLevel}
            progress={progress}
            onBack={backToMap}
            onNext={nextLevel}
            onRun={handleRun}
          />
        ) : (
          <LockedCase level={activeLevel} onBack={backToMap} />
        )
      ) : (
        <MapScreen
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={openImport}
          onReset={() => setProgress(resetDomainProgress())}
        />
      )}

      <footer className="dd2-footer">
        <span>Domain Detective · SkillForge</span>
        <span>12 дел · 3 домена · данные вымышлены · JSON v1</span>
      </footer>

      {(candidate || importError) && (
        <ImportDialog
          candidate={candidate}
          error={importError}
          onMerge={() => {
            if (!candidate) return
            setProgress((current) => mergeDomainProgress(current, candidate))
            closeDialog()
          }}
          onReplace={() => {
            if (!candidate) return
            setProgress(candidate)
            closeDialog()
          }}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}

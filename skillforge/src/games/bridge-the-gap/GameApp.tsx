import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import type {
  BridgeLevel,
  BridgeProgress,
  BuildIssue,
  Dimension,
  ExplanationResult,
  RetellingLine,
} from './types'
import { BTG_TOTAL_LEVELS, BTG_TOTAL_STARS, bridgeChapters, bridgeLevels } from './levels'
import {
  DIMENSION_HINTS,
  DIMENSION_KEYS,
  DIMENSION_LABELS,
  KIND_LABELS,
  QUALITY_LABELS,
  buildMeters,
  simulateExplanation,
  validateBuild,
} from './engine'
import {
  BTG_ACHIEVEMENT_LABELS,
  getBridgeChapterCompleted,
  getBridgeChapterStars,
  getBridgeCompletedCount,
  getBridgeLevelProgress,
  getBridgeNextLevel,
  getBridgeTotalStars,
  isBridgeLevelUnlocked,
  loadBridgeProgress,
  mergeBridgeProgress,
  parseBridgeProgress,
  recordBridgeCompletion,
  resetBridgeProgress,
  saveBridgeProgress,
  serializeBridgeProgress,
} from './progress'
import './styles.css'

type Route = { name: 'hub' } | { name: 'play'; level: number }
type Phase = 'brief' | 'compose' | 'retell' | 'result'

const GAME_HASH = '#/games/bridge-the-gap'
const CHAPTER_SLUGS: Record<1 | 2 | 3, string> = {
  1: 'аудитории',
  2: 'форматы',
  3: 'сложное',
}

function readRoute(): Route {
  const hash = typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/bridge-the-gap(?:\/play\/(\d+))?\/?$/)
  if (match?.[1]) {
    const level = Number(match[1])
    if (level >= 1 && level <= BTG_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
}

function playHash(level: number): string {
  return `${GAME_HASH}/play/${level}`
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function firstName(name: string): string {
  return name.split(' ')[0]
}

function scrollWithMotionPreference(target: HTMLElement | null, block: 'start' | 'center' = 'start'): void {
  if (!target) return
  const reduce =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block })
}

function StarIcon({ filled = true }: { filled?: boolean }) {
  return (
    <svg className={filled ? 'star star-filled' : 'star'} viewBox="0 0 24 24" aria-hidden="true">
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
    <svg className="arrow-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="lock-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg className="btg-alert-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  )
}

function achievementLabel(id: string): string {
  return BTG_ACHIEVEMENT_LABELS[id] ?? id
}

function toneForScore(value: number): 'good' | 'warn' | 'bad' {
  if (value >= 80) return 'good'
  if (value >= 60) return 'warn'
  return 'bad'
}

function meterWidth(value: number, max: number): string {
  if (max <= 0) return '0%'
  return `${Math.min(100, Math.round((value / max) * 100))}%`
}

function LevelCard({
  level,
  progress,
  onPlay,
}: {
  level: BridgeLevel
  progress: BridgeProgress
  onPlay: (id: number) => void
}) {
  const state = getBridgeLevelProgress(progress, level.id)
  const unlocked = isBridgeLevelUnlocked(progress, level.id)
  const label =
    state.status === 'completed'
      ? `Уровень ${level.id}: ${level.title}. ${level.audience.name}, ${level.constraint.label}. ${state.stars} из 3 звёзд, лучший счёт ${state.bestScore}.`
      : unlocked
        ? `Уровень ${level.id}: ${level.title}. ${level.audience.name}. Доступен.`
        : `Уровень ${level.id}: ${level.title}. Заблокирован.`

  return (
    <button
      type="button"
      className={`level-card btg-level-card ${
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
      <span className="btg-level-audience">
        {level.audience.name} · {level.constraint.label}
      </span>
      {state.status === 'completed' && (
        <span className="level-score">{state.bestScore} / 100</span>
      )}
    </button>
  )
}

function BridgeHub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: BridgeProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getBridgeCompletedCount(progress)
  const stars = getBridgeTotalStars(progress)
  const next = getBridgeNextLevel(progress)
  const achievements = progress.games['bridge-the-gap']?.achievements ?? []

  return (
    <div className="app-shell btg-shell">
      <header className="topbar">
        <a className="brand" href={GAME_HASH} aria-label="Bridge the Gap — на карту уровней">
          <span className="brand-mark">BG</span>
          <span>
            <b>Bridge the Gap</b>
            <small>SkillForge · объяснять сложное</small>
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
        <section className="hub-hero btg-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 разговоров · 3 главы · 4 проверки</span>
            <h1>
              Объясни так,
              <br />
              <em>чтобы поняли.</em>
            </h1>
            <p className="hero-lead">
              Инженеру нужен механизм. Финдиректору — цена. Клиенту — «что будет с моими
              деньгами». Ты собираешь объяснение из блоков, а симулятор пересказывает его
              голосом собеседника. Всё, что он понял неправильно, видно в пересказе.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {completed === BTG_TOTAL_LEVELS
                  ? 'Переиграть финал'
                  : completed > 0
                    ? 'Продолжить с уровня ' + next
                    : 'Начать с инженера'}
                <ArrowIcon />
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => {
                  const target = document.getElementById('btg-how')
                  scrollWithMotionPreference(target)
                }}
              >
                Как играть
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <strong>
                  {completed}/{BTG_TOTAL_LEVELS}
                </strong>
                <span>разговоров закрыто</span>
              </div>
              <div>
                <strong>
                  {stars}/{BTG_TOTAL_STARS}
                </strong>
                <span>звёзд собрано</span>
              </div>
              <div>
                <strong>{achievements.length}</strong>
                <span>{plural(achievements.length, ['достижение', 'достижения', 'достижений'])}</span>
              </div>
            </div>
          </div>

          <aside className="hero-case btg-hero-case">
            <span className="mono">Учебный симулятор · вымышленные компании</span>
            <h2>Пересказ не врёт. Он показывает, что осталось в голове.</h2>
            <div className="btg-hero-rule">
              <div>
                <span className="mono">01</span>
                <b>Аудитория</b>
                <small>Скрытая тревога и свой словарь</small>
              </div>
              <div>
                <span className="mono">02</span>
                <b>Блоки</b>
                <small>Факт, аналогия, число, риск, просьба</small>
              </div>
              <div>
                <span className="mono">03</span>
                <b>Пересказ</b>
                <small>Что услышали на самом деле</small>
              </div>
            </div>
            <p>
              Никакой генерации и «магии AI»: пересказ собирается из выбранных блоков,
              неизвестных слов и явной просьбы. Правильный ответ можно воспроизвести.
            </p>
          </aside>
        </section>

        <section className="section" id="btg-progress">
          <div className="section-head">
            <span className="section-label">Карта разговоров</span>
            <div>
              <h2>Сначала понять, потом объяснять</h2>
              <p>
                Три главы по четыре уровня. В первой — четыре аудитории, во второй —
                четыре формата, в третьей — инцидент, возражение, переговоры и совет из
                трёх голосов.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / BTG_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {bridgeChapters.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getBridgeChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getBridgeChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {bridgeLevels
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

        <section className="section section-how" id="btg-how">
          <div className="section-head">
            <span className="section-label">Как это работает</span>
            <div>
              <h2>Один брифинг — один пересказ</h2>
              <p>
                Ты не пишешь сочинение и не угадываешь «правильную фразу». Ты собираешь
                сообщение из готовых блоков и смотришь, что из него осталось.
              </p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Прочитай человека</h3>
              <p>
                В карточке — роль, открытый вопрос и то, что для него важно. Скрытая
                тревога проявится в возражении после пересказа.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Собери сообщение</h3>
              <p>
                Выбери 3–5 блоков в рамках секунд и внимания. Факт без просьбы — это
                лекция. Просьба без риска — реклама.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Услышь пересказ</h3>
              <p>
                Симулятор говорит голосом собеседника. Чужой блок превращается в понятное
                недоразумение, а не в случайный штраф.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Разговоры хранятся локально</h2>
              <p>
                Без аккаунтов, серверов и переписки. Экспортируй JSON, чтобы перенести
                звёзды и лучшие счета, или импортируй файл и продолжить с лучшего
                результата.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span className="achievement" key={achievement}>
                      {achievementLabel(achievement)}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="save-actions">
              <button type="button" className="button button-secondary" onClick={onExport}>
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
        <span>Bridge the Gap · SkillForge</span>
        <span>12 уровней · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function BudgetBar({
  label,
  value,
  max,
  unit,
}: {
  label: string
  value: number
  max: number
  unit: string
}) {
  const over = value > max
  return (
    <div className={`btg-budget-row ${over ? 'is-over' : ''}`}>
      <div className="btg-budget-label">
        <span>{label}</span>
        <strong>
          {value} / {max} {unit}
        </strong>
      </div>
      <div
        className="btg-meter"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(value, max)}
        aria-valuetext={`${value} из ${max} ${unit}${over ? ', перебор' : ''}`}
      >
        <span style={{ width: meterWidth(value, max) }} />
      </div>
    </div>
  )
}

function ComposerPanel({
  level,
  selected,
  issues,
  onToggle,
  onClear,
  onSubmit,
  panelRef,
}: {
  level: BridgeLevel
  selected: string[]
  issues: BuildIssue[]
  onToggle: (id: string) => void
  onClear: () => void
  onSubmit: () => void
  panelRef: RefObject<HTMLElement | null>
}) {
  const meters = buildMeters(level, selected)
  const atLimit = selected.length >= level.constraint.maxBlocks
  const canSubmit = issues.length === 0

  return (
    <section className="panel btg-composer" ref={panelRef} tabIndex={-1}>
      <div className="panel-label">
        <span className="mono">Конструктор сообщения</span>
        <span className="mono">{level.constraint.label}</span>
      </div>
      <h2 className="btg-panel-title">Что скажешь?</h2>
      <p className="btg-panel-lead">
        Выбери от {level.constraint.minBlocks} до {level.constraint.maxBlocks} блоков. Каждый
        блок стоит секунд и внимания; перебор не даст проверить сообщение.
      </p>
      <p className="btg-concept">{level.concept}</p>

      <div className="btg-budget" aria-live="polite">
        <BudgetBar
          label="Время речи"
          value={meters.seconds}
          max={level.constraint.maxSeconds}
          unit="сек"
        />
        <BudgetBar
          label="Внимание"
          value={meters.attention}
          max={level.constraint.maxAttention}
          unit="пунктов"
        />
        <div className="btg-budget-count">
          <span>Блоков</span>
          <strong>
            {meters.count} / {level.constraint.maxBlocks}
          </strong>
          <span className="btg-budget-hint">
            {meters.count < level.constraint.minBlocks
              ? `нужно ещё ${level.constraint.minBlocks - meters.count}`
              : 'минимум собран'}
          </span>
        </div>
      </div>

      <div className="btg-block-list" role="group" aria-label="Блоки сообщения">
        {level.blocks.map((block) => {
          const active = selected.includes(block.id)
          const blocked = !active && atLimit
          return (
            <button
              key={block.id}
              type="button"
              className={`btg-block ${active ? 'is-selected' : ''}`}
              aria-pressed={active}
              disabled={blocked}
              onClick={() => onToggle(block.id)}
            >
              <span className="btg-block-top">
                <span className={`btg-kind btg-kind-${block.kind}`}>
                  {KIND_LABELS[block.kind]}
                </span>
                <span className="btg-block-cost mono">
                  {block.seconds} сек · {block.attention} вним.
                </span>
              </span>
              <b>{block.label}</b>
              <span className="btg-block-text">{block.text}</span>
              {block.ask && <span className="btg-block-ask">явная просьба</span>}
            </button>
          )
        })}
      </div>

      {issues.length > 0 && (
        <div className="btg-issues" role="status">
          <span className="mono">Пока не готово</span>
          <ul>
            {issues.map((issue) => (
              <li key={issue.code}>{issue.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="btg-compose-foot">
        <p>
          Текст блоков фиксирован. Твоя работа — выбрать, что войдёт в разговор, а что
          останется за кадром.
        </p>
        <div className="btg-compose-actions">
          <button
            type="button"
            className="button button-quiet btg-clear-button"
            onClick={onClear}
            disabled={selected.length === 0}
          >
            Очистить
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={onSubmit}
            disabled={!canSubmit}
          >
            Как это услышат <ArrowIcon />
          </button>
        </div>
      </div>
    </section>
  )
}

function RetellingLineItem({ line }: { line: RetellingLine }) {
  const label =
    line.kind === 'jargon'
      ? 'Незнакомое слово'
      : line.kind === 'missing'
        ? 'Не хватило'
        : line.kind === 'misread'
          ? 'Другой смысл'
          : 'В пересказе'
  return (
    <li className={`btg-retell-line btg-retell-${line.kind}`}>
      <span className="mono">{label}</span>
      <p>{line.text}</p>
    </li>
  )
}

function RetellingPanel({
  level,
  result,
  panelRef,
}: {
  level: BridgeLevel
  result: ExplanationResult
  panelRef: RefObject<HTMLElement | null>
}) {
  const notes = result.retelling.lines.filter(
    (line) => line.kind === 'jargon' || line.kind === 'missing',
  )

  return (
    <section
      className="panel btg-retelling"
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="btg-retelling-title"
      aria-live="polite"
    >
      <div className="panel-label">
        <span className="mono">Пересказ</span>
        <span className="mono">{level.constraint.label}</span>
      </div>
      <h2 className="btg-panel-title" id="btg-retelling-title">
        Пересказ: {firstName(level.audience.name)}
      </h2>
      <p className="btg-panel-lead">
        {level.audience.name}, {level.audience.role}. Без твоих пояснений — только то, что
        осталось после сообщения.
      </p>
      <blockquote className="btg-retell-quote">{result.retelling.summary}</blockquote>
      {result.retelling.heardAsk && (
        <p className="btg-heard-ask">
          <span className="mono">Что просят</span>
          {result.retelling.heardAsk}
        </p>
      )}
      <div className="btg-retell-meta">
        <span className={`btg-pill ${result.retelling.misfits > 0 ? 'is-bad' : 'is-good'}`}>
          {result.retelling.misfits === 0
            ? 'ни одного промаха'
            : `${result.retelling.misfits} ${plural(
                result.retelling.misfits,
                ['промах', 'промаха', 'промахов'],
              )} по аудитории`}
        </span>
        <span className="btg-pill">
          {result.unexplainedJargon.length === 0
            ? 'все слова понятны'
            : `непонятных слов: ${result.unexplainedJargon.length}`}
        </span>
      </div>
      {notes.length > 0 && (
        <ul className="btg-retell-notes">
          {notes.map((line) => (
            <RetellingLineItem key={line.id} line={line} />
          ))}
        </ul>
      )}
    </section>
  )
}

function ObjectionPanel({
  level,
  selectedId,
  onSelect,
  onSubmit,
}: {
  level: BridgeLevel
  selectedId: string
  onSelect: (id: string) => void
  onSubmit: () => void
}) {
  return (
    <section className="panel btg-objection" aria-labelledby="btg-objection-title">
      <div className="panel-label">
        <span className="mono">Возражение</span>
        <span className="mono">после пересказа</span>
      </div>
      <h2 className="btg-panel-title" id="btg-objection-title">
        Проверка на честность
      </h2>
      <blockquote className="btg-objection-quote">{level.objection.prompt}</blockquote>
      <p className="btg-panel-lead">
        Ответ тоже входит в счёт. Выбери один — и увидишь, что он сделал с доверием.
      </p>
      <div className="btg-answer-list" role="group" aria-label="Ответ на возражение">
        {level.objection.options.map((option) => {
          const active = selectedId === option.id
          return (
            <button
              key={option.id}
              type="button"
              className={`btg-answer ${active ? 'is-selected' : ''}`}
              aria-pressed={active}
              onClick={() => onSelect(option.id)}
            >
              <span className="btg-answer-marker" aria-hidden="true" />
              <span className="btg-answer-copy">
                <b>{option.label}</b>
                <small>{option.detail}</small>
              </span>
            </button>
          )
        })}
      </div>
      <div className="btg-compose-foot">
        <p>Сильный ответ признаёт цену. Слабый — переводит разговор на другого.</p>
        <button
          type="button"
          className="button button-primary"
          onClick={onSubmit}
          disabled={!selectedId}
        >
          Ответить и увидеть счёт <ArrowIcon />
        </button>
      </div>
    </section>
  )
}

function ScoreBreakdown({ result }: { result: ExplanationResult }) {
  return (
    <section className="btg-breakdown" aria-label="Разбор счёта">
      <div className="btg-result-subhead">
        <h3>Из чего сложился счёт</h3>
        <span className="mono">средневзвешенно</span>
      </div>
      <div className="btg-dim-grid">
        {DIMENSION_KEYS.map((key: Dimension) => {
          const value = result.breakdown[key]
          const tone = toneForScore(value)
          return (
            <div className={`btg-dim btg-tone-${tone}`} key={key}>
              <div className="btg-dim-top">
                <span>{DIMENSION_LABELS[key]}</span>
                <strong>{value}</strong>
              </div>
              <div className="btg-meter" aria-hidden="true">
                <span style={{ width: `${value}%` }} />
              </div>
              <p>{DIMENSION_HINTS[key]}</p>
            </div>
          )
        })}
      </div>
      {result.lowestDimension && (
        <p className="btg-lowest">
          <span className="mono">Слабое место</span>
          {DIMENSION_LABELS[result.lowestDimension]} — {result.breakdown[result.lowestDimension]}
          /100. Именно отсюда стоит начинать пересборку.
        </p>
      )}
    </section>
  )
}

function CouncilPanel({ result }: { result: ExplanationResult }) {
  if (result.council.length === 0) return null
  const passed = result.council.filter((check) => check.passed).length
  return (
    <section className="btg-council" aria-label="Проверки совета">
      <div className="btg-result-subhead">
        <h3>Три проверки совета</h3>
        <span className="mono">
          {passed} / {result.council.length}
        </span>
      </div>
      <ul>
        {result.council.map((check) => (
          <li className={check.passed ? 'is-pass' : 'is-fail'} key={check.id}>
            <span className="btg-council-icon">
              {check.passed ? <CheckIcon /> : <AlertIcon />}
            </span>
            <span className="btg-council-copy">
              <b>{check.audience}</b>
              <small>
                {check.label} · {check.actual} при пороге {check.min}
              </small>
            </span>
            <span className="btg-council-state">
              {check.passed ? 'принято' : 'не принято'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function TraceList({ result }: { result: ExplanationResult }) {
  return (
    <section className="btg-traces" aria-label="Что услышали из выбранных блоков">
      <div className="btg-result-subhead">
        <h3>Что осталось от блоков</h3>
        <span className="mono">пересказ по частям</span>
      </div>
      <ol>
        {result.traces.map((trace) => (
          <li className={trace.fits ? 'is-fit' : 'is-misfit'} key={trace.blockId}>
            <div className="btg-trace-head">
              <span className={`btg-kind btg-kind-${trace.kind}`}>
                {KIND_LABELS[trace.kind]}
              </span>
              <b>{trace.label}</b>
              <span className={`btg-pill ${trace.fits ? 'is-good' : 'is-bad'}`}>
                {trace.fits ? 'в тему' : 'мимо'}
              </span>
            </div>
            <p>{trace.heard}</p>
            <span className="btg-trace-cost mono">
              {trace.seconds} сек · {trace.attention} вним.
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ResultBody({
  level,
  result,
  nextUnlocked,
  onRetry,
  onBack,
  onNext,
}: {
  level: BridgeLevel
  result: ExplanationResult
  nextUnlocked: boolean
  onRetry: () => void
  onBack: () => void
  onNext: () => void
}) {
  const isLast = level.id === BTG_TOTAL_LEVELS
  const strongBuild = level.intendedBlockIds
    .map((id) => level.blocks.find((block) => block.id === id)?.label)
    .filter((label): label is string => Boolean(label))

  return (
    <>
      <div className="result-top">
        <div>
          <span className="mono">
            {result.passed ? 'Разговор принят' : 'Разговор не принят'} · глава {level.chapter}
          </span>
          <h2>{result.headline}</h2>
        </div>
        <div className="result-score">
          <strong>{result.score}</strong>
          <span>/ 100</span>
        </div>
      </div>
      <div className="result-stars">
        <StarRow stars={result.stars} />
        <span>
          {result.stars > 0
            ? `${result.stars} из 3 звёзд · ${result.blockIds.length} ${plural(
                result.blockIds.length,
                ['блок', 'блока', 'блоков'],
              )} · ответ на возражение: ${
                result.objection ? QUALITY_LABELS[result.objection.quality] : 'без ответа'
              }`
            : 'нужно пересобрать сообщение, чтобы открыть следующий уровень'}
        </span>
      </div>
      <p className="btg-verdict">{result.verdict}</p>
      {result.council.length > 0 && !result.council.every((check) => check.passed) && (
        <p className="btg-critical-note">
          Для совета нужно пройти все три проверки одновременно. Одна проваленная —
          потолок одна звезда, даже если общий счёт высокий.
        </p>
      )}
      {!result.constraintPassed && (
        <p className="btg-critical-note">
          Ограничение формата нарушено. Пересобери сообщение без непонятных слов, чтобы
          уровень засчитался.
        </p>
      )}
      {result.objection?.quality === 'weak' && result.stars === 2 && (
        <p className="btg-critical-note">
          Слабый ответ на возражение ограничивает результат двумя звёздами. Объяснение
          было сильным, но последняя реплика его подорвала.
        </p>
      )}

      <ScoreBreakdown result={result} />
      <CouncilPanel result={result} />

      {result.objection && (
        <section className={`btg-objection-result btg-quality-${result.objection.quality}`}>
          <div className="btg-result-subhead">
            <h3>Ответ на возражение</h3>
            <span className="mono">{QUALITY_LABELS[result.objection.quality]}</span>
          </div>
          <p className="btg-objection-given">«{result.objection.label}»</p>
          <p>{result.objection.reply}</p>
        </section>
      )}

      <TraceList result={result} />

      <section className="btg-debrief">
        <div className="btg-result-subhead">
          <h3>Разбор</h3>
          <span className="mono">{level.constraint.label}</span>
        </div>
        <p>{level.debrief}</p>
        {result.stars < 3 && (
          <p className="btg-strong-build">
            <span className="mono">Сильный набор</span>
            {strongBuild.join(' · ')}
          </p>
        )}
      </section>

      <div className="result-actions">
        {result.passed ? (
          <>
            {!isLast && (
              <button
                type="button"
                className="button button-primary"
                onClick={onNext}
                disabled={!nextUnlocked}
              >
                Следующий разговор <ArrowIcon />
              </button>
            )}
            <button type="button" className="button button-secondary" onClick={onBack}>
              К карте
            </button>
            <button type="button" className="button button-quiet btg-quiet-retry" onClick={onRetry}>
              Переиграть
            </button>
          </>
        ) : (
          <>
            <button type="button" className="button button-primary" onClick={onRetry}>
              Собрать заново
            </button>
            <button type="button" className="button button-secondary" onClick={onBack}>
              К карте
            </button>
          </>
        )}
      </div>
    </>
  )
}

function AudiencePanel({
  level,
  result,
  selectedCount,
}: {
  level: BridgeLevel
  result: ExplanationResult | null
  selectedCount: number
}) {
  return (
    <>
      <section className="aside-card btg-persona">
        <span className="mono">Аудитория</span>
        <div className="btg-persona-head">
          <span className="btg-avatar" aria-hidden="true">
            {level.audience.initials}
          </span>
          <div>
            <h2>{level.audience.name}</h2>
            <p>
              {level.audience.role} · {level.audience.company}
            </p>
          </div>
        </div>
        <blockquote>{level.audience.quote}</blockquote>
        <div className="btg-persona-fact">
          <span className="mono">Что важно</span>
          <p>{level.audience.cares}</p>
        </div>
        {result && (
          <div className="btg-persona-fact is-concern">
            <span className="mono">Что волновало на самом деле</span>
            <p>{level.audience.hiddenConcern}</p>
          </div>
        )}
      </section>

      <section className="aside-card btg-constraint">
        <span className="mono">Формат</span>
        <h2>{level.constraint.label}</h2>
        <p>{level.constraint.rule}</p>
        <dl className="btg-constraint-grid">
          <div>
            <dt>Время</dt>
            <dd>{level.constraint.maxSeconds} сек</dd>
          </div>
          <div>
            <dt>Внимание</dt>
            <dd>{level.constraint.maxAttention}</dd>
          </div>
          <div>
            <dt>Блоки</dt>
            <dd>
              {level.constraint.minBlocks}–{level.constraint.maxBlocks}
            </dd>
          </div>
        </dl>
        {result ? (
          <p className="btg-aside-note">
            Собрано {result.blockIds.length}{' '}
            {plural(result.blockIds.length, ['блок', 'блока', 'блоков'])}, пересказ готов.
          </p>
        ) : (
          <p className="btg-aside-note">
            Сейчас выбрано {selectedCount}. {level.constraint.noJargon ? 'Жаргон запрещён.' : 'Жаргон можно, но не бесплатно.'}
          </p>
        )}
      </section>

      <section className="aside-card aside-quote">
        <span className="mono">Правило разговора</span>
        <p>«Если после объяснения стало только “интереснее”, человек не понял, что делать».</p>
      </section>
    </>
  )
}

function BridgeLevelScreen({
  level,
  progress,
  onBack,
  onComplete,
  onNext,
}: {
  level: BridgeLevel
  progress: BridgeProgress
  onBack: () => void
  onComplete: (levelId: number, stars: 0 | 1 | 2 | 3, score: number) => void
  onNext: (id: number) => void
}) {
  const [phase, setPhase] = useState<Phase>('brief')
  const [selected, setSelected] = useState<string[]>([])
  const [objectionId, setObjectionId] = useState('')
  const [result, setResult] = useState<ExplanationResult | null>(null)
  const [attempts, setAttempts] = useState(0)
  const recorded = useRef(false)
  const started = useRef(false)
  const panelRef = useRef<HTMLElement>(null)
  const briefRef = useRef<HTMLElement>(null)
  const stored = getBridgeLevelProgress(progress, level.id)
  const nextLevelId = Math.min(level.id + 1, BTG_TOTAL_LEVELS)
  const nextUnlocked = isBridgeLevelUnlocked(progress, nextLevelId)
  const issues = useMemo(() => validateBuild(level, selected), [level, selected])

  const retelling = useMemo(() => {
    if (phase !== 'retell' || issues.length > 0) return null
    return simulateExplanation(level, selected)
  }, [phase, level, selected, issues.length])

  useEffect(() => {
    if (phase === 'brief') {
      if (started.current && briefRef.current) {
        briefRef.current.focus({ preventScroll: true })
        scrollWithMotionPreference(briefRef.current)
      }
      return
    }
    const target = panelRef.current
    if (!target) return
    target.focus({ preventScroll: true })
    scrollWithMotionPreference(target)
  }, [phase])

  function start() {
    started.current = true
    setPhase('compose')
  }

  function toggleBlock(id: string) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id)
      if (current.length >= level.constraint.maxBlocks) return current
      return [...current, id]
    })
  }

  function submitBuild() {
    if (issues.length > 0) return
    setObjectionId('')
    setPhase('retell')
  }

  function submitObjection() {
    if (!objectionId) return
    const next = simulateExplanation(level, selected, objectionId)
    setResult(next)
    setAttempts((current) => current + 1)
    setPhase('result')
    if (next.passed && !recorded.current) {
      recorded.current = true
      onComplete(level.id, next.stars, next.score)
    }
  }

  function retry() {
    setPhase('brief')
    setSelected([])
    setObjectionId('')
    setResult(null)
    recorded.current = false
    started.current = true
  }

  const statusLabel = result
    ? result.passed
      ? 'Принято'
      : 'Разбор'
    : stored.status === 'completed'
      ? 'Закрыто'
      : 'В работе'

  return (
    <div className="app-shell game-shell btg-shell">
      <header className="topbar">
        <button
          type="button"
          className="back-link"
          onClick={onBack}
          aria-label="Вернуться к карте разговоров"
        >
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">
            Уровень {String(level.id).padStart(2, '0')} / {BTG_TOTAL_LEVELS}
          </span>
          <span className="top-sep" aria-hidden="true">
            ·
          </span>
          <span className="mono">{CHAPTER_SLUGS[level.chapter]}</span>
        </div>
        <div className="topbar-actions">
          <span className="move-counter">
            Блоки: {selected.length}/{level.constraint.maxBlocks}
          </span>
        </div>
      </header>

      <main>
        <section className="game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {CHAPTER_SLUGS[level.chapter]}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status btg-case-status">
            <span className="mono">Статус разговора</span>
            <strong>{statusLabel}</strong>
            <span>
              {stored.status === 'completed'
                ? `лучший: ${stored.stars}★ · ${stored.bestScore}/100`
                : attempts > 0
                  ? `попыток в сессии: ${attempts}`
                  : 'первый заход'}
            </span>
          </div>
        </section>

        <div className="game-layout">
          <div className="game-main">
            {phase === 'brief' && (
              <>
                <section className="panel btg-brief" ref={briefRef} tabIndex={-1}>
                  <div className="panel-label">
                    <span className="mono">Брифинг</span>
                    <span className="mono">{level.setting}</span>
                  </div>
                  <h2 className="btg-event-title">Что нужно объяснить</h2>
                  <p className="btg-concept">{level.concept}</p>
                  <p className="brief-text">{level.brief}</p>
                  <div className="btg-constraint-strip">
                    <div>
                      <span className="mono">Формат</span>
                      <b>{level.constraint.label}</b>
                    </div>
                    <div>
                      <span className="mono">Лимит</span>
                      <b>
                        {level.constraint.maxSeconds} сек · {level.constraint.maxAttention}{' '}
                        внимания
                      </b>
                    </div>
                    <div>
                      <span className="mono">Блоки</span>
                      <b>
                        {level.constraint.minBlocks}–{level.constraint.maxBlocks}, без
                        свободного текста
                      </b>
                    </div>
                  </div>
                  <p className="btg-brief-note">
                    Собеседник не будет переспрашивать. Он перескажет сообщение так, как
                    понял, а потом задаст один вопрос.
                  </p>
                </section>
                <section className="panel start-panel">
                  <div>
                    <span className="mono">Твой ход</span>
                    <h2>Собери первое объяснение</h2>
                    <p>
                      Посмотри на человека справа и выбери блоки, которые ему нужны.
                      Сильный набор не всегда самый длинный.
                    </p>
                  </div>
                  <button type="button" className="button button-primary" onClick={start}>
                    Собрать объяснение <ArrowIcon />
                  </button>
                </section>
              </>
            )}

            {phase === 'compose' && (
              <ComposerPanel
                level={level}
                selected={selected}
                issues={issues}
                onToggle={toggleBlock}
                onClear={() => setSelected([])}
                onSubmit={submitBuild}
                panelRef={panelRef}
              />
            )}

            {phase === 'retell' && retelling && (
              <>
                <RetellingPanel level={level} result={retelling} panelRef={panelRef} />
                <ObjectionPanel
                  level={level}
                  selectedId={objectionId}
                  onSelect={setObjectionId}
                  onSubmit={submitObjection}
                />
              </>
            )}

            {phase === 'result' && result && (
              <section
                className={`panel result-panel btg-result ${result.passed ? 'is-correct' : 'is-wrong'}`}
                role="status"
                aria-live="polite"
                ref={panelRef}
                tabIndex={-1}
              >
                <ResultBody
                  level={level}
                  result={result}
                  nextUnlocked={nextUnlocked}
                  onRetry={retry}
                  onBack={onBack}
                  onNext={() => onNext(nextLevelId)}
                />
              </section>
            )}
          </div>

          <aside className="game-aside">
            <AudiencePanel level={level} result={result} selectedCount={selected.length} />
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Bridge the Gap · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

export default function GameApp() {
  const [progress, setProgress] = useState<BridgeProgress>(() => loadBridgeProgress())
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [candidate, setCandidate] = useState<BridgeProgress | null>(null)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const triggerFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    saveBridgeProgress(progress)
  }, [progress])

  useEffect(() => {
    document.title = 'Bridge the Gap — SkillForge'
  }, [])

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])

  const activeLevel = useMemo(
    () =>
      route.name === 'play'
        ? bridgeLevels.find((level) => level.id === route.level) ?? null
        : null,
    [route],
  )

  const dialogOpen = Boolean(candidate) || Boolean(error)

  useEffect(() => {
    if (!dialogOpen) return
    const dialog = dialogRef.current
    if (!dialog) return
    const focusables = (): HTMLElement[] =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => !element.hasAttribute('disabled'))
    focusables()[0]?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setCandidate(null)
        setError('')
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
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
      triggerFocus.current?.focus()
    }
  }, [dialogOpen])

  function play(levelId: number) {
    if (!isBridgeLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function goHub() {
    window.location.hash = GAME_HASH
  }

  function complete(levelId: number, stars: 0 | 1 | 2 | 3, score: number) {
    setProgress((current) => recordBridgeCompletion(current, levelId, stars, score))
  }

  function exportProgress() {
    const blob = new Blob([serializeBridgeProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-bridge-the-gap-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function openImport() {
    triggerFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setError('')
    fileInput.current?.click()
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) {
      setCandidate(null)
      setError('Файл больше 1 МБ. Это не похоже на файл прогресса.')
      return
    }
    try {
      const text = await file.text()
      setCandidate(parseBridgeProgress(text))
      setError('')
    } catch (cause) {
      setCandidate(null)
      setError(cause instanceof Error ? cause.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) =>
      mode === 'replace' ? candidate : mergeBridgeProgress(current, candidate),
    )
    setCandidate(null)
    setError('')
  }

  function reset() {
    if (window.confirm('Сбросить прогресс Bridge the Gap? Это действие нельзя отменить.')) {
      setProgress(resetBridgeProgress())
    }
  }

  const importLevels = candidate
    ? Object.values(candidate.games['bridge-the-gap'].levels).filter(
        (level) => level.status === 'completed',
      )
    : []
  const importStars = importLevels.reduce((sum, level) => sum + level.stars, 0)

  return (
    <>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={importFile}
        aria-label="Импорт файла прогресса Bridge the Gap"
        tabIndex={-1}
      />

      {activeLevel && isBridgeLevelUnlocked(progress, activeLevel.id) ? (
        <BridgeLevelScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={goHub}
          onComplete={complete}
          onNext={play}
        />
      ) : (
        <BridgeHub
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={openImport}
          onReset={reset}
        />
      )}

      {dialogOpen && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="btg-import-title"
            aria-describedby="btg-import-copy"
            ref={dialogRef}
          >
            <span className="mono">Импорт прогресса</span>
            <h2 id="btg-import-title">
              {error ? 'Файл не подошёл' : 'Проверь перед импортом'}
            </h2>
            {error ? (
              <>
                <p className="modal-error" id="btg-import-copy">
                  {error}
                </p>
                <div className="modal-actions">
                  <button type="button" className="button button-primary" onClick={() => setError('')}>
                    Закрыть
                  </button>
                </div>
              </>
            ) : candidate ? (
              <>
                <p className="modal-copy" id="btg-import-copy">
                  Найдено {importLevels.length}{' '}
                  {plural(importLevels.length, ['уровень', 'уровня', 'уровней'])} и{' '}
                  {importStars} {plural(importStars, ['звезда', 'звезды', 'звёзд'])}. Можно
                  слить с текущим прогрессом или заменить его.
                </p>
                <div className="import-summary">
                  {bridgeLevels.slice(0, 6).map((level) => {
                    const imported = candidate.games['bridge-the-gap'].levels[String(level.id)]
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
                    onClick={() => {
                      setCandidate(null)
                      setError('')
                    }}
                  >
                    Отмена
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </>
  )
}

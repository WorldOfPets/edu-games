import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type {
  Decision,
  DecisionTrace,
  LevelResult,
  MetricKey,
  OutcomeResult,
  ProductLevel,
  ProductMetrics,
  ProductProgress,
} from './types'
import { PRODUCT_TOTAL_LEVELS, productChapters, productLevels } from './levels'
import {
  METRIC_KEYS,
  METRIC_META,
  MIN_RATIONALE_LENGTH,
  applyEffects,
  ltvCacRatio,
  simulateLevel,
} from './engine'
import {
  getProductChapterCompleted,
  getProductChapterStars,
  getProductCompletedCount,
  getProductLevelProgress,
  getProductNextLevel,
  getProductTotalStars,
  isProductLevelUnlocked,
  loadProductProgress,
  mergeProductProgress,
  parseProductProgress,
  recordProductCompletion,
  resetProductProgress,
  saveProductProgress,
  serializeProductProgress,
} from './progress'
import './styles.css'

type Route = { name: 'hub' } | { name: 'play'; level: number }

type Phase = 'brief' | 'decide' | 'consequence' | 'rationale' | 'result'

const GAME_HASH = '#/games/product-pulse'
const CHAPTER_SLUGS: Record<1 | 2 | 3, string> = {
  1: 'исследование',
  2: 'поставка',
  3: 'масштаб',
}
const CHAPTER_QUOTES: Record<1 | 2 | 3, string> = {
  1: 'Если после разговора стало только «интереснее», доказательств не прибавилось.',
  2: 'Спринт — одна ставка, а не 32 пункта.',
  3: 'Экономика без удержания — это ускоритель оттока.',
}
const TAG_LABELS: Record<string, string> = {
  learning: 'обучение',
  retention: 'удержание',
  revenue: 'выручка',
  efficiency: 'эффективность',
  speed: 'скорость',
  risk: 'риск',
  trust: 'доверие',
}

function readRoute(): Route {
  const hash =
    typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/product-pulse(?:\/play\/(\d+))?\/?$/)
  if (match?.[1]) {
    const level = Number(match[1])
    if (level >= 1 && level <= PRODUCT_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function scrollWithMotionPreference(target: HTMLElement | null): void {
  if (!target) return
  const reduce =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

function formatValue(key: MetricKey, value: number): string {
  const rounded = Math.round(value)
  if (key === 'revenue') {
    if (rounded === 0) return '0 ₽'
    if (rounded >= 1000) {
      return `${(rounded / 1000).toLocaleString('ru-RU', {
        maximumFractionDigits: 2,
      })} млн ₽`
    }
    return `${rounded.toLocaleString('ru-RU')} тыс. ₽`
  }
  if (key === 'cac' || key === 'ltv') {
    return rounded === 0 ? '—' : `${rounded.toLocaleString('ru-RU')} ₽`
  }
  if (key === 'capacity') return `${rounded} / 100`
  return `${rounded}%`
}

function formatRatioValue(ratio: number): string {
  if (ratio <= 0) return '—'
  return `${ratio.toFixed(1).replace('.', ',')}×`
}

function formatSpokenValue(key: MetricKey, value: number): string {
  const rounded = Math.round(value)
  if (key === 'revenue') {
    return rounded === 0 ? 'ноль рублей в месяц' : `${rounded} тысяч рублей в месяц`
  }
  if (key === 'cac') return rounded === 0 ? 'нет данных' : `${rounded} рублей`
  if (key === 'ltv') return rounded === 0 ? 'нет данных' : `${rounded} рублей`
  if (key === 'capacity') return `${rounded} из 100`
  return `${rounded} процентов`
}

function formatDelta(key: MetricKey, delta: number): string {
  if (delta === 0) return 'без изменений'
  const sign = delta > 0 ? '+' : '−'
  const absolute = Math.abs(delta)
  if (key === 'revenue') return `${sign}${absolute.toLocaleString('ru-RU')} тыс. ₽`
  if (key === 'cac' || key === 'ltv') return `${sign}${absolute.toLocaleString('ru-RU')} ₽`
  if (key === 'capacity') return `${sign}${absolute}`
  return `${sign}${absolute} п.п.`
}

function formatRatioDelta(delta: number): string {
  if (delta === 0) return 'без изменений'
  const sign = delta > 0 ? '+' : '−'
  return `${sign}${Math.abs(delta).toFixed(1).replace('.', ',')}×`
}

function metricTone(key: MetricKey, delta: number): 'good' | 'bad' | 'neutral' {
  if (delta === 0) return 'neutral'
  const good = METRIC_META[key].better === 'up' ? delta > 0 : delta < 0
  return good ? 'good' : 'bad'
}

function ratioTone(delta: number): 'good' | 'bad' | 'neutral' {
  if (delta === 0) return 'neutral'
  return delta > 0 ? 'good' : 'bad'
}

function qualityLabel(quality: number): string {
  if (quality === 2) return 'сильная ставка'
  if (quality === 1) return 'спорная ставка'
  return 'слабая ставка'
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
    <svg className="pp-alert-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  )
}

type MetricCardData = {
  id: string
  label: string
  value: string
  delta: string | null
  tone: 'good' | 'bad' | 'neutral'
  aria: string
}

function PulseDashboard({
  metrics,
  previous = null,
}: {
  metrics: ProductMetrics
  previous?: ProductMetrics | null
}) {
  const ratio = ltvCacRatio(metrics)
  const previousRatio = previous ? ltvCacRatio(previous) : 0
  const ratioChanged = previous !== null && previousRatio > 0 && ratio > 0
  const ratioDelta = ratioChanged ? ratio - previousRatio : 0
  const cards: MetricCardData[] = []

  for (const key of METRIC_KEYS) {
    const delta = previous ? metrics[key] - previous[key] : 0
    const tone = metricTone(key, delta)
    const deltaText = previous
      ? delta === 0
        ? '→ 0'
        : `${delta > 0 ? '↑' : '↓'} ${formatDelta(key, delta)}`
      : 'стартовый'
    const deltaAria =
      previous === null
        ? 'стартовое значение'
        : delta === 0
          ? 'без изменений'
          : `изменение ${formatDelta(key, delta)}, ${tone === 'good' ? 'лучше' : 'хуже'}`
    cards.push({
      id: key,
      label: METRIC_META[key].label,
      value: formatValue(key, metrics[key]),
      delta: deltaText,
      tone,
      aria: `${METRIC_META[key].label}, ${METRIC_META[key].short}: ${formatSpokenValue(
        key,
        metrics[key],
      )}, ${deltaAria}`,
    })

    if (key === 'ltv') {
      cards.push({
        id: 'ratio',
        label: 'LTV / CAC',
        value: formatRatioValue(ratio),
        delta: previous
          ? ratioChanged
            ? `${ratioDelta > 0 ? '↑' : '↓'} ${formatRatioDelta(ratioDelta)}`
            : '—'
          : 'стартовый',
        tone: ratioTone(ratioDelta),
        aria:
          ratio <= 0
            ? 'LTV к CAC: нет данных'
            : `LTV к CAC: ${ratio.toFixed(1).replace('.', ',')} к одному${
                ratioChanged
                  ? `, изменение ${formatRatioDelta(ratioDelta)}, ${
                      ratioTone(ratioDelta) === 'good' ? 'лучше' : 'хуже'
                    }`
                  : ''
              }`,
      })
    }
  }

  return (
    <section className="panel pp-dashboard" aria-labelledby="pp-pulse-title">
      <div className="panel-label">
        <span className="mono" id="pp-pulse-title">
          Пульс продукта
        </span>
        <span className="mono">синтетические данные</span>
      </div>
      <div className="pp-metric-grid">
        {cards.map((card) => (
          <div className={`pp-metric pp-tone-${card.tone}`} key={card.id} role="group" aria-label={card.aria}>
            <span className="pp-metric-label">{card.label}</span>
            <strong>{card.value}</strong>
            <span className="pp-metric-delta">{card.delta}</span>
          </div>
        ))}
      </div>
      <p className="pp-dash-note">
        Детерминированная модель «Смены». Никакой реальной аналитики и никаких случайных событий.
      </p>
    </section>
  )
}

function ProductLevelCard({
  level,
  progress,
  onPlay,
}: {
  level: ProductLevel
  progress: ProductProgress
  onPlay: (id: number) => void
}) {
  const state = getProductLevelProgress(progress, level.id)
  const unlocked = isProductLevelUnlocked(progress, level.id)
  const label =
    state.status === 'completed'
      ? `Уровень ${level.id}: ${level.title}. ${state.stars} из 3 звёзд, лучший счёт ${state.bestScore}.`
      : unlocked
        ? `Уровень ${level.id}: ${level.title}. Доступен.`
        : `Уровень ${level.id}: ${level.title}. Заблокирован.`

  return (
    <button
      type="button"
      className={`level-card ${state.status === 'completed' ? 'is-completed' : ''} ${
        !unlocked ? 'is-locked' : ''
      }`}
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
      {state.status === 'completed' && <span className="level-score">{state.bestScore} / 100</span>}
    </button>
  )
}

const ACHIEVEMENT_LABELS: Record<string, string> = {
  'first-decision': 'Первый спринт',
  'discovery-loop': 'Исследователь',
  'delivery-shipped': 'Доставлено',
  'board-ready': 'Совет пройден',
  'perfect-pulse': 'Идеальный пульс',
}

function achievementLabel(id: string): string {
  return ACHIEVEMENT_LABELS[id] ?? id
}

function ProductHub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: ProductProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getProductCompletedCount(progress)
  const stars = getProductTotalStars(progress)
  const next = getProductNextLevel(progress)
  const achievements = progress.games['product-pulse']?.achievements ?? []
  const firstLevel = productLevels[0]

  return (
    <div className="app-shell pp-shell">
      <header className="topbar">
        <a className="brand" href={GAME_HASH} aria-label="Product Pulse — на карту спринтов">
          <span className="brand-mark">PP</span>
          <span>
            <b>Product Pulse</b>
            <small>SkillForge · product literacy</small>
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
        <section className="hub-hero pp-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 спринтов · 3 главы · один продукт</span>
            <h1>
              Продукт растёт
              <br />
              <em>не от фич. От ставок.</em>
            </h1>
            <p className="hero-lead">
              «Смена» — сервис для кофеен. Проведи его от первых интервью до совета
              директоров: работа клиента, MVP, A/B, unit economics и защита стратегии.
              Каждое решение меняет пульс продукта.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {completed === PRODUCT_TOTAL_LEVELS
                  ? 'Переиграть финал'
                  : completed > 0
                    ? 'Продолжить'
                    : 'Начать с интервью'}
                <ArrowIcon />
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => {
                  const target = document.getElementById('pp-how')
                  scrollWithMotionPreference(target)
                }}
              >
                Как играть
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <strong>{completed}/{PRODUCT_TOTAL_LEVELS}</strong>
                <span>спринтов закрыто</span>
              </div>
              <div>
                <strong>{stars}/{PRODUCT_TOTAL_LEVELS * 3}</strong>
                <span>звёзд собрано</span>
              </div>
              <div>
                <strong>{achievements.length}</strong>
                <span>{plural(achievements.length, ['достижение', 'достижения', 'достижений'])}</span>
              </div>
            </div>
          </div>
          <aside className="hero-case pp-hero-case">
            <span className="mono">Стартовый пульс «Смены»</span>
            <h2>Доказательств мало. Время ещё есть.</h2>
            <div className="pp-hero-pulse">
              <div>
                <span>MRR</span>
                <strong>{formatValue('revenue', firstLevel.baseline.revenue)}</strong>
              </div>
              <div>
                <span>Доказательства</span>
                <strong>{formatValue('evidence', firstLevel.baseline.evidence)}</strong>
              </div>
              <div>
                <span>Доверие</span>
                <strong>{formatValue('trust', firstLevel.baseline.trust)}</strong>
              </div>
            </div>
            <p>
              Значения — часть вымышленной модели игры. Они меняются только от твоих
              решений.
            </p>
            <div className="pp-hero-rule">
              <span>Правило спринта</span>
              <strong>Метрика → гипотеза → доказательство</strong>
            </div>
          </aside>
        </section>

        <section className="section" id="pp-progress">
          <div className="section-head">
            <span className="section-label">Спринт №003</span>
            <div>
              <h2>Карта продукта</h2>
              <p>
                Три главы по четыре уровня. В финале — совет директоров: выбрать стратегию
                и защитить её метрикой, ценой и проверкой.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / PRODUCT_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {productChapters.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getProductChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getProductChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {productLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <ProductLevelCard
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

        <section className="section section-how" id="pp-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>3–4 решения за спринт</h2>
              <p>Никаких лекций до выбора. Сначала пульс, потом ставка, потом последствия.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Читай пульс</h3>
              <p>
                MRR, активация, retention, CAC, LTV, мощность и доверие. Смотри, где продукт
                уже трещит, а где есть запас.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Выбирай ставку</h3>
              <p>
                Три-четыре решения, в каждом по три варианта. Быстрый рост часто стоит
                удержания, мощности или доверия.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Смотри последствия</h3>
              <p>
                Модель пересчитывает метрики после каждого выбора. Три звезды — за результат
                без провала критических порогов.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Пульс хранится локально</h2>
              <p>
                Никаких аккаунтов и серверов. Экспортируй JSON, чтобы перенести прогресс,
                или импортируй чужой файл и продолжить с лучшего результата.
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
        <span>Product Pulse · SkillForge</span>
        <span>12 уровней · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function DecisionBody({
  level,
  decision,
  index,
  selectedId,
  onSelect,
  onConfirm,
}: {
  level: ProductLevel
  decision: Decision
  index: number
  selectedId: string
  onSelect: (id: string) => void
  onConfirm: () => void
}) {
  return (
    <>
      <div className="panel-label">
        <span className="mono">
          Решение {index + 1} / {level.decisions.length}
        </span>
        <span className="mono">Глава {level.chapter}</span>
      </div>
      <h2 className="pp-decision-title">{decision.title}</h2>
      <p className="pp-question">{decision.prompt}</p>
      <p className="pp-decision-context">{decision.context}</p>
      <div className="pp-option-list" role="group" aria-label={decision.prompt}>
        {decision.options.map((option) => {
          const active = selectedId === option.id
          return (
            <button
              type="button"
              key={option.id}
              className={`pp-option ${active ? 'is-selected' : ''}`}
              onClick={() => onSelect(option.id)}
              aria-pressed={active}
            >
              <span className="pp-option-marker" aria-hidden="true" />
              <span className="pp-option-copy">
                <b>{option.label}</b>
                <small>{option.detail}</small>
              </span>
            </button>
          )
        })}
      </div>
      <div className="pp-decision-foot">
        <p>Выбор фиксируется после подтверждения. Передумать можно на следующей попытке.</p>
        <button
          type="button"
          className="button button-primary"
          onClick={onConfirm}
          disabled={!selectedId}
        >
          Принять решение <ArrowIcon />
        </button>
      </div>
    </>
  )
}

function ConsequenceBody({
  trace,
  isLast,
  isBoss,
  onNext,
}: {
  trace: DecisionTrace
  isLast: boolean
  isBoss: boolean
  onNext: () => void
}) {
  const changes = METRIC_KEYS.filter((key) => trace.before[key] !== trace.after[key]).map(
    (key) => {
      const delta = trace.after[key] - trace.before[key]
      return {
        key,
        label: METRIC_META[key].label,
        value: formatDelta(key, delta),
        tone: metricTone(key, delta),
      }
    },
  )

  return (
    <>
      <div className="panel-label">
        <span className="mono">Последствие</span>
        <span className="mono">модель пересчитана</span>
      </div>
      <h2 className="pp-decision-title">Что произошло</h2>
      <p className="pp-chosen">
        Ты выбрал: <b>{trace.optionLabel}</b>
      </p>
      <p className="pp-consequence-text">{trace.consequence}</p>
      <p className="pp-evidence">
        <span className="mono">Сигнал</span>
        {trace.evidence}
      </p>
      <div className="pp-tags" aria-label="Тип ставки">
        {trace.tags.map((tag) => (
          <span key={tag}>{TAG_LABELS[tag] ?? tag}</span>
        ))}
      </div>
      <div className="pp-deltas" aria-label="Изменения метрик">
        {changes.length === 0 && (
          <p className="pp-dash-note">Метрики не изменились: значения уже на границе.</p>
        )}
        {changes.map((change) => (
          <div className={`pp-delta pp-tone-${change.tone}`} key={change.key}>
            <span>{change.label}</span>
            <strong>{change.value}</strong>
            <small>{change.tone === 'good' ? 'лучше' : 'хуже'}</small>
          </div>
        ))}
      </div>
      <div className="pp-decision-foot">
        <p>
          {isLast
            ? isBoss
              ? 'Метрики зафиксированы. Теперь защити стратегию перед советом.'
              : 'Метрики зафиксированы. Пора разобрать спринт.'
            : 'Метрики обновились. Следующее решение зависит от нового пульса.'}
        </p>
        <button type="button" className="button button-primary" onClick={onNext}>
          {isLast ? (isBoss ? 'К защите' : 'К результату') : 'Следующее решение'} <ArrowIcon />
        </button>
      </div>
    </>
  )
}

function RationaleBody({
  boss,
  value,
  onChange,
  onSubmit,
}: {
  boss: NonNullable<ProductLevel['boss']>
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
}) {
  const length = value.trim().length
  const minLength = Math.max(boss.minLength, MIN_RATIONALE_LENGTH)
  const canSubmit = length >= minLength

  return (
    <>
      <div className="panel-label">
        <span className="mono">Совет директоров</span>
        <span className="mono">финальная защита</span>
      </div>
      <h2 className="pp-decision-title">{boss.prompt}</h2>
      <p className="pp-decision-context">{boss.context}</p>
      <div className="pp-rubric">
        <h3>Рубрика защиты</h3>
        <ol>
          {boss.rubric.map((criterion) => (
            <li key={criterion.id}>
              <b>{criterion.label}</b>
              <span>{criterion.hint}</span>
            </li>
          ))}
        </ol>
      </div>
      <label className="pp-rationale-label" htmlFor="pp-rationale">
        Короткое обоснование
      </label>
      <textarea
        id="pp-rationale"
        className="pp-rationale-input"
        rows={5}
        maxLength={600}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby="pp-rationale-help pp-rationale-count"
        placeholder="Метрика, от чего отказываешься, когда и как проверишь."
      />
      <p className="pp-rationale-help" id="pp-rationale-help">
        Три предложения: метрика → цена решения → проверка через срок.
      </p>
      <p
        className={`pp-rationale-count ${canSubmit ? 'is-ready' : ''}`}
        id="pp-rationale-count"
      >
        {length} / {minLength} символов минимум
      </p>
      <div className="pp-decision-foot">
        <p>Совет оценивает не уверенность, а проверяемость.</p>
        <button type="button" className="button button-primary" onClick={onSubmit} disabled={!canSubmit}>
          Защитить стратегию <ArrowIcon />
        </button>
      </div>
    </>
  )
}

function formatOutcomeValue(check: OutcomeResult, value: number): string {
  return check.metric === 'ratio' ? formatRatioValue(value) : formatValue(check.metric, value)
}

function OutcomeList({ outcomes }: { outcomes: OutcomeResult[] }) {
  return (
    <ul className="pp-outcomes">
      {outcomes.map((outcome) => (
        <li className={outcome.passed ? 'is-pass' : 'is-fail'} key={outcome.id}>
          <span className="pp-outcome-icon">
            {outcome.passed ? <CheckIcon /> : <AlertIcon />}
          </span>
          <span className="pp-outcome-copy">
            <b>{outcome.label}</b>
            <small>
              {formatOutcomeValue(outcome, outcome.actual)} {outcome.op === 'gte' ? '≥' : '≤'}{' '}
              {formatOutcomeValue(outcome, outcome.value)}
              {outcome.critical ? ' · критично' : ''}
            </small>
          </span>
          <span className="pp-outcome-state">{outcome.passed ? 'пройдено' : 'не пройдено'}</span>
        </li>
      ))}
    </ul>
  )
}

function RationaleReview({ rationale }: { rationale: NonNullable<LevelResult['rationale']> }) {
  return (
    <section className="pp-rationale-review" aria-label="Разбор защиты">
      <div className="pp-result-subhead">
        <h3>Защита перед советом</h3>
        <span className="mono">
          {rationale.points} / {rationale.maxPoints}
        </span>
      </div>
      <p className="pp-rationale-quote">«{rationale.text}»</p>
      <ul className="pp-rubric-result">
        {rationale.criteria.map((criterion) => (
          <li className={criterion.passed ? 'is-pass' : 'is-fail'} key={criterion.id}>
            <span className="pp-outcome-icon">
              {criterion.passed ? <CheckIcon /> : <AlertIcon />}
            </span>
            <span>
              <b>{criterion.label}</b>
              <small>{criterion.passed ? 'есть в обосновании' : criterion.hint}</small>
            </span>
          </li>
        ))}
      </ul>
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
  level: ProductLevel
  result: LevelResult
  nextUnlocked: boolean
  onRetry: () => void
  onBack: () => void
  onNext: () => void
}) {
  const isLast = level.id === PRODUCT_TOTAL_LEVELS
  const canGoNext = result.passed && !isLast && nextUnlocked

  return (
    <>
      <div className="result-top">
        <div>
          <span className="mono">
            {result.passed ? 'Спринт принят' : 'Спринт не принят'} · глава {level.chapter}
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
            ? `${result.stars} из 3 звёзд · ${result.traces.length} ${plural(
                result.traces.length,
                ['решение', 'решения', 'решений'],
              )}`
            : 'нужно переиграть, чтобы открыть следующий уровень'}
        </span>
      </div>
      <p className="pp-verdict">{result.verdict}</p>
      {result.criticalFailures.length > 0 && (
        <p className="pp-critical-note">
          Критические пороги: {result.criticalFailures.join('; ')}.
        </p>
      )}
      {result.rationale && result.rationale.points < 4 && (
        <p className="pp-critical-note">
          Защита набрала {result.rationale.points} / {result.rationale.maxPoints}. Для трёх
          звёзд нужны минимум две части рубрики: метрика, цена решения, проверка.
        </p>
      )}

      <div className="pp-result-subhead">
        <h3>Пороговые проверки</h3>
        <span className="mono">
          {result.outcomePoints} / {result.maxOutcomePoints} вес
        </span>
      </div>
      <OutcomeList outcomes={result.outcomes} />

      {result.rationale && <RationaleReview rationale={result.rationale} />}

      <div className="pp-result-subhead">
        <h3>Твои решения</h3>
        <span className="mono">
          {result.qualityPoints} / {result.maxQualityPoints} качество
        </span>
      </div>
      <ol className="pp-log">
        {result.traces.map((trace) => (
          <li key={trace.decisionId} className={`pp-log-item pp-quality-${trace.quality}`}>
            <span className="mono">{trace.decisionTitle}</span>
            <b>{trace.optionLabel}</b>
            <small>{qualityLabel(trace.quality)}</small>
          </li>
        ))}
      </ol>

      <p className="result-debrief">{level.debrief}</p>

      <div className="result-actions">
        {result.passed ? (
          <>
            {!isLast && (
              <button
                type="button"
                className="button button-primary"
                onClick={onNext}
                disabled={!canGoNext}
              >
                Следующий уровень <ArrowIcon />
              </button>
            )}
            <button type="button" className="button button-secondary" onClick={onBack}>
              К карте
            </button>
            <button type="button" className="button button-quiet pp-quiet-retry" onClick={onRetry}>
              Пройти заново
            </button>
          </>
        ) : (
          <>
            <button type="button" className="button button-primary" onClick={onRetry}>
              Пройти заново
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

function ProductLevelScreen({
  level,
  progress,
  onBack,
  onComplete,
  onNext,
}: {
  level: ProductLevel
  progress: ProductProgress
  onBack: () => void
  onComplete: (levelId: number, stars: 0 | 1 | 2 | 3, score: number) => void
  onNext: (id: number) => void
}) {
  const [phase, setPhase] = useState<Phase>('brief')
  const [step, setStep] = useState(0)
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [pending, setPending] = useState('')
  const [metrics, setMetrics] = useState<ProductMetrics>(() => ({ ...level.baseline }))
  const [previousMetrics, setPreviousMetrics] = useState<ProductMetrics | null>(null)
  const [trace, setTrace] = useState<DecisionTrace | null>(null)
  const [rationale, setRationale] = useState('')
  const [result, setResult] = useState<LevelResult | null>(null)
  const [attempts, setAttempts] = useState(0)
  const recorded = useRef(false)
  const started = useRef(false)
  const panelRef = useRef<HTMLElement>(null)
  const briefRef = useRef<HTMLElement>(null)
  const stored = getProductLevelProgress(progress, level.id)
  const nextLevelId = Math.min(level.id + 1, PRODUCT_TOTAL_LEVELS)
  const nextUnlocked = isProductLevelUnlocked(progress, nextLevelId)
  const decision = level.decisions[step]
  const isLastDecision = step === level.decisions.length - 1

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
  }, [phase, step])

  function start() {
    started.current = true
    setPhase('decide')
  }

  function selectOption(optionId: string) {
    setPending(optionId)
  }

  function confirmChoice() {
    if (!decision) return
    const option = decision.options.find((item) => item.id === pending)
    if (!option) return
    const before = metrics
    const after = applyEffects(before, option.effects)
    setPicks((current) => ({ ...current, [decision.id]: option.id }))
    setMetrics(after)
    setPreviousMetrics(before)
    setTrace({
      decisionId: decision.id,
      decisionTitle: decision.title,
      optionId: option.id,
      optionLabel: option.label,
      quality: option.quality,
      tags: [...option.tags],
      consequence: option.consequence,
      evidence: option.evidence,
      before,
      after,
    })
    setPending('')
    setPhase('consequence')
  }

  function finish(rationaleText: string) {
    const nextResult = simulateLevel(level, picks, rationaleText)
    setResult(nextResult)
    setAttempts((current) => current + 1)
    setPhase('result')
    if (nextResult.passed && !recorded.current) {
      recorded.current = true
      onComplete(level.id, nextResult.stars, nextResult.score)
    }
  }

  function nextStep() {
    if (!isLastDecision) {
      setStep((current) => current + 1)
      setPending('')
      setTrace(null)
      setPreviousMetrics(null)
      setPhase('decide')
      return
    }
    if (level.boss) {
      setPhase('rationale')
      return
    }
    finish('')
  }

  function retry() {
    setPhase('brief')
    setStep(0)
    setPicks({})
    setPending('')
    setMetrics({ ...level.baseline })
    setPreviousMetrics(null)
    setTrace(null)
    setRationale('')
    setResult(null)
    recorded.current = false
  }

  const statusLabel = result
    ? result.passed
      ? 'Принято'
      : 'Разбор'
    : stored.status === 'completed'
      ? 'Закрыто'
      : 'В работе'

  return (
    <div className="app-shell game-shell pp-shell">
      <header className="topbar">
        <button
          type="button"
          className="back-link"
          onClick={onBack}
          aria-label="Вернуться к карте продукта"
        >
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">
            Уровень {String(level.id).padStart(2, '0')} / {PRODUCT_TOTAL_LEVELS}
          </span>
          <span className="top-sep" aria-hidden="true">
            ·
          </span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className="move-counter">
            Решения: {Object.keys(picks).length}/{level.decisions.length}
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
          <div className="case-status">
            <span className="mono">Статус спринта</span>
            <strong>{statusLabel}</strong>
            <span>
              {stored.status === 'completed'
                ? `лучший: ${stored.stars}★ · ${stored.bestScore}/100`
                : attempts > 0
                  ? `попыток: ${attempts}`
                  : 'первый заход'}
            </span>
          </div>
        </section>

        <div className="game-layout">
          <div className="game-main">
            {phase !== 'brief' && (
              <PulseDashboard metrics={metrics} previous={previousMetrics} />
            )}

            {phase === 'brief' && (
              <>
                <section className="panel pp-brief" ref={briefRef} tabIndex={-1}>
                  <div className="panel-label">
                    <span className="mono">Событие</span>
                    <span className="mono">{level.event.source}</span>
                  </div>
                  <h2 className="pp-event-title">{level.event.title}</h2>
                  <p className="pp-event-text">{level.event.detail}</p>
                  <p className="brief-text">{level.brief}</p>
                  <div className="pp-hypothesis">
                    <span className="mono">Гипотеза спринта</span>
                    <p>{level.hypothesis}</p>
                  </div>
                </section>
                <PulseDashboard metrics={metrics} previous={previousMetrics} />
                <section className="panel start-panel">
                  <div>
                    <span className="mono">Твой ход</span>
                    <h2>Начни спринт</h2>
                    <p>
                      {level.decisions.length}{' '}
                      {plural(level.decisions.length, ['решение', 'решения', 'решений'])}. После
                      каждого модель пересчитает метрики и покажет цену выбора. Пороги видны в
                      конце.
                    </p>
                  </div>
                  <button type="button" className="button button-primary" onClick={start}>
                    Открыть решение <ArrowIcon />
                  </button>
                </section>
              </>
            )}

            {phase === 'decide' && decision && (
              <section className="panel pp-decision" ref={panelRef} tabIndex={-1}>
                <DecisionBody
                  level={level}
                  decision={decision}
                  index={step}
                  selectedId={pending}
                  onSelect={selectOption}
                  onConfirm={confirmChoice}
                />
              </section>
            )}

            {phase === 'consequence' && trace && (
              <section className="panel pp-consequence" ref={panelRef} tabIndex={-1}>
                <ConsequenceBody
                  trace={trace}
                  isLast={isLastDecision}
                  isBoss={Boolean(level.boss)}
                  onNext={nextStep}
                />
              </section>
            )}

            {phase === 'rationale' && level.boss && (
              <section className="panel pp-rationale-panel" ref={panelRef} tabIndex={-1}>
                <RationaleBody
                  boss={level.boss}
                  value={rationale}
                  onChange={setRationale}
                  onSubmit={() => finish(rationale)}
                />
              </section>
            )}

            {phase === 'result' && result && (
              <section
                className={`panel result-panel pp-result ${result.passed ? 'is-correct' : 'is-wrong'}`}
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
            <section className="aside-card">
              <span className="mono">Ставка спринта</span>
              <h2>{level.hypothesis}</h2>
              <p className="aside-objective">{level.objective}</p>
              <div className="aside-progress">
                <div className="aside-progress-label">
                  <span>Решения</span>
                  <strong>
                    {Object.keys(picks).length}/{level.decisions.length}
                  </strong>
                </div>
                <div className="aside-meter" aria-hidden="true">
                  <span
                    style={{
                      width: `${(Object.keys(picks).length / level.decisions.length) * 100}%`,
                    }}
                  />
                </div>
              </div>
              <p className="aside-note">
                {phase === 'result'
                  ? 'Спринт разобран. Можно переиграть без потери лучшего результата.'
                  : 'Выбор фиксируется после подтверждения. Метрики пересчитываются сразу.'}
              </p>
            </section>

            <section className="aside-card">
              <span className="mono">Бэклог</span>
              <h2>Что просят</h2>
              <ul className="pp-backlog">
                {level.backlog.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="aside-note">Не всё из этого — приоритет. Ставка важнее списка.</p>
            </section>

            <section className="aside-card aside-quote">
              <span className="mono">Правило главы</span>
              <p>«{CHAPTER_QUOTES[level.chapter]}»</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Product Pulse · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

export default function GameApp() {
  const [progress, setProgress] = useState<ProductProgress>(() => loadProductProgress())
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [candidate, setCandidate] = useState<ProductProgress | null>(null)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const triggerFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    saveProductProgress(progress)
  }, [progress])

  useEffect(() => {
    document.title = 'Product Pulse — SkillForge'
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
        ? productLevels.find((level) => level.id === route.level) ?? null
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
    if (!isProductLevelUnlocked(progress, levelId)) return
    window.location.hash = `${GAME_HASH}/play/${levelId}`
  }

  function goHub() {
    window.location.hash = GAME_HASH
  }

  function complete(levelId: number, stars: 0 | 1 | 2 | 3, score: number) {
    setProgress((current) => recordProductCompletion(current, levelId, stars, score))
  }

  function exportProgress() {
    const blob = new Blob([serializeProductProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-product-pulse-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function openImport() {
    triggerFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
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
      setCandidate(parseProductProgress(text))
      setError('')
    } catch (cause) {
      setCandidate(null)
      setError(cause instanceof Error ? cause.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) =>
      mode === 'replace' ? candidate : mergeProductProgress(current, candidate),
    )
    setCandidate(null)
    setError('')
  }

  function reset() {
    if (window.confirm('Сбросить прогресс Product Pulse? Это действие нельзя отменить.')) {
      setProgress(resetProductProgress())
    }
  }

  const importLevels = candidate
    ? Object.values(candidate.games['product-pulse'].levels).filter(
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
        aria-label="Импорт файла прогресса Product Pulse"
        tabIndex={-1}
      />

      {activeLevel && isProductLevelUnlocked(progress, activeLevel.id) ? (
        <ProductLevelScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={goHub}
          onComplete={complete}
          onNext={play}
        />
      ) : (
        <ProductHub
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
            aria-labelledby="pp-import-title"
            aria-describedby="pp-import-copy"
            ref={dialogRef}
          >
            <span className="mono">Импорт прогресса</span>
            <h2 id="pp-import-title">{error ? 'Файл не подошёл' : 'Проверь перед импортом'}</h2>
            {error ? (
              <>
                <p className="modal-error" id="pp-import-copy">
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
                <p className="modal-copy" id="pp-import-copy">
                  Найдено {importLevels.length}{' '}
                  {plural(importLevels.length, ['уровень', 'уровня', 'уровней'])} и {importStars}{' '}
                  {plural(importStars, ['звезда', 'звезды', 'звёзд'])}. Можно слить с текущим
                  прогрессом или заменить его.
                </p>
                <div className="import-summary">
                  {productLevels.slice(0, 4).map((level) => {
                    const imported = candidate.games['product-pulse'].levels[String(level.id)]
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

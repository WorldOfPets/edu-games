import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, RefObject } from 'react'
import type {
  Choice,
  Decision,
  DecisionOption,
  Level,
  LevelIncident,
  LevelResult,
  LegacyProgress,
  MetricKey,
  Simulation,
  SystemId,
} from './types'
import {
  LEGACY_CHAPTERS,
  LEGACY_TOTAL_LEVELS,
  legacyLevels,
} from './levels'
import {
  QUALITY_LABEL,
  effectParts,
  evaluateLevel,
  isLevelComplete,
  optionForChoice,
  simulateLevel,
} from './engine'
import {
  LM_ACHIEVEMENT_LABELS,
  getLegacyChapterCompleted,
  getLegacyChapterStars,
  getLegacyCompletedCount,
  getLegacyLevelProgress,
  getLegacyNextLevel,
  getLegacyTotalStars,
  isLegacyLevelUnlocked,
  loadLegacyProgress,
  mergeLegacyProgress,
  parseLegacyProgress,
  recordLegacyAttempt,
  resetLegacyProgress,
  saveLegacyProgress,
  serializeLegacyProgress,
} from './progress'
import './styles.css'

type Route = { name: 'hub' } | { name: 'play'; level: number }

const HUB_HASH = '#/games/legacy-maze'
const SHORT_METRIC: Record<MetricKey, string> = {
  risk: 'риск',
  downtime: 'простой',
  cost: 'бюджет',
  compliance: 'соответствие',
  load: 'нагрузка',
}
const KIND_LABEL: Record<Decision['kind'], string> = {
  wave: 'Порядок волн',
  inventory: 'Инвентаризация',
  dependency: 'Зависимости',
  risk: 'Риск',
  budget: 'Бюджет',
  pilot: 'Пилот',
  data: 'Данные',
  integration: 'Интеграции',
  training: 'Люди',
  privacy: '152-ФЗ',
  registry: '187-ФЗ',
  rollback: 'Откат',
  commission: 'Госкомиссия',
}
const STATUS_LABEL: Record<Level['systems'][number]['status'], string> = {
  legacy: 'legacy-контур',
  migrating: 'в миграции',
  migrated: 'мигрирована',
  blocked: 'заблокирована',
}

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/legacy-maze\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= LEGACY_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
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

function formatHours(value: number): string {
  return `${value} ч`
}

function scrollToNode(node: HTMLElement | null): void {
  if (!node) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  node.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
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

function CheckIcon({ danger = false }: { danger?: boolean }) {
  return danger ? (
    <svg className="lm-alert-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  ) : (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function playableLevel(route: Route): Level | null {
  if (route.name !== 'play') return null
  return legacyLevels.find((level) => level.id === route.level) ?? null
}

function LevelCard({
  level,
  progress,
  onPlay,
}: {
  level: Level
  progress: LegacyProgress
  onPlay: (id: number) => void
}) {
  const state = getLegacyLevelProgress(progress, level.id)
  const unlocked = isLegacyLevelUnlocked(progress, level.id)

  return (
    <button
      type="button"
      className={`level-card lm-level-card ${state.status === 'completed' ? 'is-completed' : ''} ${
        !unlocked ? 'is-locked' : ''
      } ${level.boss ? 'lm-boss-card' : ''}`}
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
      <span className="lm-level-sub">
        {level.subtitle}
        {level.boss ? ' · босс' : ''}
        {state.status === 'completed' ? ` · ${state.bestScore}/100` : ''}
      </span>
      <span className="visually-hidden">
        {state.status === 'completed'
          ? `Лучший счёт ${state.bestScore} из 100.`
          : unlocked
            ? 'Уровень доступен.'
            : 'Уровень заблокирован.'}
      </span>
    </button>
  )
}

function ChainPreview() {
  return (
    <div className="lm-chain-wrap">
      <div
        className="lm-chain"
        role="img"
        aria-label="«Орион» — мастер-система. От неё зависят «Склад-84» и «Компас». «Склад-84» отдаёт остатки в «Компас»."
      >
        <span>
          <b>«Орион»</b>
          <small>ERP · НСИ</small>
        </span>
        <i aria-hidden="true">→</i>
        <span>
          <b>«Склад-84»</b>
          <small>WMS · RFID</small>
        </span>
        <i aria-hidden="true">→</i>
        <span>
          <b>«Компас»</b>
          <small>EDI · API</small>
        </span>
      </div>
      <p>НСИ и цены идут из «Ориона» в оба контура. Остатки — из склада в EDI.</p>
    </div>
  )
}

function Hub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
  importButtonRef,
}: {
  progress: LegacyProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
  importButtonRef: RefObject<HTMLButtonElement | null>
}) {
  const completed = getLegacyCompletedCount(progress)
  const stars = getLegacyTotalStars(progress)
  const next = getLegacyNextLevel(progress)
  const achievements = progress.games['legacy-maze'].achievements
  const allDone = completed === LEGACY_TOTAL_LEVELS

  return (
    <div className="app-shell lm-shell">
      <button
        type="button"
        className="lm-skip"
        onClick={() => {
          const main = document.getElementById('lm-main')
          main?.focus()
          scrollToNode(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <a className="brand" href={HUB_HASH}>
          <span className="brand-mark" aria-hidden="true">LM</span>
          <span>
            <b>Legacy Maze</b>
            <small>SkillForge · миграция и соответствие</small>
          </span>
        </a>
        <div className="topbar-actions">
          <a className="button button-quiet lm-root-link" href="#/">
            SkillForge
          </a>
          <button
            ref={importButtonRef}
            type="button"
            className="button button-quiet"
            onClick={onImport}
          >
            Импорт
          </button>
          <button type="button" className="button button-quiet" onClick={onExport}>
            Экспорт
          </button>
        </div>
      </header>

      <main id="lm-main" tabIndex={-1}>
        <section className="hub-hero lm-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 уровней · 3 главы · 3 legacy-системы</span>
            <h1>
              Выведи компанию
              <br />
              <em>из лабиринта.</em>
            </h1>
            <p className="hero-lead">
              АО «Северный контур» переводит ERP, склад и EDI с иностранного стека на
              российский. Выбирай волны, целевые продукты и цену простоя. Каждое решение
              меняет риск, бюджет, сроки и соответствие — без права на слепую волну.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {allDone ? 'Переиграть босса' : completed > 0 ? 'Продолжить миграцию' : 'Начать аудит'}
                <ArrowIcon />
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => {
                  const target = document.getElementById('lm-how')
                  target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
              >
                Как играть
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <strong>{completed}/12</strong>
                <span>уровней пройдено</span>
              </div>
              <div>
                <strong>{stars}/36</strong>
                <span>звёзд собрано</span>
              </div>
              <div>
                <strong>{achievements.length}</strong>
                <span>{plural(achievements.length, ['достижение', 'достижения', 'достижений'])}</span>
              </div>
            </div>
          </div>
          <aside className="hero-case lm-hero-case">
            <span className="mono">АО «Северный контур» · 1 140 человек</span>
            <h2>Три системы. Один контур. Ноль права на слепую волну.</h2>
            <p>
              «Орион» держит НСИ и финансы, «Склад-84» — 14 складов, «Компас» — 38%
              выручки через EDI. Если разрезать связи не в том порядке, встанет не отчёт,
              а отгрузка.
            </p>
            <ChainPreview />
            <p className="lm-stack-note">
              Целевой стек: 1С:ERP, 1С:WMS, 1С:Шина, Postgres Pro, Astra Linux SE,
              Yandex Cloud, GigaChat.
            </p>
            <ul className="case-list">
              <li>Собери карту зависимостей до бюджета.</li>
              <li>Выбери волны и целевой стек.</li>
              <li>Пройди 152-ФЗ, 187-ФЗ и госкомиссию.</li>
            </ul>
          </aside>
        </section>

        <section className="section" id="lm-progress">
          <div className="section-head">
            <span className="section-label">Контур №005</span>
            <div>
              <h2>Карта миграции</h2>
              <p>
                От инвентаризации до финального переключения. Главы добавляют данные,
                интеграции, людей и требования регуляторов. Финальный уровень — защита
                плана перед госкомиссией.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / LEGACY_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {LEGACY_CHAPTERS.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id} · {chapter.range}</span>
                    <h3>{chapter.title}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getLegacyChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getLegacyChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {legacyLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <LevelCard key={level.id} level={level} progress={progress} onPlay={onPlay} />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="lm-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как не развалить контур</h2>
              <p>Один экран — одна волна. Каждая карточка решения показывает цену выбора.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Читай карту</h3>
              <p>
                Три системы и стрелки зависимостей. Если потребитель переезжает раньше
                источника, карта сразу покажет конфликт.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Выбирай волну</h3>
              <p>
                У каждого варианта — пять последствий: риск, простой, бюджет, соответствие
                и нагрузка команды. Дешёвый ход не бывает бесплатным.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Разбирай исход</h3>
              <p>
                После запуска видно, что именно сработало: проверка, нарушенная
                зависимость или перерасход. Одна звезда открывает следующий уровень.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Прогресс хранится в браузере</h2>
              <p>
                Без аккаунтов и серверов. Экспортируй JSON и перенеси результат на другое
                устройство. При импорте можно слить лучшие звёзды или заменить прогресс.
                Компания и цифры вымышлены; названия продуктов даны как ориентиры, а не
                как рекомендация.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span key={achievement} className="achievement">
                      {LM_ACHIEVEMENT_LABELS[achievement] ?? achievement}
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
        <span>
          Legacy Maze · <a className="lm-footer-link" href="#/">SkillForge</a>
        </span>
        <span>12 уровней · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function dependencyPath(dep: Level['dependencies'][number]): {
  d: string
  labelX: number
  labelY: number
} {
  if (dep.before === 'orion' && dep.after === 'sklad') {
    return { d: 'M200 64 H 300', labelX: 250, labelY: 100 }
  }
  if (dep.before === 'sklad' && dep.after === 'compass') {
    return { d: 'M460 64 H 560', labelX: 510, labelY: 100 }
  }
  return { d: 'M120 46 C 120 8, 640 8, 640 46', labelX: 380, labelY: 16 }
}

function MigrationMap({
  level,
  wave,
  breaches,
}: {
  level: Level
  wave: DecisionOption | undefined
  breaches: Level['dependencies']
}) {
  const order = new Map((wave?.sequence ?? []).map((id, index) => [id, index + 1]))
  const systemName = (id: SystemId) =>
    level.systems.find((system) => system.id === id)?.name ?? id
  const breachedSystems = new Set<SystemId>(
    breaches.flatMap((dependency) => [dependency.before, dependency.after]),
  )

  return (
    <section className="panel lm-map-panel" aria-labelledby="lm-map-title">
      <div className="panel-label">
        <span className="mono">Карта контура</span>
        <span className="mono">
          3 системы · {level.dependencies.length}{' '}
          {plural(level.dependencies.length, ['зависимость', 'зависимости', 'зависимостей'])}
        </span>
      </div>
      <h2 className="lm-map-title" id="lm-map-title">
        Кто от кого зависит
      </h2>
      <p className="lm-map-lead">
        Стрелка идёт от источника данных к потребителю. Волна показывает выбранный
        порядок; конфликт подсвечивается красным до запуска.
      </p>

      <div className="lm-map-graph" aria-hidden="true">
        <svg viewBox="0 0 760 108" className="lm-graph" focusable="false">
          <defs>
            <marker
              id="lm-arrow"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0 0 L8 4 L0 8 z" className="lm-marker" />
            </marker>
            <marker
              id="lm-arrow-breach"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0 0 L8 4 L0 8 z" className="lm-marker is-breach" />
            </marker>
          </defs>
          <rect x="45" y="46" width="150" height="36" rx="8" className="lm-graph-node" />
          <rect x="305" y="46" width="150" height="36" rx="8" className="lm-graph-node" />
          <rect x="565" y="46" width="150" height="36" rx="8" className="lm-graph-node" />
          <text x="120" y="68" textAnchor="middle" className="lm-graph-text">ОРИОН</text>
          <text x="380" y="68" textAnchor="middle" className="lm-graph-text">СКЛАД-84</text>
          <text x="640" y="68" textAnchor="middle" className="lm-graph-text">КОМПАС</text>
          {level.dependencies.map((dependency) => {
            const path = dependencyPath(dependency)
            const breached = breaches.some(
              (item) => item.before === dependency.before && item.after === dependency.after,
            )
            return (
              <g key={`${dependency.before}-${dependency.after}`}>
                <path
                  d={path.d}
                  className={`lm-graph-edge ${breached ? 'is-breach' : ''}`}
                  markerEnd={breached ? 'url(#lm-arrow-breach)' : 'url(#lm-arrow)'}
                />
                <text
                  x={path.labelX}
                  y={path.labelY}
                  textAnchor="middle"
                  className={`lm-graph-label ${breached ? 'is-breach' : ''}`}
                >
                  {dependency.label}
                </text>
              </g>
            )
          })}
        </svg>
      </div>

      <div className="lm-systems">
        {level.systems.map((system) => {
          const waveNumber = order.get(system.id)
          const breached = breachedSystems.has(system.id)
          return (
            <article
              key={system.id}
              className={`lm-system is-${system.status} ${breached ? 'is-breach' : ''} ${
                waveNumber ? 'is-in-wave' : ''
              }`}
            >
              <div className="lm-system-top">
                <span className="mono">{STATUS_LABEL[system.status]}</span>
                {waveNumber ? (
                  <span className="lm-order-badge">волна {waveNumber}</span>
                ) : (
                  <span className="lm-system-risk-icon" aria-hidden="true">●</span>
                )}
              </div>
              <h3>{system.name}</h3>
              <p className="lm-system-role">{system.role}</p>
              <dl className="lm-system-spec">
                <div>
                  <dt>Сейчас</dt>
                  <dd>{system.stack}</dd>
                </div>
                <div>
                  <dt>Цель</dt>
                  <dd>{system.target}</dd>
                </div>
              </dl>
              <p className="lm-system-risk">Уязвимость: {system.risk}</p>
              {breached && (
                <p className="lm-system-alert">
                  <CheckIcon danger /> Конфликт зависимости
                </p>
              )}
            </article>
          )
        })}
      </div>

      <ul className="lm-deps">
        {level.dependencies.map((dependency) => {
          const breached = breaches.some(
            (item) => item.before === dependency.before && item.after === dependency.after,
          )
          return (
            <li key={`${dependency.before}-${dependency.after}`} className={breached ? 'is-breach' : ''}>
              <span className="mono">{breached ? 'конфликт' : 'связь'}</span>
              <span>
                {systemName(dependency.before)} → {systemName(dependency.after)}:{' '}
                {dependency.label}
              </span>
            </li>
          )
        })}
      </ul>

      {breaches.length > 0 && (
        <div className="lm-map-alert" role="status">
          <CheckIcon danger />
          <div>
            <strong>Зависимость нарушена</strong>
            <p>
              {breaches.map((breach) => breach.label).join('; ')}. Исправьте порядок волн
              или заложите компенсирующий контур — иначе конфликт проявится на cutover.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}

type Tone = 'good' | 'mid' | 'bad'

function riskTone(value: number, target: number): Tone {
  if (value <= target) return 'good'
  if (value <= target + 10) return 'mid'
  return 'bad'
}

function downtimeTone(value: number, window: number): Tone {
  if (value <= window) return 'good'
  if (value <= window * 1.25) return 'mid'
  return 'bad'
}

function costTone(value: number, budget: number): Tone {
  if (value <= budget) return 'good'
  if (value <= budget * 1.2) return 'mid'
  return 'bad'
}

function complianceTone(value: number, target: number): Tone {
  if (value >= target) return 'good'
  if (value >= target - 10) return 'mid'
  return 'bad'
}

function loadTone(value: number): Tone {
  if (value <= 60) return 'good'
  if (value <= 75) return 'mid'
  return 'bad'
}

function Meter({
  label,
  value,
  display,
  hint,
  max,
  marker,
  tone,
}: {
  label: string
  value: number
  display: string
  hint: string
  max: number
  marker?: number
  tone: Tone
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div className={`lm-meter lm-tone-${tone}`}>
      <div className="lm-meter-head">
        <span>{label}</span>
        <strong>{display}</strong>
      </div>
      <div
        className="lm-meter-track"
        role="progressbar"
        aria-label={`${label}: ${display}`}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(value, max)}
      >
        <span className="lm-meter-fill" style={{ width: `${pct}%` }} />
        {typeof marker === 'number' && (
          <span
            className="lm-meter-marker"
            style={{ left: `${Math.min(100, Math.max(0, marker))}%` }}
            aria-hidden="true"
          />
        )}
      </div>
      <p className="lm-meter-hint">{hint}</p>
    </div>
  )
}

function PlanMeters({ level, simulation }: { level: Level; simulation: Simulation }) {
  const metrics = simulation.metrics
  return (
    <div className="lm-meters">
      <Meter
        label="Миграционный риск"
        value={simulation.effectiveRisk}
        display={`${simulation.effectiveRisk}/100`}
        hint={`цель ≤ ${level.riskTarget} · нагрузка ${metrics.load}`}
        max={100}
        marker={level.riskTarget}
        tone={riskTone(simulation.effectiveRisk, level.riskTarget)}
      />
      <Meter
        label="Простой"
        value={metrics.downtime}
        display={formatHours(metrics.downtime)}
        hint={`окно ${formatHours(level.window)}`}
        max={Math.max(level.window * 1.5, metrics.downtime, 1)}
        tone={downtimeTone(metrics.downtime, level.window)}
      />
      <Meter
        label="Бюджет"
        value={metrics.cost}
        display={`${metrics.cost} млн ₽`}
        hint={`смета ${level.budget} млн ₽`}
        max={Math.max(level.budget * 1.3, metrics.cost, 1)}
        tone={costTone(metrics.cost, level.budget)}
      />
      <Meter
        label="Соответствие"
        value={metrics.compliance}
        display={`${metrics.compliance}/100`}
        hint={`цель ≥ ${level.complianceTarget}`}
        max={100}
        marker={level.complianceTarget}
        tone={complianceTone(metrics.compliance, level.complianceTarget)}
      />
      <Meter
        label="Нагрузка команды"
        value={metrics.load}
        display={`${metrics.load}/100`}
        hint="комфорт ≤ 60 · выше 65 риск растёт"
        max={100}
        marker={65}
        tone={loadTone(metrics.load)}
      />
    </div>
  )
}

function LiveSummary({ level, simulation }: { level: Level; simulation: Simulation }) {
  const metrics = simulation.metrics
  return (
    <div className="lm-live-summary" aria-label="Текущие метрики плана">
      <span className={`lm-live-item lm-live-${riskTone(simulation.effectiveRisk, level.riskTarget)}`}>
        <b>риск</b>
        <strong>{simulation.effectiveRisk}</strong>
        <small>цель {level.riskTarget}</small>
      </span>
      <span className={`lm-live-item lm-live-${downtimeTone(metrics.downtime, level.window)}`}>
        <b>простой</b>
        <strong>{metrics.downtime} ч</strong>
        <small>окно {level.window} ч</small>
      </span>
      <span className={`lm-live-item lm-live-${costTone(metrics.cost, level.budget)}`}>
        <b>бюджет</b>
        <strong>{metrics.cost} млн</strong>
        <small>смета {level.budget}</small>
      </span>
      <span className={`lm-live-item lm-live-${complianceTone(metrics.compliance, level.complianceTarget)}`}>
        <b>соответствие</b>
        <strong>{metrics.compliance}</strong>
        <small>цель {level.complianceTarget}</small>
      </span>
      <span className={`lm-live-item lm-live-${loadTone(metrics.load)}`}>
        <b>нагрузка</b>
        <strong>{metrics.load}</strong>
        <small>комфорт 60</small>
      </span>
    </div>
  )
}

function CheckRow({
  status,
  title,
  detail,
}: {
  status: 'pending' | 'passed' | 'breach'
  title: string
  detail?: string
}) {
  return (
    <li className={`lm-signal lm-signal-${status}`}>
      <span className="lm-signal-icon" aria-hidden="true">
        {status === 'pending' ? '○' : status === 'passed' ? '✓' : '!'}
      </span>
      <span>
        <b>{title}</b>
        {detail && <small>{detail}</small>}
      </span>
    </li>
  )
}

function SignalPanel({
  level,
  simulation,
  complete,
}: {
  level: Level
  simulation: Simulation
  complete: boolean
}) {
  const dependencyIncidents = simulation.incidents.filter(
    (incident) => incident.kind === 'dependency',
  )
  const checkIncidents = simulation.incidents.filter((incident) => incident.kind === 'check')

  return (
    <section className="aside-card lm-signal-card" aria-labelledby="lm-signals-title">
      <span className="mono">Лента контура</span>
      <h2 id="lm-signals-title">Сигналы и проверки</h2>
      {dependencyIncidents.length === 0 && !complete && (
        <p className="lm-aside-note">
          Выберите порядок волн. Конфликт зависимостей появится здесь сразу, ещё до
          запуска.
        </p>
      )}
      {dependencyIncidents.length > 0 && (
        <ul className="lm-signal-list">
          {dependencyIncidents.map((incident) => (
            <CheckRow
              key={incident.id}
              status="breach"
              title={incident.title}
              detail={incident.detail}
            />
          ))}
        </ul>
      )}
      <ul className="lm-signal-list">
        {level.checks.map((check) => {
          const incident = checkIncidents.find((item) => item.id === `check-${check.id}`)
          const status = !complete
            ? 'pending'
            : incident?.status === 'passed'
              ? 'passed'
              : 'breach'
          return (
            <CheckRow
              key={check.id}
              status={status}
              title={check.label}
              detail={
                !complete
                  ? 'проверим после запуска'
                  : incident?.status === 'passed'
                    ? 'пройдено'
                    : 'не пройдено'
              }
            />
          )
        })}
      </ul>
      <p className="lm-aside-note">
        {complete
          ? 'План собран. Проверьте метрики и запускайте разбор.'
          : 'Проверки оцениваются после завершения плана — как в реальном cutover.'}
      </p>
    </section>
  )
}

function EffectChips({ option }: { option: DecisionOption }) {
  return (
    <span className="lm-effects">
      {effectParts(option.effects).map((part) => (
        <span key={part.key} className={`lm-effect lm-effect-${part.tone}`}>
          {SHORT_METRIC[part.key]} {part.text}
        </span>
      ))}
    </span>
  )
}

function orderedOptions(levelId: number, decision: Decision): DecisionOption[] {
  const seed = [...decision.id].reduce(
    (sum, character) => sum + character.charCodeAt(0),
    levelId,
  )
  const shift = seed % decision.options.length
  return decision.options.map(
    (_, index) => decision.options[(index + shift) % decision.options.length],
  )
}

function DecisionPanel({
  level,
  step,
  choices,
  onSelect,
  onBack,
  onNext,
  onSubmit,
  onFocusTitle,
}: {
  level: Level
  step: number
  choices: Record<string, string>
  onSelect: (decisionId: string, optionId: string) => void
  onBack: () => void
  onNext: () => void
  onSubmit: () => void
  onFocusTitle: RefObject<HTMLHeadingElement | null>
}) {
  const decision = level.decisions[step]
  const selected = choices[decision.id]
  const isLast = step === level.decisions.length - 1
  const complete = isLevelComplete(
    level,
    level.decisions.flatMap((item) =>
      choices[item.id] ? [{ decisionId: item.id, optionId: choices[item.id] }] : [],
    ),
  )

  return (
    <section className="panel lm-decision" aria-labelledby="lm-decision-title">
      <div className="panel-label">
        <span className="mono">
          Решение {step + 1} из {level.decisions.length}
        </span>
        <span className="mono">{KIND_LABEL[decision.kind]}</span>
      </div>
      <div className="lm-decision-steps" aria-hidden="true">
        {level.decisions.map((item, index) => (
          <span
            key={item.id}
            className={`lm-decision-dot ${index === step ? 'is-current' : ''} ${
              choices[item.id] ? 'is-done' : ''
            }`}
          />
        ))}
      </div>
      <h2 id="lm-decision-title" ref={onFocusTitle} tabIndex={-1}>
        {decision.prompt}
      </h2>
      <p className="lm-decision-context" id="lm-decision-context">
        {decision.context}
      </p>
      <div
        className="lm-options"
        role="group"
        aria-labelledby="lm-decision-title"
        aria-describedby="lm-decision-context"
      >
        {orderedOptions(level.id, decision).map((option) => {
          const active = selected === option.id
          return (
            <button
              key={option.id}
              type="button"
              className={`lm-option ${active ? 'is-selected' : ''}`}
              aria-pressed={active}
              onClick={() => onSelect(decision.id, option.id)}
            >
              <span className="lm-option-radio" aria-hidden="true" />
              <span className="lm-option-copy">
                <span className="lm-option-label">{option.label}</span>
                <span className="lm-option-detail">{option.detail}</span>
                <EffectChips option={option} />
              </span>
            </button>
          )
        })}
      </div>
      <div className="lm-decision-nav">
        <button
          type="button"
          className="button button-secondary"
          onClick={onBack}
          disabled={step === 0}
        >
          Назад
        </button>
        <span className="mono lm-step-label">
          {decision.title} · {step + 1}/{level.decisions.length}
        </span>
        {isLast ? (
          <button
            type="button"
            className="button button-primary"
            onClick={onSubmit}
            disabled={!complete}
          >
            Проверить план <ArrowIcon />
          </button>
        ) : (
          <button
            type="button"
            className="button button-primary"
            onClick={onNext}
            disabled={!selected}
          >
            Дальше <ArrowIcon />
          </button>
        )}
      </div>
    </section>
  )
}

function IncidentList({ incidents }: { incidents: LevelIncident[] }) {
  if (incidents.length === 0) {
    return <p className="lm-result-empty">Контур не зафиксировал нарушений.</p>
  }
  return (
    <ul className="lm-incident-list">
      {incidents.map((incident) => (
        <li key={incident.id} className={`lm-incident is-${incident.status}`}>
          <span className="lm-incident-icon" aria-hidden="true">
            {incident.status === 'passed' ? <CheckIcon /> : <CheckIcon danger />}
          </span>
          <div>
            <strong>{incident.title}</strong>
            <p>{incident.detail}</p>
            {incident.penalty && (
              <span className="lm-effects lm-effect-penalty">
                {effectParts(incident.penalty).map((part) => (
                  <span key={part.key} className={`lm-effect lm-effect-${part.tone}`}>
                    {SHORT_METRIC[part.key]} {part.text}
                  </span>
                ))}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function ResultPanel({
  level,
  result,
  onRetry,
  onBack,
  onNext,
  resultRef,
}: {
  level: Level
  result: LevelResult
  onRetry: () => void
  onBack: () => void
  onNext: () => void
  resultRef: RefObject<HTMLElement | null>
}) {
  const nextLevel = level.id < LEGACY_TOTAL_LEVELS ? level.id + 1 : null
  const tone = result.stars >= 2 ? 'good' : result.stars === 1 ? 'mid' : 'bad'

  return (
    <section
      className={`panel lm-result lm-result-${tone}`}
      aria-labelledby="lm-result-title"
      ref={resultRef}
      tabIndex={-1}
    >
      <div className="lm-result-top">
        <div>
          <span className="mono">Разбор миграции · уровень {level.id}</span>
          <h2 id="lm-result-title">{result.outcome.title}</h2>
        </div>
        <div className="lm-result-score">
          <strong>{result.score}</strong>
          <span>/ 100</span>
        </div>
      </div>
      <div className="lm-result-stars">
        <StarRow stars={result.stars} />
        <span>
          {result.stars} из 3 ·{' '}
          {level.id === LEGACY_TOTAL_LEVELS
            ? result.stars >= 1
              ? 'финальный контур сдан'
              : 'нужна хотя бы 1 звезда'
            : result.stars >= 1
              ? 'следующий уровень открыт'
              : 'нужна хотя бы 1 звезда'}
        </span>
      </div>
      <p className="lm-result-text">{result.outcome.text}</p>
      {result.stars === 0 ? (
        <p className="lm-result-note is-bad">
          Следующий уровень закрыт. Разберите решения и попробуйте снова: здесь важен
          не идеальный счёт, а управляемый риск.
        </p>
      ) : result.incidents.some((incident) => incident.status === 'breach') ? (
        <p className="lm-result-note is-bad">
          Потолок — {result.stars} из 3: нарушена зависимость или не пройдена проверка.
          Счёт может быть высоким, но звёзды выше потолка не начисляются, пока связи и
          проверки не закрыты.
        </p>
      ) : result.stars === 1 ? (
        <p className="lm-result-note">
          Контур прошёл, но запас почти исчерпан. Следующий уровень открыт — разберите,
          какие метрики были на границе.
        </p>
      ) : null}

      <div className="lm-result-grid">
        <div>
          <h3>Из чего сложился счёт</h3>
          <div className="lm-dims">
            {result.dimensions.map((dimension) => (
              <div className="lm-dim" key={dimension.key}>
                <div className="lm-dim-head">
                  <span>{dimension.label}</span>
                  <strong>
                    {dimension.points}/{dimension.max}
                  </strong>
                </div>
                <div
                  className="lm-dim-track"
                  role="progressbar"
                  aria-label={`${dimension.label}: ${dimension.points} из ${dimension.max}`}
                  aria-valuemin={0}
                  aria-valuemax={dimension.max}
                  aria-valuenow={dimension.points}
                >
                  <span style={{ width: `${(dimension.points / dimension.max) * 100}%` }} />
                </div>
                <p>{dimension.detail}</p>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h3>Что сработало</h3>
          <IncidentList incidents={result.incidents} />
        </div>
      </div>

      <div className="lm-review">
        <h3>Что вызвало каждое решение</h3>
        <ol className="lm-review-list">
          {result.chosen.map((choice) => (
            <li key={choice.decisionId}>
              <div className="lm-review-head">
                <span className="mono">{choice.decisionTitle}</span>
                <span className={`lm-quality lm-quality-${choice.quality}`}>
                  {QUALITY_LABEL[choice.quality]}
                </span>
              </div>
              <strong>{choice.label}</strong>
              <p>{choice.feedback}</p>
              <span className="lm-effects">
                {effectParts(choice.effects).map((part) => (
                  <span key={part.key} className={`lm-effect lm-effect-${part.tone}`}>
                    {SHORT_METRIC[part.key]} {part.text}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <p className="lm-debrief">{level.debrief}</p>

      <div className="lm-result-actions">
        {result.stars >= 1 && nextLevel && (
          <button type="button" className="button button-primary" onClick={onNext}>
            Следующий уровень <ArrowIcon />
          </button>
        )}
        <button type="button" className="button button-secondary" onClick={onRetry}>
          {result.stars >= 1 ? 'Переиграть за лучший счёт' : 'Разобрать заново'}
        </button>
        <button type="button" className="button button-quiet lm-quiet-dark" onClick={onBack}>
          К карте
        </button>
      </div>
    </section>
  )
}

function PlayScreen({
  level,
  progress,
  onBack,
  onComplete,
  onNext,
}: {
  level: Level
  progress: LegacyProgress
  onBack: () => void
  onComplete: (levelId: number, result: LevelResult) => void
  onNext: (levelId: number) => void
}) {
  const [step, setStep] = useState(0)
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [result, setResult] = useState<LevelResult | null>(null)
  const stepTitleRef = useRef<HTMLHeadingElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const movedRef = useRef(false)
  const stored = getLegacyLevelProgress(progress, level.id)

  const choiceList = useMemo<Choice[]>(
    () =>
      level.decisions.flatMap((decision) =>
        choices[decision.id]
          ? [{ decisionId: decision.id, optionId: choices[decision.id] }]
          : [],
      ),
    [choices, level],
  )
  const simulation = useMemo(() => simulateLevel(level, choiceList), [level, choiceList])
  const complete = isLevelComplete(level, choiceList)
  const waveDecision = level.decisions.find((decision) => decision.kind === 'wave')
  const waveOption = waveDecision
    ? optionForChoice(level, {
        decisionId: waveDecision.id,
        optionId: choices[waveDecision.id] ?? '',
      })
    : undefined
  const currentDecision = level.decisions[step]
  const selectedOption = currentDecision.options.find(
    (option) => option.id === choices[currentDecision.id],
  )
  const liveMessage = result
    ? `План проверен. ${result.score} из 100, ${result.stars} из 3 звёзд. ${result.outcome.title}.`
    : simulation.dependencyBreaches.length > 0
      ? `Конфликт зависимостей: ${simulation.dependencyBreaches.map((item) => item.label).join(', ')}.`
      : selectedOption
        ? `Выбрано: ${selectedOption.label}.`
        : ''

  useEffect(() => {
    if (!movedRef.current) return
    stepTitleRef.current?.focus()
    scrollToNode(stepTitleRef.current)
  }, [step])

  useEffect(() => {
    if (!result) return
    resultRef.current?.focus()
    scrollToNode(resultRef.current)
  }, [result])

  function select(decisionId: string, optionId: string) {
    setChoices((current) => ({ ...current, [decisionId]: optionId }))
  }

  function next() {
    if (!selectedOption) return
    movedRef.current = true
    setStep((current) => Math.min(current + 1, level.decisions.length - 1))
  }

  function back() {
    movedRef.current = true
    setStep((current) => Math.max(current - 1, 0))
  }

  function submit() {
    if (!complete) return
    const evaluated = evaluateLevel(level, choiceList)
    setResult(evaluated)
    onComplete(level.id, evaluated)
  }

  function retry() {
    setChoices({})
    setStep(0)
    setResult(null)
    movedRef.current = true
  }

  return (
    <div className="app-shell game-shell lm-shell">
      <button
        type="button"
        className="lm-skip"
        onClick={() => {
          const main = document.getElementById('lm-play-main')
          main?.focus()
          scrollToNode(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <button type="button" className="back-link" onClick={onBack} aria-label="Карта — вернуться к списку уровней">
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Уровень {String(level.id).padStart(2, '0')} / 12</span>
          <span className="top-sep" aria-hidden="true">·</span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions lm-top-actions">
          <span className="lm-top-chip">
            смета {simulation.metrics.cost}/{level.budget} млн ₽
          </span>
          <span className="lm-top-chip">
            простой {simulation.metrics.downtime}/{level.window} ч
          </span>
        </div>
      </header>

      <main id="lm-play-main" tabIndex={-1}>
        <p className="visually-hidden" aria-live="polite" aria-atomic="true">
          {liveMessage}
        </p>
        <section className="game-hero lm-play-hero">
          <div>
            <span className="eyebrow">
              Глава {level.chapter} · {level.subtitle}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус контура</span>
            <strong>
              {result ? 'Разбор' : stored.status === 'completed' ? 'Повтор' : 'В работе'}
            </strong>
            <span>
              {stored.attempts > 0
                ? `попыток: ${stored.attempts} · лучший ${stored.bestScore}`
                : 'первая попытка'}
            </span>
          </div>
        </section>

        <div className="game-layout lm-play-layout">
          <div className="game-main">
            <section className="panel lm-brief" aria-labelledby="lm-brief-title">
              <div className="panel-label">
                <span className="mono">Брифинг</span>
                <span className="mono">~{level.boss ? '18–25' : '10–15'} минут</span>
              </div>
              <h2 id="lm-brief-title" className="lm-brief-title">
                {level.subtitle}
              </h2>
              <p className="brief-text">{level.brief}</p>
              <ul className="lm-constraints">
                {level.constraints.map((constraint) => (
                  <li key={constraint}>{constraint}</li>
                ))}
              </ul>
              <div className="lm-target-chips" aria-label="Цели уровня">
                <span>риск ≤ {level.riskTarget}</span>
                <span>соответствие ≥ {level.complianceTarget}</span>
                <span>смета {level.budget} млн ₽</span>
                <span>окно {formatHours(level.window)}</span>
              </div>
            </section>

            <MigrationMap
              level={level}
              wave={waveOption}
              breaches={simulation.dependencyBreaches}
            />

            <LiveSummary level={level} simulation={simulation} />

            {result ? (
              <ResultPanel
                level={level}
                result={result}
                onRetry={retry}
                onBack={onBack}
                onNext={() => onNext(level.id + 1)}
                resultRef={resultRef}
              />
            ) : (
              <DecisionPanel
                level={level}
                step={step}
                choices={choices}
                onSelect={select}
                onBack={back}
                onNext={next}
                onSubmit={submit}
                onFocusTitle={stepTitleRef}
              />
            )}
          </div>

          <aside className="game-aside lm-aside">
            <section className="aside-card lm-plan-card" aria-labelledby="lm-plan-title">
              <span className="mono">План миграции</span>
              <h2 id="lm-plan-title">Цена выбора</h2>
              <p className="aside-objective">
                Метрики пересчитываются после каждого решения. Нагрузка выше 65 добавляет
                риск.
              </p>
              <PlanMeters level={level} simulation={simulation} />
            </section>
            <SignalPanel level={level} simulation={simulation} complete={complete} />
            <section className="aside-card lm-quote">
              <span className="mono">Правило контура</span>
              <p>
                «Если систему можно выключить без последствий, это не зависимость. Если
                нельзя — она уже в критическом пути».
              </p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Сценарий вымышленный · продукты и требования — реальные ориентиры</span>
      </footer>
    </div>
  )
}

function ImportDialog({
  candidate,
  error,
  onApply,
  onClose,
  dialogRef,
}: {
  candidate: LegacyProgress | null
  error: string
  onApply: (mode: 'merge' | 'replace') => void
  onClose: () => void
  dialogRef: RefObject<HTMLDivElement | null>
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
    )
    if (!focusable || focusable.length === 0) return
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

  const levelCount = candidate
    ? Object.keys(candidate.games['legacy-maze'].levels).length
    : 0
  const candidateStars = candidate
    ? Object.values(candidate.games['legacy-maze'].levels).reduce(
        (sum, level) => sum + level.stars,
        0,
      )
    : 0

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal lm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lm-import-title"
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <span className="mono">Импорт прогресса</span>
        <h2 id="lm-import-title">{error ? 'Файл не подошёл' : 'Проверь перед импортом'}</h2>
        {error ? (
          <p className="modal-error" role="alert">
            {error}
          </p>
        ) : candidate ? (
          <>
            <p className="modal-copy">
              Найдено {levelCount} {plural(levelCount, ['уровень', 'уровня', 'уровней'])},{' '}
              {candidateStars} {plural(candidateStars, ['звезда', 'звезды', 'звёзд'])}.
              Слияние сохранит лучшие звёзды и счёт, замена перезапишет текущий прогресс.
            </p>
            <div className="import-summary">
              {legacyLevels.slice(0, 6).map((level) => {
                const imported = candidate.games['legacy-maze'].levels[String(level.id)]
                return (
                  <span key={level.id}>
                    {String(level.id).padStart(2, '0')} ·{' '}
                    {imported ? `${imported.stars}★ / ${imported.bestScore}` : '—'}
                  </span>
                )
              })}
            </div>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={() => onApply('merge')}>
                Слить
              </button>
              <button type="button" className="button button-secondary" onClick={() => onApply('replace')}>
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

function LegacyMazeApp() {
  const [progress, setProgress] = useState<LegacyProgress>(() => loadLegacyProgress())
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [importCandidate, setImportCandidate] = useState<LegacyProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const importButtonRef = useRef<HTMLButtonElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    saveLegacyProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    document.title =
      route.name === 'play'
        ? `Legacy Maze — уровень ${route.level} — SkillForge`
        : 'Legacy Maze — SkillForge'
  }, [route])

  useEffect(() => {
    const open = Boolean(importCandidate) || Boolean(importError)
    if (!open) return
    modalRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [importCandidate, importError])

  const activeLevel = playableLevel(route)
  const playable = activeLevel ? isLegacyLevelUnlocked(progress, activeLevel.id) : false
  const dialogOpen = Boolean(importCandidate) || Boolean(importError)

  function playLevel(levelId: number) {
    if (!isLegacyLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function goHub() {
    window.location.hash = HUB_HASH
  }

  function completeLevel(levelId: number, result: LevelResult) {
    setProgress((current) => recordLegacyAttempt(current, levelId, result))
  }

  function exportProgress() {
    const blob = new Blob([serializeLegacyProgress(progress)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-legacy-maze-progress.json'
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
      setImportCandidate(null)
      setImportError('Файл больше 1 МБ. Это не похоже на файл прогресса.')
      return
    }
    try {
      const text = await file.text()
      setImportCandidate(parseLegacyProgress(text))
      setImportError('')
    } catch (error) {
      setImportCandidate(null)
      setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
    }
  }

  function restoreFocus() {
    const trigger = importButtonRef.current
    if (trigger) trigger.focus()
    else document.getElementById('lm-main')?.focus()
  }

  function closeImport() {
    setImportCandidate(null)
    setImportError('')
    restoreFocus()
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!importCandidate) return
    setProgress((current) =>
      mode === 'replace' ? importCandidate : mergeLegacyProgress(current, importCandidate),
    )
    setImportCandidate(null)
    setImportError('')
    restoreFocus()
  }

  function reset() {
    if (window.confirm('Сбросить весь прогресс Legacy Maze? Это действие нельзя отменить.')) {
      setProgress(resetLegacyProgress())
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
        aria-label="Импорт файла прогресса Legacy Maze"
        tabIndex={-1}
      />

      {activeLevel && playable ? (
        <PlayScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={goHub}
          onComplete={completeLevel}
          onNext={playLevel}
        />
      ) : (
        <Hub
          progress={progress}
          onPlay={playLevel}
          onExport={exportProgress}
          onImport={openImport}
          onReset={reset}
          importButtonRef={importButtonRef}
        />
      )}

      {dialogOpen && (
        <ImportDialog
          candidate={importCandidate}
          error={importError}
          onApply={applyImport}
          onClose={closeImport}
          dialogRef={modalRef}
        />
      )}
    </>
  )
}

export default LegacyMazeApp

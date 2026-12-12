import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import type {
  ArchProgress,
  Build,
  Decision,
  DecisionLayer,
  DecisionOption,
  Level,
  RunOutcome,
  Simulation,
  SlaCheck,
} from './types'
import { ARCH_CHAPTERS, ARCH_TOTAL_LEVELS, archipelagoLevels } from './levels'
import { demandProfile, estimateCost, isBuildComplete, simulateLevel } from './engine'
import {
  ARCH_ACHIEVEMENT_LABELS,
  getArchChapterCompleted,
  getArchChapterStars,
  getArchCompletedCount,
  getArchLevelProgress,
  getArchNextLevel,
  getArchTotalStars,
  isArchLevelUnlocked,
  loadArchProgress,
  mergeArchProgress,
  parseArchProgress,
  recordArchRun,
  resetArchProgress,
  saveArchProgress,
  serializeArchProgress,
} from './progress'
import './styles.css'

type ArchRoute = { name: 'hub' } | { name: 'play'; level: number }

const HUB_HASH = '#/games/archipelago'
const LAYER_LABELS: Record<DecisionLayer, string> = {
  edge: 'Край',
  compute: 'Вычисления',
  data: 'Данные',
  cache: 'Кэш',
  queue: 'Очередь',
  ops: 'Операции',
}

function readRoute(): ArchRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/archipelago\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= ARCH_TOTAL_LEVELS) return { name: 'play', level }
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

function money(value: number): string {
  return `$${value.toLocaleString('ru-RU')}`
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} с`
  if (seconds < 3600) return `${Math.round(seconds / 60)} мин`
  if (seconds < 86400) return `${Math.round(seconds / 3600)} ч`
  return `${Math.round(seconds / 86400)} сут`
}

function formatCheckValue(check: SlaCheck): string {
  if (check.value === null) return 'нет копии'
  if (check.unit === '%') return `${check.value.toFixed(2).replace('.', ',')}%`
  if (check.unit === 'ms') return `${check.value} мс`
  return formatDuration(check.value)
}

function formatTarget(check: SlaCheck): string {
  if (check.unit === '%') return `${check.target.toFixed(2).replace('.', ',')}%`
  if (check.unit === 'ms') return `${check.target} мс`
  return formatDuration(check.target)
}

function checkRatio(check: SlaCheck): number {
  if (check.value === null || check.target <= 0) return 0
  if (check.unit === 'ms' || check.id === 'rto' || check.id === 'rpo') {
    return Math.min(1, check.target / Math.max(1, check.value))
  }
  return Math.min(1, check.value / check.target)
}

function preferReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function scrollTo(node: HTMLElement | null): void {
  if (!node) return
  node.scrollIntoView({ behavior: preferReducedMotion() ? 'auto' : 'smooth', block: 'start' })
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
    <svg className="arch-alert-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  ) : (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function IslandGlyph({ index }: { index: number }) {
  const paths = [
    'M6 38c8-14 19-20 32-17 14 3 21 11 26 20-8 7-19 10-30 8-11-1-20-4-28-11z',
    'M10 40c4-12 14-22 27-22 12 0 22 7 27 18-5 9-15 14-27 14-11 0-20-3-27-10z',
    'M8 42c10-8 16-18 28-20 12-2 21 4 27 14-8 9-19 13-31 12-9-1-17-2-24-6z',
  ]
  return (
    <svg className="arch-island-glyph" viewBox="0 0 72 58" aria-hidden="true" focusable="false">
      <path d={paths[index % paths.length]} />
      <path className="arch-island-line" d="M18 43c8 3 22 4 34 0" />
    </svg>
  )
}

function selectedOption(
  build: Build,
  decision: Decision,
): DecisionOption | undefined {
  return decision.options.find((option) => option.id === build[decision.id])
}

function optionFacts(decision: Decision, option: DecisionOption): string[] {
  const effect = option.effect
  const facts: string[] = []
  if (effect.costMonthly > 0) facts.push(`+${money(effect.costMonthly)}/мес`)
  if (effect.capacityRps > 0) facts.push(`+${effect.capacityRps} rps`)
  if (effect.dbCapacityRps > 0) facts.push(`${effect.dbCapacityRps} rps к базе`)
  if (effect.cacheHitRate > 0) facts.push(`кэш ${Math.round(effect.cacheHitRate * 100)}%`)
  if (effect.cacheDropProtection > 0) {
    facts.push(`защита ${Math.round(effect.cacheDropProtection * 100)}%`)
  }
  if (effect.successPenalty > 0) {
    facts.push(`−${(effect.successPenalty * 100).toFixed(1)}% успешных`)
  }
  if (effect.latencyMs !== 0) {
    facts.push(`${effect.latencyMs > 0 ? '+' : '−'}${Math.abs(effect.latencyMs)} мс`)
  }
  if (effect.zones > 1) facts.push(`${effect.zones} ${plural(effect.zones, ['зона', 'зоны', 'зон'])}`)
  if (effect.availability !== 0) {
    facts.push(`${effect.availability > 0 ? '+' : '−'}${Math.abs(effect.availability * 100).toFixed(2)} п.п.`)
  }
  if (effect.queueBuffer) facts.push('буфер очереди')
  if (effect.backups) facts.push(`RPO ${formatDuration(effect.rpoSeconds)}`)
  if (effect.failoverSeconds > 0 && decision.layer === 'data') {
    facts.push(`failover ${formatDuration(effect.failoverSeconds)}`)
  }
  if (effect.failoverSeconds < 0) facts.push(`failover −${Math.abs(effect.failoverSeconds)} с`)
  if (effect.drReductionSeconds > 0) facts.push(`RTO −${effect.drReductionSeconds} с`)
  if (effect.autoscale) facts.push('автоскейл')
  if (effect.oncall) facts.push('24/7')
  if (effect.observability > 0) facts.push('наблюдаемость')
  if (effect.consistent && decision.layer === 'data') facts.push('единая запись')
  return facts.length > 0 ? facts.slice(0, 6) : ['без доплат']
}

function LevelCard({
  level,
  progress,
  onPlay,
}: {
  level: Level
  progress: ArchProgress
  onPlay: (id: number) => void
}) {
  const state = getArchLevelProgress(progress, level.id)
  const unlocked = isArchLevelUnlocked(progress, level.id)
  const label =
    state.status === 'completed'
      ? `Уровень ${level.id}: ${level.title}. ${state.stars} из 3 звёзд, лучший счёт ${state.bestScore}.`
      : unlocked
        ? `Уровень ${level.id}: ${level.title}. Доступен.`
        : `Уровень ${level.id}: ${level.title}. Заблокирован.`

  return (
    <button
      type="button"
      className={`level-card arch-level-card ${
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
      <span className="arch-level-sub">
        {level.subtitle}
        {state.status === 'completed' ? ` · ${state.bestScore}/100` : ''}
      </span>
    </button>
  )
}

function Hub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: ArchProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getArchCompletedCount(progress)
  const stars = getArchTotalStars(progress)
  const next = getArchNextLevel(progress)
  const achievements = progress.games.archipelago?.achievements ?? []
  const allDone = completed === ARCH_TOTAL_LEVELS

  function jump(id: string) {
    scrollTo(document.getElementById(id))
  }

  return (
    <div className="app-shell arch-shell">
      <button
        type="button"
        className="arch-skip"
        onClick={() => {
          const main = document.getElementById('arch-main')
          main?.focus()
          scrollTo(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <a className="brand" href={HUB_HASH} aria-label="Archipelago — на карту">
          <span className="brand-mark">AR</span>
          <span>
            <b>Archipelago</b>
            <small>SkillForge · systems &amp; cloud</small>
          </span>
        </a>
        <div className="topbar-actions">
          <a className="button button-quiet arch-root-link" href="#/">
            SkillForge
          </a>
          <button type="button" className="button button-quiet" onClick={onImport}>
            Импорт
          </button>
          <button type="button" className="button button-quiet" onClick={onExport}>
            Экспорт
          </button>
        </div>
      </header>

      <main id="arch-main" tabIndex={-1}>
        <section className="hub-hero arch-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 уровней · 3 главы · 3–5 решений</span>
            <h1>
              Собери архипелаг,
              <br />
              <em>который не тонет.</em>
            </h1>
            <p className="hero-lead">
              Двенадцать карт, один бюджет и настоящие отказы. Расставляй сервисы,
              выбирай базу, кэш и очередь, переживай штормы и отвечай за SLA.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {allDone ? 'Переиграть босса' : completed > 0 ? 'Продолжить смену' : 'Начать смену'}
                <ArrowIcon />
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => jump('arch-how')}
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
          <aside className="hero-case arch-hero-case">
            <span className="mono">Диспетчерская</span>
            <h2>Бюджет не бесконечен. Отказы тоже.</h2>
            <p>
              На каждой карте есть цель по SLA и месячная смета. Дешёвая конфигурация
              падает, дорогая съедает звёзды. Ищи третий вариант.
            </p>
            <div className="arch-hero-map" aria-hidden="true">
              <div>
                <IslandGlyph index={0} />
                <span>compute</span>
              </div>
              <div>
                <IslandGlyph index={1} />
                <span>data</span>
              </div>
              <div>
                <IslandGlyph index={2} />
                <span>edge</span>
              </div>
            </div>
            <ul className="case-list">
              <li>Читай брифинг и лимиты.</li>
              <li>Собери 3–5 решений.</li>
              <li>Запусти симуляцию и разбери отчёт.</li>
            </ul>
          </aside>
        </section>

        <section className="section" id="arch-progress">
          <div className="section-head">
            <span className="section-label">Карта №003</span>
            <div>
              <h2>Двенадцать островов</h2>
              <p>
                От одного MVP до Чёрной пятницы. Главы добавляют отказы, а экономика
                проверяет, умеешь ли ты платить за надёжность.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / ARCH_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {ARCH_CHAPTERS.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getArchChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getArchChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {archipelagoLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <LevelCard key={level.id} level={level} progress={progress} onPlay={onPlay} />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="arch-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как не утонуть</h2>
              <p>Никаких лекций до симуляции. Один экран — одно решение и его цена.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Читай карту</h3>
              <p>Брифинг, пик трафика, бюджет и инциденты. Каждый уровень начинается с ограничений.</p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Собирай стек</h3>
              <p>Мощность, база, кэш, очередь, операции. Дешёвый вариант и надёжный редко совпадают.</p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Запускай отказ</h3>
              <p>Симуляция детерминирована: те же решения дают тот же результат. Меняй звено, а не удачу.</p>
            </article>
          </div>
        </section>

        <section className="section section-save" id="arch-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Архипелаг живёт в браузере</h2>
              <p>
                Никаких аккаунтов и облачных вызовов. Экспортируй JSON, чтобы перенести
                прогресс, или импортируй и продолжить с лучшего результата.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span key={achievement} className="achievement">
                      {ARCH_ACHIEVEMENT_LABELS[achievement] ?? achievement}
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
        <span>Archipelago · SkillForge</span>
        <span>12 уровней · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function IslandMap({ level, build }: { level: Level; build: Build }) {
  return (
    <div className="arch-islands" role="group" aria-label="Карта островов">
      {level.islands.map((island, index) => {
        const parts = island.layers.flatMap((layer) =>
          level.decisions
            .filter((decision) => decision.layer === layer)
            .map((decision) => {
              const option = selectedOption(build, decision)
              return {
                id: decision.id,
                layer,
                label: option?.label ?? 'не выбрано',
                zones: option?.effect.zones ?? 1,
              }
            }),
        )

        return (
          <article className={`arch-island ${index === 0 ? 'is-primary' : ''}`} key={island.id}>
            <div className="arch-island-head">
              <IslandGlyph index={index} />
              <div>
                <span className="mono">{island.zone}</span>
                <h3>{island.name}</h3>
                <p>{island.role}</p>
              </div>
            </div>
            <ul className="arch-island-parts">
              {parts.length === 0 && <li className="arch-island-empty">{island.detail}</li>}
              {parts.map((part) => (
                <li key={part.id}>
                  <span>{LAYER_LABELS[part.layer]}</span>
                  <b title={part.label}>{part.label}</b>
                  {part.zones > 1 && <i>{part.zones} зоны</i>}
                </li>
              ))}
            </ul>
          </article>
        )
      })}
    </div>
  )
}

function TopologyChain({ level, build }: { level: Level; build: Build }) {
  return (
    <div className="arch-chain" role="list" aria-label="Цепочка сервисов">
      {level.decisions.map((decision) => {
        const option = selectedOption(build, decision)
        return (
          <div
            className={`arch-service ${option ? 'is-set' : ''}`}
            role="listitem"
            key={decision.id}
          >
            <span className="mono">{LAYER_LABELS[decision.layer]}</span>
            <b>{option?.label ?? 'не выбрано'}</b>
            <small>{option?.summary ?? decision.question}</small>
            {option && (
              <span className="arch-service-meta">
                {option.effect.costMonthly > 0 ? `${money(option.effect.costMonthly)}/мес` : 'базово'}
                {option.effect.zones > 1 ? ` · ${option.effect.zones} зоны` : ''}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function DemandChart({ level }: { level: Level }) {
  const points = useMemo(() => demandProfile(level), [level])
  const max = Math.max(...points.map((point) => point.rps), 1)
  return (
    <figure className="arch-demand">
      <figcaption>
        <span className="mono">Ритм спроса</span>
        <span>{level.workload.trafficRps} rps вне инцидентов</span>
      </figcaption>
      <div
        className="arch-bars"
        role="img"
        aria-label={`Профиль спроса по часам: ${points
          .map((point) => `${point.label} — ${point.rps} запросов в секунду`)
          .join(', ')}`}
      >
        {points.map((point) => (
          <span className="arch-bar" key={point.hour}>
            <i style={{ height: `${Math.max(4, (point.rps / max) * 100)}%` }} />
            <small>{point.label.slice(0, 2)}</small>
          </span>
        ))}
      </div>
      <details className="data-table arch-demand-table">
        <summary>Показать спрос таблицей</summary>
        <table>
          <thead>
            <tr>
              <th>Час</th>
              <th>Запросы, rps</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.hour}>
                <th scope="row">{point.label}</th>
                <td>{point.rps.toLocaleString('ru-RU')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

function BudgetMeter({ cost, budget }: { cost: number; budget: number }) {
  const ratio = cost / budget
  const over = cost > budget
  return (
    <div className="arch-meter" role="group" aria-label={`Смета: ${money(cost)} из ${money(budget)}`}>
      <div className="arch-meter-head">
        <span>Смета</span>
        <strong>
          {money(cost)} / {money(budget)}
        </strong>
      </div>
      <div className="arch-meter-track" aria-hidden="true">
        <span
          className={over ? 'is-over' : ''}
          style={{ width: `${Math.min(100, ratio * 100)}%` }}
        />
      </div>
      <small className={over ? 'is-over' : ''}>
        {over ? `Перерасход ${money(cost - budget)}` : `Осталось ${money(budget - cost)}`}
      </small>
    </div>
  )
}

function TargetList({ level }: { level: Level }) {
  return (
    <ul className="arch-targets">
      <li>
        <span>Успешные</span>
        <b>{(level.target.successRate * 100).toFixed(2).replace('.', ',')}%</b>
      </li>
      <li>
        <span>p95</span>
        <b>≤ {level.target.p95Ms} мс</b>
      </li>
      <li>
        <span>Доступность</span>
        <b>{(level.target.availability * 100).toFixed(2).replace('.', ',')}%</b>
      </li>
      {level.target.rtoSeconds !== undefined && (
        <li>
          <span>RTO</span>
          <b>≤ {formatDuration(level.target.rtoSeconds)}</b>
        </li>
      )}
      {level.target.rpoSeconds !== undefined && (
        <li>
          <span>RPO</span>
          <b>≤ {formatDuration(level.target.rpoSeconds)}</b>
        </li>
      )}
    </ul>
  )
}

function Builder({
  level,
  build,
  onChange,
  onRun,
  onReset,
  builderRef,
}: {
  level: Level
  build: Build
  onChange: (decisionId: string, optionId: string) => void
  onRun: () => void
  onReset: () => void
  builderRef: RefObject<HTMLElement | null>
}) {
  const selectedCount = level.decisions.filter((decision) =>
    decision.options.some((option) => option.id === build[decision.id]),
  ).length
  const complete = isBuildComplete(level, build)

  return (
    <section className="panel arch-builder" ref={builderRef} tabIndex={-1} aria-labelledby="arch-builder-title">
      <div className="panel-label">
        <span className="mono">Конфигурация</span>
        <span className="mono">
          {selectedCount}/{level.decisions.length} решений
        </span>
      </div>
      <h2 id="arch-builder-title">Собери стек под эту карту</h2>
      <p className="arch-builder-lead">
        Каждое решение меняет мощность, цену или зону отказа. После запуска конфигурацию
        можно менять и проверять снова.
      </p>

      <div className="arch-decisions">
        {level.decisions.map((decision, index) => (
          <fieldset className="arch-decision" key={decision.id}>
            <legend>
              <span className="mono">
                {String(index + 1).padStart(2, '0')} · {LAYER_LABELS[decision.layer]}
              </span>
              <strong>{decision.label}</strong>
              <span>{decision.question}</span>
            </legend>
            <div className="arch-options">
              {decision.options.map((option) => {
                const checked = build[decision.id] === option.id
                return (
                  <label className={`arch-option ${checked ? 'is-selected' : ''}`} key={option.id}>
                    <input
                      type="radio"
                      name={`arch-${level.id}-${decision.id}`}
                      value={option.id}
                      checked={checked}
                      onChange={() => onChange(decision.id, option.id)}
                    />
                    <span className="arch-option-body">
                      <span className="arch-option-head">
                        <b>{option.label}</b>
                        <span className="arch-option-cost">
                          {option.effect.costMonthly > 0
                            ? `${money(option.effect.costMonthly)}/мес`
                            : 'без доплат'}
                        </span>
                      </span>
                      <span className="arch-option-summary">{option.summary}</span>
                      <span className="arch-option-facts">
                        {optionFacts(decision, option).map((fact) => (
                          <i key={fact}>{fact}</i>
                        ))}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="arch-builder-footer">
        <p>
          {complete
            ? 'Все решения приняты. Симуляция проверит SLA, бюджет и инциденты.'
            : `Осталось решений: ${level.decisions.length - selectedCount}.`}
        </p>
        <div className="arch-builder-actions">
          <button type="button" className="button button-quiet" onClick={onReset}>
            Сбросить
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={onRun}
            disabled={!complete}
          >
            Запустить симуляцию <ArrowIcon />
          </button>
        </div>
      </div>
    </section>
  )
}

function ScoreBreakdownPanel({ simulation }: { simulation: Simulation }) {
  const items = [
    { id: 'sla', label: 'SLA', value: simulation.breakdown.sla, max: 50 },
    { id: 'economy', label: 'Экономика', value: simulation.breakdown.economy, max: 20 },
    { id: 'resilience', label: 'Отказоустойчивость', value: simulation.breakdown.resilience, max: 18 },
    { id: 'simplicity', label: 'Простота', value: simulation.breakdown.simplicity, max: 12 },
  ]
  return (
    <div className="arch-breakdown">
      <span className="mono">Из чего сложился счёт</span>
      {items.map((item) => (
        <div className="arch-score-row" key={item.id}>
          <span>{item.label}</span>
          <span className="arch-score-track" aria-hidden="true">
            <i style={{ width: `${(item.value / item.max) * 100}%` }} />
          </span>
          <b>
            {item.value.toFixed(1).replace('.', ',')} / {item.max}
          </b>
        </div>
      ))}
      {simulation.stars === 0 && (
        <p className="arch-report-note">
          SLA не выполнен: итоговый счёт ограничен 45 баллами, уровень не зачтён.
        </p>
      )}
    </div>
  )
}

function ResultPanel({
  level,
  simulation,
  bestScore,
  nextUnlocked,
  onEdit,
  onBack,
  onNext,
  resultRef,
}: {
  level: Level
  simulation: Simulation
  bestScore: number
  nextUnlocked: boolean
  onEdit: () => void
  onBack: () => void
  onNext: () => void
  resultRef: RefObject<HTMLElement | null>
}) {
  const passed = simulation.stars > 0
  const isBoss = level.id === ARCH_TOTAL_LEVELS
  const heading = !passed
    ? 'SLA не выполнен'
    : simulation.stars === 3
      ? isBoss
        ? 'Чёрная пятница пережита'
        : 'Архипелаг держит'
      : simulation.stars === 2
        ? 'Работает, но запас тонкий'
        : 'SLA есть, но стек спорный'

  return (
    <section
      className={`panel result-panel arch-result ${passed ? 'is-correct' : 'is-wrong'}`}
      aria-labelledby="arch-result-title"
      ref={resultRef}
      tabIndex={-1}
    >
      <p className="visually-hidden" role="status" aria-live="polite">
        {passed
          ? `SLA выполнен. ${simulation.stars} из 3 звёзд. Счёт ${simulation.score} из 100.`
          : `SLA не выполнен. Уровень не зачтён. Счёт ${simulation.score} из 100.`}
      </p>
      <div className="result-top">
        <div>
          <span className="mono">{passed ? 'SLA выполнен' : 'SLA не выполнен'}</span>
          <h2 id="arch-result-title">{heading}</h2>
        </div>
        <div className="result-score">
          <strong>{simulation.score}</strong>
          <span>/ 100</span>
        </div>
      </div>

      <div className="result-stars">
        <StarRow stars={simulation.stars} />
        <span>
          {simulation.stars === 0
            ? 'Уровень не зачтён — исправь конфигурацию'
            : `${simulation.stars} из 3 звёзд · лучший результат ${bestScore}/100`}
        </span>
      </div>

      {simulation.failures.length > 0 && (
        <p className="arch-failures">
          Не сходится: {simulation.failures.join(', ')}. Отчёт ниже показывает, какое
          решение дало просадку.
        </p>
      )}

      <p className="result-why">
        {passed
          ? level.debrief
          : level.hint}
      </p>

      <div className="arch-result-facts" aria-label="Итог симуляции">
        <span>
          <b>{simulation.successRate.toFixed(2).replace('.', ',')}%</b> успешных
        </span>
        <span>
          <b>{simulation.p95Ms} мс</b> p95
        </span>
        <span>
          <b>{simulation.availability.toFixed(2).replace('.', ',')}%</b> доступность
        </span>
        <span>
          <b>{money(simulation.monthlyCost)}</b> в месяц
        </span>
      </div>

      <div className="result-actions">
        {passed ? (
          <>
            <button
              type="button"
              className="button button-primary"
              onClick={isBoss ? onBack : onNext}
              disabled={!isBoss && !nextUnlocked}
            >
              {isBoss ? 'К карте' : 'Следующий уровень'} <ArrowIcon />
            </button>
            <button type="button" className="button button-secondary" onClick={onEdit}>
              Переиграть конфигурацию
            </button>
            {!isBoss && (
              <button type="button" className="button button-quiet" onClick={onBack}>
                К карте
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" className="button button-primary" onClick={onEdit}>
              Изменить конфигурацию <ArrowIcon />
            </button>
            <button type="button" className="button button-secondary" onClick={onBack}>
              К карте
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function ReportPanel({ level, simulation }: { level: Level; simulation: Simulation }) {
  const metrics = [
    { label: 'Успешные', value: `${simulation.successRate.toFixed(2).replace('.', ',')}%` },
    { label: 'p95', value: `${simulation.p95Ms} мс` },
    { label: 'Доступность', value: `${simulation.availability.toFixed(2).replace('.', ',')}%` },
    { label: 'Смета', value: money(simulation.monthlyCost) },
    { label: 'Зоны отказа', value: String(simulation.zones) },
    { label: 'Сложность', value: `${simulation.complexity} / ${level.target.maxComplexity}` },
  ]

  return (
    <section className="panel arch-report" aria-labelledby="arch-report-title">
      <div className="panel-label">
        <span className="mono">Отчёт симуляции</span>
        <span className="mono">
          пик {simulation.peakRps.toLocaleString('ru-RU')} rps
        </span>
      </div>
      <h2 id="arch-report-title">Что показала проверка</h2>
      <div className="arch-metrics">
        {metrics.map((metric) => (
          <div className="arch-metric" key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
          </div>
        ))}
      </div>

      <div className="arch-report-section">
        <h3>SLA и бюджет</h3>
        <ul className="arch-checks">
          {simulation.checks.map((check) => (
            <li className={`arch-check ${check.pass ? 'is-pass' : 'is-fail'}`} key={check.id}>
              <span className="arch-check-icon">{check.pass ? <CheckIcon /> : <CheckIcon danger />}</span>
              <span className="arch-check-body">
                <span className="arch-check-head">
                  <b>{check.label}</b>
                  <span>
                    {formatCheckValue(check)} / цель {formatTarget(check)}
                  </span>
                </span>
                <span className="arch-check-track" aria-hidden="true">
                  <i style={{ width: `${Math.max(2, checkRatio(check) * 100)}%` }} />
                </span>
                <small>{check.pass ? 'выполнено' : 'ниже цели'}</small>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="arch-report-section">
        <h3>Инциденты</h3>
        <ol className="arch-events">
          {simulation.events.map((event) => (
            <li className={`arch-event is-${event.status}`} key={event.id}>
              <span className="mono">{event.time}</span>
              <span className="arch-event-body">
                <b>{event.title}</b>
                <span>{event.detail}</span>
              </span>
              <span className="arch-event-status">
                {event.status === 'passed'
                  ? 'пройдено'
                  : event.status === 'degraded'
                    ? 'деградация'
                    : 'отказ'}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="arch-report-section">
        <h3>Разбор счёта</h3>
        <ScoreBreakdownPanel simulation={simulation} />
        <p className="arch-report-note">
          Стоимость: {money(simulation.monthlyCost)} из {money(level.target.budget)}.
          {simulation.droppedRps > 0
            ? ` Потеряно ${simulation.droppedRps.toLocaleString('ru-RU')} rps в пике.`
            : ' В пике обслужено всё, что пришло.'}
        </p>
      </div>
    </section>
  )
}

function GameScreen({
  level,
  progress,
  onBack,
  onNext,
  onRecord,
}: {
  level: Level
  progress: ArchProgress
  onBack: () => void
  onNext: (levelId: number) => void
  onRecord: (levelId: number, outcome: RunOutcome) => void
}) {
  const [build, setBuild] = useState<Build>({})
  const [simulation, setSimulation] = useState<Simulation | null>(null)
  const [runs, setRuns] = useState(0)
  const startedAt = useRef(0)
  const builderRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLElement>(null)

  const cost = estimateCost(level, build)
  const selectedCount = level.decisions.filter((decision) =>
    decision.options.some((option) => option.id === build[decision.id]),
  ).length
  const stored = getArchLevelProgress(progress, level.id)
  const attemptCount = Math.max(runs, stored.attempts)
  const nextLevelId = Math.min(level.id + 1, ARCH_TOTAL_LEVELS)
  const nextUnlocked = isArchLevelUnlocked(progress, nextLevelId)

  useEffect(() => {
    if (!simulation) return
    scrollTo(resultRef.current)
    resultRef.current?.focus({ preventScroll: true })
  }, [simulation])

  function changeDecision(decisionId: string, optionId: string) {
    setSimulation(null)
    setBuild((current) => ({ ...current, [decisionId]: optionId }))
  }

  function runSimulation() {
    if (!isBuildComplete(level, build)) return
    const next = simulateLevel(level, build)
    const now = Date.now()
    if (startedAt.current === 0) startedAt.current = now
    setSimulation(next)
    setRuns((current) => current + 1)
    onRecord(level.id, {
      passed: next.stars > 0,
      stars: next.stars,
      score: next.score,
      timeMs: now - startedAt.current,
      costRatio: next.monthlyCost / level.target.budget,
    })
  }

  function editConfiguration() {
    setSimulation(null)
    window.requestAnimationFrame(() => {
      scrollTo(builderRef.current)
      builderRef.current?.focus({ preventScroll: true })
    })
  }

  function resetBuild() {
    setBuild({})
    setSimulation(null)
  }

  return (
    <div className="app-shell game-shell arch-shell">
      <button
        type="button"
        className="arch-skip"
        onClick={() => {
          const main = document.getElementById('arch-main')
          main?.focus()
          scrollTo(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <button
          type="button"
          className="back-link"
          onClick={onBack}
          aria-label="Вернуться к карте архипелага"
        >
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Уровень {String(level.id).padStart(2, '0')} / 12</span>
          <span className="top-sep" aria-hidden="true">·</span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className={`move-counter ${cost > level.target.budget ? 'is-empty' : ''}`}>
            {money(cost)} / {money(level.target.budget)}
          </span>
        </div>
      </header>

      <main id="arch-main" tabIndex={-1}>
        <section className="game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {level.subtitle}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус карты</span>
            <strong>
              {stored.status === 'completed' ? 'Закрыта' : simulation ? 'Разбор' : 'В работе'}
            </strong>
            <span>
              {attemptCount === 0
                ? 'симуляций ещё не было'
                : `${attemptCount} ${plural(attemptCount, ['симуляция', 'симуляции', 'симуляций'])}`}
            </span>
          </div>
        </section>

        <div className="game-layout">
          <div className="game-main">
            <section className="panel arch-brief">
              <div className="panel-label">
                <span className="mono">Брифинг</span>
                <span className="mono">
                  {level.decisions.length} {plural(level.decisions.length, ['решение', 'решения', 'решений'])}
                </span>
              </div>
              <p className="brief-text">{level.brief}</p>
              <ul className="arch-constraints">
                {level.constraints.map((constraint) => (
                  <li key={constraint}>{constraint}</li>
                ))}
              </ul>
              <details className="arch-incident-plan">
                <summary>
                  План инцидентов · {level.events.length}{' '}
                  {plural(level.events.length, ['сценарий', 'сценария', 'сценариев'])}
                </summary>
                <ol>
                  {level.events.map((incident) => (
                    <li key={incident.id}>
                      <span className="mono">{incident.time}</span>
                      <span>
                        <b>{incident.title}</b>
                        <span>{incident.detail}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </details>
              <div className="arch-brief-meters">
                <div className="arch-target-card">
                  <span className="mono">Цель SLA</span>
                  <TargetList level={level} />
                </div>
                <DemandChart level={level} />
              </div>
            </section>

            <section className="panel arch-topology" aria-labelledby="arch-topology-title">
              <div className="panel-label">
                <span className="mono">Топология</span>
                <span className="mono">
                  {selectedCount}/{level.decisions.length} выбрано
                </span>
              </div>
              <h2 id="arch-topology-title">Карта архипелага</h2>
              <IslandMap level={level} build={build} />
              <TopologyChain level={level} build={build} />
            </section>

            {!simulation ? (
              <Builder
                level={level}
                build={build}
                onChange={changeDecision}
                onRun={runSimulation}
                onReset={resetBuild}
                builderRef={builderRef}
              />
            ) : (
              <>
                <ResultPanel
                  level={level}
                  simulation={simulation}
                  bestScore={Math.max(stored.bestScore, simulation.score)}
                  nextUnlocked={nextUnlocked}
                  onEdit={editConfiguration}
                  onBack={onBack}
                  onNext={() => onNext(nextLevelId)}
                  resultRef={resultRef}
                />
                <ReportPanel level={level} simulation={simulation} />
              </>
            )}
          </div>

          <aside className="game-aside">
            <section className="aside-card">
              <span className="mono">Смета и цель</span>
              <h2>Бюджет под контролем</h2>
              <BudgetMeter cost={cost} budget={level.target.budget} />
              <div className="aside-progress">
                <div className="aside-progress-label">
                  <span>Решения</span>
                  <strong>
                    {selectedCount}/{level.decisions.length}
                  </strong>
                </div>
                <div className="aside-meter" aria-hidden="true">
                  <span
                    style={{ width: `${(selectedCount / level.decisions.length) * 100}%` }}
                  />
                </div>
              </div>
              <p className="aside-note">
                {cost > level.target.budget
                  ? 'Смета уже превышена. Симуляция покажет, сколько это стоит в звёздах.'
                  : 'Бюджет — это тоже SLA. Перерасход снижает счёт так же, как простой.'}
              </p>
            </section>

            <section className="aside-card arch-aside-targets">
              <span className="mono">Контракт</span>
              <h2>Что обещано</h2>
              <TargetList level={level} />
              <p className="aside-note">
                {stored.status === 'completed'
                  ? `Лучший результат: ${stored.bestScore}/100, ${stored.stars}★.`
                  : 'Уровень зачтётся только при выполненном SLA.'}
              </p>
            </section>

            <section className="aside-card aside-quote">
              <span className="mono">Правило</span>
              <p>«Надёжность — это не самый дорогой компонент, а самое слабое звено.»</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Archipelago · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function LockedScreen({
  level,
  onBack,
}: {
  level: Level
  onBack: () => void
}) {
  return (
    <div className="app-shell arch-shell">
      <header className="topbar">
        <button type="button" className="back-link" onClick={onBack}>
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Уровень {String(level.id).padStart(2, '0')} / 12</span>
        </div>
        <div className="topbar-actions" />
      </header>
      <main className="arch-locked">
        <section className="panel">
          <span className="mono">Доступ закрыт</span>
          <h1>Сначала пройди предыдущий остров</h1>
          <p>
            Уровень «{level.title}» откроется после выполнения SLA на уровне{' '}
            {level.id - 1}. Прогресс хранится локально.
          </p>
          <button type="button" className="button button-primary" onClick={onBack}>
            Вернуться к карте <ArrowIcon />
          </button>
        </section>
      </main>
    </div>
  )
}

function ImportDialog({
  candidate,
  error,
  onMerge,
  onReplace,
  onCancel,
}: {
  candidate: ArchProgress | null
  error: string
  onMerge: () => void
  onReplace: () => void
  onCancel: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    const focusable = dialog?.querySelector<HTMLElement>('button')
    focusable?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const nodes = Array.from(
        dialog.querySelectorAll<HTMLElement>('button, [href], input, select, textarea'),
      ).filter((node) => !node.hasAttribute('disabled'))
      if (nodes.length === 0) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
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
  }, [onCancel])

  const completed = candidate ? getArchCompletedCount(candidate) : 0
  const stars = candidate ? getArchTotalStars(candidate) : 0

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        className="modal arch-import"
        role="dialog"
        aria-modal="true"
        aria-labelledby="arch-import-title"
        ref={dialogRef}
      >
        <span className="mono">Импорт прогресса</span>
        <h2 id="arch-import-title">{error ? 'Файл не подошёл' : 'Проверь перед импортом'}</h2>
        {error ? (
          <>
            <p className="modal-error" role="alert">
              {error}
            </p>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={onCancel}>
                Закрыть
              </button>
            </div>
          </>
        ) : candidate ? (
          <>
            <p className="modal-copy">
              Найдено {completed} {plural(completed, ['уровень', 'уровня', 'уровней'])} и{' '}
              {stars} {plural(stars, ['звезда', 'звезды', 'звёзд'])}. Слияние сохранит лучшие
              результаты, замена перезапишет текущий прогресс.
            </p>
            <div className="import-summary">
              {archipelagoLevels.slice(0, 6).map((level) => {
                const imported = candidate.games.archipelago.levels[String(level.id)]
                return (
                  <span key={level.id}>
                    {String(level.id).padStart(2, '0')} ·{' '}
                    {imported?.status === 'completed'
                      ? `${imported.stars}★ / ${imported.bestScore}`
                      : '—'}
                  </span>
                )
              })}
            </div>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={onMerge}>
                Слить
              </button>
              <button type="button" className="button button-secondary" onClick={onReplace}>
                Заменить
              </button>
              <button type="button" className="button button-quiet" onClick={onCancel}>
                Отмена
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}

export default function GameApp() {
  const [progress, setProgress] = useState<ArchProgress>(() => loadArchProgress())
  const [route, setRoute] = useState<ArchRoute>(() => readRoute())
  const [importCandidate, setImportCandidate] = useState<ArchProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const importTrigger = useRef<HTMLElement | null>(null)

  useEffect(() => {
    saveArchProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [route])

  useEffect(() => {
    if (route.name === 'play') {
      const level = archipelagoLevels.find((item) => item.id === route.level)
      document.title = level ? `${level.title} — Archipelago — SkillForge` : 'Archipelago — SkillForge'
    } else {
      document.title = 'Archipelago — SkillForge'
    }
  }, [route])

  const activeLevel = useMemo(() => {
    if (route.name !== 'play') return null
    return archipelagoLevels.find((level) => level.id === route.level) ?? null
  }, [route])

  const openLevel = (levelId: number) => {
    if (!isArchLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  const goHub = () => {
    window.location.hash = HUB_HASH
  }

  const openImport = () => {
    importTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setImportError('')
    fileInput.current?.click()
  }

  function closeImport() {
    setImportCandidate(null)
    setImportError('')
    window.requestAnimationFrame(() => importTrigger.current?.focus())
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
      setImportCandidate(parseArchProgress(text))
      setImportError('')
    } catch (error) {
      setImportCandidate(null)
      setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!importCandidate) return
    setProgress((current) =>
      mode === 'replace' ? importCandidate : mergeArchProgress(current, importCandidate),
    )
    closeImport()
  }

  function exportProgress() {
    const blob = new Blob([serializeArchProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-archipelago-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function resetProgress() {
    if (window.confirm('Сбросить прогресс Archipelago? Это действие нельзя отменить.')) {
      setProgress(resetArchProgress())
    }
  }

  const dialogOpen = Boolean(importCandidate) || Boolean(importError)

  return (
    <>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        aria-label="Импорт файла прогресса Archipelago"
        tabIndex={-1}
      />

      {route.name === 'play' && activeLevel ? (
        isArchLevelUnlocked(progress, activeLevel.id) ? (
          <GameScreen
            key={activeLevel.id}
            level={activeLevel}
            progress={progress}
            onBack={goHub}
            onNext={openLevel}
            onRecord={(levelId, outcome) =>
              setProgress((current) => recordArchRun(current, levelId, outcome))
            }
          />
        ) : (
          <LockedScreen level={activeLevel} onBack={goHub} />
        )
      ) : (
        <Hub
          progress={progress}
          onPlay={openLevel}
          onExport={exportProgress}
          onImport={openImport}
          onReset={resetProgress}
        />
      )}

      {dialogOpen && (
        <ImportDialog
          candidate={importCandidate}
          error={importError}
          onMerge={() => applyImport('merge')}
          onReplace={() => applyImport('replace')}
          onCancel={() => {
            closeImport()
          }}
        />
      )}

      {route.name === 'hub' && !dialogOpen && progress.games.archipelago.levels['12']?.status === 'completed' && (
        <span className="visually-hidden" role="status">
          Все двенадцать уровней пройдены.
        </span>
      )}
    </>
  )
}

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { ChartData, Level, Progress, ScoreResult } from './types'

const PromptForgeArcade = lazy(() => import('./prompt-forge/PromptForgeArcade'))
const SignalHunt = lazy(() => import('./arcade/SignalHunt'))
const ProductTycoon = lazy(() => import('./arcade/ProductTycoon'))
const ZeroDayMap = lazy(() => import('./arcade/ZeroDayMap'))
const ArchipelagoArcade = lazy(() => import('./arcade/ArchipelagoGame'))
const BridgeGapArcade = lazy(() => import('./arcade/BridgeGapGame'))
const DataQueryArcade = lazy(() => import('./arcade/DataQueryGame'))
const MLFlowArcade = lazy(() => import('./arcade/MLFlowPipe'))
const LegacyMazeArcade = lazy(() => import('./arcade/LegacyMaze'))
const CrisisBridgeArcade = lazy(() => import('./arcade/CrisisBridgeGame'))
const FlowFactoryArcade = lazy(() => import('./arcade/FlowFactoryGame'))
const CivicStackArcade = lazy(() => import('./arcade/CivicStackGame'))
const LearningLoopArcade = lazy(() => import('./arcade/LearningLoopGame'))
const ZeroDayApp = lazy(() => import('./games/zero-day/GameApp'))
const ArchipelagoApp = lazy(() => import('./games/archipelago/GameApp'))
const ProductPulseApp = lazy(() => import('./games/product-pulse/GameApp'))
const MlFlowApp = lazy(() => import('./games/ml-flow/GameApp'))
const LegacyMazeApp = lazy(() => import('./games/legacy-maze/GameApp'))
const FlowFactoryApp = lazy(() => import('./games/flow-factory/GameApp'))
const DataDetectiveApp = lazy(() => import('./games/data-detective/GameApp'))
const BridgeTheGapApp = lazy(() => import('./games/bridge-the-gap/GameApp'))
const CrisisBridgeApp = lazy(() => import('./games/crisis-bridge/GameApp'))
const CommsRelayApp = lazy(() => import('./games/comms-relay/GameApp'))
const TinyMachineApp = lazy(() => import('./games/tiny-machine/GameApp'))
const LogicGateLabApp = lazy(() => import('./games/logic-gate-lab/GameApp'))
const CivicStackApp = lazy(() => import('./games/civic-stack/GameApp'))
const VimQuestApp = lazy(() => import('./games/vim-quest/GameApp'))
const ComplianceQuestApp = lazy(() => import('./games/compliance-quest/GameApp'))
const DomainDetectiveApp = lazy(() => import('./games/domain-detective/GameApp'))
const LearningLoopApp = lazy(() => import('./games/learning-loop/GameApp'))
import { chapters, levels, TOTAL_LEVELS } from './levels'
import { MAX_CHECKS, scoreLevel } from './scoring'
import {
  GAME_ID,
  getChapterCompleted,
  getChapterStars,
  getCompletedCount,
  getLevelProgress,
  getNextLevel,
  getTotalStars,
  isLevelUnlocked,
  loadProgress,
  mergeProgress,
  parseImportedProgress,
  recordCompletion,
  resetProgress,
  saveProgress,
  serializeProgress,
} from './progress'

type Route = { name: 'hub' } | { name: 'play'; level: number }

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
}

function playHash(level: number): string {
  return `#/play/${level}`
}

function formatValue(value: number, format: ChartData['format']): string {
  if (format === 'percent') return `${value.toLocaleString('ru-RU')}%`
  return value.toLocaleString('ru-RU')
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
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

function LockIcon() {
  return (
    <svg className="lock-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg className="arrow-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function Chart({ chart }: { chart: ChartData }) {
  const width = 720
  const height = 280
  const padding = { top: 26, right: 20, bottom: 54, left: 46 }
  const plotWidth = width - padding.left - padding.right
  const plotHeight = height - padding.top - padding.bottom
  const maxValue = Math.max(...chart.series.flatMap((series) => series.values), 1)
  const max = maxValue * 1.18
  const groupWidth = plotWidth / chart.labels.length
  const barGap = 4
  const barWidth = Math.max(8, (groupWidth - 18) / chart.series.length - barGap)
  const colors = ['#d65a3a', '#0e6f6b', '#a2761c', '#2d5d89']

  return (
    <figure className="chart-card">
      <div className="chart-heading">
        <h3>{chart.title}</h3>
        <span className="mono">{chart.unit ?? 'данные'}</span>
      </div>
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${chart.title}. ${chart.series
          .map(
            (series) =>
              `${series.label}: ${series.values
                .map((value) => formatValue(value, chart.format))
                .join(', ')}`,
          )
          .join('. ')}`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = padding.top + plotHeight - tick * plotHeight
          return (
            <g key={tick}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                className="chart-grid"
              />
              <text x={padding.left - 10} y={y + 4} textAnchor="end" className="chart-axis">
                {formatValue(Math.round(max * tick), chart.format)}
              </text>
            </g>
          )
        })}
        {chart.labels.map((label, labelIndex) => {
          const groupX = padding.left + labelIndex * groupWidth
          const groupCenter = groupX + groupWidth / 2
          return (
            <g key={label}>
              {chart.series.map((series, seriesIndex) => {
                const value = series.values[labelIndex] ?? 0
                const barHeight = (value / max) * plotHeight
                const totalBarsWidth = chart.series.length * (barWidth + barGap) - barGap
                const x =
                  groupCenter -
                  totalBarsWidth / 2 +
                  seriesIndex * (barWidth + barGap)
                const y = padding.top + plotHeight - barHeight
                return (
                  <g key={series.label}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={Math.max(barHeight, 1)}
                      rx={3}
                      fill={series.color ?? colors[seriesIndex % colors.length]}
                    />
                    {chart.series.length <= 2 && (
                      <text
                        x={x + barWidth / 2}
                        y={Math.max(y - 6, 12)}
                        textAnchor="middle"
                        className="chart-value"
                      >
                        {formatValue(value, chart.format)}
                      </text>
                    )}
                  </g>
                )
              })}
              <text
                x={groupCenter}
                y={height - 24}
                textAnchor="middle"
                className="chart-label"
              >
                {label}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="chart-mobile" aria-label={`${chart.title}: данные по периодам`}>
        {chart.labels.map((label, labelIndex) => (
          <div className="mobile-chart-row" key={label}>
            <span className="mobile-chart-label">{label}</span>
            <div className="mobile-chart-series-list">
              {chart.series.map((series, seriesIndex) => {
                const value = series.values[labelIndex] ?? 0
                return (
                  <div className="mobile-chart-series" key={series.label}>
                    <span>{series.label}</span>
                    <span className="mobile-track">
                      <i
                        style={{
                          width: `${Math.max(2, (value / max) * 100)}%`,
                          background: series.color ?? colors[seriesIndex % colors.length],
                        }}
                      />
                    </span>
                    <b>{formatValue(value, chart.format)}</b>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="chart-legend">
        {chart.series.map((series, index) => (
          <span key={series.label}>
            <i style={{ background: series.color ?? colors[index % colors.length] }} />
            {series.label}
          </span>
        ))}
      </div>
      <details className="data-table">
        <summary>Показать данные таблицей</summary>
        <table>
          <thead>
            <tr>
              <th>Период</th>
              {chart.series.map((series) => (
                <th key={series.label}>{series.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chart.labels.map((label, index) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {chart.series.map((series) => (
                  <td key={series.label}>{formatValue(series.values[index] ?? 0, chart.format)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

function MetricCard({ metric }: { metric: Level['metrics'][number] }) {
  return (
    <div className={`metric metric-${metric.tone}`}>
      <span>{metric.label}</span>
      <strong>{metric.value}</strong>
      <small>{metric.delta}</small>
    </div>
  )
}

function LevelCard({
  level,
  progress,
  onPlay,
}: {
  level: Level
  progress: Progress
  onPlay: (id: number) => void
}) {
  const state = getLevelProgress(progress, level.id)
  const unlocked = isLevelUnlocked(progress, level.id)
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

function Hub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: Progress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getCompletedCount(progress)
  const stars = getTotalStars(progress)
  const next = getNextLevel(progress)
  const pct = Math.round((completed / TOTAL_LEVELS) * 100)
  const achievements = progress.games[GAME_ID]?.achievements ?? []

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#/" aria-label="Signal / Noise — в меню">
          <span className="brand-mark">S/N</span>
          <span>
            <b>Signal / Noise</b>
            <small>SkillForge · data literacy</small>
          </span>
        </a>
        <div className="topbar-actions">
          <button type="button" className="button button-quiet" onClick={onImport}>
            Импорт
          </button>
          <button type="button" className="button button-quiet" onClick={onExport}>
            Экспорт
          </button>
        </div>
      </header>

      <main>
        <section className="hub-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 уровней · 3 главы · JSON-прогресс</span>
            <h1>
              Данные не врут.
              <br />
              <em>Люди — да.</em>
            </h1>
            <p className="hero-lead">
              Разбери 12 рабочих кейсов: метрики, искажения и AI-выводы. Выбирай проверки,
              отделяй сигнал от шума и защищай решение перед «советом директоров».
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {completed === TOTAL_LEVELS ? 'Переиграть финал' : completed > 0 ? 'Продолжить' : 'Начать дело'}
                <ArrowIcon />
              </button>
              <a className="button button-ghost" href="#how">
                Как играть
              </a>
              <a className="button button-ghost" href="#/arcade/signal">
                Аркада
              </a>
              <a className="button button-ghost" href="#games">
                Другие игры
              </a>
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
                <strong>{pct}%</strong>
                <span>прогресс</span>
              </div>
            </div>
          </div>
          <aside className="hero-case">
            <span className="mono">Правило игры</span>
            <h2>Сначала данные. Потом вывод.</h2>
            <p>
              У тебя три проверки на уровень. Каждая стоит хода. Две релевантные проверки
              дают шанс на три звезды, пустые — снижают счёт.
            </p>
            <div className="case-meter">
              <span>Аналитический бюджет</span>
              <strong>3 проверки</strong>
            </div>
            <ul className="case-list">
              <li>Читай метрики и график.</li>
              <li>Выбирай, что проверить.</li>
              <li>Ставь диагноз и защищай его.</li>
            </ul>
          </aside>
        </section>

        <section className="section game-shelf" id="games">
          <div className="section-head">
            <span className="section-label">Портфель</span>
            <div>
              <h2>Другие игры SkillForge</h2>
              <p>
                Один навык — одна игра. Прогресс каждой хранится локально, у каждой свой
                JSON-экспорт.
              </p>
            </div>
          </div>
          <div className="game-grid">
            <a className="game-card" href="#/prompt-forge">
              <span className="game-card-index">01</span>
              <div className="game-card-body">
                <span className="mono">Промпты · агенты</span>
                <h3>Prompt Forge</h3>
                <p>
                  Собери промпт из модулей: роль, контекст, tools, guardrails. Три теста
                  покажут, где он ломается.
                </p>
                <span className="game-card-meta">12 уровней · 3 главы · 3–5 слотов</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/zero-day">
              <span className="game-card-index">02</span>
              <div className="game-card-body">
                <span className="mono">Инциденты · 152-ФЗ</span>
                <h3>Zero Day: Office</h3>
                <p>
                  Фишинг, шифровальщик и проверка регулятора. Решай в ролях SOC, инженера,
                  юриста и коммуникаций.
                </p>
                <span className="game-card-meta">12 инцидентов · 3 главы · 4 роли</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/archipelago">
              <span className="game-card-index">03</span>
              <div className="game-card-body">
                <span className="mono">Архитектура · облака</span>
                <h3>Archipelago</h3>
                <p>
                  Спроектируй сервис, переживи скачок трафика и отказ зоны, уложись в SLA
                  и бюджет.
                </p>
                <span className="game-card-meta">12 уровней · SLA · стоимость</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/product-pulse">
              <span className="game-card-index">04</span>
              <div className="game-card-body">
                <span className="mono">Продукт · метрики</span>
                <h3>Product Pulse</h3>
                <p>
                  Веди продукт от интервью до совета директоров: MVP, A/B, retention,
                  CAC/LTV.
                </p>
                <span className="game-card-meta">12 уровней · 37 решений · босс</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/ml-flow">
              <span className="game-card-index">05</span>
              <div className="game-card-body">
                <span className="mono">Данные · ML</span>
                <h3>ML Flow</h3>
                <p>
                  Собери пайплайн без утечек и переобучения: признаки, модель, метрика,
                  мониторинг и стоимость.
                </p>
                <span className="game-card-meta">12 уровней · 3 главы · 36 тестов</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/legacy-maze">
              <span className="game-card-index">06</span>
              <div className="game-card-body">
                <span className="mono">Миграция · RU-стек</span>
                <h3>Legacy Maze</h3>
                <p>
                  Переведи три системы на российский стек: волны, зависимости, бюджет,
                  152-ФЗ и 187-ФЗ.
                </p>
                <span className="game-card-meta">12 уровней · 3 системы · 40 решений</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/flow-factory">
              <span className="game-card-index">07</span>
              <div className="game-card-body">
                <span className="mono">Производство · симуляция</span>
                <h3>Flow Factory</h3>
                <p>
                  Построй линию, найди узкое место, переживи сбой и уложись в стоимость,
                  энергию и пропускную способность.
                </p>
                <span className="game-card-meta">12 миссий · 8 ресурсов · 20 событий</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/data-detective">
              <span className="game-card-index">08</span>
              <div className="game-card-body">
                <span className="mono">SQL · расследования</span>
                <h3>Data Detective</h3>
                <p>
                  Собери запрос, найди аномалию в грязной базе, собери улики и защити
                  вывод в суде.
                </p>
                <span className="game-card-meta">12 уровней · 3 дела · SQL</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/bridge-the-gap">
              <span className="game-card-index">09</span>
              <div className="game-card-body">
                <span className="mono">Коммуникации · аудитории</span>
                <h3>Bridge the Gap</h3>
                <p>
                  Объясни техническое решение инженеру, продакту, финансам и клиенту — и
                  проверь, что тебя поняли.
                </p>
                <span className="game-card-meta">12 уровней · 3 главы · босс</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/crisis-bridge">
              <span className="game-card-index">10</span>
              <div className="game-card-body">
                <span className="mono">Инциденты · роли</span>
                <h3>Crisis Bridge</h3>
                <p>
                  Спаси инцидент в hotseat: у каждой роли свой дашборд, runbook и таймер.
                </p>
                <span className="game-card-meta">12 сценариев · 4 роли · 15 минут</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/comms-relay">
              <span className="game-card-index">11</span>
              <div className="game-card-body">
                <span className="mono">Связь · hotseat</span>
                <h3>Comms Relay</h3>
                <p>
                  Передай факты между станциями, не потеряв смысл; сигнал идёт по линии,
                  ошибки видны на схеме.
                </p>
                <span className="game-card-meta">12 смен · 4 станции · 15 минут</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/tiny-machine">
              <span className="game-card-index">12</span>
              <div className="game-card-body">
                <span className="mono">Алгоритмы · робот</span>
                <h3>Tiny Machine</h3>
                <p>
                  Собери программу офисного робота из блоков: движение, циклы, условия,
                  память.
                </p>
                <span className="game-card-meta">12 уровней · 12 инструкций · VM</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/logic-gate-lab">
              <span className="game-card-index">13</span>
              <div className="game-card-body">
                <span className="mono">Логика · схемы</span>
                <h3>Logic Gate Lab</h3>
                <p>
                  Собери схему из вентилей, проверь таблицу истинности и дойди до
                  мини-процессора.
                </p>
                <span className="game-card-meta">12 уровней · 10 вентилей · 40 тестов</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/civic-stack">
              <span className="game-card-index">14</span>
              <div className="game-card-body">
                <span className="mono">Город · платформа</span>
                <h3>Civic Stack</h3>
                <p>
                  Расставь сервисы по районам, запусти день и удержи SLA, бюджет и
                  доступность.
                </p>
                <span className="game-card-meta">12 сценариев · 6 сервисов · 30 событий</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/vim-quest">
              <span className="game-card-index">15</span>
              <div className="game-card-body">
                <span className="mono">Инструменты · Vim</span>
                <h3>Vim Quest</h3>
                <p>
                  Реальные Vim-команды в песочнице: движение, правки, visual, макросы.
                </p>
                <span className="game-card-meta">12 уровней · 30 задач · песочница</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/compliance-quest">
              <span className="game-card-index">16</span>
              <div className="game-card-body">
                <span className="mono">Регуляторика · AI</span>
                <h3>Compliance Quest</h3>
                <p>
                  Классифицируй AI-систему, собери улики и выдержи аудит.
                </p>
                <span className="game-card-meta">12 дел · 40 утверждений · аудитор</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/domain-detective">
              <span className="game-card-index">17</span>
              <div className="game-card-body">
                <span className="mono">Домен · аналитика</span>
                <h3>Domain Detective</h3>
                <p>Сигналы и когорты на доске дела: fraud, churn, watchlist.</p>
                <span className="game-card-meta">12 дел · 3 домена · precision</span>
              </div>
              <ArrowIcon />
            </a>
            <a className="game-card" href="#/games/learning-loop">
              <span className="game-card-index">18</span>
              <div className="game-card-body">
                <span className="mono">Обучение · семестр</span>
                <h3>Learning Loop</h3>
                <p>Календарь, энергия и интервальные повторения до экзамена.</p>
                <span className="game-card-meta">12 недель · 3 главы · босс</span>
              </div>
              <ArrowIcon />
            </a>
          </div>
        </section>

        <section className="section" id="progress">
          <div className="section-head">
            <span className="section-label">Дело №001</span>
            <div>
              <h2>Карта расследования</h2>
              <p>
                Каждая глава добавляет новый тип искажения. Финальный уровень — защита
                решения перед советом директоров.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </div>
          <div className="chapters">
            {chapters.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getChapterCompleted(progress, chapter.id)}/4 · {getChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {levels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <LevelCard key={level.id} level={level} progress={progress} onPlay={onPlay} />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как читать дело</h2>
              <p>Никаких лекций до игры. Один экран — одно решение.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Смотри данные</h3>
              <p>Метрики, график и вопрос. Не спеши с выводом: проверь, что именно изменилось.</p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Выбирай проверки</h3>
              <p>Три хода на уровень. Проверки дают улики, но не все из них релевантны.</p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Защищай диагноз</h3>
              <p>Выбери объяснение и действие. Ошибка не блокирует — она объясняет, что проверить.</p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Твой прогресс живёт локально</h2>
              <p>
                Никаких аккаунтов и серверов. Экспортируй JSON, чтобы перенести прогресс на
                другое устройство, или импортируй и продолжить с лучшего результата.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span key={achievement} className="achievement">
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
        <span>Signal / Noise · SkillForge</span>
        <span>12 уровней · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function achievementLabel(id: string): string {
  const labels: Record<string, string> = {
    'first-analysis': 'Первый сигнал',
    'metrics-skeptic': 'Скептик метрик',
    'bias-hunter': 'Охотник за искажениями',
    'board-ready': 'Готов к совету',
    'perfect-signal': 'Идеальный сигнал',
  }
  return labels[id] ?? id
}

function GameScreen({
  level,
  progress,
  onBack,
  onComplete,
  onNext,
}: {
  level: Level
  progress: Progress
  onBack: () => void
  onComplete: (levelId: number, result: ScoreResult, timeMs: number) => void
  onNext: (levelId: number) => void
}) {
  const [phase, setPhase] = useState<'brief' | 'investigate' | 'diagnose' | 'followup' | 'result'>(
    'brief',
  )
  const [selectedChecks, setSelectedChecks] = useState<string[]>([])
  const [diagnosisId, setDiagnosisId] = useState('')
  const [followUpId, setFollowUpId] = useState('')
  const [result, setResult] = useState<ScoreResult | null>(null)
  const [attempts, setAttempts] = useState(0)
  const startedAt = useRef(0)
  const recorded = useRef(false)
  const decisionRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const target =
      phase === 'result'
        ? resultRef.current
        : phase === 'diagnose' || phase === 'followup'
          ? decisionRef.current
          : null
    if (!target) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }, [phase])

  const movesLeft = MAX_CHECKS - selectedChecks.length
  const canDiagnose = selectedChecks.length >= 2
  const stored = getLevelProgress(progress, level.id)
  const selectedCheckObjects = level.checks.filter((check) => selectedChecks.includes(check.id))
  const isBoss = Boolean(level.followUp)
  const selectedDiagnosis = level.diagnosis.find((option) => option.id === diagnosisId)
  const selectedFollowUp = level.followUp?.options.find((option) => option.id === followUpId)

  function start() {
    startedAt.current = Date.now()
    setPhase('investigate')
  }

  function toggleCheck(id: string) {
    if (phase !== 'investigate') return
    if (selectedChecks.includes(id) || movesLeft === 0) return
    setSelectedChecks((current) => [...current, id])
  }

  function openDiagnosis() {
    if (!canDiagnose) return
    setPhase('diagnose')
  }

  function finish(nextResult: ScoreResult) {
    setResult(nextResult)
    setPhase('result')
    setAttempts((current) => current + 1)
    if (nextResult.correct && !recorded.current) {
      recorded.current = true
      onComplete(level.id, nextResult, Date.now() - startedAt.current)
    }
  }

  function submitDiagnosis() {
    if (!diagnosisId) return
    if (!selectedDiagnosis?.correct) {
      finish(scoreLevel(level, selectedChecks, diagnosisId))
      return
    }
    if (level.followUp) {
      setPhase('followup')
      return
    }
    finish(scoreLevel(level, selectedChecks, diagnosisId))
  }

  function submitFollowUp() {
    if (!followUpId) return
    finish(scoreLevel(level, selectedChecks, diagnosisId, followUpId))
  }

  function retry() {
    setPhase('brief')
    setSelectedChecks([])
    setDiagnosisId('')
    setFollowUpId('')
    setResult(null)
    recorded.current = false
    startedAt.current = Date.now()
  }

  const nextLevelId = Math.min(level.id + 1, TOTAL_LEVELS)
  const nextUnlocked = isLevelUnlocked(progress, nextLevelId)

  return (
    <div className="app-shell game-shell">
      <header className="topbar">
        <button type="button" className="back-link" onClick={onBack} aria-label="Вернуться к карте уровней">
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Уровень {String(level.id).padStart(2, '0')} / 12</span>
          <span className="top-sep" aria-hidden="true">·</span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className={`move-counter ${movesLeft === 0 ? 'is-empty' : ''}`}>
            {movesLeft} {plural(movesLeft, ['проверка', 'проверки', 'проверок'])}
          </span>
        </div>
      </header>

      <main>
        <section className="game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {level.skill === 'data' ? 'данные' : level.skill === 'critical' ? 'критическое мышление' : 'AI и решения'}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус дела</span>
            <strong>
              {stored.status === 'completed' ? 'Закрыто' : phase === 'result' ? 'Разбор' : 'В работе'}
            </strong>
            <span>{attempts > 0 ? `попыток: ${attempts}` : 'первая попытка'}</span>
          </div>
        </section>

        <div className="game-layout">
          <div className="game-main">
            <section className="panel brief-panel">
              <div className="panel-label">
                <span className="mono">Брифинг</span>
                <span className="mono">~{isBoss ? '15–20' : '8–12'} минут</span>
              </div>
              <p className="brief-text">{level.brief}</p>
              <h2 className="case-question">{level.question}</h2>
              <div className="metrics">
                {level.metrics.map((metric) => (
                  <MetricCard key={metric.label} metric={metric} />
                ))}
              </div>
            </section>

            <Chart chart={level.chart} />

            {phase === 'brief' && (
              <section className="panel start-panel">
                <div>
                  <span className="mono">Твой ход</span>
                  <h2>Начни с проверки гипотез</h2>
                  <p>
                    У тебя {MAX_CHECKS} проверки. Выбирай те, которые помогут отличить причину
                    от совпадения.
                  </p>
                </div>
                <button type="button" className="button button-primary" onClick={start}>
                  Начать анализ <ArrowIcon />
                </button>
              </section>
            )}

            {phase !== 'brief' && phase !== 'result' && (
              <section className="panel checks-panel">
                <div className="panel-label">
                  <span className="mono">Проверки</span>
                  <span className="mono">{selectedChecks.length}/{MAX_CHECKS} использовано</span>
                </div>
                <div className="check-grid">
                  {level.checks.map((check) => {
                    const used = selectedChecks.includes(check.id)
                    const disabled = used || movesLeft === 0 || phase !== 'investigate'
                    return (
                      <button
                        type="button"
                        key={check.id}
                        className={`check-button ${used ? 'is-used' : ''} ${
                          check.relevant && used ? 'is-relevant' : ''
                        }`}
                        onClick={() => toggleCheck(check.id)}
                        disabled={disabled}
                        aria-pressed={used}
                      >
                        <span className="check-label">
                          {used ? <CheckIcon /> : <span className="check-dot" aria-hidden="true" />}
                          {check.label}
                        </span>
                        <small>{used ? check.result : check.hint}</small>
                      </button>
                    )
                  })}
                </div>
                <div className="check-footer">
                  <p>
                    {canDiagnose
                      ? 'Достаточно улик для диагноза. Можно проверить ещё или перейти к выводу.'
                      : 'Нужно минимум 2 проверки, чтобы поставить диагноз.'}
                  </p>
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={openDiagnosis}
                    disabled={!canDiagnose}
                  >
                    Поставить диагноз <ArrowIcon />
                  </button>
                </div>
              </section>
            )}

            {phase === 'diagnose' && (
              <section className="panel decision-panel" ref={decisionRef} tabIndex={-1}>
                <div className="panel-label">
                  <span className="mono">Диагноз</span>
                  <span className="mono">одна попытка</span>
                </div>
                <h2>Что здесь происходит?</h2>
                <div className="option-list">
                  {level.diagnosis.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={`option-button ${diagnosisId === option.id ? 'is-selected' : ''}`}
                      onClick={() => setDiagnosisId(option.id)}
                      aria-pressed={diagnosisId === option.id}
                    >
                      <span className="option-radio" aria-hidden="true" />
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={submitDiagnosis}
                  disabled={!diagnosisId}
                >
                  Подтвердить диагноз <ArrowIcon />
                </button>
              </section>
            )}

            {phase === 'followup' && level.followUp && (
              <section className="panel decision-panel" ref={decisionRef} tabIndex={-1}>
                <div className="panel-label">
                  <span className="mono">Совет директоров</span>
                  <span className="mono">финальный вопрос</span>
                </div>
                <h2>{level.followUp.prompt}</h2>
                <div className="option-list">
                  {level.followUp.options.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={`option-button ${followUpId === option.id ? 'is-selected' : ''}`}
                      onClick={() => setFollowUpId(option.id)}
                      aria-pressed={followUpId === option.id}
                    >
                      <span className="option-radio" aria-hidden="true" />
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={submitFollowUp}
                  disabled={!followUpId}
                >
                  Защитить решение <ArrowIcon />
                </button>
              </section>
            )}

            {phase === 'result' && result && (
              <section
                className={`panel result-panel ${result.correct ? 'is-correct' : 'is-wrong'}`}
                role="status"
                aria-live="polite"
                ref={resultRef}
                tabIndex={-1}
              >
                <div className="result-top">
                  <div>
                    <span className="mono">{result.correct ? 'Диагноз верный' : 'Диагноз неверный'}</span>
                    <h2>
                      {result.correct
                        ? result.stars === 3
                          ? 'Сигнал найден'
                          : 'Верно, но можно чище'
                        : 'Вывод не сходится с данными'}
                    </h2>
                  </div>
                  <div className="result-score">
                    <strong>{result.score}</strong>
                    <span>/ 100</span>
                  </div>
                </div>
                <div className="result-stars">
                  <StarRow stars={result.stars} />
                  <span>
                    {result.relevantChecks}{' '}
                    {plural(result.relevantChecks, [
                      'релевантная проверка',
                      'релевантные проверки',
                      'релевантных проверок',
                    ])}{' '}
                    · {result.wrongChecks}{' '}
                    {plural(result.wrongChecks, ['пустая', 'пустые', 'пустых'])}
                  </span>
                </div>
                <p className="result-why">
                  {result.correct
                    ? level.diagnosis.find((option) => option.correct)?.why
                    : selectedDiagnosis?.why}
                </p>
                {level.followUp && result.correct && (
                  <p className={`followup-result ${result.followUpCorrect ? 'good' : 'bad'}`}>
                    {result.followUpCorrect
                      ? `Действие верное: ${selectedFollowUp?.why}`
                      : `Диагноз верный, но действие выбрано неверно. ${selectedFollowUp?.why}`}
                  </p>
                )}
                <p className="result-debrief">{level.debrief}</p>
                <div className="result-actions">
                  {result.correct ? (
                    <>
                      {level.id < TOTAL_LEVELS && (
                        <button
                          type="button"
                          className="button button-primary"
                          onClick={() => onNext(nextLevelId)}
                          disabled={!nextUnlocked}
                        >
                          Следующий уровень <ArrowIcon />
                        </button>
                      )}
                      <button type="button" className="button button-secondary" onClick={onBack}>
                        К карте
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="button button-primary" onClick={retry}>
                        Разобрать заново
                      </button>
                      <button type="button" className="button button-secondary" onClick={onBack}>
                        К карте
                      </button>
                    </>
                  )}
                </div>
              </section>
            )}
          </div>

          <aside className="game-aside">
            <section className="aside-card">
              <span className="mono">Дело</span>
              <h2>Что известно</h2>
              <p className="aside-objective">{level.objective}</p>
              <div className="aside-progress">
                <div className="aside-progress-label">
                  <span>Проверки</span>
                  <strong>
                    {selectedChecks.length}/{MAX_CHECKS}
                  </strong>
                </div>
                <div className="aside-meter" aria-hidden="true">
                  <span style={{ width: `${(selectedChecks.length / MAX_CHECKS) * 100}%` }} />
                </div>
              </div>
              <ul className="evidence-list">
                {selectedCheckObjects.length === 0 && (
                  <li className="evidence-empty">Пока пусто. Выбери проверку слева.</li>
                )}
                {selectedCheckObjects.map((check) => (
                  <li key={check.id}>
                    <CheckIcon />
                    <span>{check.result}</span>
                  </li>
                ))}
              </ul>
              <p className="aside-note">
                {movesLeft > 0
                  ? `Осталось проверок: ${movesLeft}.`
                  : 'Проверки закончились. Пора ставить диагноз.'}
              </p>
            </section>
            <section className="aside-card aside-quote">
              <span className="mono">Правило</span>
              <p>«Если вывод можно сделать без данных, это не анализ. Это мнение.»</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Прогресс сохраняется локально · JSON v1</span>
      </footer>
    </div>
  )
}

function SignalApp() {
  const [progress, setProgress] = useState<Progress>(() => loadProgress())
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [importCandidate, setImportCandidate] = useState<Progress | null>(null)
  const [importError, setImportError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    saveProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHashChange)
    if (!window.location.hash) window.location.hash = '#/'
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const activeLevel = useMemo(() => {
    if (route.name !== 'play') return null
    return levels.find((level) => level.id === route.level) ?? null
  }, [route])

  function playLevel(levelId: number) {
    if (!isLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function goHub() {
    window.location.hash = '#/'
  }

  function completeLevel(levelId: number, result: ScoreResult, timeMs: number) {
    setProgress((current) => recordCompletion(current, levelId, result, timeMs))
  }

  function exportProgress() {
    const blob = new Blob([serializeProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-signal-noise-progress.json'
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
      setImportCandidate(parseImportedProgress(text))
      setImportError('')
    } catch (error) {
      setImportCandidate(null)
      setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!importCandidate) return
    setProgress((current) => (mode === 'replace' ? importCandidate : mergeProgress(current, importCandidate)))
    setImportCandidate(null)
    setImportError('')
  }

  function reset() {
    if (window.confirm('Сбросить весь прогресс Signal / Noise? Это действие нельзя отменить.')) {
      setProgress(resetProgress())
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
        aria-label="Импорт файла прогресса"
        tabIndex={-1}
      />

      {activeLevel && isLevelUnlocked(progress, activeLevel.id) ? (
        <GameScreen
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
        />
      )}

      {dialogOpen && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-title"
          >
            <span className="mono">Импорт прогресса</span>
            <h2 id="import-title">{importError ? 'Файл не подошёл' : 'Проверь перед импортом'}</h2>
            {importError ? (
              <p className="modal-error">{importError}</p>
            ) : importCandidate ? (
              <>
                <p className="modal-copy">
                  Найдено {Object.keys(importCandidate.games[GAME_ID]?.levels ?? {}).length}{' '}
                  {plural(
                    Object.keys(importCandidate.games[GAME_ID]?.levels ?? {}).length,
                    ['уровень', 'уровня', 'уровней'],
                  )}
                  . Можно слить с текущим прогрессом или заменить его.
                </p>
                <div className="import-summary">
                  {levels.slice(0, 4).map((level) => {
                    const imported = importCandidate.games[GAME_ID]?.levels[String(level.id)]
                    return (
                      <span key={level.id}>
                        {String(level.id).padStart(2, '0')} ·{' '}
                        {imported ? `${imported.stars}★ / ${imported.bestScore}` : '—'}
                      </span>
                    )
                  })}
                </div>
                <div className="modal-actions">
                  <button type="button" className="button button-primary" onClick={() => applyImport('merge')}>
                    Слить
                  </button>
                  <button type="button" className="button button-secondary" onClick={() => applyImport('replace')}>
                    Заменить
                  </button>
                  <button type="button" className="button button-quiet" onClick={() => setImportCandidate(null)}>
                    Отмена
                  </button>
                </div>
              </>
            ) : null}
            {importError && (
              <div className="modal-actions">
                <button type="button" className="button button-primary" onClick={() => setImportError('')}>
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

function RootApp() {
  const [hash, setHash] = useState(() => window.location.hash || '#/')

  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#/')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const arcade = [
      ['#/arcade/signal', 'Signal Hunt'],
      ['#/arcade/product-tycoon', 'Product Tycoon'],
      ['#/arcade/zero-day', 'Zero Day: Crisis Map'],
      ['#/arcade/archipelago', 'Archipelago Arcade'],
      ['#/arcade/bridge-gap', 'Bridge the Gap Arcade'],
      ['#/arcade/data-detective', 'Data Detective Arcade'],
      ['#/arcade/ml-flow', 'ML Flow Arcade'],
      ['#/arcade/legacy-maze', 'Legacy Maze Arcade'],
      ['#/arcade/crisis-bridge', 'Crisis Bridge Arcade'],
      ['#/arcade/flow-factory', 'Flow Factory Arcade'],
      ['#/arcade/civic-stack', 'Civic Stack Arcade'],
      ['#/arcade/learning-loop', 'Learning Loop Arcade'],
    ] as const
    const arcadeMatch = arcade.find(([prefix]) => hash.startsWith(prefix))
    if (arcadeMatch) {
      document.title = `${arcadeMatch[1]} — SkillForge`
      return
    }
    const title = hash.startsWith('#/arcade/signal')
      ? 'Signal Hunt — SkillForge'
      : hash.startsWith('#/arcade/product-tycoon')
        ? 'Product Tycoon — SkillForge'
        : hash.startsWith('#/arcade/zero-day')
          ? 'Zero Day: Crisis Map — SkillForge'
          : hash.startsWith('#/prompt-forge')
        ? 'Prompt Forge — SkillForge'
      : hash.startsWith('#/games/zero-day')
        ? 'Zero Day: Office — SkillForge'
        : hash.startsWith('#/games/archipelago')
          ? 'Archipelago — SkillForge'
          : hash.startsWith('#/games/product-pulse')
            ? 'Product Pulse — SkillForge'
            : hash.startsWith('#/games/ml-flow')
              ? 'ML Flow — SkillForge'
              : hash.startsWith('#/games/legacy-maze')
                ? 'Legacy Maze — SkillForge'
                : hash.startsWith('#/games/flow-factory')
                  ? 'Flow Factory — SkillForge'
                  : hash.startsWith('#/games/data-detective')
                    ? 'Data Detective — SkillForge'
                    : hash.startsWith('#/games/bridge-the-gap')
                      ? 'Bridge the Gap — SkillForge'
                      : hash.startsWith('#/games/crisis-bridge')
                        ? 'Crisis Bridge — SkillForge'
                        : hash.startsWith('#/games/comms-relay')
                          ? 'Comms Relay — SkillForge'
                          : hash.startsWith('#/games/tiny-machine')
                            ? 'Tiny Machine — SkillForge'
                            : hash.startsWith('#/games/logic-gate-lab')
                              ? 'Logic Gate Lab — SkillForge'
                              : hash.startsWith('#/games/civic-stack')
                                ? 'Civic Stack — SkillForge'
                                : hash.startsWith('#/games/vim-quest')
                                  ? 'Vim Quest — SkillForge'
                                  : hash.startsWith('#/games/compliance-quest')
                                    ? 'Compliance Quest — SkillForge'
                                    : hash.startsWith('#/games/domain-detective')
                                      ? 'Domain Detective — SkillForge'
                                      : hash.startsWith('#/games/learning-loop')
                                        ? 'Learning Loop — SkillForge'
                                        : 'Signal / Noise — SkillForge'
    document.title = title
  }, [hash])

  const game = hash.startsWith('#/arcade/signal')
    ? <SignalHunt />
    : hash.startsWith('#/arcade/product-tycoon')
      ? <ProductTycoon />
      : hash.startsWith('#/arcade/zero-day')
        ? <ZeroDayMap />
        : hash.startsWith('#/arcade/archipelago')
          ? <ArchipelagoArcade />
          : hash.startsWith('#/arcade/bridge-gap')
            ? <BridgeGapArcade />
            : hash.startsWith('#/arcade/data-detective')
              ? <DataQueryArcade />
              : hash.startsWith('#/arcade/ml-flow')
                ? <MLFlowArcade />
                : hash.startsWith('#/arcade/legacy-maze')
                  ? <LegacyMazeArcade />
                  : hash.startsWith('#/arcade/crisis-bridge')
                    ? <CrisisBridgeArcade />
                    : hash.startsWith('#/arcade/flow-factory')
                      ? <FlowFactoryArcade />
                      : hash.startsWith('#/arcade/civic-stack')
                        ? <CivicStackArcade />
                        : hash.startsWith('#/arcade/learning-loop')
                          ? <LearningLoopArcade />
                          : hash.startsWith('#/prompt-forge')
      ? <PromptForgeArcade />
    : hash.startsWith('#/games/zero-day')
      ? <ZeroDayApp />
      : hash.startsWith('#/games/archipelago')
        ? <ArchipelagoApp />
        : hash.startsWith('#/games/product-pulse')
          ? <ProductPulseApp />
          : hash.startsWith('#/games/ml-flow')
            ? <MlFlowApp />
            : hash.startsWith('#/games/legacy-maze')
              ? <LegacyMazeApp />
              : hash.startsWith('#/games/flow-factory')
                ? <FlowFactoryApp />
                : hash.startsWith('#/games/data-detective')
                  ? <DataDetectiveApp />
                  : hash.startsWith('#/games/bridge-the-gap')
                    ? <BridgeTheGapApp />
                    : hash.startsWith('#/games/crisis-bridge')
                      ? <CrisisBridgeApp />
                      : hash.startsWith('#/games/comms-relay')
                        ? <CommsRelayApp />
                        : hash.startsWith('#/games/tiny-machine')
                          ? <TinyMachineApp />
                          : hash.startsWith('#/games/logic-gate-lab')
                            ? <LogicGateLabApp />
                            : hash.startsWith('#/games/civic-stack')
                              ? <CivicStackApp />
                              : hash.startsWith('#/games/vim-quest')
                                ? <VimQuestApp />
                                : hash.startsWith('#/games/compliance-quest')
                                  ? <ComplianceQuestApp />
                                  : hash.startsWith('#/games/domain-detective')
                                    ? <DomainDetectiveApp />
                                    : hash.startsWith('#/games/learning-loop')
                                      ? <LearningLoopApp />
                                      : null

  if (!game) return <SignalApp />

  return (
    <Suspense
      fallback={
        <div className="route-loading" role="status">
          <span className="mono">SkillForge</span>
          <p>Загружаем игру…</p>
        </div>
      }
    >
      {game}
    </Suspense>
  )
}

export default RootApp

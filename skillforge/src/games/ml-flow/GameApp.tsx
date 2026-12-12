import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import type {
  BlockEffect,
  Build,
  CaseResult,
  LevelProgress,
  MlFlowProgress,
  PipelineLevel,
  PipelineSimulation,
  RunOutcome,
  SlotCategory,
} from './types'
import { ML_FLOW_CHAPTERS, ML_FLOW_TOTAL_LEVELS, mlFlowLevels } from './levels'
import { estimateCost, isBuildComplete, simulateLevel } from './engine'
import {
  ML_FLOW_ACHIEVEMENT_LABELS,
  getMlFlowChapterCompleted,
  getMlFlowChapterStars,
  getMlFlowCompletedCount,
  getMlFlowLevelProgress,
  getMlFlowNextLevel,
  getMlFlowTotalStars,
  isMlFlowLevelUnlocked,
  loadMlFlowProgress,
  mergeMlFlowProgress,
  parseMlFlowProgress,
  recordMlFlowRun,
  resetMlFlowProgress,
  saveMlFlowProgress,
  serializeMlFlowProgress,
} from './progress'
import './styles.css'

type MlFlowRoute = { name: 'hub' } | { name: 'play'; level: number }

const HUB_HASH = '#/games/ml-flow'

const CATEGORY_LABELS: Record<SlotCategory, string> = {
  data: 'данные',
  features: 'признаки',
  model: 'модель',
  metric: 'метрика',
  release: 'запуск',
}

const EVENT_LABELS = {
  drift: 'Drift alert',
  cost: 'Cost spike',
  monitoring: 'Quality alert',
  rollback: 'Rollback',
} as const

function readRoute(): MlFlowRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/ml-flow\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= ML_FLOW_TOTAL_LEVELS) return { name: 'play', level }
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

function decimal(value: number): string {
  return value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : `−${Math.abs(value)}`
}

function chapterName(chapter: 1 | 2 | 3): string {
  return ML_FLOW_CHAPTERS.find((item) => item.id === chapter)?.name ?? 'Данные'
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function scrollToNode(node: HTMLElement | null): void {
  if (!node) return
  node.scrollIntoView({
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

function CheckIcon({ danger = false }: { danger?: boolean }) {
  return danger ? (
    <svg className="mlf-alert-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  ) : (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function EffectChips({ effect }: { effect: BlockEffect }) {
  const chips: { label: string; value: string; tone: string }[] = []
  if (effect.quality !== 0) {
    chips.push({
      label: 'качество',
      value: signed(effect.quality),
      tone: effect.quality > 0 ? 'good' : 'bad',
    })
  }
  if (effect.robustness !== 0) {
    chips.push({
      label: 'устойчивость',
      value: signed(effect.robustness),
      tone: effect.robustness > 0 ? 'good' : 'bad',
    })
  }
  if (effect.explanation !== 0) {
    chips.push({
      label: 'объяснимость',
      value: signed(effect.explanation),
      tone: effect.explanation > 0 ? 'good' : 'bad',
    })
  }
  chips.push({
    label: 'смета',
    value: effect.costMonthly > 0 ? `${money(effect.costMonthly)}/мес` : 'без доплат',
    tone: effect.costMonthly > 0 ? 'cost' : 'neutral',
  })

  return (
    <span className="mlf-effects">
      {chips.map((chip) => (
        <span className={`mlf-effect ${chip.tone}`} key={chip.label}>
          <span>{chip.label}</span>
          <b>{chip.value}</b>
        </span>
      ))}
    </span>
  )
}

function LevelCard({
  level,
  levelProgress,
  unlocked,
  onPlay,
}: {
  level: PipelineLevel
  levelProgress: LevelProgress
  unlocked: boolean
  onPlay: (id: number) => void
}) {
  const label =
    levelProgress.status === 'completed'
      ? `Уровень ${level.id}: ${level.title}. ${levelProgress.stars} из 3 звёзд, лучший счёт ${levelProgress.bestScore}.`
      : unlocked
        ? `Уровень ${level.id}: ${level.title}. Доступен.`
        : `Уровень ${level.id}: ${level.title}. Заблокирован.`

  return (
    <button
      type="button"
      className={`level-card mlf-level-card ${
        levelProgress.status === 'completed' ? 'is-completed' : ''
      } ${!unlocked ? 'is-locked' : ''}`}
      disabled={!unlocked}
      onClick={() => onPlay(level.id)}
      aria-label={label}
    >
      <span className="level-index">{String(level.id).padStart(2, '0')}</span>
      <span className="level-name">{level.title}</span>
      {unlocked ? (
        levelProgress.status === 'completed' ? (
          <StarRow stars={levelProgress.stars} />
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
      <span className="mlf-level-sub">
        {level.subtitle}
        {levelProgress.status === 'completed' ? ` · ${levelProgress.bestScore}/100` : ''}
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
  progress: MlFlowProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getMlFlowCompletedCount(progress)
  const stars = getMlFlowTotalStars(progress)
  const next = getMlFlowNextLevel(progress)
  const achievements = progress.games['ml-flow']?.achievements ?? []
  const allDone = completed === ML_FLOW_TOTAL_LEVELS

  function jump(id: string) {
    scrollToNode(document.getElementById(id))
  }

  return (
    <div className="app-shell mlf-shell">
      <button
        type="button"
        className="mlf-skip"
        onClick={() => {
          const main = document.getElementById('mlf-main')
          main?.focus()
          scrollToNode(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <a className="brand" href={HUB_HASH} aria-label="ML Flow — на карту">
          <span className="brand-mark">MF</span>
          <span>
            <b>ML Flow</b>
            <small>SkillForge · ML pipeline</small>
          </span>
        </a>
        <div className="topbar-actions">
          <a className="button button-quiet" href="#/">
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

      <main id="mlf-main" tabIndex={-1}>
        <section className="hub-hero mlf-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 уровней · 3 главы · 3 теста на сборку</span>
            <h1>
              Собери пайплайн,
              <br />
              <em>который не сломается в проде.</em>
            </h1>
            <p className="hero-lead">
              Данные, признаки, модель, метрика. Выбирай блоки, запускай тесты на трёх
              кейсах и объясняй, почему модель не течёт и не переобучается.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {allDone ? 'Переиграть запуск' : completed > 0 ? 'Продолжить сборку' : 'Начать сборку'}
                <ArrowIcon />
              </button>
              <button type="button" className="button button-ghost" onClick={() => jump('mlf-how')}>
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

          <aside className="hero-case mlf-hero-case">
            <span className="mono">Стенд ML Flow</span>
            <h2>Один пайплайн. Три проверки.</h2>
            <p>
              На каждом уровне три теста: данные, обобщение и цена решения. Красный тест
              называет конкретную поломку, а не «попробуй ещё».
            </p>
            <div className="mlf-hero-pipe" aria-hidden="true">
              <span>данные</span>
              <i>→</i>
              <span>признаки</span>
              <i>→</i>
              <span>модель</span>
              <i>→</i>
              <span>метрика</span>
            </div>
            <ul className="case-list">
              <li>Выбери по одному блоку в каждый слот.</li>
              <li>Запусти три теста и прочитай причины.</li>
              <li>Доведи качество, устойчивость и смету до 80+.</li>
            </ul>
            <div className="mlf-hero-facts">
              <span>детерминированный симулятор</span>
              <span>без API и аккаунтов</span>
            </div>
          </aside>
        </section>

        <section className="section" id="mlf-progress">
          <div className="section-head">
            <span className="section-label">Стенд №006</span>
            <div>
              <h2>Маршрут пайплайна</h2>
              <p>
                Три главы: грязные данные, честная модель и продакшн. Финальный запуск
                требует решений из всех глав.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / ML_FLOW_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {ML_FLOW_CHAPTERS.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getMlFlowChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getMlFlowChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {mlFlowLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <LevelCard
                        key={level.id}
                        level={level}
                        levelProgress={getMlFlowLevelProgress(progress, level.id)}
                        unlocked={isMlFlowLevelUnlocked(progress, level.id)}
                        onPlay={onPlay}
                      />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="mlf-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как собрать пайплайн</h2>
              <p>Никаких лекций до теста. Три кейса покажут, где именно ломается сборка.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Собери слоты</h3>
              <p>
                В каждом слоте три блока: данные, признаки, модель, метрика. У блока видна
                цена и вклад в качество, устойчивость и объяснимость.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Прогони тесты</h3>
              <p>
                Три кейса проверяют утечки, дисбаланс, обобщение и стоимость. Падение
                называет конкретную проблему — например, утечку целевой переменной.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Доведи до 80+</h3>
              <p>
                Итог — качество, устойчивость, стоимость и объяснимость. 80+ даёт три
                звезды. Дешёвая сборка может проиграть, а сложная — не окупиться.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Стенд помнит только локально</h2>
              <p>
                Никаких аккаунтов и серверов. Экспортируй JSON и перенеси прогресс; импорт
                сохраняет лучший результат и не ломает текущий профиль.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" role="group" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span className="achievement" key={achievement}>
                      {ML_FLOW_ACHIEVEMENT_LABELS[achievement] ?? achievement}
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
        <span>ML Flow · SkillForge</span>
        <span>12 уровней · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function DatasetPreview({ level }: { level: PipelineLevel }) {
  return (
    <div className="mlf-dataset">
      <div className="mlf-dataset-head">
        <div>
          <span className="mono">Датасет</span>
          <h3>{level.dataset.name}</h3>
        </div>
        <span className="mlf-dataset-size">{level.dataset.sizeLabel}</span>
      </div>
      <p className="mlf-dataset-task">
        {level.dataset.task}. Цель: <code>{level.dataset.target}</code>.
      </p>
      <div className="mlf-table-wrap">
        <table className="mlf-table">
          <caption className="visually-hidden">
            Пример строк датасета «{level.dataset.name}», синтетические данные
          </caption>
          <thead>
            <tr>
              {level.dataset.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {level.dataset.rows.map((row, rowIndex) => (
              <tr key={`${level.dataset.id}-${rowIndex}`}>
                {row.map((cell, cellIndex) => (
                  <td key={`${rowIndex}-${cellIndex}`}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mlf-dataset-note">{level.dataset.note}</p>
    </div>
  )
}

function CaseBrief({ result, index }: { result: PipelineLevel['cases'][number]; index: number }) {
  return (
    <article className="mlf-case-brief">
      <div className="mlf-case-brief-head">
        <span className="mono">Тест {index + 1}</span>
        <span className="mlf-case-tag">{result.title}</span>
      </div>
      <p>{result.scenario}</p>
      <small>Цель: {result.goal}</small>
    </article>
  )
}

function EventCard({ level }: { level: PipelineLevel }) {
  if (!level.event) return null
  return (
    <div className={`mlf-event mlf-event-${level.event.kind}`}>
      <div className="mlf-event-head">
        <span className="mono">{EVENT_LABELS[level.event.kind]}</span>
        <span>{level.event.signal}</span>
      </div>
      <h3>{level.event.title}</h3>
      <p>{level.event.detail}</p>
    </div>
  )
}

function MetricCards({ simulation }: { simulation: PipelineSimulation }) {
  return (
    <div className="mlf-metrics">
      <div className="metric mlf-metric">
        <span>Качество</span>
        <strong>{simulation.quality} / 100</strong>
        <div className="mlf-mini-meter" aria-hidden="true">
          <span style={{ width: `${simulation.quality}%` }} />
        </div>
        <small>как модель решает задачу</small>
      </div>
      <div className="metric mlf-metric">
        <span>Устойчивость</span>
        <strong>{simulation.robustness} / 100</strong>
        <div className="mlf-mini-meter is-robust" aria-hidden="true">
          <span style={{ width: `${simulation.robustness}%` }} />
        </div>
        <small>что будет на новых данных</small>
      </div>
      <div className="metric mlf-metric">
        <span>Стоимость</span>
        <strong>{money(simulation.costMonthly)}/мес</strong>
        <div className="mlf-mini-meter is-cost" aria-hidden="true">
          <span style={{ width: `${simulation.costScore}%` }} />
        </div>
        <small>
          эффективность {decimal(simulation.costScore)} / 100 · бюджет{' '}
          {money(simulation.budget)}
        </small>
      </div>
      <div className="metric mlf-metric">
        <span>Объяснимость</span>
        <strong>{simulation.explanation} / 100</strong>
        <div className="mlf-mini-meter is-explain" aria-hidden="true">
          <span style={{ width: `${simulation.explanation}%` }} />
        </div>
        <small>можно ли защитить решение</small>
      </div>
    </div>
  )
}

function CaseResultCard({
  result,
  index,
}: {
  result: CaseResult
  index: number
}) {
  return (
    <article className={`mlf-report-case ${result.passed ? 'is-pass' : 'is-fail'}`}>
      <div className="mlf-report-case-head">
        <span className="mono">Тест {index + 1}</span>
        <span className={`mlf-status ${result.passed ? 'is-pass' : 'is-fail'}`}>
          {result.passed ? 'PASS' : 'FAIL'}
        </span>
      </div>
      <h3>{result.title}</h3>
      {result.passed ? (
        <p className="mlf-report-pass">
          <CheckIcon /> {result.reason}
        </p>
      ) : (
        <ul className="mlf-report-problems">
          {result.problems.map((problem) => (
            <li key={problem}>
              <CheckIcon danger />
              <span>{problem}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

function Report({
  level,
  simulation,
  runs,
  reportRef,
}: {
  level: PipelineLevel
  simulation: PipelineSimulation
  runs: number
  reportRef: RefObject<HTMLElement | null>
}) {
  const failed = simulation.cases.filter((item) => !item.passed).length
  const failedEvents = simulation.events.filter((event) => event.status === 'failed').length
  const statusLabel = simulation.passed
    ? 'все тесты зелёные'
    : failed > 0
      ? `${failed} из 3 тестов упали`
      : failedEvents > 0
        ? 'событие продакшна не обработано'
        : 'есть блокирующая проверка'
  const overBudget = simulation.costMonthly > simulation.budget
  const budgetLabel = overBudget
    ? `Перебор ${money(simulation.costMonthly - simulation.budget)}`
    : `Остаток ${money(simulation.budget - simulation.costMonthly)}`
  const meterWidth = Math.min(100, (simulation.costMonthly / simulation.budget) * 100)

  return (
    <section
      className={`panel mlf-report ${simulation.passed ? 'is-pass' : 'is-fail'}`}
      ref={reportRef}
      tabIndex={-1}
      aria-labelledby="mlf-report-title"
    >
      <div className="panel-label">
        <span className="mono">Отчёт стенда</span>
        <span className="mono">
          {statusLabel}
        </span>
      </div>
      <h2 id="mlf-report-title" className="mlf-report-title">
        {simulation.passed ? 'Сборка прошла проверки' : 'Сборка не прошла проверки'}
      </h2>
      <p className="mlf-report-lead">
        {simulation.passed
          ? 'Можно забирать результат или пересобрать пайплайн ради более высокой оценки.'
          : 'Исправь хотя бы одну причину ниже и запусти тесты снова. Метрики показывают цену текущей сборки.'}
      </p>

      <MetricCards simulation={simulation} />

      <div className="mlf-budget-block">
        <div className="mlf-budget-head">
          <span className="mono">Бюджет</span>
          <strong className={overBudget ? 'is-over' : ''}>{budgetLabel}</strong>
        </div>
        <div
          className={`mlf-meter ${overBudget ? 'is-over' : ''}`}
          role="progressbar"
          aria-label="Использование месячного бюджета"
          aria-valuemin={0}
          aria-valuemax={simulation.budget}
          aria-valuenow={Math.min(simulation.costMonthly, simulation.budget)}
          aria-valuetext={`${money(simulation.costMonthly)} из ${money(simulation.budget)}`}
        >
          <span style={{ width: `${meterWidth}%` }} />
        </div>
        <div className="mlf-budget-scale">
          <span>$0</span>
          <span>{money(simulation.budget)}</span>
        </div>
      </div>

      <div className="mlf-report-cases">
        {simulation.cases.map((result, index) => (
          <CaseResultCard key={result.caseId} result={result} index={index} />
        ))}
      </div>

      {simulation.events.length > 0 && (
        <div className="mlf-event-results">
          <span className="mono">События продакшна</span>
          {simulation.events.map((event) => (
            <div
              className={`mlf-event-result ${event.status === 'passed' ? 'is-pass' : 'is-fail'}`}
              key={event.id}
            >
              <strong>
                {event.status === 'passed' ? 'Обработано' : 'Пропущено'}: {event.title}
              </strong>
              <p>{event.detail}</p>
            </div>
          ))}
        </div>
      )}

      {simulation.leaks.length > 0 && (
        <div className="mlf-leaks">
          <span className="mono">Найденные утечки</span>
          <ul>
            {simulation.leaks.map((leak) => (
              <li key={leak.blockId}>
                <b>{leak.label}.</b> {leak.note}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!simulation.passed && (
        <p className="mlf-report-hint">
          {runs >= 2
            ? level.hint
            : 'Сначала поправь красный тест. Метрики качества без прохождения тестов не спасают.'}
        </p>
      )}
    </section>
  )
}

function ResultPanel({
  level,
  simulation,
  stored,
  nextLevelId,
  nextUnlocked,
  resultRef,
  onNext,
  onBack,
  onReset,
}: {
  level: PipelineLevel
  simulation: PipelineSimulation
  stored: LevelProgress
  nextLevelId: number
  nextUnlocked: boolean
  resultRef: RefObject<HTMLElement | null>
  onNext: (id: number) => void
  onBack: () => void
  onReset: () => void
}) {
  const isBoss = level.id === ML_FLOW_TOTAL_LEVELS
  return (
    <section
      className="panel result-panel is-correct mlf-result"
      ref={resultRef}
      tabIndex={-1}
      aria-labelledby="mlf-result-title"
      role="status"
    >
      <div className="result-top">
        <div>
          <span className="mono">Сборка прошла тесты</span>
          <h2 id="mlf-result-title">
            {simulation.stars === 3
              ? 'Пайплайн готов к защите'
              : simulation.stars === 2
                ? 'Работает, но есть цена'
                : 'Запускать можно, но рано'}
          </h2>
        </div>
        <div className="result-score">
          <strong>{simulation.score}</strong>
          <span>/ 100</span>
        </div>
      </div>

      <div className="result-stars">
        <StarRow stars={simulation.stars} />
        <span>
          {simulation.stars} из 3 · лучший результат {stored.bestScore}/100 ·{' '}
          {stored.attempts} {plural(stored.attempts, ['попытка', 'попытки', 'попыток'])}
        </span>
      </div>

      <div className="mlf-breakdown" aria-label="Из чего сложился счёт">
        <div>
          <span>Качество · 40%</span>
          <strong>{decimal(simulation.breakdown.quality)}</strong>
        </div>
        <div>
          <span>Устойчивость · 25%</span>
          <strong>{decimal(simulation.breakdown.robustness)}</strong>
        </div>
        <div>
          <span>Стоимость · 20%</span>
          <strong>{decimal(simulation.breakdown.cost)}</strong>
        </div>
        <div>
          <span>Объяснимость · 15%</span>
          <strong>{decimal(simulation.breakdown.explanation)}</strong>
        </div>
      </div>

      <p className="result-debrief">{level.debrief}</p>

      <details className="mlf-assumptions">
        <summary>Допущения симулятора</summary>
        <ul>
          {level.assumptions.map((assumption) => (
            <li key={assumption}>{assumption}</li>
          ))}
        </ul>
      </details>

      <div className="result-actions">
        <button
          type="button"
          className="button button-primary"
          onClick={() => (isBoss ? onBack() : onNext(nextLevelId))}
          disabled={!isBoss && !nextUnlocked}
        >
          {isBoss ? 'К карте' : 'Следующий уровень'} <ArrowIcon />
        </button>
        <button type="button" className="button button-secondary" onClick={onBack}>
          К карте
        </button>
        <button type="button" className="button button-quiet mlf-result-reset" onClick={onReset}>
          Пересобрать
        </button>
      </div>
    </section>
  )
}

function LevelScreen({
  level,
  progress,
  onBack,
  onRecord,
  onNext,
}: {
  level: PipelineLevel
  progress: MlFlowProgress
  onBack: () => void
  onRecord: (levelId: number, outcome: RunOutcome) => void
  onNext: (levelId: number) => void
}) {
  const [build, setBuild] = useState<Build>({})
  const [simulation, setSimulation] = useState<PipelineSimulation | null>(null)
  const [runs, setRuns] = useState(0)
  const reportRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLElement>(null)

  const stored = getMlFlowLevelProgress(progress, level.id)
  const nextLevelId = Math.min(level.id + 1, ML_FLOW_TOTAL_LEVELS)
  const nextUnlocked = isMlFlowLevelUnlocked(progress, nextLevelId)
  const liveCost = estimateCost(level, build)
  const overBudget = liveCost > level.budget
  const canRun = isBuildComplete(level, build)
  const selectedCount = level.slots.filter((slot) => Boolean(build[slot.id])).length
  const result = simulation?.passed ? simulation : null

  useEffect(() => {
    if (!simulation) return
    const target = simulation.passed ? resultRef.current : reportRef.current
    target?.focus({ preventScroll: true })
    scrollToNode(target)
  }, [simulation])

  function choose(slotId: string, optionId: string) {
    if (build[slotId] === optionId) return
    setBuild((current) => ({ ...current, [slotId]: optionId }))
    setSimulation(null)
  }

  function runTests() {
    if (!canRun) return
    const next = simulateLevel(level, build)
    setSimulation(next)
    setRuns((current) => current + 1)
    onRecord(level.id, {
      passed: next.passed,
      stars: next.stars,
      score: next.score,
      costRatio: next.costRatio,
    })
  }

  function resetBuild() {
    setBuild({})
    setSimulation(null)
  }

  const liveRatio = Math.min(100, (liveCost / level.budget) * 100)

  return (
    <div className="app-shell game-shell mlf-shell">
      <header className="topbar">
        <button type="button" className="back-link" onClick={onBack} aria-label="Вернуться к карте ML Flow">
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Уровень {String(level.id).padStart(2, '0')} / 12</span>
          <span className="top-sep" aria-hidden="true">·</span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className="move-counter">
            {selectedCount}/{level.slots.length} слотов
          </span>
        </div>
      </header>

      <main>
        <section className="game-hero mlf-game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {chapterName(level.chapter)}
              {level.boss ? ' · финальный запуск' : ''}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус стенда</span>
            <strong>
              {simulation
                ? simulation.passed
                  ? 'Готово'
                  : 'Есть падения'
                : stored.status === 'completed'
                  ? 'Закрыто'
                  : 'Сборка'}
            </strong>
            <span>
              {stored.attempts === 0
                ? 'попыток ещё не было'
                : `${stored.attempts} ${plural(stored.attempts, ['попытка', 'попытки', 'попыток'])}`}
            </span>
            {stored.status === 'completed' && (
              <span className="mlf-best">
                лучший {stored.bestScore}/100 · {stored.stars}★
              </span>
            )}
          </div>
        </section>

        <div className="game-layout">
          <div className="game-main">
            <section className="panel brief-panel mlf-brief">
              <div className="panel-label">
                <span className="mono">Брифинг</span>
                <span className="mono">
                  {level.slots.length} {plural(level.slots.length, ['слот', 'слота', 'слотов'])} · 3 теста
                </span>
              </div>
              <p className="brief-text">{level.brief}</p>
              <DatasetPreview level={level} />
              <EventCard level={level} />
              <div className="mlf-cases">
                {level.cases.map((testCase, index) => (
                  <CaseBrief key={testCase.id} result={testCase} index={index} />
                ))}
              </div>
            </section>

            <section className="panel mlf-builder" aria-labelledby="mlf-builder-title">
              <div className="panel-label">
                <span className="mono">Пайплайн</span>
                <span className="mono">
                  {selectedCount} / {level.slots.length} слотов заполнено
                </span>
              </div>
              <h2 id="mlf-builder-title" className="visually-hidden">
                Сборка пайплайна
              </h2>
              <div className={`mlf-pipeline ${level.slots.length === 5 ? 'is-five' : ''}`}>
                {level.slots.map((slot, slotIndex) => {
                  const selectedId = build[slot.id]
                  return (
                    <fieldset className="mlf-slot" key={slot.id}>
                      <legend className="mlf-slot-legend">
                        <span className="mlf-slot-index">{String(slotIndex + 1).padStart(2, '0')}</span>
                        {slot.label}
                      </legend>
                      <p className="mlf-slot-hint">{slot.hint}</p>
                      <div className="mlf-options">
                        {slot.options.map((option) => {
                          const active = selectedId === option.id
                          return (
                            <button
                              type="button"
                              className={`mlf-option ${active ? 'is-selected' : ''}`}
                              key={option.id}
                              aria-pressed={active}
                              onClick={() => choose(slot.id, option.id)}
                            >
                              <span className="mlf-option-head">
                                <span className="mlf-option-radio" aria-hidden="true">
                                  {active ? <CheckIcon /> : null}
                                </span>
                                <b>{option.label}</b>
                              </span>
                              <span className="mlf-option-summary">{option.summary}</span>
                              <EffectChips effect={option.effect} />
                            </button>
                          )
                        })}
                      </div>
                    </fieldset>
                  )
                })}
              </div>

              <div className="mlf-builder-footer">
                <p>
                  Смета:{' '}
                  <strong className={overBudget ? 'mlf-over' : ''}>{money(liveCost)}</strong> из{' '}
                  {money(level.budget)}
                  {overBudget ? ' · перебор' : ''}.{' '}
                  {canRun
                    ? 'Все слоты заполнены. Запускай тесты.'
                    : `Заполни ещё ${level.slots.length - selectedCount}.`}
                </p>
                <div className="mlf-builder-actions">
                  <button
                    type="button"
                    className="button button-quiet mlf-reset"
                    onClick={resetBuild}
                  >
                    Сбросить
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={runTests}
                    disabled={!canRun}
                  >
                    {simulation && !simulation.passed ? 'Запустить снова' : 'Запустить 3 теста'}
                    <ArrowIcon />
                  </button>
                </div>
              </div>
            </section>

            {simulation && (
              <Report
                level={level}
                simulation={simulation}
                runs={runs}
                reportRef={reportRef}
              />
            )}

            {result && (
              <ResultPanel
                level={level}
                simulation={result}
                stored={stored}
                nextLevelId={nextLevelId}
                nextUnlocked={nextUnlocked}
                resultRef={resultRef}
                onNext={onNext}
                onBack={onBack}
                onReset={resetBuild}
              />
            )}
          </div>

          <aside className="game-aside">
            <section className="aside-card mlf-budget-card">
              <span className="mono">Смета</span>
              <h2>
                {money(liveCost)}
                <small>/мес</small>
              </h2>
              <p className={overBudget ? 'mlf-aside-over' : 'mlf-aside-ok'}>
                {overBudget
                  ? `Перебор ${money(liveCost - level.budget)}`
                  : `Остаток ${money(level.budget - liveCost)}`}
              </p>
              <div className={`aside-meter ${overBudget ? 'is-over' : ''}`} aria-hidden="true">
                <span style={{ width: `${liveRatio}%` }} />
              </div>
              <div className="mlf-budget-scale">
                <span>$0</span>
                <span>{money(level.budget)}</span>
              </div>
              <div className="mlf-aside-progress">
                <div>
                  <span>Слоты</span>
                  <strong>
                    {selectedCount}/{level.slots.length}
                  </strong>
                </div>
                <div>
                  <span>Лучший</span>
                  <strong>{stored.status === 'completed' ? `${stored.bestScore}/100` : '—'}</strong>
                </div>
              </div>
            </section>

            <section className="aside-card">
              <span className="mono">Сборка</span>
              <h2>Текущий пайплайн</h2>
              <ol className="mlf-selected">
                {level.slots.map((slot) => {
                  const option = slot.options.find((item) => item.id === build[slot.id])
                  return (
                    <li key={slot.id}>
                      <span className={`mlf-selected-dot mlf-dot-${slot.category}`} aria-hidden="true" />
                      <span>
                        <span className="mlf-selected-label">{CATEGORY_LABELS[slot.category]}</span>
                        <b>{option?.label ?? 'не выбран'}</b>
                      </span>
                    </li>
                  )
                })}
              </ol>
              <p className="aside-note">
                {result
                  ? 'Результат сохранён. Можно пересобрать ради трёх звёзд.'
                  : simulation
                    ? 'Есть падения — прочитай причины в отчёте.'
                    : 'Сначала тесты, потом вывод. Красивая цифра на обучении ничего не доказывает.'}
              </p>
            </section>

            <section className="aside-card aside-quote">
              <span className="mono">Правило</span>
              <p>«Хороший пайплайн — это не самая сложная модель, а самая воспроизводимая.»</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>ML Flow · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

export default function MlFlowApp() {
  const [progress, setProgress] = useState<MlFlowProgress>(() => loadMlFlowProgress())
  const [route, setRoute] = useState<MlFlowRoute>(() => readRoute())
  const [candidate, setCandidate] = useState<MlFlowProgress | null>(null)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const triggerFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    saveMlFlowProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute())
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const activeLevel =
    route.name === 'play' ? mlFlowLevels.find((level) => level.id === route.level) ?? null : null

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
    if (!isMlFlowLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function hub() {
    window.location.hash = HUB_HASH
  }

  function record(levelId: number, outcome: RunOutcome) {
    setProgress((current) => recordMlFlowRun(current, levelId, outcome))
  }

  function exportProgress() {
    const blob = new Blob([serializeMlFlowProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-ml-flow-progress.json'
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
      setError('Файл больше 1 МБ.')
      return
    }
    try {
      setCandidate(parseMlFlowProgress(await file.text()))
      setError('')
    } catch (cause) {
      setCandidate(null)
      setError(cause instanceof Error ? cause.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) => (mode === 'replace' ? candidate : mergeMlFlowProgress(current, candidate)))
    setCandidate(null)
  }

  function reset() {
    if (window.confirm('Сбросить прогресс ML Flow?')) {
      setProgress(resetMlFlowProgress())
    }
  }

  return (
    <>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={importFile}
        aria-label="Импорт прогресса ML Flow"
        tabIndex={-1}
      />
      {activeLevel && isMlFlowLevelUnlocked(progress, activeLevel.id) ? (
        <LevelScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={hub}
          onRecord={record}
          onNext={play}
        />
      ) : (
        <Hub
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
            className="modal mlf-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mlf-import-title"
            ref={dialogRef}
          >
            <span className="mono">Импорт прогресса</span>
            <h2 id="mlf-import-title">{error ? 'Файл не подошёл' : 'Проверь перед импортом'}</h2>
            {error ? (
              <p className="modal-error">{error}</p>
            ) : candidate ? (
              <>
                <p className="modal-copy">
                  Найдено {Object.keys(candidate.games['ml-flow']?.levels ?? {}).length}{' '}
                  {plural(
                    Object.keys(candidate.games['ml-flow']?.levels ?? {}).length,
                    ['уровень', 'уровня', 'уровней'],
                  )}
                  . Можно слить с текущим прогрессом или заменить его.
                </p>
                <div className="modal-actions">
                  <button type="button" className="button button-primary" onClick={() => applyImport('merge')}>
                    Слить
                  </button>
                  <button type="button" className="button button-secondary" onClick={() => applyImport('replace')}>
                    Заменить
                  </button>
                  <button type="button" className="button button-quiet" onClick={() => setCandidate(null)}>
                    Отмена
                  </button>
                </div>
              </>
            ) : null}
            {error && (
              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => {
                    setError('')
                    setCandidate(null)
                  }}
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

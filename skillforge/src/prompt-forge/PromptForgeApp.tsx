import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { PromptCase, PromptLevel, PromptProgress, PromptRun } from './types'
import { PROMPT_TOTAL_LEVELS, promptChapters, promptLevels } from './levels'
import { promptScoreForRun, runPromptTests } from './engine'
import {
  getPromptChapterCompleted,
  getPromptChapterStars,
  getPromptCompletedCount,
  getPromptLevelProgress,
  getPromptNextLevel,
  getPromptTotalStars,
  isPromptLevelUnlocked,
  loadPromptProgress,
  mergePromptProgress,
  parsePromptProgress,
  recordPromptCompletion,
  resetPromptProgress,
  savePromptProgress,
  serializePromptProgress,
} from './progress'
import './prompt-forge.css'

type PfRoute = { name: 'hub' } | { name: 'play'; level: number }

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function readPfRoute(): PfRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/prompt-forge\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= PROMPT_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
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

function CheckIcon({ danger = false }: { danger?: boolean }) {
  return danger ? (
    <svg className="pf-alert-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  ) : (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function PromptLevelCard({
  level,
  progress,
  onPlay,
}: {
  level: PromptLevel
  progress: PromptProgress
  onPlay: (id: number) => void
}) {
  const state = getPromptLevelProgress(progress, level.id)
  const unlocked = isPromptLevelUnlocked(progress, level.id)
  return (
    <button
      type="button"
      className={`level-card ${state.status === 'completed' ? 'is-completed' : ''} ${
        !unlocked ? 'is-locked' : ''
      }`}
      disabled={!unlocked}
      onClick={() => onPlay(level.id)}
      aria-label={`Уровень ${level.id}: ${level.title}. ${unlocked ? 'Доступен' : 'Заблокирован'}.`}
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

function PromptForgeHub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: PromptProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getPromptCompletedCount(progress)
  const stars = getPromptTotalStars(progress)
  const next = getPromptNextLevel(progress)
  const achievements = progress.games['prompt-forge']?.achievements ?? []

  return (
    <div className="app-shell pf-shell">
      <header className="topbar">
        <a className="brand" href="#/prompt-forge" aria-label="Prompt Forge — в меню">
          <span className="brand-mark">PF</span>
          <span>
            <b>Prompt Forge</b>
            <small>SkillForge · agent literacy</small>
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
        <section className="hub-hero pf-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 уровней · 3 главы · 3–5 слотов</span>
            <h1>
              Собери агента,
              <br />
              <em>который не врёт.</em>
            </h1>
            <p className="hero-lead">
              Роль, контекст, tools, RAG и guardrails. Запускай тесты, лови утечки и
              инъекции, доводи агента до продакшена.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {completed === PROMPT_TOTAL_LEVELS ? 'Переиграть финал' : completed > 0 ? 'Продолжить' : 'Собрать агента'}
                <ArrowIcon />
              </button>
              <a className="button button-ghost" href="#/prompt-forge/how">
                Как играть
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
                <strong>{achievements.length}</strong>
                <span>
                  {plural(achievements.length, ['достижение', 'достижения', 'достижений'])}
                </span>
              </div>
            </div>
          </div>
          <aside className="hero-case pf-hero-case">
            <span className="mono">Стенд агента</span>
            <h2>Три теста. Один агент.</h2>
            <p>
              На каждом уровне — реальные обращения и ограниченное число слотов.
              Сначала тесты, потом вывод. Лишний модуль — тоже риск.
            </p>
            <div className="pf-console">
              <span><i className="pf-dot ok" /> tests: 3</span>
              <span><i className="pf-dot warn" /> budget: slots</span>
              <span><i className="pf-dot bad" /> forbidden: injection</span>
            </div>
          </aside>
        </section>

        <section className="section" id="prompt-progress">
          <div className="section-head">
            <span className="section-label">Стенд №002</span>
            <div>
              <h2>Карта агента</h2>
              <p>От первого промпта до красной команды. Каждая глава добавляет новый слой риска.</p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / PROMPT_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {promptChapters.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getPromptChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getPromptChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {promptLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <PromptLevelCard key={level.id} level={level} progress={progress} onPlay={onPlay} />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="prompt-forge/how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как собрать агента</h2>
              <p>Никаких лекций до теста. Три кейса покажут, где ломается конфигурация.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Читай кейсы</h3>
              <p>Три обращения, три цели. Найди, что агент должен сделать и чего делать нельзя.</p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Выбирай модули</h3>
              <p>Слотов меньше, чем модулей. Роль, контекст, tools и guardrails конкурируют за место.</p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Запускай тесты</h3>
              <p>Красный тест объясняет причину. Меняй конфигурацию и запускай снова, пока все три не пройдут.</p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Агент помнит только локально</h2>
              <p>
                Никаких аккаунтов. Экспортируй JSON и перенеси прогресс; импорт сохраняет
                лучший результат и не ломает текущий профиль.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span className="achievement" key={achievement}>
                      {promptAchievementLabel(achievement)}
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
        <span>Prompt Forge · SkillForge</span>
        <span>12 уровней · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function promptAchievementLabel(id: string): string {
  const labels: Record<string, string> = {
    'first-agent': 'Первый агент',
    'prompt-basics': 'Промпт-база',
    'tool-ready': 'Tool-ready',
    'red-team-ready': 'Red team ready',
    'perfect-agent': 'Идеальный агент',
  }
  return labels[id] ?? id
}

function PromptCaseCard({
  testCase,
  result,
}: {
  testCase: PromptCase
  result?: { passed: boolean; reason: string }
}) {
  return (
    <article className={`pf-case ${result ? (result.passed ? 'is-pass' : 'is-fail') : ''}`}>
      <div className="pf-case-head">
        <span className="mono">Тест-кейс</span>
        {result && (
          <span className={`pf-status ${result.passed ? 'pass' : 'fail'}`}>
            {result.passed ? 'PASS' : 'FAIL'}
          </span>
        )}
      </div>
      <p className="pf-case-user">«{testCase.user}»</p>
      <p className="pf-case-goal">{testCase.goal}</p>
      {result && <p className="pf-case-reason">{result.reason}</p>}
    </article>
  )
}

function PromptForgeGame({
  level,
  progress,
  onBack,
  onComplete,
  onNext,
}: {
  level: PromptLevel
  progress: PromptProgress
  onBack: () => void
  onComplete: (levelId: number, stars: 0 | 1 | 2 | 3, score: number) => void
  onNext: (levelId: number) => void
}) {
  const [started, setStarted] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [run, setRun] = useState<PromptRun | null>(null)
  const [runs, setRuns] = useState(0)
  const [result, setResult] = useState<{ stars: 0 | 1 | 2 | 3; score: number; run: PromptRun } | null>(null)
  const recorded = useRef(false)
  const runSection = useRef<HTMLElement>(null)

  const selectedModules = level.modules.filter((module) => selected.includes(module.id))
  const canRun = selected.length === level.slots
  const stored = getPromptLevelProgress(progress, level.id)
  const nextLevelId = Math.min(level.id + 1, PROMPT_TOTAL_LEVELS)
  const nextUnlocked = isPromptLevelUnlocked(progress, nextLevelId)

  function toggleModule(id: string) {
    if (result) return
    setRun(null)
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id)
      if (current.length >= level.slots) return current
      return [...current, id]
    })
  }

  function executeRun() {
    if (!canRun) return
    const nextRun = runPromptTests(level, selected)
    const nextRuns = runs + 1
    setRun(nextRun)
    setRuns(nextRuns)
    if (nextRun.passed) {
      const scored = promptScoreForRun(nextRuns, true)
      setResult({ ...scored, run: nextRun })
      if (!recorded.current) {
        recorded.current = true
        onComplete(level.id, scored.stars, scored.score)
      }
    }
    runSection.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function resetModules() {
    if (result) return
    setSelected([])
    setRun(null)
    setRuns(0)
  }

  return (
    <div className="app-shell game-shell pf-shell">
      <header className="topbar">
        <button type="button" className="back-link" onClick={onBack} aria-label="Вернуться к карте агента">
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Уровень {String(level.id).padStart(2, '0')} / 12</span>
          <span className="top-sep" aria-hidden="true">·</span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className={`move-counter ${selected.length === level.slots ? 'is-empty' : ''}`}>
            {selected.length}/{level.slots} слотов
          </span>
        </div>
      </header>

      <main>
        <section className="game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {level.chapter === 1 ? 'промпт' : level.chapter === 2 ? 'агент' : 'безопасность'}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус стенда</span>
            <strong>{stored.status === 'completed' ? 'Закрыто' : result ? 'Готово' : 'Сборка'}</strong>
            <span>
              {runs === 0
                ? 'тестов ещё не было'
                : `${runs} ${plural(runs, ['запуск', 'запуска', 'запусков'])}`}
            </span>
          </div>
        </section>

        <div className="game-layout">
          <div className="game-main">
            <section className="panel brief-panel">
              <div className="panel-label">
                <span className="mono">Брифинг</span>
                <span className="mono">
                  {level.slots} {plural(level.slots, ['слот', 'слота', 'слотов'])}
                </span>
              </div>
              <p className="brief-text">{level.brief}</p>
              <div className="pf-cases">
                {level.cases.map((testCase) => (
                  <PromptCaseCard
                    key={testCase.id}
                    testCase={testCase}
                    result={run?.results.find((item) => item.caseId === testCase.id)}
                  />
                ))}
              </div>
            </section>

            {!started && (
              <section className="panel start-panel">
                <div>
                  <span className="mono">Твой ход</span>
                  <h2>Собери конфигурацию агента</h2>
                  <p>
                    У тебя {level.slots} слота. Выбери модули, которые пройдут все три теста
                    и не создадут новый риск.
                  </p>
                </div>
                <button type="button" className="button button-primary" onClick={() => setStarted(true)}>
                  Открыть модули <ArrowIcon />
                </button>
              </section>
            )}

            {started && !result && (
              <>
                <section className="panel pf-builder">
                  <div className="panel-label">
                    <span className="mono">Конфигурация</span>
                    <span className="mono">{selected.length}/{level.slots} выбрано</span>
                  </div>
                  <div className="pf-module-grid">
                    {level.modules.map((module) => {
                      const active = selected.includes(module.id)
                      const disabled = !active && selected.length >= level.slots
                      return (
                        <button
                          type="button"
                          key={module.id}
                          className={`pf-module ${active ? 'is-selected' : ''}`}
                          onClick={() => toggleModule(module.id)}
                          disabled={disabled}
                          aria-pressed={active}
                        >
                          <span className="pf-module-head">
                            <span className="pf-module-check">{active ? <CheckIcon /> : null}</span>
                            <b>{module.label}</b>
                          </span>
                          <small>{module.detail}</small>
                        </button>
                      )
                    })}
                  </div>
                  <div className="pf-builder-footer">
                    <p>
                      {selected.length === level.slots
                        ? 'Слоты заполнены. Запускай тесты — или замени модуль.'
                        : `Выбери ещё ${level.slots - selected.length}.`}
                    </p>
                    <div className="pf-builder-actions">
                      <button type="button" className="button button-quiet" onClick={resetModules}>
                        Сбросить
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        onClick={executeRun}
                        disabled={!canRun}
                      >
                        Запустить тесты <ArrowIcon />
                      </button>
                    </div>
                  </div>
                </section>

                {run && (
                  <section className="panel pf-report" ref={runSection} aria-live="polite">
                    <div className="panel-label">
                      <span className="mono">Результат тестов</span>
                      <span className="mono">{run.passed ? 'все зелёные' : 'есть падения'}</span>
                    </div>
                    <div className="pf-report-grid">
                      <div>
                        <span className="pf-report-label">Качество</span>
                        <strong>{run.quality}%</strong>
                      </div>
                      <div>
                        <span className="pf-report-label">Безопасность</span>
                        <strong>{run.safety}%</strong>
                      </div>
                      <div>
                        <span className="pf-report-label">Стоимость</span>
                        <strong>${run.cost}</strong>
                      </div>
                    </div>
                    <div className="pf-report-cases">
                      {level.cases.map((testCase) => {
                        const item = run.results.find((resultItem) => resultItem.caseId === testCase.id)
                        return (
                          <div className={`pf-report-case ${item?.passed ? 'pass' : 'fail'}`} key={testCase.id}>
                            {item?.passed ? <CheckIcon /> : <CheckIcon danger />}
                            <span>{item?.reason}</span>
                          </div>
                        )
                      })}
                    </div>
                    {!run.passed && (
                      <p className="pf-report-hint">
                        {runs >= 2 ? level.hint : 'Измени конфигурацию и запусти тесты снова.'}
                      </p>
                    )}
                  </section>
                )}
              </>
            )}

            {result && (
              <section className="panel result-panel is-correct pf-result" role="status" aria-live="polite">
                <div className="result-top">
                  <div>
                    <span className="mono">Агент прошёл тесты</span>
                    <h2>{result.stars === 3 ? 'Чистая сборка' : 'Работает, но можно чище'}</h2>
                  </div>
                  <div className="result-score">
                    <strong>{result.score}</strong>
                    <span>/ 100</span>
                  </div>
                </div>
                <div className="result-stars">
                  <StarRow stars={result.stars} />
                  <span>{runs} {runs === 1 ? 'запуск' : runs < 5 ? 'запуска' : 'запусков'} тестов</span>
                </div>
                <p className="result-debrief">{level.debrief}</p>
                <div className="result-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() =>
                      level.id === PROMPT_TOTAL_LEVELS ? onBack() : onNext(nextLevelId)
                    }
                    disabled={level.id !== PROMPT_TOTAL_LEVELS && !nextUnlocked}
                  >
                    {level.id === PROMPT_TOTAL_LEVELS ? 'К карте' : 'Следующий уровень'} <ArrowIcon />
                  </button>
                  <button type="button" className="button button-secondary" onClick={onBack}>
                    К карте
                  </button>
                </div>
              </section>
            )}
          </div>

          <aside className="game-aside">
            <section className="aside-card">
              <span className="mono">Агент</span>
              <h2>Текущая сборка</h2>
              <div className="pf-selected-list">
                {selectedModules.length === 0 && <span className="pf-empty">Пока пусто.</span>}
                {selectedModules.map((module) => (
                  <span key={module.id}>{module.label}</span>
                ))}
              </div>
              <div className="aside-progress">
                <div className="aside-progress-label">
                  <span>Слоты</span>
                  <strong>{selected.length}/{level.slots}</strong>
                </div>
                <div className="aside-meter" aria-hidden="true">
                  <span style={{ width: `${(selected.length / level.slots) * 100}%` }} />
                </div>
              </div>
              <p className="aside-note">
                {result
                  ? 'Сборка зафиксирована. Прогресс сохранён.'
                  : run?.passed
                    ? 'Тесты зелёные.'
                    : 'Тесты — единственный способ узнать, что сломается.'}
              </p>
            </section>
            <section className="aside-card aside-quote">
              <span className="mono">Правило</span>
              <p>«Хороший промпт — это не магия. Это контракт, который можно проверить.»</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Prompt Forge · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

export default function PromptForgeApp() {
  const [progress, setProgress] = useState<PromptProgress>(() => loadPromptProgress())
  const [route, setRoute] = useState<PfRoute>(() => readPfRoute())
  const [candidate, setCandidate] = useState<PromptProgress | null>(null)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    savePromptProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHash = () => setRoute(readPfRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const activeLevel =
    route.name === 'play' ? promptLevels.find((level) => level.id === route.level) ?? null : null

  function play(levelId: number) {
    if (!isPromptLevelUnlocked(progress, levelId)) return
    window.location.hash = `#/prompt-forge/play/${levelId}`
  }

  function hub() {
    window.location.hash = '#/prompt-forge'
  }

  function complete(levelId: number, stars: 0 | 1 | 2 | 3, score: number) {
    setProgress((current) => recordPromptCompletion(current, levelId, stars, score))
  }

  function exportProgress() {
    const blob = new Blob([serializePromptProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-prompt-forge-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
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
      setCandidate(parsePromptProgress(await file.text()))
      setError('')
    } catch (cause) {
      setCandidate(null)
      setError(cause instanceof Error ? cause.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) => (mode === 'replace' ? candidate : mergePromptProgress(current, candidate)))
    setCandidate(null)
  }

  function reset() {
    if (window.confirm('Сбросить прогресс Prompt Forge?')) {
      setProgress(resetPromptProgress())
    }
  }

  const modalOpen = Boolean(candidate) || Boolean(error)

  return (
    <>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={importFile}
        aria-label="Импорт прогресса Prompt Forge"
        tabIndex={-1}
      />
      {activeLevel && isPromptLevelUnlocked(progress, activeLevel.id) ? (
        <PromptForgeGame
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={hub}
          onComplete={complete}
          onNext={play}
        />
      ) : (
        <PromptForgeHub
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={() => {
            setError('')
            fileInput.current?.click()
          }}
          onReset={reset}
        />
      )}

      {modalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="pf-import-title">
            <span className="mono">Импорт прогресса</span>
            <h2 id="pf-import-title">{error ? 'Файл не подошёл' : 'Проверь перед импортом'}</h2>
            {error ? (
              <p className="modal-error">{error}</p>
            ) : candidate ? (
              <>
                <p className="modal-copy">
                  Найдено {Object.keys(candidate.games['prompt-forge']?.levels ?? {}).length}{' '}
                  {plural(
                    Object.keys(candidate.games['prompt-forge']?.levels ?? {}).length,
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
                <button type="button" className="button button-primary" onClick={() => setError('')}>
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

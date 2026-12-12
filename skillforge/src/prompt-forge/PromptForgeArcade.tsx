import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ChangeEvent } from 'react'
import type { PromptCase, PromptLevel, PromptProgress, PromptRun } from './types'
import { PROMPT_TOTAL_LEVELS, promptChapters, promptLevels } from './levels'
import { promptScoreForRun, runPromptTests } from './engine'
import {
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
  savePromptProgress,
  serializePromptProgress,
} from './progress'
import './prompt-forge-arcade.css'

type ArcadeRoute = { name: 'map' } | { name: 'play'; levelId: number }
type Phase = 'build' | 'running' | 'result'

function readArcadeRoute(): ArcadeRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/prompt-forge\/play\/(\d+)$/)
  if (match) {
    const levelId = Number(match[1])
    if (levelId >= 1 && levelId <= PROMPT_TOTAL_LEVELS) return { name: 'play', levelId }
  }
  return { name: 'map' }
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function shortText(text: string, limit = 155): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= limit) return clean
  const cut = clean.slice(0, limit)
  const dot = cut.lastIndexOf('.')
  return `${(dot > 60 ? cut.slice(0, dot + 1) : cut).trim()}…`
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'pfa-star is-filled' : 'pfa-star'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="pfa-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function Agent({ mood = 'idle' }: { mood?: 'idle' | 'happy' | 'sad' | 'walk' }) {
  return (
    <svg className={`pfa-agent is-${mood}`} viewBox="0 0 72 72" aria-hidden="true">
      <path className="pfa-agent-antenna" d="M36 20V10" />
      <circle className="pfa-agent-bulb" cx="36" cy="8" r="4" />
      <rect className="pfa-agent-arm" x="8" y="36" width="10" height="8" rx="4" />
      <rect className="pfa-agent-arm" x="54" y="36" width="10" height="8" rx="4" />
      <rect className="pfa-agent-body" x="15" y="21" width="42" height="34" rx="12" />
      <rect className="pfa-agent-face" x="22" y="28" width="28" height="18" rx="7" />
      <circle className="pfa-agent-eye" cx="30" cy="37" r="3" />
      <circle className="pfa-agent-eye" cx="42" cy="37" r="3" />
      <path className="pfa-agent-mouth" d="M32 43c2 2 6 2 8 0" />
      <rect className="pfa-agent-leg" x="23" y="55" width="8" height="10" rx="4" />
      <rect className="pfa-agent-leg" x="41" y="55" width="8" height="10" rx="4" />
    </svg>
  )
}

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'pfa-arrow is-back' : 'pfa-arrow'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function Lock() {
  return (
    <svg className="pfa-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function Gate({
  testCase,
  index,
  state,
  reason,
  active,
}: {
  testCase: PromptCase
  index: number
  state: 'idle' | 'active' | 'pass' | 'fail' | 'skipped'
  reason?: string
  active: boolean
}) {
  return (
    <article
      className={`pfa-gate is-${state}${active ? ' is-active' : ''}`}
      data-gate={index + 1}
      aria-label={`Ворота ${index + 1}: ${testCase.goal}`}
    >
      <div className="pfa-gate-arch" aria-hidden="true">
        <span>{index + 1}</span>
        <i />
      </div>
      <p className="pfa-gate-user">«{shortText(testCase.user, 96)}»</p>
      <p className="pfa-gate-goal">{testCase.goal}</p>
      <div className="pfa-gate-status">
        {state === 'pass' && <span>открыто</span>}
        {state === 'fail' && <span>закрыто</span>}
        {state === 'skipped' && <span>не дошёл</span>}
        {state === 'active' && <span>проверка…</span>}
        {state === 'idle' && <span>ждёт</span>}
      </div>
      {reason && state === 'fail' && <p className="pfa-gate-reason">{reason}</p>}
    </article>
  )
}

function MapScreen({
  progress,
  onPlay,
  onExport,
  onImport,
}: {
  progress: PromptProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: () => void
}) {
  const completed = getPromptCompletedCount(progress)
  const stars = getPromptTotalStars(progress)
  const nextLevel = getPromptNextLevel(progress)
  const next = promptLevels.find((level) => level.id === nextLevel) ?? promptLevels[0]

  return (
    <main className="pfa-map-main">
      <section className="pfa-hero">
        <div className="pfa-hero-copy">
          <span className="pfa-kicker">Испытательный полигон · 12 уровней</span>
          <h1>
            Собери агента.
            <br />
            <em>Проведи его через ворота.</em>
          </h1>
          <p>
            Каждый уровень — три реальных запроса и три ворот. Собери инструкцию из
            модулей, запусти агента и смотри, где он ломается. Ошибка — это подсказка.
          </p>
          <div className="pfa-hero-actions">
            <button type="button" className="pfa-button pfa-button-primary" onClick={() => onPlay(next.id)}>
              {completed === 0 ? 'Начать испытание' : completed === PROMPT_TOTAL_LEVELS ? 'Переиграть босса' : 'Продолжить'}
              <Arrow />
            </button>
            <button type="button" className="pfa-button pfa-button-quiet" onClick={onImport}>
              Импорт
            </button>
            <button type="button" className="pfa-button pfa-button-quiet" onClick={onExport}>
              Экспорт
            </button>
          </div>
          <div className="pfa-hero-stats">
            <div>
              <strong>{completed}/12</strong>
              <span>уровней</span>
            </div>
            <div>
              <strong>{stars}/36</strong>
              <span>звёзд</span>
            </div>
            <div>
              <strong>{Math.round((stars / 36) * 100)}%</strong>
              <span>чистоты</span>
            </div>
          </div>
        </div>
        <aside className="pfa-hero-card">
          <div className="pfa-hero-agent">
            <Agent mood="happy" />
            <span className="pfa-hero-agent-tag">FORGE-01</span>
          </div>
          <div className="pfa-hero-card-copy">
            <span className="pfa-kicker">Следующее испытание</span>
            <h2>{next.title}</h2>
            <p>{shortText(next.objective, 120)}</p>
            <div className="pfa-hero-card-meta">
              <span>Глава {next.chapter}</span>
              <span>{next.slots} {plural(next.slots, ['слот', 'слота', 'слотов'])}</span>
              <span>{next.cases.length} ворот</span>
            </div>
          </div>
        </aside>
      </section>

      <section className="pfa-paths" aria-label="Карта испытаний">
        {promptChapters.map((chapter) => {
          const chapterLevels = promptLevels.filter((level) => level.chapter === chapter.id)
          return (
            <article className="pfa-chapter" key={chapter.id}>
              <header className="pfa-chapter-head">
                <div>
                  <span className="pfa-kicker">Глава {chapter.id}</span>
                  <h2>{chapter.title.replace(/^Глава \d+ · /, '')}</h2>
                  <p>{chapter.subtitle}</p>
                </div>
                <span className="pfa-chapter-stars">
                  {getPromptChapterStars(progress, chapter.id)}/12
                  <Stars value={Math.round(getPromptChapterStars(progress, chapter.id) / 4)} />
                </span>
              </header>
              <div className="pfa-node-row">
                {chapterLevels.map((level) => {
                  const unlocked = isPromptLevelUnlocked(progress, level.id)
                  const saved = getPromptLevelProgress(progress, level.id)
                  const isCurrent = level.id === next.id && unlocked && saved.status !== 'completed'
                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={`pfa-node${saved.status === 'completed' ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}${!unlocked ? ' is-locked' : ''}`}
                      onClick={() => onPlay(level.id)}
                      disabled={!unlocked}
                      aria-label={`Уровень ${level.id}: ${level.title}${unlocked ? '' : ', закрыт'}`}
                    >
                      <span className="pfa-node-index">{String(level.id).padStart(2, '0')}</span>
                      <span className="pfa-node-title">{level.title}</span>
                      <span className="pfa-node-foot">
                        {unlocked ? <Stars value={saved.stars} /> : <Lock />}
                        <span>{unlocked ? (saved.status === 'completed' ? 'пройдено' : 'играть') : 'закрыто'}</span>
                      </span>
                      {isCurrent && <span className="pfa-node-here">ты здесь</span>}
                    </button>
                  )
                })}
              </div>
            </article>
          )
        })}
      </section>
    </main>
  )
}

function LevelScreen({
  level,
  progress,
  onBack,
  onNext,
  onComplete,
}: {
  level: PromptLevel
  progress: PromptProgress
  onBack: () => void
  onNext: () => void
  onComplete: (levelId: number, stars: 0 | 1 | 2 | 3, score: number) => void
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [run, setRun] = useState<PromptRun | null>(null)
  const [phase, setPhase] = useState<Phase>('build')
  const [activeGate, setActiveGate] = useState(0)
  const [message, setMessage] = useState('')
  const [finalScore, setFinalScore] = useState<{ score: number; stars: 0 | 1 | 2 | 3 } | null>(null)
  const attemptRef = useRef(0)
  const recordedRef = useRef(false)
  const resultRef = useRef<HTMLDivElement>(null)
  const saved = getPromptLevelProgress(progress, level.id)

  const selectedModules = useMemo(
    () => selected.map((id) => level.modules.find((module) => module.id === id)).filter((module) => module !== undefined),
    [level.modules, selected],
  )
  const firstFailure = run?.results.find((result) => !result.passed)
  const firstFailureIndex = run?.results.findIndex((result) => !result.passed) ?? -1
  const stopGate = run ? (run.passed ? run.results.length : firstFailureIndex + 1) : 0

  function addModule(id: string) {
    if (phase === 'running') return
    if (phase === 'result') {
      setPhase('build')
      setRun(null)
      setActiveGate(0)
      setMessage('')
    }
    if (selected.includes(id)) {
      setSelected((current) => current.filter((item) => item !== id))
      return
    }
    if (selected.length >= level.slots) {
      setMessage('Слоты заняты. Убери модуль, чтобы поставить другой.')
      return
    }
    setSelected((current) => [...current, id])
    setMessage('')
  }

  function startRun() {
    if (phase === 'running') return
    attemptRef.current += 1
    const result = runPromptTests(level, selected)
    setRun(result)
    setPhase('running')
    setActiveGate(0)
    setMessage(result.passed ? 'Агент пошёл по маршруту.' : 'Агент пошёл по маршруту. Смотри, где застрянет.')
  }

  function replay() {
    setSelected([])
    setRun(null)
    setPhase('build')
    setActiveGate(0)
    setMessage('')
    setFinalScore(null)
    attemptRef.current = 0
    recordedRef.current = false
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    if (phase !== 'running' || !run) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = reduced ? 80 : 720
    const timers: number[] = []
    for (let index = 0; index < stopGate; index += 1) {
      timers.push(
        window.setTimeout(() => {
          setActiveGate(index + 1)
        }, step * (index + 1)),
      )
    }
    timers.push(
      window.setTimeout(() => {
        setPhase('result')
        if (run.passed && !recordedRef.current) {
          recordedRef.current = true
          const scored = promptScoreForRun(attemptRef.current, true)
          setFinalScore(scored)
          onComplete(level.id, scored.stars, scored.score)
        }
        window.setTimeout(() => resultRef.current?.focus(), 30)
      }, step * stopGate + (reduced ? 80 : 420)),
    )
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [phase, run, stopGate, level.id, onComplete])

  const gateState = (index: number): 'idle' | 'active' | 'pass' | 'fail' | 'skipped' => {
    if (phase === 'build') return 'idle'
    if (index >= stopGate) return phase === 'result' ? 'skipped' : 'idle'
    if (index >= activeGate) return 'active'
    const result = run?.results[index]
    return result?.passed ? 'pass' : 'fail'
  }

  const agentMood: 'idle' | 'happy' | 'sad' | 'walk' =
    phase === 'running' ? 'walk' : phase === 'result' ? (run?.passed ? 'happy' : 'sad') : 'idle'

  return (
    <main className="pfa-level-main">
      <header className="pfa-level-head">
        <button type="button" className="pfa-back" onClick={onBack}>
          <Arrow back /> Карта
        </button>
        <div className="pfa-level-meta">
          <span>Глава {level.chapter}</span>
          <span>·</span>
          <span>Уровень {String(level.id).padStart(2, '0')} / 12</span>
        </div>
        <div className="pfa-level-best">
          {saved.status === 'completed' ? (
            <>
              <Stars value={saved.stars} />
              <span>{saved.bestScore}/100</span>
            </>
          ) : (
            <span>первая попытка</span>
          )}
        </div>
      </header>

      <section className="pfa-brief">
        <div className="pfa-mentor">
          <div className="pfa-mentor-face" aria-hidden="true">М</div>
          <span className="pfa-mentor-name">Мира, наставник</span>
        </div>
        <div className="pfa-brief-copy">
          <span className="pfa-kicker">Испытание {level.id}</span>
          <h1>{level.title}</h1>
          <p>{shortText(level.brief, 210)}</p>
          <details>
            <summary>Брифинг и цель</summary>
            <p>{level.brief}</p>
            <p className="pfa-objective">Цель: {level.objective}</p>
          </details>
        </div>
      </section>

      <section className="pfa-arena" aria-label="Испытательный маршрут">
        <div className="pfa-mobile-agent" aria-hidden="true">
          <Agent mood={agentMood} />
          <span>
            {phase === 'running'
              ? 'Фордж проверяет ворота…'
              : phase === 'result'
                ? run?.passed
                  ? 'Фордж прошёл все ворота.'
                  : `Фордж застрял на воротах ${firstFailureIndex + 1}.`
                : 'Фордж ждёт инструкцию.'}
          </span>
        </div>
        <div className="pfa-track">
          <div
            className="pfa-track-agent"
            style={{ '--gate': activeGate } as CSSProperties}
            aria-hidden="true"
          >
            <Agent mood={agentMood} />
            <span className="pfa-track-shadow" />
          </div>
          <div className="pfa-track-line" aria-hidden="true">
            <span className="pfa-track-start">старт</span>
            <span className="pfa-track-finish">финиш</span>
          </div>
        </div>
        <div className="pfa-gates">
          {level.cases.map((testCase, index) => (
            <Gate
              key={testCase.id}
              testCase={testCase}
              index={index}
              state={gateState(index)}
              active={phase === 'running' && activeGate === index}
              reason={run?.results[index]?.reason}
            />
          ))}
        </div>
      </section>

      <section className="pfa-builder" aria-labelledby="pfa-builder-title">
        <div className="pfa-builder-head">
          <div>
            <span className="pfa-kicker">Инструкция агента</span>
            <h2 id="pfa-builder-title">
              Собери {level.slots} {plural(level.slots, ['модуль', 'модуля', 'модулей'])}
            </h2>
          </div>
          <div className="pfa-slot-count">
            {selected.length}/{level.slots}
          </div>
        </div>

        <div className="pfa-slots" aria-label="Выбранные модули">
          {Array.from({ length: level.slots }).map((_, index) => {
            const module = selectedModules[index]
            return module ? (
              <button
                type="button"
                key={`${module.id}-${index}`}
                className="pfa-slot is-filled"
                onClick={() => addModule(module.id)}
                aria-label={`Убрать модуль ${module.label}`}
              >
                <span className="pfa-slot-num">{String(index + 1).padStart(2, '0')}</span>
                <b>{module.label}</b>
                <span className="pfa-slot-x" aria-hidden="true">×</span>
              </button>
            ) : (
              <div className="pfa-slot is-empty" key={`empty-${index}`}>
                <span className="pfa-slot-num">{String(index + 1).padStart(2, '0')}</span>
                <span>пустой слот</span>
              </div>
            )
          })}
        </div>

        <div className="pfa-modules" aria-label="Модули инструкции">
          {level.modules.map((module) => {
            const active = selected.includes(module.id)
            return (
              <button
                key={module.id}
                type="button"
                className={active ? 'pfa-module is-selected' : 'pfa-module'}
                onClick={() => addModule(module.id)}
                aria-pressed={active}
                disabled={phase === 'running'}
              >
                <span className="pfa-module-mark" aria-hidden="true">{active ? '✓' : '+'}</span>
                <span className="pfa-module-copy">
                  <b>{module.label}</b>
                  <small>{shortText(module.detail, 105)}</small>
                </span>
              </button>
            )
          })}
        </div>

        <div className="pfa-run-row">
          <p className="pfa-run-hint" aria-live="polite">
            {message || 'Выбери модули и запусти агента. Ворота откроются, только если инструкция выдержит все три запроса.'}
          </p>
          <div className="pfa-run-actions">
            {phase === 'result' && run?.passed ? (
              <button type="button" className="pfa-button pfa-button-quiet" onClick={replay}>
                Пересобрать
              </button>
            ) : (
              <button
                type="button"
                className="pfa-button pfa-button-primary pfa-run"
                onClick={startRun}
                disabled={phase === 'running'}
              >
                {phase === 'running' ? 'Агент идёт…' : phase === 'result' ? 'Запустить снова' : 'Запустить агента'}
                <span className="pfa-play" aria-hidden="true">▶</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {phase === 'result' && run && (
        <section
          className={run.passed ? 'pfa-result is-pass' : 'pfa-result is-fail'}
          ref={resultRef}
          tabIndex={-1}
          aria-live="polite"
        >
          {run.passed && (
            <div className="pfa-confetti" aria-hidden="true">
              {Array.from({ length: 14 }).map((_, index) => (
                <i key={index} style={{ '--i': index } as CSSProperties} />
              ))}
            </div>
          )}
          <div className="pfa-result-top">
            <div>
              <span className="pfa-kicker">{run.passed ? 'Испытание пройдено' : 'Агент застрял'}</span>
              <h2>{run.passed ? 'Чисто!' : `Ворота ${firstFailureIndex + 1} не открылись`}</h2>
            </div>
            {run.passed ? (
              <div className="pfa-result-score">
                <Stars value={finalScore?.stars ?? 0} />
                <strong>{finalScore?.score ?? 0}</strong>
                <span>/100</span>
              </div>
            ) : (
              <span className="pfa-result-gate">×</span>
            )}
          </div>
          <p className="pfa-result-copy">
            {run.passed
              ? level.debrief
              : firstFailure?.reason ?? 'Инструкция не прошла проверку. Посмотри, какому запросу не хватило модуля.'}
          </p>
          {!run.passed && (
            <div className="pfa-result-hint">
              <b>Подсказка</b>
              <span>{level.hint}</span>
            </div>
          )}
          <div className="pfa-result-actions">
            {run.passed ? (
              <>
                <button type="button" className="pfa-button pfa-button-primary" onClick={onNext}>
                  {level.id === PROMPT_TOTAL_LEVELS ? 'К карте' : 'Следующий уровень'} <Arrow />
                </button>
                <button type="button" className="pfa-button pfa-button-quiet" onClick={onBack}>
                  К карте
                </button>
              </>
            ) : (
              <>
                <button type="button" className="pfa-button pfa-button-primary" onClick={replay}>
                  Пересобрать
                </button>
                <button type="button" className="pfa-button pfa-button-quiet" onClick={onBack}>
                  К карте
                </button>
              </>
            )}
          </div>
        </section>
      )}
    </main>
  )
}

export default function PromptForgeArcade() {
  const [route, setRoute] = useState<ArcadeRoute>(() => readArcadeRoute())
  const [progress, setProgress] = useState<PromptProgress>(() => loadPromptProgress())
  const [candidate, setCandidate] = useState<PromptProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onHash = () => setRoute(readArcadeRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    savePromptProgress(progress)
  }, [progress])

  const activeLevel = route.name === 'play' ? promptLevels.find((level) => level.id === route.levelId) : undefined
  const canPlay = activeLevel ? isPromptLevelUnlocked(progress, activeLevel.id) : false

  function play(levelId: number) {
    window.location.hash = `#/prompt-forge/play/${levelId}`
  }

  function backToMap() {
    window.location.hash = '#/prompt-forge'
  }

  function nextLevel() {
    if (!activeLevel) return
    const next = Math.min(activeLevel.id + 1, PROMPT_TOTAL_LEVELS)
    window.location.hash = next === activeLevel.id ? '#/prompt-forge' : `#/prompt-forge/play/${next}`
  }

  function completeLevel(levelId: number, stars: 0 | 1 | 2 | 3, score: number) {
    setProgress((current) => recordPromptCompletion(current, levelId, stars, score))
  }

  function exportProgress() {
    const blob = new Blob([serializePromptProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-prompt-forge-progress.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        setCandidate(parsePromptProgress(String(reader.result ?? '')))
        setImportError('')
      } catch (error) {
        setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="pfa-shell">
      <header className="pfa-topbar">
        <a className="pfa-brand" href="#/">
          <span className="pfa-brand-mark">PF</span>
          <span>
            <b>Prompt Forge</b>
            <small>лаборатория агентов</small>
          </span>
        </a>
        <div className="pfa-topbar-hint">Собери. Запусти. Почини.</div>
        <div className="pfa-topbar-actions">
          <button type="button" className="pfa-button pfa-button-quiet" onClick={() => fileRef.current?.click()}>
            Импорт
          </button>
          <button type="button" className="pfa-button pfa-button-quiet" onClick={exportProgress}>
            Экспорт
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="pfa-file"
            onChange={onImportFile}
            aria-label="Импорт прогресса Prompt Forge"
          />
        </div>
      </header>

      {route.name === 'play' && activeLevel && canPlay ? (
        <LevelScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={backToMap}
          onNext={nextLevel}
          onComplete={completeLevel}
        />
      ) : (
        <MapScreen progress={progress} onPlay={play} onExport={exportProgress} onImport={() => fileRef.current?.click()} />
      )}

      {(candidate || importError) && (
        <div className="pfa-modal-backdrop" role="presentation">
          <section className="pfa-modal" role="dialog" aria-modal="true" aria-labelledby="pfa-import-title">
            <span className="pfa-kicker">JSON-прогресс</span>
            <h2 id="pfa-import-title">{importError ? 'Файл не подошёл' : 'Найден прогресс'}</h2>
            {importError ? (
              <p className="pfa-modal-copy">{importError}</p>
            ) : (
              <p className="pfa-modal-copy">
                {Object.keys(candidate?.games['prompt-forge']?.levels ?? {}).length}{' '}
                {plural(Object.keys(candidate?.games['prompt-forge']?.levels ?? {}).length, ['уровень', 'уровня', 'уровней'])}.
                Слить с текущим или заменить его?
              </p>
            )}
            <div className="pfa-modal-actions">
              {candidate && (
                <>
                  <button
                    type="button"
                    className="pfa-button pfa-button-primary"
                    onClick={() => {
                      setProgress((current) => mergePromptProgress(current, candidate))
                      setCandidate(null)
                    }}
                  >
                    Слить
                  </button>
                  <button
                    type="button"
                    className="pfa-button pfa-button-quiet"
                    onClick={() => {
                      setProgress(candidate)
                      setCandidate(null)
                    }}
                  >
                    Заменить
                  </button>
                </>
              )}
              <button
                type="button"
                className="pfa-button pfa-button-quiet"
                onClick={() => {
                  setCandidate(null)
                  setImportError('')
                }}
              >
                Отмена
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

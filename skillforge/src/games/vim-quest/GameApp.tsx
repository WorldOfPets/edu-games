import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
} from 'react'
import type {
  EditorState,
  LevelProgress,
  RunOutcome,
  VimLevel,
  VimQuestProgress,
} from './types'
import {
  VIM_QUEST_TOTAL_LEVELS,
  getVimQuestLevel,
  getVimQuestLevelsByChapter,
  vimQuestChapters,
} from './levels'
import {
  applyKey,
  createEditor,
  displayKey,
  evaluateGoals,
  formatKeys,
  goalsDone,
  modeLabel,
  pendingDisplay,
  scoreForSteps,
} from './engine'
import {
  VIM_QUEST_ACHIEVEMENTS,
  getVimQuestChapterCompleted,
  getVimQuestChapterStars,
  getVimQuestCompletedCount,
  getVimQuestLevelProgress,
  getVimQuestNextLevel,
  getVimQuestTotalStars,
  isVimQuestLevelUnlocked,
  loadVimQuestProgress,
  mergeVimQuestProgress,
  parseVimQuestProgress,
  recordVimQuestRun,
  resetVimQuestProgress,
  saveVimQuestProgress,
  serializeVimQuestProgress,
} from './progress'
import './styles.css'

type Route = { name: 'map' } | { name: 'play'; levelId: number }
type PlayPhase = 'play' | 'won' | 'lost'
type Mood = 'idle' | 'happy' | 'oops'

type PadKey = {
  label: string
  keys: string[]
  aria: string
  tone?: 'accent' | 'danger'
}

type PadGroup = {
  label: string
  keys: PadKey[]
}

const HUB_HASH = '#/games/vim-quest'
const PLAY_HASH = (levelId: number) => `#/games/vim-quest/play/${levelId}`

const CODE_PUNCT: Record<string, [string, string]> = {
  Semicolon: [';', ':'],
  Quote: ["'", '"'],
  Slash: ['/', '?'],
  Backslash: ['\\', '|'],
  Comma: [',', '<'],
  Period: ['.', '>'],
  Minus: ['-', '_'],
  Equal: ['=', '+'],
  BracketLeft: ['[', '{'],
  BracketRight: [']', '}'],
  Backquote: ['`', '~'],
}

const CHEATS: Array<{ keys: string; text: string }> = [
  { keys: 'h j k l', text: 'влево, вниз, вверх, вправо' },
  { keys: 'w / b / e', text: 'слово вперёд, назад, конец слова' },
  { keys: '0 / $', text: 'начало и конец строки' },
  { keys: 'gg / G', text: 'первая и последняя строка' },
  { keys: 'i / a / A', text: 'вставка до, после, в конец строки' },
  { keys: 'o / O', text: 'новая строка ниже или выше' },
  { keys: 'x / dd', text: 'символ / строка под нож' },
  { keys: 'ciw', text: 'заменить слово под курсором' },
  { keys: 'v / V', text: 'выделение по символам / строкам' },
  { keys: 'yy / p', text: 'копировать строку / вставить' },
  { keys: '"add', text: 'удалить строку в регистр a' },
  { keys: '/word / n', text: 'поиск и следующее совпадение' },
  { keys: 'qa … q / @a', text: 'запись и повтор макроса' },
  { keys: ':%s/a/b/g', text: 'подстановка во всём файле' },
  { keys: 'u', text: 'отменить последнюю правку' },
]

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/vim-quest\/play\/(\d+)$/)
  if (match) {
    const levelId = Number(match[1])
    if (levelId >= 1 && levelId <= VIM_QUEST_TOTAL_LEVELS) return { name: 'play', levelId }
  }
  return { name: 'map' }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function eventToKey(event: KeyboardEvent): string | null {
  const key = event.key
  if (key === 'Escape' || key === 'Enter' || key === 'Backspace') return key
  if (key === 'ArrowLeft') return 'h'
  if (key === 'ArrowDown') return 'j'
  if (key === 'ArrowUp') return 'k'
  if (key === 'ArrowRight') return 'l'
  if (key === 'Tab') return null
  if (key.length !== 1) return null
  if (key === ' ') return ' '
  if (key >= '!' && key <= '~') return key

  if (event.code.startsWith('Key')) {
    const letter = event.code.slice(3).toLowerCase()
    if (letter.length === 1) return event.shiftKey ? letter.toUpperCase() : letter
  }
  if (event.code.startsWith('Digit')) {
    const digit = event.code.slice(5)
    if (!event.shiftKey) return digit
    const index = '1234567890'.indexOf(digit)
    return index === -1 ? digit : ')!@#$%^&*('[index]
  }
  const punct = CODE_PUNCT[event.code]
  if (punct) return event.shiftKey ? punct[1] : punct[0]
  return key
}

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'vq-arrow is-back' : 'vq-arrow'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="vq-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function Star({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'vq-star is-filled' : 'vq-star'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="vq-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((star) => (
        <Star key={star} filled={star <= value} />
      ))}
    </span>
  )
}

function Mascot({ mood = 'idle', className = '' }: { mood?: Mood; className?: string }) {
  const mouth =
    mood === 'happy'
      ? 'M39 50c4 7 14 7 18 0'
      : mood === 'oops'
        ? 'M41 56h14'
        : 'M41 52c4 4 10 4 14 0'
  return (
    <svg
      className={`vq-mascot is-${mood}${className ? ` ${className}` : ''}`}
      viewBox="0 0 96 96"
      aria-hidden="true"
    >
      <path className="vq-mascot-tail" d="M72 62c14 3 18 15 5 22" />
      <path className="vq-mascot-ear" d="M28 26V12l15 10M68 26V12L53 22" />
      <rect className="vq-mascot-body" x="17" y="20" width="62" height="52" rx="14" />
      <rect className="vq-mascot-face" x="25" y="29" width="46" height="30" rx="8" />
      <rect className="vq-mascot-eye" x="33" y="38" width="9" height="12" rx="2" />
      <rect className="vq-mascot-eye" x="54" y="38" width="9" height="12" rx="2" />
      <path className="vq-mascot-mouth" d={mouth} />
      <path className="vq-mascot-leg" d="M31 72v9M65 72v9" />
      <rect className="vq-mascot-cursor" x="78" y="42" width="8" height="16" rx="2" />
    </svg>
  )
}

function Brand() {
  return (
    <a className="vq-brand" href="#/">
      <span className="vq-brand-mark" aria-hidden="true">
        VQ
      </span>
      <span>
        <b>Vim Quest</b>
        <small>терминальный полигон</small>
      </span>
    </a>
  )
}

function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split('`').map((chunk, index) =>
        index % 2 === 1 ? (
          <code className="vq-code" key={index}>
            {chunk}
          </code>
        ) : (
          chunk
        ),
      )}
    </>
  )
}

function MapScreen({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: VimQuestProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getVimQuestCompletedCount(progress)
  const stars = getVimQuestTotalStars(progress)
  const nextId = getVimQuestNextLevel(progress)
  const achievements = progress.games['vim-quest'].achievements
  const allDone = completed === VIM_QUEST_TOTAL_LEVELS

  return (
    <div className="vq-shell">
      <header className="vq-topbar">
        <Brand />
        <span className="vq-topbar-hint">12 испытаний · 3 главы · один курсор</span>
        <div className="vq-topbar-actions">
          <button type="button" className="vq-btn vq-btn-quiet" onClick={onImport}>
            Импорт
          </button>
          <button type="button" className="vq-btn vq-btn-quiet" onClick={onExport}>
            Экспорт
          </button>
        </div>
      </header>

      <main className="vq-map">
        <section className="vq-hero">
          <div className="vq-hero-copy">
            <span className="vq-kicker">puzzle-vm · терминальный полигон</span>
            <h1>
              Мышь — не язык.
              <br />
              <em>Клавиши — язык.</em>
            </h1>
            <p>
              Двенадцать испытаний в настоящем буфере: двигай курсор, меняй строки,
              собирай эталон. Каждое нажатие видно сразу. Ошибка стоит шага, точный
              ход — звезды.
            </p>
            <div className="vq-hero-actions">
              <button type="button" className="vq-btn vq-btn-primary" onClick={() => onPlay(nextId)}>
                {completed === 0
                  ? 'Войти в терминал'
                  : allDone
                    ? 'Переиграть босса'
                    : 'Продолжить'}
                <Arrow />
              </button>
              <button type="button" className="vq-btn vq-btn-quiet" onClick={onImport}>
                Загрузить прогресс
              </button>
            </div>
            <div className="vq-hero-stats">
              <div>
                <strong>{completed}/12</strong>
                <span>{plural(completed, ['уровень', 'уровня', 'уровней'])}</span>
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

          <aside className="vq-hero-card" aria-label="Терминальный питомец Курсор">
            <div className="vq-window">
              <div className="vq-window-bar">
                <i />
                <i />
                <i />
                <span>vim · ~/prod.env</span>
              </div>
              <div className="vq-window-body">
                <p>
                  <span className="vq-window-num">1</span>APP_ENV=stage
                </p>
                <p>
                  <span className="vq-window-num">2</span>PORT=300
                </p>
                <p className="is-bad">
                  <span className="vq-window-num">3</span>&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD
                </p>
                <p className="vq-window-mode">
                  <span className="vq-window-num">4</span>NORMAL ·{' '}
                  <span className="vq-blink">▮</span>
                </p>
              </div>
              <div className="vq-window-pet">
                <Mascot mood="happy" />
                <span>Курсор</span>
              </div>
            </div>
            <p className="vq-hero-quote">
              «Мышь оставь в покое. Здесь всё делается клавишами.»
            </p>
          </aside>
        </section>

        <section className="vq-paths" aria-label="Карта испытаний Vim Quest">
          {vimQuestChapters.map((chapter) => {
            const levels = getVimQuestLevelsByChapter(chapter.id)
            return (
              <article className="vq-chapter" key={chapter.id}>
                <header className="vq-chapter-head">
                  <div>
                    <span className="vq-kicker">Глава {chapter.id} · {chapter.skill}</span>
                    <h2>{chapter.title}</h2>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="vq-chapter-stars">
                    {getVimQuestChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getVimQuestChapterStars(progress, chapter.id)}/12
                    <Stars value={Math.round(getVimQuestChapterStars(progress, chapter.id) / 4)} />
                  </span>
                </header>
                <div className="vq-node-row">
                  {levels.map((level) => {
                    const unlocked = isVimQuestLevelUnlocked(progress, level.id)
                    const saved = getVimQuestLevelProgress(progress, level.id)
                    const current = level.id === nextId && unlocked && saved.status !== 'completed'
                    return (
                      <button
                        key={level.id}
                        type="button"
                        className={`vq-node${saved.status === 'completed' ? ' is-done' : ''}${current ? ' is-current' : ''}${!unlocked ? ' is-locked' : ''}${level.boss ? ' is-boss' : ''}`}
                        onClick={() => onPlay(level.id)}
                        disabled={!unlocked}
                      >
                        <span className="visually-hidden">
                          Уровень {level.id}
                          {level.boss ? ', босс' : ''}
                          {unlocked ? '' : ', закрыт'}:{' '}
                        </span>
                        <span className="vq-node-index">{String(level.id).padStart(2, '0')}</span>
                        <span className="vq-node-title">
                          {level.title}
                          {level.boss && <b className="vq-boss-tag">босс</b>}
                        </span>
                        <span className="vq-node-file">{level.file}</span>
                        <span className="vq-node-foot">
                          {unlocked ? <Stars value={saved.stars} /> : <LockIcon />}
                          <span>{unlocked ? (saved.status === 'completed' ? 'пройдено' : 'играть') : 'закрыто'}</span>
                        </span>
                        {current && <span className="vq-node-here">дальше</span>}
                      </button>
                    )
                  })}
                </div>
              </article>
            )
          })}
        </section>

        <section className="vq-map-foot" aria-label="Шпаргалка и достижения">
          <details className="vq-cheat">
            <summary>Шпаргалка: 15 команд, которые решают всё</summary>
            <div className="vq-cheat-grid">
              {CHEATS.map((cheat) => (
                <p key={cheat.keys}>
                  <code>{cheat.keys}</code>
                  <span>{cheat.text}</span>
                </p>
              ))}
            </div>
          </details>

          <div className="vq-achievements">
            <span className="vq-kicker">Достижения</span>
            <div className="vq-achievement-list">
              {Object.entries(VIM_QUEST_ACHIEVEMENTS).map(([id, label]) => (
                <span
                  key={id}
                  className={achievements.includes(id) ? 'vq-achievement is-on' : 'vq-achievement'}
                >
                  {achievements.includes(id) ? '★' : '○'} {label}
                </span>
              ))}
            </div>
            <p className="vq-achievements-note">
              Прогресс хранится в localStorage. Экспорт и импорт — в шапке.
            </p>
          </div>
        </section>
      </main>

      <footer className="vq-footer">
        <span>SkillForge · Vim Quest</span>
        <span>est. 2026 · без бэкенда и аккаунтов</span>
        <button type="button" className="vq-reset" onClick={onReset}>
          Сбросить прогресс
        </button>
      </footer>
    </div>
  )
}

function BufferView({
  level,
  state,
  bufferRef,
}: {
  level: VimLevel
  state: EditorState
  bufferRef: RefObject<HTMLDivElement | null>
}) {
  const lineCount = state.lines.length
  return (
    <div
      className="vq-buffer"
      ref={bufferRef}
      tabIndex={0}
      role="textbox"
      aria-readonly="true"
      aria-multiline="true"
      aria-label={`Буфер файла ${level.file}, строк: ${lineCount}. Курсор: строка ${state.cursor.line + 1}, колонка ${state.cursor.col + 1}.`}
      aria-describedby="vq-editor-help"
      spellCheck={false}
    >
      {state.lines.map((line, lineIndex) => {
        let selectionStart = -1
        let selectionEnd = -1
        if (state.visualAnchor) {
          const anchor = state.visualAnchor
          if (state.mode === 'visual-line') {
            const start = Math.min(anchor.line, state.cursor.line)
            const end = Math.max(anchor.line, state.cursor.line)
            if (lineIndex >= start && lineIndex <= end) {
              selectionStart = 0
              selectionEnd = line.length
            }
          } else {
            const [start, end] =
              anchor.line < state.cursor.line ||
              (anchor.line === state.cursor.line && anchor.col <= state.cursor.col)
                ? [anchor, state.cursor]
                : [state.cursor, anchor]
            if (lineIndex === start.line && lineIndex === end.line) {
              selectionStart = start.col
              selectionEnd = Math.min(line.length, end.col + 1)
            } else if (lineIndex === start.line) {
              selectionStart = start.col
              selectionEnd = line.length
            } else if (lineIndex === end.line) {
              selectionStart = 0
              selectionEnd = Math.min(line.length, end.col + 1)
            } else if (lineIndex > start.line && lineIndex < end.line) {
              selectionStart = 0
              selectionEnd = line.length
            }
          }
        }

        const cursorHere = state.cursor.line === lineIndex
        const insert = state.mode === 'insert'
        const chars = Array.from(line)

        return (
          <div
            className={`vq-line${cursorHere ? ' is-active' : ''}`}
            key={`${lineIndex}-${line}`}
          >
            <span className="vq-line-num" aria-hidden="true">
              {String(lineIndex + 1).padStart(2, ' ')}
            </span>
            <span className="vq-line-text">
              {chars.map((char, charIndex) => {
                const selected =
                  selectionStart >= 0 && charIndex >= selectionStart && charIndex < selectionEnd
                const cursorChar = cursorHere && !insert && state.cursor.col === charIndex
                return (
                  <span key={charIndex}>
                    {insert && cursorHere && state.cursor.col === charIndex && (
                      <span className="vq-caret" aria-hidden="true" />
                    )}
                    <span
                      className={`vq-char${selected ? ' vq-sel' : ''}${cursorChar ? ' vq-cursor' : ''}`}
                    >
                      {char}
                    </span>
                  </span>
                )
              })}
              {cursorHere && state.cursor.col >= line.length && !insert && (
                <span className="vq-cursor is-empty" aria-hidden="true">
                  {' '}
                </span>
              )}
              {cursorHere && state.cursor.col >= line.length && insert && (
                <span className="vq-caret is-eol" aria-hidden="true" />
              )}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function Keypad({
  groups,
  onPress,
}: {
  groups: PadGroup[]
  onPress: (key: PadKey) => void
}) {
  return (
    <div className="vq-keypad" aria-label="Экранные клавиши Vim">
      {groups.map((group) => (
        <div className="vq-key-row" key={group.label} role="group" aria-label={`Клавиши: ${group.label}`}>
          <span className="vq-key-row-label" aria-hidden="true">
            {group.label}
          </span>
          <div className="vq-key-buttons">
            {group.keys.map((key) => (
              <button
                key={`${group.label}-${key.label}-${key.aria}`}
                type="button"
                className={`vq-key${key.tone ? ` is-${key.tone}` : ''}`}
                onClick={() => onPress(key)}
                aria-label={`${key.label} — ${key.aria}`}
                title={key.aria}
              >
                {key.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function LevelScreen({
  level,
  saved,
  onBack,
  onNext,
  onFinish,
}: {
  level: VimLevel
  saved: LevelProgress
  onBack: () => void
  onNext: () => void
  onFinish: (levelId: number, outcome: RunOutcome) => void
}) {
  const [editor, setEditor] = useState<EditorState>(() => createEditor(level))
  const editorRef = useRef(editor)
  const [phase, setPhase] = useState<PlayPhase>('play')
  const phaseRef = useRef<PlayPhase>('play')
  const [outcome, setOutcome] = useState<RunOutcome | null>(null)
  const [runs, setRuns] = useState(0)
  const bufferRef = useRef<HTMLDivElement>(null)
  const hiddenRef = useRef<HTMLInputElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const pressRef = useRef<(key: string) => void>(() => {})
  const onFinishRef = useRef(onFinish)

  const goals = useMemo(() => evaluateGoals(level, editor), [level, editor])
  const doneCount = goals.filter((goal) => goal.done).length
  const hasRegisters = level.features.includes('registers')
  const hasMacros = level.features.includes('macros')
  const mood: Mood =
    phase === 'won'
      ? 'happy'
      : phase === 'lost' || editor.lastAction === 'invalid'
        ? 'oops'
        : 'idle'
  const registerEntries = Object.entries(editor.registers)
    .filter(([name]) => name === '' || name === '0' || /^[a-z]$/.test(name))
    .slice(0, 5)
  const macroEntries = Object.entries(editor.macros)

  function changePhase(next: PlayPhase) {
    phaseRef.current = next
    setPhase(next)
  }

  function finishRun(next: EditorState, passed: boolean) {
    const scored = scoreForSteps(level, next.steps)
    const run: RunOutcome = {
      passed,
      stars: passed ? scored.stars : 0,
      score: passed ? scored.score : 0,
      steps: next.steps,
      mistakes: next.mistakes,
    }
    setOutcome(run)
    setRuns((value) => value + 1)
    changePhase(passed ? 'won' : 'lost')
    onFinishRef.current(level.id, run)
    window.setTimeout(() => {
      const node = resultRef.current
      if (!node) return
      node.focus({ preventScroll: true })
      node.scrollIntoView({
        block: 'start',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      })
    }, prefersReducedMotion() ? 80 : 520)
  }

  function press(key: string) {
    if (phaseRef.current !== 'play') return
    const next = applyKey(level, editorRef.current, key)
    editorRef.current = next
    setEditor(next)
    if (goalsDone(level, next)) {
      finishRun(next, true)
      return
    }
    if (next.steps >= level.budget) {
      finishRun(next, false)
    }
  }

  function pressKeys(keys: string[]) {
    for (const key of keys) {
      if (phaseRef.current !== 'play') break
      press(key)
    }
    if (editorRef.current.mode === 'insert' || editorRef.current.mode === 'command') {
      hiddenRef.current?.focus({ preventScroll: true })
    }
  }

  function restart() {
    const fresh = createEditor(level)
    editorRef.current = fresh
    setEditor(fresh)
    setOutcome(null)
    changePhase('play')
    window.setTimeout(() => {
      bufferRef.current?.focus({ preventScroll: true })
      bufferRef.current?.scrollIntoView({
        block: 'start',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      })
    }, 40)
  }

  function focusHidden() {
    hiddenRef.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    onFinishRef.current = onFinish
  }, [onFinish])

  useEffect(() => {
    bufferRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    pressRef.current = press
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (phaseRef.current !== 'play') return
      if (event.defaultPrevented || event.isComposing) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (target instanceof HTMLElement && target.isContentEditable) return
      if (
        target instanceof HTMLButtonElement &&
        (event.key === ' ' || event.key === 'Enter')
      ) {
        return
      }
      const key = eventToKey(event)
      if (key === null) return
      event.preventDefault()
      pressRef.current(key)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (editor.invalidTick === 0 || prefersReducedMotion()) return
    const node = panelRef.current
    if (!node || typeof node.animate !== 'function') return
    node.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-4px)' },
        { transform: 'translateX(4px)' },
        { transform: 'translateX(-2px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 300, easing: 'ease-out' },
    )
  }, [editor.invalidTick])

  function onHiddenKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (phaseRef.current !== 'play') return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const key = eventToKey(event.nativeEvent)
    if (key === null) return
    event.preventDefault()
    press(key)
  }

  function onHiddenChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.currentTarget.value
    event.currentTarget.value = ''
    if (phaseRef.current !== 'play') return
    for (const char of value) {
      if (char === '\n' || char === '\r') press('Enter')
      else if (char >= ' ') press(char)
    }
  }

  const padGroups: PadGroup[] = useMemo(() => {
    const movement: PadKey[] = [
      { label: 'h', keys: ['h'], aria: 'влево' },
      { label: 'j', keys: ['j'], aria: 'вниз' },
      { label: 'k', keys: ['k'], aria: 'вверх' },
      { label: 'l', keys: ['l'], aria: 'вправо' },
      { label: 'w', keys: ['w'], aria: 'слово вперёд' },
      { label: 'b', keys: ['b'], aria: 'слово назад' },
      { label: 'e', keys: ['e'], aria: 'конец слова' },
      { label: '0', keys: ['0'], aria: 'начало строки' },
      { label: '$', keys: ['$'], aria: 'конец строки' },
      { label: 'G', keys: ['G'], aria: 'последняя строка' },
    ]
    const editing: PadKey[] = [
      { label: 'i', keys: ['i'], aria: 'вставить перед курсором', tone: 'accent' },
      { label: 'a', keys: ['a'], aria: 'вставить после курсора' },
      { label: 'A', keys: ['A'], aria: 'вставить в конец строки' },
      { label: 'o', keys: ['o'], aria: 'новая строка ниже' },
      { label: 'Esc', keys: ['Escape'], aria: 'выйти в NORMAL', tone: 'accent' },
      { label: 'x', keys: ['x'], aria: 'удалить символ' },
      { label: 'dd', keys: ['d', 'd'], aria: 'удалить строку', tone: 'danger' },
      { label: 'yy', keys: ['y', 'y'], aria: 'скопировать строку' },
      { label: 'p', keys: ['p'], aria: 'вставить из регистра' },
      { label: 'u', keys: ['u'], aria: 'отменить правку' },
    ]
    const extras: PadKey[] = []
    if (level.features.includes('change')) {
      extras.push({ label: 'ciw', keys: ['c', 'i', 'w'], aria: 'заменить слово под курсором' })
    }
    if (level.features.includes('visual')) {
      extras.push({ label: 'v', keys: ['v'], aria: 'выделение по символам' })
      extras.push({ label: 'V', keys: ['V'], aria: 'выделение по строкам' })
    }
    if (level.features.includes('registers')) {
      extras.push({ label: '"a', keys: ['"', 'a'], aria: 'выбрать регистр a' })
    }
    if (level.features.includes('search')) {
      extras.push({ label: '/', keys: ['/'], aria: 'поиск' })
      extras.push({ label: 'n', keys: ['n'], aria: 'следующее совпадение' })
    }
    if (level.features.includes('macros')) {
      extras.push({ label: 'qa', keys: ['q', 'a'], aria: 'начать запись макроса a' })
      extras.push({ label: 'q', keys: ['q'], aria: 'остановить запись' })
      extras.push({ label: '@a', keys: ['@', 'a'], aria: 'выполнить макрос a' })
    }
    if (level.features.includes('substitute')) {
      extras.push({ label: ':', keys: [':'], aria: 'командная строка подстановки' })
    }
    if (editor.mode === 'command') {
      extras.push({ label: 'Enter', keys: ['Enter'], aria: 'выполнить команду', tone: 'accent' })
      extras.push({ label: '⌫', keys: ['Backspace'], aria: 'стереть символ команды' })
    }
    return [
      { label: 'движение', keys: movement },
      { label: 'правка', keys: editing },
      { label: 'приёмы', keys: extras },
    ].filter((group) => group.keys.length > 0)
  }, [level.features, editor.mode])

  const mascotLine =
    phase === 'won'
      ? 'Буфер совпал. Прод выдохнул.'
      : phase === 'lost'
        ? 'Шаги кончились. Перезапусти и попробуй короче.'
        : mood === 'oops'
          ? 'Такой клавиши здесь нет. Загляни в подсказку.'
          : editor.steps >= level.budget * 0.8
            ? 'Осталось мало шагов. Одно движение — одна мысль.'
            : 'Печатай. Я слежу за курсором.'

  return (
    <div className="vq-shell">
      <header className="vq-topbar vq-level-top">
        <button type="button" className="vq-back" onClick={onBack}>
          <Arrow back /> Карта
        </button>
        <div className="vq-level-meta">
          <span>Глава {level.chapter}</span>
          <span>·</span>
          <span>
            Уровень {String(level.id).padStart(2, '0')} / 12
          </span>
          {level.boss && <span className="vq-boss-tag">босс</span>}
        </div>
        <div className="vq-top-actions">
          <span className="vq-best">
            {saved.status === 'completed' ? (
              <>
                <Stars value={saved.stars} />
                <span>{saved.bestScore}/100</span>
              </>
            ) : (
              <span>первая попытка</span>
            )}
          </span>
          <button type="button" className="vq-btn vq-btn-quiet" onClick={restart}>
            Заново
          </button>
        </div>
      </header>

      <main className="vq-level">
        <section className="vq-brief">
          <div className="vq-brief-pet">
            <Mascot mood={phase === 'won' ? 'happy' : 'idle'} />
          </div>
          <div className="vq-brief-copy">
            <span className="vq-kicker">
              {level.boss ? 'финальный босс' : `испытание ${level.id}`} · {level.file}
            </span>
            <h1>{level.title}</h1>
            <p>
              <RichText text={level.brief} />
            </p>
            <div className="vq-brief-meta">
              <span>файл: {level.file}</span>
              <span>бюджет: {level.budget} шагов</span>
              <span>3★ ≤ {level.par}</span>
            </div>
          </div>
        </section>

        <div className="vq-workspace">
          <aside className="vq-tree" aria-label="Файлы проекта">
            <div className="vq-tree-head">
              <span>explorer</span>
              <span>~/prod</span>
            </div>
            <ul>
              {level.tree.map((file) => (
                <li key={file} className={file === level.file ? 'is-active' : ''}>
                  <span aria-hidden="true">{file === level.file ? '▸' : '·'}</span>
                  {file}
                </li>
              ))}
            </ul>
            <div className="vq-branch">
              <span>ветка</span>
              <code>{level.fileNote}</code>
            </div>
            <div className="vq-tree-state">
              <i className={editor.editTick > 0 ? 'is-hot' : ''} aria-hidden="true" />
              {editor.editTick > 0 ? 'буфер изменён' : 'буфер чистый'}
            </div>
            <div className="vq-tree-legend">
              <span>
                <b>i</b> печатать
              </span>
              <span>
                <b>Esc</b> назад
              </span>
              <span>
                <b>:</b> команда
              </span>
            </div>
          </aside>

          <section
            className={`vq-editor-panel${phase === 'won' ? ' is-won' : ''}${phase === 'lost' ? ' is-lost' : ''}`}
            ref={panelRef}
            aria-label={`Редактор Vim, файл ${level.file}`}
          >
            <div className="vq-editor-chrome">
              <div className="vq-file-tab">
                <i aria-hidden="true" />
                {level.file}
                {editor.editTick > 0 && <span className="vq-modified">[+]</span>}
              </div>
              <button
                type="button"
                className="vq-keyboard-btn"
                onClick={focusHidden}
                aria-label="Клавиатура — открыть ввод в редактор"
              >
                ⌨ Клавиатура
              </button>
            </div>

            <div className="vq-modebar">
              <span className={`vq-mode is-${editor.mode}`}>{modeLabel(editor)}</span>
              <span className="vq-pending">
                <span className="vq-pending-label">ждёт</span> {pendingDisplay(editor)}
              </span>
              <span className="vq-step-counter" aria-label={`Шагов ${editor.steps} из ${level.budget}`}>
                <b>{editor.steps}</b>/{level.budget}
              </span>
            </div>
            <div className="vq-meter" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (editor.steps / level.budget) * 100)}%` }} />
              <i style={{ left: `${Math.min(100, (level.par / level.budget) * 100)}%` }} />
            </div>

            <div className="vq-buffer-wrap">
              {editor.editTick > 0 && (
                <span className="vq-edit-flash" key={editor.editTick} aria-hidden="true" />
              )}
              <BufferView level={level} state={editor} bufferRef={bufferRef} />
            </div>

            <div className="vq-statusbar" aria-hidden="true">
              <span>{modeLabel(editor)}</span>
              <span>{level.file}</span>
              <span>
                {editor.cursor.line + 1}:{editor.cursor.col + 1}
              </span>
              <span>{editor.recording ? `REC @${editor.recording}` : 'utf-8'}</span>
            </div>

            <p className={`vq-notice is-${editor.lastAction}`} role="status" aria-live="polite">
              {editor.notice || 'Печатай клавиши: буфер отвечает сразу.'}
            </p>

            <p className="vq-editor-help" id="vq-editor-help">
              Клавиши работают сразу, фокус не нужен. <b>i</b> — печатать,{' '}
              <b>Esc</b> — вернуться в NORMAL, <b>u</b> — отменить. Цель засчитывается
              только в NORMAL.
            </p>

            <Keypad groups={padGroups} onPress={(key) => pressKeys(key.keys)} />

            <input
              ref={hiddenRef}
              className="vq-hidden-input"
              type="text"
              value=""
              onChange={onHiddenChange}
              onKeyDown={onHiddenKeyDown}
              aria-label="Поле ввода Vim. Набранные клавиши попадают в редактор."
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              tabIndex={-1}
            />

            <p className="vq-live visually-hidden" aria-live="polite">
              Режим {modeLabel(editor)}.
              {editor.pending !== 'none' || editor.count > 0
                ? ` Ожидает: ${pendingDisplay(editor)}.`
                : ''}
            </p>
          </section>

          <aside className="vq-goals" aria-label="Цель уровня">
            <div className="vq-goal-head">
              <div>
                <span className="vq-kicker">Цель</span>
                <strong>
                  {doneCount}/{goals.length}
                </strong>
              </div>
              <span className="vq-goal-file">{level.file}</span>
            </div>
            <p className="vq-objective">
              <RichText text={level.objective} />
            </p>
            <ul className="vq-checklist">
              {goals.map((goal) => (
                <li key={goal.id} className={goal.done ? 'is-done' : ''}>
                  <span aria-hidden="true">{goal.done ? '✓' : '○'}</span>
                  <span>
                    <RichText text={goal.label} />
                  </span>
                </li>
              ))}
            </ul>
            <p className="visually-hidden" aria-live="polite">
              Цель: {doneCount} из {goals.length}.
            </p>

            <div className={`vq-pet-note is-${mood}`}>
              <Mascot mood={mood} />
              <p>{mascotLine}</p>
            </div>

            {(hasRegisters || hasMacros) && (
              <details className="vq-buffers">
                <summary>Регистры и макросы</summary>
                {hasRegisters && (
                  <div className="vq-registers">
                    <span className="vq-mini-label">регистры</span>
                    {registerEntries.length === 0 ? (
                      <p className="vq-empty">пусто — сделай yy или dd</p>
                    ) : (
                      <ul>
                        {registerEntries.map(([name, register]) => (
                          <li key={name || 'unnamed'}>
                            <code>{name === '' ? '""' : `"${name}`}</code>
                            <span>
                              {register.linewise ? '⏎ ' : ''}
                              {register.text.replace(/\n/g, '⏎ ').slice(0, 30)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {hasMacros && (
                  <div className="vq-registers">
                    <span className="vq-mini-label">макросы</span>
                    {macroEntries.length === 0 ? (
                      <p className="vq-empty">пусто — qa … q</p>
                    ) : (
                      <ul>
                        {macroEntries.map(([name, keys]) => (
                          <li key={name}>
                            <code>@{name}</code>
                            <span>{keys.length} клавиш</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </details>
            )}

            <details className="vq-hint">
              <summary>Подсказка</summary>
              <p>
                <RichText text={level.hint} />
              </p>
              {runs >= 2 && (
                <p className="vq-solution">
                  <b>Эталонный ход:</b> <code>{formatKeys(level.solution)}</code>
                </p>
              )}
            </details>

            <p className="vq-goal-foot">
              Шаги считаются по нажатиям. Ошибка тоже съедает шаг, но не отменяет попытку.
            </p>
          </aside>
        </div>

        {phase !== 'play' && outcome && (
          <section
            ref={resultRef}
            tabIndex={-1}
            className={`vq-result is-${phase}`}
            aria-live="polite"
            aria-labelledby="vq-result-title"
          >
            {phase === 'won' && (
              <div className="vq-confetti" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, index) => (
                  <i key={index} style={{ '--i': index } as CSSProperties} />
                ))}
              </div>
            )}
            <div className="vq-result-top">
              <div>
                <span className="vq-kicker">
                  {phase === 'won' ? 'эталон собран' : 'бюджет исчерпан'}
                </span>
                <h2 id="vq-result-title">
                  {phase === 'won' ? 'Буфер чист.' : 'Шаги кончились.'}
                </h2>
              </div>
              {phase === 'won' ? (
                <div className="vq-result-score">
                  <Stars value={outcome.stars} />
                  <strong>{outcome.score}</strong>
                  <span>/100</span>
                </div>
              ) : (
                <span className="vq-result-bad" aria-hidden="true">
                  ×
                </span>
              )}
            </div>
            <p className="vq-result-copy">
              {phase === 'won' ? (
                <RichText text={level.debrief} />
              ) : (
                `Ты потратил ${outcome.steps} шагов из ${level.budget}. Перезапусти уровень: буфер вернётся к исходному, а цель останется той же.`
              )}
            </p>
            <div className="vq-result-stats">
              <div>
                <span>шаги</span>
                <strong>{outcome.steps}</strong>
                <small>из {level.budget}</small>
              </div>
              <div>
                <span>ошибки</span>
                <strong>{outcome.mistakes}</strong>
                <small>{outcome.mistakes === 0 ? 'чисто' : 'можно лучше'}</small>
              </div>
              <div>
                <span>до 3★</span>
                <strong>{level.par}</strong>
                <small>шагов</small>
              </div>
            </div>
            {phase === 'lost' && (
              <details className="vq-solution vq-result-solution">
                <summary>Показать эталонный ход</summary>
                <code>{formatKeys(level.solution)}</code>
              </details>
            )}
            <div className="vq-result-actions">
              {phase === 'won' ? (
                <>
                  <button type="button" className="vq-btn vq-btn-primary" onClick={onNext}>
                    {level.id === VIM_QUEST_TOTAL_LEVELS ? 'К карте' : 'Следующий уровень'}{' '}
                    <Arrow />
                  </button>
                  <button type="button" className="vq-btn vq-btn-quiet" onClick={restart}>
                    Ещё раз
                  </button>
                  <button type="button" className="vq-btn vq-btn-quiet" onClick={onBack}>
                    Карта
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="vq-btn vq-btn-primary" onClick={restart}>
                    Перезапустить
                  </button>
                  <button type="button" className="vq-btn vq-btn-quiet" onClick={onBack}>
                    Карта
                  </button>
                </>
              )}
            </div>
          </section>
        )}
      </main>

      <footer className="vq-footer">
        <span>Vim Quest · глава {level.chapter}</span>
        <span>
          {level.boss ? 'финальный босс: прод' : `файл ${level.file}`} · {displayKey('Escape')}{' '}
          возвращает в NORMAL
        </span>
      </footer>
    </div>
  )
}

function LevelLocked({ levelId, onBack }: { levelId: number; onBack: () => void }) {
  return (
    <div className="vq-shell">
      <header className="vq-topbar">
        <Brand />
        <div className="vq-topbar-actions">
          <button type="button" className="vq-btn vq-btn-quiet" onClick={onBack}>
            К карте
          </button>
        </div>
      </header>
      <main className="vq-locked">
        <Mascot mood="oops" />
        <span className="vq-kicker">уровень {levelId} закрыт</span>
        <h1>Сначала предыдущий.</h1>
        <p>Уровни открываются по одному: собери эталон и вернись за следующим.</p>
        <button type="button" className="vq-btn vq-btn-primary" onClick={onBack}>
          К карте <Arrow />
        </button>
      </main>
    </div>
  )
}

export default function GameApp() {
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [progress, setProgress] = useState<VimQuestProgress>(() => loadVimQuestProgress())
  const [candidate, setCandidate] = useState<VimQuestProgress | null>(null)
  const [importError, setImportError] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const triggerFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveVimQuestProgress(progress)
  }, [progress])

  useEffect(() => {
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }, [route])

  useEffect(() => {
    if (!dialogOpen) return
    const previous = triggerFocus.current
    dialogRef.current?.focus()
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setCandidate(null)
        setImportError('')
        setDialogOpen(false)
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusables = [
        ...dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ]
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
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
  }, [dialogOpen])

  const activeLevel = route.name === 'play' ? getVimQuestLevel(route.levelId) : undefined
  const canPlay = activeLevel ? isVimQuestLevelUnlocked(progress, activeLevel.id) : false

  function play(levelId: number) {
    if (!isVimQuestLevelUnlocked(progress, levelId)) return
    window.location.hash = PLAY_HASH(levelId)
  }

  function backToMap() {
    window.location.hash = HUB_HASH
  }

  function nextLevel() {
    if (!activeLevel) return
    if (activeLevel.id >= VIM_QUEST_TOTAL_LEVELS) {
      backToMap()
      return
    }
    play(activeLevel.id + 1)
  }

  function finish(levelId: number, outcome: RunOutcome) {
    setProgress((current) => recordVimQuestRun(current, levelId, outcome))
  }

  function exportProgress() {
    const blob = new Blob([serializeVimQuestProgress(progress)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-vim-quest-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function openImport() {
    triggerFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    fileRef.current?.click()
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) {
      setCandidate(null)
      setImportError('Файл больше 1 МБ. Похоже, это не прогресс Vim Quest.')
      setDialogOpen(true)
      return
    }
    try {
      setCandidate(parseVimQuestProgress(await file.text()))
      setImportError('')
      setDialogOpen(true)
    } catch (cause) {
      setCandidate(null)
      setImportError(
        cause instanceof Error ? cause.message : 'Не удалось прочитать файл прогресса.',
      )
      setDialogOpen(true)
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) =>
      mode === 'replace' ? candidate : mergeVimQuestProgress(current, candidate),
    )
    setCandidate(null)
    setImportError('')
    setDialogOpen(false)
  }

  function closeImport() {
    setCandidate(null)
    setImportError('')
    setDialogOpen(false)
  }

  function resetProgress() {
    if (window.confirm('Сбросить весь прогресс Vim Quest?')) {
      setProgress(resetVimQuestProgress())
    }
  }

  return (
    <>
      <input
        ref={fileRef}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={importFile}
        aria-label="Импорт прогресса Vim Quest"
        tabIndex={-1}
      />

      {activeLevel && canPlay ? (
        <LevelScreen
          key={activeLevel.id}
          level={activeLevel}
          saved={getVimQuestLevelProgress(progress, activeLevel.id)}
          onBack={backToMap}
          onNext={nextLevel}
          onFinish={finish}
        />
      ) : activeLevel ? (
        <LevelLocked levelId={activeLevel.id} onBack={backToMap} />
      ) : (
        <MapScreen
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={openImport}
          onReset={resetProgress}
        />
      )}

      {dialogOpen && (
        <div
          className="vq-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeImport()
          }}
        >
          <div
            ref={dialogRef}
            className="vq-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="vq-import-title"
            aria-describedby="vq-import-copy"
            tabIndex={-1}
          >
            <span className="vq-kicker">JSON-прогресс</span>
            <h2 id="vq-import-title">
              {importError
                ? 'Файл не подошёл'
                : candidate
                  ? 'Найден прогресс Vim Quest'
                  : 'Импорт прогресса'}
            </h2>
            {importError ? (
              <p className="vq-modal-copy" id="vq-import-copy">
                {importError}
              </p>
            ) : candidate ? (
              <p className="vq-modal-copy" id="vq-import-copy">
                Уровней в файле:{' '}
                {Object.keys(candidate.games['vim-quest'].levels).length}. Слить с текущим
                прогрессом или заменить его?
              </p>
            ) : null}
            <div className="vq-modal-actions">
              {candidate && !importError && (
                <>
                  <button
                    type="button"
                    className="vq-btn vq-btn-primary"
                    onClick={() => applyImport('merge')}
                  >
                    Слить
                  </button>
                  <button
                    type="button"
                    className="vq-btn vq-btn-quiet"
                    onClick={() => applyImport('replace')}
                  >
                    Заменить
                  </button>
                </>
              )}
              <button type="button" className="vq-btn vq-btn-quiet" onClick={closeImport}>
                {importError ? 'Закрыть' : 'Отмена'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

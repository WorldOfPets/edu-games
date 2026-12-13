import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import Phaser from 'phaser'
import {
  CAPACITY_PER_WEEK,
  CONFLICT_TRUST_PENALTY,
  LEVEL_SECONDS,
  METRIC_KEYS,
  METRIC_META,
  MIN_CARDS_PER_WEEK,
  TEAM_META,
  TWIST_META,
  TYCOON_CHAPTERS,
  TYCOON_LEVELS,
  canPlaceCard,
  capacityUsed,
  chapterForLevel,
  conflictTeamsFor,
  formatEffects,
  getWeekCards,
  levelsForChapter,
} from './product-tycoon-model'
import { initialSnapshot, setSoundEnabled, TycoonScene } from './product-tycoon-scene'
import type { Snapshot } from './product-tycoon-scene'
import {
  ProgressImportError,
  currentLevelId,
  getLevelRecord,
  isLevelUnlocked,
  loadProgress,
  mergeProgress,
  parseImportedProgress,
  recordResult,
  replaceProgress,
  saveProgress,
  serializeProgress,
  totalBestScore,
  totalStars,
} from './product-tycoon-progress'
import type { ProgressImportErrorCode, TycoonProgress } from './product-tycoon-progress'
import './product-tycoon.css'

const LEVEL_TOTAL = TYCOON_LEVELS.length

export type ProductTycoonResult = {
  levelId: number
  stars: 0 | 1 | 2 | 3
  score: number
}

type ProductTycoonProps = {
  onResult?: (result: ProductTycoonResult) => void
}

function starsText(stars: number): string {
  return `${stars} из 3`
}

function StarRow({ stars, label }: { stars: number; label?: string }) {
  return (
    <span className="tycoon-stars" role="img" aria-label={label ?? starsText(stars)}>
      {[1, 2, 3].map((value) => (
        <span key={value} className={value <= stars ? 'is-on' : ''} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  )
}

function NodeStars({ stars, locked }: { stars: number; locked: boolean }) {
  if (locked) {
    return (
      <span className="tycoon-node-stars is-locked" aria-hidden="true">
        ✕
      </span>
    )
  }
  return (
    <span className="tycoon-node-stars" aria-hidden="true">
      {[1, 2, 3].map((value) => (
        <span key={value} className={value <= stars ? 'is-on' : ''}>
          ★
        </span>
      ))}
    </span>
  )
}

function chapterStars(progress: TycoonProgress, chapter: 1 | 2 | 3): number {
  return levelsForChapter(chapter).reduce(
    (sum, level) => sum + (getLevelRecord(progress, level.id)?.stars ?? 0),
    0,
  )
}

function ChapterMap({
  progress,
  currentId,
  onPick,
}: {
  progress: TycoonProgress
  currentId: number
  onPick: (index: number) => void
}) {
  return (
    <div className="tycoon-map-chapters">
      {TYCOON_CHAPTERS.map((chapter) => {
        const chapterLevels = levelsForChapter(chapter.id)
        return (
          <section
            key={chapter.id}
            className={`tycoon-chapter tone-${chapter.id}`}
            aria-label={chapter.aria}
          >
            <div className="tycoon-chapter-head">
              <span className="tycoon-chapter-icon" aria-hidden="true">
                {chapter.icon}
              </span>
              <span className="tycoon-chapter-count" aria-hidden="true">
                ★{chapterStars(progress, chapter.id)}/{chapterLevels.length * 3}
              </span>
              <span className="visually-hidden">{chapter.title}</span>
            </div>
            <ol className="tycoon-map-nodes">
              {chapterLevels.map((level) => {
                const record = getLevelRecord(progress, level.id)
                const stars = record?.stars ?? 0
                const best = record?.bestScore ?? 0
                const unlocked = isLevelUnlocked(progress, level.id)
                const current = level.id === currentId
                const label = unlocked
                  ? `Неделя ${level.id}. ${level.title}. ${
                      stars > 0 ? `${starsText(stars)}, лучший счёт ${best}.` : 'Открыта.'
                    }`
                  : `Неделя ${level.id}. ${level.title}. Закрыта.`
                const index = TYCOON_LEVELS.findIndex((entry) => entry.id === level.id)
                return (
                  <li key={level.id}>
                    <button
                      type="button"
                      className={`tycoon-node ${level.isBoss ? 'is-boss' : ''} ${
                        current ? 'is-current' : ''
                      } ${stars > 0 ? 'is-done' : ''} ${unlocked ? '' : 'is-locked'}`}
                      aria-label={label}
                      aria-current={current ? 'step' : undefined}
                      aria-disabled={!unlocked}
                      onClick={() => {
                        if (unlocked) onPick(index)
                      }}
                    >
                      <span className="tycoon-node-num" aria-hidden="true">
                        {level.id}
                      </span>
                      {level.isBoss && (
                        <span className="tycoon-node-crown" aria-hidden="true">
                          ♛
                        </span>
                      )}
                      <NodeStars stars={stars} locked={!unlocked} />
                      {stars > 0 && (
                        <span className="tycoon-node-score" aria-hidden="true">
                          {best}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </div>
  )
}

export default function ProductTycoon({ onResult }: ProductTycoonProps = {}) {
  const host = useRef<HTMLDivElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const sceneRef = useRef<TycoonScene | null>(null)
  const onResultRef = useRef(onResult)
  const recordedRef = useRef('')
  const [progress, setProgress] = useState<TycoonProgress>(() => loadProgress())
  const [screen, setScreen] = useState<'map' | 'run'>('map')
  const [levelIndex, setLevelIndex] = useState(0)
  const [round, setRound] = useState(0)
  const [snapshot, setSnapshot] = useState<Snapshot>(() => initialSnapshot(0))
  const [sound, setSound] = useState(true)
  const [exported, setExported] = useState(false)
  const [importCandidate, setImportCandidate] = useState<TycoonProgress | null>(null)
  const [importName, setImportName] = useState('')
  const [importError, setImportError] = useState<ProgressImportErrorCode | ''>('')
  const [portrait, setPortrait] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches,
  )
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  const level = TYCOON_LEVELS[levelIndex] ?? TYCOON_LEVELS[0]
  const chapter = chapterForLevel(level.id)
  const ended = snapshot.phase === 'won' || snapshot.phase === 'lost'
  const currentWeekCards = getWeekCards(snapshot.plan, 0)
  const currentCapacity = capacityUsed(snapshot.plan, 0, level.deck)
  const currentConflicts = conflictTeamsFor(snapshot.plan, 0, level.deck)
  const selectedCard = level.deck.find((card) => card.id === snapshot.selectedCardId) ?? null
  const targets = useMemo(
    () => METRIC_KEYS.filter((key) => level.targets[key] !== undefined),
    [level],
  )
  const currentId = currentLevelId(progress)
  const currentLevel = TYCOON_LEVELS.find((entry) => entry.id === currentId) ?? TYCOON_LEVELS[0]
  const stars = totalStars(progress)
  const bestScore = totalBestScore(progress)

  const handleState = useCallback(
    (next: Snapshot) => {
      setSnapshot(next)
      if (next.phase !== 'won' && next.phase !== 'lost') return
      const key = `${levelIndex}-${round}`
      if (recordedRef.current === key) return
      recordedRef.current = key
      const wonStars = next.phase === 'won' ? next.stars : 0
      setProgress((current) =>
        recordResult(current, level.id, wonStars, next.score),
      )
      onResultRef.current?.({
        levelId: level.id,
        stars: wonStars as 0 | 1 | 2 | 3,
        score: next.score,
      })
    },
    [level.id, levelIndex, round],
  )

  useEffect(() => {
    onResultRef.current = onResult
  }, [onResult])

  useEffect(() => {
    saveProgress(progress)
  }, [progress])

  useEffect(() => {
    setSoundEnabled(sound)
  }, [sound])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(max-width: 760px)')
    const onChange = (event: MediaQueryListEvent) => setPortrait(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!exported) return
    const timer = window.setTimeout(() => setExported(false), 1600)
    return () => window.clearTimeout(timer)
  }, [exported])

  useEffect(() => {
    if (screen !== 'run' || !host.current) return
    recordedRef.current = ''
    setSnapshot(initialSnapshot(levelIndex))
    const scene = new TycoonScene(levelIndex, handleState, reducedMotion)
    sceneRef.current = scene
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: portrait ? 420 : 960,
      height: portrait ? 840 : 640,
      backgroundColor: '#122126',
      scene,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      render: { antialias: true, roundPixels: false },
    })
    return () => {
      sceneRef.current = null
      game.destroy(true)
    }
  }, [screen, levelIndex, round, portrait, reducedMotion, handleState])

  useEffect(() => {
    if (screen === 'run' && ended) resultRef.current?.focus({ preventScroll: false })
  }, [ended, screen])

  function startLevel(index: number) {
    const next = TYCOON_LEVELS[index]
    if (!next || !isLevelUnlocked(progress, next.id)) return
    setLevelIndex(index)
    setSnapshot(initialSnapshot(index))
    setRound((value) => value + 1)
    setScreen('run')
  }

  function openMap() {
    setScreen('map')
  }

  function restart() {
    setSnapshot(initialSnapshot(levelIndex))
    setRound((value) => value + 1)
  }

  function nextLevel() {
    const next = TYCOON_LEVELS[levelIndex + 1]
    if (!next || !isLevelUnlocked(progress, next.id)) {
      setScreen('map')
      return
    }
    startLevel(levelIndex + 1)
  }

  function playCurrent() {
    const index = TYCOON_LEVELS.findIndex((entry) => entry.id === currentLevel.id)
    startLevel(index)
  }

  function downloadProgress() {
    const blob = new Blob([serializeProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-product-tycoon-progress.json'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setExported(true)
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseImportedProgress(text)
      setImportCandidate(parsed)
      setImportName(file.name)
      setImportError('')
    } catch (error) {
      setImportCandidate(null)
      setImportError(error instanceof ProgressImportError ? error.code : 'JSON')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!importCandidate) return
    setProgress((current) =>
      mode === 'merge' ? mergeProgress(current, importCandidate) : replaceProgress(importCandidate),
    )
    setImportCandidate(null)
    setImportName('')
    setImportError('')
    setScreen('map')
  }

  const canRun = snapshot.phase === 'planning' && currentWeekCards.length >= MIN_CARDS_PER_WEEK
  const currentPlacement = selectedCard
    ? canPlaceCard(snapshot.plan, 0, selectedCard.id, level)
    : false
  const twistMeta = TWIST_META[level.twist.kind]

  if (screen === 'map') {
    return (
      <main className="tycoon-shell tycoon-shell-map">
        <h1 className="visually-hidden">Product Tycoon</h1>
        <header className="tycoon-head tycoon-map-head">
          <div className="tycoon-brand">
            <span className="tycoon-mark" aria-hidden="true">
              PT
            </span>
            <span className="tycoon-brand-text">
              <b>Product Tycoon</b>
              <small>12</small>
            </span>
          </div>
          <div className="tycoon-map-stats">
            <span>
              <span aria-hidden="true" className="tycoon-gold">
                ★
              </span>
              <span aria-hidden="true">
                {stars}/{LEVEL_TOTAL * 3}
              </span>
              <span className="visually-hidden">{stars} из 36 звёзд</span>
            </span>
            <span>
              <span aria-hidden="true" className="tycoon-gold">
                ◉
              </span>
              <span aria-hidden="true">{bestScore}</span>
              <span className="visually-hidden">Сумма лучших результатов: {bestScore}</span>
            </span>
          </div>
          <div className="tycoon-map-tools">
            <button
              type="button"
              className="tycoon-icon-button"
              onClick={downloadProgress}
              aria-label="Экспорт прогресса в JSON"
            >
              <span aria-hidden="true">{exported ? '✓' : '⇩'}</span>
            </button>
            <button
              type="button"
              className="tycoon-icon-button"
              onClick={() => fileRef.current?.click()}
              aria-label="Импорт прогресса из JSON"
            >
              <span aria-hidden="true">⇧</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              aria-label="Файл прогресса JSON"
              onChange={importFile}
            />
          </div>
        </header>

        <div className="tycoon-map-body">
          <p className="visually-hidden">
            Карта 12 недель. Три главы по четыре недели. Победа открывает следующую неделю.
          </p>
          <ChapterMap progress={progress} currentId={currentId} onPick={startLevel} />

          <div className="tycoon-map-play">
            <button
              type="button"
              className="tycoon-primary tycoon-play-button"
              onClick={playCurrent}
              aria-label={`Играть неделю ${currentLevel.id}: ${currentLevel.title}`}
            >
              <span aria-hidden="true">▶</span>
            </button>
            <span className="tycoon-play-week" aria-hidden="true">
              W{currentLevel.id}
            </span>
            <span className="tycoon-play-twist" aria-hidden="true">
              {TWIST_META[currentLevel.twist.kind].icon} {TWIST_META[currentLevel.twist.kind].short}
            </span>
          </div>

          {importCandidate && (
            <div className="tycoon-import" role="status">
              <span className="tycoon-import-icon" aria-hidden="true">
                ⇧
              </span>
              <span className="tycoon-import-count" aria-hidden="true">
                {Object.keys(importCandidate.levels).length}
              </span>
              <span className="visually-hidden">
                Импортированный прогресс: {Object.keys(importCandidate.levels).length} недель. {importName}
              </span>
              <div className="tycoon-import-actions">
                <button
                  type="button"
                  className="tycoon-icon-button"
                  onClick={() => applyImport('merge')}
                  aria-label="Слить импортированный прогресс с текущим"
                >
                  <span aria-hidden="true">⊕</span>
                </button>
                <button
                  type="button"
                  className="tycoon-icon-button is-danger"
                  onClick={() => applyImport('replace')}
                  aria-label="Заменить текущий прогресс импортированным"
                >
                  <span aria-hidden="true">⇉</span>
                </button>
                <button
                  type="button"
                  className="tycoon-icon-button"
                  onClick={() => {
                    setImportCandidate(null)
                    setImportName('')
                  }}
                  aria-label="Отменить импорт"
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </div>
            </div>
          )}

          {importError && (
            <div className="tycoon-import is-error" role="alert">
              <span className="tycoon-import-icon" aria-hidden="true">
                !
              </span>
              <span className="tycoon-import-code" aria-hidden="true">
                {importError}
              </span>
              <span className="visually-hidden">
                Импорт не удался: {importError === 'SIZE' ? 'файл больше 1 МБ.' : importError === 'JSON' ? 'это не JSON.' : importError === 'LEVELS' || importError === 'LEVEL' ? 'некорректные недели.' : 'неподдерживаемый файл прогресса.'}
              </span>
              <button
                type="button"
                className="tycoon-icon-button"
                onClick={() => setImportError('')}
                aria-label="Закрыть сообщение об импорте"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>
          )}

          <div className="tycoon-map-legend" aria-hidden="true">
            <span>
              <i className="is-current" /> W
            </span>
            <span>
              <i className="is-done" /> ★
            </span>
            <span>
              <i className="is-locked" /> ✕
            </span>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="tycoon-shell tycoon-shell-run">
      <h1 className="visually-hidden">Product Tycoon</h1>
      <header className="tycoon-head">
        <div className="tycoon-brand">
          <span className="tycoon-mark" aria-hidden="true">
            PT
          </span>
          <span className="tycoon-brand-text">
            <b>Product Tycoon</b>
            <small>W{level.id}</small>
          </span>
        </div>

        <button type="button" className="tycoon-icon-button tycoon-map-button" onClick={openMap} aria-label="Открыть карту недель">
          <span aria-hidden="true">◎</span>
        </button>

        <span className="tycoon-weektag">
          <span aria-hidden="true" className="tycoon-weektag-icon">
            {chapter.icon}
          </span>
          <span aria-hidden="true">W{level.id}</span>
          <span className="visually-hidden">
            Неделя {level.id} из {LEVEL_TOTAL}. {level.title}. {twistMeta.aria}
          </span>
        </span>

        <div className="tycoon-hud">
          <span
            className={`tycoon-timer ${snapshot.seconds <= 15 ? 'is-low' : ''}`}
            role="timer"
            aria-label={`Осталось ${snapshot.seconds} секунд`}
          >
            {snapshot.seconds}
          </span>
          <button
            type="button"
            className="tycoon-icon-button"
            aria-pressed={sound}
            aria-label={sound ? 'Выключить звук' : 'Включить звук'}
            onClick={() => setSound((value) => !value)}
          >
            <span aria-hidden="true">{sound ? '♪' : '×'}</span>
          </button>
        </div>
      </header>

      <div className="tycoon-timerbar" aria-hidden="true">
        <span style={{ width: `${Math.max(0, Math.min(100, (snapshot.seconds / LEVEL_SECONDS) * 100))}%` }} />
      </div>

      <section className="tycoon-main">
        <div className="tycoon-stage-wrap">
          <div
            className={`tycoon-stage ${portrait ? 'is-portrait' : 'is-landscape'}`}
            ref={host}
            role="img"
            aria-label={`Product Tycoon. ${level.title}. Неделя ${level.id} из ${LEVEL_TOTAL}. ${twistMeta.aria}`}
            aria-describedby="tycoon-help"
          />
        </div>

        <p id="tycoon-help" className="visually-hidden">
          {level.brief} Выбери две или три карты экспериментов в текущую неделю и нажми «Запустить
          неделю». Карты одной команды в одну неделю дают штраф. Клавиатурный пульт ниже повторяет
          перетаскивание.
        </p>

        <section className="tycoon-console" aria-label="Пульт игры">
          <div className="tycoon-console-top">
            <div className="tycoon-copy">
              <div className="tycoon-goal" role="group" aria-label="Цель недели">
                {targets.map((key) => (
                  <span key={key} className={`tycoon-chip tone-${key}`}>
                    <i style={{ background: METRIC_META[key].color }} aria-hidden="true" />
                    <span aria-hidden="true">
                      {METRIC_META[key].symbol}≥{level.targets[key]}
                    </span>
                    <span className="visually-hidden">
                      {METRIC_META[key].label} не ниже {level.targets[key]}
                    </span>
                  </span>
                ))}
                <span className="tycoon-chip is-quiet">
                  <span aria-hidden="true">T≥{level.trustFloor}</span>
                  <span className="visually-hidden">Доверие не ниже {level.trustFloor}</span>
                </span>
                <span className={`tycoon-chip is-twist tone-${level.twist.kind}`}>
                  <span aria-hidden="true">
                    {twistMeta.icon} {twistMeta.short}
                  </span>
                  <span className="visually-hidden">{twistMeta.aria}</span>
                </span>
              </div>
              <p
                className="tycoon-message visually-hidden"
                aria-live={ended ? 'off' : 'polite'}
              >
                {snapshot.reason ||
                  `${currentWeekCards.length} карт в плане. ${currentCapacity} из ${CAPACITY_PER_WEEK} мощности.`}
              </p>
            </div>

            <div className="tycoon-actions">
              {ended ? (
                <div
                  className={`tycoon-result ${snapshot.phase === 'won' ? 'is-win' : 'is-loss'}`}
                  role="status"
                  ref={resultRef}
                  tabIndex={-1}
                >
                  <div className="tycoon-result-head">
                    <StarRow stars={snapshot.stars} />
                    <strong aria-hidden="true">{snapshot.phase === 'won' ? '✓' : '✕'}</strong>
                    <span className="tycoon-result-score" aria-hidden="true">
                      {snapshot.score}
                    </span>
                  </div>
                  <p className="visually-hidden">{snapshot.reason}</p>
                  <div className="tycoon-result-buttons">
                    {snapshot.phase === 'won' ? (
                      <button
                        type="button"
                        className="tycoon-primary"
                        onClick={nextLevel}
                        aria-label={levelIndex < LEVEL_TOTAL - 1 ? 'Следующая неделя' : 'К карте недель'}
                      >
                        <span aria-hidden="true">{levelIndex < LEVEL_TOTAL - 1 ? '→' : '◎'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="tycoon-primary"
                        onClick={restart}
                        aria-label="Ещё раз"
                      >
                        <span aria-hidden="true">↻</span>
                      </button>
                    )}
                    {snapshot.phase === 'won' && (
                      <button
                        type="button"
                        className="tycoon-secondary"
                        onClick={restart}
                        aria-label="Ещё раз"
                      >
                        <span aria-hidden="true">↻</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="tycoon-secondary"
                      onClick={openMap}
                      aria-label="К карте недель"
                    >
                      <span aria-hidden="true">◎</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="tycoon-primary tycoon-run"
                    onClick={() => sceneRef.current?.runWeek()}
                    disabled={!canRun}
                    aria-label={snapshot.phase === 'running' ? 'Неделя идёт' : 'Запустить неделю'}
                  >
                    <span aria-hidden="true">{snapshot.phase === 'running' ? '…' : '▶'}</span>
                  </button>
                  <span className="tycoon-run-note" aria-hidden="true">
                    {snapshot.phase === 'running'
                      ? '…'
                      : currentWeekCards.length < MIN_CARDS_PER_WEEK
                        ? `−${MIN_CARDS_PER_WEEK - currentWeekCards.length}`
                        : currentConflicts.length > 0
                          ? '!'
                          : '✓'}
                  </span>
                </>
              )}
            </div>
          </div>

          <details className="tycoon-keyboard">
            <summary>
              <span aria-hidden="true">⌨</span>
              <span className="visually-hidden">Клавиатурный пульт</span>
              <span className="tycoon-keyboard-meta" aria-hidden="true">
                {currentCapacity}/{CAPACITY_PER_WEEK}⚡
              </span>
            </summary>
            <div className="tycoon-keyboard-body">
              <div className="tycoon-keyboard-cards" role="group" aria-label="Эксперименты">
                {level.deck.map((card) => {
                  const used = snapshot.usedCardIds.includes(card.id)
                  const placeable = canPlaceCard(snapshot.plan, 0, card.id, level)
                  const disabled = snapshot.phase !== 'planning' || used || !placeable
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`tycoon-card-option team-${card.team} ${
                        snapshot.selectedCardId === card.id ? 'is-selected' : ''
                      } ${used ? 'is-used' : ''}`}
                      aria-pressed={snapshot.selectedCardId === card.id}
                      aria-label={`${card.name}. ${TEAM_META[card.team].label}. ${formatEffects(card.effects)}. Стоимость ${card.cost}.`}
                      disabled={disabled}
                      onClick={() => sceneRef.current?.selectCard(card.id)}
                    >
                      <span className="tycoon-card-option-head">
                        <b>{card.name}</b>
                        <span aria-hidden="true">{card.cost}⚡</span>
                      </span>
                      <span className="tycoon-card-effects" aria-hidden="true">
                        {METRIC_KEYS.map((key) => {
                          const delta = card.effects[key]
                          if (delta === undefined) return null
                          return (
                            <span key={key} className={delta > 0 ? 'is-up' : 'is-down'}>
                              {delta > 0 ? '+' : '−'}
                              {Math.abs(delta)}
                              {METRIC_META[key].symbol}
                            </span>
                          )
                        })}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="tycoon-weekledger">
                <div className="tycoon-weekhead">
                  <strong aria-hidden="true">W{level.id}</strong>
                  <span>
                    <span aria-hidden="true">
                      {currentCapacity}/{CAPACITY_PER_WEEK}⚡
                    </span>
                    <span className="visually-hidden">
                      {currentCapacity} из {CAPACITY_PER_WEEK} мощности
                    </span>
                  </span>
                </div>
                <div className="tycoon-placed">
                  {currentWeekCards.length === 0 && <span className="tycoon-empty">—</span>}
                  {currentWeekCards.map((id) => {
                    const card = level.deck.find((item) => item.id === id)
                    if (!card) return null
                    return (
                      <button
                        key={id}
                        type="button"
                        className="tycoon-placed-card"
                        disabled={snapshot.phase !== 'planning'}
                        onClick={() => sceneRef.current?.removeCard(id)}
                        aria-label={`Убрать ${card.name} из недели`}
                      >
                        <span>{card.name}</span>
                        <b aria-hidden="true">×</b>
                      </button>
                    )
                  })}
                </div>
                {currentConflicts.length > 0 && (
                  <p className="tycoon-warn">
                    <span aria-hidden="true">! −25% · T−{CONFLICT_TRUST_PENALTY}</span>
                    <span className="visually-hidden">
                      Конфликт команд: эффекты слабее, доверие ниже.
                    </span>
                  </p>
                )}
                <div className="tycoon-keyboard-actions">
                  <button
                    type="button"
                    className="tycoon-secondary"
                    disabled={!selectedCard || !currentPlacement || snapshot.phase !== 'planning'}
                    onClick={() => sceneRef.current?.placeCard(snapshot.selectedCardId ?? '')}
                    aria-label={selectedCard ? `Поставить: ${selectedCard.name}` : 'Поставить карту'}
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                  <span aria-live="polite" className="tycoon-selected">
                    {selectedCard ? (
                      <>
                        <span aria-hidden="true">✓ </span>
                        {selectedCard.name}
                      </>
                    ) : (
                      '—'
                    )}
                  </span>
                </div>
              </div>
            </div>
          </details>
        </section>
      </section>
    </main>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  CSSProperties,
  ChangeEvent,
  DragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
} from 'react'
import {
  COMPLIANCE_CHAPTERS,
  COMPLIANCE_LEVELS,
  COMPLIANCE_TOTAL_LEVELS,
  EVIDENCE_BY_ID,
  RISK_CATEGORY_META,
  evidenceForLevel,
  statementsForLevel,
} from './levels'
import { evaluateLevel } from './engine'
import {
  COMPLIANCE_ACHIEVEMENTS,
  getChapterCompleted,
  getChapterStars,
  getCompletedCount,
  getComplianceGame,
  getComplianceLevelProgress,
  getNextLevel,
  getTotalStars,
  isComplianceLevelUnlocked,
  loadComplianceProgress,
  mergeComplianceProgress,
  parseComplianceProgress,
  recordLevelResult,
  saveComplianceProgress,
  serializeComplianceProgress,
} from './progress'
import type {
  AuditFinding,
  AuditReport,
  CaseStatement,
  ComplianceLevel,
  ComplianceProgress,
  ControlOption,
  EvidenceCard,
  EvidenceKind,
  RiskCategory,
  Verdict,
} from './types'
import './styles.css'

const MAP_HASH = '#/games/compliance-quest'

type Route = { name: 'map' } | { name: 'play'; levelId: number }
type Phase = 'build' | 'audit' | 'result'
type MascotMood = 'idle' | 'happy' | 'thinking'
type AuditorMood = 'idle' | 'strict' | 'happy'

const EVIDENCE_KIND_LABEL: Record<EvidenceKind, string> = {
  document: 'документ',
  log: 'журнал',
  test: 'тест',
  contract: 'договор',
}

const CONTROL_KIND_LABEL: Record<ControlOption['kind'], string> = {
  process: 'процесс',
  tech: 'техника',
  legal: 'право',
  paper: 'бумага',
  contract: 'договор',
}

const VERDICT_COPY: Record<Verdict, { stamp: string; status: string; tone: string }> = {
  approved: {
    stamp: 'ОДОБРЕНО',
    status: 'Система одобрена к масштабу',
    tone: 'approved',
  },
  conditions: {
    stamp: 'С УСЛОВИЯМИ',
    status: 'Система допущена с условиями',
    tone: 'conditions',
  },
  rejected: {
    stamp: 'ОТКЛОНЕНО',
    status: 'Система отклонена',
    tone: 'rejected',
  },
}

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/compliance-quest\/play\/(\d+)$/)
  if (match) {
    const levelId = Number(match[1])
    if (levelId >= 1 && levelId <= COMPLIANCE_TOTAL_LEVELS) return { name: 'play', levelId }
  }
  return { name: 'map' }
}

function playHash(levelId: number): string {
  return `${MAP_HASH}/play/${levelId}`
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'cq-star is-filled' : 'cq-star'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="cq-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function LockIcon() {
  return (
    <svg className="cq-lock" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'cq-arrow is-back' : 'cq-arrow'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function StampIcon() {
  return (
    <svg className="cq-stamp-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 13c0-2 1-3 1-5a3 3 0 0 1 6 0c0 2 1 3 1 5" />
      <path d="M5 20h14M7 17h10" />
    </svg>
  )
}

function Mascot({ mood = 'idle' }: { mood?: MascotMood }) {
  return (
    <svg className={`cq-mascot is-${mood}`} viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <path
        className="cq-mascot-clip"
        d="M34 18v52c0 11 7 19 16 19s16-8 16-19V30c0-9-5-15-12-15s-12 6-12 15v38c0 4 2 7 6 7s6-3 6-7V31"
      />
      <path className="cq-mascot-glint" d="M34 25c0-7 3-11 8-11" />
      <g className="cq-mascot-face">
        <circle className="cq-mascot-eye" cx="35" cy="40" r="3.3" />
        <circle className="cq-mascot-eye" cx="51" cy="40" r="3.3" />
        <path className="cq-mascot-smile" d="M35 49c3 4 8 4 11 0" />
      </g>
      <path className="cq-mascot-tie" d="M43 57l4 5 4-5-2 10 2 9-4 3-4-3 2-9z" />
    </svg>
  )
}

function Auditor({ mood }: { mood: AuditorMood }) {
  return (
    <svg className={`cq-auditor is-${mood}`} viewBox="0 0 140 120" aria-hidden="true" focusable="false">
      <ellipse className="cq-auditor-shadow" cx="70" cy="114" rx="46" ry="5" />
      <path className="cq-auditor-body" d="M25 118c4-27 22-40 45-40s41 13 45 40z" />
      <path className="cq-auditor-collar" d="M53 84l17 15 17-15" />
      <circle className="cq-auditor-head" cx="70" cy="56" r="27" />
      <path
        className="cq-auditor-hair"
        d="M43 55c-3-22 12-35 28-35s30 13 27 34c-6-10-15-15-27-15s-22 5-28 16z"
      />
      <path className="cq-auditor-bun" d="M95 34a11 11 0 1 1-1 16" />
      <g className="cq-auditor-glasses">
        <circle cx="58" cy="58" r="9" />
        <circle cx="82" cy="58" r="9" />
        <path d="M67 58h6M49 56l-7-2M91 56l7-2" />
      </g>
      <g className="cq-auditor-eyes">
        <circle cx="58" cy="58" r="2.2" />
        <circle cx="82" cy="58" r="2.2" />
      </g>
      <path className="cq-auditor-mouth" d="M64 72c4 2 8 2 12 0" />
      <path className="cq-auditor-arm" d="M103 101l18-17" />
      <g className="cq-auditor-stamp">
        <rect x="112" y="69" width="23" height="12" rx="3" transform="rotate(18 112 69)" />
        <path d="M116 81v9" />
      </g>
    </svg>
  )
}

function Disclaimer() {
  return (
    <aside className="cq-disclaimer" aria-labelledby="cq-disclaimer-title">
      <span className="cq-kicker">Важно</span>
      <h2 id="cq-disclaimer-title">Учебные архетипы, не юридическая консультация</h2>
      <p>
        EU AI Act, 243-ФЗ, 152-ФЗ, 187-ФЗ и NIST AI RMF упомянуты как ориентиры для
        тренировки решений. Это не юридическая консультация и не инструкция к применению.
        Проверяйте актуальную редакцию требований и советуйтесь с юристом. Клиника,
        пациенты, «Атлас» и «НейроЛаб» вымышлены.
      </p>
    </aside>
  )
}

function MapScreen({
  progress,
  onPlay,
  onExport,
  onImport,
}: {
  progress: ComplianceProgress
  onPlay: (levelId: number) => void
  onExport: () => void
  onImport: () => void
}) {
  const completed = getCompletedCount(progress)
  const stars = getTotalStars(progress)
  const nextLevelId = getNextLevel(progress)
  const nextLevel = COMPLIANCE_LEVELS.find((level) => level.id === nextLevelId) ?? COMPLIANCE_LEVELS[0]
  const earned = getComplianceGame(progress).achievements
  const cta =
    completed === COMPLIANCE_TOTAL_LEVELS
      ? 'Переиграть финал'
      : completed > 0
        ? 'Продолжить'
        : 'Открыть первое дело'

  return (
    <main className="cq-map-main">
      <section className="cq-hero">
        <div className="cq-hero-copy">
          <span className="cq-kicker">Регуляторный практикум · 12 дел</span>
          <h1>
            Одно AI-дело.
            <br />
            <em>Двенадцать проверок.</em>
          </h1>
          <p className="cq-hero-lead">
            Классифицируй систему, подшей доказательства и защити пакет перед аудитором.
            Красная печать видна сразу — как и зелёная.
          </p>
          <div className="cq-hero-actions">
            <button type="button" className="cq-button cq-button-primary" onClick={() => onPlay(nextLevel.id)}>
              {cta}
              <Arrow />
            </button>
            <button type="button" className="cq-button cq-button-ghost" onClick={onImport}>
              Импорт
            </button>
            <button type="button" className="cq-button cq-button-ghost" onClick={onExport}>
              Экспорт
            </button>
          </div>
          <div className="cq-hero-stats">
            <div>
              <strong>{completed}/12</strong>
              <span>дел закрыто</span>
            </div>
            <div>
              <strong>{stars}/36</strong>
              <span>звёзд собрано</span>
            </div>
            <div>
              <strong>{Math.round((stars / 36) * 100)}%</strong>
              <span>чистоты</span>
            </div>
          </div>
        </div>

        <aside className="cq-hero-desk" aria-label="Стол комплаенс-офицера">
          <div className="cq-desk-scene" aria-hidden="true">
            <span className="cq-scene-tape" />
            <div className="cq-scene-folder">
              <span className="cq-scene-tab">ДЕЛО 12</span>
              <span className="cq-scene-label">Оценка AI-системы</span>
              <div className="cq-scene-lines">
                <i />
                <i />
                <i />
                <i />
              </div>
              <span className="cq-scene-stamp">RISK</span>
            </div>
            <div className="cq-scene-mascot">
              <Mascot mood="happy" />
              <b>Клерк</b>
              <span>хранитель доказательств</span>
            </div>
            <div className="cq-scene-note">«Без бумаги нет вывода»</div>
          </div>
          <div className="cq-next-strip">
            <span className="cq-kicker">Следующее дело</span>
            <h2>{nextLevel.title}</h2>
            <p>
              {nextLevel.stage.name} · {nextLevel.stage.version}
            </p>
            <span className="cq-next-objective">{nextLevel.objective}</span>
          </div>
        </aside>
      </section>

      <section className="cq-chapters" aria-label="Карта аудита">
        {COMPLIANCE_CHAPTERS.map((chapter) => {
          const chapterLevels = COMPLIANCE_LEVELS.filter((level) => level.chapter === chapter.id)
          const chapterStars = getChapterStars(progress, chapter.id)
          return (
            <article className="cq-chapter" key={chapter.id}>
              <header className="cq-chapter-head">
                <span className="cq-chapter-num">{String(chapter.id).padStart(2, '0')}</span>
                <div className="cq-chapter-copy">
                  <span className="cq-kicker">Глава {chapter.id}</span>
                  <h2>{chapter.title}</h2>
                  <p>{chapter.subtitle}</p>
                </div>
                <span className="cq-chapter-stars">
                  {getChapterCompleted(progress, chapter.id)}/4 · {chapterStars}/12
                  <Stars value={Math.round(chapterStars / 4)} />
                </span>
              </header>
              <div className="cq-node-row">
                {chapterLevels.map((level) => {
                  const unlocked = isComplianceLevelUnlocked(progress, level.id)
                  const saved = getComplianceLevelProgress(progress, level.id)
                  const current = level.id === nextLevel.id && unlocked && saved.status !== 'completed'
                  const state = !unlocked
                    ? 'заперто'
                    : saved.status === 'completed'
                      ? 'в архиве'
                      : current
                        ? 'сейчас'
                        : 'открыть'
                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={`cq-node${saved.status === 'completed' ? ' is-done' : ''}${current ? ' is-current' : ''}${!unlocked ? ' is-locked' : ''}`}
                      onClick={() => onPlay(level.id)}
                      disabled={!unlocked}
                      aria-label={`Дело ${level.id}: ${level.title}. ${state}.`}
                    >
                      <span className="cq-node-top">
                        <span className="cq-node-index">{String(level.id).padStart(2, '0')}</span>
                        {current && <span className="cq-node-here">ты здесь</span>}
                      </span>
                      <span className="cq-node-title">{level.title}</span>
                      <span className="cq-node-stage">{level.stage.name}</span>
                      <span className="cq-node-foot">
                        {unlocked ? (
                          <>
                            <Stars value={saved.stars} />
                            <span>{state}</span>
                          </>
                        ) : (
                          <>
                            <LockIcon />
                            <span>{state}</span>
                          </>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            </article>
          )
        })}
      </section>

      <section className="cq-map-bottom">
        <div className="cq-achievements" aria-label="Значки">
          <div className="cq-map-section-head">
            <span className="cq-kicker">Полка значков</span>
            <h2>Следы работы</h2>
          </div>
          <div className="cq-achievement-row">
            {COMPLIANCE_ACHIEVEMENTS.map((achievement) => (
              <span
                key={achievement.id}
                className={earned.includes(achievement.id) ? 'cq-achievement is-earned' : 'cq-achievement'}
              >
                <b>{achievement.label}</b>
                <small>{achievement.description}</small>
              </span>
            ))}
          </div>
        </div>
        <div className="cq-map-tip">
          <Mascot mood="thinking" />
          <div>
            <span className="cq-kicker">Клерк подсказывает</span>
            <p>
              Поставь штамп классификации, приложи доказательства к утверждениям, выбери
              меры и нажми «Подать дело». Аудитор покажет, где пакет рвётся.
            </p>
          </div>
        </div>
      </section>

      <Disclaimer />
    </main>
  )
}

function RiskBoard({
  level,
  chosen,
  armed,
  disabled,
  active,
  finding,
  onArm,
  onChoose,
  onDropCategory,
  onDragStart,
}: {
  level: ComplianceLevel
  chosen: RiskCategory | null
  armed: boolean
  disabled: boolean
  active: boolean
  finding: AuditFinding | null
  onArm: () => void
  onChoose: (category: RiskCategory) => void
  onDropCategory: (event: DragEvent<HTMLButtonElement>, category: RiskCategory) => void
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
}) {
  const categories: RiskCategory[] = level.classify?.options ?? [
    'prohibited',
    'high',
    'limited',
    'minimal',
  ]
  const inherited = !level.classify

  return (
    <section className={`cq-risk-board${active ? ' is-active' : ''}`} aria-labelledby="cq-risk-title">
      <header className="cq-board-head">
        <div>
          <span className="cq-kicker">Риск-доска</span>
          <h2 id="cq-risk-title">{level.classify ? level.classify.prompt : 'Классификация системы'}</h2>
        </div>
        <span className="cq-board-hint">
          {inherited ? 'унаследовано' : armed ? 'выбери категорию' : 'перетащи карточку'}
        </span>
      </header>

      <button
        type="button"
        className={`cq-system-chip${armed ? ' is-armed' : ''}${chosen ? ' is-filed' : ''}`}
        draggable={!disabled && !inherited}
        onDragStart={onDragStart}
        onClick={onArm}
        disabled={disabled || inherited}
        aria-pressed={armed}
        aria-label={`Карточка системы ${level.stage.name} ${level.stage.version}. ${inherited ? 'Классификация унаследована.' : 'Выбери её, затем нажми категорию.'}`}
      >
        <span className="cq-system-chip-mark" aria-hidden="true">
          AI
        </span>
        <span className="cq-system-chip-copy">
          <b>{level.stage.name}</b>
          <small>
            {level.stage.version} · {level.stage.purpose}
          </small>
        </span>
        {!inherited && <span className="cq-system-chip-drag" aria-hidden="true">⠿</span>}
      </button>

      <div className="cq-pockets">
        {categories.map((category) => {
          const meta = RISK_CATEGORY_META[category]
          const isChosen = chosen === category
          return (
            <button
              key={category}
              type="button"
              className={`cq-pocket is-${category}${isChosen ? ' is-chosen' : ''}${active && isChosen ? ' is-scanning' : ''}`}
              onClick={() => onChoose(category)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => onDropCategory(event, category)}
              disabled={disabled || inherited}
              aria-pressed={isChosen}
              aria-label={`${meta.label}. ${meta.description}`}
            >
              <span className="cq-pocket-label">{meta.short}</span>
              <span className="cq-pocket-desc">{meta.description}</span>
              {isChosen && (
                <span className={`cq-stamp${finding ? ` is-${finding.result}` : ''}`}>
                  {finding?.result === 'fail' ? 'НЕВЕРНО' : finding?.result === 'pass' ? 'ВЕРНО' : 'КЛАСС'}
                </span>
              )}
              {active && isChosen && <span className="cq-pocket-ping" aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <p className="cq-board-note">
        {inherited
          ? `Режим «${RISK_CATEGORY_META[level.stage.risk].label}» зафиксирован ранее. Сейчас проверяем доказательства и меры.`
          : 'Перетащи карточку системы в категорию или выбери её и нажми на поле. Штамп можно переставить до подачи.'}
      </p>
    </section>
  )
}

function CaseFile({
  level,
  statements,
  attached,
  findings,
  activeTarget,
  disabled,
  onSlotClick,
  onDropEvidence,
}: {
  level: ComplianceLevel
  statements: CaseStatement[]
  attached: Record<string, string>
  findings: Record<string, AuditFinding>
  activeTarget: string
  disabled: boolean
  onSlotClick: (statementId: string) => void
  onDropEvidence: (event: DragEvent<HTMLButtonElement>, statementId: string) => void
}) {
  const claims = statements.filter((statement) => statement.kind === 'claim')
  const backed = claims.filter((statement) => attached[statement.id]).length

  return (
    <section className={`cq-case${activeTarget ? ' is-auditing' : ''}`} aria-labelledby="cq-case-title">
      <span className="cq-case-tab">ДЕЛО {String(level.id).padStart(2, '0')}</span>
      <header className="cq-case-head">
        <div>
          <span className="cq-kicker">Материалы дела</span>
          <h2 id="cq-case-title">Что утверждает клиника</h2>
        </div>
        <span className="cq-case-count">
          <b>
            {backed}/{claims.length}
          </b>
          <small>подшито</small>
        </span>
      </header>

      <ol className="cq-statement-list">
        {statements.map((statement, index) => {
          const evidenceId = attached[statement.id]
          const card = evidenceId ? EVIDENCE_BY_ID[evidenceId] : undefined
          const finding = findings[statement.id]
          const isCurrent = activeTarget === statement.id
          return (
            <li
              key={statement.id}
              className={`cq-statement${statement.kind === 'claim' ? ' is-claim' : ' is-context'}${card ? ' is-backed' : ''}${isCurrent ? ' is-current' : ''}`}
            >
              <span className="cq-statement-index">{String(index + 1).padStart(2, '0')}</span>
              <div className="cq-statement-body">
                <span className="cq-statement-kind">
                  {statement.kind === 'claim' ? 'утверждение' : 'контекст'}
                </span>
                <p className="cq-statement-text">{statement.text}</p>
                {statement.kind === 'claim' ? (
                  <button
                    type="button"
                    className={`cq-slot${card ? ' is-filled' : ''}`}
                    onClick={() => onSlotClick(statement.id)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => onDropEvidence(event, statement.id)}
                    disabled={disabled}
                    aria-label={
                      card
                        ? `Снять доказательство «${card.title}» с утверждения ${index + 1}`
                        : `Приложить выбранное доказательство к утверждению ${index + 1}`
                    }
                  >
                    {card ? (
                      <>
                        <span className="cq-slot-check" aria-hidden="true">
                          ✓
                        </span>
                        <span className="cq-slot-copy">
                          <b>{card.title}</b>
                          <small>{card.source}</small>
                        </span>
                        <span className="cq-slot-x" aria-hidden="true">
                          ×
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="cq-slot-plus" aria-hidden="true">
                          +
                        </span>
                        <span>Приложить доказательство</span>
                      </>
                    )}
                  </button>
                ) : (
                  <span className="cq-context-mark">не требует доказательства</span>
                )}
              </div>
              {finding && (
                <span className={`cq-stamp-mini is-${finding.result}`} role="img" aria-label={finding.label}>
                  {finding.result === 'pass' ? '✓' : finding.result === 'fail' ? '×' : '!'}
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <p className="cq-case-note">
        Контекст принимают как есть. Каждое утверждение аудитор сверяет с карточкой.
      </p>
    </section>
  )
}

function EvidenceTray({
  cards,
  attached,
  selected,
  disabled,
  onSelect,
  onDragStart,
}: {
  cards: EvidenceCard[]
  attached: Record<string, string>
  selected: string | null
  disabled: boolean
  onSelect: (cardId: string) => void
  onDragStart: (event: DragEvent<HTMLButtonElement>, cardId: string) => void
}) {
  const attachedIds = new Set(Object.values(attached))
  const remaining = cards.filter((card) => !attachedIds.has(card.id))

  return (
    <section className="cq-tray" aria-labelledby="cq-tray-title">
      <header className="cq-tray-head">
        <div>
          <span className="cq-kicker">Лоток</span>
          <h2 id="cq-tray-title">Доказательства</h2>
        </div>
        <span className="cq-tray-count">
          {remaining.length}/{cards.length}
        </span>
      </header>
      <p className="cq-tray-hint">
        Перетащи карточку в дело или выбери её и нажми на слот. Одна карточка — одно
        утверждение.
      </p>
      <div className="cq-evidence-rack">
        {remaining.length === 0 ? (
          <p className="cq-empty">Все карточки разложены по делу.</p>
        ) : (
          remaining.map((card) => (
            <button
              key={card.id}
              type="button"
              className={`cq-evidence-card is-${card.kind}${selected === card.id ? ' is-selected' : ''}`}
              onClick={() => onSelect(card.id)}
              draggable={!disabled}
              onDragStart={(event) => onDragStart(event, card.id)}
              disabled={disabled}
              aria-pressed={selected === card.id}
            >
              <span className={`cq-evidence-tag is-${card.kind}`}>{EVIDENCE_KIND_LABEL[card.kind]}</span>
              <b>{card.title}</b>
              <small>{card.summary}</small>
              <span className="cq-evidence-source">{card.source}</span>
            </button>
          ))
        )}
      </div>
    </section>
  )
}

function ControlRack({
  level,
  selected,
  finding,
  disabled,
  onToggle,
}: {
  level: ComplianceLevel
  selected: string[]
  finding: AuditFinding | null
  disabled: boolean
  onToggle: (controlId: string) => void
}) {
  const plan = selected.flatMap((id) => {
    const control = level.controls.find((item) => item.id === id)
    return control ? [control] : []
  })

  return (
    <section className="cq-controls" aria-labelledby="cq-controls-title">
      <header className="cq-controls-head">
        <div>
          <span className="cq-kicker">Полка мер</span>
          <h2 id="cq-controls-title">План действий</h2>
        </div>
        <span className="cq-controls-count">
          {selected.length}/{level.maxControls}
        </span>
      </header>

      <div className="cq-plan" aria-label="Выбранные меры">
        {plan.length === 0 ? (
          <span className="cq-plan-empty">Выбери меры с полки. Больше — не всегда лучше.</span>
        ) : (
          plan.map((control) => (
            <button
              key={control.id}
              type="button"
              className="cq-plan-slot"
              onClick={() => onToggle(control.id)}
              disabled={disabled}
              aria-label={`Убрать меру «${control.label}»`}
            >
              <span>{control.label}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))
        )}
        {finding && (
          <span className={`cq-plan-stamp is-${finding.result}`} aria-hidden="true">
            {finding.result === 'pass' ? 'ПРИНЯТО' : finding.result === 'fail' ? 'ПРОБЕЛ' : 'ЛИШНЕЕ'}
          </span>
        )}
      </div>

      <div className="cq-control-rack">
        {level.controls.map((control) => {
          const active = selected.includes(control.id)
          return (
            <button
              key={control.id}
              type="button"
              className={`cq-control-card${active ? ' is-selected' : ''}`}
              onClick={() => onToggle(control.id)}
              disabled={disabled}
              aria-pressed={active}
            >
              <span className={`cq-control-kind is-${control.kind}`}>{CONTROL_KIND_LABEL[control.kind]}</span>
              <b>{control.label}</b>
              <small>{control.detail}</small>
              <span className="cq-control-mark" aria-hidden="true">
                {active ? '✓' : '+'}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function AuditorPanel({
  mood,
  status,
  tone,
  speech,
}: {
  mood: AuditorMood
  status: string
  tone: string
  speech: string
}) {
  return (
    <section className="cq-auditor-panel" aria-label="Аудитор">
      <div className="cq-auditor-portrait">
        <Auditor mood={mood} />
        <span className={`cq-auditor-status is-${tone}`}>{status}</span>
      </div>
      <div className="cq-auditor-copy">
        <span className="cq-kicker">Аудитор</span>
        <b>Вера Соколова</b>
        <p className="cq-auditor-speech" aria-live="polite">
          {speech}
        </p>
      </div>
    </section>
  )
}

function DecisionMeter({ value, tone }: { value: number; tone: string }) {
  return (
    <section className={`cq-meter is-${tone}`} aria-labelledby="cq-meter-title">
      <div className="cq-meter-head">
        <span id="cq-meter-title">Шкала решения</span>
        <b>{value}</b>
      </div>
      <div
        className="cq-meter-track"
        role="progressbar"
        aria-label="Решение аудитора"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
      >
        <span style={{ width: `${value}%` }} />
      </div>
      <div className="cq-meter-scale" aria-hidden="true">
        <span>отказ</span>
        <span>условия</span>
        <span>одобрено</span>
      </div>
    </section>
  )
}

function ResultPanel({
  level,
  report,
  sectionRef,
  onRetry,
  onNext,
  onBack,
}: {
  level: ComplianceLevel
  report: AuditReport
  sectionRef: RefObject<HTMLElement | null>
  onRetry: () => void
  onNext: () => void
  onBack: () => void
}) {
  const copy = VERDICT_COPY[report.verdict]
  const approved = report.verdict === 'approved'
  const isLast = level.id === COMPLIANCE_TOTAL_LEVELS

  return (
    <section
      className={`cq-result is-${copy.tone}`}
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="cq-result-title"
    >
      {approved && (
        <div className="cq-confetti" aria-hidden="true">
          {Array.from({ length: 18 }).map((_, index) => (
            <i key={index} style={{ '--i': index } as CSSProperties} />
          ))}
        </div>
      )}

      <div className="cq-result-top">
        <div>
          <span className="cq-kicker">Аудитор закончил</span>
          <h2 id="cq-result-title">{report.headline}</h2>
          <p className="cq-result-summary">{report.summary}</p>
        </div>
        <div className="cq-result-score">
          <Stars value={report.stars} />
          <strong>{report.score}</strong>
          <span>/100</span>
        </div>
      </div>

      <div className={`cq-verdict-stamp is-${copy.tone}`}>{copy.stamp}</div>
      <p className={`cq-status-change is-${copy.tone}`}>
        <span aria-hidden="true">{approved ? '●' : report.verdict === 'conditions' ? '◐' : '○'}</span>
        {copy.status}
      </p>

      <div className="cq-result-grid">
        <div>
          <span>Классификация</span>
          <b>{report.classificationCorrect ? 'верно' : 'ошибка'}</b>
        </div>
        <div>
          <span>Доказательства</span>
          <b>
            {report.claimsSupported}/{report.claimsTotal}
          </b>
        </div>
        <div>
          <span>Обязательные меры</span>
          <b>
            {report.coreSelected}/{report.coreTotal}
          </b>
        </div>
        <div>
          <span>Бюрократия</span>
          <b>{report.bureaucracy}%</b>
        </div>
      </div>

      <div className="cq-findings" aria-label="Замечания аудитора">
        {report.findings.map((finding) => (
          <div className={`cq-finding is-${finding.result}`} key={finding.id}>
            <span className="cq-finding-mark" aria-hidden="true">
              {finding.result === 'pass' ? '✓' : finding.result === 'fail' ? '×' : '!'}
            </span>
            <div>
              <b>{finding.label}</b>
              <p>{finding.detail}</p>
            </div>
          </div>
        ))}
      </div>

      <p className="cq-debrief">{level.debrief}</p>

      {!approved && (
        <div className="cq-result-hint">
          <b>Подсказка</b>
          <span>{level.hint}</span>
        </div>
      )}

      <div className="cq-result-actions">
        {approved ? (
          <>
            {!isLast && (
              <button type="button" className="cq-button cq-button-primary" onClick={onNext}>
                Следующее дело
                <Arrow />
              </button>
            )}
            <button type="button" className="cq-button cq-button-quiet" onClick={onRetry}>
              Переиграть
            </button>
            <button type="button" className="cq-button cq-button-quiet" onClick={onBack}>
              К карте
            </button>
          </>
        ) : (
          <>
            <button type="button" className="cq-button cq-button-primary" onClick={onRetry}>
              Пересобрать пакет
            </button>
            <button type="button" className="cq-button cq-button-quiet" onClick={onBack}>
              К карте
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function LevelScreen({
  level,
  progress,
  onBack,
  onNext,
  onResult,
}: {
  level: ComplianceLevel
  progress: ComplianceProgress
  onBack: () => void
  onNext: () => void
  onResult: (levelId: number, stars: 0 | 1 | 2 | 3, score: number, passed: boolean) => void
}) {
  const saved = getComplianceLevelProgress(progress, level.id)
  const statements = useMemo(() => statementsForLevel(level), [level])
  const allEvidence = useMemo(() => evidenceForLevel(level), [level])
  const claims = useMemo(() => statements.filter((statement) => statement.kind === 'claim'), [statements])

  const [phase, setPhase] = useState<Phase>('build')
  const [category, setCategory] = useState<RiskCategory | null>(level.classify ? null : level.stage.risk)
  const [armed, setArmed] = useState(false)
  const [selectedEvidence, setSelectedEvidence] = useState<string | null>(null)
  const [attached, setAttached] = useState<Record<string, string>>({})
  const [controls, setControls] = useState<string[]>([])
  const [report, setReport] = useState<AuditReport | null>(null)
  const [revealed, setRevealed] = useState(0)
  const [message, setMessage] = useState('')
  const recordedRef = useRef(false)
  const resultRef = useRef<HTMLElement>(null)

  const revealedFindings = report ? report.findings.slice(0, revealed) : []
  const findingsByTarget: Record<string, AuditFinding> = {}
  for (const finding of revealedFindings) {
    findingsByTarget[finding.target] = finding
  }
  const latestFinding = report && revealed > 0 ? report.findings[revealed - 1] : undefined
  const activeTarget = latestFinding?.target ?? ''

  const meterValue =
    phase === 'result' && report
      ? report.score
      : phase === 'audit' && report
        ? Math.round((report.score * revealed) / Math.max(1, report.findings.length))
        : 0
  const meterTone =
    phase === 'build'
      ? 'draft'
      : meterValue >= 92
        ? 'approved'
        : meterValue >= 50
          ? 'conditions'
          : 'rejected'
  const status =
    phase === 'result' && report
      ? VERDICT_COPY[report.verdict].status
      : phase === 'audit'
        ? 'на проверке'
        : 'черновик'
  const statusTone =
    phase === 'result' && report
      ? VERDICT_COPY[report.verdict].tone
      : phase === 'audit'
        ? 'audit'
        : 'draft'
  const auditorMood: AuditorMood =
    phase === 'audit' ? 'strict' : phase === 'result' && report ? (report.verdict === 'approved' ? 'happy' : 'strict') : 'idle'
  const auditorSpeech =
    latestFinding?.detail ??
    (phase === 'result' && report ? report.summary : level.auditor)

  useEffect(() => {
    if (phase !== 'audit' || !report) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = reduced ? 90 : 560
    const timers: number[] = []
    report.findings.forEach((_, index) => {
      timers.push(window.setTimeout(() => setRevealed(index + 1), step * (index + 1)))
    })
    timers.push(
      window.setTimeout(
        () => {
          setPhase('result')
          setRevealed(report.findings.length)
          if (!recordedRef.current) {
            recordedRef.current = true
            onResult(level.id, report.stars, report.score, report.verdict === 'approved')
          }
          window.setTimeout(() => resultRef.current?.focus(), 60)
        },
        step * report.findings.length + (reduced ? 120 : 520),
      ),
    )
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [phase, report, level.id, onResult])

  const canRun = phase === 'build' && (!level.classify || category !== null)

  function chooseCategory(next: RiskCategory) {
    if (phase !== 'build' || !level.classify) return
    setCategory(next)
    setArmed(false)
    setMessage(`Штамп «${RISK_CATEGORY_META[next].short}» поставлен.`)
  }

  function armSystem() {
    if (phase !== 'build' || !level.classify) return
    setArmed((current) => !current)
    setMessage('Карточка системы выбрана. Нажми категорию на риск-доске.')
  }

  function handleCategoryDrop(event: DragEvent<HTMLButtonElement>, next: RiskCategory) {
    event.preventDefault()
    if (phase !== 'build' || !level.classify) return
    chooseCategory(next)
  }

  function handleSystemDrag(event: DragEvent<HTMLButtonElement>) {
    event.dataTransfer.setData('text/plain', 'system')
    event.dataTransfer.effectAllowed = 'move'
    setArmed(true)
  }

  function placeEvidence(statementId: string, evidenceId: string) {
    if (phase !== 'build') return
    const card = allEvidence.find((item) => item.id === evidenceId)
    if (!card) return
    setAttached((current) => {
      const next = { ...current }
      for (const key of Object.keys(next)) {
        if (next[key] === evidenceId) delete next[key]
      }
      next[statementId] = evidenceId
      return next
    })
    setSelectedEvidence(null)
    setMessage(`«${card.title}» приложено к утверждению.`)
  }

  function handleSlotClick(statementId: string) {
    if (phase !== 'build') return
    if (selectedEvidence) {
      placeEvidence(statementId, selectedEvidence)
      return
    }
    const current = attached[statementId]
    if (current) {
      const card = EVIDENCE_BY_ID[current]
      setAttached((existing) => {
        const next = { ...existing }
        delete next[statementId]
        return next
      })
      setMessage(card ? `«${card.title}» вернулось в лоток.` : 'Карточка вернулась в лоток.')
      return
    }
    setMessage('Сначала выбери карточку доказательства в лотке.')
  }

  function handleEvidenceDrop(event: DragEvent<HTMLButtonElement>, statementId: string) {
    event.preventDefault()
    const evidenceId = event.dataTransfer.getData('text/plain') || selectedEvidence
    if (evidenceId && evidenceId !== 'system') placeEvidence(statementId, evidenceId)
  }

  function handleEvidenceDrag(event: DragEvent<HTMLButtonElement>, cardId: string) {
    event.dataTransfer.setData('text/plain', cardId)
    event.dataTransfer.effectAllowed = 'move'
    setSelectedEvidence(cardId)
  }

  function selectEvidence(cardId: string) {
    if (phase !== 'build') return
    if (selectedEvidence === cardId) {
      setSelectedEvidence(null)
      setMessage('Карточка осталась в лотке.')
      return
    }
    const card = EVIDENCE_BY_ID[cardId]
    setSelectedEvidence(cardId)
    setMessage(card ? `«${card.title}» выбрано. Нажми на слот утверждения.` : 'Карточка выбрана.')
  }

  function toggleControl(controlId: string) {
    if (phase !== 'build') return
    if (controls.includes(controlId)) {
      setControls((current) => current.filter((id) => id !== controlId))
      setMessage('Мера убрана из плана.')
      return
    }
    if (controls.length >= level.maxControls) {
      setMessage(`В плане уже ${level.maxControls} ${plural(level.maxControls, ['мера', 'меры', 'мер'])}. Убери лишнюю.`)
      return
    }
    setControls((current) => [...current, controlId])
    setMessage('Мера добавлена в план.')
  }

  function runAudit() {
    if (!canRun) {
      setMessage('Сначала поставь штамп классификации.')
      return
    }
    const result = evaluateLevel(level, {
      category: category ?? level.stage.risk,
      evidence: attached,
      controls,
    })
    setReport(result)
    setPhase('audit')
    setRevealed(0)
    setArmed(false)
    setSelectedEvidence(null)
    setMessage('Аудитор открывает дело и идёт по доказательствам…')
  }

  function resetDraft() {
    setAttached({})
    setControls([])
    setSelectedEvidence(null)
    setCategory(level.classify ? null : level.stage.risk)
    setArmed(false)
    setMessage('Черновик очищен.')
  }

  function retry() {
    setPhase('build')
    setReport(null)
    setRevealed(0)
    setAttached({})
    setControls([])
    setSelectedEvidence(null)
    setCategory(level.classify ? null : level.stage.risk)
    setArmed(false)
    setMessage('')
    recordedRef.current = false
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }

  const boardFinding = findingsByTarget.classification ?? null
  const activeBoard = activeTarget === 'classification'
  const activeControls = activeTarget === 'controls'
  const backedCount = claims.filter((claim) => attached[claim.id]).length
  const defaultHint = level.classify
    ? 'Поставь штамп, подшей доказательства, выбери меры — и подай дело.'
    : 'Подшей доказательства, выбери меры — и подай дело.'

  return (
    <main className="cq-level-main">
      <header className="cq-level-head">
        <button type="button" className="cq-back" onClick={onBack}>
          <Arrow back /> Карта
        </button>
        <div className="cq-level-meta">
          <span>Глава {level.chapter}</span>
          <span>·</span>
          <span>
            Дело {String(level.id).padStart(2, '0')} / {COMPLIANCE_TOTAL_LEVELS}
          </span>
        </div>
        <div className="cq-level-best">
          {saved.status === 'completed' ? (
            <>
              <Stars value={saved.stars} />
              <span>{saved.bestScore}/100</span>
            </>
          ) : saved.attempts > 0 ? (
            <span>
              {saved.attempts} {plural(saved.attempts, ['попытка', 'попытки', 'попыток'])}
            </span>
          ) : (
            <span>первая попытка</span>
          )}
        </div>
      </header>

      <section className="cq-brief">
        <div className="cq-brief-copy">
          <span className="cq-kicker">
            {level.stage.name} · {level.stage.version}
          </span>
          <h1>{level.title}</h1>
          <p>{level.brief}</p>
          <div className="cq-brief-meta">
            <span className="cq-objective">Цель: {level.objective}</span>
            <span className="cq-regulation">{level.regulation}</span>
            <span className={`cq-status-pill is-${statusTone}`}>{status}</span>
          </div>
        </div>
        <div className="cq-system-aside" aria-label="Карточка системы">
          <span className="cq-system-aside-mark">AI</span>
          <div>
            <span className="cq-kicker">Система</span>
            <b>
              {level.stage.name} {level.stage.version}
            </b>
            <small>{level.stage.change}</small>
            <span className="cq-system-data">Данные: {level.stage.data}</span>
          </div>
        </div>
      </section>

      <div className="cq-desk">
        <aside className="cq-auditor-column">
          <AuditorPanel
            mood={auditorMood}
            status={status}
            tone={statusTone}
            speech={auditorSpeech}
          />
          <DecisionMeter value={meterValue} tone={meterTone} />
          <div className="cq-case-summary">
            <span className="cq-kicker">Пакет</span>
            <div>
              <span>Доказательства</span>
              <b>
                {backedCount}/{claims.length}
              </b>
            </div>
            <div>
              <span>Меры</span>
              <b>
                {controls.length}/{level.maxControls}
              </b>
            </div>
            <div>
              <span>Классификация</span>
              <b>{category ? RISK_CATEGORY_META[category].short : '—'}</b>
            </div>
          </div>
        </aside>

        <div className="cq-workbench">
          <RiskBoard
            level={level}
            chosen={category}
            armed={armed}
            disabled={phase !== 'build'}
            active={phase === 'audit' && activeBoard}
            finding={boardFinding}
            onArm={armSystem}
            onChoose={chooseCategory}
            onDropCategory={handleCategoryDrop}
            onDragStart={handleSystemDrag}
          />

          <CaseFile
            level={level}
            statements={statements}
            attached={attached}
            findings={findingsByTarget}
            activeTarget={phase === 'audit' ? activeTarget : ''}
            disabled={phase !== 'build'}
            onSlotClick={handleSlotClick}
            onDropEvidence={handleEvidenceDrop}
          />

          <EvidenceTray
            cards={allEvidence}
            attached={attached}
            selected={selectedEvidence}
            disabled={phase !== 'build'}
            onSelect={selectEvidence}
            onDragStart={handleEvidenceDrag}
          />

          <div
            className={
              phase === 'audit' && activeControls ? 'cq-controls-wrap is-active' : 'cq-controls-wrap'
            }
          >
            <ControlRack
              level={level}
              selected={controls}
              finding={findingsByTarget.controls ?? null}
              disabled={phase !== 'build'}
              onToggle={toggleControl}
            />
          </div>

          <div className="cq-run-row">
            <p className="cq-run-hint" aria-live="polite">
              {message || defaultHint}
            </p>
            <div className="cq-run-actions">
              <button
                type="button"
                className="cq-button cq-button-quiet"
                onClick={resetDraft}
                disabled={phase !== 'build'}
              >
                Очистить
              </button>
              <button
                type="button"
                className="cq-button cq-button-primary cq-run"
                onClick={runAudit}
                disabled={!canRun}
              >
                {phase === 'audit' ? 'Аудитор идёт…' : level.boss ? 'Защитить дело' : 'Подать дело'}
                <StampIcon />
              </button>
            </div>
          </div>
        </div>
      </div>

      {phase === 'result' && report && (
        <ResultPanel
          level={level}
          report={report}
          sectionRef={resultRef}
          onRetry={retry}
          onNext={onNext}
          onBack={onBack}
        />
      )}

      <p className="cq-legal-note">
        Учебный кейс. EU AI Act, 152-ФЗ, 243-ФЗ, 187-ФЗ и NIST AI RMF — ориентиры для
        тренировки, не юридическая консультация.
      </p>
    </main>
  )
}

function GameApp() {
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [progress, setProgress] = useState<ComplianceProgress>(() => loadComplianceProgress())
  const [candidate, setCandidate] = useState<ComplianceProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)

  const activeLevel = route.name === 'play' ? COMPLIANCE_LEVELS.find((level) => level.id === route.levelId) : undefined
  const canPlay = activeLevel ? isComplianceLevelUnlocked(progress, activeLevel.id) : false
  const dialogOpen = Boolean(candidate) || Boolean(importError)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveComplianceProgress(progress)
  }, [progress])

  useEffect(() => {
    document.title =
      route.name === 'play' && activeLevel
        ? `${activeLevel.title} — Compliance Quest`
        : 'Compliance Quest — SkillForge'
  }, [route, activeLevel])

  useEffect(() => {
    if (!window.location.hash) window.location.hash = MAP_HASH
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [route])

  useEffect(() => {
    if (dialogOpen) closeRef.current?.focus()
  }, [dialogOpen])

  useEffect(() => {
    if (!dialogOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCandidate(null)
        setImportError('')
        window.setTimeout(() => triggerRef.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialogOpen])

  const play = useCallback((levelId: number) => {
    window.location.hash = playHash(levelId)
  }, [])

  const backToMap = useCallback(() => {
    window.location.hash = MAP_HASH
  }, [])

  const nextLevel = useCallback(() => {
    if (!activeLevel) return
    const next = activeLevel.id + 1
    window.location.hash = next > COMPLIANCE_TOTAL_LEVELS ? MAP_HASH : playHash(next)
  }, [activeLevel])

  const handleResult = useCallback(
    (levelId: number, stars: 0 | 1 | 2 | 3, score: number, passed: boolean) => {
      setProgress((current) => recordLevelResult(current, levelId, { stars, score, passed }))
    },
    [],
  )

  function exportProgress() {
    const blob = new Blob([serializeComplianceProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-compliance-quest-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function openImport() {
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setImportError('')
    fileRef.current?.click()
  }

  async function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) {
      setCandidate(null)
      setImportError('Файл больше 1 МБ. Это не похоже на файл прогресса.')
      return
    }
    try {
      const text = await file.text()
      setCandidate(parseComplianceProgress(text))
      setImportError('')
    } catch (error) {
      setCandidate(null)
      setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    const incoming = candidate
    setProgress((current) =>
      mode === 'replace' ? incoming : mergeComplianceProgress(current, incoming),
    )
    closeDialog()
  }

  function closeDialog() {
    setCandidate(null)
    setImportError('')
    window.setTimeout(() => triggerRef.current?.focus(), 0)
  }

  function trapDialogFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return
    const root = dialogRef.current
    if (!root) return
    const focusable = root.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
    )
    if (focusable.length === 0) return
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

  const candidateCount = candidate ? Object.keys(getComplianceGame(candidate).levels).length : 0

  return (
    <div className="cq-shell">
      <header className="cq-topbar">
        <a className="cq-brand" href={MAP_HASH}>
          <span className="cq-brand-mark">CQ</span>
          <span>
            <b>Compliance Quest</b>
            <small>стол комплаенс-офицера</small>
          </span>
        </a>
        <span className="cq-topbar-hint">Классифицируй · подшей · защити</span>
        <div className="cq-topbar-actions">
          <button type="button" className="cq-button cq-button-quiet" onClick={openImport}>
            Импорт
          </button>
          <button type="button" className="cq-button cq-button-quiet" onClick={exportProgress}>
            Экспорт
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="cq-file"
            onChange={onImportFile}
            aria-label="Импорт прогресса Compliance Quest"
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
          onResult={handleResult}
        />
      ) : (
        <MapScreen
          progress={progress}
          onPlay={play}
          onExport={exportProgress}
          onImport={openImport}
        />
      )}

      {dialogOpen && (
        <div
          className="cq-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog()
          }}
        >
          <div
            className="cq-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cq-import-title"
            ref={dialogRef}
            onKeyDown={trapDialogFocus}
          >
            <span className="cq-kicker">JSON-прогресс</span>
            <h2 id="cq-import-title">{importError ? 'Файл не подошёл' : 'Найден прогресс'}</h2>
            {importError ? (
              <p className="cq-modal-copy">{importError}</p>
            ) : (
              <p className="cq-modal-copy">
                {candidateCount} {plural(candidateCount, ['дело', 'дела', 'дел'])} в файле. Слить с
                текущим прогрессом или заменить его?
              </p>
            )}
            <div className="cq-modal-actions">
              {candidate && (
                <>
                  <button type="button" className="cq-button cq-button-primary" onClick={() => applyImport('merge')}>
                    Слить
                  </button>
                  <button type="button" className="cq-button cq-button-quiet" onClick={() => applyImport('replace')}>
                    Заменить
                  </button>
                </>
              )}
              <button ref={closeRef} type="button" className="cq-button cq-button-quiet" onClick={closeDialog}>
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default GameApp

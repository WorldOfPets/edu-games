import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode, RefObject } from 'react'
import type {
  AggregateFn,
  ColumnDef,
  CompareOp,
  DataLevel,
  Database,
  EvidenceOption,
  JoinType,
  LevelCheck,
  LevelEvaluation,
  LevelProgress,
  LevelSubmission,
  QueryFeature,
  QueryRun,
  RunOutcome,
  SqlQuery,
  TableDef,
} from './types'
import {
  DATA_DETECTIVE_CHAPTERS,
  DATA_DETECTIVE_TOTAL_LEVELS,
  dataDetectiveLevels,
  getDataDetectiveDatabase,
} from './levels'
import {
  FEATURE_LABELS,
  evaluateCheck,
  evaluateLevel,
  formatSql,
  runQuery,
} from './engine'
import {
  DATA_DETECTIVE_ACHIEVEMENT_LABELS,
  getDataDetectiveChapterCompleted,
  getDataDetectiveChapterStars,
  getDataDetectiveCompletedCount,
  getDataDetectiveLevelProgress,
  getDataDetectiveNextLevel,
  getDataDetectiveTotalStars,
  isDataDetectiveLevelUnlocked,
  loadDataDetectiveProgress,
  mergeDataDetectiveProgress,
  parseDataDetectiveProgress,
  recordDataDetectiveRun,
  resetDataDetectiveProgress,
  saveDataDetectiveProgress,
  serializeDataDetectiveProgress,
} from './progress'
import './styles.css'

type DataDetectiveRoute = { name: 'hub' } | { name: 'play'; level: number }

type FeedbackTone = 'good' | 'bad' | 'neutral'

type Feedback = {
  tone: FeedbackTone
  text: string
}

type DraftOp =
  | '='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'isNull'
  | 'isNotNull'
  | 'in'
  | 'between'
  | 'notBetween'
  | 'like'
  | 'colEq'
  | 'colNe'
  | 'subEq'
  | 'subNe'
  | 'subGt'
  | 'subGte'
  | 'subLt'
  | 'subLte'

type DraftJoin = {
  id: string
  type: JoinType
  table: string
  left: string
  right: string
}

type DraftSelect = {
  id: string
  kind: 'column' | 'aggregate'
  fn: AggregateFn
  column: string
}

type DraftWhere = {
  id: string
  column: string
  op: DraftOp
  value: string
  value2: string
  rightColumn: string
  subTable: string
  subFn: AggregateFn
  subColumn: string
}

type DraftHaving = {
  id: string
  fn: AggregateFn
  column: string
  op: CompareOp
  value: string
}

type Draft = {
  from: string
  joins: DraftJoin[]
  select: DraftSelect[]
  where: DraftWhere[]
  groupBy: string[]
  having: DraftHaving[]
  orderIndex: number | null
  orderDirection: 'asc' | 'desc'
  limit: string
}

type ScopeEntry = {
  key: string
  table: TableDef
  column: ColumnDef
}

type ReportSelection = {
  who: string
  what: string
  evidence: string
  limitation: string
  conclusion: string
}

const HUB_HASH = '#/games/data-detective'

const TYPE_LABELS: Record<ColumnDef['type'], string> = {
  integer: 'INT',
  real: 'REAL',
  text: 'TEXT',
  date: 'DATE',
  datetime: 'TIMESTAMP',
}

const DRAFT_OP_LABELS: Record<DraftOp, string> = {
  '=': 'равно =',
  '!=': 'не равно ≠',
  '>': 'больше >',
  '>=': 'больше или равно ≥',
  '<': 'меньше <',
  '<=': 'меньше или равно ≤',
  isNull: 'IS NULL',
  isNotNull: 'IS NOT NULL',
  in: 'IN (список)',
  between: 'BETWEEN (в коридоре)',
  notBetween: 'NOT BETWEEN (вне коридора)',
  like: 'LIKE (шаблон)',
  colEq: 'колонка = колонка',
  colNe: 'колонка ≠ колонка',
  subEq: '= (подзапрос)',
  subNe: '≠ (подзапрос)',
  subGt: '> (подзапрос)',
  subGte: '≥ (подзапрос)',
  subLt: '< (подзапрос)',
  subLte: '≤ (подзапрос)',
}

const DRAFT_OPS: DraftOp[] = [
  '=',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
  'isNull',
  'isNotNull',
  'in',
  'between',
  'notBetween',
  'like',
  'colEq',
  'colNe',
  'subEq',
  'subNe',
  'subGt',
  'subGte',
  'subLt',
  'subLte',
]

const COMPARE_BY_OP: Partial<Record<DraftOp, CompareOp>> = {
  '=': '=',
  '!=': '!=',
  '>': '>',
  '>=': '>=',
  '<': '<',
  '<=': '<=',
  colEq: '=',
  colNe: '!=',
  subEq: '=',
  subNe: '!=',
  subGt: '>',
  subGte: '>=',
  subLt: '<',
  subLte: '<=',
}

const SUB_OPS: DraftOp[] = ['subEq', 'subNe', 'subGt', 'subGte', 'subLt', 'subLte']

const AGGREGATE_LABELS: Record<AggregateFn, string> = {
  count: 'COUNT',
  sum: 'SUM',
  avg: 'AVG',
  min: 'MIN',
  max: 'MAX',
}

let rowSequence = 0

function newRowId(prefix: string): string {
  rowSequence += 1
  return `${prefix}-${rowSequence}`
}

function readRoute(): DataDetectiveRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/data-detective\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= DATA_DETECTIVE_TOTAL_LEVELS) return { name: 'play', level }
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

function chapterName(chapter: 1 | 2 | 3): string {
  return DATA_DETECTIVE_CHAPTERS.find((item) => item.id === chapter)?.name ?? 'SQL'
}

function prefersReducedMotion(): boolean {
  if (typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function scrollToNode(node: HTMLElement | null): void {
  if (!node || typeof node.scrollIntoView !== 'function') return
  node.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
}

function shortColumn(key: string): string {
  const dot = key.lastIndexOf('.')
  return dot === -1 ? key : key.slice(dot + 1)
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
    <svg className="dd-warn-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  ) : (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function LevelCard({
  level,
  levelProgress,
  unlocked,
  onPlay,
}: {
  level: DataLevel
  levelProgress: LevelProgress
  unlocked: boolean
  onPlay: (id: number) => void
}) {
  const visibleSubtitle = `${level.subtitle}${
    levelProgress.status === 'completed' ? ` · ${levelProgress.bestScore}/100` : ''
  }`

  return (
    <button
      type="button"
      className={`level-card dd-level-card ${
        levelProgress.status === 'completed' ? 'is-completed' : ''
      } ${!unlocked ? 'is-locked' : ''}`}
      disabled={!unlocked}
      onClick={() => onPlay(level.id)}
    >
      <span className="visually-hidden">Уровень {level.id}:</span>
      <span className="level-index" aria-hidden="true">
        {String(level.id).padStart(2, '0')}
      </span>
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
      <span className="dd-level-sub">{visibleSubtitle}</span>
      <span className="visually-hidden">
        {levelProgress.status === 'completed'
          ? `Завершён. Лучший счёт ${levelProgress.bestScore}.`
          : unlocked
            ? 'Доступен.'
            : 'Заблокирован.'}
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
  progress: ReturnType<typeof loadDataDetectiveProgress>
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getDataDetectiveCompletedCount(progress)
  const stars = getDataDetectiveTotalStars(progress)
  const next = getDataDetectiveNextLevel(progress)
  const achievements = progress.games['data-detective']?.achievements ?? []
  const allDone = completed === DATA_DETECTIVE_TOTAL_LEVELS

  function jump(id: string) {
    scrollToNode(document.getElementById(id))
  }

  return (
    <div className="app-shell dd-shell">
      <button
        type="button"
        className="dd-skip"
        onClick={() => {
          const main = document.getElementById('dd-main')
          main?.focus()
          scrollToNode(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <a className="brand" href={HUB_HASH}>
          <span className="brand-mark">DD</span>
          <span>
            <b>Data Detective</b>
            <small>SkillForge · SQL и данные</small>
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

      <main id="dd-main" tabIndex={-1}>
        <section className="hub-hero dd-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 дел · 3 главы · SQL-тренажёр</span>
            <h1>
              Данные врут.
              <br />
              <em>Запросы — нет.</em>
            </h1>
            <p className="hero-lead">
              Собери SQL из условий, проверь гипотезу и вынеси вердикт. NULL, дубли,
              выбросы и устаревшие логи не простят красивой легенды.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {allDone ? 'Переиграть суд' : completed > 0 ? 'Продолжить дело' : 'Открыть первое дело'}
                <ArrowIcon />
              </button>
              <button type="button" className="button button-ghost" onClick={() => jump('dd-how')}>
                Как играть
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <strong>{completed}/12</strong>
                <span>дел закрыто</span>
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

          <aside className="hero-case dd-hero-case">
            <span className="mono">Полигон следствия</span>
            <h2>Одна база. Двенадцать дел.</h2>
            <p>
              На каждом уровне — вопрос, три-четыре гипотезы и досье. Доказательством
              считается только запрос, который вернул нужные строки.
            </p>
            <pre className="dd-hero-sql" role="region" aria-label="Пример запроса">
              {`SELECT vendors.name, SUM(payments.amount_rub)
FROM payments
INNER JOIN vendors ON payments.vendor_id = vendors.id
WHERE vendors.risk = 'высокий'
GROUP BY vendors.name
HAVING COUNT(*) >= 4`}
            </pre>
            <ul className="case-list">
              <li>Собери SELECT, WHERE, JOIN, GROUP BY и HAVING.</li>
              <li>Закрой гипотезы и выбери доказательство.</li>
              <li>Следи за ложными обвинениями: они стоят баллов.</li>
            </ul>
            <div className="dd-hero-facts">
              <span>детерминированный движок</span>
              <span>без API и аккаунтов</span>
            </div>
          </aside>
        </section>

        <section className="section" id="dd-progress">
          <div className="section-head">
            <span className="section-label">Стенд №008</span>
            <div>
              <h2>Маршрут дел</h2>
              <p>
                Сначала язык запросов, потом грязные данные, затем три дела фонда.
                Финальный суд требует доказательств из всех глав.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / DATA_DETECTIVE_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {DATA_DETECTIVE_CHAPTERS.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.name}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getDataDetectiveChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getDataDetectiveChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {dataDetectiveLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <LevelCard
                        key={level.id}
                        level={level}
                        levelProgress={getDataDetectiveLevelProgress(progress, level.id)}
                        unlocked={isDataDetectiveLevelUnlocked(progress, level.id)}
                        onPlay={onPlay}
                      />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="dd-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как вести дело</h2>
              <p>Никаких лекций до запроса. Данные покажут, где кончается версия.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Собери запрос</h3>
              <p>
                Выбери таблицу, добавь JOIN и условия. Панель схемы рядом: колонки,
                типы и первые строки без переключения вкладок.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Закрой гипотезы</h3>
              <p>
                Каждая гипотеза — отдельный вопрос. Запрос засчитывается только при
                совпадении результата и нужной конструкции: JOIN, HAVING, подзапрос.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Вынеси вердикт</h3>
              <p>
                Собери досье: кто, что, доказательство, ограничение и вывод. Ложное
                обвинение блокирует прохождение и снимает 25 баллов.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Досье хранится локально</h2>
              <p>
                Никаких аккаунтов и серверов. Экспортируй JSON и перенеси прогресс;
                импорт сохраняет лучший результат и не ломает текущее досье.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" role="group" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span className="achievement" key={achievement}>
                      {DATA_DETECTIVE_ACHIEVEMENT_LABELS[achievement] ?? achievement}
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
        <span>Data Detective · SkillForge</span>
        <span>12 дел · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function findTable(database: Database, name: string): TableDef | undefined {
  return database.tables.find((table) => table.name === name)
}

function scopeTables(database: Database, draft: Draft): TableDef[] {
  const names = [draft.from, ...draft.joins.map((join) => join.table)]
  const seen = new Set<string>()
  const tables: TableDef[] = []
  for (const name of names) {
    if (!name || seen.has(name)) continue
    seen.add(name)
    const table = findTable(database, name)
    if (table) tables.push(table)
  }
  return tables
}

function scopeEntries(database: Database, draft: Draft): ScopeEntry[] {
  return scopeTables(database, draft).flatMap((table) =>
    table.columns.map((column) => ({
      key: `${table.name}.${column.name}`,
      table,
      column,
    })),
  )
}

function entryFor(database: Database, draft: Draft, key: string): ScopeEntry | undefined {
  return scopeEntries(database, draft).find((entry) => entry.key === key)
}

function firstColumnKey(database: Database, tableName: string): string {
  const table = findTable(database, tableName)
  const column = table?.columns[0]
  return table && column ? `${table.name}.${column.name}` : ''
}

function initialDraft(database: Database, tableName: string): Draft {
  const table = findTable(database, tableName) ?? database.tables[0]
  const column = table?.columns[0]
  return {
    from: table?.name ?? '',
    joins: [],
    select: table && column ? [{ id: newRowId('select'), kind: 'column', fn: 'count', column: `${table.name}.${column.name}` }] : [],
    where: [],
    groupBy: [],
    having: [],
    orderIndex: null,
    orderDirection: 'desc',
    limit: '',
  }
}

function defaultJoin(
  database: Database,
  draft: Draft,
  tableName: string,
): { left: string; right: string } {
  const entries = scopeEntries(database, draft)
  const table = findTable(database, tableName)
  if (!table) {
    return { left: entries[0]?.key ?? '', right: '' }
  }
  const singular = tableName.endsWith('s') ? tableName.slice(0, -1) : tableName
  const candidates = [`${singular}_id`, `${tableName}_id`]
  for (const candidate of candidates) {
    const left = entries.find((entry) => entry.column.name === candidate)
    const rightColumn = table.columns.find((column) => column.name === 'id')
    if (left && rightColumn) {
      return { left: left.key, right: `${table.name}.id` }
    }
  }
  const common = table.columns.find((column) =>
    entries.some((entry) => entry.column.name === column.name),
  )
  if (common) {
    const left = entries.find((entry) => entry.column.name === common.name)
    if (left) return { left: left.key, right: `${table.name}.${common.name}` }
  }
  return {
    left: entries[0]?.key ?? '',
    right: `${table.name}.${table.columns[0]?.name ?? ''}`,
  }
}

function pruneDraft(database: Database, draft: Draft): Draft {
  const entries = scopeEntries(database, draft)
  const keys = new Set(entries.map((entry) => entry.key))
  const select = draft.select.filter((item) => item.column === '*' || keys.has(item.column))
  const fallback = entries[0]
  const safeSelect =
    select.length > 0
      ? select
      : fallback
        ? [
            {
              id: newRowId('select'),
              kind: 'column' as const,
              fn: 'count' as AggregateFn,
              column: fallback.key,
            },
          ]
        : []
  const where = draft.where.filter(
    (condition) =>
      keys.has(condition.column) &&
      (!condition.rightColumn || keys.has(condition.rightColumn)) &&
      (!condition.subTable || Boolean(findTable(database, condition.subTable))),
  )
  const groupBy = draft.groupBy.filter((key) => keys.has(key))
  const having = draft.having.filter(
    (condition) => condition.column === '*' || keys.has(condition.column),
  )
  const orderedItem =
    draft.orderIndex !== null ? draft.select[draft.orderIndex] : undefined
  const foundOrderIndex = orderedItem
    ? safeSelect.findIndex((item) => item.id === orderedItem.id)
    : -1
  const orderIndex = foundOrderIndex >= 0 ? foundOrderIndex : null
  return { ...draft, select: safeSelect, where, groupBy, having, orderIndex }
}

function draftSelectLabel(database: Database, draft: Draft, item: DraftSelect): string {
  if (item.kind === 'aggregate') {
    return `${AGGREGATE_LABELS[item.fn]}(${item.column === '*' ? '*' : shortColumn(item.column)})`
  }
  const entry = entryFor(database, draft, item.column)
  return entry ? entry.column.label : shortColumn(item.column)
}

function buildQuery(
  database: Database,
  draft: Draft,
): { ok: true; query: SqlQuery } | { ok: false; error: string } {
  if (!draft.from || !findTable(database, draft.from)) {
    return { ok: false, error: 'FROM: выбери таблицу.' }
  }
  if (draft.select.length === 0) {
    return { ok: false, error: 'SELECT: добавь хотя бы одну колонку или агрегат.' }
  }

  try {
    const select = draft.select.map((item) => {
      if (!item.column) throw new Error('SELECT: выбери колонку.')
      if (item.kind === 'aggregate') {
        return { kind: 'aggregate' as const, fn: item.fn, column: item.column }
      }
      return { kind: 'column' as const, column: item.column }
    })

    const joins = draft.joins.map((join) => {
      if (!join.table) throw new Error('JOIN: выбери таблицу.')
      if (!join.left || !join.right) throw new Error('JOIN: выбери обе колонки для ON.')
      return { type: join.type, table: join.table, left: join.left, right: join.right }
    })

    const where = draft.where.map((condition) => {
      if (!condition.column) throw new Error('WHERE: выбери колонку.')
      if (condition.op === 'isNull' || condition.op === 'isNotNull') {
        return {
          kind: 'null' as const,
          column: condition.column,
          negate: condition.op === 'isNotNull',
        }
      }
      if (condition.op === 'in') {
        const values = condition.value
          .split(',')
          .map((value) => value.trim())
          .filter((value) => value.length > 0)
        if (values.length === 0) throw new Error('IN: добавь значения через запятую.')
        return { kind: 'in' as const, column: condition.column, values }
      }
      if (condition.op === 'between' || condition.op === 'notBetween') {
        const from = Number(condition.value.replace(',', '.'))
        const to = Number(condition.value2.replace(',', '.'))
        if (!Number.isFinite(from) || !Number.isFinite(to)) {
          throw new Error('BETWEEN: оба значения должны быть числами.')
        }
        return {
          kind: 'between' as const,
          column: condition.column,
          from,
          to,
          negate: condition.op === 'notBetween',
        }
      }
      if (condition.op === 'like') {
        if (!condition.value) throw new Error('LIKE: введи шаблон, например 2026-02%.')
        return { kind: 'like' as const, column: condition.column, pattern: condition.value, negate: false }
      }
      if (condition.op === 'colEq' || condition.op === 'colNe') {
        if (!condition.rightColumn) throw new Error('Сравнение колонок: выбери вторую колонку.')
        return {
          kind: 'column' as const,
          left: condition.column,
          op: condition.op === 'colEq' ? ('=' as const) : ('!=' as const),
          right: condition.rightColumn,
        }
      }
      if (SUB_OPS.includes(condition.op)) {
        if (!condition.subTable || !condition.subFn) {
          throw new Error('Подзапрос: выбери таблицу и функцию.')
        }
        if (!condition.subColumn) throw new Error('Подзапрос: выбери колонку.')
        return {
          kind: 'subquery' as const,
          column: condition.column,
          op: COMPARE_BY_OP[condition.op] ?? '=',
          subquery: {
            table: condition.subTable,
            fn: condition.subFn,
            column: condition.subColumn,
          },
        }
      }
      const op = COMPARE_BY_OP[condition.op]
      if (!op) throw new Error(`WHERE: неизвестный оператор «${condition.op}».`)
      return { kind: 'compare' as const, column: condition.column, op, value: condition.value }
    })

    const having = draft.having.map((condition) => {
      if (!condition.column) throw new Error('HAVING: выбери колонку.')
      const value = Number(condition.value.replace(',', '.'))
      if (!Number.isFinite(value)) throw new Error('HAVING: значение должно быть числом.')
      return { fn: condition.fn, column: condition.column, op: condition.op, value }
    })

    let limit: number | null = null
    if (draft.limit.trim()) {
      const parsed = Number(draft.limit)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
        throw new Error('LIMIT: целое число от 1 до 100.')
      }
      limit = parsed
    }

    const orderBy =
      draft.orderIndex === null
        ? []
        : [{ index: draft.orderIndex, direction: draft.orderDirection }]

    return {
      ok: true,
      query: {
        from: draft.from,
        joins,
        select,
        where,
        groupBy: draft.groupBy,
        having,
        orderBy,
        limit,
      },
    }
  } catch (cause) {
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : 'Запрос не сформирован.',
    }
  }
}

function valueSuggestions(database: Database, draft: Draft, key: string): string[] {
  const entry = entryFor(database, draft, key)
  if (!entry) return []
  const values = new Set<string>()
  for (const row of entry.table.rows) {
    const value = row[entry.column.name]
    if (value === null) continue
    values.add(String(value))
    if (values.size >= 12) break
  }
  return [...values]
}

function unresolvedFeatureLabel(feature: QueryFeature): string {
  return FEATURE_LABELS[feature]
}

function ColumnOptions({ entries }: { entries: ScopeEntry[] }) {
  const groups = new Map<string, ScopeEntry[]>()
  for (const entry of entries) {
    const bucket = groups.get(entry.table.name)
    if (bucket) bucket.push(entry)
    else groups.set(entry.table.name, [entry])
  }
  return (
    <>
      {[...groups.entries()].map(([table, items]) => (
        <optgroup key={table} label={table}>
          {items.map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.table.name}.{entry.column.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  )
}

function SelectField({
  id,
  label,
  value,
  onChange,
  children,
  className = '',
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
  className?: string
}) {
  return (
    <label className={`dd-field ${className}`} htmlFor={id}>
      <span>{label}</span>
      <select
        id={id}
        className="dd-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  )
}

function QueryBuilder({
  level,
  database,
  draft,
  onChange,
  activeCheck,
  solvedIds,
  run,
  feedback,
  onRun,
  onReset,
  builderRef,
}: {
  level: DataLevel
  database: Database
  draft: Draft
  onChange: (next: Draft) => void
  activeCheck: LevelCheck | null
  solvedIds: string[]
  run: QueryRun | null
  feedback: Feedback | null
  onRun: () => void
  onReset: () => void
  builderRef: RefObject<HTMLElement | null>
}) {
  const entries = scopeEntries(database, draft)
  const selectedTables = new Set([draft.from, ...draft.joins.map((join) => join.table)])
  const availableJoinTables = database.tables.filter((table) => !selectedTables.has(table.name))
  const built = buildQuery(database, draft)
  const preview = built.ok
    ? formatSql(built.query)
    : `-- ${built.error}`

  function setDraft(next: Draft) {
    onChange(next)
  }

  function changeFrom(tableName: string) {
    setDraft(initialDraft(database, tableName))
  }

  function addJoin(tableName: string) {
    if (!tableName) return
    const pair = defaultJoin(database, draft, tableName)
    const nextJoin: DraftJoin = {
      id: newRowId('join'),
      type: 'inner',
      table: tableName,
      left: pair.left,
      right: pair.right,
    }
    setDraft(pruneDraft(database, { ...draft, joins: [...draft.joins, nextJoin] }))
  }

  function changeJoinTable(joinId: string, tableName: string) {
    const pair = defaultJoin(database, draft, tableName)
    const joins = draft.joins.map((join) =>
      join.id === joinId ? { ...join, table: tableName, left: pair.left, right: pair.right } : join,
    )
    setDraft(pruneDraft(database, { ...draft, joins }))
  }

  function removeJoin(joinId: string) {
    const joins = draft.joins.filter((join) => join.id !== joinId)
    setDraft(pruneDraft(database, { ...draft, joins }))
  }

  function addSelect(kind: 'column' | 'aggregate') {
    const fallback = entries[0]?.key ?? firstColumnKey(database, draft.from)
    const item: DraftSelect =
      kind === 'aggregate'
        ? { id: newRowId('select'), kind: 'aggregate', fn: 'count', column: '*' }
        : { id: newRowId('select'), kind: 'column', fn: 'count', column: fallback }
    setDraft({ ...draft, select: [...draft.select, item] })
  }

  function changeSelect(itemId: string, patch: Partial<DraftSelect>) {
    const select = draft.select.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    setDraft({
      ...draft,
      select,
      orderIndex:
        draft.orderIndex !== null && draft.orderIndex >= select.length ? null : draft.orderIndex,
    })
  }

  function removeSelect(itemId: string) {
    if (draft.select.length <= 1) return
    const removedIndex = draft.select.findIndex((item) => item.id === itemId)
    const select = draft.select.filter((item) => item.id !== itemId)
    const orderIndex =
      draft.orderIndex === null
        ? null
        : draft.orderIndex === removedIndex
          ? null
          : draft.orderIndex > removedIndex
            ? draft.orderIndex - 1
            : draft.orderIndex
    setDraft({ ...draft, select, orderIndex })
  }

  function addWhere() {
    const fallback = entries[0]?.key ?? firstColumnKey(database, draft.from)
    setDraft({
      ...draft,
      where: [
        ...draft.where,
        {
          id: newRowId('where'),
          column: fallback,
          op: '=',
          value: '',
          value2: '',
          rightColumn: entries[1]?.key ?? fallback,
          subTable: draft.from,
          subFn: 'count',
          subColumn: '*',
        },
      ],
    })
  }

  function changeWhere(conditionId: string, patch: Partial<DraftWhere>) {
    setDraft({
      ...draft,
      where: draft.where.map((condition) =>
        condition.id === conditionId ? { ...condition, ...patch } : condition,
      ),
    })
  }

  function removeWhere(conditionId: string) {
    setDraft({ ...draft, where: draft.where.filter((condition) => condition.id !== conditionId) })
  }

  function toggleGroup(key: string) {
    const groupBy = draft.groupBy.includes(key)
      ? draft.groupBy.filter((item) => item !== key)
      : [...draft.groupBy, key]
    setDraft({ ...draft, groupBy })
  }

  function addHaving() {
    setDraft({
      ...draft,
      having: [
        ...draft.having,
        {
          id: newRowId('having'),
          fn: 'count',
          column: '*',
          op: '>',
          value: '1',
        },
      ],
    })
  }

  function changeHaving(conditionId: string, patch: Partial<DraftHaving>) {
    setDraft({
      ...draft,
      having: draft.having.map((condition) =>
        condition.id === conditionId ? { ...condition, ...patch } : condition,
      ),
    })
  }

  function removeHaving(conditionId: string) {
    setDraft({ ...draft, having: draft.having.filter((condition) => condition.id !== conditionId) })
  }

  function changeHavingFn(conditionId: string, fn: AggregateFn) {
    const current = draft.having.find((condition) => condition.id === conditionId)
    if (!current) return
    if (fn !== 'count' && current.column === '*') {
      changeHaving(conditionId, { fn, column: entries[0]?.key ?? '' })
      return
    }
    changeHaving(conditionId, { fn })
  }

  return (
    <section
      className="panel dd-workbench"
      ref={builderRef}
      tabIndex={-1}
      aria-labelledby="dd-workbench-title"
    >
      <div className="panel-label">
        <span className="mono">SQL-верстак</span>
        <span className="mono">
          {solvedIds.length}/{level.checks.length} проверок закрыто
        </span>
      </div>
      <h2 id="dd-workbench-title" className="visually-hidden">
        Конструктор SQL-запроса
      </h2>

      <div className="dd-target">
        <div>
          <span className="mono">Проверяю</span>
          <strong>{activeCheck ? activeCheck.title : 'Свободный запрос'}</strong>
          <p>
            {activeCheck
              ? activeCheck.question
              : 'Собери любой запрос. Результат не закроет гипотезу, пока не совпадёт с ней.'}
          </p>
        </div>
        {activeCheck && (
          <div
            className="dd-target-features"
            role="group"
            aria-label="Что должно быть в запросе"
          >
            {activeCheck.required.map((feature) => (
              <span className="dd-feature" key={feature}>
                {unresolvedFeatureLabel(feature)}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="dd-clause">
        <div className="dd-clause-head">
          <span className="dd-clause-num">01</span>
          <div>
            <h3>FROM</h3>
            <p>С какой таблицы начинаем.</p>
          </div>
        </div>
        <SelectField
          id="dd-from"
          label="Таблица"
          value={draft.from}
          onChange={changeFrom}
          className="dd-field-wide"
        >
          {database.tables.map((table) => (
            <option key={table.name} value={table.name}>
              {table.name} — {table.label}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="dd-clause">
        <div className="dd-clause-head">
          <span className="dd-clause-num">02</span>
          <div>
            <h3>JOIN</h3>
            <p>Подключи справочник по ключу. Максимум три соединения.</p>
          </div>
        </div>
        {draft.joins.map((join) => {
          const rightTable = findTable(database, join.table)
          const leftEntries = entries.filter((entry) => entry.table.name !== join.table)
          return (
            <div className="dd-row-card" key={join.id}>
              <div className="dd-grid-2">
                <SelectField
                  id={`${join.id}-type`}
                  label="Тип"
                  value={join.type}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      joins: draft.joins.map((item) =>
                        item.id === join.id ? { ...item, type: value as JoinType } : item,
                      ),
                    })
                  }
                >
                  <option value="inner">INNER JOIN</option>
                  <option value="left">LEFT JOIN</option>
                </SelectField>
                <SelectField
                  id={`${join.id}-table`}
                  label="Таблица"
                  value={join.table}
                  onChange={(value) => changeJoinTable(join.id, value)}
                >
                  {database.tables
                    .filter(
                      (table) =>
                        table.name === join.table || !selectedTables.has(table.name),
                    )
                    .map((table) => (
                      <option key={table.name} value={table.name}>
                        {table.name} — {table.label}
                      </option>
                    ))}
                </SelectField>
              </div>
              <div className="dd-grid-2">
                <SelectField
                  id={`${join.id}-left`}
                  label="ON: левая колонка"
                  value={join.left}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      joins: draft.joins.map((item) =>
                        item.id === join.id ? { ...item, left: value } : item,
                      ),
                    })
                  }
                >
                  <ColumnOptions entries={leftEntries} />
                </SelectField>
                <SelectField
                  id={`${join.id}-right`}
                  label="ON: правая колонка"
                  value={join.right}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      joins: draft.joins.map((item) =>
                        item.id === join.id ? { ...item, right: value } : item,
                      ),
                    })
                  }
                >
                  {rightTable?.columns.map((column) => (
                    <option key={column.name} value={`${rightTable.name}.${column.name}`}>
                      {rightTable.name}.{column.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <button
                type="button"
                className="button button-quiet dd-remove"
                onClick={() => removeJoin(join.id)}
                aria-label={`Убрать JOIN с ${join.table}`}
              >
                Убрать JOIN
              </button>
            </div>
          )
        })}
        {draft.joins.length < 3 && availableJoinTables.length > 0 && (
          <div className="dd-inline-add">
            <SelectField
              id="dd-add-join"
              label="Добавить таблицу"
              value=""
              onChange={addJoin}
            >
              <option value="">— выбери таблицу —</option>
              {availableJoinTables.map((table) => (
                <option key={table.name} value={table.name}>
                  {table.name} — {table.label}
                </option>
              ))}
            </SelectField>
          </div>
        )}
      </div>

      <div className="dd-clause">
        <div className="dd-clause-head">
          <span className="dd-clause-num">03</span>
          <div>
            <h3>SELECT</h3>
            <p>Что вывести: колонки или агрегаты. Порядок выражений важен.</p>
          </div>
        </div>
        {draft.select.map((item, index) => (
          <div className="dd-row-card" key={item.id}>
            <div className="dd-grid-3">
              <SelectField
                id={`${item.id}-kind`}
                label={`Выражение ${index + 1}`}
                value={item.kind}
                onChange={(value) => {
                  if (value === 'aggregate') {
                    changeSelect(item.id, { kind: 'aggregate', fn: 'count', column: '*' })
                  } else {
                    changeSelect(item.id, {
                      kind: 'column',
                      column: entries[0]?.key ?? firstColumnKey(database, draft.from),
                    })
                  }
                }}
              >
                <option value="column">колонка</option>
                <option value="aggregate">агрегат</option>
              </SelectField>
              {item.kind === 'aggregate' && (
                <SelectField
                  id={`${item.id}-fn`}
                  label="Функция"
                  value={item.fn}
                  onChange={(value) => {
                    const fn = value as AggregateFn
                    if (fn !== 'count' && item.column === '*') {
                      changeSelect(item.id, { fn, column: entries[0]?.key ?? '' })
                    } else {
                      changeSelect(item.id, { fn })
                    }
                  }}
                >
                  {(Object.keys(AGGREGATE_LABELS) as AggregateFn[]).map((fn) => (
                    <option key={fn} value={fn}>
                      {AGGREGATE_LABELS[fn]}
                    </option>
                  ))}
                </SelectField>
              )}
              <SelectField
                id={`${item.id}-column`}
                label="Колонка"
                value={item.column}
                onChange={(value) => changeSelect(item.id, { column: value })}
              >
                {item.kind === 'aggregate' && (
                  <option value="*">* — все строки (только COUNT)</option>
                )}
                <ColumnOptions entries={entries} />
              </SelectField>
            </div>
            <div className="dd-row-actions">
              <span className="mono dd-preview-label">
                {draftSelectLabel(database, draft, item)}
              </span>
              <button
                type="button"
                className="button button-quiet dd-remove"
                onClick={() => removeSelect(item.id)}
                disabled={draft.select.length <= 1}
                aria-label={`Убрать выражение ${index + 1} из SELECT`}
              >
                Убрать
              </button>
            </div>
          </div>
        ))}
        <div className="dd-add-row">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => addSelect('column')}
            disabled={draft.select.length >= 8}
          >
            + колонка
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => addSelect('aggregate')}
            disabled={draft.select.length >= 8}
          >
            + агрегат
          </button>
        </div>
      </div>

      <div className="dd-clause">
        <div className="dd-clause-head">
          <span className="dd-clause-num">04</span>
          <div>
            <h3>WHERE</h3>
            <p>Условия соединяются через AND. OR в этом тренажёре нет.</p>
          </div>
        </div>
        {draft.where.map((condition, index) => {
          const suggestions =
            condition.op === 'colEq' || condition.op === 'colNe' || SUB_OPS.includes(condition.op)
              ? []
              : valueSuggestions(database, draft, condition.column)
          const listId = `${condition.id}-values`
          return (
            <div className="dd-row-card" key={condition.id}>
              <div className="dd-grid-3">
                <SelectField
                  id={`${condition.id}-column`}
                  label={`Условие ${index + 1}`}
                  value={condition.column}
                  onChange={(value) => changeWhere(condition.id, { column: value })}
                >
                  <ColumnOptions entries={entries} />
                </SelectField>
                <SelectField
                  id={`${condition.id}-op`}
                  label="Оператор"
                  value={condition.op}
                  onChange={(value) => {
                    const nextOp = value as DraftOp
                    changeWhere(condition.id, { op: nextOp })
                  }}
                >
                  {DRAFT_OPS.map((op) => (
                    <option key={op} value={op}>
                      {DRAFT_OP_LABELS[op]}
                    </option>
                  ))}
                </SelectField>
                {condition.op === 'isNull' || condition.op === 'isNotNull' ? (
                  <div className="dd-field dd-field-passive">
                    <span>Значение</span>
                    <p>Не требуется: проверяем на NULL.</p>
                  </div>
                ) : condition.op === 'colEq' || condition.op === 'colNe' ? (
                  <SelectField
                    id={`${condition.id}-right`}
                    label="Вторая колонка"
                    value={condition.rightColumn}
                    onChange={(value) => changeWhere(condition.id, { rightColumn: value })}
                  >
                    <ColumnOptions entries={entries} />
                  </SelectField>
                ) : SUB_OPS.includes(condition.op) ? (
                  <div className="dd-subquery">
                    <SelectField
                      id={`${condition.id}-subtable`}
                      label="Подзапрос: таблица"
                      value={condition.subTable}
                      onChange={(value) =>
                        changeWhere(condition.id, {
                          subTable: value,
                          subColumn: condition.subFn === 'count' ? '*' : firstColumnKey(database, value),
                        })
                      }
                    >
                      {database.tables.map((table) => (
                        <option key={table.name} value={table.name}>
                          {table.name}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      id={`${condition.id}-subfn`}
                      label="Функция"
                      value={condition.subFn}
                      onChange={(value) => {
                        const fn = value as AggregateFn
                        const subTable = findTable(database, condition.subTable)
                        const fallback = subTable
                          ? `${subTable.name}.${subTable.columns[0]?.name ?? ''}`
                          : ''
                        changeWhere(condition.id, {
                          subFn: fn,
                          subColumn: fn === 'count' ? '*' : condition.subColumn === '*' ? fallback : condition.subColumn,
                        })
                      }}
                    >
                      {(Object.keys(AGGREGATE_LABELS) as AggregateFn[]).map((fn) => (
                        <option key={fn} value={fn}>
                          {AGGREGATE_LABELS[fn]}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      id={`${condition.id}-subcolumn`}
                      label="Колонка подзапроса"
                      value={condition.subColumn}
                      onChange={(value) => changeWhere(condition.id, { subColumn: value })}
                    >
                      {condition.subFn === 'count' && <option value="*">*</option>}
                      {(findTable(database, condition.subTable)?.columns ?? []).map((column) => (
                        <option
                          key={column.name}
                          value={`${condition.subTable}.${column.name}`}
                        >
                          {condition.subTable}.{column.name}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                ) : condition.op === 'between' || condition.op === 'notBetween' ? (
                  <div className="dd-between">
                    <label className="dd-field">
                      <span>От</span>
                      <input
                        className="dd-input"
                        type="text"
                        inputMode="numeric"
                        list={listId}
                        value={condition.value}
                        onChange={(event) =>
                          changeWhere(condition.id, { value: event.target.value })
                        }
                      />
                    </label>
                    <label className="dd-field">
                      <span>До</span>
                      <input
                        className="dd-input"
                        type="text"
                        inputMode="numeric"
                        list={listId}
                        value={condition.value2}
                        onChange={(event) =>
                          changeWhere(condition.id, { value2: event.target.value })
                        }
                      />
                    </label>
                  </div>
                ) : (
                  <label className="dd-field">
                    <span>Значение</span>
                    <input
                      className="dd-input"
                      type="text"
                      list={listId}
                      value={condition.value}
                      placeholder={
                        condition.op === 'in'
                          ? '503, 507'
                          : condition.op === 'like'
                            ? '2026-02%'
                            : 'значение'
                      }
                      onChange={(event) =>
                        changeWhere(condition.id, { value: event.target.value })
                      }
                    />
                  </label>
                )}
              </div>
              {suggestions.length > 0 && (
                <datalist id={listId}>
                  {suggestions.map((value) => (
                    <option key={value} value={value} />
                  ))}
                </datalist>
              )}
              <div className="dd-row-actions">
                <span className="mono dd-preview-label">
                  {condition.op === 'in'
                    ? 'значения через запятую'
                    : condition.op === 'between' || condition.op === 'notBetween'
                      ? 'оба поля — числа'
                      : condition.op === 'like'
                        ? '% — любая строка, _ — один символ'
                        : ''}
                </span>
                <button
                  type="button"
                  className="button button-quiet dd-remove"
                  onClick={() => removeWhere(condition.id)}
                  aria-label={`Убрать условие ${index + 1}`}
                >
                  Убрать
                </button>
              </div>
            </div>
          )
        })}
        <div className="dd-add-row">
          <button
            type="button"
            className="button button-secondary"
            onClick={addWhere}
            disabled={draft.where.length >= 4}
          >
            + условие
          </button>
        </div>
      </div>

      <div className="dd-clause">
        <div className="dd-clause-head">
          <span className="dd-clause-num">05</span>
          <div>
            <h3>GROUP BY</h3>
            <p>Нажми колонки, по которым собираешь группы.</p>
          </div>
        </div>
        <div className="dd-chips" role="group" aria-label="Колонки группировки">
          {entries.map((entry) => {
            const active = draft.groupBy.includes(entry.key)
            return (
              <button
                type="button"
                className={`dd-chip ${active ? 'is-active' : ''}`}
                key={entry.key}
                aria-pressed={active}
                onClick={() => toggleGroup(entry.key)}
              >
                {entry.table.name}.{entry.column.name}
              </button>
            )
          })}
        </div>
        {draft.groupBy.length === 0 && (
          <p className="dd-clause-note">
            Пока группы не заданы. Для COUNT/SUM/AVG без GROUP BY получится одна итоговая строка.
          </p>
        )}
      </div>

      <div className={`dd-clause ${draft.groupBy.length === 0 ? 'is-muted' : ''}`}>
        <div className="dd-clause-head">
          <span className="dd-clause-num">06</span>
          <div>
            <h3>HAVING</h3>
            <p>Фильтр готовых групп. Нужен для «больше одного» и «сумма выше порога».</p>
          </div>
        </div>
        {draft.groupBy.length === 0 && (
          <p className="dd-clause-note">
            Сначала выбери GROUP BY. Без группировки HAVING в этом тренажёре не сработает.
          </p>
        )}
        {draft.having.map((condition, index) => (
          <div className="dd-row-card" key={condition.id}>
            <div className="dd-grid-2">
              <SelectField
                id={`${condition.id}-fn`}
                label={`HAVING ${index + 1}: функция`}
                value={condition.fn}
                onChange={(value) => changeHavingFn(condition.id, value as AggregateFn)}
              >
                {(Object.keys(AGGREGATE_LABELS) as AggregateFn[]).map((fn) => (
                  <option key={fn} value={fn}>
                    {AGGREGATE_LABELS[fn]}
                  </option>
                ))}
              </SelectField>
              <SelectField
                id={`${condition.id}-column`}
                label="Колонка"
                value={condition.column}
                onChange={(value) => changeHaving(condition.id, { column: value })}
              >
                {condition.fn === 'count' && <option value="*">*</option>}
                <ColumnOptions entries={entries} />
              </SelectField>
              <SelectField
                id={`${condition.id}-op`}
                label="Оператор"
                value={condition.op}
                onChange={(value) => changeHaving(condition.id, { op: value as CompareOp })}
              >
                {(['>', '>=', '<', '<=', '=', '!='] as CompareOp[]).map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </SelectField>
              <label className="dd-field">
                <span>Значение</span>
                <input
                  className="dd-input"
                  type="text"
                  inputMode="numeric"
                  value={condition.value}
                  onChange={(event) =>
                    changeHaving(condition.id, { value: event.target.value })
                  }
                />
              </label>
            </div>
            <div className="dd-row-actions">
              <span />
              <button
                type="button"
                className="button button-quiet dd-remove"
                onClick={() => removeHaving(condition.id)}
                aria-label={`Убрать HAVING ${index + 1}`}
              >
                Убрать
              </button>
            </div>
          </div>
        ))}
        <div className="dd-add-row">
          <button
            type="button"
            className="button button-secondary"
            onClick={addHaving}
            disabled={draft.groupBy.length === 0 || draft.having.length >= 3}
          >
            + HAVING
          </button>
        </div>
      </div>

      <div className="dd-clause">
        <div className="dd-clause-head">
          <span className="dd-clause-num">07</span>
          <div>
            <h3>ORDER BY и LIMIT</h3>
            <p>Сортировка идёт по столбцу результата, а не по исходной колонке.</p>
          </div>
        </div>
        <div className="dd-grid-3">
          <SelectField
            id="dd-order"
            label="Сортировать по"
            value={draft.orderIndex === null ? '' : String(draft.orderIndex)}
            onChange={(value) =>
              setDraft({ ...draft, orderIndex: value === '' ? null : Number(value) })
            }
          >
            <option value="">без сортировки</option>
            {draft.select.map((item, index) => (
              <option key={item.id} value={String(index)}>
                {index + 1}. {draftSelectLabel(database, draft, item)}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="dd-direction"
            label="Направление"
            value={draft.orderDirection}
            onChange={(value) =>
              setDraft({
                ...draft,
                orderDirection: value === 'asc' ? 'asc' : 'desc',
              })
            }
          >
            <option value="desc">DESC — по убыванию</option>
            <option value="asc">ASC — по возрастанию</option>
          </SelectField>
          <label className="dd-field">
            <span>LIMIT</span>
            <input
              className="dd-input"
              type="text"
              inputMode="numeric"
              value={draft.limit}
              placeholder="без лимита"
              onChange={(event) => setDraft({ ...draft, limit: event.target.value })}
            />
          </label>
        </div>
      </div>

      <div className="dd-sql-block">
        <div className="dd-sql-head">
          <span className="mono">Предпросмотр</span>
          <span className="mono">движок: подмножество SQL</span>
        </div>
        <pre className="dd-sql" role="region" aria-label="Предпросмотр SQL-запроса">
          {preview}
        </pre>
      </div>

      <div className="dd-run-row">
        <button type="button" className="button button-quiet" onClick={onReset}>
          Сбросить запрос
        </button>
        <button type="button" className="button button-primary" onClick={onRun}>
          Выполнить запрос <ArrowIcon />
        </button>
      </div>

      <div className="dd-query-output">
        <QueryOutput run={run} feedback={feedback} />
      </div>
    </section>
  )
}

function QueryOutput({ run, feedback }: { run: QueryRun | null; feedback: Feedback | null }) {
  const announcement = feedback
    ? feedback.text
    : run
      ? run.ok
        ? `Результат: ${run.result.rowCount} ${plural(run.result.rowCount, [
            'строка',
            'строки',
            'строк',
          ])}.`
        : 'Ошибка запроса. Текст ошибки — в панели ниже.'
      : 'Запрос ещё не выполнен.'

  return (
    <div className="dd-output">
      <p className="dd-announcement" role="status" aria-live="polite">
        {announcement}
      </p>
      {feedback && (
        <p className={`dd-feedback is-${feedback.tone}`}>
          {feedback.tone === 'good' ? <CheckIcon /> : <CheckIcon danger />}
          <span>{feedback.text}</span>
        </p>
      )}
      {run && !run.ok && (
        <div className="dd-error" role="alert">
          <span className="mono">Движок остановился</span>
          <p>{run.error}</p>
        </div>
      )}
      {run && run.ok && (
        <>
          <div className="dd-result-head">
            <div>
              <span className="mono">Результат</span>
              <strong>
                {run.result.rowCount} {plural(run.result.rowCount, ['строка', 'строки', 'строк'])} ·{' '}
                {run.result.columns.length}{' '}
                {plural(run.result.columns.length, ['колонка', 'колонки', 'колонок'])}
              </strong>
            </div>
            <div className="dd-feature-list" role="group" aria-label="Использованные конструкции">
              {run.features.length === 0 ? (
                <span className="dd-feature">без фильтров</span>
              ) : (
                run.features.map((feature) => (
                  <span className="dd-feature" key={feature}>
                    {FEATURE_LABELS[feature]}
                  </span>
                ))
              )}
            </div>
          </div>
          <div
            className="dd-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Таблица результата запроса"
          >
            <table className="dd-table">
              <caption className="visually-hidden">
                Результат выполнения запроса: {run.result.rowCount}{' '}
                {plural(run.result.rowCount, ['строка', 'строки', 'строк'])}
              </caption>
              <thead>
                <tr>
                  {run.result.columns.map((column) => (
                    <th key={column.key} scope="col">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {run.result.rows.length === 0 ? (
                  <tr>
                    <td colSpan={Math.max(1, run.result.columns.length)}>
                      0 строк. Условие слишком узкое или NULL не совпадает.
                    </td>
                  </tr>
                ) : (
                  run.result.rows.map((row, rowIndex) => (
                    <tr key={`row-${rowIndex}`}>
                      {row.map((cell, cellIndex) => (
                        <td key={`cell-${rowIndex}-${cellIndex}`}>
                          {cell === null ? <span className="dd-null">NULL</span> : String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!run && !feedback && (
        <p className="dd-output-empty">
          Собери запрос и нажми «Выполнить». Ошибка назовёт конкретную таблицу или колонку.
        </p>
      )}
    </div>
  )
}

function SchemaBrowser({ database }: { database: Database }) {
  return (
    <section className="aside-card dd-schema-card" aria-labelledby="dd-schema-title">
      <span className="mono">Схема</span>
      <h2 id="dd-schema-title">{database.label}</h2>
      <p className="dd-schema-note">{database.description}</p>
      <div className="dd-schema-tables">
        {database.tables.map((table) => (
          <details className="dd-schema-table" key={table.name}>
            <summary>
              <span>
                <b>{table.name}</b>
                <small>{table.label}</small>
              </span>
              <span className="dd-schema-count">{table.rows.length} строк</span>
            </summary>
            <p className="dd-schema-desc">{table.description}</p>
            <ul className="dd-schema-columns">
              {table.columns.map((column) => (
                <li key={column.name}>
                  <code>{column.name}</code>
                  <span>{TYPE_LABELS[column.type]}</span>
                </li>
              ))}
            </ul>
            <div className="dd-table-scroll dd-mini-table-wrap" tabIndex={0} role="region" aria-label={`Первые строки таблицы ${table.name}`}>
              <table className="dd-table dd-mini-table">
                <caption className="visually-hidden">
                  Первые строки таблицы {table.name}
                </caption>
                <thead>
                  <tr>
                    {table.columns.map((column) => (
                      <th key={column.name} scope="col">
                        {column.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.slice(0, 3).map((row, index) => (
                    <tr key={`${table.name}-${index}`}>
                      {table.columns.map((column) => (
                        <td key={column.name}>
                          {row[column.name] === null ? (
                            <span className="dd-null">NULL</span>
                          ) : (
                            String(row[column.name])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </div>
      <p className="dd-schema-footnote">{database.note}</p>
    </section>
  )
}

function HypothesisPanel({
  level,
  solvedIds,
  activeCheckId,
  onSelect,
  onFree,
}: {
  level: DataLevel
  solvedIds: string[]
  activeCheckId: string
  onSelect: (id: string) => void
  onFree: () => void
}) {
  return (
    <section className="panel dd-hypotheses" aria-labelledby="dd-hypotheses-title">
      <div className="panel-label">
        <span className="mono">Гипотезы</span>
        <span className="mono">
          {solvedIds.length}/{level.checks.length} подтверждено
        </span>
      </div>
      <h2 id="dd-hypotheses-title">Что нужно доказать</h2>
      <p className="dd-section-lead">
        Каждая карточка — отдельный вопрос. Запрос закрывает её, только если результат
        совпал и в запросе есть нужная конструкция.
      </p>
      <ol className="dd-check-list">
        {level.checks.map((check, index) => {
          const solved = solvedIds.includes(check.id)
          const active = activeCheckId === check.id
          return (
            <li className={`dd-check-card ${solved ? 'is-solved' : ''}`} key={check.id}>
              <div className="dd-check-head">
                <span className="mono">Проверка {index + 1}</span>
                <span className={`dd-status ${solved ? 'is-pass' : 'is-open'}`}>
                  {solved ? 'подтверждена' : 'открыта'}
                </span>
              </div>
              <h3>{check.title}</h3>
              <p>{check.question}</p>
              <div className="dd-feature-list" role="group" aria-label="Требуемые конструкции">
                {check.required.map((feature) => (
                  <span className="dd-feature" key={feature}>
                    {FEATURE_LABELS[feature]}
                  </span>
                ))}
              </div>
              <div className="dd-check-actions">
                <button
                  type="button"
                  className={`button ${active ? 'button-primary' : 'button-secondary'}`}
                  onClick={() => onSelect(check.id)}
                  aria-pressed={active}
                >
                  {active ? 'Запрос настраивается' : solved ? 'Пересобрать запрос' : 'Собрать запрос'}
                </button>
                {solved && (
                  <span className="dd-solved-note">
                    <CheckIcon /> закрыта
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <div className="dd-hypotheses-foot">
        <button
          type="button"
          className={`button ${activeCheckId === '' ? 'button-primary' : 'button-ghost-dark'}`}
          onClick={onFree}
          aria-pressed={activeCheckId === ''}
        >
          Свободный запрос
        </button>
        <span className="dd-quiet-note">
          Свободный режим показывает результат, но не закрывает гипотезу.
        </span>
      </div>
    </section>
  )
}

function evidenceSupported(option: EvidenceOption, solved: Set<string>): boolean {
  return !option.noQuery && option.requires.every((id) => solved.has(id))
}

function evidenceRequirementText(
  option: EvidenceOption,
  level: DataLevel,
  solved: Set<string>,
): string {
  if (option.noQuery) return 'нет запроса — не доказательство'
  const missing = option.requires.filter((id) => !solved.has(id))
  if (missing.length === 0) return 'все проверки закрыты'
  return `нужны проверки: ${missing
    .map((id) => {
      const check = level.checks.find((item) => item.id === id)
      return check ? check.title : id
    })
    .join(', ')}`
}

function ReportPanel({
  level,
  solvedIds,
  selection,
  onChange,
  onSubmit,
  reportRef,
}: {
  level: DataLevel
  solvedIds: string[]
  selection: ReportSelection
  onChange: (next: ReportSelection) => void
  onSubmit: () => void
  reportRef: RefObject<HTMLElement | null>
}) {
  const solved = new Set(solvedIds)
  const report = level.report

  function setField<K extends keyof ReportSelection>(key: K, value: ReportSelection[K]) {
    onChange({ ...selection, [key]: value })
  }

  return (
    <section
      className="panel dd-report"
      ref={reportRef}
      tabIndex={-1}
      aria-labelledby="dd-report-title"
    >
      <div className="panel-label">
        <span className="mono">Досье</span>
        <span className="mono">
          {solvedIds.length}/{level.checks.length} доказательств
        </span>
      </div>
      <h2 id="dd-report-title">Собери вердикт</h2>
      <p className="dd-section-lead">
        Вердикт можно вынести в любой момент. Попытка зачтётся; ложное обвинение
        снимет 25 баллов и не пропустит уровень.
      </p>

      <fieldset className="dd-fieldset">
        <legend>{report.whoLabel}</legend>
        {report.who.map((option) => (
          <label
            className={`dd-radio ${selection.who === option.id ? 'is-selected' : ''}`}
            key={option.id}
          >
            <input
              type="radio"
              name="dd-who"
              value={option.id}
              checked={selection.who === option.id}
              onChange={() => setField('who', option.id)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="dd-fieldset">
        <legend>{report.whatLabel}</legend>
        {report.what.map((option) => (
          <label
            className={`dd-radio ${selection.what === option.id ? 'is-selected' : ''}`}
            key={option.id}
          >
            <input
              type="radio"
              name="dd-what"
              value={option.id}
              checked={selection.what === option.id}
              onChange={() => setField('what', option.id)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="dd-fieldset">
        <legend>{report.evidenceLabel}</legend>
        {report.evidence.map((option) => {
          const supported = evidenceSupported(option, solved)
          return (
            <label
              className={`dd-radio ${selection.evidence === option.id ? 'is-selected' : ''} ${
                supported ? '' : 'is-disabled'
              }`}
              key={option.id}
            >
              <input
                type="radio"
                name="dd-evidence"
                value={option.id}
                checked={selection.evidence === option.id}
                disabled={!supported}
                onChange={() => setField('evidence', option.id)}
              />
              <span>
                {option.label}
                <small className="dd-radio-note">
                  {evidenceRequirementText(option, level, solved)}
                </small>
              </span>
            </label>
          )
        })}
      </fieldset>

      <fieldset className="dd-fieldset">
        <legend>{report.limitationLabel}</legend>
        {report.limitation.map((option) => (
          <label
            className={`dd-radio ${selection.limitation === option.id ? 'is-selected' : ''}`}
            key={option.id}
          >
            <input
              type="radio"
              name="dd-limitation"
              value={option.id}
              checked={selection.limitation === option.id}
              onChange={() => setField('limitation', option.id)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="dd-fieldset">
        <legend>{report.conclusionLabel}</legend>
        {report.conclusion.map((option) => (
          <label
            className={`dd-radio ${selection.conclusion === option.id ? 'is-selected' : ''}`}
            key={option.id}
          >
            <input
              type="radio"
              name="dd-conclusion"
              value={option.id}
              checked={selection.conclusion === option.id}
              onChange={() => setField('conclusion', option.id)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>

      <div className="dd-report-foot">
        <button type="button" className="button button-primary" onClick={onSubmit}>
          Вынести вердикт <ArrowIcon />
        </button>
        <span className="dd-quiet-note">
          Счёт: запросы 45 · доказательство 15 · досье 40. Три звезды — от 95.
        </span>
      </div>
    </section>
  )
}

function Breakdown({ verdict }: { verdict: LevelEvaluation }) {
  const items: { label: string; value: number }[] = [
    { label: 'Запросы · 45', value: verdict.breakdown.checks },
    { label: 'Доказательство · 15', value: verdict.breakdown.evidence },
    { label: 'Кто · 10', value: verdict.breakdown.who },
    { label: 'Что · 10', value: verdict.breakdown.what },
    { label: 'Ограничение · 10', value: verdict.breakdown.limitation },
    { label: 'Вывод · 10', value: verdict.breakdown.conclusion },
  ]
  return (
    <div className="dd-breakdown" role="group" aria-label="Из чего сложился счёт">
      {items.map((item) => (
        <div key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
      {verdict.breakdown.penalty < 0 && (
        <div className="dd-penalty">
          <span>Ложное обвинение</span>
          <strong>{verdict.breakdown.penalty}</strong>
        </div>
      )}
    </div>
  )
}

function Verdict({
  level,
  verdict,
  stored,
  verdictRef,
  onNext,
  onBack,
  onRetryReport,
  onResetLevel,
}: {
  level: DataLevel
  verdict: LevelEvaluation
  stored: LevelProgress
  verdictRef: RefObject<HTMLElement | null>
  onNext: (levelId: number) => void
  onBack: () => void
  onRetryReport: () => void
  onResetLevel: () => void
}) {
  const isBoss = level.id === DATA_DETECTIVE_TOTAL_LEVELS
  const title = verdict.passed
    ? verdict.stars === 3
      ? 'Дело закрыто без оговорок'
      : verdict.stars === 2
        ? 'Дело закрыто, но досье слабее данных'
        : 'Вердикт принят на минимуме'
    : verdict.report.falseAccusation
      ? 'Ложное обвинение отклонено'
      : 'Вердикт не выдерживает проверки'

  return (
    <section
      className={`panel result-panel dd-verdict ${verdict.passed ? 'is-correct' : 'is-wrong'}`}
      ref={verdictRef}
      tabIndex={-1}
      aria-labelledby="dd-verdict-title"
    >
      <div className="result-top">
        <div>
          <span className="mono">{verdict.passed ? 'Дело закрыто' : 'Попытка зачтена'}</span>
          <h2 id="dd-verdict-title">{title}</h2>
        </div>
        <div className="result-score">
          <strong>{verdict.score}</strong>
          <span>/ 100</span>
        </div>
      </div>

      <div className="result-stars">
        <StarRow stars={verdict.stars} />
        <span>
          {verdict.stars} из 3 · лучший результат {stored.bestScore}/100 ·{' '}
          {stored.attempts} {plural(stored.attempts, ['попытка', 'попытки', 'попыток'])}
        </span>
      </div>

      <Breakdown verdict={verdict} />

      {verdict.failures.length > 0 && (
        <div className="dd-failures">
          <span className="mono">Почему не проходит</span>
          <ul>
            {verdict.failures.map((failure) => (
              <li key={failure}>
                <CheckIcon danger />
                <span>{failure}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="result-debrief">{level.debrief}</p>

      <details className="dd-assumptions">
        <summary>Допущения сценария</summary>
        <ul>
          {level.assumptions.map((assumption) => (
            <li key={assumption}>{assumption}</li>
          ))}
        </ul>
      </details>

      <div className="result-actions">
        {verdict.passed ? (
          <button
            type="button"
            className="button button-primary"
            onClick={() => (isBoss ? onBack() : onNext(level.id + 1))}
          >
            {isBoss ? 'К карте дел' : 'Следующее дело'} <ArrowIcon />
          </button>
        ) : (
          <button type="button" className="button button-primary" onClick={onRetryReport}>
            Исправить досье
          </button>
        )}
        <button type="button" className="button button-secondary" onClick={onBack}>
          {verdict.passed ? 'К карте' : 'К карте дел'}
        </button>
        <button type="button" className="button button-quiet dd-verdict-reset" onClick={onResetLevel}>
          Начать дело заново
        </button>
      </div>
    </section>
  )
}

const EMPTY_REPORT: ReportSelection = {
  who: '',
  what: '',
  evidence: '',
  limitation: '',
  conclusion: '',
}

function LevelScreen({
  level,
  progress,
  onBack,
  onRecord,
  onNext,
}: {
  level: DataLevel
  progress: ReturnType<typeof loadDataDetectiveProgress>
  onBack: () => void
  onRecord: (levelId: number, outcome: RunOutcome) => void
  onNext: (levelId: number) => void
}) {
  const database = getDataDetectiveDatabase(level)
  const stored = getDataDetectiveLevelProgress(progress, level.id)
  const [draft, setDraft] = useState<Draft>(() => initialDraft(database, level.startTable))
  const [solvedIds, setSolvedIds] = useState<string[]>([])
  const [activeCheckId, setActiveCheckId] = useState<string>(level.checks[0]?.id ?? '')
  const [run, setRun] = useState<QueryRun | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [selection, setSelection] = useState<ReportSelection>(EMPTY_REPORT)
  const [verdict, setVerdict] = useState<LevelEvaluation | null>(null)
  const builderRef = useRef<HTMLElement>(null)
  const reportRef = useRef<HTMLElement>(null)
  const verdictRef = useRef<HTMLElement>(null)

  const activeCheck = level.checks.find((check) => check.id === activeCheckId) ?? null
  const solvedSet = new Set(solvedIds)
  const allSolved = solvedIds.length === level.checks.length

  useEffect(() => {
    if (!verdict) return
    verdictRef.current?.focus({ preventScroll: true })
    scrollToNode(verdictRef.current)
  }, [verdict])

  function changeDraft(next: Draft) {
    setDraft(next)
    setVerdict(null)
  }

  function selectCheck(id: string) {
    setActiveCheckId(id)
    setFeedback(null)
    const builder = builderRef.current
    builder?.focus({ preventScroll: true })
    scrollToNode(builder)
  }

  function resetQuery() {
    const from = activeCheck?.reference.from ?? level.startTable
    setDraft(initialDraft(database, from))
    setRun(null)
    setFeedback(null)
  }

  function resetLevel() {
    setDraft(initialDraft(database, level.startTable))
    setSolvedIds([])
    setActiveCheckId(level.checks[0]?.id ?? '')
    setRun(null)
    setFeedback(null)
    setSelection(EMPTY_REPORT)
    setVerdict(null)
  }

  function execute() {
    const built = buildQuery(database, draft)
    if (!built.ok) {
      setRun({ ok: false, error: built.error, sql: `-- ${built.error}` })
      setFeedback(null)
      return
    }

    const result = runQuery(database, built.query)
    setRun(result)
    if (!result.ok) {
      setFeedback(null)
      return
    }

    if (!activeCheck) {
      setFeedback({
        tone: 'neutral',
        text: `Свободный запрос: ${result.result.rowCount} ${plural(result.result.rowCount, [
          'строка',
          'строки',
          'строк',
        ])}. Выбери гипотезу, чтобы принять результат как доказательство.`,
      })
      return
    }

    const unsolved = level.checks.filter((check) => !solvedSet.has(check.id))
    const matches: string[] = []
    let activeFailure: Feedback | null = null
    for (const check of unsolved) {
      const evaluation = evaluateCheck(database, check, built.query)
      if (evaluation.ok) {
        matches.push(check.id)
      } else if (check.id === activeCheckId && !activeFailure) {
        activeFailure = { tone: 'bad', text: evaluation.message }
      } else if (!activeCheck && !activeFailure) {
        activeFailure = { tone: 'bad', text: evaluation.message }
      }
    }

    if (matches.length > 0) {
      const nextSolved = [...new Set([...solvedIds, ...matches])]
      setSolvedIds(nextSolved)
      const nextCheck = level.checks.find((check) => !nextSolved.includes(check.id))
      setActiveCheckId(nextCheck?.id ?? '')
      const titles = matches
        .map((id) => level.checks.find((check) => check.id === id)?.title ?? id)
        .join(', ')
      setFeedback({
        tone: 'good',
        text: `Запрос принят как доказательство: ${titles}.`,
      })
      return
    }

    if (activeFailure) {
      setFeedback(activeFailure)
      return
    }

    setFeedback({
      tone: 'neutral',
      text: allSolved
        ? 'Все проверки уже закрыты. Запрос выполнен свободно.'
        : 'Запрос выполнен, но ни одна гипотеза не совпала. Сравни строки и агрегаты.',
    })
  }

  function changeSelection(next: ReportSelection) {
    setSelection(next)
    setVerdict(null)
  }

  function submitVerdict() {
    const submission: LevelSubmission = {
      solvedChecks: solvedIds,
      who: selection.who,
      what: selection.what,
      evidence: selection.evidence,
      limitation: selection.limitation,
      conclusion: selection.conclusion,
    }
    const result = evaluateLevel(level, submission)
    setVerdict(result)
    onRecord(level.id, {
      passed: result.passed,
      stars: result.stars,
      score: result.score,
      falseAccusation: result.report.falseAccusation,
    })
  }

  function retryReport() {
    setVerdict(null)
    const report = reportRef.current
    report?.focus({ preventScroll: true })
    scrollToNode(report)
  }

  return (
    <div className="app-shell game-shell dd-shell">
      <button
        type="button"
        className="dd-skip"
        onClick={() => {
          const builder = builderRef.current
          builder?.focus({ preventScroll: true })
          scrollToNode(builder)
        }}
      >
        К SQL-верстаку
      </button>
      <header className="topbar">
        <button type="button" className="back-link" onClick={onBack} aria-label="Карта дел: вернуться">
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Дело {String(level.id).padStart(2, '0')} / 12</span>
          <span className="top-sep" aria-hidden="true">
            ·
          </span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className="move-counter">
            {solvedIds.length}/{level.checks.length} проверок
          </span>
        </div>
      </header>

      <main id="dd-level-main">
        <section className="game-hero dd-game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {chapterName(level.chapter)}
              {level.boss ? ' · финальный босс' : ''}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус дела</span>
            <strong>
              {verdict?.passed
                ? 'Закрыто'
                : allSolved
                  ? 'Доказательства собраны'
                  : solvedIds.length > 0
                    ? 'Следствие'
                    : 'Брифинг'}
            </strong>
            <span>
              {stored.attempts === 0
                ? 'попыток ещё не было'
                : `${stored.attempts} ${plural(stored.attempts, ['попытка', 'попытки', 'попыток'])}`}
            </span>
            {stored.status === 'completed' && (
              <span className="dd-best">
                лучший {stored.bestScore}/100 · {stored.stars}★
              </span>
            )}
          </div>
        </section>

        <div className="game-layout dd-layout">
          <div className="game-main">
            <section className="panel dd-brief" aria-labelledby="dd-brief-title">
              <div className="panel-label">
                <span className="mono">Брифинг</span>
                <span className="mono">
                  {database.label} · {database.tables.length} таблиц
                </span>
              </div>
              <h2 id="dd-brief-title" className="dd-brief-question">
                {level.question}
              </h2>
              <p className="brief-text">{level.brief}</p>
              <p className="dd-db-note">
                <span className="mono">Контекст базы</span> {database.note}
              </p>
              <details className="dd-hint">
                <summary>Подсказка к делу</summary>
                <p>{level.hint}</p>
              </details>
            </section>

            <QueryBuilder
              level={level}
              database={database}
              draft={draft}
              onChange={changeDraft}
              activeCheck={activeCheck}
              solvedIds={solvedIds}
              run={run}
              feedback={feedback}
              onRun={execute}
              onReset={resetQuery}
              builderRef={builderRef}
            />

            <HypothesisPanel
              level={level}
              solvedIds={solvedIds}
              activeCheckId={activeCheckId}
              onSelect={selectCheck}
              onFree={() => {
                setActiveCheckId('')
                setFeedback(null)
              }}
            />

            <ReportPanel
              level={level}
              solvedIds={solvedIds}
              selection={selection}
              onChange={changeSelection}
              onSubmit={submitVerdict}
              reportRef={reportRef}
            />

            {verdict && (
              <Verdict
              level={level}
              verdict={verdict}
              stored={stored}
              verdictRef={verdictRef}
              onNext={onNext}
              onBack={onBack}
              onRetryReport={retryReport}
              onResetLevel={resetLevel}
            />
            )}
          </div>

          <aside className="game-aside dd-aside">
            <section className="aside-card dd-case-card">
              <span className="mono">Следствие</span>
              <h2>
                {solvedIds.length}/{level.checks.length}
              </h2>
              <p className="dd-case-copy">
                {allSolved
                  ? 'Все гипотезы подтверждены. Осталось собрать досье.'
                  : 'Гипотезы закрываются только совпавшим результатом.'}
              </p>
              <div className="aside-meter" aria-hidden="true">
                <span
                  style={{
                    width: `${(solvedIds.length / level.checks.length) * 100}%`,
                  }}
                />
              </div>
              <div className="dd-aside-facts">
                <div>
                  <span>Попыток</span>
                  <strong>{stored.attempts}</strong>
                </div>
                <div>
                  <span>Лучший</span>
                  <strong>{stored.status === 'completed' ? `${stored.bestScore}/100` : '—'}</strong>
                </div>
              </div>
            </section>

            <SchemaBrowser database={database} />

            <section className="aside-card aside-quote">
              <span className="mono">Правило</span>
              <p>«Не очевидно, а вот запрос и вот строки».</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Data Detective · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

export default function DataDetectiveApp() {
  const [progress, setProgress] = useState(() => loadDataDetectiveProgress())
  const [route, setRoute] = useState<DataDetectiveRoute>(() => readRoute())
  const [candidate, setCandidate] = useState<ReturnType<typeof loadDataDetectiveProgress> | null>(
    null,
  )
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const triggerFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    saveDataDetectiveProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute())
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const activeLevel =
    route.name === 'play'
      ? dataDetectiveLevels.find((level) => level.id === route.level) ?? null
      : null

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
    if (!isDataDetectiveLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function hub() {
    window.location.hash = HUB_HASH
  }

  function record(levelId: number, outcome: RunOutcome) {
    setProgress((current) => recordDataDetectiveRun(current, levelId, outcome))
  }

  function exportProgress() {
    const blob = new Blob([serializeDataDetectiveProgress(progress)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-data-detective-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function openImport() {
    triggerFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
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
      setCandidate(parseDataDetectiveProgress(await file.text()))
      setError('')
    } catch (cause) {
      setCandidate(null)
      setError(cause instanceof Error ? cause.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!candidate) return
    setProgress((current) =>
      mode === 'replace' ? candidate : mergeDataDetectiveProgress(current, candidate),
    )
    setCandidate(null)
  }

  function reset() {
    if (window.confirm('Сбросить прогресс Data Detective?')) {
      setProgress(resetDataDetectiveProgress())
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
        aria-label="Импорт прогресса Data Detective"
        tabIndex={-1}
      />
      {activeLevel && isDataDetectiveLevelUnlocked(progress, activeLevel.id) ? (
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
            className="modal dd-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dd-import-title"
            ref={dialogRef}
          >
            <span className="mono">Импорт прогресса</span>
            <h2 id="dd-import-title">
              {error ? 'Файл не подошёл' : 'Проверь перед импортом'}
            </h2>
            {error ? (
              <p className="modal-error">{error}</p>
            ) : candidate ? (
              <>
                <p className="modal-copy">
                  Найдено {Object.keys(candidate.games['data-detective']?.levels ?? {}).length}{' '}
                  {plural(
                    Object.keys(candidate.games['data-detective']?.levels ?? {}).length,
                    ['дело', 'дела', 'дел'],
                  )}
                  . Можно слить с текущим досье или заменить его.
                </p>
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
                    onClick={() => setCandidate(null)}
                  >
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

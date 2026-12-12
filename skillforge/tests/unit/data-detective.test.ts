// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DataDetectiveApp from '../../src/games/data-detective/GameApp'
import type {
  DataLevel,
  Database,
  LevelSubmission,
  RunOutcome,
  SqlQuery,
  WhereCondition,
} from '../../src/games/data-detective/types'
import {
  DATA_DETECTIVE_CHAPTERS,
  DATA_DETECTIVE_DATABASES,
  DATA_DETECTIVE_TOTAL_LEVELS,
  dataDetectiveLevels,
  getDataDetectiveDatabase,
} from '../../src/games/data-detective/levels'
import {
  evaluateCheck,
  evaluateLevel,
  formatSql,
  queryFeatures,
  runQuery,
  starsForScore,
} from '../../src/games/data-detective/engine'
import {
  DATA_DETECTIVE_STORAGE_KEY,
  createDataDetectiveProgress,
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
  serializeDataDetectiveProgress,
} from '../../src/games/data-detective/progress'

const GOOD_OUTCOME: RunOutcome = {
  passed: true,
  stars: 3,
  score: 100,
  falseAccusation: false,
}

function perfectSubmission(level: DataLevel): LevelSubmission {
  return {
    solvedChecks: level.checks.map((check) => check.id),
    who: level.report.correct.who,
    what: level.report.correct.what,
    evidence: level.report.correct.evidence,
    limitation: level.report.correct.limitation,
    conclusion: level.report.correct.conclusion,
  }
}

function dbFor(level: DataLevel): Database {
  return getDataDetectiveDatabase(level)
}

function referenceResults() {
  return dataDetectiveLevels.map((level) => {
    const database = dbFor(level)
    return {
      level,
      database,
      checks: level.checks.map((check) => ({
        check,
        run: runQuery(database, check.reference),
      })),
    }
  })
}

const references = referenceResults()

afterEach(() => {
  cleanup()
})

describe('Data Detective content', () => {
  it('has 12 levels in three chapters of four', () => {
    expect(DATA_DETECTIVE_TOTAL_LEVELS).toBe(12)
    expect(DATA_DETECTIVE_CHAPTERS).toHaveLength(3)
    expect(dataDetectiveLevels).toHaveLength(12)
    expect(dataDetectiveLevels.map((level) => level.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
    for (const chapter of DATA_DETECTIVE_CHAPTERS) {
      expect(dataDetectiveLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(dataDetectiveLevels[11].boss).toBe(true)
    expect(dataDetectiveLevels[11].chapter).toBe(3)
    expect(dataDetectiveLevels[11].requireDecisiveEvidence).toBe(true)
  })

  it('uses compact fictional databases with four to six tables', () => {
    const databases = Object.values(DATA_DETECTIVE_DATABASES)
    expect(databases).toHaveLength(3)
    expect(new Set(dataDetectiveLevels.map((level) => level.databaseId))).toEqual(
      new Set(databases.map((database) => database.id)),
    )
    for (const database of databases) {
      expect(database.tables.length).toBeGreaterThanOrEqual(4)
      expect(database.tables.length).toBeLessThanOrEqual(6)
      const rows = database.tables.reduce((total, table) => total + table.rows.length, 0)
      expect(rows).toBeGreaterThanOrEqual(20)
      expect(rows).toBeLessThanOrEqual(60)
      for (const table of database.tables) {
        expect(table.rows.length).toBeGreaterThan(0)
        expect(new Set(table.columns.map((column) => column.name)).size).toBe(table.columns.length)
        for (const row of table.rows) {
          expect(Object.keys(row).sort()).toEqual(table.columns.map((column) => column.name).sort())
        }
      }
    }
  })

  it('references only valid tables and columns in every check', () => {
    for (const { level, database, checks } of references) {
      expect(level.checks.length, `level ${level.id}`).toBeGreaterThanOrEqual(3)
      expect(level.checks.length, `level ${level.id}`).toBeLessThanOrEqual(4)
      expect(database.tables.some((table) => table.name === level.startTable)).toBe(true)
      for (const { check, run } of checks) {
        expect(run.ok, `level ${level.id} ${check.id}: ${run.ok ? '' : run.error}`).toBe(true)
        if (!run.ok) continue
        expect(run.result.rows.length, `level ${level.id} ${check.id}`).toBeGreaterThan(0)
        const features = queryFeatures(check.reference)
        for (const required of check.required) {
          expect(features, `level ${level.id} ${check.id} needs ${required}`).toContain(required)
        }
        expect(check.hint.length).toBeGreaterThan(15)
        expect(check.question.length).toBeGreaterThan(15)
      }
      expect(level.brief.length).toBeGreaterThan(60)
      expect(level.debrief.length).toBeGreaterThan(80)
      expect(level.assumptions.length).toBeGreaterThan(0)
    }
  })

  it('has a consistent report with existing correct options', () => {
    for (const level of dataDetectiveLevels) {
      const checkIds = new Set(level.checks.map((check) => check.id))
      const report = level.report
      for (const group of [report.who, report.what, report.limitation, report.conclusion]) {
        expect(group.length).toBeGreaterThanOrEqual(3)
        expect(new Set(group.map((option) => option.id)).size).toBe(group.length)
      }
      expect(report.who.some((option) => option.id === report.correct.who)).toBe(true)
      expect(report.what.some((option) => option.id === report.correct.what)).toBe(true)
      expect(report.limitation.some((option) => option.id === report.correct.limitation)).toBe(true)
      expect(report.conclusion.some((option) => option.id === report.correct.conclusion)).toBe(true)
      expect(report.evidence.some((option) => option.id === report.correct.evidence)).toBe(true)
      for (const option of report.evidence) {
        for (const required of option.requires) {
          expect(checkIds, `level ${level.id} evidence ${option.id}`).toContain(required)
        }
      }
      const decisive = report.evidence.find((option) => option.id === report.correct.evidence)
      expect(decisive?.noQuery).toBeFalsy()
      expect(decisive?.requires.length ?? 0).toBeGreaterThan(0)
    }
  })

  it('solves every level with a perfect submission', () => {
    for (const { level, checks } of references) {
      const database = dbFor(level)
      const evaluation = evaluateLevel(level, perfectSubmission(level))
      expect(evaluation.passed, `level ${level.id} should pass`).toBe(true)
      expect(evaluation.score).toBe(100)
      expect(evaluation.stars).toBe(3)
      expect(evaluation.checks.solved).toBe(level.checks.length)
      expect(evaluation.evidence.decisive).toBe(true)
      for (const { check, run } of checks) {
        expect(run.ok).toBe(true)
        if (!run.ok) continue
        const submission = evaluateCheck(database, check, check.reference)
        expect(submission.ok, `level ${level.id} ${check.id} reference rejected`).toBe(true)
      }
    }
  })

  it('is deterministic', () => {
    const level = dataDetectiveLevels[7]
    const database = dbFor(level)
    const check = level.checks[0]
    const first = runQuery(database, check.reference)
    const second = runQuery(database, check.reference)
    expect(second).toEqual(first)
    expect(evaluateCheck(database, check, check.reference)).toEqual(
      evaluateCheck(database, check, check.reference),
    )
  })
})

describe('Data Detective SQL engine', () => {
  const grusha = DATA_DETECTIVE_DATABASES.grusha
  const osina = DATA_DETECTIVE_DATABASES.osina

  it('filters rows and applies ORDER BY', () => {
    const run = runQuery(grusha, dataDetectiveLevels[0].checks[1].reference)
    expect(run.ok).toBe(true)
    if (!run.ok) return
    expect(run.result.rows).toEqual([[10, 1500]])
    expect(run.result.rowCount).toBe(1)
    expect(run.sql).toContain('ORDER BY')
  })

  it('joins orders to couriers', () => {
    const run = runQuery(grusha, dataDetectiveLevels[1].checks[0].reference)
    expect(run.ok).toBe(true)
    if (!run.ok) return
    expect(run.result.rows).toHaveLength(4)
    expect(run.result.rows[0]).toEqual([9, 'Аскольд Гринёв', 6400])
    expect(run.features).toContain('join')
  })

  it('groups and filters groups with HAVING', () => {
    const run = runQuery(grusha, dataDetectiveLevels[2].checks[1].reference)
    expect(run.ok).toBe(true)
    if (!run.ok) return
    expect(run.result.rows).toEqual([
      ['Самара', 2, 4175],
      ['Уфа', 2, 3715],
    ])
    expect(run.features).toContain('having')
  })

  it('compares rows with a scalar subquery', () => {
    const run = runQuery(grusha, dataDetectiveLevels[3].checks[1].reference)
    expect(run.ok).toBe(true)
    if (!run.ok) return
    expect(run.result.rows).toEqual([
      [9, 6400],
      [3, 5600],
      [7, 4310],
      [5, 3120],
    ])
    expect(run.features).toContain('subquery')
  })

  it('keeps NULL out of comparisons and counts', () => {
    const nullRows = runQuery(osina, dataDetectiveLevels[4].checks[0].reference)
    expect(nullRows.ok).toBe(true)
    if (!nullRows.ok) return
    expect(nullRows.result.rows).toEqual([
      [2, 502, 'в пути'],
      [7, 506, 'отменён'],
      [12, 510, 'в пути'],
    ])

    const countNulls: SqlQuery = {
      from: 'shipments',
      joins: [],
      select: [{ kind: 'aggregate', fn: 'count', column: 'shipments.delivered_at' }],
      where: [],
      groupBy: [],
      having: [],
      orderBy: [],
      limit: null,
    }
    const countAll: SqlQuery = {
      ...countNulls,
      select: [{ kind: 'aggregate', fn: 'count', column: '*' }],
    }
    const nonNull = runQuery(osina, countNulls)
    const all = runQuery(osina, countAll)
    expect(nonNull.ok && nonNull.result.rows[0][0]).toBe(11)
    expect(all.ok && all.result.rows[0][0]).toBe(14)

    const equalsNull: SqlQuery = {
      ...countNulls,
      select: [{ kind: 'column', column: 'shipments.id' }],
      where: [{ kind: 'compare', column: 'shipments.delivered_at', op: '=', value: null }],
    }
    const none = runQuery(osina, equalsNull)
    expect(none.ok && none.result.rowCount).toBe(0)
  })

  it('finds duplicate keys and outliers', () => {
    const duplicates = runQuery(osina, dataDetectiveLevels[5].checks[0].reference)
    expect(duplicates.ok).toBe(true)
    if (!duplicates.ok) return
    expect(duplicates.result.rows).toEqual([
      [503, 2],
      [507, 2],
    ])

    const outliers = runQuery(osina, dataDetectiveLevels[6].checks[0].reference)
    expect(outliers.ok).toBe(true)
    if (!outliers.ok) return
    expect(outliers.result.rowCount).toBe(6)
    expect(outliers.result.rows.map((row) => row[2])).toEqual([6, 4, 280, 1215, 205, 230])
  })

  it('compares two columns and mixed dates as strings', () => {
    const before = runQuery(osina, dataDetectiveLevels[7].checks[2].reference)
    expect(before.ok).toBe(true)
    if (!before.ok) return
    expect(before.result.rows).toEqual([
      [7, 10, '2026-02-05T15:44', '2026-02-05T15:45'],
      [8, 13, '2026-02-07T10:33', '2026-02-07T10:34'],
    ])
  })

  it('supports LIKE, LIMIT and rejects a correct result with the wrong order', () => {
    const likeQuery: SqlQuery = {
      from: 'shipments',
      joins: [],
      select: [{ kind: 'column', column: 'shipments.id' }, { kind: 'column', column: 'shipments.delivered_at' }],
      where: [
        { kind: 'like', column: 'shipments.delivered_at', pattern: '2026-02-06%', negate: false },
      ],
      groupBy: [],
      having: [],
      orderBy: [{ index: 0, direction: 'asc' }],
      limit: 5,
    }
    const likeRun = runQuery(osina, likeQuery)
    expect(likeRun.ok).toBe(true)
    if (!likeRun.ok) return
    expect(likeRun.result.rows).toEqual([[11, '2026-02-06 12:10']])

    const level = dataDetectiveLevels[1]
    const database = dbFor(level)
    const check = level.checks[0]
    const wrongOrder: SqlQuery = {
      ...check.reference,
      orderBy: [{ index: 2, direction: 'asc' }],
    }
    const evaluation = evaluateCheck(database, check, wrongOrder)
    expect(evaluation.ok).toBe(false)
    if (evaluation.ok) return
    expect(evaluation.reason).toBe('order')

    const tooManyColumns: SqlQuery = {
      ...check.reference,
      select: [...check.reference.select, { kind: 'column', column: 'orders.status' }],
    }
    const columns = evaluateCheck(database, check, tooManyColumns)
    expect(columns.ok).toBe(false)
    if (!columns.ok) expect(columns.reason).toBe('columns')
  })

  it('proves the boss pattern values', () => {
    const boss = dataDetectiveLevels[11]
    const database = dbFor(boss)
    const pattern = runQuery(database, boss.checks[0].reference)
    const selfApproval = runQuery(database, boss.checks[1].reference)
    const excluded = runQuery(database, boss.checks[3].reference)
    expect(pattern.ok).toBe(true)
    expect(selfApproval.ok).toBe(true)
    expect(excluded.ok).toBe(true)
    if (!pattern.ok || !selfApproval.ok || !excluded.ok) return
    expect(pattern.result.rows).toEqual([
      ['Быстрый подряд', 'Глеб Орлов', 2, 4, 290000],
      ['Тихий двор', 'Вера Крылова', 2, 4, 270000],
    ])
    expect(selfApproval.result.rows).toEqual([[4]])
    expect(excluded.result.rows).toEqual([[2, 308000]])
  })

  it('rejects unknown tables, columns and unsafe grouping', () => {
    const base = dataDetectiveLevels[0].checks[0].reference
    const unknownTable = runQuery(grusha, { ...base, from: 'orderz' })
    expect(unknownTable.ok).toBe(false)
    if (unknownTable.ok) return
    expect(unknownTable.error).toContain('Нет таблицы «orderz»')
    expect(unknownTable.error).toContain('orders')

    const unknownColumn = runQuery(grusha, {
      ...base,
      select: [{ kind: 'column', column: 'orders.totals' }],
    })
    expect(unknownColumn.ok && unknownColumn.result).toBeFalsy()
    if (!unknownColumn.ok) expect(unknownColumn.error).toContain('totals')

    const badGroup = runQuery(grusha, {
      from: 'orders',
      joins: [],
      select: [
        { kind: 'column', column: 'orders.status' },
        { kind: 'aggregate', fn: 'count', column: '*' },
      ],
      where: [],
      groupBy: [],
      having: [],
      orderBy: [],
      limit: null,
    })
    expect(badGroup.ok).toBe(false)
    if (!badGroup.ok) expect(badGroup.error).toContain('GROUP BY')

    const badOrder = runQuery(grusha, {
      ...base,
      orderBy: [{ index: 3, direction: 'desc' }],
    })
    expect(badOrder.ok).toBe(false)
    if (!badOrder.ok) expect(badOrder.error).toContain('ORDER BY')

    const badCondition = {
      kind: 'or',
      column: 'orders.status',
      value: 'отменён',
    } as unknown as WhereCondition
    const unsupported = runQuery(grusha, { ...base, where: [badCondition] })
    expect(unsupported.ok).toBe(false)
    if (!unsupported.ok) expect(unsupported.error).toContain('Неизвестное условие')
  })

  it('lets a query run but refuses to count it as evidence without the required clause', () => {
    const level = dataDetectiveLevels[1]
    const database = dbFor(level)
    const check = level.checks[0]
    const withoutJoin: SqlQuery = {
      from: 'orders',
      joins: [],
      select: [{ kind: 'column', column: 'orders.id' }],
      where: [{ kind: 'compare', column: 'orders.status', op: '=', value: 'доставлен' }],
      groupBy: [],
      having: [],
      orderBy: [],
      limit: null,
    }
    const result = evaluateCheck(database, check, withoutJoin)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reason).toBe('feature')
    expect(result.message).toContain('JOIN')
  })

  it('formats SQL for the workbench preview', () => {
    const sql = formatSql(dataDetectiveLevels[1].checks[0].reference)
    expect(sql).toContain('SELECT orders.id, couriers.name, orders.total_rub')
    expect(sql).toContain('FROM orders')
    expect(sql).toContain('INNER JOIN couriers ON orders.courier_id = couriers.id')
    expect(sql).toContain('WHERE orders.status = \'доставлен\'')
    expect(sql).toContain('ORDER BY')
  })
})

describe('Data Detective scoring', () => {
  const level = dataDetectiveLevels[0]
  const database = dbFor(level)
  const perfect = perfectSubmission(level)
  const correctEvidence = level.report.correct.evidence

  it('scores a perfect dossier at 100 with three stars', () => {
    const result = evaluateLevel(level, perfect)
    expect(result.passed).toBe(true)
    expect(result.score).toBe(100)
    expect(result.stars).toBe(3)
    expect(result.breakdown.checks).toBe(45)
    expect(result.breakdown.evidence).toBe(15)
    expect(result.failures).toEqual([])
  })

  it('drops a star for a weak limitation but still passes', () => {
    const wrongLimitation = level.report.limitation.find(
      (option) => option.id !== level.report.correct.limitation,
    )
    expect(wrongLimitation).toBeTruthy()
    const result = evaluateLevel(level, {
      ...perfect,
      limitation: wrongLimitation?.id ?? '',
    })
    expect(result.passed).toBe(true)
    expect(result.score).toBe(90)
    expect(result.stars).toBe(2)
    expect(result.report.limitationCorrect).toBe(false)
  })

  it('gives partial evidence credit for a supported but non-decisive check', () => {
    const alternative = level.report.evidence.find(
      (option) =>
        option.id !== correctEvidence &&
        !option.noQuery &&
        option.requires.every((id) => perfect.solvedChecks.includes(id)),
    )
    expect(alternative).toBeTruthy()
    const result = evaluateLevel(level, { ...perfect, evidence: alternative?.id ?? '' })
    expect(result.passed).toBe(true)
    expect(result.evidence.supported).toBe(true)
    expect(result.evidence.decisive).toBe(false)
    expect(result.score).toBe(91)
    expect(result.stars).toBe(2)
  })

  it('blocks an unsupported claim without a query', () => {
    const unsupported = level.report.evidence.find((option) => option.noQuery)
    expect(unsupported).toBeTruthy()
    const result = evaluateLevel(level, { ...perfect, evidence: unsupported?.id ?? '' })
    expect(result.passed).toBe(false)
    expect(result.evidence.supported).toBe(false)
    expect(result.stars).toBe(0)
    expect(result.score).toBe(85)
    expect(result.failures.join(' ')).toContain('не опирается на запрос')
  })

  it('does not pass until every hypothesis has a query', () => {
    const result = evaluateLevel(level, {
      ...perfect,
      solvedChecks: level.checks.slice(0, 2).map((check) => check.id),
      evidence: 'count',
    })
    expect(result.passed).toBe(false)
    expect(result.stars).toBe(0)
    expect(result.checks.solved).toBe(2)
    expect(result.failures.join(' ')).toContain('2 из 3')
  })

  it('penalises a false accusation and refuses to pass the boss', () => {
    const boss = dataDetectiveLevels[11]
    const falseOption = boss.report.who.find((option) => option.falseAccusation)
    expect(falseOption).toBeTruthy()
    const result = evaluateLevel(boss, {
      ...perfectSubmission(boss),
      who: falseOption?.id ?? '',
    })
    expect(result.passed).toBe(false)
    expect(result.report.falseAccusation).toBe(true)
    expect(result.report.penalty).toBe(25)
    expect(result.score).toBe(65)
    expect(result.stars).toBe(0)
    expect(result.failures.join(' ')).toContain('25')
  })

  it('requires the decisive combined evidence in the boss case', () => {
    const boss = dataDetectiveLevels[11]
    const submission = perfectSubmission(boss)
    const result = evaluateLevel(boss, { ...submission, evidence: 'payments' })
    expect(result.passed).toBe(false)
    expect(result.evidence.supported).toBe(true)
    expect(result.evidence.decisive).toBe(false)
    expect(result.failures.join(' ')).toContain('совокупность')
  })

  it('maps scores to stars and clamps to 0..100', () => {
    expect(starsForScore(100)).toBe(3)
    expect(starsForScore(95)).toBe(3)
    expect(starsForScore(94)).toBe(2)
    expect(starsForScore(85)).toBe(2)
    expect(starsForScore(84)).toBe(1)
    expect(starsForScore(0)).toBe(1)

    const failed = evaluateLevel(level, {
      solvedChecks: [],
      who: '',
      what: '',
      evidence: '',
      limitation: '',
      conclusion: '',
    })
    expect(failed.score).toBe(0)
    expect(failed.stars).toBe(0)
    expect(failed.passed).toBe(false)
  })

  it('keeps every level database local and measurable', () => {
    for (const item of dataDetectiveLevels) {
      const result = evaluateLevel(item, perfectSubmission(item))
      expect(result.score).toBe(100)
      expect(result.evidence.decisive).toBe(true)
      expect(getDataDetectiveDatabase(item).tables.length).toBeGreaterThanOrEqual(4)
      expect(database.tables.length).toBeGreaterThanOrEqual(4)
    }
  })
})

describe('Data Detective progress', () => {
  it('unlocks levels sequentially and tracks the next level', () => {
    let progress = createDataDetectiveProgress()
    expect(getDataDetectiveCompletedCount(progress)).toBe(0)
    expect(getDataDetectiveTotalStars(progress)).toBe(0)
    expect(getDataDetectiveNextLevel(progress)).toBe(1)
    expect(isDataDetectiveLevelUnlocked(progress, 1)).toBe(true)
    expect(isDataDetectiveLevelUnlocked(progress, 2)).toBe(false)
    expect(getDataDetectiveLevelProgress(progress, 2).status).toBe('locked')
    expect(isDataDetectiveLevelUnlocked(progress, 0)).toBe(false)
    expect(isDataDetectiveLevelUnlocked(progress, 13)).toBe(false)

    for (let levelId = 1; levelId <= 11; levelId += 1) {
      expect(isDataDetectiveLevelUnlocked(progress, levelId)).toBe(true)
      expect(isDataDetectiveLevelUnlocked(progress, levelId + 1)).toBe(false)
      progress = recordDataDetectiveRun(progress, levelId, GOOD_OUTCOME)
      expect(isDataDetectiveLevelUnlocked(progress, levelId + 1)).toBe(true)
      expect(getDataDetectiveNextLevel(progress)).toBe(levelId + 1)
    }

    expect(getDataDetectiveCompletedCount(progress)).toBe(11)
    expect(getDataDetectiveChapterCompleted(progress, 3)).toBe(3)
    expect(getDataDetectiveChapterStars(progress, 3)).toBe(9)
  })

  it('records failed attempts without overwriting a best pass', () => {
    let progress = createDataDetectiveProgress()
    progress = recordDataDetectiveRun(progress, 1, {
      passed: false,
      stars: 0,
      score: 0,
      falseAccusation: true,
    })
    let level = getDataDetectiveLevelProgress(progress, 1)
    expect(level.status).toBe('in_progress')
    expect(level.attempts).toBe(1)
    expect(level.stars).toBe(0)
    expect(level.bestScore).toBe(0)
    expect(isDataDetectiveLevelUnlocked(progress, 2)).toBe(false)

    progress = recordDataDetectiveRun(progress, 1, {
      passed: true,
      stars: 2,
      score: 90,
      falseAccusation: false,
    })
    level = getDataDetectiveLevelProgress(progress, 1)
    expect(level.status).toBe('completed')
    expect(level.attempts).toBe(2)
    expect(level.stars).toBe(2)
    expect(level.bestScore).toBe(90)
    expect(level.completedAt).not.toBeNull()

    progress = recordDataDetectiveRun(progress, 1, {
      passed: true,
      stars: 3,
      score: 100,
      falseAccusation: false,
    })
    progress = recordDataDetectiveRun(progress, 1, {
      passed: true,
      stars: 1,
      score: 80,
      falseAccusation: false,
    })
    level = getDataDetectiveLevelProgress(progress, 1)
    expect(level.attempts).toBe(4)
    expect(level.stars).toBe(3)
    expect(level.bestScore).toBe(100)
    expect(progress.games['data-detective'].achievements).toContain('first-query')
  })

  it('unlocks achievements across chapters and both star thresholds', () => {
    let progress = createDataDetectiveProgress()
    for (let levelId = 1; levelId <= DATA_DETECTIVE_TOTAL_LEVELS; levelId += 1) {
      progress = recordDataDetectiveRun(progress, levelId, GOOD_OUTCOME)
    }
    const achievements = progress.games['data-detective'].achievements
    expect(getDataDetectiveCompletedCount(progress)).toBe(12)
    expect(getDataDetectiveTotalStars(progress)).toBe(36)
    expect(getDataDetectiveChapterCompleted(progress, 1)).toBe(4)
    expect(getDataDetectiveChapterCompleted(progress, 2)).toBe(4)
    expect(getDataDetectiveChapterCompleted(progress, 3)).toBe(4)
    for (const id of [
      'first-query',
      'sql-basics',
      'clean-data',
      'case-closed',
      'null-hunter',
      'duplicate-hunter',
      'outlier-hunter',
      'log-reader',
      'ring-breaker',
      'leak-stopper',
      'court-ready',
      'three-star-detective',
      'perfect-dossier',
    ]) {
      expect(achievements).toContain(id)
    }
  })

  it('exports, imports with BOM, merges best results and replaces cleanly', () => {
    let progress = createDataDetectiveProgress()
    progress = recordDataDetectiveRun(progress, 1, {
      passed: true,
      stars: 2,
      score: 90,
      falseAccusation: false,
    })
    progress = recordDataDetectiveRun(progress, 2, {
      passed: true,
      stars: 1,
      score: 80,
      falseAccusation: false,
    })

    const serialized = serializeDataDetectiveProgress(progress)
    const roundTrip = parseDataDetectiveProgress(serialized)
    expect(roundTrip.games).toEqual(progress.games)
    expect(roundTrip.player).toEqual(progress.player)
    expect(parseDataDetectiveProgress(`\uFEFF${serialized}`)).toEqual(roundTrip)
    expect(serialized).toContain('"schemaVersion": 1')
    expect(serialized).toContain('"app": "skillforge"')
    expect(serialized).toContain('"data-detective"')

    const incoming = createDataDetectiveProgress()
    const incomingWith = recordDataDetectiveRun(incoming, 1, {
      passed: true,
      stars: 3,
      score: 100,
      falseAccusation: false,
    })
    const merged = mergeDataDetectiveProgress(progress, incomingWith)
    const mergedLevel1 = getDataDetectiveLevelProgress(merged, 1)
    expect(mergedLevel1.stars).toBe(3)
    expect(mergedLevel1.bestScore).toBe(100)
    expect(mergedLevel1.attempts).toBe(1)
    expect(mergedLevel1.status).toBe('completed')
    expect(getDataDetectiveLevelProgress(progress, 1).stars).toBe(2)
    expect(getDataDetectiveLevelProgress(merged, 2).stars).toBe(1)

    const replaced = parseDataDetectiveProgress(serializeDataDetectiveProgress(incomingWith))
    expect(getDataDetectiveLevelProgress(replaced, 1).stars).toBe(3)
    expect(getDataDetectiveLevelProgress(replaced, 2).status).toBe('unlocked')
  })

  it('rejects invalid JSON and invalid schemas', () => {
    expect(() => parseDataDetectiveProgress('{')).toThrow('JSON')
    expect(() =>
      parseDataDetectiveProgress(
        JSON.stringify({ schemaVersion: 2, app: 'skillforge', games: {} }),
      ),
    ).toThrow('схемы')
    expect(() =>
      parseDataDetectiveProgress(JSON.stringify({ schemaVersion: 1, app: 'other', games: {} })),
    ).toThrow('SkillForge')
    expect(() =>
      parseDataDetectiveProgress(JSON.stringify({ schemaVersion: 1, app: 'skillforge' })),
    ).toThrow('games')
    expect(() =>
      parseDataDetectiveProgress(
        JSON.stringify({ schemaVersion: 1, app: 'skillforge', games: {} }),
      ),
    ).toThrow('Data Detective')

    function invalidProgress(levels: unknown): string {
      return JSON.stringify({
        schemaVersion: 1,
        app: 'skillforge',
        exportedAt: new Date().toISOString(),
        player: { alias: 'test', createdAt: new Date().toISOString() },
        games: {
          'data-detective': {
            version: '1.0.0',
            levels,
            achievements: [],
          },
        },
      })
    }

    const validLevel = {
      status: 'completed',
      stars: 2,
      bestScore: 80,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseDataDetectiveProgress(invalidProgress({ '13': validLevel }))).toThrow(
      'Неизвестный уровень',
    )
    expect(() => parseDataDetectiveProgress(invalidProgress({ '01': validLevel }))).toThrow(
      'Неизвестный уровень',
    )
    expect(() =>
      parseDataDetectiveProgress(invalidProgress({ '1': { ...validLevel, stars: 4 } })),
    ).toThrow('звёзды')
    expect(() =>
      parseDataDetectiveProgress(invalidProgress({ '1': { ...validLevel, bestScore: 101 } })),
    ).toThrow('score')
    expect(() =>
      parseDataDetectiveProgress(invalidProgress({ '1': { ...validLevel, attempts: -1 } })),
    ).toThrow('attempts')
    expect(() =>
      parseDataDetectiveProgress(invalidProgress({ '1': { ...validLevel, status: 'done' } })),
    ).toThrow('статус')
  })

  it('loads an empty profile when localStorage is corrupted', () => {
    window.localStorage.setItem(DATA_DETECTIVE_STORAGE_KEY, '{not json')
    const progress = loadDataDetectiveProgress()
    expect(getDataDetectiveCompletedCount(progress)).toBe(0)
    expect(isDataDetectiveLevelUnlocked(progress, 1)).toBe(true)
  })
})

describe('Data Detective app shell', () => {
  it('renders the hub with twelve level cards and locked levels', () => {
    window.localStorage.clear()
    window.location.hash = '#/games/data-detective'
    render(createElement(DataDetectiveApp))

    expect(screen.getByRole('heading', { level: 1, name: /Данные врут/ })).toBeTruthy()
    const cards = screen.getAllByRole('button', { name: /Уровень \d+:/ })
    expect(cards).toHaveLength(12)
    expect((cards[0] as HTMLButtonElement).disabled).toBe(false)
    expect((cards[1] as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /Открыть первое дело/ })).toBeTruthy()
  })

  it('renders the level screen with workbench, schema and three hypotheses', () => {
    window.localStorage.clear()
    window.location.hash = '#/games/data-detective/play/1'
    render(createElement(DataDetectiveApp))

    expect(screen.getByRole('heading', { level: 1, name: 'Отмены в отчёте' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Выполнить запрос/ })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Число отмен' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Дорогая отмена' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Сумма отмен' })).toBeTruthy()
    expect(screen.getByText('Лавка «Груша»')).toBeTruthy()
    expect(screen.getAllByText('orders').length).toBeGreaterThan(0)
  })

  it('accepts a built query as evidence and shows its rows', async () => {
    window.localStorage.clear()
    window.location.hash = '#/games/data-detective/play/1'
    const user = userEvent.setup()
    render(createElement(DataDetectiveApp))

    await user.selectOptions(screen.getByLabelText('Выражение 1'), 'aggregate')
    await user.click(screen.getByRole('button', { name: /\+ условие/ }))
    await user.selectOptions(screen.getByLabelText('Условие 1'), 'orders.status')
    await user.type(screen.getByLabelText('Значение'), 'отменён')
    await user.click(screen.getByRole('button', { name: /Выполнить запрос/ }))

    const accepted = await screen.findAllByText(/Запрос принят как доказательство/)
    expect(accepted.length).toBeGreaterThan(0)
    expect(screen.getAllByText('подтверждена')).toHaveLength(1)

    const tableRegion = screen.getByRole('region', {
      name: 'Таблица результата запроса',
    })
    expect(tableRegion.textContent).toContain('2')
  })

  it('records a failed verdict attempt', async () => {
    window.localStorage.clear()
    window.location.hash = '#/games/data-detective/play/1'
    const user = userEvent.setup()
    render(createElement(DataDetectiveApp))

    await user.click(screen.getByRole('button', { name: /Вынести вердикт/ }))

    expect(
      screen.getByRole('heading', { name: 'Вердикт не выдерживает проверки' }),
    ).toBeTruthy()
    expect(screen.getByText(/Подтверждено 0 из 3 гипотез/)).toBeTruthy()

    const stored = parseDataDetectiveProgress(
      window.localStorage.getItem(DATA_DETECTIVE_STORAGE_KEY) ?? '',
    )
    expect(getDataDetectiveLevelProgress(stored, 1).attempts).toBe(1)
    expect(getDataDetectiveLevelProgress(stored, 1).status).toBe('in_progress')
  })
})

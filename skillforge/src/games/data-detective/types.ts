export type Chapter = 1 | 2 | 3

export type ColumnType = 'integer' | 'real' | 'text' | 'date' | 'datetime'

export type Cell = string | number | null

export type DataRow = Record<string, Cell>

export type ColumnDef = {
  name: string
  label: string
  type: ColumnType
  note?: string
}

export type TableDef = {
  name: string
  label: string
  description: string
  columns: ColumnDef[]
  rows: DataRow[]
}

export type Database = {
  id: string
  label: string
  description: string
  note: string
  tables: TableDef[]
}

export type AggregateFn = 'count' | 'sum' | 'avg' | 'min' | 'max'

export type SelectItem =
  | { kind: 'column'; column: string }
  | { kind: 'aggregate'; fn: AggregateFn; column: string }

export type JoinType = 'inner' | 'left'

export type JoinClause = {
  type: JoinType
  table: string
  left: string
  right: string
}

export type CompareOp = '=' | '!=' | '>' | '>=' | '<' | '<='

export type ScalarSubquery = {
  table: string
  fn: AggregateFn
  column: string
}

export type WhereCondition =
  | { kind: 'compare'; column: string; op: CompareOp; value: Cell }
  | { kind: 'column'; left: string; op: CompareOp; right: string }
  | { kind: 'null'; column: string; negate: boolean }
  | { kind: 'in'; column: string; values: Cell[] }
  | { kind: 'between'; column: string; from: number; to: number; negate: boolean }
  | { kind: 'like'; column: string; pattern: string; negate: boolean }
  | { kind: 'subquery'; column: string; op: CompareOp; subquery: ScalarSubquery }

export type HavingCondition = {
  fn: AggregateFn
  column: string
  op: CompareOp
  value: number
}

export type OrderItem = {
  index: number
  direction: 'asc' | 'desc'
}

export type SqlQuery = {
  from: string
  joins: JoinClause[]
  select: SelectItem[]
  where: WhereCondition[]
  groupBy: string[]
  having: HavingCondition[]
  orderBy: OrderItem[]
  limit: number | null
}

export type QueryFeature =
  | 'where'
  | 'join'
  | 'groupBy'
  | 'having'
  | 'aggregate'
  | 'orderBy'
  | 'limit'
  | 'subquery'

export type ResultColumn = {
  key: string
  label: string
  type: ColumnType
}

export type QueryResult = {
  columns: ResultColumn[]
  rows: Cell[][]
  rowCount: number
}

export type QuerySuccess = {
  ok: true
  result: QueryResult
  sql: string
  features: QueryFeature[]
}

export type QueryFailure = {
  ok: false
  error: string
  sql: string
}

export type QueryRun = QuerySuccess | QueryFailure

export type CheckFailureReason = 'query' | 'feature' | 'columns' | 'rows' | 'order'

export type CheckEvaluation =
  | {
      ok: true
      result: QueryResult
      features: QueryFeature[]
      message: string
    }
  | {
      ok: false
      reason: CheckFailureReason
      message: string
    }

export type LevelCheck = {
  id: string
  title: string
  question: string
  hint: string
  required: QueryFeature[]
  reference: SqlQuery
}

export type ReportOption = {
  id: string
  label: string
  falseAccusation?: boolean
}

export type EvidenceOption = {
  id: string
  label: string
  requires: string[]
  noQuery?: boolean
}

export type LevelReport = {
  whoLabel: string
  who: ReportOption[]
  whatLabel: string
  what: ReportOption[]
  evidenceLabel: string
  evidence: EvidenceOption[]
  limitationLabel: string
  limitation: ReportOption[]
  conclusionLabel: string
  conclusion: ReportOption[]
  correct: {
    who: string
    what: string
    evidence: string
    limitation: string
    conclusion: string
  }
}

export type DataLevel = {
  id: number
  chapter: Chapter
  title: string
  subtitle: string
  objective: string
  brief: string
  question: string
  databaseId: string
  startTable: string
  checks: LevelCheck[]
  report: LevelReport
  hint: string
  debrief: string
  assumptions: string[]
  boss?: boolean
  requireDecisiveEvidence?: boolean
}

export type LevelSubmission = {
  solvedChecks: string[]
  who: string
  what: string
  evidence: string
  limitation: string
  conclusion: string
}

export type ScoreBreakdown = {
  checks: number
  evidence: number
  who: number
  what: number
  limitation: number
  conclusion: number
  penalty: number
}

export type LevelEvaluation = {
  levelId: number
  passed: boolean
  score: number
  stars: 0 | 1 | 2 | 3
  checks: {
    total: number
    solved: number
    points: number
  }
  evidence: {
    id: string
    supported: boolean
    decisive: boolean
    points: number
  }
  report: {
    whoCorrect: boolean
    whatCorrect: boolean
    limitationCorrect: boolean
    falseAccusation: boolean
    penalty: number
  }
  conclusionCorrect: boolean
  breakdown: ScoreBreakdown
  failures: string[]
}

export type LevelStatus = 'locked' | 'unlocked' | 'in_progress' | 'completed'

export type LevelProgress = {
  status: LevelStatus
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type DataDetectiveGameProgress = {
  version: string
  levels: Record<string, LevelProgress>
  achievements: string[]
}

export type DataDetectiveProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'data-detective': DataDetectiveGameProgress
  }
}

export type RunOutcome = {
  passed: boolean
  stars: 0 | 1 | 2 | 3
  score: number
  falseAccusation: boolean
}

import type {
  AggregateFn,
  Cell,
  CheckEvaluation,
  ColumnDef,
  CompareOp,
  DataLevel,
  Database,
  HavingCondition,
  LevelEvaluation,
  LevelSubmission,
  OrderItem,
  QueryFeature,
  QueryResult,
  QueryRun,
  ResultColumn,
  ScalarSubquery,
  SelectItem,
  SqlQuery,
  TableDef,
  WhereCondition,
} from './types'

type ScopeEntry = {
  table: TableDef
  column: ColumnDef
}

type Scope = Map<string, ScopeEntry>

type QualifiedRow = Record<string, Cell>

const AGGREGATE_FNS: AggregateFn[] = ['count', 'sum', 'avg', 'min', 'max']

const COMPARE_OPS: CompareOp[] = ['=', '!=', '>', '>=', '<', '<=']

export const FEATURE_LABELS: Record<QueryFeature, string> = {
  where: 'WHERE',
  join: 'JOIN',
  groupBy: 'GROUP BY',
  having: 'HAVING',
  aggregate: 'агрегат',
  orderBy: 'ORDER BY',
  limit: 'LIMIT',
  subquery: 'подзапрос',
}

function fail(message: string): never {
  throw new Error(message)
}

function isNumericType(type: ColumnDef['type']): boolean {
  return type === 'integer' || type === 'real'
}

function shortName(key: string): string {
  const dot = key.lastIndexOf('.')
  return dot === -1 ? key : key.slice(dot + 1)
}

function getTable(database: Database, name: string): TableDef {
  const table = database.tables.find((candidate) => candidate.name === name)
  if (!table) {
    fail(
      `Нет таблицы «${name}». В базе «${database.label}» доступны: ${database.tables
        .map((candidate) => candidate.name)
        .join(', ')}.`,
    )
  }
  return table
}

function tableColumns(table: TableDef): string {
  return table.columns.map((column) => column.name).join(', ')
}

function resolveInTable(table: TableDef, ref: string): string {
  const dot = ref.lastIndexOf('.')
  if (dot !== -1) {
    const tableName = ref.slice(0, dot)
    const columnName = ref.slice(dot + 1)
    if (tableName !== table.name) {
      fail(`JOIN с таблицей «${table.name}»: колонка «${ref}» относится к другой таблице.`)
    }
    if (!table.columns.some((column) => column.name === columnName)) {
      fail(`Нет колонки «${columnName}» в таблице «${table.name}». Есть: ${tableColumns(table)}.`)
    }
    return `${table.name}.${columnName}`
  }
  if (!table.columns.some((column) => column.name === ref)) {
    fail(`Нет колонки «${ref}» в таблице «${table.name}». Есть: ${tableColumns(table)}.`)
  }
  return `${table.name}.${ref}`
}

function resolveColumn(scope: Scope, ref: string, context: string): string {
  if (typeof ref !== 'string' || ref.length === 0) {
    fail(`${context}: колонка не выбрана.`)
  }
  const dot = ref.lastIndexOf('.')
  if (dot !== -1) {
    const key = ref
    if (!scope.has(key)) {
      const tableName = ref.slice(0, dot)
      const columnName = ref.slice(dot + 1)
      const table = [...scope.values()].find((entry) => entry.table.name === tableName)?.table
      if (!table) {
        const tables = [...new Set([...scope.values()].map((entry) => entry.table.name))]
        fail(`${context}: в запросе нет таблицы «${tableName}». Доступны: ${tables.join(', ')}.`)
      }
      fail(`Нет колонки «${columnName}» в таблице «${table.name}». Есть: ${tableColumns(table)}.`)
    }
    return key
  }

  const matches = [...scope.keys()].filter((key) => shortName(key) === ref)
  if (matches.length === 0) {
    const tables = [...new Set([...scope.values()].map((entry) => entry.table.name))]
    fail(
      `${context}: колонка «${ref}» не найдена. Укажи таблицу. В запросе: ${tables.join(', ')}.`,
    )
  }
  if (matches.length > 1) {
    fail(`${context}: колонка «${ref}» есть в нескольких таблицах (${matches.join(', ')}). Уточни таблицу.`)
  }
  return matches[0]
}

function buildScope(database: Database, query: SqlQuery): { scope: Scope; rows: QualifiedRow[] } {
  if (!query.from) fail('FROM не выбран: укажи таблицу.')
  const fromTable = getTable(database, query.from)
  const scope: Scope = new Map()
  const addTable = (table: TableDef) => {
    for (const column of table.columns) {
      scope.set(`${table.name}.${column.name}`, { table, column })
    }
  }
  addTable(fromTable)

  const usedTables = new Set<string>([fromTable.name])
  let rows: QualifiedRow[] = fromTable.rows.map((row) => qualifyRow(fromTable, row))

  for (const join of query.joins) {
    if (!join || typeof join !== 'object') fail('JOIN заполнен некорректно.')
    if (join.type !== 'inner' && join.type !== 'left') {
      fail(`JOIN: неизвестный тип «${String(join.type)}». Поддерживаются INNER и LEFT.`)
    }
    if (usedTables.has(join.table)) {
      fail(`Таблица «${join.table}» уже есть в запросе — повторный JOIN не нужен.`)
    }
    const rightTable = getTable(database, join.table)
    usedTables.add(rightTable.name)

    const leftKey = resolveColumn(scope, join.left, 'JOIN, левая колонка')
    const rightKey = resolveInTable(rightTable, join.right)
    const leftEntry = scope.get(leftKey)
    if (!leftEntry) fail(`JOIN: колонка «${leftKey}» не найдена.`)

    const rightRows = rightTable.rows.map((row) => qualifyRow(rightTable, row))
    const index = new Map<string, QualifiedRow[]>()
    for (const row of rightRows) {
      const value = row[rightKey]
      if (value === null) continue
      const key = `${typeof value}:${String(value)}`
      const bucket = index.get(key) ?? []
      bucket.push(row)
      index.set(key, bucket)
    }

    const joined: QualifiedRow[] = []
    for (const leftRow of rows) {
      const value = leftRow[leftKey]
      if (value === null) {
        if (join.type === 'left') joined.push({ ...leftRow, ...nullRow(rightTable) })
        continue
      }
      const matches = index.get(`${typeof value}:${String(value)}`) ?? []
      if (matches.length === 0) {
        if (join.type === 'left') joined.push({ ...leftRow, ...nullRow(rightTable) })
        continue
      }
      for (const rightRow of matches) joined.push({ ...leftRow, ...rightRow })
    }
    rows = joined
    addTable(rightTable)
  }

  return { scope, rows }
}

function qualifyRow(table: TableDef, row: Record<string, Cell>): QualifiedRow {
  const qualified: QualifiedRow = {}
  for (const column of table.columns) {
    qualified[`${table.name}.${column.name}`] = row[column.name] ?? null
  }
  return qualified
}

function nullRow(table: TableDef): QualifiedRow {
  const row: QualifiedRow = {}
  for (const column of table.columns) row[`${table.name}.${column.name}`] = null
  return row
}

function coerceValue(entry: ScopeEntry, value: Cell, context: string): Cell {
  if (value === null) return null
  const { column } = entry
  if (column.type === 'integer') {
    const numeric =
      typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'))
    if (!Number.isFinite(numeric) || !Number.isInteger(numeric)) {
      fail(`${context}: «${String(value)}» не целое число для колонки ${column.name}.`)
    }
    return numeric
  }
  if (column.type === 'real') {
    const numeric =
      typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'))
    if (!Number.isFinite(numeric)) {
      fail(`${context}: «${String(value)}» не число для колонки ${column.name}.`)
    }
    return numeric
  }
  return typeof value === 'string' ? value : String(value)
}

function compareCells(left: Cell, right: Cell, op: CompareOp): boolean {
  if (left === null || right === null) return false
  let comparison: number
  if (typeof left === 'number' && typeof right === 'number') {
    comparison = left < right ? -1 : left > right ? 1 : 0
  } else {
    const a = String(left)
    const b = String(right)
    comparison = a < b ? -1 : a > b ? 1 : 0
  }
  switch (op) {
    case '=':
      return comparison === 0
    case '!=':
      return comparison !== 0
    case '>':
      return comparison > 0
    case '>=':
      return comparison >= 0
    case '<':
      return comparison < 0
    case '<=':
      return comparison <= 0
    default:
      fail(`Неизвестный оператор сравнения «${String(op)}».`)
  }
}

function likeToRegExp(pattern: string): RegExp {
  let source = ''
  for (const char of pattern) {
    if (char === '%') source += '.*'
    else if (char === '_') source += '.'
    else source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${source}$`, 'i')
}

function scalarAggregate(database: Database, subquery: ScalarSubquery): Cell {
  if (!subquery || typeof subquery !== 'object') fail('Подзапрос заполнен некорректно.')
  const table = getTable(database, subquery.table)
  if (!AGGREGATE_FNS.includes(subquery.fn)) {
    fail(`Подзапрос: неизвестная функция «${String(subquery.fn)}».`)
  }
  if (subquery.column !== '*') {
    resolveInTable(table, subquery.column)
  } else if (subquery.fn !== 'count') {
    fail('Подзапрос: «*» допустим только в COUNT(*).')
  }
  const values = table.rows.map((row) =>
    subquery.column === '*' ? 1 : (row[subquery.column.replace(`${table.name}.`, '')] ?? null),
  )
  return aggregateValues(values, subquery.fn, subquery.column === '*')
}

function conditionMatches(
  condition: WhereCondition,
  row: QualifiedRow,
  scope: Scope,
  database: Database,
): boolean {
  switch (condition.kind) {
    case 'compare': {
      const key = resolveColumn(scope, condition.column, 'WHERE')
      const entry = scope.get(key)
      if (!entry) return false
      if (!COMPARE_OPS.includes(condition.op)) {
        fail(`WHERE: неизвестный оператор «${String(condition.op)}».`)
      }
      const value = coerceValue(entry, condition.value, 'WHERE')
      return compareCells(row[key], value, condition.op)
    }
    case 'column': {
      const leftKey = resolveColumn(scope, condition.left, 'WHERE')
      const rightKey = resolveColumn(scope, condition.right, 'WHERE')
      if (!COMPARE_OPS.includes(condition.op)) {
        fail(`WHERE: неизвестный оператор «${String(condition.op)}».`)
      }
      return compareCells(row[leftKey], row[rightKey], condition.op)
    }
    case 'null': {
      const key = resolveColumn(scope, condition.column, 'WHERE')
      const isNull = row[key] === null
      return condition.negate ? !isNull : isNull
    }
    case 'in': {
      const key = resolveColumn(scope, condition.column, 'WHERE')
      const entry = scope.get(key)
      if (!entry) return false
      if (!Array.isArray(condition.values) || condition.values.length === 0) {
        fail('WHERE IN: добавь хотя бы одно значение.')
      }
      return condition.values.some((value) =>
        compareCells(
          row[key],
          coerceValue(entry, value, 'WHERE IN'),
          '=',
        ),
      )
    }
    case 'between': {
      const key = resolveColumn(scope, condition.column, 'WHERE')
      const entry = scope.get(key)
      if (!entry) return false
      if (!isNumericType(entry.column.type)) {
        fail('BETWEEN поддерживается только для числовых колонок.')
      }
      const value = row[key]
      if (typeof value !== 'number') return false
      const low = Math.min(condition.from, condition.to)
      const high = Math.max(condition.from, condition.to)
      const inside = value >= low && value <= high
      return condition.negate ? !inside : inside
    }
    case 'like': {
      const key = resolveColumn(scope, condition.column, 'WHERE')
      const value = row[key]
      if (typeof value !== 'string') return false
      const matches = likeToRegExp(condition.pattern).test(value)
      return condition.negate ? !matches : matches
    }
    case 'subquery': {
      const key = resolveColumn(scope, condition.column, 'WHERE')
      const entry = scope.get(key)
      if (!entry) return false
      if (!COMPARE_OPS.includes(condition.op)) {
        fail(`WHERE: неизвестный оператор «${String(condition.op)}».`)
      }
      const scalar = scalarAggregate(database, condition.subquery)
      if (scalar === null) return false
      const right =
        isNumericType(entry.column.type) && typeof scalar === 'number'
          ? scalar
          : coerceValue(entry, scalar, 'Подзапрос')
      return compareCells(row[key], right, condition.op)
    }
    default: {
      const unknown = condition as { kind?: string }
      fail(
        `Неизвестное условие WHERE «${unknown.kind ?? 'без типа'}». Поддерживаются: сравнение, сравнение колонок, NULL, IN, BETWEEN, LIKE и подзапрос.`,
      )
    }
  }
}

function aggregateValues(values: Cell[], fn: AggregateFn, countStar: boolean): Cell {
  if (!AGGREGATE_FNS.includes(fn)) {
    fail(`Неизвестная агрегатная функция «${String(fn)}». Доступны: COUNT, SUM, AVG, MIN, MAX.`)
  }
  if (fn === 'count') {
    return countStar ? values.length : values.filter((value) => value !== null).length
  }

  const present = values.filter((value): value is string | number => value !== null)
  if (present.length === 0) return null

  if (fn === 'sum' || fn === 'avg') {
    const numeric = present.filter((value): value is number => typeof value === 'number')
    if (numeric.length !== present.length) {
      fail(`${fn.toUpperCase()} работает только с числовыми колонками.`)
    }
    const total = numeric.reduce((sum, value) => sum + value, 0)
    return fn === 'sum' ? roundNumber(total) : roundNumber(total / numeric.length)
  }

  const sorted = [...present].sort((left, right) => compareRaw(left, right))
  return fn === 'min' ? sorted[0] : sorted[sorted.length - 1]
}

function compareRaw(left: string | number, right: string | number): number {
  if (typeof left === 'number' && typeof right === 'number') {
    return left < right ? -1 : left > right ? 1 : 0
  }
  const a = String(left)
  const b = String(right)
  return a < b ? -1 : a > b ? 1 : 0
}

function roundNumber(value: number): number {
  return Math.round(value * 100) / 100
}

function aggregateResultType(fn: AggregateFn, columnType: ColumnDef['type']): ColumnDef['type'] {
  if (fn === 'count') return 'integer'
  if (fn === 'avg') return 'real'
  if (fn === 'sum') return columnType === 'real' ? 'real' : 'integer'
  return columnType
}

function selectType(item: SelectItem, scope: Scope): ColumnDef['type'] {
  if (item.kind === 'column') {
    const entry = scope.get(item.column)
    if (!entry) fail(`SELECT: колонка «${item.column}» не найдена.`)
    return entry.column.type
  }
  if (item.column === '*') return 'integer'
  const entry = scope.get(item.column)
  if (!entry) fail(`SELECT: колонка «${item.column}» не найдена.`)
  return aggregateResultType(item.fn, entry.column.type)
}

function selectLabel(item: SelectItem): string {
  if (item.kind === 'column') return shortName(item.column)
  return `${item.fn.toUpperCase()}(${item.column === '*' ? '*' : shortName(item.column)})`
}

function validateSelectItem(item: SelectItem, scope: Scope): void {
  if (!item || typeof item !== 'object') fail('SELECT заполнен некорректно.')
  if (item.kind === 'column') {
    resolveColumn(scope, item.column, 'SELECT')
    return
  }
  if (item.kind !== 'aggregate') {
    fail(`SELECT: неизвестный тип выражения «${String((item as { kind?: string }).kind)}».`)
  }
  if (!AGGREGATE_FNS.includes(item.fn)) {
    fail(`SELECT: неизвестная функция «${String(item.fn)}». Доступны COUNT, SUM, AVG, MIN, MAX.`)
  }
  if (item.column === '*') {
    if (item.fn !== 'count') fail('SELECT: «*» допустим только в COUNT(*).')
    return
  }
  const key = resolveColumn(scope, item.column, 'SELECT')
  if ((item.fn === 'sum' || item.fn === 'avg') && !isNumericType(scope.get(key)?.column.type ?? 'text')) {
    fail(`SELECT: ${item.fn.toUpperCase()} работает только с числовыми колонками.`)
  }
}

function havingMatches(
  condition: HavingCondition,
  rows: QualifiedRow[],
  scope: Scope,
): boolean {
  if (!condition || typeof condition !== 'object') fail('HAVING заполнен некорректно.')
  if (!AGGREGATE_FNS.includes(condition.fn)) {
    fail(`HAVING: неизвестная функция «${String(condition.fn)}».`)
  }
  const countStar = condition.column === '*'
  if (countStar && condition.fn !== 'count') fail('HAVING: «*» допустим только в COUNT(*).')
  let resolvedKey = ''
  if (!countStar) {
    resolvedKey = resolveColumn(scope, condition.column, 'HAVING')
    const entry = scope.get(resolvedKey)
    if (!entry) return false
    if ((condition.fn === 'sum' || condition.fn === 'avg') && !isNumericType(entry.column.type)) {
      fail(`HAVING: ${condition.fn.toUpperCase()} работает только с числовыми колонками.`)
    }
  }
  const values = rows.map((row) => (countStar ? 1 : row[resolvedKey]))
  const aggregate = aggregateValues(values, condition.fn, countStar)
  if (typeof aggregate !== 'number') return false
  if (!Number.isFinite(condition.value)) fail('HAVING: значение должно быть числом.')
  return compareCells(aggregate, condition.value, condition.op)
}

function executeQuery(database: Database, query: SqlQuery): QueryResult {
  if (!query || typeof query !== 'object') fail('Запрос не сформирован.')
  if (!Array.isArray(query.select) || query.select.length === 0) {
    fail('SELECT пуст: выбери хотя бы одну колонку или агрегат.')
  }
  if (query.select.length > 8) fail('SELECT: не больше восьми выражений на один запрос.')
  if (!Array.isArray(query.joins)) fail('JOIN должен быть списком.')
  if (!Array.isArray(query.where)) fail('WHERE должен быть списком условий.')
  if (!Array.isArray(query.groupBy)) fail('GROUP BY должен быть списком колонок.')
  if (!Array.isArray(query.having)) fail('HAVING должен быть списком условий.')
  if (!Array.isArray(query.orderBy)) fail('ORDER BY должен быть списком.')
  if (query.limit !== null && (!Number.isInteger(query.limit) || query.limit < 1)) {
    fail('LIMIT должен быть целым числом от 1 до 100.')
  }
  if (query.limit !== null && query.limit > 100) fail('LIMIT: максимум 100 строк.')

  const { scope, rows: sourceRows } = buildScope(database, query)
  for (const item of query.select) validateSelectItem(item, scope)

  const filtered = sourceRows.filter((row) =>
    query.where.every((condition) => conditionMatches(condition, row, scope, database)),
  )

  const groupKeys = [...new Set(query.groupBy)]
  for (const key of groupKeys) resolveColumn(scope, key, 'GROUP BY')
  const selectHasAggregate = query.select.some((item) => item.kind === 'aggregate')
  const aggregateQuery = selectHasAggregate || groupKeys.length > 0 || query.having.length > 0

  if (groupKeys.length > 0) {
    for (const item of query.select) {
      if (item.kind === 'column' && !groupKeys.includes(item.column)) {
        fail(
          `GROUP BY: колонка ${item.column} не входит в группировку. Добавь её в GROUP BY или убери из SELECT.`,
        )
      }
    }
  } else if (aggregateQuery) {
    const loose = query.select.find((item) => item.kind === 'column')
    if (loose && loose.kind === 'column') {
      fail(
        `SELECT: вместе с агрегатом нельзя выводить колонку ${loose.column} без GROUP BY. Добавь GROUP BY или убери колонку.`,
      )
    }
  }

  const outputRows: Cell[][] = []

  if (groupKeys.length > 0) {
    const groups = new Map<string, QualifiedRow[]>()
    for (const row of filtered) {
      const key = JSON.stringify(groupKeys.map((groupKey) => row[groupKey] ?? null))
      const bucket = groups.get(key) ?? []
      bucket.push(row)
      groups.set(key, bucket)
    }
    if (groups.size === 0 && query.having.length === 0) {
      // Empty grouping produces no rows in SQL.
    }
    for (const group of groups.values()) {
      if (!query.having.every((condition) => havingMatches(condition, group, scope))) continue
      outputRows.push(
        query.select.map((item) => {
          if (item.kind === 'column') return group[0]?.[item.column] ?? null
          const values = group.map((row) => (item.column === '*' ? 1 : row[item.column]))
          return aggregateValues(values, item.fn, item.column === '*')
        }),
      )
    }
  } else if (aggregateQuery) {
    const group = filtered
    const passesHaving = query.having.every((condition) => havingMatches(condition, group, scope))
    if (passesHaving) {
      outputRows.push(
        query.select.map((item) => {
          if (item.kind === 'column') return null
          const values = group.map((row) => (item.column === '*' ? 1 : row[item.column]))
          return aggregateValues(values, item.fn, item.column === '*')
        }),
      )
    }
  } else {
    for (const row of filtered) {
      outputRows.push(
        query.select.map((item) => (item.kind === 'column' ? row[item.column] : null)),
      )
    }
  }

  const columns: ResultColumn[] = query.select.map((item, index) => ({
    key: `c${index}`,
    label: selectLabel(item),
    type: selectType(item, scope),
  }))

  const orders: OrderItem[] = Array.isArray(query.orderBy) ? query.orderBy : []
  for (const order of orders) {
    if (!Number.isInteger(order.index) || order.index < 0 || order.index >= columns.length) {
      fail('ORDER BY ссылается на столбец результата, которого нет в SELECT.')
    }
    if (order.direction !== 'asc' && order.direction !== 'desc') {
      fail(`ORDER BY: неизвестное направление «${String(order.direction)}».`)
    }
  }

  if (orders.length > 0) {
    outputRows.sort((left, right) => {
      for (const order of orders) {
        const a = left[order.index]
        const b = right[order.index]
        if (a === null && b === null) continue
        if (a === null) return 1
        if (b === null) return -1
        const comparison = compareRaw(a as string | number, b as string | number)
        if (comparison !== 0) return order.direction === 'asc' ? comparison : -comparison
      }
      return 0
    })
  }

  const limited =
    query.limit === null ? outputRows : outputRows.slice(0, Math.max(0, query.limit))

  return {
    columns,
    rows: limited,
    rowCount: limited.length,
  }
}

function escapeLiteral(value: Cell): string {
  if (value === null) return 'NULL'
  if (typeof value === 'number') return String(value)
  return `'${value.replace(/'/g, "''")}'`
}

function formatCondition(condition: WhereCondition): string {
  switch (condition.kind) {
    case 'compare':
      return `${condition.column} ${condition.op} ${escapeLiteral(condition.value)}`
    case 'column':
      return `${condition.left} ${condition.op} ${condition.right}`
    case 'null':
      return `${condition.column} IS ${condition.negate ? 'NOT ' : ''}NULL`
    case 'in':
      return `${condition.column} IN (${condition.values.map(escapeLiteral).join(', ')})`
    case 'between':
      return `${condition.column} ${condition.negate ? 'NOT ' : ''}BETWEEN ${condition.from} AND ${condition.to}`
    case 'like':
      return `${condition.column} ${condition.negate ? 'NOT ' : ''}LIKE ${escapeLiteral(condition.pattern)}`
    case 'subquery':
      return `${condition.column} ${condition.op} (SELECT ${condition.subquery.fn.toUpperCase()}(${
        condition.subquery.column === '*' ? '*' : condition.subquery.column
      }) FROM ${condition.subquery.table})`
    default:
      return '/* неизвестное условие */'
  }
}

export function formatSql(query: SqlQuery): string {
  const select = query.select
    .map((item) =>
      item.kind === 'column'
        ? item.column
        : `${item.fn.toUpperCase()}(${item.column === '*' ? '*' : item.column})`,
    )
    .join(', ')
  const lines = [`SELECT ${select || '/* пусто */'}`, `FROM ${query.from || '/* пусто */'}`]
  for (const join of query.joins) {
    lines.push(
      `${join.type === 'left' ? 'LEFT' : 'INNER'} JOIN ${join.table} ON ${join.left} = ${join.right}`,
    )
  }
  if (query.where.length > 0) {
    lines.push(`WHERE ${query.where.map(formatCondition).join('\n  AND ')}`)
  }
  if (query.groupBy.length > 0) lines.push(`GROUP BY ${query.groupBy.join(', ')}`)
  if (query.having.length > 0) {
    lines.push(
      `HAVING ${query.having
        .map(
          (condition) =>
            `${condition.fn.toUpperCase()}(${condition.column === '*' ? '*' : condition.column}) ${
              condition.op
            } ${condition.value}`,
        )
        .join('\n  AND ')}`,
    )
  }
  if (query.orderBy.length > 0) {
    const terms = query.orderBy.map((order) => {
      const label = query.select[order.index] ? selectLabel(query.select[order.index]) : '?'
      return `${label} ${order.direction.toUpperCase()}`
    })
    lines.push(`ORDER BY ${terms.join(', ')}`)
  }
  if (query.limit !== null) lines.push(`LIMIT ${query.limit}`)
  return lines.join('\n')
}

export function queryFeatures(query: SqlQuery): QueryFeature[] {
  const joins = Array.isArray(query.joins) ? query.joins : []
  const where = Array.isArray(query.where) ? query.where : []
  const having = Array.isArray(query.having) ? query.having : []
  const groupBy = Array.isArray(query.groupBy) ? query.groupBy : []
  const select = Array.isArray(query.select) ? query.select : []
  const orderBy = Array.isArray(query.orderBy) ? query.orderBy : []
  const features: QueryFeature[] = []
  if (where.length > 0) features.push('where')
  if (joins.length > 0) features.push('join')
  if (groupBy.length > 0) features.push('groupBy')
  if (having.length > 0) features.push('having')
  if (select.some((item) => item.kind === 'aggregate') || having.length > 0) {
    features.push('aggregate')
  }
  if (orderBy.length > 0) features.push('orderBy')
  if (query.limit !== null) features.push('limit')
  if (where.some((condition) => condition.kind === 'subquery')) features.push('subquery')
  return features
}

export function runQuery(database: Database, query: SqlQuery): QueryRun {
  let sql = '-- запрос не сформирован'
  try {
    sql = formatSql(query)
  } catch {
    // Keep the fallback preview.
  }
  try {
    return {
      ok: true,
      result: executeQuery(database, query),
      sql,
      features: queryFeatures(query),
    }
  } catch (cause) {
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : 'Не удалось выполнить запрос.',
      sql,
    }
  }
}

function normalizeCell(value: Cell): string {
  if (value === null) return 'null'
  if (typeof value === 'number') return `n:${Math.round(value * 1000) / 1000}`
  return `s:${value}`
}

function rowSignature(row: Cell[]): string {
  return JSON.stringify(row.map(normalizeCell))
}

export function compareResults(
  left: QueryResult,
  right: QueryResult,
  ordered: boolean,
): boolean {
  if (left.columns.length !== right.columns.length) return false
  if (left.rows.length !== right.rows.length) return false
  if (ordered) {
    return left.rows.every(
      (row, index) =>
        row.length === right.rows[index]?.length &&
        row.every((cell, cellIndex) => normalizeCell(cell) === normalizeCell(right.rows[index][cellIndex])),
    )
  }
  const leftRows = left.rows.map(rowSignature).sort()
  const rightRows = right.rows.map(rowSignature).sort()
  return leftRows.every((row, index) => row === rightRows[index])
}

export function evaluateCheck(
  database: Database,
  check: DataLevel['checks'][number],
  query: SqlQuery,
): CheckEvaluation {
  const run = runQuery(database, query)
  if (!run.ok) {
    return { ok: false, reason: 'query', message: run.error }
  }

  const missing = check.required.filter((feature) => !run.features.includes(feature))
  if (missing.length > 0) {
    const labels = missing.map((feature) => FEATURE_LABELS[feature]).join(', ')
    return {
      ok: false,
      reason: 'feature',
      message: `Запрос выполняется, но для этой проверки нужны: ${labels}. Результат без этой конструкции не считается доказательством.`,
    }
  }

  const reference = runQuery(database, check.reference)
  if (!reference.ok) {
    return {
      ok: false,
      reason: 'query',
      message: `Эталонная проверка уровня повреждена: ${reference.error}`,
    }
  }

  if (run.result.columns.length !== reference.result.columns.length) {
    return {
      ok: false,
      reason: 'columns',
      message: `В результате ${run.result.columns.length} ${pluralColumns(
        run.result.columns.length,
      )}, а для этой проверки нужно ${reference.result.columns.length}. Проверь SELECT.`,
    }
  }

  const ordered = check.reference.orderBy.length > 0
  if (compareResults(run.result, reference.result, ordered)) {
    return {
      ok: true,
      result: run.result,
      features: run.features,
      message: `Проверка «${check.title}» подтверждена: результат совпал с эталоном.`,
    }
  }

  if (ordered && compareResults(run.result, reference.result, false)) {
    return {
      ok: false,
      reason: 'order',
      message: 'Строки те же, но порядок другой. Для этой проверки важен ORDER BY.',
    }
  }

  return {
    ok: false,
    reason: 'rows',
    message:
      run.result.rowCount === 0
        ? 'Запрос вернул 0 строк. Проверь условия: возможно, фильтр слишком узкий или NULL не совпадает.'
        : 'Строки не совпали с ожидаемыми. Проверь фильтр, JOIN, агрегат и единицы измерения.',
  }
}

function pluralColumns(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'колонка'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'колонки'
  return 'колонок'
}

export function evaluateLevel(
  level: DataLevel,
  submission: LevelSubmission,
): LevelEvaluation {
  const solvedSet = new Set(
    submission.solvedChecks.filter((id) => level.checks.some((check) => check.id === id)),
  )
  const solved = level.checks.filter((check) => solvedSet.has(check.id)).length
  const total = level.checks.length
  const checkPoints = Math.round(45 * (total === 0 ? 0 : solved / total) * 10) / 10

  const evidence = level.report.evidence.find((option) => option.id === submission.evidence)
  const evidenceSupported = Boolean(
    evidence &&
      !evidence.noQuery &&
      evidence.requires.every((id) => solvedSet.has(id)),
  )
  const decisive = Boolean(
    evidenceSupported && evidence && evidence.id === level.report.correct.evidence,
  )
  const evidencePoints = decisive ? 15 : evidenceSupported ? 6 : 0

  const whoOption = level.report.who.find((option) => option.id === submission.who)
  const whoCorrect = Boolean(whoOption && whoOption.id === level.report.correct.who)
  const whatCorrect = submission.what === level.report.correct.what
  const limitationCorrect = submission.limitation === level.report.correct.limitation
  const conclusionCorrect = submission.conclusion === level.report.correct.conclusion
  const falseAccusation = Boolean(whoOption?.falseAccusation)
  const penalty = falseAccusation ? 25 : 0

  const whoPoints = whoCorrect ? 10 : 0
  const whatPoints = whatCorrect ? 10 : 0
  const limitationPoints = limitationCorrect ? 10 : 0
  const conclusionPoints = conclusionCorrect ? 10 : 0

  const breakdown: LevelEvaluation['breakdown'] = {
    checks: checkPoints,
    evidence: evidencePoints,
    who: whoPoints,
    what: whatPoints,
    limitation: limitationPoints,
    conclusion: conclusionPoints,
    penalty: -penalty,
  }

  const rawScore =
    checkPoints + evidencePoints + whoPoints + whatPoints + limitationPoints + conclusionPoints - penalty
  const score = Math.max(0, Math.min(100, Math.round(rawScore)))

  const evidenceRequirement = Boolean(level.requireDecisiveEvidence)
  const passed =
    solved === total &&
    total > 0 &&
    evidenceSupported &&
    whoCorrect &&
    whatCorrect &&
    conclusionCorrect &&
    !falseAccusation &&
    (!evidenceRequirement || decisive)

  const failures: string[] = []
  if (solved < total) {
    failures.push(`Подтверждено ${solved} из ${total} гипотез. Нужны все запросы.`)
  }
  if (!evidenceSupported) {
    failures.push(
      evidence?.noQuery
        ? 'Выбранное доказательство не опирается на запрос. Мнение без запроса не считается доказательством.'
        : 'У выбранного доказательства не хватает подтверждённых проверок.',
    )
  }
  if (evidenceRequirement && evidenceSupported && !decisive) {
    failures.push('Для суда нужна совокупность всех проверок, а не отдельный фрагмент.')
  }
  if (falseAccusation) {
    failures.push('Ложное обвинение не подтверждено данными. Штраф 25 баллов.')
  } else if (!whoCorrect) {
    failures.push('Выбранный участник не следует из доказательств.')
  }
  if (!whatCorrect) failures.push('Вывод о том, что произошло, не совпадает с данными.')
  if (!conclusionCorrect) failures.push('Итоговое решение не опирается на доказательства.')

  const stars: LevelEvaluation['stars'] = passed ? starsForScore(score) : 0

  return {
    levelId: level.id,
    passed,
    score,
    stars,
    checks: { total, solved, points: checkPoints },
    evidence: {
      id: submission.evidence,
      supported: evidenceSupported,
      decisive,
      points: evidencePoints,
    },
    report: {
      whoCorrect,
      whatCorrect,
      limitationCorrect,
      falseAccusation,
      penalty,
    },
    conclusionCorrect,
    breakdown,
    failures,
  }
}

export function starsForScore(score: number): 1 | 2 | 3 {
  if (score >= 95) return 3
  if (score >= 85) return 2
  return 1
}

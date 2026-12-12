import type {
  Cursor,
  EditorState,
  Feature,
  GoalCheck,
  GoalResult,
  Operator,
  RegisterValue,
  ScoredRun,
  VimLevel,
} from './types'

type Range = {
  start: Cursor
  end: Cursor
  linewise: boolean
}

const SPECIAL_KEYS = new Set(['Escape', 'Enter', 'Backspace'])
const MOTION_KEYS = new Set(['h', 'j', 'k', 'l', 'w', 'b', 'e', '0', '$'])

const SCORE_BY_STARS: Record<0 | 1 | 2 | 3, number> = {
  0: 0,
  1: 70,
  2: 85,
  3: 100,
}

function hasFeature(level: VimLevel, feature: Feature): boolean {
  return level.features.includes(feature)
}

function isWordChar(char: string | undefined): boolean {
  if (!char) return false
  return /[0-9A-Za-z_]/.test(char) || /[\u0400-\u04FF]/.test(char)
}

function charClass(char: string | undefined): 'word' | 'space' | 'punct' {
  if (!char || /\s/.test(char)) return 'space'
  return isWordChar(char) ? 'word' : 'punct'
}

function printable(key: string): boolean {
  return key.length === 1 && key >= ' ' && key !== '\u007f'
}

function clampCursor(lines: string[], cursor: Cursor): Cursor {
  const line = Math.max(0, Math.min(cursor.line, Math.max(0, lines.length - 1)))
  const length = lines[line]?.length ?? 0
  return { line, col: Math.max(0, Math.min(cursor.col, Math.max(0, length - 1))) }
}

function firstNonBlank(line: string): number {
  const index = line.search(/\S/)
  return index === -1 ? 0 : index
}

function sameCursor(a: Cursor, b: Cursor): boolean {
  return a.line === b.line && a.col === b.col
}

function compareCursor(a: Cursor, b: Cursor): number {
  if (a.line !== b.line) return a.line - b.line
  return a.col - b.col
}

function pushHistory(state: EditorState): EditorState['history'] {
  const snapshot = { lines: [...state.lines], cursor: { ...state.cursor } }
  return [...state.history, snapshot].slice(-80)
}

function resetTransient(state: EditorState): EditorState {
  return {
    ...state,
    pending: 'none',
    operator: null,
    operatorCount: 1,
    motionCount: 0,
    count: 0,
    textObject: null,
    register: '',
  }
}

function withInvalid(state: EditorState, message: string): EditorState {
  const keptMode = state.mode === 'insert' ? 'insert' : 'normal'
  return {
    ...resetTransient(state),
    mode: keptMode,
    visualAnchor: null,
    command: '',
    commandKind: null,
    notice: message,
    lastAction: 'invalid',
    invalidTick: state.invalidTick + 1,
    mistakes: state.mistakes + 1,
  }
}

function featureHint(feature: Feature): string {
  switch (feature) {
    case 'change':
      return 'Смена слова откроется в главе 2, на уровне 5.'
    case 'visual':
      return 'Визуальное выделение откроется на уровне 6.'
    case 'yank':
      return 'Копирование и вставка откроются на уровне 6.'
    case 'registers':
      return 'Именные регистры откроются на уровне 7.'
    case 'search':
      return 'Поиск откроется на уровне 8.'
    case 'macros':
      return 'Макросы откроются в главе 3, на уровне 9.'
    case 'substitute':
      return 'Подстановка откроется в главе 3, на уровне 10.'
    default:
      return 'Этот приём откроется позже.'
  }
}

function commandFeature(key: string): Feature | null {
  if (key === 'i' || key === 'a' || key === 'A' || key === 'I' || key === 'o' || key === 'O') {
    return 'insert'
  }
  if (key === 'd' || key === 'x') return 'delete'
  if (key === 'c') return 'change'
  if (key === 'y' || key === 'p' || key === 'P') return 'yank'
  if (key === 'v' || key === 'V') return 'visual'
  if (key === '"') return 'registers'
  if (key === '/' || key === 'n' || key === 'N') return 'search'
  if (key === 'q' || key === '@') return 'macros'
  if (key === ':') return 'substitute'
  if (key === 'u') return 'undo'
  return null
}

function denied(state: EditorState, feature: Feature): EditorState {
  return withInvalid(state, featureHint(feature))
}

function stepForward(lines: string[], cursor: Cursor): Cursor {
  const length = lines[cursor.line]?.length ?? 0
  if (cursor.col + 1 < length) return { line: cursor.line, col: cursor.col + 1 }
  if (cursor.line + 1 < lines.length) return { line: cursor.line + 1, col: 0 }
  return { line: cursor.line, col: Math.max(0, length - 1) }
}

function stepBack(lines: string[], cursor: Cursor): Cursor {
  if (cursor.col > 0) return { line: cursor.line, col: cursor.col - 1 }
  if (cursor.line > 0) {
    const line = cursor.line - 1
    return { line, col: Math.max(0, (lines[line]?.length ?? 0) - 1) }
  }
  return { ...cursor }
}

function wordForward(lines: string[], cursor: Cursor): Cursor {
  let line = cursor.line
  let col = cursor.col
  const length = lines[line]?.length ?? 0

  if (col >= length) {
    if (line + 1 >= lines.length) return { line, col: Math.max(0, length - 1) }
    line += 1
    col = 0
  } else {
    const cls = charClass(lines[line][col])
    if (cls !== 'space') {
      while (col < length && charClass(lines[line][col]) === cls) col += 1
    }
  }

  for (;;) {
    const text = lines[line] ?? ''
    if (col >= text.length) {
      if (line + 1 >= lines.length) return { line, col: Math.max(0, text.length - 1) }
      line += 1
      col = 0
      continue
    }
    if (charClass(text[col]) !== 'space') break
    col += 1
  }

  return { line, col }
}

function wordBackward(lines: string[], cursor: Cursor): Cursor {
  let current = { ...cursor }
  let previous = stepBack(lines, current)
  if (sameCursor(previous, current)) return current

  while (charClass(lines[previous.line]?.[previous.col]) === 'space') {
    current = previous
    previous = stepBack(lines, current)
    if (sameCursor(previous, current)) return current
  }

  current = previous
  const cls = charClass(lines[current.line]?.[current.col])
  for (;;) {
    const candidate = stepBack(lines, current)
    if (sameCursor(candidate, current)) break
    if (charClass(lines[candidate.line]?.[candidate.col]) !== cls) break
    current = candidate
  }
  return current
}

function wordEnd(lines: string[], cursor: Cursor): Cursor {
  let current = stepForward(lines, cursor)
  while (charClass(lines[current.line]?.[current.col]) === 'space') {
    const candidate = stepForward(lines, current)
    if (sameCursor(candidate, current)) return current
    current = candidate
  }
  const cls = charClass(lines[current.line]?.[current.col])
  for (;;) {
    const line = lines[current.line] ?? ''
    if (current.col + 1 >= line.length) break
    if (charClass(line[current.col + 1]) !== cls) break
    current = { line: current.line, col: current.col + 1 }
  }
  return current
}

function moveByWord(lines: string[], cursor: Cursor, motion: 'w' | 'b' | 'e', count: number): Cursor {
  let current = { ...cursor }
  for (let step = 0; step < count; step += 1) {
    const next =
      motion === 'w'
        ? wordForward(lines, current)
        : motion === 'b'
          ? wordBackward(lines, current)
          : wordEnd(lines, current)
    if (sameCursor(next, current) && step > 0) return current
    current = next
  }
  return current
}

function moveCursor(
  state: EditorState,
  key: string,
  count: number,
): { cursor: Cursor; moved: boolean } {
  const { lines } = state
  const cursor = state.cursor
  const length = lines[cursor.line]?.length ?? 0
  let next = { ...cursor }

  if (key === 'h') next = { line: cursor.line, col: Math.max(0, cursor.col - count) }
  else if (key === 'l') {
    next = { line: cursor.line, col: Math.min(Math.max(0, length - 1), cursor.col + count) }
  } else if (key === 'j') next = clampCursor(lines, { line: cursor.line + count, col: cursor.col })
  else if (key === 'k') next = clampCursor(lines, { line: cursor.line - count, col: cursor.col })
  else if (key === 'w' || key === 'b' || key === 'e') next = moveByWord(lines, cursor, key, count)
  else if (key === '0') next = { line: cursor.line, col: 0 }
  else if (key === '$') next = { line: cursor.line, col: Math.max(0, length - 1) }
  else if (key === 'G') {
    const line = count > 1 ? Math.min(lines.length - 1, count - 1) : lines.length - 1
    next = { line, col: firstNonBlank(lines[line] ?? '') }
  } else if (key === 'gg') {
    const line = count > 1 ? Math.min(lines.length - 1, count - 1) : 0
    next = { line, col: firstNonBlank(lines[line] ?? '') }
  }

  return { cursor: next, moved: !sameCursor(next, cursor) }
}

function move(state: EditorState, key: string, count: number): EditorState {
  const result = moveCursor(state, key, Math.max(1, count))
  if (!result.moved) {
    return {
      ...state,
      notice: 'Дальше некуда.',
      moveTick: state.moveTick + 1,
      lastAction: 'move',
      count: 0,
      pending: 'none',
    }
  }
  return {
    ...state,
    cursor: result.cursor,
    notice: '',
    count: 0,
    moveTick: state.moveTick + 1,
    lastAction: 'move',
  }
}

function storeRegister(
  state: EditorState,
  text: string,
  linewise: boolean,
  isYank: boolean,
): Record<string, RegisterValue> {
  const value: RegisterValue = { text, linewise }
  const registers: Record<string, RegisterValue> = { ...state.registers }
  if (state.register) registers[state.register] = value
  registers[''] = value
  if (isYank) registers['0'] = value
  return registers
}

function extractRange(lines: string[], range: Range): string {
  if (range.linewise) {
    return lines.slice(range.start.line, range.end.line + 1).join('\n')
  }
  if (range.start.line === range.end.line) {
    return (lines[range.start.line] ?? '').slice(range.start.col, range.end.col)
  }
  const head = (lines[range.start.line] ?? '').slice(range.start.col)
  const tail = (lines[range.end.line] ?? '').slice(0, range.end.col)
  const middle = lines.slice(range.start.line + 1, range.end.line)
  return [head, ...middle, tail].join('\n')
}

function rangeIsEmpty(range: Range): boolean {
  if (range.linewise) return range.end.line < range.start.line
  if (range.start.line === range.end.line) return range.end.col <= range.start.col
  return false
}

function applyOperatorRange(state: EditorState, range: Range, op: Operator): EditorState {
  if (rangeIsEmpty(range)) {
    return withInvalid(state, 'Пустой диапазон: движение не сдвинуло курсор.')
  }

  const text = extractRange(state.lines, range)
  if (op === 'y') {
    const registers = storeRegister(state, text, range.linewise, true)
    return {
      ...resetTransient(state),
      registers,
      cursor: { ...range.start },
      mode: 'normal',
      visualAnchor: null,
      notice: `Скопировано в регистр${state.register ? ` ${state.register}` : ''}.`,
      lastAction: 'yank',
    }
  }

  const history = pushHistory(state)
  const registers = storeRegister(state, text, range.linewise, false)

  if (range.linewise) {
    const lines = [...state.lines]
    lines.splice(range.start.line, range.end.line - range.start.line + 1)
    if (op === 'c') {
      lines.splice(range.start.line, 0, '')
      return {
        ...resetTransient(state),
        lines,
        cursor: { line: range.start.line, col: 0 },
        registers,
        history,
        mode: 'insert',
        visualAnchor: null,
        notice: 'INSERT · Esc — назад',
        lastAction: 'mode',
      }
    }
    if (lines.length === 0) lines.push('')
    const cursor = clampCursor(lines, { line: Math.min(range.start.line, lines.length - 1), col: 0 })
    return {
      ...resetTransient(state),
      lines,
      cursor,
      registers,
      history,
      mode: 'normal',
      visualAnchor: null,
      notice: `Удалено строк: ${range.end.line - range.start.line + 1}.`,
      lastAction: 'edit',
      editTick: state.editTick + 1,
    }
  }

  const startLine = range.start.line
  const endLine = range.end.line
  const prefix = (state.lines[startLine] ?? '').slice(0, range.start.col)
  const suffix = (state.lines[endLine] ?? '').slice(range.end.col)
  const lines = [...state.lines]
  lines.splice(startLine, endLine - startLine + 1, prefix + suffix)
  if (lines.length === 0) lines.push('')

  if (op === 'c') {
    return {
      ...resetTransient(state),
      lines,
      cursor: { line: Math.min(startLine, lines.length - 1), col: prefix.length },
      registers,
      history,
      mode: 'insert',
      visualAnchor: null,
      notice: 'INSERT · Esc — назад',
      lastAction: 'mode',
    }
  }

  return {
    ...resetTransient(state),
    lines,
    cursor: clampCursor(lines, { line: Math.min(startLine, lines.length - 1), col: range.start.col }),
    registers,
    history,
    mode: 'normal',
    visualAnchor: null,
    notice: 'Удалено.',
    lastAction: 'edit',
    editTick: state.editTick + 1,
  }
}

function motionRange(state: EditorState, key: string, count: number): Range | null {
  const { lines, cursor } = state
  const length = lines[cursor.line]?.length ?? 0

  if (key === 'h') {
    if (cursor.col === 0) return null
    return {
      start: { line: cursor.line, col: Math.max(0, cursor.col - count) },
      end: { line: cursor.line, col: cursor.col },
      linewise: false,
    }
  }
  if (key === 'l') {
    if (cursor.col >= Math.max(0, length - 1)) {
      return cursor.col >= length
        ? null
        : { start: { ...cursor }, end: { line: cursor.line, col: length }, linewise: false }
    }
    return {
      start: { ...cursor },
      end: { line: cursor.line, col: Math.min(length, cursor.col + count) },
      linewise: false,
    }
  }
  if (key === '0') {
    if (cursor.col === 0) return null
    return {
      start: { line: cursor.line, col: 0 },
      end: { ...cursor },
      linewise: false,
    }
  }
  if (key === '$') {
    if (cursor.col >= length) return null
    return {
      start: { ...cursor },
      end: { line: cursor.line, col: length },
      linewise: false,
    }
  }
  if (key === 'w' || key === 'b' || key === 'e') {
    if (key === 'w' && state.operator === 'c') {
      let end = { ...cursor }
      if (charClass(lines[end.line]?.[end.col]) === 'space') {
        end = wordForward(lines, end)
      }
      const final = wordEnd(lines, end)
      return {
        start: { ...cursor },
        end: { line: final.line, col: final.col + 1 },
        linewise: false,
      }
    }
    const target = moveByWord(lines, cursor, key, count)
    if (sameCursor(target, cursor)) return null
    if (key === 'e') {
      return {
        start: { ...cursor },
        end: { line: target.line, col: target.col + 1 },
        linewise: false,
      }
    }
    if (key === 'b') {
      return { start: target, end: { ...cursor }, linewise: false }
    }
    if (target.line > cursor.line) {
      return {
        start: { ...cursor },
        end: { line: cursor.line, col: length },
        linewise: false,
      }
    }
    return { start: { ...cursor }, end: target, linewise: false }
  }
  if (key === 'j' || key === 'k') {
    const targetLine =
      key === 'j'
        ? Math.min(lines.length - 1, cursor.line + count)
        : Math.max(0, cursor.line - count)
    if (targetLine === cursor.line) return null
    return {
      start: { line: Math.min(cursor.line, targetLine), col: 0 },
      end: { line: Math.max(cursor.line, targetLine), col: 0 },
      linewise: true,
    }
  }
  if (key === 'G') {
    const targetLine = count > 1 ? Math.min(lines.length - 1, count - 1) : lines.length - 1
    if (targetLine === cursor.line) {
      if (lines.length === 1) {
        return { start: { line: 0, col: 0 }, end: { line: 0, col: 0 }, linewise: true }
      }
      return null
    }
    return {
      start: { line: Math.min(cursor.line, targetLine), col: 0 },
      end: { line: Math.max(cursor.line, targetLine), col: 0 },
      linewise: true,
    }
  }
  return null
}

function applyLinewiseCount(state: EditorState, op: Operator): EditorState {
  const count = state.operatorCount * Math.max(1, state.motionCount)
  const start = state.cursor.line
  const end = Math.min(state.lines.length - 1, start + count - 1)
  return applyOperatorRange(
    state,
    { start: { line: start, col: 0 }, end: { line: end, col: 0 }, linewise: true },
    op,
  )
}

function enterInsert(state: EditorState, key: 'i' | 'a' | 'A' | 'I' | 'o' | 'O'): EditorState {
  const lines = [...state.lines]
  let cursor = { ...state.cursor }
  const line = lines[cursor.line] ?? ''
  const history = pushHistory(state)

  if (key === 'a') {
    cursor = { line: cursor.line, col: Math.min(line.length, cursor.col + 1) }
  } else if (key === 'A') {
    cursor = { line: cursor.line, col: line.length }
  } else if (key === 'I') {
    cursor = { line: cursor.line, col: firstNonBlank(line) }
  } else if (key === 'o') {
    lines.splice(cursor.line + 1, 0, '')
    cursor = { line: cursor.line + 1, col: 0 }
  } else if (key === 'O') {
    lines.splice(cursor.line, 0, '')
    cursor = { line: cursor.line, col: 0 }
  }

  return {
    ...resetTransient(state),
    lines,
    cursor,
    history,
    mode: 'insert',
    visualAnchor: null,
    notice: 'INSERT · Esc — назад',
    lastAction: 'mode',
  }
}

function insertText(state: EditorState, text: string): EditorState {
  const lines = [...state.lines]
  const line = lines[state.cursor.line] ?? ''
  const before = line.slice(0, state.cursor.col)
  const after = line.slice(state.cursor.col)
  lines[state.cursor.line] = before + text + after
  return {
    ...state,
    lines,
    cursor: { line: state.cursor.line, col: state.cursor.col + text.length },
    notice: '',
    lastAction: 'edit',
    editTick: state.editTick + 1,
  }
}

function insertKey(state: EditorState, key: string): EditorState {
  if (key === 'Escape') {
    return {
      ...resetTransient(state),
      mode: 'normal',
      cursor: {
        line: state.cursor.line,
        col: Math.max(0, state.cursor.col - 1),
      },
      notice: 'NORMAL',
      lastAction: 'mode',
    }
  }

  if (key === 'Enter') {
    const lines = [...state.lines]
    const line = lines[state.cursor.line] ?? ''
    const before = line.slice(0, state.cursor.col)
    const after = line.slice(state.cursor.col)
    lines[state.cursor.line] = before
    lines.splice(state.cursor.line + 1, 0, after)
    return {
      ...state,
      lines,
      cursor: { line: state.cursor.line + 1, col: 0 },
      notice: '',
      lastAction: 'edit',
      editTick: state.editTick + 1,
    }
  }

  if (key === 'Backspace') {
    if (state.cursor.col > 0) {
      const lines = [...state.lines]
      const line = lines[state.cursor.line] ?? ''
      lines[state.cursor.line] = line.slice(0, state.cursor.col - 1) + line.slice(state.cursor.col)
      return {
        ...state,
        lines,
        cursor: { line: state.cursor.line, col: state.cursor.col - 1 },
        notice: '',
        lastAction: 'edit',
        editTick: state.editTick + 1,
      }
    }
    if (state.cursor.line > 0) {
      const lines = [...state.lines]
      const previous = lines[state.cursor.line - 1] ?? ''
      const current = lines[state.cursor.line] ?? ''
      lines.splice(state.cursor.line - 1, 2, previous + current)
      return {
        ...state,
        lines,
        cursor: { line: state.cursor.line - 1, col: previous.length },
        notice: '',
        lastAction: 'edit',
        editTick: state.editTick + 1,
      }
    }
    return { ...state, notice: 'В начале файла.', lastAction: 'move' }
  }

  if (printable(key)) return insertText(state, key)
  return withInvalid(state, 'Эта клавиша в INSERT не печатается.')
}

function deleteChar(state: EditorState): EditorState {
  const count = Math.max(1, state.count)
  const line = state.lines[state.cursor.line] ?? ''
  if (line.length === 0 || state.cursor.col >= line.length) {
    return withInvalid(state, 'Под курсором нет символа.')
  }
  const end = Math.min(line.length, state.cursor.col + count)
  const removed = line.slice(state.cursor.col, end)
  const registers = storeRegister(state, removed, false, false)
  const lines = [...state.lines]
  lines[state.cursor.line] = line.slice(0, state.cursor.col) + line.slice(end)
  const cursor = clampCursor(lines, state.cursor)
  return {
    ...resetTransient(state),
    lines,
    cursor,
    registers,
    history: pushHistory(state),
    mode: 'normal',
    visualAnchor: null,
    notice: `Удалено: ${removed.length} симв.`,
    lastAction: 'edit',
    editTick: state.editTick + 1,
  }
}

function paste(state: EditorState, before: boolean): EditorState {
  const name = state.register || ''
  const register = state.registers[name]
  if (!register || register.text.length === 0) {
    return withInvalid(state, 'Регистр пуст — сначала скопируй или удали текст.')
  }

  const count = Math.max(1, state.count)
  const history = pushHistory(state)
  const lines = [...state.lines]

  if (register.linewise) {
    const block = register.text.split('\n')
    const repeated: string[] = []
    for (let index = 0; index < count; index += 1) repeated.push(...block)
    const index = before ? state.cursor.line : state.cursor.line + 1
    lines.splice(index, 0, ...repeated)
    return {
      ...resetTransient(state),
      lines,
      cursor: { line: index, col: firstNonBlank(lines[index] ?? '') },
      history,
      mode: 'normal',
      visualAnchor: null,
      notice: `Вставлено строк: ${repeated.length}.`,
      lastAction: 'edit',
      editTick: state.editTick + 1,
    }
  }

  const line = lines[state.cursor.line] ?? ''
  const insertCol = before
    ? state.cursor.col
    : Math.min(line.length, line.length === 0 ? 0 : state.cursor.col + 1)
  const text = register.text.repeat(count)
  const merged = line.slice(0, insertCol) + text + line.slice(insertCol)
  const pieces = merged.split('\n')
  lines.splice(state.cursor.line, 1, ...pieces)
  return {
    ...resetTransient(state),
    lines,
    cursor: { line: state.cursor.line, col: insertCol },
    history,
    mode: 'normal',
    visualAnchor: null,
    notice: 'Вставлено из регистра.',
    lastAction: 'edit',
    editTick: state.editTick + 1,
  }
}

function undo(state: EditorState): EditorState {
  const count = Math.max(1, state.count)
  let history = state.history
  let snapshot = history[history.length - 1]
  if (!snapshot) return withInvalid(state, 'Нечего отменять.')
  for (let step = 1; step < count && history.length > 0; step += 1) {
    history = history.slice(0, -1)
    snapshot = history[history.length - 1]
  }
  if (!snapshot) return withInvalid(state, 'Нечего отменять.')
  const lines = [...snapshot.lines]
  return {
    ...resetTransient(state),
    lines,
    cursor: clampCursor(lines, snapshot.cursor),
    history: history.slice(0, -1),
    mode: 'normal',
    visualAnchor: null,
    notice: 'Отменено.',
    lastAction: 'undo',
    editTick: state.editTick + 1,
  }
}

function startVisual(state: EditorState, linewise: boolean): EditorState {
  return {
    ...resetTransient(state),
    mode: linewise ? 'visual-line' : 'visual',
    visualAnchor: { ...state.cursor },
    notice: linewise ? 'V-LINE · d / y / Esc' : 'VISUAL · d / y / Esc',
    lastAction: 'mode',
  }
}

function visualRange(state: EditorState): Range | null {
  if (!state.visualAnchor) return null
  const anchor = state.visualAnchor
  const cursor = state.cursor
  if (state.mode === 'visual-line') {
    return {
      start: { line: Math.min(anchor.line, cursor.line), col: 0 },
      end: { line: Math.max(anchor.line, cursor.line), col: 0 },
      linewise: true,
    }
  }
  const [start, end] = compareCursor(anchor, cursor) <= 0 ? [anchor, cursor] : [cursor, anchor]
  const lineLength = state.lines[end.line]?.length ?? 0
  return {
    start: { ...start },
    end: { line: end.line, col: Math.min(lineLength, end.col + 1) },
    linewise: false,
  }
}

function visualKey(level: VimLevel, state: EditorState, key: string): EditorState {
  if (key === 'Escape') {
    return {
      ...resetTransient(state),
      mode: 'normal',
      visualAnchor: null,
      notice: 'NORMAL',
      lastAction: 'mode',
    }
  }
  if (key === 'v') {
    if (state.mode === 'visual-line') {
      return { ...state, mode: 'visual', notice: 'VISUAL · d / y / Esc', lastAction: 'mode' }
    }
    return {
      ...resetTransient(state),
      mode: 'normal',
      visualAnchor: null,
      notice: 'NORMAL',
      lastAction: 'mode',
    }
  }
  if (key === 'V') {
    return { ...state, mode: 'visual-line', notice: 'V-LINE · d / y / Esc', lastAction: 'mode' }
  }
  if (key >= '1' && key <= '9') {
    return { ...state, count: Math.min(999, state.count * 10 + Number(key)) }
  }
  if (key === '0' && state.count > 0) {
    return { ...state, count: Math.min(999, state.count * 10) }
  }
  if (MOTION_KEYS.has(key)) {
    return move(state, key, state.count || 1)
  }
  if (key === 'd' || key === 'x' || key === 'y' || key === 'c') {
    const op: Operator = key === 'x' ? 'd' : (key as Operator)
    const feature: Feature = op === 'y' ? 'yank' : op === 'c' ? 'change' : 'delete'
    if (!hasFeature(level, feature)) return denied(state, feature)
    const range = visualRange(state)
    if (!range) return withInvalid(state, 'Выделение потеряно. Нажми Esc и начни заново.')
    return applyOperatorRange(state, range, op)
  }
  return withInvalid(state, `В VISUAL клавиша «${displayKey(key)}» не поддерживается.`)
}

function findMatches(lines: string[], pattern: string): Cursor[] {
  if (!pattern) return []
  const matches: Cursor[] = []
  lines.forEach((line, lineIndex) => {
    let index = line.indexOf(pattern)
    while (index !== -1) {
      matches.push({ line: lineIndex, col: index })
      index = line.indexOf(pattern, index + Math.max(1, pattern.length))
    }
  })
  return matches
}

function searchNext(lines: string[], pattern: string, from: Cursor, direction: 1 | -1): Cursor | null {
  const matches = findMatches(lines, pattern)
  if (matches.length === 0) return null
  if (direction === 1) {
    const next = matches.find((match) => compareCursor(match, from) > 0)
    return next ?? matches[0]
  }
  const reverse = [...matches].reverse()
  return reverse.find((match) => compareCursor(match, from) < 0) ?? reverse[0]
}

function executeSearch(state: EditorState, pattern: string): EditorState {
  if (!pattern) {
    return { ...state, notice: 'Пустой поиск.', lastAction: 'command' }
  }
  const match = searchNext(state.lines, pattern, state.cursor, 1)
  if (!match) {
    return withInvalid(state, `«${pattern}» не найдено.`)
  }
  return {
    ...state,
    cursor: match,
    lastSearch: pattern,
    searched: true,
    mode: 'normal',
    command: '',
    commandKind: null,
    notice: `Найдено «${pattern}».`,
    lastAction: 'command',
    moveTick: state.moveTick + 1,
  }
}

type Substitute = {
  whole: boolean
  from: string
  to: string
  global: boolean
}

function parseSubstitute(command: string): Substitute | null {
  let rest = ''
  let whole = false
  if (command.startsWith('%s/')) {
    whole = true
    rest = command.slice(3)
  } else if (command.startsWith('s/')) {
    rest = command.slice(2)
  } else {
    return null
  }
  const parts = rest.split('/')
  if (parts.length < 2) return null
  const flags = parts[2] ?? ''
  return {
    whole,
    from: parts[0],
    to: parts[1],
    global: flags.includes('g'),
  }
}

function substituteLine(
  line: string,
  from: string,
  to: string,
  global: boolean,
): { line: string; count: number } {
  if (!from) return { line, count: 0 }
  if (global) {
    const parts = line.split(from)
    return { line: parts.join(to), count: parts.length - 1 }
  }
  const index = line.indexOf(from)
  if (index === -1) return { line, count: 0 }
  return {
    line: line.slice(0, index) + to + line.slice(index + from.length),
    count: 1,
  }
}

function executeEx(state: EditorState, command: string): EditorState {
  const base: EditorState = {
    ...state,
    mode: 'normal',
    command: '',
    commandKind: null,
    pending: 'none',
    operator: null,
    count: 0,
    operatorCount: 1,
    motionCount: 0,
    textObject: null,
    visualAnchor: null,
  }

  if (!command) {
    return { ...base, notice: 'NORMAL', lastAction: 'command' }
  }
  if (command === 'w') {
    return {
      ...base,
      notice: 'Буфер уже сохранён. Цель — совпадение с эталоном.',
      lastAction: 'command',
    }
  }
  if (command === 'q') {
    return { ...base, notice: 'Выход не нужен: собери эталон.', lastAction: 'command' }
  }

  const substitute = parseSubstitute(command)
  if (!substitute) {
    return withInvalid(base, `Команда :${command} не поддерживается.`)
  }
  if (!substitute.from) {
    return withInvalid(base, 'В подстановке пустой шаблон.')
  }

  let replacements = 0
  const lines = state.lines.map((line, lineIndex) => {
    if (!substitute.whole && lineIndex !== state.cursor.line) return line
    const result = substituteLine(line, substitute.from, substitute.to, substitute.global)
    replacements += result.count
    return result.line
  })

  if (replacements === 0) {
    return {
      ...base,
      notice: `Нет совпадений: «${substitute.from}».`,
      lastAction: 'command',
    }
  }

  return {
    ...base,
    lines,
    history: pushHistory(state),
    cursor: clampCursor(lines, state.cursor),
    notice: `Заменено вхождений: ${replacements}.`,
    lastAction: 'command',
    editTick: state.editTick + 1,
  }
}

function executeCommand(state: EditorState): EditorState {
  if (state.commandKind === '/') {
    return executeSearch(
      {
        ...state,
        mode: 'normal',
        commandKind: null,
        command: '',
        pending: 'none',
      },
      state.command,
    )
  }
  return executeEx(state, state.command)
}

function commandKey(state: EditorState, key: string): EditorState {
  if (key === 'Escape') {
    return {
      ...resetTransient(state),
      mode: 'normal',
      command: '',
      commandKind: null,
      notice: 'NORMAL',
      lastAction: 'mode',
    }
  }
  if (key === 'Backspace') {
    if (state.command.length === 0) {
      return {
        ...resetTransient(state),
        mode: 'normal',
        command: '',
        commandKind: null,
        notice: 'NORMAL',
        lastAction: 'mode',
      }
    }
    return {
      ...state,
      command: state.command.slice(0, -1),
      lastAction: 'command',
      notice: '',
    }
  }
  if (printable(key)) {
    return {
      ...state,
      command: state.command + key,
      lastAction: 'command',
      notice: '',
    }
  }
  return withInvalid(state, 'В командной строке только текст и Esc.')
}

function nextSearchMatch(state: EditorState, direction: 1 | -1): EditorState {
  if (!state.lastSearch) return withInvalid(state, 'Сначала выполни поиск через /.')
  let cursor = state.cursor
  const count = Math.max(1, state.count)
  for (let step = 0; step < count; step += 1) {
    const match = searchNext(state.lines, state.lastSearch, cursor, direction)
    if (!match) return withInvalid(state, `«${state.lastSearch}» не найдено.`)
    cursor = match
  }
  return {
    ...resetTransient(state),
    cursor,
    searched: true,
    notice: `«${state.lastSearch}» · ${direction === 1 ? 'вперёд' : 'назад'}`,
    lastAction: 'command',
    moveTick: state.moveTick + 1,
  }
}

function macroKey(state: EditorState, key: string): EditorState {
  if (/^[a-z]$/.test(key)) {
    return {
      ...state,
      recording: key,
      recordBuffer: [],
      pending: 'none',
      notice: `Запись макроса @${key}…`,
      lastAction: 'macro',
    }
  }
  return withInvalid(state, 'Макрос пишется в регистр a–z.')
}

function playMacro(level: VimLevel, state: EditorState, name: string): EditorState {
  if (state.replayDepth >= 4) {
    return withInvalid(state, 'Слишком глубокая вложенность макроса.')
  }
  const keys = state.macros[name]
  if (!keys || keys.length === 0) {
    return withInvalid(state, `Макрос @${name} ещё не записан.`)
  }
  const count = Math.max(1, state.count)
  const depth = state.replayDepth
  let next: EditorState = {
    ...resetTransient(state),
    notice: `@${name}${count > 1 ? ` × ${count}` : ''}`,
    lastAction: 'macro',
  }
  for (let repeat = 0; repeat < count; repeat += 1) {
    for (const key of keys) {
      next = routeKey(level, { ...next, replayDepth: depth + 1 }, key)
    }
  }
  return {
    ...next,
    replayDepth: depth,
    steps: state.steps,
    notice: `Макрос @${name}${count > 1 ? ` × ${count}` : ''} выполнен.`,
    lastAction: 'macro',
  }
}

function normalKey(level: VimLevel, state: EditorState, key: string): EditorState {
  if (state.pending === 'register') {
    if (/^[a-z0-9"]$/.test(key)) {
      return {
        ...state,
        register: key === '"' ? '' : key,
        pending: 'none',
        notice: key === '"' ? 'Безымянный регистр.' : `Регистр ${key} выбран.`,
        lastAction: 'mode',
      }
    }
    return withInvalid(state, 'Регистр — это a–z, 0 или ".')
  }

  if (state.pending === 'operator' && state.operator) {
    const op = state.operator
    if (key === 'Escape') {
      return {
        ...resetTransient(state),
        notice: 'Оператор отменён.',
        lastAction: 'mode',
      }
    }
    if (key >= '1' && key <= '9') {
      return {
        ...state,
        motionCount: Math.min(999, state.motionCount * 10 + Number(key)),
      }
    }
    if (key === op) return applyLinewiseCount(state, op)
    if (key === 'i' || key === 'a') {
      return {
        ...state,
        pending: 'text-object',
        textObject: key === 'i' ? 'inner' : 'around',
        notice: `${op}${key} · жду объект (w)`,
        lastAction: 'mode',
      }
    }
    if (MOTION_KEYS.has(key) || key === 'G') {
      const count = Math.max(1, state.motionCount)
      const range = motionRange(state, key, count)
      if (!range) return withInvalid(state, 'Движение не дало диапазона.')
      return applyOperatorRange(state, range, op)
    }
    return withInvalid(state, `После «${op}» нужен объект или движение.`)
  }

  if (state.pending === 'text-object') {
    if (key === 'w') {
      const line = state.lines[state.cursor.line] ?? ''
      let start = state.cursor.col
      let end = state.cursor.col
      if (isWordChar(line[start])) {
        while (start > 0 && isWordChar(line[start - 1])) start -= 1
        while (end < line.length && isWordChar(line[end])) end += 1
      } else if (line[start] && !/\s/.test(line[start])) {
        const cls = line[start]
        while (start > 0 && line[start - 1] === cls) start -= 1
        while (end < line.length && line[end] === cls) end += 1
      }
      if (state.textObject === 'around') {
        while (end < line.length && /\s/.test(line[end])) end += 1
        if (end === state.cursor.col) {
          while (start > 0 && /\s/.test(line[start - 1])) start -= 1
        }
      }
      if (end <= start) {
        return withInvalid(state, 'Под курсором нет слова.')
      }
      const range: Range = {
        start: { line: state.cursor.line, col: start },
        end: { line: state.cursor.line, col: end },
        linewise: false,
      }
      if (!state.operator) return withInvalid(state, 'Оператор потерян.')
      return applyOperatorRange(state, range, state.operator)
    }
    return withInvalid(state, 'Текстовый объект: поддерживается только `w`.')
  }

  if (state.pending === 'g') {
    if (key === 'g') {
      return move({ ...state, pending: 'none' }, 'gg', state.count)
    }
    return withInvalid(state, 'После `g` нужен второй `g`.')
  }

  if (state.pending === 'macro-record') {
    if (state.recording !== null) {
      return {
        ...state,
        pending: 'none',
        notice: 'Макрос уже пишется. Нажми q, чтобы остановить.',
        lastAction: 'macro',
      }
    }
    return macroKey({ ...state, pending: 'none' }, key)
  }

  if (state.pending === 'macro-play') {
    if (!/^[a-z]$/.test(key)) {
      return withInvalid(state, 'Макрос вызывается через @a–@z.')
    }
    return playMacro(level, { ...state, pending: 'none' }, key)
  }

  if (key === 'Escape') {
    return {
      ...resetTransient(state),
      mode: 'normal',
      visualAnchor: null,
      notice: 'NORMAL',
      lastAction: 'mode',
    }
  }

  if (state.recording !== null && key === 'q') {
    const name = state.recording
    const macros = { ...state.macros, [name]: [...state.recordBuffer] }
    return {
      ...state,
      macros,
      recording: null,
      recordBuffer: [],
      pending: 'none',
      notice: `Макрос @${name} записан · ${macros[name].length} клавиш.`,
      lastAction: 'macro',
    }
  }

  const feature = commandFeature(key)
  if (feature && !hasFeature(level, feature)) {
    return denied(state, feature)
  }

  if (key >= '1' && key <= '9') {
    return { ...state, count: Math.min(999, state.count * 10 + Number(key)) }
  }
  if (key === '0') {
    if (state.count > 0) {
      return { ...state, count: Math.min(999, state.count * 10) }
    }
    return move(state, '0', 1)
  }

  if (MOTION_KEYS.has(key)) return move(state, key, state.count || 1)
  if (key === 'G') return move(state, 'G', state.count)
  if (key === 'g') {
    return {
      ...state,
      pending: 'g',
      notice: 'g · жду второй g',
      lastAction: 'mode',
    }
  }

  if (key === 'i' || key === 'a' || key === 'A' || key === 'I' || key === 'o' || key === 'O') {
    return enterInsert(state, key)
  }
  if (key === 'x') return deleteChar(state)
  if (key === 'p') return paste(state, false)
  if (key === 'P') return paste(state, true)
  if (key === 'u') return undo(state)
  if (key === 'v') return startVisual(state, false)
  if (key === 'V') return startVisual(state, true)
  if (key === 'd' || key === 'c' || key === 'y') {
    return {
      ...state,
      pending: 'operator',
      operator: key,
      operatorCount: state.count || 1,
      motionCount: 0,
      count: 0,
      notice: `${key} · жду движение (${key}${key} — строка)`,
      lastAction: 'mode',
    }
  }
  if (key === '"') {
    return {
      ...state,
      pending: 'register',
      notice: 'Регистр: a–z, 0 или "',
      lastAction: 'mode',
    }
  }
  if (key === '/') {
    return {
      ...state,
      mode: 'command',
      commandKind: '/',
      command: '',
      pending: 'none',
      notice: '/ · ищи и Enter',
      lastAction: 'mode',
    }
  }
  if (key === 'n' || key === 'N') {
    return nextSearchMatch(state, key === 'n' ? 1 : -1)
  }
  if (key === 'q') {
    return {
      ...state,
      pending: 'macro-record',
      notice: 'q · выбери регистр a–z для записи',
      lastAction: 'mode',
    }
  }
  if (key === '@') {
    return {
      ...state,
      pending: 'macro-play',
      notice: '@ · выбери регистр макроса',
      lastAction: 'mode',
    }
  }
  if (key === ':') {
    return {
      ...state,
      mode: 'command',
      commandKind: ':',
      command: '',
      pending: 'none',
      notice: ': · подстановка, Enter — выполнить',
      lastAction: 'mode',
    }
  }
  if (!SPECIAL_KEYS.has(key)) {
    return withInvalid(state, `Клавиша «${displayKey(key)}» здесь не работает.`)
  }
  return withInvalid(state, 'Сначала нажми i, чтобы печатать.')
}

function routeKey(level: VimLevel, state: EditorState, key: string): EditorState {
  if (state.mode === 'insert') return insertKey(state, key)
  if (state.mode === 'command') {
    if (key === 'Enter') return executeCommand(state)
    return commandKey(state, key)
  }
  if (state.mode === 'visual' || state.mode === 'visual-line') {
    return visualKey(level, state, key)
  }
  return normalKey(level, state, key)
}

export function createEditor(level: VimLevel): EditorState {
  const lines = [...level.initial]
  return {
    lines,
    cursor: clampCursor(lines, level.cursor),
    mode: 'normal',
    visualAnchor: null,
    pending: 'none',
    operator: null,
    operatorCount: 1,
    motionCount: 0,
    count: 0,
    register: '',
    command: '',
    commandKind: null,
    lastSearch: '',
    searched: false,
    textObject: null,
    registers: {},
    macros: {},
    recording: null,
    recordBuffer: [],
    history: [],
    steps: 0,
    mistakes: 0,
    notice: 'NORMAL · клавиши — твой язык',
    lastAction: 'none',
    invalidTick: 0,
    editTick: 0,
    moveTick: 0,
    replayDepth: 0,
  }
}

export function applyKey(level: VimLevel, state: EditorState, key: string): EditorState {
  const stepped: EditorState = { ...state, steps: state.steps + 1 }
  const recording =
    state.recording !== null && !(state.mode === 'normal' && key === 'q')
      ? { ...stepped, recordBuffer: [...state.recordBuffer, key] }
      : stepped
  return routeKey(level, recording, key)
}

export function applyKeys(level: VimLevel, state: EditorState, keys: string[]): EditorState {
  return keys.reduce((current, key) => applyKey(level, current, key), state)
}

export function checkGoal(level: VimLevel, state: EditorState, goal: GoalCheck): boolean {
  switch (goal.kind) {
    case 'target':
      return (
        state.lines.length === level.target.length &&
        state.lines.every((line, index) => line === level.target[index])
      )
    case 'absent':
      return !state.lines.some((line) => line.includes(goal.text))
    case 'present':
      return state.lines.some((line) => line.includes(goal.text))
    case 'lineCount':
      return state.lines.filter((line) => line.includes(goal.text)).length === goal.count
    case 'normal':
      return state.mode === 'normal'
    case 'register': {
      const register = state.registers[goal.register]
      if (!register) return false
      return goal.text === undefined ? register.text.length > 0 : register.text === goal.text
    }
    case 'macro':
      return Array.isArray(state.macros[goal.register]) && state.macros[goal.register].length > 0
    case 'search':
      return state.searched
    default:
      return false
  }
}

export function evaluateGoals(level: VimLevel, state: EditorState): GoalResult[] {
  return level.goals.map((goal) => ({
    id: goal.id,
    label: goal.label,
    done: checkGoal(level, state, goal),
  }))
}

export function goalsDone(level: VimLevel, state: EditorState): boolean {
  return evaluateGoals(level, state).every((goal) => goal.done)
}

export function modeLabel(state: EditorState): string {
  if (state.mode === 'visual-line') return 'V-LINE'
  return state.mode.toUpperCase()
}

export function pendingDisplay(state: EditorState): string {
  if (state.mode === 'insert') return 'печатай · Esc'
  if (state.mode === 'command') return `${state.commandKind ?? ':'}${state.command}`
  if (state.mode === 'visual' || state.mode === 'visual-line') {
    return state.visualAnchor ? 'выделение · d/y/Esc' : 'выделение'
  }
  if (state.pending === 'operator' && state.operator) {
    return `${state.operator}${state.motionCount > 0 ? state.motionCount : ''}…`
  }
  if (state.pending === 'text-object') {
    return `${state.operator ?? ''}${state.textObject === 'inner' ? 'i' : 'a'}…`
  }
  if (state.pending === 'g') return 'g…'
  if (state.pending === 'macro-record') return 'q…'
  if (state.pending === 'macro-play') return '@…'
  if (state.pending === 'register') return '"…'
  if (state.count > 0) return String(state.count)
  return '—'
}

export function displayKey(key: string): string {
  if (key === 'Escape') return 'Esc'
  if (key === 'Enter') return 'Enter'
  if (key === 'Backspace') return 'Backspace'
  if (key === ' ') return '␣'
  return key
}

export function formatKeys(keys: string[]): string {
  return keys.map(displayKey).join(' ')
}

export function starsForSteps(level: VimLevel, steps: number): 0 | 1 | 2 | 3 {
  if (steps > level.budget) return 0
  if (steps <= level.par) return 3
  const middle = Math.round((level.par + level.budget) / 2)
  if (steps <= middle) return 2
  return 1
}

export function scoreForSteps(level: VimLevel, steps: number): ScoredRun {
  const stars = starsForSteps(level, steps)
  return { stars, score: SCORE_BY_STARS[stars] }
}

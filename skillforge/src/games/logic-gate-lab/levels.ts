import type {
  Circuit,
  GateSpec,
  GateType,
  LogicChapter,
  LogicLevel,
  PortRef,
  ReferenceSource,
  TruthRow,
  Wire,
} from './types'

export const LOGIC_TOTAL_LEVELS = 12

export const GATE_SPECS: Record<GateType, GateSpec> = {
  NAND: { type: 'NAND', name: 'НЕ-И', glyph: '&', arity: 2, formula: 'НЕ (A и B)' },
  NOT: { type: 'NOT', name: 'НЕ', glyph: '1', arity: 1, formula: 'НЕ A' },
  AND: { type: 'AND', name: 'И', glyph: '&', arity: 2, formula: 'A и B' },
  OR: { type: 'OR', name: 'ИЛИ', glyph: '≥1', arity: 2, formula: 'A или B' },
  XOR: { type: 'XOR', name: 'ИСКЛ. ИЛИ', glyph: '=1', arity: 2, formula: 'A ≠ B' },
}

export const GATE_ORDER: GateType[] = ['NAND', 'NOT', 'AND', 'OR', 'XOR']

export const LOGIC_CHAPTERS: LogicChapter[] = [
  {
    id: 1,
    title: 'Вентили',
    subtitle: 'Один NAND — и пошло: НЕ, И, ИЛИ, XOR и первый сумматор.',
  },
  {
    id: 2,
    title: 'Память',
    subtitle: 'Перенос, выбор сигнала, защёлка и чтение ячейки RAM.',
  },
  {
    id: 3,
    title: 'Процессор',
    subtitle: 'Дешифратор, сравнение, АЛУ и финальный мини-процессор.',
  },
]

function table(inputCount: number, fn: (bits: boolean[]) => boolean[]): TruthRow[] {
  const rowCount = 2 ** inputCount
  return Array.from({ length: rowCount }, (_, index) => {
    const inputs = Array.from(
      { length: inputCount },
      (_, bit) => ((index >> (inputCount - 1 - bit)) & 1) === 1,
    )
    return { inputs, expected: fn(inputs) }
  })
}

function sourcePort(source: ReferenceSource): PortRef {
  return source.kind === 'input'
    ? { kind: 'switch', index: source.index }
    : { kind: 'gate', id: source.id, port: 'out' }
}

/**
 * Turns the compact reference description into a real circuit. Tests use this
 * to prove that every truth table in the campaign is solvable, and the map can
 * show a "ready-made" solution hint without a separate data format.
 */
export function buildReferenceCircuit(level: LogicLevel): Circuit {
  const gates = level.reference.gates.map((gate, index) => ({
    id: gate.id,
    type: gate.type,
    x: index % 4,
    y: Math.floor(index / 4),
  }))
  const wires: Wire[] = []

  for (const gate of level.reference.gates) {
    const spec = GATE_SPECS[gate.type]
    if (gate.inputs.length !== spec.arity) {
      throw new Error(`Reference gate ${gate.id} has the wrong number of inputs.`)
    }
    gate.inputs.forEach((source, index) => {
      wires.push({
        id: `ref-${gate.id}-in-${index}`,
        from: sourcePort(source),
        to: { kind: 'gate', id: gate.id, port: 'in', index },
      })
    })
  }

  level.reference.outputs.forEach((source, index) => {
    wires.push({
      id: `ref-lamp-${index}`,
      from: sourcePort(source),
      to: { kind: 'lamp', index },
    })
  })

  return { gates, wires }
}

const nandOnly: GateType[] = ['NAND']
const logicPalette: GateType[] = ['AND', 'OR', 'NOT', 'NAND', 'XOR']

export const logicGateLevels: LogicLevel[] = [
  {
    id: 1,
    chapter: 1,
    title: 'Лампа из НЕ-И',
    brief:
      'Лаборатория просит индикатор: лампа горит, когда вход A выключен. В палитре только NAND. Соедини вход сам с собой — и посмотри, что выйдет.',
    objective: 'Собрать инвертор на одном вентиле NAND.',
    goal: 'Y = НЕ A',
    concept: 'NAND — универсальный вентиль: из него собирается любая логика.',
    hint: 'Подай A на оба входа NAND. Если A=1, NAND получит «1 и 1» и погасит лампу.',
    debrief: 'Один NAND уже умеет НЕ. Дальше из него вырастут И, ИЛИ и XOR.',
    inputs: ['A'],
    outputs: ['Y'],
    target: table(1, ([a]) => [!a]),
    palette: nandOnly,
    parGates: 1,
    limitGates: 4,
    reference: {
      gates: [{ id: 'n1', type: 'NAND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 0 }] }],
      outputs: [{ kind: 'gate', id: 'n1' }],
    },
  },
  {
    id: 2,
    chapter: 1,
    title: 'И и ИЛИ из НЕ-И',
    brief:
      'Нужны сразу два сигнала: Y — «оба», Z — «хотя бы один». Всё ещё только NAND. Собери И и ИЛИ и проверь все четыре строки.',
    objective: 'Собрать И и ИЛИ, используя только NAND.',
    goal: 'Y = A · B, Z = A + B',
    concept: 'И и ИЛИ тоже собираются из NAND — через инверсии.',
    hint: 'Сначала сделай НЕ A и НЕ B. ИЛИ — это NAND от двух НЕ, И — НЕ от NAND.',
    debrief: 'Пять NAND дают оба базовых вентиля. Осталось собрать из них XOR.',
    inputs: ['A', 'B'],
    outputs: ['Y', 'Z'],
    target: table(2, ([a, b]) => [a && b, a || b]),
    palette: nandOnly,
    parGates: 5,
    limitGates: 9,
    reference: {
      gates: [
        { id: 'nA', type: 'NAND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 0 }] },
        { id: 'nB', type: 'NAND', inputs: [{ kind: 'input', index: 1 }, { kind: 'input', index: 1 }] },
        { id: 'or', type: 'NAND', inputs: [{ kind: 'gate', id: 'nA' }, { kind: 'gate', id: 'nB' }] },
        { id: 'nand', type: 'NAND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'and', type: 'NAND', inputs: [{ kind: 'gate', id: 'nand' }, { kind: 'gate', id: 'nand' }] },
      ],
      outputs: [{ kind: 'gate', id: 'and' }, { kind: 'gate', id: 'or' }],
    },
  },
  {
    id: 3,
    chapter: 1,
    title: 'Исключающее ИЛИ',
    brief:
      'XOR горит, когда входы разные. Из четырёх NAND его собирают без единого другого вентиля. Найди схему и проверь таблицу.',
    objective: 'Собрать XOR из четырёх NAND.',
    goal: 'Y = A ⊕ B',
    concept: 'XOR — это «ровно один из двух», а не «хотя бы один».',
    hint: 'NAND(A,B) даёт «не оба». Два NAND с ним на входах — и останется собрать XOR.',
    debrief: 'Четыре NAND — и у тебя есть XOR. Это половина будущего сумматора.',
    inputs: ['A', 'B'],
    outputs: ['Y'],
    target: table(2, ([a, b]) => [a !== b]),
    palette: nandOnly,
    parGates: 4,
    limitGates: 8,
    reference: {
      gates: [
        { id: 'x1', type: 'NAND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'x2', type: 'NAND', inputs: [{ kind: 'input', index: 0 }, { kind: 'gate', id: 'x1' }] },
        { id: 'x3', type: 'NAND', inputs: [{ kind: 'input', index: 1 }, { kind: 'gate', id: 'x1' }] },
        { id: 'x4', type: 'NAND', inputs: [{ kind: 'gate', id: 'x2' }, { kind: 'gate', id: 'x3' }] },
      ],
      outputs: [{ kind: 'gate', id: 'x4' }],
    },
  },
  {
    id: 4,
    chapter: 1,
    title: 'Полусумматор',
    brief:
      'Полусумматор складывает два бита: S — сумма, C — перенос. Собери его из двух вентилей и проверь, что 1+1 даёт 0 и перенос.',
    objective: 'Сложить два бита и выдать сумму и перенос.',
    goal: 'S = A ⊕ B, C = A · B',
    concept: 'Сумма и перенос — два разных выхода одной операции.',
    hint: 'XOR даёт S, AND даёт C. По одному вентилю на каждый выход.',
    debrief: 'Сумма без переноса — это половина сумматора. В следующем опыте появится вход переноса.',
    inputs: ['A', 'B'],
    outputs: ['S', 'C'],
    target: table(2, ([a, b]) => [a !== b, a && b]),
    palette: logicPalette,
    parGates: 2,
    limitGates: 6,
    reference: {
      gates: [
        { id: 'sum', type: 'XOR', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'carry', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
      ],
      outputs: [{ kind: 'gate', id: 'sum' }, { kind: 'gate', id: 'carry' }],
    },
  },
  {
    id: 5,
    chapter: 2,
    title: 'Полный сумматор',
    brief:
      'Теперь три входа: A, B и перенос. Полный сумматор складывает их и отдаёт сумму S и новый перенос. Собери из вентилей и проверь 8 строк.',
    objective: 'Сложить три бита и получить сумму и перенос.',
    goal: 'S = A ⊕ B ⊕ Cin, Cout = A·B + (A⊕B)·Cin',
    concept: 'Перенос входит в следующий разряд и рождает многоразрядную сумму.',
    hint: 'Сделай XOR для S, а перенос — через два AND и OR: (A·B) + ((A⊕B)·Cin).',
    debrief: 'Полный сумматор — кирпич многоразрядного сложения. Соедини такие блоки — получишь шину.',
    inputs: ['A', 'B', 'Cin'],
    outputs: ['S', 'Cout'],
    target: table(3, ([a, b, c]) => [(a !== b) !== c, (a && b) || (a !== b && c)]),
    palette: logicPalette,
    parGates: 5,
    limitGates: 9,
    reference: {
      gates: [
        { id: 'ab', type: 'XOR', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'sum', type: 'XOR', inputs: [{ kind: 'gate', id: 'ab' }, { kind: 'input', index: 2 }] },
        { id: 'c1', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'c2', type: 'AND', inputs: [{ kind: 'gate', id: 'ab' }, { kind: 'input', index: 2 }] },
        { id: 'cout', type: 'OR', inputs: [{ kind: 'gate', id: 'c1' }, { kind: 'gate', id: 'c2' }] },
      ],
      outputs: [{ kind: 'gate', id: 'sum' }, { kind: 'gate', id: 'cout' }],
    },
  },
  {
    id: 6,
    chapter: 2,
    title: 'Мультиплексор',
    brief:
      'Мультиплексор выбирает: при S=0 на выход идёт A, при S=1 — B. Собери выбор из И, ИЛИ и НЕ. Это основа памяти и шин.',
    objective: 'Построить 2:1 мультиплексор из базовых вентилей.',
    goal: 'Y = S ? B : A',
    concept: 'Мультиплексор — это выбор одного из двух сигналов по управляющему биту.',
    hint: 'Выключи один канал через НЕ S, включи другой через S и сложи их через OR.',
    debrief: 'Выбор по биту — уже управление. На нём строят память, шины и АЛУ.',
    inputs: ['A', 'B', 'S'],
    outputs: ['Y'],
    target: table(3, ([a, b, s]) => [s ? b : a]),
    palette: logicPalette,
    parGates: 4,
    limitGates: 8,
    reference: {
      gates: [
        { id: 'ns', type: 'NOT', inputs: [{ kind: 'input', index: 2 }] },
        { id: 'lo', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'gate', id: 'ns' }] },
        { id: 'hi', type: 'AND', inputs: [{ kind: 'input', index: 1 }, { kind: 'input', index: 2 }] },
        { id: 'y', type: 'OR', inputs: [{ kind: 'gate', id: 'lo' }, { kind: 'gate', id: 'hi' }] },
      ],
      outputs: [{ kind: 'gate', id: 'y' }],
    },
  },
  {
    id: 7,
    chapter: 2,
    title: 'Защёлка',
    brief:
      'Защёлка запоминает D, когда EN=1, и держит прошлое Qprev, когда EN=0. Собери Q и его инверсию. Вход Qprev — это уже сохранённый бит.',
    objective: 'Собрать D-защёлку из логических вентилей.',
    goal: 'Q = EN ? D : Qprev, Q̅ = НЕ Q',
    concept: 'Память появляется, когда схема учитывает прошлое состояние.',
    hint: 'Q = (D и EN) или (Qprev и не EN). Q̅ — это НЕ Q.',
    debrief: 'Защёлка отделяет прошлое от настоящего. Восемь таких — байт памяти.',
    inputs: ['D', 'EN', 'Qprev'],
    outputs: ['Q', 'Q̅'],
    target: table(3, ([d, en, qprev]) => {
      const q = en ? d : qprev
      return [q, !q]
    }),
    palette: logicPalette,
    parGates: 5,
    limitGates: 9,
    reference: {
      gates: [
        { id: 'nen', type: 'NOT', inputs: [{ kind: 'input', index: 1 }] },
        { id: 'load', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'hold', type: 'AND', inputs: [{ kind: 'input', index: 2 }, { kind: 'gate', id: 'nen' }] },
        { id: 'q', type: 'OR', inputs: [{ kind: 'gate', id: 'load' }, { kind: 'gate', id: 'hold' }] },
        { id: 'qn', type: 'NOT', inputs: [{ kind: 'gate', id: 'q' }] },
      ],
      outputs: [{ kind: 'gate', id: 'q' }, { kind: 'gate', id: 'qn' }],
    },
  },
  {
    id: 8,
    chapter: 2,
    title: 'Чтение RAM',
    brief:
      'В RAM две ячейки: D0 и D1. Адрес A выбирает, какую читать в Q. Ячейки M0 и M1 показывают, что лежит внутри. Собери адресный выбор.',
    objective: 'Прочитать одну из двух ячеек памяти по адресу.',
    goal: 'Q = A ? D1 : D0; M0 = D0; M1 = D1',
    concept: 'Адрес выбирает ячейку; остальные ячейки остаются на месте.',
    hint: 'Q — это мультиплексор между D0 и D1 по A. M0 и M1 можно провести напрямую.',
    debrief: 'Память — это ячейки плюс адрес. Чем больше адрес, тем больше ячеек можно выбрать.',
    inputs: ['A', 'D0', 'D1'],
    outputs: ['Q', 'M0', 'M1'],
    target: table(3, ([a, d0, d1]) => [a ? d1 : d0, d0, d1]),
    palette: logicPalette,
    parGates: 4,
    limitGates: 8,
    reference: {
      gates: [
        { id: 'na', type: 'NOT', inputs: [{ kind: 'input', index: 0 }] },
        { id: 'sel0', type: 'AND', inputs: [{ kind: 'input', index: 1 }, { kind: 'gate', id: 'na' }] },
        { id: 'sel1', type: 'AND', inputs: [{ kind: 'input', index: 2 }, { kind: 'input', index: 0 }] },
        { id: 'q', type: 'OR', inputs: [{ kind: 'gate', id: 'sel0' }, { kind: 'gate', id: 'sel1' }] },
      ],
      outputs: [
        { kind: 'gate', id: 'q' },
        { kind: 'input', index: 1 },
        { kind: 'input', index: 2 },
      ],
    },
  },
  {
    id: 9,
    chapter: 3,
    title: 'Дешифратор',
    brief:
      'Дешифратор включает ровно один из четырёх выходов по адресу A,B. Собери все четыре условия И и проверь таблицу.',
    objective: 'Превратить двухбитный код в четыре отдельных сигнала.',
    goal: 'O0…O3 — по одному активному на каждый адрес',
    concept: 'Дешифратор превращает код в один активный выход.',
    hint: 'Для каждого выхода сделай AND. Выход 1 — это A=0 и B=1, выход 3 — A=1 и B=1.',
    debrief: 'Дешифратор — это выбор строки, регистра или команды. В процессоре он разбирает код операции.',
    inputs: ['A', 'B'],
    outputs: ['O0', 'O1', 'O2', 'O3'],
    target: table(2, ([a, b]) => [!a && !b, !a && b, a && !b, a && b]),
    palette: logicPalette,
    parGates: 6,
    limitGates: 10,
    reference: {
      gates: [
        { id: 'na', type: 'NOT', inputs: [{ kind: 'input', index: 0 }] },
        { id: 'nb', type: 'NOT', inputs: [{ kind: 'input', index: 1 }] },
        { id: 'o0', type: 'AND', inputs: [{ kind: 'gate', id: 'na' }, { kind: 'gate', id: 'nb' }] },
        { id: 'o1', type: 'AND', inputs: [{ kind: 'gate', id: 'na' }, { kind: 'input', index: 1 }] },
        { id: 'o2', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'gate', id: 'nb' }] },
        { id: 'o3', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
      ],
      outputs: [
        { kind: 'gate', id: 'o0' },
        { kind: 'gate', id: 'o1' },
        { kind: 'gate', id: 'o2' },
        { kind: 'gate', id: 'o3' },
      ],
    },
  },
  {
    id: 10,
    chapter: 3,
    title: 'Компаратор',
    brief:
      'Компаратор сравнивает два бита: EQ — равны, GT — A больше, LT — A меньше. Собери три флага и проверь, что ровно один активен.',
    objective: 'Сравнить два бита и выдать три взаимоисключающих флага.',
    goal: 'EQ = A=B, GT = A>B, LT = A<B',
    concept: 'Сравнение — это три взаимоисключающих флага, а не один.',
    hint: 'EQ = НЕ XOR. GT = A и не B. LT = не A и B. Инверсии можно переиспользовать.',
    debrief: 'Компаратор отвечает на вопрос «кто больше» в АЛУ и в сортировке.',
    inputs: ['A', 'B'],
    outputs: ['EQ', 'GT', 'LT'],
    target: table(2, ([a, b]) => [a === b, a && !b, !a && b]),
    palette: logicPalette,
    parGates: 6,
    limitGates: 10,
    reference: {
      gates: [
        { id: 'na', type: 'NOT', inputs: [{ kind: 'input', index: 0 }] },
        { id: 'nb', type: 'NOT', inputs: [{ kind: 'input', index: 1 }] },
        { id: 'xor', type: 'XOR', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'eq', type: 'NOT', inputs: [{ kind: 'gate', id: 'xor' }] },
        { id: 'gt', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'gate', id: 'nb' }] },
        { id: 'lt', type: 'AND', inputs: [{ kind: 'gate', id: 'na' }, { kind: 'input', index: 1 }] },
      ],
      outputs: [
        { kind: 'gate', id: 'eq' },
        { kind: 'gate', id: 'gt' },
        { kind: 'gate', id: 'lt' },
      ],
    },
  },
  {
    id: 11,
    chapter: 3,
    title: 'АЛУ',
    brief:
      'АЛУ складывает или делает И по команде OP. При OP=0 — сумма и перенос, при OP=1 — И без переноса. Собери R и C.',
    objective: 'Собрать простейшее АЛУ с выбором операции.',
    goal: 'OP=0: R=A⊕B, C=A·B; OP=1: R=A·B, C=0',
    concept: 'АЛУ выбирает операцию по коду и выдаёт результат с флагами.',
    hint: 'Сначала собери сумму, перенос, И и НЕ OP. Потом выбери результат по OP.',
    debrief: 'Однобитное АЛУ уже умеет выбирать операцию. Следующий шаг — код команды из двух бит.',
    inputs: ['A', 'B', 'OP'],
    outputs: ['R', 'C'],
    target: table(3, ([a, b, op]) => (op ? [a && b, false] : [a !== b, a && b])),
    palette: logicPalette,
    parGates: 7,
    limitGates: 11,
    reference: {
      gates: [
        { id: 'xor', type: 'XOR', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'ab', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'nop', type: 'NOT', inputs: [{ kind: 'input', index: 2 }] },
        { id: 'rAdd', type: 'AND', inputs: [{ kind: 'gate', id: 'xor' }, { kind: 'gate', id: 'nop' }] },
        { id: 'rAnd', type: 'AND', inputs: [{ kind: 'gate', id: 'ab' }, { kind: 'input', index: 2 }] },
        { id: 'r', type: 'OR', inputs: [{ kind: 'gate', id: 'rAdd' }, { kind: 'gate', id: 'rAnd' }] },
        { id: 'c', type: 'AND', inputs: [{ kind: 'gate', id: 'ab' }, { kind: 'gate', id: 'nop' }] },
      ],
      outputs: [{ kind: 'gate', id: 'r' }, { kind: 'gate', id: 'c' }],
    },
  },
  {
    id: 12,
    chapter: 3,
    title: 'Мини-процессор',
    brief:
      'Финал: мини-процессор. Два входных бита и код операции из двух бит: 00 — И, 01 — ИЛИ, 10 — XOR, 11 — сложение. Выдай результат R и перенос C. Собери машину.',
    objective: 'Собрать процессор с четырьмя командами и переносом.',
    goal: '00 — И, 01 — ИЛИ, 10 — XOR, 11 — сумма + перенос',
    concept: 'Код операции управляет целой машиной: выбирай результат по битам команды.',
    hint: 'Построй четыре операции и выбирай их двумя битами кода. Перенос нужен только для сложения.',
    debrief: 'Это уже машина: код команды выбирает операцию. Следующий шаг — память и счётчик команд.',
    inputs: ['A', 'B', 'OP1', 'OP0'],
    outputs: ['R', 'C'],
    target: table(4, ([a, b, op1, op0]) => {
      if (!op1 && !op0) return [a && b, false]
      if (!op1 && op0) return [a || b, false]
      if (op1 && !op0) return [a !== b, false]
      return [a !== b, a && b]
    }),
    palette: logicPalette,
    parGates: 13,
    limitGates: 17,
    reference: {
      gates: [
        { id: 'ab', type: 'AND', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'or', type: 'OR', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'xor', type: 'XOR', inputs: [{ kind: 'input', index: 0 }, { kind: 'input', index: 1 }] },
        { id: 'nop0', type: 'NOT', inputs: [{ kind: 'input', index: 3 }] },
        { id: 'nop1', type: 'NOT', inputs: [{ kind: 'input', index: 2 }] },
        { id: 'lo0', type: 'AND', inputs: [{ kind: 'gate', id: 'ab' }, { kind: 'gate', id: 'nop0' }] },
        { id: 'lo1', type: 'AND', inputs: [{ kind: 'gate', id: 'or' }, { kind: 'input', index: 3 }] },
        { id: 'rlo', type: 'OR', inputs: [{ kind: 'gate', id: 'lo0' }, { kind: 'gate', id: 'lo1' }] },
        { id: 'hi0', type: 'AND', inputs: [{ kind: 'gate', id: 'rlo' }, { kind: 'gate', id: 'nop1' }] },
        { id: 'hi1', type: 'AND', inputs: [{ kind: 'gate', id: 'xor' }, { kind: 'input', index: 2 }] },
        { id: 'r', type: 'OR', inputs: [{ kind: 'gate', id: 'hi0' }, { kind: 'gate', id: 'hi1' }] },
        { id: 'opAdd', type: 'AND', inputs: [{ kind: 'input', index: 2 }, { kind: 'input', index: 3 }] },
        { id: 'c', type: 'AND', inputs: [{ kind: 'gate', id: 'ab' }, { kind: 'gate', id: 'opAdd' }] },
      ],
      outputs: [{ kind: 'gate', id: 'r' }, { kind: 'gate', id: 'c' }],
    },
  },
]

export function findLogicLevel(levelId: number): LogicLevel | undefined {
  return logicGateLevels.find((level) => level.id === levelId)
}

export function isGateType(value: string): value is GateType {
  return Object.prototype.hasOwnProperty.call(GATE_SPECS, value)
}

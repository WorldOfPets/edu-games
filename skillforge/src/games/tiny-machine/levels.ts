import type {
  AddBlock,
  BlockType,
  ChapterInfo,
  GameLevel,
  IfBlock,
  ProgramBlock,
  RepeatBlock,
  SetBlock,
  TurnDirection,
} from './types'

const move = (id: string): ProgramBlock => ({ id, type: 'move' })
const pick = (id: string): ProgramBlock => ({ id, type: 'pick' })
const drop = (id: string): ProgramBlock => ({ id, type: 'drop' })
const wait = (id: string): ProgramBlock => ({ id, type: 'wait' })
const turn = (id: string, direction: TurnDirection): ProgramBlock => ({
  id,
  type: 'turn',
  direction,
})
const repeat = (id: string, count: number, body: ProgramBlock[]): RepeatBlock => ({
  id,
  type: 'repeat',
  count,
  body,
})
const when = (
  id: string,
  condition: IfBlock['condition'],
  body: ProgramBlock[],
  elseBody: ProgramBlock[] = [],
  slot = 0,
  value = 0,
): IfBlock => ({ id, type: 'if', condition, slot, value, body, elseBody })
const set = (id: string, slot: number, value: number): SetBlock => ({
  id,
  type: 'set',
  slot,
  value,
})
const add = (id: string, slot: number): AddBlock => ({ id, type: 'add', slot, amount: 1 })

function moves(prefix: string, count: number): ProgramBlock[] {
  return Array.from({ length: count }, (_, index) => move(`${prefix}-${index + 1}`))
}

const allBlocks: BlockType[] = [
  'move',
  'turn',
  'pick',
  'drop',
  'wait',
  'repeat',
  'if',
  'set',
  'add',
]

export const TINY_TOTAL_LEVELS = 12

export const tinyChapters: ChapterInfo[] = [
  {
    id: 1,
    title: 'Первая смена',
    subtitle: 'Движение, повороты и груз',
  },
  {
    id: 2,
    title: 'Логика',
    subtitle: 'Циклы, условия и память',
  },
  {
    id: 3,
    title: 'Машина',
    subtitle: 'Два робота, общая память, финальная смена',
  },
]

export const tinyLevels: GameLevel[] = [
  {
    id: 1,
    chapter: 1,
    title: 'Первый шаг',
    brief:
      'ТМ-01 стоит у ворот склада. Зарядная плита в конце ряда. Поставь четыре шага подряд — и смена начнётся.',
    objective: 'Доведи робота до зарядной плиты.',
    mechanic: 'Движение',
    newBlocks: ['move'],
    palette: ['move'],
    hint: 'Один блок «Шаг» — один такт. Четыре шага ставятся по порядку.',
    debrief: 'Робот на плите. Программа — это просто порядок команд.',
    par: 4,
    maxSteps: 9,
    world: {
      rows: ['#######', '#.....#', '#S...o#', '#.....#', '#######'],
      goal: 'pads',
    },
    solution: moves('l1', 4),
  },
  {
    id: 2,
    chapter: 1,
    title: 'Поворот',
    brief:
      'Прямой дороги к плите нет. Робот умеет поворачивать на месте: направо или налево. Проведи его по коридору и заверни в дальний угол.',
    objective: 'Приведи робота к плите за поворотом.',
    mechanic: 'Поворот',
    newBlocks: ['turn'],
    palette: ['move', 'turn'],
    hint: 'Сначала пройди до конца ряда, затем поверни вниз. В конце снова поверни — плита слева.',
    debrief: 'Поворот меняет направление, но не двигает робота. Два поворота — и он идёт назад.',
    par: 10,
    maxSteps: 20,
    world: {
      rows: ['######', '#....#', '#S...#', '###..#', '#o...#', '######'],
      goal: 'pads',
    },
    solution: [
      ...moves('l2a', 3),
      turn('l2-t1', 'right'),
      ...moves('l2b', 2),
      turn('l2-t2', 'right'),
      ...moves('l2c', 3),
    ],
  },
  {
    id: 3,
    chapter: 1,
    title: 'Посылка',
    brief:
      'На полу лежит посылка, правее — приёмный док. Робот берёт груз только с клетки, на которой стоит. Подними, донеси и отпусти точно на док.',
    objective: 'Доставь посылку на док.',
    mechanic: 'Забрать и доставить',
    newBlocks: ['pick', 'drop'],
    palette: ['move', 'turn', 'pick', 'drop'],
    hint: 'Подойди к посылке, нажми «Взять», дойди до дока и нажми «Отпустить».',
    debrief: 'Посылка на доке. Робот может нести только один груз.',
    par: 7,
    maxSteps: 15,
    world: {
      rows: ['#########', '#.......#', '#S.P..D.#', '#.......#', '#########'],
      goal: 'docks',
    },
    solution: [...moves('l3a', 2), pick('l3-pick'), ...moves('l3b', 3), drop('l3-drop')],
  },
  {
    id: 4,
    chapter: 1,
    title: 'Ставни',
    brief:
      'Ставни дока опущены и поднимутся через два такта. Если робот толкнётся в закрытую дверь, смена остановится. Подожди, забери посылку и доставь её.',
    objective: 'Дождись открытия ставней и доставь посылку.',
    mechanic: 'Ожидание и таймер',
    newBlocks: ['wait'],
    palette: ['move', 'turn', 'pick', 'drop', 'wait'],
    hint: 'Два блока «Ждать» перед ставнями дадут таймеру два такта. Внизу видно, сколько осталось.',
    debrief: 'Таймер — часть программы. Подождал — и дверь открылась.',
    par: 10,
    maxSteps: 18,
    world: {
      rows: ['#########', '#.......#', '#S..d.PD#', '#.......#', '#########'],
      doors: [{ id: 'shutter', x: 4, y: 2, opens: { kind: 'timer', afterTick: 4 } }],
      goal: 'docks',
    },
    solution: [
      ...moves('l4a', 2),
      wait('l4-w1'),
      wait('l4-w2'),
      ...moves('l4b', 3),
      pick('l4-pick'),
      ...moves('l4c', 1),
      drop('l4-drop'),
    ],
  },
  {
    id: 5,
    chapter: 2,
    title: 'Длинный ряд',
    brief:
      'Коридор длинный, а блоков нужно немного. Сложи шаги в цикл «Повторить»: тело цикла выполнится столько раз, сколько написано на блоке.',
    objective: 'Доберись до дока с посылкой, используя цикл.',
    mechanic: 'Цикл',
    newBlocks: ['repeat'],
    palette: ['move', 'turn', 'pick', 'drop', 'wait', 'repeat'],
    hint: 'Повторить 4 шага, потом взять посылку. Ещё один цикл — 5 шагов до дока.',
    debrief: 'Цикл не сокращает такты, но сокращает программу. Так её проще читать.',
    par: 11,
    maxSteps: 20,
    world: {
      rows: ['############', '#..........#', '#S...P....D#', '#..........#', '############'],
      goal: 'docks',
    },
    solution: [
      repeat('l5-r1', 4, [move('l5-m1')]),
      pick('l5-pick'),
      repeat('l5-r2', 5, [move('l5-m2')]),
      drop('l5-drop'),
    ],
  },
  {
    id: 6,
    chapter: 2,
    title: 'Если стена',
    brief:
      'В конце ряда — стена, а за поворотом ещё одна. Пусть робот сам проверяет путь: «Если впереди стена» — повернуть, иначе — шагнуть. Один цикл проверит всё.',
    objective: 'Дойди до плиты, проверяя стену впереди.',
    mechanic: 'Условие',
    newBlocks: ['if'],
    palette: ['move', 'turn', 'pick', 'drop', 'wait', 'repeat', 'if'],
    hint: 'Повтори 10 раз: если стена — направо, иначе — шаг. Ветка «иначе» есть у каждого условия.',
    debrief: 'Условие делает программу короткой и устойчивой к карте.',
    par: 10,
    maxSteps: 18,
    world: {
      rows: ['##########', '#S.......#', '#.######.#', '#.......o#', '##########'],
      goal: 'pads',
    },
    solution: [
      repeat('l6-r', 10, [
        when('l6-if', 'wallAhead', [turn('l6-t', 'right')], [move('l6-m')]),
      ]),
    ],
  },
  {
    id: 7,
    chapter: 2,
    title: 'Код двери',
    brief:
      'Дверь склада слушается памяти. Запиши в ячейку A код 4 — замок откроется. Дальше посылка и док. Память — это маленькие ячейки, которые робот носит с собой.',
    objective: 'Открой дверь кодом из памяти и доставь посылку.',
    mechanic: 'Память',
    newBlocks: ['set'],
    palette: ['move', 'turn', 'pick', 'drop', 'wait', 'repeat', 'if', 'set'],
    hint: 'Сначала «Записать A = 4», затем иди вперёд. Дверь откроется, когда память A не меньше кода.',
    debrief: 'Одна запись в память открыла физическую дверь. Это и есть переменная.',
    par: 9,
    maxSteps: 16,
    world: {
      rows: ['#########', '#S..d.PD#', '#.......#', '#########'],
      doors: [{ id: 'code-door', x: 4, y: 1, opens: { kind: 'memory', slot: 0, min: 4 } }],
      goal: 'docks',
    },
    solution: [
      set('l7-set', 0, 4),
      ...moves('l7a', 3),
      ...moves('l7b', 2),
      pick('l7-pick'),
      ...moves('l7c', 1),
      drop('l7-drop'),
    ],
  },
  {
    id: 8,
    chapter: 2,
    title: 'Два кода',
    brief:
      'На пути две двери. Первой хватает A=1, второй нужен A=3. Смена кода — это снова блок «Записать». Смотри на табло двери: там видно, какой код она ждёт.',
    objective: 'Пройди две кодовые двери и доставь посылку.',
    mechanic: 'Два кода',
    newBlocks: [],
    palette: ['move', 'turn', 'pick', 'drop', 'wait', 'repeat', 'if', 'set'],
    hint: 'A=1 перед первой дверью. A=3 — после первой, но до второй. Не забудь про посылку.',
    debrief: 'Память можно менять по ходу программы. Двери проверяют её в момент шага.',
    par: 13,
    maxSteps: 22,
    world: {
      rows: ['############', '#S.d...d.PD#', '#..........#', '############'],
      doors: [
        { id: 'door-one', x: 3, y: 1, opens: { kind: 'memory', slot: 0, min: 1 } },
        { id: 'door-two', x: 7, y: 1, opens: { kind: 'memory', slot: 0, min: 3 } },
      ],
      goal: 'docks',
    },
    solution: [
      set('l8-set1', 0, 1),
      ...moves('l8a', 2),
      ...moves('l8b', 3),
      set('l8-set2', 0, 3),
      ...moves('l8c', 1),
      ...moves('l8d', 2),
      pick('l8-pick'),
      ...moves('l8e', 1),
      drop('l8-drop'),
    ],
  },
  {
    id: 9,
    chapter: 3,
    title: 'Два воркера',
    brief:
      'Вторая смена: на полу два робота, и одна программа выполняется обоими сразу. У каждого своя посылка и свой док. Напиши программу так, чтобы она подошла обоим.',
    objective: 'Доставь две посылки на два дока одной программой.',
    mechanic: 'Два робота',
    newBlocks: [],
    palette: ['move', 'turn', 'pick', 'drop', 'wait', 'repeat', 'if', 'set'],
    hint: 'Роботы стоят одинаково относительно своих посылок. Поворот направо, шаг, взять, два шага, отпустить.',
    debrief: 'Одна программа, два исполнителя. Позиции разные — команды одни.',
    par: 6,
    maxSteps: 13,
    world: {
      rows: [
        '###########',
        '#A...#...B#',
        '#P...#...P#',
        '#....#....#',
        '#D...#...D#',
        '###########',
      ],
      goal: 'docks',
    },
    solution: [turn('l9-t', 'right'), move('l9-m1'), pick('l9-pick'), move('l9-m2'), move('l9-m3'), drop('l9-drop')],
  },
  {
    id: 10,
    chapter: 3,
    title: 'Общая память',
    brief:
      'Дверь открывается, когда в общей памяти A накопится 2. Каждый робот добавляет по единице. Одна программа на двоих: возьмите посылки, сложите единицы и пройдите к плитам.',
    objective: 'Открой общую дверь и приведи обоих роботов к плитам.',
    mechanic: 'Общая память',
    newBlocks: ['add'],
    palette: [...allBlocks],
    hint: 'Поворот направо, два шага, взять, «Добавить A +1». Дверь откроется после того, как оба робота добавят по единице.',
    debrief: 'Память общая. Два исполнителя сделали одно значение — 2 — и дверь открылась.',
    par: 8,
    maxSteps: 15,
    world: {
      rows: [
        '###########',
        '#A...#...B#',
        '#....#....#',
        '#P...#...P#',
        '#d...#...d#',
        '#....#....#',
        '#o...#...o#',
        '###########',
      ],
      doors: [
        { id: 'mem-left', x: 1, y: 4, opens: { kind: 'memory', slot: 0, min: 2 } },
        { id: 'mem-right', x: 9, y: 4, opens: { kind: 'memory', slot: 0, min: 2 } },
      ],
      goal: 'pads',
    },
    solution: [
      turn('l10-t', 'right'),
      ...moves('l10a', 2),
      pick('l10-pick'),
      add('l10-add', 0),
      ...moves('l10b', 3),
    ],
  },
  {
    id: 11,
    chapter: 3,
    title: 'Погрузчик',
    brief:
      'Проход перекрыт ящиком. Робот толкает ящик, когда шагает в него. Затолкни ящик на платформу, и дверь откроется. Управляй сразу двумя роботами одной программой.',
    objective: 'Поставь ящики на платформы и приведи роботов к плитам.',
    mechanic: 'Толкать ящик',
    newBlocks: [],
    palette: [...allBlocks],
    hint: 'Три шага вперёд: последние два толкнут ящик на платформу. Потом разворот, возврат к двери и вниз.',
    debrief: 'Ящик на платформе — это тоже состояние мира. Дверь читает его каждый такт.',
    par: 13,
    maxSteps: 24,
    world: {
      rows: [
        '#############',
        '#A.C.p#B.C.p#',
        '#.....#.....#',
        '#.....#.....#',
        '#d....#d....#',
        '#o....#o....#',
        '#############',
      ],
      plates: [
        { id: 'plate-left', x: 5, y: 1 },
        { id: 'plate-right', x: 11, y: 1 },
      ],
      doors: [
        { id: 'crate-door-left', x: 1, y: 4, opens: { kind: 'plate', plateId: 'plate-left' } },
        { id: 'crate-door-right', x: 7, y: 4, opens: { kind: 'plate', plateId: 'plate-right' } },
      ],
      goal: 'pads',
    },
    solution: [
      ...moves('l11a', 3),
      turn('l11-t1', 'right'),
      turn('l11-t2', 'right'),
      ...moves('l11b', 3),
      turn('l11-t3', 'left'),
      ...moves('l11c', 4),
    ],
  },
  {
    id: 12,
    chapter: 3,
    title: 'Смена',
    brief:
      'Финал: ящики, общая память и два дока. Затолкни ящики на платформы, возьмите посылки, сложите единицы и доставьте груз. Одна программа на двоих, 30 тактов на смену.',
    objective: 'Открой две двери и доставь обе посылки на доки.',
    mechanic: 'Смена',
    newBlocks: [],
    palette: [...allBlocks],
    hint: 'Порядок: толкни ящик, вернись, поверни вниз, возьми посылку, добавь единицу и пройди две двери.',
    debrief: 'Смена закрыта. Ящики, память и два робота работают как одна машина.',
    par: 18,
    maxSteps: 30,
    world: {
      rows: [
        '#############',
        '#A.C.p#B.C.p#',
        '#.....#.....#',
        '#P....#P....#',
        '#.....#.....#',
        '#d....#d....#',
        '#d....#d....#',
        '#D....#D....#',
        '#############',
      ],
      plates: [
        { id: 'boss-plate-left', x: 5, y: 1 },
        { id: 'boss-plate-right', x: 11, y: 1 },
      ],
      doors: [
        { id: 'boss-mem-left', x: 1, y: 5, opens: { kind: 'memory', slot: 0, min: 2 } },
        { id: 'boss-mem-right', x: 7, y: 5, opens: { kind: 'memory', slot: 0, min: 2 } },
        { id: 'boss-plate-left-door', x: 1, y: 6, opens: { kind: 'plate', plateId: 'boss-plate-left' } },
        { id: 'boss-plate-right-door', x: 7, y: 6, opens: { kind: 'plate', plateId: 'boss-plate-right' } },
      ],
      goal: 'docks',
    },
    solution: [
      ...moves('l12a', 3),
      turn('l12-t1', 'right'),
      turn('l12-t2', 'right'),
      ...moves('l12b', 3),
      turn('l12-t3', 'left'),
      ...moves('l12c', 2),
      pick('l12-pick'),
      add('l12-add', 0),
      ...moves('l12d', 2),
      ...moves('l12e', 1),
      ...moves('l12f', 1),
      drop('l12-drop'),
    ],
  },
]

export function getTinyLevel(levelId: number): GameLevel {
  return tinyLevels.find((level) => level.id === levelId) ?? tinyLevels[0]
}

export function getTinyChapterLevels(chapter: 1 | 2 | 3): GameLevel[] {
  return tinyLevels.filter((level) => level.chapter === chapter)
}

import type { Chapter, District, Level } from './types'

export const CIVIC_TOTAL_LEVELS = 12
export const CIVIC_TOTAL_STARS = CIVIC_TOTAL_LEVELS * 3

export type CivicChapter = {
  id: Chapter
  title: string
  subtitle: string
  tagline: string
}

export const CIVIC_CHAPTERS: CivicChapter[] = [
  {
    id: 1,
    title: 'Первый контур',
    subtitle: 'Ключи, кассы и покрытие',
    tagline: 'Сначала город должен ответить хотя бы на простые заявки.',
  },
  {
    id: 2,
    title: 'Нагрузка',
    subtitle: 'Ёмкость, кэш, резерв и доступность',
    tagline: 'Один узел — не сеть. Учимся держать пик и переживать обрывы.',
  },
  {
    id: 3,
    title: 'Инциденты',
    subtitle: 'Безопасность, секвестр и полный аудит',
    tagline: 'Город уже живёт на платформе. Теперь её пытаются сломать.',
  },
]

export const CITY_DISTRICTS: District[] = [
  {
    id: 'north',
    name: 'Северный',
    short: 'СВ',
    note: 'новые кварталы',
    x: 360,
    y: 52,
    width: 280,
    height: 120,
  },
  {
    id: 'river',
    name: 'Заречье',
    short: 'ЗР',
    note: 'рынок и деревянные дома',
    x: 64,
    y: 214,
    width: 262,
    height: 126,
  },
  {
    id: 'center',
    name: 'Центр',
    short: 'ЦТ',
    note: 'мэрия, площадь, больница',
    x: 360,
    y: 250,
    width: 280,
    height: 132,
  },
  {
    id: 'station',
    name: 'Вокзал',
    short: 'ВЗ',
    note: 'вокзал и автовокзал',
    x: 694,
    y: 118,
    width: 262,
    height: 128,
  },
  {
    id: 'industry',
    name: 'Промзона',
    short: 'ПЗ',
    note: 'заводы и склады',
    x: 68,
    y: 414,
    width: 262,
    height: 128,
  },
  {
    id: 'port',
    name: 'Порт',
    short: 'ПТ',
    note: 'причал и элеватор',
    x: 684,
    y: 404,
    width: 266,
    height: 128,
  },
]

const district = (id: District['id']) => CITY_DISTRICTS.find((item) => item.id === id) as District

export const civicLevels: Level[] = [
  {
    id: 1,
    chapter: 1,
    title: 'Первый ключ',
    subtitle: 'Один район — один узел',
    brief:
      'Первый сервис города — «Ключ». Заявки уже пришли из Центра и Заречья. Поставь по узлу в каждый район: перетащи карточку на карту или выбери район в списке. Без узла заявки останутся без ответа.',
    objective: 'Покрыть 95% заявок и уложиться в 52 кредита.',
    mechanic: 'Постановка узла',
    hint: 'Каждому району с заявками нужен свой узел. Магистралей на этом уровне ещё нет.',
    debrief:
      'Два района — два узла. Дальше один узел сможет обслуживать соседей через магистраль.',
    features: [],
    palette: [{ kind: 'identity', limit: 2 }],
    demand: [
      { district: 'center', service: 'identity', amount: 480 },
      { district: 'river', service: 'identity', amount: 320 },
    ],
    target: { coverage: 0.95, latencyMs: 80, budget: 52 },
    events: [],
  },
  {
    id: 2,
    chapter: 1,
    title: 'Кассы на связи',
    subtitle: 'Магистрали вместо курьеров',
    brief:
      'Кассы нужны четырём районам, а узлов всего два. Проложи магистрали между районами: один узел обслужит соседей. Магистраль стоит 9 кредитов. Соединяй Центр с Заречьем, Вокзал с Промзоной.',
    objective: 'Довести покрытие до 95% и уложиться в 80 кредитов.',
    mechanic: 'Магистраль',
    hint: 'Выбери «Магистраль» в палитре и соедини два района. Двух узлов хватит, если связать все четыре района.',
    debrief:
      'Магистраль расширяет зону узла, но каждая заявка идёт на один хоп дольше. Следи за задержкой.',
    features: ['links'],
    palette: [{ kind: 'payments', limit: 2 }],
    demand: [
      { district: 'center', service: 'payments', amount: 360 },
      { district: 'river', service: 'payments', amount: 220 },
      { district: 'station', service: 'payments', amount: 260 },
      { district: 'industry', service: 'payments', amount: 180 },
    ],
    target: { coverage: 0.95, latencyMs: 85, budget: 80 },
    events: [],
  },
  {
    id: 3,
    chapter: 1,
    title: 'Час пик',
    subtitle: 'Ёмкость важнее количества',
    brief:
      'Вечерний час пик: четыре района, 1800 заявок на кассы. Два узла уже не держат поток. Усиление добавляет 55% ёмкости за 10 кредитов. Усиль тот узел, через который идёт больше всего заявок.',
    objective: 'Держать задержку до 88 мс на пике и покрытие 95%.',
    mechanic: 'Усиление узла',
    hint: 'Посчитай заявки в зоне каждого узла. Усиление на перегруженном узле снимает очередь.',
    debrief:
      'Ёмкость важнее количества узлов: усиленный узел дешевле третьего и не добавляет хопов.',
    features: ['links', 'boost'],
    palette: [{ kind: 'payments', limit: 2 }],
    demand: [
      { district: 'center', service: 'payments', amount: 600 },
      { district: 'river', service: 'payments', amount: 400 },
      { district: 'station', service: 'payments', amount: 450 },
      { district: 'port', service: 'payments', amount: 350 },
    ],
    target: { coverage: 0.95, latencyMs: 88, budget: 104 },
    events: [],
  },
  {
    id: 4,
    chapter: 1,
    title: 'Город для всех',
    subtitle: 'Киоск и телефонная линия',
    brief:
      'Пенсионеры и люди без смартфона не могут войти в сервис. Включи доступный канал у каждого узла: киоск и телефонную линию. Город засчитает заявку, только если она прошла через доступный канал. Канал стоит 5 кредитов.',
    objective: 'Сделать 85% заявок доступными без смартфона.',
    mechanic: 'Доступный канал',
    hint: 'Доступность считается от всех заявок, а не только обслуженных. Включай канал на каждом узле, который работает с людьми.',
    debrief:
      'Доступность — не отчёт, а ещё один канал доставки. Она стоит денег и не увеличивает ёмкость.',
    features: ['links', 'boost', 'access'],
    palette: [
      { kind: 'identity', limit: 2 },
      { kind: 'health', limit: 1 },
    ],
    demand: [
      { district: 'center', service: 'identity', amount: 480 },
      { district: 'river', service: 'identity', amount: 320 },
      { district: 'station', service: 'identity', amount: 300 },
      { district: 'industry', service: 'identity', amount: 220 },
      { district: 'center', service: 'health', amount: 220 },
      { district: 'river', service: 'health', amount: 160 },
      { district: 'station', service: 'health', amount: 180 },
    ],
    target: { coverage: 0.95, latencyMs: 130, accessibility: 0.85, budget: 124 },
    events: [],
  },
  {
    id: 5,
    chapter: 2,
    title: 'Кэш на площади',
    subtitle: 'Дешёвая ёмкость рядом с людьми',
    brief:
      'Вечерний трафик бьёт по «Ключу». Кэш на площади забирает половину заявок своего района и отвечает за 22 мс. Поставь кэш в Центр и соедини районы магистралями. Три узла без кэша тоже справятся, но смета не резиновая.',
    objective: 'Снять половину трафика кэшем и уложиться в 130 кредитов.',
    mechanic: 'Кэш-узел',
    hint: 'Кэш работает только в своём районе. Он дешевле нового узла, но не переживёт обрыв магистрали.',
    debrief:
      'Кэш — дешёвая ёмкость и низкая задержка, но только локально. Дальше учимся резервировать узлы.',
    features: ['links', 'boost', 'access'],
    palette: [
      { kind: 'identity', limit: 2 },
      { kind: 'cache', limit: 1 },
    ],
    demand: [
      { district: 'center', service: 'identity', amount: 680 },
      { district: 'river', service: 'identity', amount: 440 },
      { district: 'station', service: 'identity', amount: 490 },
      { district: 'industry', service: 'identity', amount: 340 },
      { district: 'port', service: 'identity', amount: 200 },
    ],
    target: { coverage: 0.96, latencyMs: 100, budget: 130 },
    events: [],
  },
  {
    id: 6,
    chapter: 2,
    title: 'Резервный контур',
    subtitle: 'Скорая не гаснет',
    brief:
      'На учениях город отключает питание диспетчерской скорой. Обычный узел теряет 90% ёмкости на три часа. Резервный контур переживает отключение. Поставь два узла, свяжи районы и включи резерв хотя бы там, где ходят вызовы.',
    objective: 'Пережить отключение и сохранить покрытие 95%.',
    mechanic: 'Резервный контур',
    hint: 'Резерв спасает только от отключения питания. Обрыв магистрали он не лечит.',
    debrief:
      'Резерв — страховка на случай отключения. Она стоит 8 кредитов и не добавляет ёмкости в обычный день.',
    features: ['links', 'boost', 'reserve'],
    palette: [{ kind: 'emergency', limit: 2 }],
    demand: [
      { district: 'center', service: 'emergency', amount: 270 },
      { district: 'river', service: 'emergency', amount: 200 },
      { district: 'station', service: 'emergency', amount: 230 },
      { district: 'industry', service: 'emergency', amount: 190 },
      { district: 'port', service: 'emergency', amount: 160 },
    ],
    target: { coverage: 0.95, latencyMs: 170, budget: 130 },
    events: [
      {
        kind: 'brownout',
        atTick: 5,
        duration: 3,
        service: 'emergency',
        capacityMultiplier: 0.1,
        label: 'Отключение питания диспетчерской',
      },
    ],
  },
  {
    id: 7,
    chapter: 2,
    title: 'Обрыв на Вокзал',
    subtitle: 'Локальный узел переживает обрыв',
    brief:
      'В 14:00 экскаватор рвёт оптику на Вокзал. Четыре часа район видит только локальный узел. Поставь диспетчера прямо на Вокзале: магистраль не спасёт, если её обрежут. Остальные районы соедини через Центр.',
    objective: 'Сохранить покрытие 95%, когда Вокзал отрезан.',
    mechanic: 'Обрыв магистрали',
    hint: 'Локальный узел в Вокзале продолжает работать даже без связи с городом.',
    debrief:
      'Сеть без локальной точки — одна авария до отключения района. Держи критичный район на своём узле.',
    features: ['links', 'boost', 'reserve'],
    palette: [{ kind: 'transport', limit: 2 }],
    demand: [
      { district: 'center', service: 'transport', amount: 450 },
      { district: 'river', service: 'transport', amount: 350 },
      { district: 'station', service: 'transport', amount: 500 },
      { district: 'industry', service: 'transport', amount: 300 },
    ],
    target: { coverage: 0.95, latencyMs: 160, budget: 108 },
    events: [
      {
        kind: 'isolate',
        atTick: 7,
        duration: 4,
        district: 'station',
        label: 'Обрыв оптики на Вокзал',
      },
    ],
  },
  {
    id: 8,
    chapter: 2,
    title: 'Доступность по расписанию',
    subtitle: 'Три сервиса, пять районов',
    brief:
      'Аудит доступности: каждый сервис должен работать без приложения. Один узел «Ключа», два диспетчера и запись к врачу. Включи доступный канал на всех узлах и соедини пять районов так, чтобы заявки не застревали в очереди.',
    objective: 'Три сервиса, доступность 90%, покрытие 96%.',
    mechanic: 'Доступность в масштабе',
    hint: 'Пять районов и четыре магистрали. Начни с кольца вокруг Центра, затем добавь Порт.',
    debrief:
      'Доступность масштабируется вместе с сетью: канал нужен каждому узлу, который касается людей.',
    features: ['links', 'boost', 'access'],
    palette: [
      { kind: 'identity', limit: 1 },
      { kind: 'transport', limit: 2 },
      { kind: 'health', limit: 1 },
    ],
    demand: [
      { district: 'center', service: 'identity', amount: 350 },
      { district: 'river', service: 'identity', amount: 200 },
      { district: 'station', service: 'identity', amount: 200 },
      { district: 'industry', service: 'identity', amount: 150 },
      { district: 'center', service: 'transport', amount: 400 },
      { district: 'river', service: 'transport', amount: 200 },
      { district: 'station', service: 'transport', amount: 300 },
      { district: 'industry', service: 'transport', amount: 200 },
      { district: 'port', service: 'transport', amount: 100 },
      { district: 'center', service: 'health', amount: 250 },
      { district: 'river', service: 'health', amount: 150 },
      { district: 'station', service: 'health', amount: 200 },
    ],
    target: { coverage: 0.96, latencyMs: 140, accessibility: 0.9, budget: 176 },
    events: [],
  },
  {
    id: 9,
    chapter: 3,
    title: 'Красная кнопка',
    subtitle: 'Шифрованный контур',
    brief:
      'Ночью кто-то вошёл в контур. На четыре часа незашифрованные узлы теряют 75% ёмкости. Включи шифрованный контур у каждого узла, который обслуживает город. Контур стоит 6 кредитов и дешевле, чем утечка.',
    objective: 'Не потерять покрытие во время утечки.',
    mechanic: 'Шифрованный контур',
    hint: 'Достаточно одного незашифрованного узла, чтобы проверка безопасности провалилась и покрытие просело.',
    debrief:
      'Шифрование — не только галочка. Во время инцидента незащищённый узел теряет ёмкость на глазах.',
    features: ['links', 'boost', 'access', 'reserve', 'secure'],
    palette: [
      { kind: 'identity', limit: 2 },
      { kind: 'payments', limit: 1 },
      { kind: 'health', limit: 1 },
    ],
    demand: [
      { district: 'center', service: 'identity', amount: 500 },
      { district: 'river', service: 'identity', amount: 300 },
      { district: 'station', service: 'identity', amount: 400 },
      { district: 'industry', service: 'identity', amount: 200 },
      { district: 'center', service: 'payments', amount: 300 },
      { district: 'river', service: 'payments', amount: 200 },
      { district: 'station', service: 'payments', amount: 200 },
      { district: 'industry', service: 'payments', amount: 150 },
      { district: 'center', service: 'health', amount: 220 },
      { district: 'river', service: 'health', amount: 160 },
      { district: 'station', service: 'health', amount: 200 },
    ],
    target: {
      coverage: 0.95,
      latencyMs: 150,
      security: 0.92,
      budget: 168,
    },
    events: [
      {
        kind: 'breach',
        atTick: 5,
        duration: 4,
        capacityMultiplier: 0.25,
        label: 'Утечка в незашифрованном контуре',
      },
    ],
  },
  {
    id: 10,
    chapter: 3,
    title: 'Секвестр',
    subtitle: 'Снести лишнее',
    brief:
      'Совет урезал бюджет до 186 кредитов, а в наследство осталась сеть на 225. Снеси лишние узлы и собери стек заново: кэш в Центре дешевле ещё одного «Ключа». Затем переживи вечернюю волну платежей.',
    objective: 'Сократить сеть под бюджет 186 и сохранить покрытие.',
    mechanic: 'Секвестр сметы',
    hint: 'Начни с удаления лишнего «Ключа» и лишних магистралей. Кэш снимает нагрузку с самого дорогого узла.',
    debrief:
      'Секвестр — это архитектура. Лишний узел не спасает, если за него нечем платить.',
    features: ['links', 'boost', 'access'],
    palette: [
      { kind: 'identity', limit: 3 },
      { kind: 'payments', limit: 2 },
      { kind: 'health', limit: 2 },
      { kind: 'cache', limit: 1 },
    ],
    demand: [
      { district: 'center', service: 'identity', amount: 400 },
      { district: 'river', service: 'identity', amount: 300 },
      { district: 'station', service: 'identity', amount: 300 },
      { district: 'industry', service: 'identity', amount: 200 },
      { district: 'center', service: 'payments', amount: 250 },
      { district: 'river', service: 'payments', amount: 150 },
      { district: 'station', service: 'payments', amount: 200 },
      { district: 'port', service: 'payments', amount: 100 },
      { district: 'center', service: 'health', amount: 200 },
      { district: 'river', service: 'health', amount: 150 },
      { district: 'station', service: 'health', amount: 150 },
    ],
    target: { coverage: 0.95, latencyMs: 140, accessibility: 0.85, budget: 186 },
    events: [
      {
        kind: 'spike',
        atTick: 7,
        duration: 2,
        service: 'payments',
        multiplier: 1.5,
        label: 'Вечерняя волна платежей',
      },
    ],
    startingBuildings: [
      { kind: 'identity', district: 'center' },
      { kind: 'identity', district: 'river', boost: true, accessible: true },
      { kind: 'identity', district: 'station', accessible: true },
      { kind: 'payments', district: 'center', accessible: true },
      { kind: 'payments', district: 'station', accessible: true },
      { kind: 'health', district: 'center', boost: true, accessible: true },
      { kind: 'health', district: 'river', accessible: true },
    ],
    startingLinks: [
      ['center', 'river'],
      ['center', 'station'],
      ['center', 'industry'],
      ['station', 'port'],
      ['river', 'industry'],
    ],
  },
  {
    id: 11,
    chapter: 3,
    title: 'Аудит',
    subtitle: 'Все цели сразу',
    brief:
      'Полный аудит: покрытие, задержка, доступность и шифрование. В 10:00 — утечка, в 13:00 — обрыв связи с Заречьем. Один узел держи в Заречье, остальные накроют город через магистрали. Смета — 270 кредитов.',
    objective: 'Пройти все пять проверок аудита.',
    mechanic: 'Полный аудит',
    hint: 'Локальный узел в Заречье переживёт обрыв. Незашифрованный или недоступный узел провалит аудит.',
    debrief:
      'Аудит не прощает компромиссов: безопасность, доступность и покрытие считаются от всех заявок.',
    features: ['links', 'boost', 'access', 'reserve', 'secure'],
    palette: [
      { kind: 'identity', limit: 2 },
      { kind: 'payments', limit: 2 },
      { kind: 'health', limit: 1 },
    ],
    demand: [
      { district: 'center', service: 'identity', amount: 500 },
      { district: 'river', service: 'identity', amount: 300 },
      { district: 'station', service: 'identity', amount: 400 },
      { district: 'industry', service: 'identity', amount: 300 },
      { district: 'center', service: 'payments', amount: 300 },
      { district: 'river', service: 'payments', amount: 200 },
      { district: 'station', service: 'payments', amount: 250 },
      { district: 'port', service: 'payments', amount: 200 },
      { district: 'center', service: 'health', amount: 220 },
      { district: 'river', service: 'health', amount: 160 },
      { district: 'station', service: 'health', amount: 180 },
    ],
    target: {
      coverage: 0.96,
      latencyMs: 145,
      accessibility: 0.92,
      security: 0.95,
      budget: 270,
    },
    events: [
      {
        kind: 'breach',
        atTick: 4,
        duration: 4,
        capacityMultiplier: 0.25,
        label: 'Утечка в контуре',
      },
      {
        kind: 'isolate',
        atTick: 7,
        duration: 2,
        district: 'river',
        label: 'Обрыв связи с Заречьем',
      },
    ],
  },
  {
    id: 12,
    chapter: 3,
    title: 'Город без сервисов',
    subtitle: 'Босс: собрать стек с нуля',
    brief:
      'Все шесть сервисов лежат: в наследство остались только районы и пустая смета. Подними город с нуля: по узлу на сервис, магистрали в кольцо, резерв для скорой и шифрование. В течение дня — отключение, утечка и обрыв на Севере.',
    objective: 'Поднять все сервисы и пережить три события.',
    mechanic: 'Босс: полный стек',
    hint: 'Один усиленный узел на сервис дешевле двух обычных. Кольцо из пяти магистралей соединит все шесть районов.',
    debrief:
      'Город держится на ёмкости, связности, доступности и безопасности одновременно. Это и есть Civic Stack.',
    features: ['links', 'boost', 'access', 'reserve', 'secure'],
    palette: [
      { kind: 'identity', limit: 1 },
      { kind: 'payments', limit: 1 },
      { kind: 'transport', limit: 1 },
      { kind: 'health', limit: 1 },
      { kind: 'education', limit: 1 },
      { kind: 'emergency', limit: 1 },
      { kind: 'cache', limit: 1 },
    ],
    demand: [
      { district: 'center', service: 'identity', amount: 300 },
      { district: 'river', service: 'identity', amount: 250 },
      { district: 'station', service: 'identity', amount: 250 },
      { district: 'industry', service: 'identity', amount: 200 },
      { district: 'port', service: 'identity', amount: 150 },
      { district: 'north', service: 'identity', amount: 200 },
      { district: 'center', service: 'payments', amount: 250 },
      { district: 'river', service: 'payments', amount: 200 },
      { district: 'station', service: 'payments', amount: 200 },
      { district: 'port', service: 'payments', amount: 150 },
      { district: 'north', service: 'payments', amount: 150 },
      { district: 'center', service: 'transport', amount: 200 },
      { district: 'river', service: 'transport', amount: 180 },
      { district: 'station', service: 'transport', amount: 220 },
      { district: 'industry', service: 'transport', amount: 160 },
      { district: 'port', service: 'transport', amount: 130 },
      { district: 'north', service: 'transport', amount: 120 },
      { district: 'center', service: 'health', amount: 170 },
      { district: 'river', service: 'health', amount: 130 },
      { district: 'station', service: 'health', amount: 160 },
      { district: 'industry', service: 'health', amount: 100 },
      { district: 'north', service: 'health', amount: 90 },
      { district: 'center', service: 'education', amount: 180 },
      { district: 'river', service: 'education', amount: 120 },
      { district: 'station', service: 'education', amount: 130 },
      { district: 'industry', service: 'education', amount: 120 },
      { district: 'north', service: 'education', amount: 100 },
      { district: 'center', service: 'emergency', amount: 120 },
      { district: 'river', service: 'emergency', amount: 100 },
      { district: 'station', service: 'emergency', amount: 110 },
      { district: 'industry', service: 'emergency', amount: 90 },
      { district: 'port', service: 'emergency', amount: 80 },
      { district: 'north', service: 'emergency', amount: 70 },
    ],
    target: {
      coverage: 0.95,
      latencyMs: 165,
      accessibility: 0.85,
      security: 0.9,
      budget: 404,
    },
    events: [
      {
        kind: 'brownout',
        atTick: 4,
        duration: 3,
        service: 'emergency',
        capacityMultiplier: 0.1,
        label: 'Отключение питания скорой',
      },
      {
        kind: 'breach',
        atTick: 7,
        duration: 4,
        capacityMultiplier: 0.25,
        label: 'Утечка в контуре',
      },
      {
        kind: 'isolate',
        atTick: 8,
        duration: 3,
        district: 'north',
        label: 'Обрыв связи с Северным',
      },
    ],
  },
]

export function getCivicLevel(id: number): Level | undefined {
  return civicLevels.find((level) => level.id === id)
}

export function chapterLevels(chapter: Chapter): Level[] {
  return civicLevels.filter((level) => level.chapter === chapter)
}

export function districtById(id: District['id']): District {
  return district(id)
}

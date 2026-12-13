/**
 * Bridge the Gap — pure campaign model.
 *
 * The loop stays the same: read the listener, pick 3–5 tiles, and hear the
 * message come back as a retelling. Three chapters add one rule each:
 *
 *   1. concern  — the support tile must answer a visible concern icon.
 *   2. answer   — the listener objects; pick the strong answer tile, not the
 *                 comfortable one.
 *   3. council  — two stakeholders with two asks; one message must carry both.
 *
 * Level 12 is the boss and combines the answer and council rules.
 */

export const TOTAL_LEVELS = 12
export const MAX_STARS = TOTAL_LEVELS * 3
export const MIN_TILES = 3
export const TARGET = 80
export const PENALTY_MS = 5000

export type ChapterId = 1 | 2 | 3
export type TwistId = 'concern' | 'answer' | 'council'
export type Phase = 'pick' | 'explaining' | 'clear' | 'failed'
export type Mood = 'thought' | 'neutral' | 'happy' | 'confused' | 'annoyed'

export type Reason =
  | 'clear'
  | 'missingCore'
  | 'missingSupport'
  | 'missingAsk'
  | 'jargon'
  | 'noise'
  | 'unanswered'
  | 'weakAnswer'

export type TileRole =
  | 'core'
  | 'support'
  | 'ask'
  | 'ask2'
  | 'answer'
  | 'detail'
  | 'jargon'
  | 'noise'

export type Glyph =
  | 'gauge'
  | 'fuse'
  | 'clock'
  | 'calendar'
  | 'chart'
  | 'coin'
  | 'receipt'
  | 'car'
  | 'hourglass'
  | 'gate'
  | 'cloud'
  | 'rocket'
  | 'lock'
  | 'phone'
  | 'sms'
  | 'key'
  | 'shield'
  | 'question'
  | 'warning'
  | 'switch'
  | 'stamp'
  | 'check'

export type Tile = {
  id: string
  label: string
  glyph: Glyph
  role: TileRole
  /** Support tile: the concern icon it answers. */
  answers?: Glyph
  /** Answer tile: a strong reply keeps the room, a weak one loses it. */
  quality?: 'strong' | 'weak'
}

export type Audience = {
  name: string
  role: string
  tag: string
  gender: 'm' | 'f'
  outfit: number
  outfitDark: number
  skin: number
  hair: number
  hairStyle: 'short' | 'gray' | 'bun'
  glasses: boolean
  pearls: boolean
  tie: boolean
}

export type SecondStakeholder = {
  name: string
  role: string
  tag: string
  gender: 'm' | 'f'
  concern: Glyph[]
}

export type Level = {
  id: number
  chapter: ChapterId
  audience: Audience
  /** Council levels add a second listener with a second ask. */
  second?: SecondStakeholder
  goal: string
  seconds: number
  maxTiles: number
  tiles: Tile[]
  retell: Record<Reason, string>
  concern: Glyph[]
  action: string
  prop: 'switch' | 'stamp' | 'phone'
  /** The clean answer used by tests and by the hint path. */
  intended: string[]
  boss?: boolean
}

export type Verdict = {
  reason: Reason
  score: number
  success: boolean
}

export const CHAPTERS: Array<{
  id: ChapterId
  name: string
  short: string
  twist: TwistId
  twistLabel: string
}> = [
  { id: 1, name: 'СЛУШАЙ', short: 'LISTEN', twist: 'concern', twistLabel: 'ЗАМЕТЬ ВОЗРАЖЕНИЕ' },
  { id: 2, name: 'ВОЗРАЖЕНИЕ', short: 'OBJECTION', twist: 'answer', twistLabel: 'ОТВЕТЬ ПО СУТИ' },
  { id: 3, name: 'СОВЕТ', short: 'COUNCIL', twist: 'council', twistLabel: 'ДВА ГОЛОСА' },
]

const T = (
  id: string,
  label: string,
  glyph: Glyph,
  role: TileRole,
  extra: Pick<Tile, 'answers' | 'quality'> = {},
): Tile => ({ id, label, glyph, role, ...extra })

const AUDIENCE = (
  name: string,
  role: string,
  tag: string,
  gender: 'm' | 'f',
  outfit: number,
  outfitDark: number,
  skin: number,
  hair: number,
  hairStyle: Audience['hairStyle'],
  glasses = false,
  pearls = false,
  tie = false,
): Audience => ({
  name,
  role,
  tag,
  gender,
  outfit,
  outfitDark,
  skin,
  hair,
  hairStyle,
  glasses,
  pearls,
  tie,
})

export const LEVELS: Level[] = [
  {
    id: 1,
    chapter: 1,
    audience: AUDIENCE(
      'Тимур',
      'ведущий инженер платформы',
      'ИНЖЕНЕР',
      'm',
      0x0e6f6b,
      0x0a4f4c,
      0xd9a77c,
      0x2a211b,
      'short',
    ),
    goal: 'Тимур включает лимит до пятницы.',
    seconds: 60,
    maxTiles: 4,
    concern: ['rocket', 'warning'],
    tiles: [
      T('limit', '10k в минуту', 'gauge', 'core'),
      T('flag', 'Флаг на выкатку', 'rocket', 'support', { answers: 'rocket' }),
      T('load', 'График нагрузки', 'chart', 'support', { answers: 'chart' }),
      T('friday', 'К пятнице', 'clock', 'ask'),
      T('grace', '30 дней на миграцию', 'calendar', 'detail'),
      T('p99', 'p99', 'chart', 'jargon'),
      T('price', 'Цена', 'coin', 'noise'),
    ],
    intended: ['limit', 'flag', 'friday', 'grace'],
    retell: {
      clear: 'Потолок на ключ и флаг на выкатку. К пятнице обновлю SDK.',
      missingCore: 'Я не понял главного. Что именно меняется с API?',
      missingSupport: 'Вы не сняли мой страх перед выкаткой. А если релиз сломается?',
      missingAsk: 'Механизм понял. Но что от меня требуется до пятницы?',
      jargon: 'p99 и 429… Это рефакторинг? Тогда релиз не трогаю.',
      noise: 'Цена? Это к финансам. А про лимит я так и не понял.',
      unanswered: 'Вы не ответили на мой вопрос о риске.',
      weakAnswer: 'Ответ звучит как отписка. Мне нужен план на сбой.',
    },
    action: 'Лимит включён.',
    prop: 'switch',
  },
  {
    id: 2,
    chapter: 1,
    audience: AUDIENCE(
      'Аркадий',
      'финансовый директор',
      'ФИНАНСЫ',
      'm',
      0x2d5d89,
      0x22466a,
      0xe0b48e,
      0x8d8b84,
      'gray',
      true,
      false,
      true,
    ),
    goal: 'Аркадий даёт две недели на сжатие счёта.',
    seconds: 60,
    maxTiles: 4,
    concern: ['chart', 'coin'],
    tiles: [
      T('bill', 'Счёт +18%', 'receipt', 'core'),
      T('spikes', 'График пиков', 'chart', 'support', { answers: 'chart' }),
      T('office', 'Новый офис', 'stamp', 'support', { answers: 'stamp' }),
      T('weeks', '2 недели', 'hourglass', 'ask'),
      T('cap', 'Порог 10%', 'gate', 'detail'),
      T('cdn', 'CDN', 'cloud', 'jargon'),
      T('deploy', 'Деплой', 'rocket', 'noise'),
    ],
    intended: ['bill', 'spikes', 'weeks', 'cap'],
    retell: {
      clear: 'Счёт вырос из-за пиков. Две недели на сжатие и порог 10%.',
      missingCore: 'Я не увидел главного. Что случилось со счётом?',
      missingSupport: 'Счёт растёт, а причины не вижу. Значит, режем бюджет на треть?',
      missingAsk: 'Причина ясна. Что именно вы просите и на какой срок?',
      jargon: 'CDN, деплой… Это заявка в инфраструктуру. Бюджета не будет.',
      noise: 'Деплой? Это не про деньги. Вернитесь с цифрами.',
      unanswered: 'Вы не ответили, почему счёт вырос именно сейчас.',
      weakAnswer: '«Так вышло» — не объяснение. Мне нужна причина.',
    },
    action: 'Две недели утверждены.',
    prop: 'stamp',
  },
  {
    id: 3,
    chapter: 1,
    audience: AUDIENCE(
      'Нина Павловна',
      'председатель совета дома',
      'КЛИЕНТ',
      'f',
      0x7b4a5e,
      0x5f3849,
      0xe8c2a8,
      0xc9c5ba,
      'bun',
      true,
      true,
    ),
    goal: 'Нина подтверждает номер сегодня.',
    seconds: 60,
    maxTiles: 4,
    concern: ['phone', 'question'],
    tiles: [
      T('lock', 'Второй замок', 'lock', 'core'),
      T('phone', 'Свой телефон', 'phone', 'support', { answers: 'phone' }),
      T('paper', 'Бумажный код', 'stamp', 'support', { answers: 'stamp' }),
      T('today', 'Сегодня', 'calendar', 'ask'),
      T('app', 'Без приложения', 'key', 'detail'),
      T('totp', 'TOTP', 'shield', 'jargon'),
      T('tariff', 'Тариф', 'receipt', 'noise'),
    ],
    intended: ['lock', 'phone', 'today', 'app'],
    retell: {
      clear: 'Второй замок: код только на ваш телефон. Подтвердите номер сегодня.',
      missingCore: 'Я не поняла главного. Что именно вы предлагаете?',
      missingSupport: 'Код на телефон? А по звонку его спрашивать будут?',
      missingAsk: 'Защита понятна. А что мне сделать сегодня?',
      jargon: 'TOTP и резервные коды… Мне ставить ещё одно приложение?',
      noise: 'Тариф? Сколько это будет стоить нашей квартире?',
      unanswered: 'Вы не ответили, что делать, если телефон потеряется.',
      weakAnswer: '«Разберёмся» — не ответ. Мне нужен понятный план.',
    },
    action: 'Номер подтверждён.',
    prop: 'phone',
  },
  {
    id: 4,
    chapter: 1,
    audience: AUDIENCE(
      'Марта',
      'руководитель поддержки',
      'ПОДДЕРЖКА',
      'f',
      0x3f6b57,
      0x2f5242,
      0xd6a17e,
      0x4a3428,
      'bun',
      false,
      false,
      false,
    ),
    goal: 'Марта переводит поддержку на один вход.',
    seconds: 65,
    maxTiles: 4,
    concern: ['clock', 'warning'],
    tiles: [
      T('entry', 'Один вход', 'key', 'core'),
      T('buddy', 'Дежурный рядом', 'shield', 'support', { answers: 'warning' }),
      T('chat', 'Ещё один чат', 'sms', 'support', { answers: 'sms' }),
      T('wednesday', 'К среде', 'calendar', 'ask'),
      T('template', 'Шаблон ответа', 'check', 'detail'),
      T('sla', 'SLA 99,9', 'chart', 'jargon'),
      T('rules', 'Регламент', 'stamp', 'noise'),
    ],
    intended: ['entry', 'buddy', 'wednesday', 'template'],
    retell: {
      clear: 'Один вход и дежурный рядом. К среде переведём поддержку.',
      missingCore: 'Я не поняла, что меняется в работе поддержки.',
      missingSupport: 'Дежурный рядом — хорошо. Но кто подстрахует в пик?',
      missingAsk: 'Идея ясна. Что я должна сделать к среде?',
      jargon: 'SLA 99,9 — это метрика. А людям что делать?',
      noise: 'Регламент? У нас их уже семь. Вернитесь к входу.',
      unanswered: 'Вы не ответили, что будет в пиковый час.',
      weakAnswer: '«Справимся» — не ответ. Мне нужен дежурный.',
    },
    action: 'Поддержка перешла.',
    prop: 'switch',
  },
  {
    id: 5,
    chapter: 2,
    audience: AUDIENCE(
      'Олег',
      'офицер безопасности',
      'БЕЗОПАСНОСТЬ',
      'm',
      0x34485f,
      0x243447,
      0xe3b48c,
      0x241d18,
      'short',
      false,
      false,
      true,
    ),
    goal: 'Олег пропускает пилот к аудиту.',
    seconds: 60,
    maxTiles: 5,
    concern: ['lock', 'warning'],
    tiles: [
      T('keys', 'Два ключа', 'lock', 'core'),
      T('shift', 'Ключ на смену', 'key', 'support', { answers: 'lock' }),
      T('chatpass', 'Пароль в чат', 'sms', 'support', { answers: 'sms' }),
      T('audit', 'До аудита', 'calendar', 'ask'),
      T('failclose', 'Сбой не откроет дверь', 'shield', 'answer', { quality: 'strong' }),
      T('everyone', 'Все так делают', 'check', 'answer', { quality: 'weak' }),
      T('mfa', 'MFA', 'gate', 'jargon'),
      T('fine', 'Штраф', 'receipt', 'noise'),
    ],
    intended: ['keys', 'shift', 'audit', 'failclose'],
    retell: {
      clear: 'Два ключа и ключ на смену. Сбой не откроет дверь. До аудита закроем доступ.',
      missingCore: 'Я не понял, что именно вы включаете.',
      missingSupport: 'Ключ на смену — не ответ на мой страх. Кто отвечает за доступ?',
      missingAsk: 'Схема понятна. Что нужно до аудита?',
      jargon: 'MFA — это термин. Мне нужен сценарий сбоя.',
      noise: 'Штраф? Это следствие. Я спрашиваю про доступ.',
      unanswered: 'Вы не ответили, что будет при сбое.',
      weakAnswer: '«Все так делают» — не ответ. Мне нужен контроль.',
    },
    action: 'Пилот допущен.',
    prop: 'stamp',
  },
  {
    id: 6,
    chapter: 2,
    audience: AUDIENCE(
      'Дина',
      'директор по продажам',
      'ПРОДАЖИ',
      'f',
      0x8a4d3c,
      0x6b3a2d,
      0xeac3a6,
      0x6b4a2e,
      'bun',
      false,
      false,
      false,
    ),
    goal: 'Дина берёт пилот в квартал.',
    seconds: 60,
    maxTiles: 5,
    concern: ['coin', 'chart'],
    tiles: [
      T('pilot', 'Пилот на месяц', 'hourglass', 'core'),
      T('discount', 'Скидка на пилот', 'coin', 'support', { answers: 'coin' }),
      T('tariff', 'Новый тариф', 'receipt', 'support', { answers: 'receipt' }),
      T('quarter', 'К кварталу', 'calendar', 'ask'),
      T('revenue', 'Считаем по выручке', 'chart', 'answer', { quality: 'strong' }),
      T('trust', 'Поверьте мне', 'check', 'answer', { quality: 'weak' }),
      T('cac', 'CAC', 'chart', 'jargon'),
      T('brand', 'Бренд', 'rocket', 'noise'),
    ],
    intended: ['pilot', 'discount', 'quarter', 'revenue'],
    retell: {
      clear: 'Пилот на месяц со скидкой. Считаем по выручке, итог к кварталу.',
      missingCore: 'Я не поняла, что вы предлагаете продавать.',
      missingSupport: 'Скидка — это цена. А как это поможет моей воронке?',
      missingAsk: 'Идея понятна. Что я подписываю к кварталу?',
      jargon: 'CAC — это метрика. Мне нужен эффект на выручку.',
      noise: 'Бренд? Это не моя задача. Вернитесь с пилотом.',
      unanswered: 'Вы не ответили, как пилот повлияет на выручку.',
      weakAnswer: '«Поверьте мне» — не аргумент. Где цифры?',
    },
    action: 'Пилот в плане.',
    prop: 'stamp',
  },
  {
    id: 7,
    chapter: 2,
    audience: AUDIENCE(
      'Вера',
      'заведующая отделением',
      'ВРАЧ',
      'f',
      0x4b6f86,
      0x355165,
      0xe6bfa3,
      0x8f8b83,
      'gray',
      true,
      false,
      false,
    ),
    goal: 'Вера включает одну кнопку в отделении.',
    seconds: 65,
    maxTiles: 5,
    concern: ['clock', 'phone'],
    tiles: [
      T('button', 'Одна кнопка', 'switch', 'core'),
      T('call', 'Звонок дежурному', 'phone', 'support', { answers: 'phone' }),
      T('paper', 'Бумажный журнал', 'stamp', 'support', { answers: 'stamp' }),
      T('week', 'С этой недели', 'calendar', 'ask'),
      T('nodata', 'Нет данных — нет доступа', 'shield', 'answer', { quality: 'strong' }),
      T('later', 'Потом обучим', 'check', 'answer', { quality: 'weak' }),
      T('sso', 'SSO', 'key', 'jargon'),
      T('report', 'Отчётность', 'chart', 'noise'),
    ],
    intended: ['button', 'call', 'week', 'nodata'],
    retell: {
      clear: 'Одна кнопка и звонок дежурному. Без данных доступа нет. С этой недели.',
      missingCore: 'Я не поняла, что нажимать в смене.',
      missingSupport: 'Звонок дежурному — хорошо. Но что с бумажным журналом?',
      missingAsk: 'Кнопка понятна. С какого дня её включать?',
      jargon: 'SSO — это система. Мне нужна одна кнопка.',
      noise: 'Отчётность? Это не к пациенту. Вернитесь к кнопке.',
      unanswered: 'Вы не ответили, что будет, если врач забудет пароль.',
      weakAnswer: '«Потом обучим» — не ответ. Люди уже в смене.',
    },
    action: 'Кнопка включена.',
    prop: 'switch',
  },
  {
    id: 8,
    chapter: 2,
    audience: AUDIENCE(
      'Руслан',
      'начальник смены',
      'СМЕНА',
      'm',
      0x6b5136,
      0x4f3b27,
      0xd6a47c,
      0x2f2620,
      'short',
      false,
      false,
      true,
    ),
    goal: 'Руслан принимает новый экран к утру.',
    seconds: 65,
    maxTiles: 5,
    concern: ['clock', 'warning'],
    tiles: [
      T('screen', 'Один экран', 'gauge', 'core'),
      T('planb', 'План Б на смену', 'shield', 'support', { answers: 'warning' }),
      T('table', 'Ещё одна таблица', 'chart', 'support', { answers: 'chart' }),
      T('morning', 'К утру', 'clock', 'ask'),
      T('rollback', 'Откат за минуту', 'switch', 'answer', { quality: 'strong' }),
      T('safe', 'Ничего не сломается', 'check', 'answer', { quality: 'weak' }),
      T('rollbackterm', 'Rollback', 'key', 'jargon'),
      T('bonus', 'Премия', 'coin', 'noise'),
    ],
    intended: ['screen', 'planb', 'morning', 'rollback'],
    retell: {
      clear: 'Один экран и план Б. Откат за минуту. К утру смена готова.',
      missingCore: 'Я не понял, что именно появится на экране.',
      missingSupport: 'План Б — слово. Кто нажмёт его в три часа ночи?',
      missingAsk: 'Экран понятен. Что должно быть готово к утру?',
      jargon: 'Rollback — это термин. Мне нужна кнопка и минута.',
      noise: 'Премия? Это не про смену. Вернитесь к экрану.',
      unanswered: 'Вы не ответили, что делать, если экран зависнет.',
      weakAnswer: '«Ничего не сломается» — не план. Мне нужен откат.',
    },
    action: 'Смена приняла.',
    prop: 'switch',
  },
  {
    id: 9,
    chapter: 3,
    audience: AUDIENCE(
      'Лена',
      'продакт релиза',
      'ПРОДУКТ',
      'f',
      0x7a5a8c,
      0x5c426c,
      0xe8c0a4,
      0x3c2b24,
      'bun',
      false,
      false,
      false,
    ),
    second: {
      name: 'Павел',
      role: 'лид поддержки',
      tag: 'ПОДДЕРЖКА',
      gender: 'm',
      concern: ['phone', 'warning'],
    },
    goal: 'Лена и Павел берут релиз в четверг.',
    seconds: 65,
    maxTiles: 5,
    concern: ['clock', 'chart'],
    tiles: [
      T('release', 'Релиз в четверг', 'rocket', 'core'),
      T('window', 'Окно отката', 'clock', 'support', { answers: 'clock' }),
      T('speed', 'Бонус за скорость', 'coin', 'support', { answers: 'coin' }),
      T('date', 'Лена: дата', 'calendar', 'ask'),
      T('script', 'Павел: скрипт', 'phone', 'ask2'),
      T('checklist', 'Чек-лист', 'check', 'detail'),
      T('canary', 'Canary', 'key', 'jargon'),
      T('slide', 'Слайд', 'chart', 'noise'),
    ],
    intended: ['release', 'window', 'date', 'script', 'checklist'],
    retell: {
      clear: 'Релиз в четверг, окно отката. Лена получает дату, Павел — скрипт.',
      missingCore: 'Мы не поняли, что именно выходит в четверг.',
      missingSupport: 'Окно отката — хорошо. Но кто им воспользуется?',
      missingAsk: 'Дата есть, а скрипт для поддержки — нет. Один из нас не готов.',
      jargon: 'Canary — это термин. Нам нужны дата и скрипт.',
      noise: 'Слайд? Мы не на защите. Вернитесь к релизу.',
      unanswered: 'Вы не ответили, что делать, если релиз пойдёт не так.',
      weakAnswer: '«Разберёмся» — не ответ. Нам нужен план на двоих.',
    },
    action: 'Релиз согласован.',
    prop: 'switch',
  },
  {
    id: 10,
    chapter: 3,
    audience: AUDIENCE(
      'Борис',
      'финансовый директор',
      'ФИНАНСЫ',
      'm',
      0x2f5570,
      0x223e52,
      0xdfb08a,
      0x8b8880,
      'gray',
      true,
      false,
      true,
    ),
    second: {
      name: 'Аня',
      role: 'технический директор',
      tag: 'ТЕХ',
      gender: 'f',
      concern: ['clock', 'warning'],
    },
    goal: 'Борис и Аня утверждают бюджет облака.',
    seconds: 65,
    maxTiles: 5,
    concern: ['coin', 'chart'],
    tiles: [
      T('bill', 'Счёт за облако', 'receipt', 'core'),
      T('peaks', 'Пики по часам', 'chart', 'support', { answers: 'chart' }),
      T('office', 'Новый офис', 'stamp', 'support', { answers: 'stamp' }),
      T('budget', 'Борис: бюджет', 'coin', 'ask'),
      T('deadline', 'Аня: срок', 'hourglass', 'ask2'),
      T('cap', 'Порог 10%', 'gate', 'detail'),
      T('finops', 'FinOps', 'key', 'jargon'),
      T('relocate', 'Релокация', 'car', 'noise'),
    ],
    intended: ['bill', 'peaks', 'budget', 'deadline', 'cap'],
    retell: {
      clear: 'Счёт за облако, пики по часам. Борис утверждает бюджет, Аня — срок.',
      missingCore: 'Мы не поняли, за что платим.',
      missingSupport: 'Пики видны, но что с бюджетом?',
      missingAsk: 'Бюджет есть, а срока нет. Аня не может планировать.',
      jargon: 'FinOps — это функция. Нам нужны бюджет и срок.',
      noise: 'Релокация? Это другой проект. Вернитесь к облаку.',
      unanswered: 'Вы не ответили, что будет при перерасходе.',
      weakAnswer: '«Уложимся» — не ответ. Покажите порог.',
    },
    action: 'Бюджет утверждён.',
    prop: 'stamp',
  },
  {
    id: 11,
    chapter: 3,
    audience: AUDIENCE(
      'Гром',
      'инспектор регулятора',
      'РЕГУЛЯТОР',
      'm',
      0x4a4a52,
      0x33333a,
      0xd9aa84,
      0x1f1b18,
      'short',
      false,
      false,
      true,
    ),
    second: {
      name: 'Тимур',
      role: 'инженер доступа',
      tag: 'ИНЖЕНЕР',
      gender: 'm',
      concern: ['lock', 'clock'],
    },
    goal: 'Гром и Тимур закрывают доступ к журналу.',
    seconds: 70,
    maxTiles: 5,
    concern: ['stamp', 'warning'],
    tiles: [
      T('journal', 'Журнал доступа', 'receipt', 'core'),
      T('sign', 'Подпись на смену', 'stamp', 'support', { answers: 'stamp' }),
      T('dash', 'Красивый дашборд', 'chart', 'support', { answers: 'chart' }),
      T('export', 'Гром: выгрузка', 'calendar', 'ask'),
      T('access', 'Тимур: доступ', 'key', 'ask2'),
      T('retention', 'Хранение 90 дней', 'hourglass', 'detail'),
      T('siem', 'SIEM', 'cloud', 'jargon'),
      T('coffee', 'Кофе', 'coin', 'noise'),
    ],
    intended: ['journal', 'sign', 'export', 'access', 'retention'],
    retell: {
      clear: 'Журнал доступа и подпись на смену. Гром получает выгрузку, Тимур — доступ.',
      missingCore: 'Мы не поняли, какой журнал закрываем.',
      missingSupport: 'Подпись — это формальность. Кто отвечает за доступ?',
      missingAsk: 'Выгрузка есть, а доступа нет. Тимур не может работать.',
      jargon: 'SIEM — это система. Нам нужны выгрузка и доступ.',
      noise: 'Кофе? Это не к аудиту. Вернитесь к журналу.',
      unanswered: 'Вы не ответили, что будет при утечке.',
      weakAnswer: '«Закроем» — не ответ. Покажите срок и ответственного.',
    },
    action: 'Доступ закрыт.',
    prop: 'stamp',
  },
  {
    id: 12,
    chapter: 3,
    boss: true,
    audience: AUDIENCE(
      'Ирина',
      'председатель совета',
      'СОВЕТ',
      'f',
      0x6d4a62,
      0x513648,
      0xe9c4aa,
      0xb9b5a8,
      'bun',
      true,
      true,
      false,
    ),
    second: {
      name: 'Виктор',
      role: 'технический директор',
      tag: 'ТЕХ',
      gender: 'm',
      concern: ['chart', 'clock'],
    },
    goal: 'Совет утверждает пилот на два квартала.',
    seconds: 75,
    maxTiles: 5,
    concern: ['stamp', 'warning'],
    tiles: [
      T('pilot', 'Пилот на два квартала', 'calendar', 'core'),
      T('sign', 'Подпись совета', 'stamp', 'support', { answers: 'stamp' }),
      T('bonus', 'Премия за запуск', 'coin', 'support', { answers: 'coin' }),
      T('protocol', 'Ирина: протокол', 'check', 'ask'),
      T('window', 'Виктор: окно', 'clock', 'ask2'),
      T('risk', 'Риск под контролем', 'shield', 'answer', { quality: 'strong' }),
      T('trust', 'Поверьте совету', 'check', 'answer', { quality: 'weak' }),
      T('sla', 'SLA', 'chart', 'jargon'),
    ],
    intended: ['pilot', 'sign', 'protocol', 'window', 'risk'],
    retell: {
      clear:
        'Пилот на два квартала, подпись совета. Ирина получает протокол, Виктор — окно. Риск под контролем.',
      missingCore: 'Совет не понял, что именно мы запускаем.',
      missingSupport: 'Подпись есть, но тревога осталась. Кто держит риск?',
      missingAsk: 'Протокол есть, окна нет. Один голос не услышан.',
      jargon: 'SLA — это метрика. Совету нужны протокол и окно.',
      noise: 'Премия? Это не решение совета. Вернитесь к пилоту.',
      unanswered: 'Вы не ответили, что с риском.',
      weakAnswer: '«Поверьте совету» — не ответ по риску.',
    },
    action: 'Пилот утверждён.',
    prop: 'stamp',
  },
]

export const REASON_COPY: Record<Reason, string> = {
  clear: 'Поняли правильно.',
  missingCore: 'Нет главного. Они не поняли суть.',
  jargon: 'Жаргон сломал пересказ.',
  missingSupport: 'Возражение не снято. Идея пугает.',
  missingAsk: 'Нет просьбы. Они не знают, что делать.',
  noise: 'Лишнее отвлекло от главного.',
  unanswered: 'Возражение осталось без ответа.',
  weakAnswer: 'Ответ звучит как отписка.',
}

export function chapterById(id: ChapterId): (typeof CHAPTERS)[number] {
  return CHAPTERS.find((chapter) => chapter.id === id) ?? CHAPTERS[0]
}

export function twistOf(level: Level): TwistId {
  if (level.second) return 'council'
  if (level.tiles.some((tile) => tile.role === 'answer')) return 'answer'
  return 'concern'
}

export function chapterTwist(chapter: ChapterId): TwistId {
  return CHAPTERS.find((entry) => entry.id === chapter)?.twist ?? 'concern'
}

export function isBossLevel(level: Level): boolean {
  return level.id === TOTAL_LEVELS
}

export function requiresAnswer(level: Level): boolean {
  return level.tiles.some((tile) => tile.role === 'answer')
}

/**
 * Deterministic retelling check. The first failing rule names the reason, so
 * the player hears one specific cause rather than a score report.
 */
export function evaluate(level: Level, selectedIds: string[]): Verdict {
  const picked = level.tiles.filter((tile) => selectedIds.includes(tile.id))
  const roles = new Set(picked.map((tile) => tile.role))

  const core = roles.has('core')
  const supports = picked.filter((tile) => tile.role === 'support')
  const support = supports.length > 0
  const ask = roles.has('ask')
  const ask2 = roles.has('ask2')
  const concernMatch =
    support &&
    supports.every(
      (tile) => tile.answers !== undefined && level.concern.includes(tile.answers),
    )
  const strongAnswer = picked.some(
    (tile) => tile.role === 'answer' && tile.quality === 'strong',
  )
  const weakAnswer = picked.some((tile) => tile.role === 'answer' && tile.quality === 'weak')
  const details = picked.filter((tile) => tile.role === 'detail').length
  const jargon = picked.filter((tile) => tile.role === 'jargon').length
  const noise = picked.filter((tile) => tile.role === 'noise').length
  const needsAnswer = requiresAnswer(level)
  const needsSecondAsk = Boolean(level.second)

  let score = 0
  if (core) score += 45
  if (support) score += 15
  if (concernMatch) score += 5
  if (ask) score += 15
  if (needsSecondAsk && ask2) score += 10
  if (needsAnswer && strongAnswer) score += 10
  score += Math.min(details, 2) * 5
  score -= jargon * 30
  score -= noise * 15
  score -= weakAnswer ? 15 : 0
  score = Math.max(0, Math.min(100, score))

  let reason: Reason = 'clear'
  if (!core) reason = 'missingCore'
  else if (jargon > 0) reason = 'jargon'
  else if (!support || !concernMatch) reason = 'missingSupport'
  else if (weakAnswer) reason = 'weakAnswer'
  else if (needsAnswer && !strongAnswer) reason = 'unanswered'
  else if (!ask) reason = 'missingAsk'
  else if (needsSecondAsk && !ask2) reason = 'missingAsk'
  else if (noise > 0) reason = 'noise'
  else if (score < TARGET) reason = 'missingSupport'

  return {
    reason,
    score,
    success: reason === 'clear',
  }
}

/** 3 stars on the first retelling, 2 on the second, 1 for persistence. */
export function starsFor(attempts: number): number {
  if (attempts <= 1) return 3
  if (attempts === 2) return 2
  return 1
}

/** Best-score input: clarity plus time left and first-try efficiency. */
export function scoreForLevel(verdict: Verdict, timeLeftMs: number, attempts: number): number {
  const seconds = Math.max(0, Math.min(120, Math.round(timeLeftMs / 1000)))
  const efficiency = Math.max(0, 3 - attempts) * 10
  return Math.max(0, Math.round(verdict.score + seconds * 2 + efficiency))
}

export function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function tileNoun(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'плитка'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'плитки'
  return 'плиток'
}

export function scoreNoun(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'очко'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'очка'
  return 'очков'
}

export function levelById(id: number): Level | undefined {
  return LEVELS.find((level) => level.id === id)
}

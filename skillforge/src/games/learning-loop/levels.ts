import type { LearningChapter, PracticeCard, WeekLevel } from './types'

export const LEARNING_TOTAL_LEVELS = 12
export const LEARNING_TOTAL_STARS = LEARNING_TOTAL_LEVELS * 3

export const learningChapters: LearningChapter[] = [
  {
    id: 1,
    title: 'Глава 1 · Цель и время',
    subtitle: 'Недели 1–4: измеримая цель, честный час, база и первый проект.',
  },
  {
    id: 2,
    title: 'Глава 2 · Практика и петля',
    subtitle: 'Недели 5–8: слабое место, интервалы, портфолио и энергия.',
  },
  {
    id: 3,
    title: 'Глава 3 · Плато и экзамен',
    subtitle: 'Недели 9–12: плато, срывы, репетиция и финальный экзамен.',
  },
]

const theory: PracticeCard = {
  id: 'theory',
  kind: 'theory',
  title: 'Разбор темы',
  detail: 'Прочитать главу и выписать три вопроса.',
  minutes: 30,
  effect: { energy: -8, skill: 3, retention: 3, consistency: 4 },
}

const practice: PracticeCard = {
  id: 'practice',
  kind: 'practice',
  title: 'Практика 45 минут',
  detail: 'Собрать запрос с нуля, без подсказок.',
  minutes: 45,
  effect: { energy: -14, skill: 8, retention: 2, consistency: 6 },
  focus: true,
}

const build: PracticeCard = {
  id: 'build',
  kind: 'practice',
  title: 'Практика по памяти',
  detail: 'Написать запрос без конспекта и сверить с эталоном.',
  minutes: 40,
  effect: { energy: -12, skill: 7, retention: 4, consistency: 5 },
  focus: true,
}

const recall: PracticeCard = {
  id: 'recall',
  kind: 'review',
  title: 'Карточки',
  detail: 'Достать из памяти join, group by и окна.',
  minutes: 15,
  effect: { energy: -6, skill: 2, retention: 11, consistency: 5 },
}

const errors: PracticeCard = {
  id: 'errors',
  kind: 'review',
  title: 'Разбор ошибок',
  detail: 'Вернуться к двум сломанным запросам.',
  minutes: 25,
  effect: { energy: -10, skill: 4, retention: 8, consistency: 4 },
}

const teach: PracticeCard = {
  id: 'teach',
  kind: 'practice',
  title: 'Объяснить вслух',
  detail: 'Рассказать коллеге, почему запрос работает.',
  minutes: 15,
  effect: { energy: -8, skill: 5, retention: 7, consistency: 6 },
}

const rest: PracticeCard = {
  id: 'rest',
  kind: 'rest',
  title: 'Сон и прогулка',
  detail: 'Закрыть ноутбук до утра.',
  minutes: 0,
  effect: { energy: 20, skill: 0, retention: 3, consistency: 8 },
}

const walk: PracticeCard = {
  id: 'walk',
  kind: 'rest',
  title: 'Прогулка 20 минут',
  detail: 'Проветрить голову между блоками.',
  minutes: 20,
  effect: { energy: 10, skill: 0, retention: 1, consistency: 3 },
}

const cram: PracticeCard = {
  id: 'cram',
  kind: 'review',
  title: 'Зубрёжка 2 часа',
  detail: 'Повторить всё подряд перед сном.',
  minutes: 120,
  effect: { energy: -24, skill: 10, retention: -5, consistency: -3 },
}

const shallow: PracticeCard = {
  id: 'shallow',
  kind: 'theory',
  title: 'Пересмотреть знакомое',
  detail: 'Ещё раз пролистать лекцию без вопросов.',
  minutes: 40,
  effect: { energy: -7, skill: 2, retention: -2, consistency: 0 },
}

const scroll: PracticeCard = {
  id: 'scroll',
  kind: 'theory',
  title: 'Ещё одно видео',
  detail: 'Посмотреть туториал вместо практики.',
  minutes: 30,
  effect: { energy: -4, skill: 1, retention: -4, consistency: -2 },
}

const copy: PracticeCard = {
  id: 'copy',
  kind: 'practice',
  title: 'Списать решение',
  detail: 'Найти готовый запрос и вставить.',
  minutes: 30,
  effect: { energy: -9, skill: 5, retention: -6, consistency: -4 },
}

const allnighter: PracticeCard = {
  id: 'allnighter',
  kind: 'practice',
  title: 'Ночь кода',
  detail: 'Доделать проект любой ценой.',
  minutes: 180,
  effect: { energy: -34, skill: 14, retention: -8, consistency: -6 },
}

const exam: PracticeCard = {
  id: 'exam',
  kind: 'exam',
  title: 'Экзамен · защита',
  detail: 'Собрать запрос по памяти и объяснить комиссии.',
  minutes: 60,
  effect: { energy: -14, skill: 0, retention: 2, consistency: 4 },
}

function project(requiresSkill: number, title: string, detail: string): PracticeCard {
  return {
    id: 'project',
    kind: 'project',
    title,
    detail,
    minutes: 60,
    effect: { energy: -20, skill: 12, retention: 3, consistency: 7 },
    requiresSkill,
  }
}

export const learningLevels: WeekLevel[] = [
  {
    id: 1,
    chapter: 1,
    title: 'Цель, а не желание',
    objective: 'Собрать первую неделю: теория, практика и один честный отдых.',
    brief:
      'Ника учится SQL для продуктовой аналитики. На первую неделю есть три вечера и много желания. Цель семестра — 100 навыка, но сейчас важно не начать с марафона.',
    rule: '3 слота: Пн, Ср, Пт. Отдых на этой неделе обязателен.',
    slots: 3,
    slotDays: [0, 2, 4],
    baseline: { skill: 18, retention: 52, energy: 68, consistency: 42 },
    targets: { skill: 32, retention: 61, consistency: 55, efficiency: 65, par: 0.55 },
    hand: [theory, practice, recall, rest, shallow, scroll],
    dueReviews: 0,
    requiredCardId: 'rest',
    events: [
      {
        day: 2,
        title: 'Ментор написал',
        detail: '«Сначала один запрос руками, потом ещё один».',
        tone: 'good',
        effect: { retention: 2 },
      },
    ],
    hint: 'Теория работает, если рядом практика. Отдых не украдёт навык, а сохранит энергию.',
    debrief:
      'Неделя обучения — не список видео. Это короткая теория, практика по памяти и сон, который закрепляет. Пустой слот не отдых, а потерянная привычка.',
  },
  {
    id: 2,
    chapter: 1,
    title: 'Час, которого нет',
    objective: 'Уложить четыре действия в авральную неделю и не сжечь энергию.',
    brief:
      'На работе аврал: свободен только час в день. Ника хочет успеть теорию, два курса и проект. Энергии 50, а слоты уже стоят в календаре.',
    rule: '4 действия. Энергии 50 — на всё не хватит.',
    slots: 4,
    slotDays: [0, 1, 3, 5],
    baseline: { skill: 32, retention: 58, energy: 50, consistency: 46 },
    targets: { skill: 48, retention: 70, consistency: 62, efficiency: 65, par: 0.5 },
    hand: [theory, practice, recall, errors, rest, cram, scroll],
    dueReviews: 0,
    events: [
      {
        day: 3,
        title: 'Созвон затянулся',
        detail: 'Полчаса практики сгорели в рабочем чате.',
        tone: 'bad',
        effect: { energy: -6 },
      },
    ],
    hint: 'Короткая практика даёт больше, чем два пассивных видео. Сон возвращает энергию и удержание.',
    debrief:
      'В тесной неделе выигрывает не тот, кто втиснул больше, а тот, кто оставил место для восстановления. Усталость режет эффект карточек.',
  },
  {
    id: 3,
    chapter: 1,
    title: 'База без зубрёжки',
    objective: 'Закрыть старый долг повторений и поставить две точки петли.',
    brief:
      'Две темы из прошлой недели забываются. Ника собирается перечитать всё перед сном, но это не повторение. В календаре висят два просроченных возврата.',
    rule: '3 слота. Петля любит интервал, а не объём.',
    slots: 3,
    slotDays: [0, 2, 4],
    baseline: { skill: 46, retention: 54, energy: 60, consistency: 50 },
    targets: { skill: 56, retention: 66, consistency: 62, efficiency: 65, par: 0.5 },
    hand: [theory, practice, recall, errors, rest, cram, scroll],
    dueReviews: 2,
    minReviews: 2,
    events: [
      {
        day: 1,
        title: 'Знакомая прислала шпаргалку',
        detail: '«Тут всё, что нужно для собеседования».',
        tone: 'neutral',
        effect: { retention: -2 },
      },
    ],
    hint: 'Карточки возвращают память, разбор ошибок — точность. Зубрёжка даёт громкий вечер и тихую потерю.',
    debrief:
      'Повторение — это не перечитывание. Это попытка достать ответ из памяти и вернуться к нему через день и через три. Долг повторений сам не исчезает.',
  },
  {
    id: 4,
    chapter: 1,
    title: 'Первый проект',
    objective: 'Собрать отчёт для портфолио после теории и практики.',
    brief:
      'В портфолио нужен первый отчёт. Проект требует 62 навыка: если взяться раньше, он съест вечер и не даст результата. На руках 54.',
    rule: 'Проект сработает только после теории и практики.',
    slots: 4,
    slotDays: [0, 1, 3, 6],
    baseline: { skill: 54, retention: 62, energy: 58, consistency: 48 },
    targets: { skill: 74, retention: 70, consistency: 64, efficiency: 65, par: 0.55 },
    hand: [
      theory,
      practice,
      project(62, 'Мини-проект', 'Собрать отчёт по продажам для портфолио.'),
      recall,
      teach,
      rest,
      scroll,
    ],
    dueReviews: 1,
    requiredCardId: 'project',
    events: [
      {
        day: 5,
        title: 'Коллега просит показать отчёт',
        detail: 'Живой интерес лучше ещё одного туториала.',
        tone: 'good',
        effect: { retention: 3 },
      },
    ],
    hint: 'Порядок важен: сначала навык, потом проект. Пустой воскресный слот — не трагедия, если план уже собран.',
    debrief:
      'Проект — проверка навыка, а не его замена. Если взяться за него слишком рано, останется красивая папка и сломанный вечер.',
  },
  {
    id: 5,
    chapter: 2,
    title: 'Слабое место',
    objective: 'Практиковать оконные функции по памяти, а не знакомые задачи.',
    brief:
      'Практика перестала давать рост: Ника решает знакомые задачи. Слабое место — оконные функции. Нужна теория рядом с практикой по памяти.',
    rule: 'Теория и практика должны стоять рядом.',
    slots: 4,
    slotDays: [0, 2, 4, 5],
    baseline: { skill: 62, retention: 70, energy: 54, consistency: 52 },
    targets: { skill: 80, retention: 78, consistency: 66, efficiency: 65, par: 0.55 },
    hand: [theory, build, practice, teach, recall, rest, shallow],
    dueReviews: 2,
    requiredCardId: 'build',
    events: [
      {
        day: 3,
        title: 'Задача не сошлась',
        detail: 'Окно посчиталось неверно, и это раздражает.',
        tone: 'bad',
        effect: { energy: -6, retention: -2 },
      },
    ],
    hint: 'Практика по памяти сильнее повторного просмотра. Теория в тот же день даёт связь.',
    debrief:
      'Слабое место — это не «ещё раз посмотреть». Это задача, на которой ты ошибаешься, и попытка собрать её заново. Ошибка показывает, где учиться.',
  },
  {
    id: 6,
    chapter: 2,
    title: 'Петля на неделю',
    objective: 'Разнести повторения по неделе и закрыть три старых долга.',
    brief:
      'Три старых повторения висят с прошлой недели. Если поставить две точки петли подряд, это будет зубрёжка. Интервал важнее количества.',
    rule: 'Две точки петли — с интервалом минимум 2 дня.',
    slots: 4,
    slotDays: [0, 2, 4, 6],
    baseline: { skill: 76, retention: 62, energy: 60, consistency: 54 },
    targets: { skill: 86, retention: 86, consistency: 68, efficiency: 65, par: 0.5 },
    hand: [theory, practice, recall, errors, rest, cram, scroll],
    dueReviews: 3,
    minReviews: 2,
    events: [
      {
        day: 5,
        title: 'Учебная группа собралась',
        detail: 'Пять минут объяснений вслух дали больше, чем час видео.',
        tone: 'good',
        effect: { retention: 4 },
      },
    ],
    hint: 'Вторая точка петли не должна стоять в соседний день. Эхо повторений работает после каждой точки.',
    debrief:
      'Интервал создаёт усилие припоминания. Две зубрёжки подряд дают ощущение знания, но не закрепляют его. Петля должна возвращаться.',
  },
  {
    id: 7,
    chapter: 2,
    title: 'Проект в портфолио',
    objective: 'Поднять навык до 90 и собрать отчёт по воронке.',
    brief:
      'Заказчик просит отчёт по воронке. Проект требует 90 навыка, а на руках 82. Можно сначала подтянуть тему и практику, а потом браться за данные.',
    rule: '4 слота. Проект только при 90 навыка.',
    slots: 4,
    slotDays: [0, 1, 3, 6],
    baseline: { skill: 82, retention: 76, energy: 56, consistency: 52 },
    targets: { skill: 94, retention: 86, consistency: 70, efficiency: 65, par: 0.55 },
    hand: [
      theory,
      practice,
      project(90, 'Отчёт по воронке', 'Собрать проект для портфолио на реальных данных.'),
      recall,
      teach,
      rest,
      scroll,
    ],
    dueReviews: 2,
    requiredCardId: 'project',
    events: [
      {
        day: 4,
        title: 'Заказчик добавил данные',
        detail: 'Таблица стала шире, зато появился настоящий кейс.',
        tone: 'neutral',
        effect: { skill: 2, energy: -4 },
      },
    ],
    hint: 'Проект требует 90 навыка на момент выполнения. Теория и практика стоят раньше него.',
    debrief:
      'Портфолио растёт из законченных проектов, а не из просмотренных курсов. Но проект — не способ догнать навык, а способ его проверить.',
  },
  {
    id: 8,
    chapter: 2,
    title: 'Неделя без сил',
    objective: 'Восстановиться после аврала и всё же сдвинуть навык.',
    brief:
      'После аврала энергия 38. Ника обещает себе ночную сессию, но прошлая неделя закончилась выгоранием. Нужно начать с отдыха.',
    rule: 'Энергии 38. Ночь кода почти гарантирует выгорание.',
    slots: 4,
    slotDays: [0, 2, 4, 6],
    baseline: { skill: 88, retention: 82, energy: 38, consistency: 55 },
    targets: { skill: 95, retention: 88, consistency: 70, efficiency: 65, par: 0.5 },
    hand: [rest, walk, theory, practice, recall, errors, allnighter],
    dueReviews: 3,
    requiredCardId: 'rest',
    events: [
      {
        day: 3,
        title: 'Плохой сон',
        detail: 'Сосед делал ремонт до двух ночи.',
        tone: 'bad',
        effect: { energy: -8 },
      },
    ],
    hint: 'Отдых в начале недели дешевле, чем срыв в конце. Энергия ниже 30 режет эффект практики.',
    debrief:
      'Отдых — часть учебного плана. Неделя без сил не лечится героическим рывком. Сон и короткая практика дают больше, чем ночь кода.',
  },
  {
    id: 9,
    chapter: 3,
    title: 'Плато',
    objective: 'Сменить задачу, а не увеличить объём.',
    brief:
      'Четвёртую неделю навык стоит на месте. Ника делает больше того же самого. Плато ломают не объёмом, а сменой задачи и разбором ошибок.',
    rule: 'Рост снижен: знакомые задачи почти не дают навыка.',
    slots: 4,
    slotDays: [0, 2, 4, 6],
    baseline: { skill: 89, retention: 78, energy: 60, consistency: 56 },
    targets: { skill: 97, retention: 90, consistency: 72, efficiency: 60, par: 0.45 },
    hand: [theory, build, practice, teach, errors, recall, rest, shallow],
    dueReviews: 4,
    requiredCardId: 'build',
    events: [
      {
        day: 2,
        title: 'Цифры не растут',
        detail: 'Дашборд показывает ту же кривую четвёртую неделю.',
        tone: 'bad',
        effect: { retention: -3 },
      },
    ],
    gainMultiplier: 0.72,
    hint: 'На плато спасает трудная задача и объяснение вслух. Знакомое перечитывание не двигает навык.',
    debrief:
      'Плато — не приговор и не повод удвоить часы. Это сигнал, что текущая задача стала лёгкой. Меняй упражнение, а не количество.',
  },
  {
    id: 10,
    chapter: 3,
    title: 'Сорванная неделя',
    objective: 'Сохранить петлю, когда календарь ломается.',
    brief:
      'Срочный созвон съедает вторник, интернет падает в четверг. Неделя не будет идеальной — нужно сохранить повторения и не уйти в долг.',
    rule: 'События уже в календаре. Планируй с запасом.',
    slots: 4,
    slotDays: [0, 2, 4, 6],
    baseline: { skill: 93, retention: 84, energy: 52, consistency: 58 },
    targets: { skill: 98, retention: 90, consistency: 68, efficiency: 60, par: 0.45 },
    hand: [theory, practice, recall, errors, teach, rest, cram, scroll, copy],
    dueReviews: 3,
    events: [
      {
        day: 1,
        title: 'Срочный созвон',
        detail: 'Вторник исчез из календаря, энергия тоже.',
        tone: 'bad',
        effect: { energy: -14 },
      },
      {
        day: 3,
        title: 'Интернет упал',
        detail: 'Полтора часа без доступа к базе.',
        tone: 'bad',
        effect: { energy: -5, retention: -3 },
      },
    ],
    hint: 'Отдых и короткое повторение спасают план, когда день выбит. Идеальная неделя не обязательна.',
    debrief:
      'Срыв — часть семестра. Устойчивость не в том, чтобы никогда не пропускать, а в том, чтобы возвращаться к петле после провала.',
  },
  {
    id: 11,
    chapter: 3,
    title: 'Генеральная репетиция',
    objective: 'Собрать проект по памяти и отрепетировать защиту.',
    brief:
      'До экзамена неделя. Ника репетирует защиту: собрать проект по памяти и объяснить ход решения. Проект требует 98 навыка.',
    rule: 'Проект требует 98. Теория перед проектом обязательна.',
    slots: 4,
    slotDays: [0, 2, 4, 6],
    baseline: { skill: 95, retention: 88, energy: 58, consistency: 60 },
    targets: { skill: 99, retention: 94, consistency: 75, efficiency: 60, par: 0.45 },
    hand: [
      theory,
      project(98, 'Защита проекта', 'Собрать запрос по памяти и объяснить решение.'),
      errors,
      recall,
      practice,
      teach,
      rest,
    ],
    dueReviews: 4,
    requiredCardId: 'project',
    events: [
      {
        day: 3,
        title: 'Комиссия задаёт вопрос',
        detail: '«А почему здесь не нужен подзапрос?»',
        tone: 'neutral',
        effect: { energy: -5, retention: 2 },
      },
    ],
    hint: 'Репетиция — это защита вслух, а не ещё одна лекция. Повторения держат удержание перед экзаменом.',
    debrief:
      'На защите проверяют не список тем, а способность объяснить решение. Репетиция делает знание видимым и закрепляет его.',
  },
  {
    id: 12,
    chapter: 3,
    title: '12-недельный экзамен',
    objective: 'Собрать петлю, выспаться и сдать экзамен в воскресенье.',
    brief:
      'Двенадцатая неделя. В календаре пять старых повторений, в руке — экзамен. Нужно собрать петлю, выспаться и выйти к комиссии не пустым.',
    rule: 'Экзамен ставится на воскресенье и требует удержания.',
    slots: 4,
    slotDays: [0, 1, 3, 6],
    baseline: { skill: 96, retention: 90, energy: 60, consistency: 64 },
    targets: { skill: 100, retention: 96, consistency: 80, efficiency: 60, par: 0.4 },
    hand: [rest, theory, practice, recall, errors, teach, exam, cram],
    dueReviews: 5,
    events: [
      {
        day: 3,
        title: 'Комиссия ждёт',
        detail: 'Пять повторений — это не долг, а запас перед защитой.',
        tone: 'neutral',
        effect: { energy: -4 },
      },
    ],
    examCardId: 'exam',
    boss: {
      title: '12-недельный экзамен',
      subtitle: 'Финальная неделя: петля, отдых и защита проекта.',
    },
    hint: 'Экзамен усиливается удержанием. Повторения и сон важнее ещё одной лекции.',
    debrief:
      'Семестр держится не на одном рывке, а на петле: цель, практика, возврат, отдых. Экзамен проверяет то, что осталось после недели.',
  },
]

export function getLearningLevel(levelId: number): WeekLevel | undefined {
  return learningLevels.find((level) => level.id === levelId)
}

export function getLearningChapterLevels(chapter: 1 | 2 | 3): WeekLevel[] {
  return learningLevels.filter((level) => level.chapter === chapter)
}

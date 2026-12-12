import type {
  BlockEffect,
  DatasetPreview,
  PipelineLevel,
  PipelineOption,
  PipelineSlot,
} from './types'

export const ML_FLOW_TOTAL_LEVELS = 12

export const ML_FLOW_CHAPTERS = [
  {
    id: 1,
    name: 'Данные',
    title: 'Глава 1 · Данные',
    subtitle: 'Пропуски, целевые утечки, выбросы и редкий класс',
  },
  {
    id: 2,
    name: 'Модель',
    title: 'Глава 2 · Модель',
    subtitle: 'Baseline, переобучение, метрика под задачу и честная валидация',
  },
  {
    id: 3,
    name: 'Продакшн',
    title: 'Глава 3 · Продакшн',
    subtitle: 'Дрифт, мониторинг, стоимость инференса и ночь запуска',
  },
] as const

function fx(partial: Partial<BlockEffect> = {}): BlockEffect {
  return {
    quality: 0,
    robustness: 0,
    explanation: 0,
    costMonthly: 0,
    ...partial,
  }
}

function opt(
  id: string,
  label: string,
  summary: string,
  effect: BlockEffect,
): PipelineOption {
  return { id, label, summary, effect }
}

function slot(
  id: string,
  category: PipelineSlot['category'],
  label: string,
  hint: string,
  options: PipelineOption[],
): PipelineSlot {
  return { id, category, label, hint, options }
}

const creditApps: DatasetPreview = {
  id: 'credit-apps',
  name: 'Заявки на кредит',
  task: 'Классификация: дефолт в первые 12 месяцев',
  target: 'default',
  sizeLabel: '10 418 строк · 14 признаков',
  note: '18% пропусков в доходе · 312 дублей · 8% дефолтов',
  columns: ['income', 'debt_ratio', 'default'],
  rows: [
    ['78 000', '0,31', '0'],
    ['—', '0,44', '1'],
    ['54 500', '0,52', '0'],
    ['91 200', '0,18', '0'],
  ],
}

const returns: DatasetPreview = {
  id: 'returns',
  name: 'Возвраты заказов',
  task: 'Классификация: вернёт ли клиент товар',
  target: 'returned',
  sizeLabel: '48 200 заказов · 23 признака',
  note: '9% возвратов · refund_issued_at заполняется после возврата',
  columns: ['category', 'price', 'returned'],
  rows: [
    ['Кроссовки', '7 990', '1'],
    ['Футболка', '1 490', '0'],
    ['Куртка', '12 400', '1'],
    ['Рюкзак', '4 200', '0'],
  ],
}

const delivery: DatasetPreview = {
  id: 'delivery',
  name: 'Доставка',
  task: 'Регрессия: опоздание в минутах',
  target: 'late_min',
  sizeLabel: '92 100 заказов · 19 признаков',
  note: '4% доставок дольше 60 минут · расстояние до 84 км',
  columns: ['distance_km', 'weather', 'late_min'],
  rows: [
    ['12', 'ясно', '4'],
    ['38', 'дождь', '26'],
    ['84', 'снег', '71'],
    ['7', 'ясно', '0'],
  ],
}

const payments: DatasetPreview = {
  id: 'payments',
  name: 'Платежи',
  task: 'Классификация: мошенническая операция',
  target: 'fraud',
  sizeLabel: '1,4 млн операций · 31 признак',
  note: '1,2% фрода · средний чек мошенничества 48 000 ₽',
  columns: ['amount', 'hour', 'fraud'],
  rows: [
    ['2 400', '03:12', '0'],
    ['89 000', '04:40', '1'],
    ['1 200', '12:05', '0'],
    ['145 000', '03:58', '1'],
  ],
}

const bikeDemand: DatasetPreview = {
  id: 'bike-demand',
  name: 'Прокат велосипедов',
  task: 'Регрессия: спрос на час вперёд',
  target: 'rentals',
  sizeLabel: '24 000 часов · 12 признаков',
  note: 'пик в 18:00 · MAE медианного baseline 41',
  columns: ['hour', 'temp_c', 'rentals'],
  rows: [
    ['08:00', '12', '184'],
    ['13:00', '21', '96'],
    ['18:00', '18', '312'],
    ['23:00', '9', '21'],
  ],
}

const hrAttrition: DatasetPreview = {
  id: 'hr-attrition',
  name: 'Отток сотрудников',
  task: 'Классификация: уйдёт ли сотрудник за год',
  target: 'left',
  sizeLabel: '480 анкет · 120 признаков',
  note: '16% ушли · 120 колонок на 480 строк',
  columns: ['tenure_years', 'engagement', 'left'],
  rows: [
    ['0,8', '3,1', '1'],
    ['4,2', '4,4', '0'],
    ['1,3', '2,2', '1'],
    ['7,1', '4,8', '0'],
  ],
}

const supportPriority: DatasetPreview = {
  id: 'support-priority',
  name: 'Приоритет тикетов',
  task: 'Классификация: критичный тикет в ближайшие 4 часа',
  target: 'critical',
  sizeLabel: '80 000 тикетов · текст и метаданные',
  note: '6% критичных · false negative дороже false positive',
  columns: ['channel', 'text_len', 'critical'],
  rows: [
    ['email', '420', '0'],
    ['chat', '96', '0'],
    ['email', '1 840', '1'],
    ['phone', '260', '0'],
  ],
}

const energyLoad: DatasetPreview = {
  id: 'energy-load',
  name: 'Нагрузка сети',
  task: 'Регрессия: потребление на сутки вперёд',
  target: 'load_mw',
  sizeLabel: '3 года по часам · 26 280 точек',
  note: 'прогноз на сутки · хронология важнее случайного k-fold',
  columns: ['timestamp', 'temp_c', 'load_mw'],
  rows: [
    ['12.01 00:00', '−8', '412'],
    ['12.01 12:00', '−3', '468'],
    ['12.01 18:00', '−6', '521'],
    ['12.02 18:00', '−11', '574'],
  ],
}

export const mlFlowLevels: PipelineLevel[] = [
  {
    id: 1,
    chapter: 1,
    title: 'Пропуски в заявках',
    subtitle: 'Кредитный скор на грязной витрине',
    objective: 'Собрать скор, который переживёт пропуски, дубли и редкий класс',
    brief:
      'Банк запускает скор для заявок на кредит. В витрине 10 418 строк, у 18% заявителей не указан доход, есть 312 полных дублей. Дефолтов 8%. Служба риска просит не accuracy, а понятный отчёт: кого модель отправляет на ручную проверку.',
    dataset: creditApps,
    slots: [
      slot('data', 'data', 'Данные', 'Как подготовить витрину до разделения?', [
        opt(
          'raw-drop',
          'Сырой CSV',
          '10 418 строк как есть: пустой доход, 312 дублей, без флага пропуска.',
          fx({ quality: 2, robustness: -8, explanation: -4, costMonthly: 20 }),
        ),
        opt(
          'clean-median',
          'Дедуп + медиана',
          'Удалить 312 дублей, заполнить доход медианой и добавить флаг пропуска.',
          fx({
            quality: 18,
            robustness: 22,
            explanation: 20,
            costMonthly: 90,
            traits: ['dedupe', 'impute-median', 'missing-indicator'],
          }),
        ),
        opt(
          'target-mean',
          'Доход по исходу',
          'Заполнить пропуски средним доходом среди заёмщиков, которые ушли в дефолт.',
          fx({
            quality: 24,
            robustness: -20,
            explanation: -10,
            costMonthly: 60,
            leak: 'Пропуски дохода заполнены средним по дефолтам — целевая переменная попала в признак.',
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что модель увидит о заёмщике?', [
        opt(
          'base-six',
          '6 базовых признаков',
          'Доход, долг, срок и возраст — понятный минимум.',
          fx({ quality: 8, robustness: 12, explanation: 10, costMonthly: 10 }),
        ),
        opt(
          'ratios',
          'Отношения долга',
          'Долг/доход, платёж/доход и стаж вместо сырых сумм.',
          fx({
            quality: 20,
            robustness: 14,
            explanation: 16,
            costMonthly: 30,
            traits: ['ratios'],
          }),
        ),
        opt(
          'application-id',
          'Номер заявки',
          'Добавить идентификатор как категориальный признак: модель найдёт «похожие» заявки.',
          fx({ quality: 2, robustness: -14, explanation: -8, costMonthly: 0 }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Чем считать риск?', [
        opt(
          'logreg',
          'Логистическая регрессия',
          'L2-регуляризация, коэффициенты читаются службой риска.',
          fx({
            quality: 14,
            robustness: 18,
            explanation: 20,
            costMonthly: 40,
            traits: ['regularized', 'explainable'],
          }),
        ),
        opt(
          'boost',
          'Градиентный бустинг',
          'Даёт запас по качеству, но требует отдельного объяснения и дороже.',
          fx({ quality: 26, robustness: 8, explanation: -4, costMonthly: 140 }),
        ),
        opt(
          'baseline',
          'Доля дефолтов',
          'Одно число: 8% для всех заявок. Дёшево и честно, но бесполезно.',
          fx({
            quality: 2,
            robustness: 10,
            explanation: 4,
            costMonthly: 0,
            traits: ['baseline'],
          }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Как измерить пользу для риска?', [
        opt(
          'roc-auc',
          'ROC-AUC',
          'Ранжирование заявок; не зависит от выбранного порога.',
          fx({ quality: 8, robustness: 8, explanation: 10, costMonthly: 0 }),
        ),
        opt(
          'accuracy',
          'Accuracy',
          'Доля верных ответов — красиво звучит в отчёте.',
          fx({ quality: -10, robustness: -8, explanation: -10, costMonthly: 0 }),
        ),
        opt(
          'recall',
          'Recall@10%',
          'Доля пойманных дефолтов в первых 10% очереди на ручную проверку.',
          fx({
            quality: 14,
            robustness: 4,
            explanation: 10,
            costMonthly: 0,
            traits: ['recall'],
          }),
        ),
      ]),
    ],
    baseMetrics: { quality: 18, robustness: 20, explanation: 15 },
    baseCostMonthly: 30,
    budget: 400,
    cases: [
      {
        id: 'duplicates',
        title: '312 дублей',
        scenario:
          'Аудит нашёл 312 полных дублей: одна заявка могла попасть и в train, и в test.',
        goal: 'Дубли не делят строку между выборками.',
        passNote: 'Дубли удалены до разделения — заявка не встречается в train и test.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'dedupe',
            message: '312 дублей делят одну заявку между train и test — метрика завышена.',
          },
        ],
      },
      {
        id: 'missing',
        title: '18% без дохода',
        scenario:
          'У 1 900 заявителей не указан доход. Заполнение средним по исходу уже подсматривает default.',
        goal: 'Пропуск обработан без целевой переменной.',
        passNote: 'Медиана и флаг пропуска не используют default.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'missing-indicator',
            message:
              'У 18% нет дохода; без флага пропуска модель читает пустоту как ноль.',
          },
          {
            kind: 'forbidsLeak',
            message:
              'Доход заполнен средним по дефолтам — это подсмотр целевой переменной.',
          },
        ],
      },
      {
        id: 'rare-class',
        title: 'Дефолтов 8%',
        scenario: 'Accuracy 92% достигается, если всем отвечать «кредит вернут».',
        goal: 'Метрика чувствует редкий класс.',
        passNote: 'Метрика не тонет в 92% «хороших» заявок.',
        checks: [
          {
            kind: 'forbids',
            blockId: 'accuracy',
            message:
              'Accuracy 92% достигается предсказанием «всё хорошо»; для 8% дефолтов нужна другая метрика.',
          },
          {
            kind: 'minRobustness',
            value: 62,
            message:
              'Устойчивость ниже 62: на новых заявках разброс больше, чем на валидации.',
          },
        ],
      },
    ],
    hint: 'Сначала очисти данные, потом выбирай модель. Красивая accuracy на 8% дефолтов почти всегда врёт.',
    debrief:
      'Пропуск — это не ноль и не «среднее по больнице». Медиана с флагом сохраняет сигнал, а заполнение по исходу затягивает default в признаки. Дубли между train и test дают оптимистичную метрику, которую не воспроизвести в проде.',
    assumptions: [
      'Качество, устойчивость и объяснимость — детерминированные оценки практик на синтетической витрине.',
      'ROC-AUC и recall@10% считаются на отложенной выборке; порог 10% фиксирован условием.',
    ],
  },
  {
    id: 2,
    chapter: 1,
    title: 'Целевая утечка',
    subtitle: 'Возвраты, которых ещё не было',
    objective: 'Убрать из признаков всё, что становится известно после заказа',
    brief:
      'Маркетплейс прогнозирует возврат товара. В витрине 48 200 заказов и 9% возвратов. Аналитик принёс фичу refund_issued_at: она даёт AUC 0,98 и выглядит победой. Нужно проверить, что модель будет знать в момент оформления заказа, а не после.',
    dataset: returns,
    slots: [
      slot('data', 'data', 'Данные', 'Какой срез витрины попадёт в обучение?', [
        opt(
          'all-fields',
          'Все поля витрины',
          'refund_issued_at, звонки в поддержку и статус возврата уже внутри.',
          fx({
            quality: 30,
            robustness: -26,
            explanation: -12,
            costMonthly: 60,
            leak: 'refund_issued_at заполняется после возврата — целевая утечка.',
          }),
        ),
        opt(
          'cutoff',
          'Снимок на момент заказа',
          'Только поля, известные при оформлении: корзина, клиент, оплата.',
          fx({
            quality: 14,
            robustness: 24,
            explanation: 18,
            costMonthly: 100,
            traits: ['cutoff', 'pre-event'],
          }),
        ),
        opt(
          'dedupe-all',
          'Дедуп + все поля',
          'Убрать дубли, но оставить события, которые случились после заказа.',
          fx({
            quality: 24,
            robustness: -18,
            explanation: -6,
            costMonthly: 70,
            traits: ['dedupe'],
            leak: 'События после заказа всё ещё в признаках — утечка осталась.',
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что известно до оформления?', [
        opt(
          'basket',
          'Корзина и цена',
          'Категория, скидка, цена и способ оплаты.',
          fx({ quality: 12, robustness: 14, explanation: 12, costMonthly: 20 }),
        ),
        opt(
          'post-order',
          'Звонки после заказа',
          'Число обращений в поддержку после оформления — сильный, но поздний сигнал.',
          fx({
            quality: 28,
            robustness: -24,
            explanation: -10,
            costMonthly: 30,
            leak: 'Звонки после заказа известны только после возврата — утечка.',
          }),
        ),
        opt(
          'history',
          'История до заказа',
          'Прошлые заказы, возвраты и отмены клиента до текущего дня.',
          fx({
            quality: 20,
            robustness: 18,
            explanation: 16,
            costMonthly: 50,
            traits: ['history-pre-event'],
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Кто считает вероятность возврата?', [
        opt(
          'logreg',
          'Логистическая регрессия',
          'Читаемые коэффициенты и стабильное поведение на новых категориях.',
          fx({
            quality: 12,
            robustness: 18,
            explanation: 20,
            costMonthly: 40,
            traits: ['explainable'],
          }),
        ),
        opt(
          'boost',
          'Градиентный бустинг',
          'Лучше ловит нелинейные сочетания, но сложнее объяснить.',
          fx({ quality: 26, robustness: 8, explanation: -4, costMonthly: 160 }),
        ),
        opt(
          'rules',
          'Правила категорий',
          'Возврат, если категория в списке риска и цена выше порога.',
          fx({ quality: 6, robustness: 14, explanation: 8, costMonthly: 0 }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Что важнее при 9% возвратов?', [
        opt(
          'roc-auc',
          'ROC-AUC',
          'Общее качество ранжирования по всем порогам.',
          fx({ quality: 8, robustness: 8, explanation: 8, costMonthly: 0 }),
        ),
        opt(
          'pr-auc',
          'PR-AUC',
          'Качество на редком классе возвратов и цена ложной тревоги.',
          fx({
            quality: 14,
            robustness: 6,
            explanation: 12,
            costMonthly: 0,
            traits: ['pr-auc'],
          }),
        ),
        opt(
          'accuracy',
          'Accuracy',
          'Доля верных ответов при пороге 0,5.',
          fx({ quality: -10, robustness: -8, explanation: -10, costMonthly: 0 }),
        ),
      ]),
    ],
    baseMetrics: { quality: 20, robustness: 22, explanation: 16 },
    baseCostMonthly: 40,
    budget: 600,
    cases: [
      {
        id: 'snapshot',
        title: 'Снимок до заказа',
        scenario:
          'Заказ оформлен в 10:00. Возврат случился через три дня, а поле refund_issued_at обновилось позже.',
        goal: 'Все признаки доступны в момент прогноза.',
        passNote: 'Снимок до заказа: ни один признак не появился после оформления.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'cutoff',
            message:
              'Признаки взяты из витрины после заказа: refund_issued_at и звонки появляются позже.',
          },
          {
            kind: 'forbidsLeak',
            message:
              'refund_issued_at заполняется после возврата — это целевая утечка, а не признак.',
          },
        ],
      },
      {
        id: 'repeat',
        title: 'Повторный клиент',
        scenario:
          'У 22% клиентов это второй или третий возврат. Без истории модель путает их с новичками.',
        goal: 'Сигнал из прошлых заказов, а не из будущего.',
        passNote: 'История до заказа отделяет повторный возврат от первого.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'history-pre-event',
            message:
              'Без истории клиента до заказа модель путает первый возврат с повторным.',
          },
        ],
      },
      {
        id: 'metric',
        title: 'Возвратов 9%',
        scenario:
          'Ложный возврат стоит 1 200 ₽ на проверку, пропущенный — 4 800 ₽ на возврат и доставку.',
        goal: 'Метрика для редкого класса и асимметричной цены ошибки.',
        passNote: 'PR-AUC показывает качество на редком классе, а не долю «не вернул».',
        checks: [
          {
            kind: 'requires',
            blockId: 'pr-auc',
            message:
              'ROC-AUC сглаживает 9% возвратов; при асимметричной цене ошибки нужен PR-AUC.',
          },
        ],
      },
    ],
    hint: 'Спроси про каждый признак: он существует в 10:00, когда заказ только оформлен? Если нет — это утечка.',
    debrief:
      'Утечка почти всегда выглядит как отличная метрика. Признак, который заполняется после события, нельзя использовать в проде, даже если AUC вырос до 0,98. Снимок на момент решения и история до заказа — скучнее, зато воспроизводимо.',
    assumptions: [
      'Момент прогноза — оформление заказа; все более поздние события считаются недоступными.',
      'Цена ошибок задана бизнесом и не меняется внутри уровня.',
    ],
  },
  {
    id: 3,
    chapter: 1,
    title: 'Выбросы в доставке',
    subtitle: 'ETA, где хвост важнее среднего',
    objective: 'Предсказать опоздание, не выбросив самые проблемные доставки',
    brief:
      'Сервис доставки обещает клиенту интервал. Из 92 100 заказов 4% доставок опаздывают больше чем на час, расстояние доходит до 84 км. Очистка «убрать всё выше 60 минут» делает MAE красивым, но исчезают именно те случаи, ради которых строят модель.',
    dataset: delivery,
    slots: [
      slot('data', 'data', 'Данные', 'Что делать с хвостом распределения?', [
        opt(
          'drop-outliers',
          'Выбросить > 60 мин',
          'Убрать 4% самых долгих доставок как «аномалии».',
          fx({
            quality: 10,
            robustness: -20,
            explanation: 2,
            costMonthly: 30,
            traits: ['drop-outliers'],
          }),
        ),
        opt(
          'cap-p99',
          'Обрезка на p99',
          'Ограничить расстояние и время на 99-м проценте, не удаляя заказы.',
          fx({
            quality: 18,
            robustness: 20,
            explanation: 14,
            costMonthly: 60,
            traits: ['cap-outliers', 'winsorize'],
          }),
        ),
        opt(
          'raw-values',
          'Сырые значения',
          'Оставить 84 км и 71 минуту как есть, без обработки хвоста.',
          fx({ quality: 4, robustness: -10, explanation: 2, costMonthly: 20 }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что известно до выезда курьера?', [
        opt(
          'distance-weather',
          'Расстояние и погода',
          'Километры, пробки, дождь и снег на момент выезда.',
          fx({ quality: 14, robustness: 14, explanation: 12, costMonthly: 30 }),
        ),
        opt(
          'log-distance',
          'Лог расстояния + район',
          'Сглаженное расстояние, район и загрузка склада.',
          fx({
            quality: 20,
            robustness: 18,
            explanation: 14,
            costMonthly: 40,
            traits: ['log-distance', 'district'],
          }),
        ),
        opt(
          'tracking-time',
          'Время из трекинга',
          'Фактическое время в пути из GPS-трека — точный, но поздний признак.',
          fx({
            quality: 30,
            robustness: -26,
            explanation: -10,
            costMonthly: 40,
            leak: 'Время в пути из трекинга фиксируется после доставки — утечка.',
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Как оценить минуты?', [
        opt(
          'median-baseline',
          'Медиана по району',
          'Одно число минут для всех заказов района.',
          fx({
            quality: 2,
            robustness: 12,
            explanation: 4,
            costMonthly: 0,
            traits: ['baseline'],
          }),
        ),
        opt(
          'quantile',
          'Квантильная регрессия p90',
          'Оценивает не среднее, а верхнюю границу обещания клиенту.',
          fx({
            quality: 16,
            robustness: 20,
            explanation: 16,
            costMonthly: 70,
            traits: ['quantile', 'explainable'],
          }),
        ),
        opt(
          'deep',
          'Нейросеть на 3 слоях',
          'Максимальное качество на исторических данных, но дорого и непрозрачно.',
          fx({ quality: 28, robustness: 2, explanation: -12, costMonthly: 220 }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Какую ошибку измеряем?', [
        opt(
          'mae',
          'MAE, минуты',
          'Средняя абсолютная ошибка — понятна клиенту и курьеру.',
          fx({
            quality: 10,
            robustness: 8,
            explanation: 12,
            costMonthly: 0,
            traits: ['mae'],
          }),
        ),
        opt(
          'rmse',
          'RMSE, минуты',
          'Сильнее наказывает редкие большие опоздания.',
          fx({ quality: 4, robustness: 2, explanation: 2, costMonthly: 0 }),
        ),
        opt(
          'r2',
          'R²',
          'Доля объяснённой дисперсии без единиц измерения.',
          fx({ quality: -2, robustness: -2, explanation: -2, costMonthly: 0 }),
        ),
      ]),
    ],
    baseMetrics: { quality: 18, robustness: 22, explanation: 14 },
    baseCostMonthly: 50,
    budget: 500,
    cases: [
      {
        id: 'outliers',
        title: 'Заказ на 84 км',
        scenario:
          'Курьер проехал 84 км в снег и опоздал на 71 минуту. Таких заказов 4%.',
        goal: 'Хвост не удалён, но не перекашивает обучение.',
        passNote: 'p99 обрезает хвост, не выбрасывая поздние доставки.',
        checks: [
          {
            kind: 'forbidsTrait',
            trait: 'drop-outliers',
            message:
              'Все доставки дольше 60 минут удалены — модель не видела, как выглядит опоздание.',
          },
          {
            kind: 'requiresTrait',
            trait: 'cap-outliers',
            message:
              'Сырые 84 км перекашивают MAE; обрежь расстояние на p99, а не удаляй заказы.',
          },
        ],
      },
      {
        id: 'leak',
        title: 'Заказ ещё в пути',
        scenario:
          'Заказ ещё в пути. В витрине уже лежит фактическое время из GPS-трека.',
        goal: 'Никаких post-event признаков.',
        passNote: 'Время из трекинга не попало в признаки.',
        checks: [
          {
            kind: 'forbidsLeak',
            message:
              'Время в пути из трекинга известно только после доставки — утечка.',
          },
        ],
      },
      {
        id: 'promise',
        title: 'Обещание p90',
        scenario:
          'Клиенту нужен интервал, в который он попадёт с вероятностью 90%.',
        goal: 'Оценка верхней границы и метрика в минутах.',
        passNote:
          'Квантильная регрессия p90 и MAE дают обещание, которое можно проверить.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'quantile',
            message:
              'Среднее не даёт обещания p90: нужна квантильная регрессия.',
          },
          {
            kind: 'requires',
            blockId: 'mae',
            message:
              'RMSE раздувается редкими опозданиями; для ETA считай MAE в минутах.',
          },
        ],
      },
    ],
    hint: 'Хвост — это не мусор. В доставке именно он превращается в провал обещания клиенту.',
    debrief:
      'Удалять 4% самых долгих доставок — значит учить модель на «идеальном» мире, которого не будет. Обрезка на p99 сохраняет редкие события, но не даёт им перекосить функцию потерь. Для обещания клиенту нужна p90-оценка и MAE в минутах.',
    assumptions: [
      'Время из GPS-трека считается доступным только после завершения доставки.',
      'Цель p90 фиксирована: интервал должен покрывать 90% заказов.',
    ],
  },
  {
    id: 4,
    chapter: 1,
    title: 'Баланс классов',
    subtitle: 'Фрод, которого 1,2%',
    objective: 'Поймать редкий фрод, не раздувая метрику синтетикой',
    brief:
      'Платёжный провайдер строит антифрод. Из 1,4 млн операций только 1,2% — фрод, средний ущерб от мошенничества — 48 000 ₽. Команда хочет «сбалансировать» выборку SMOTE, случайно разделить данные и смотреть accuracy. Служба безопасности просит другую сборку.',
    dataset: payments,
    slots: [
      slot('data', 'data', 'Данные', 'Как делить редкий класс?', [
        opt(
          'random-split',
          'Случайный split',
          '20% операций в test без контроля доли фрода.',
          fx({ quality: 6, robustness: -16, explanation: -6, costMonthly: 30 }),
        ),
        opt(
          'stratified',
          'Стратификация',
          'Сохранить 1,2% фрода в train и test, убрать дубли.',
          fx({
            quality: 10,
            robustness: 22,
            explanation: 14,
            costMonthly: 60,
            traits: ['stratified', 'dedupe'],
          }),
        ),
        opt(
          'smote-first',
          'SMOTE до split',
          'Сгенерировать синтетический фрод, потом разделить на train и test.',
          fx({
            quality: 24,
            robustness: -24,
            explanation: -8,
            costMonthly: 100,
            traits: ['smote-before-split'],
            leak: 'SMOTE до разделения: синтетические копии попали в test — загрязнение train/test.',
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что видно до подтверждения операции?', [
        opt(
          'amount-hour',
          'Сумма и время',
          'Сумма, час, канал и страна карты.',
          fx({ quality: 12, robustness: 12, explanation: 10, costMonthly: 30 }),
        ),
        opt(
          'velocity',
          'Скорость и мерчант',
          'Число операций за 10 минут, мерчант, устройство.',
          fx({
            quality: 22,
            robustness: 16,
            explanation: 10,
            costMonthly: 70,
            traits: ['velocity'],
          }),
        ),
        opt(
          'target-encoded',
          'Target encoding мерчанта',
          'Средний фрод по мерчанту, посчитанный на всём датасете.',
          fx({
            quality: 30,
            robustness: -20,
            explanation: -8,
            costMonthly: 50,
            leak: 'Target encoding посчитан на всём датасете — утечка целевой переменной в train.',
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Кто считает риск операции?', [
        opt(
          'logreg-balanced',
          'LogReg + веса классов',
          'Прозрачные коэффициенты и class_weight=balanced.',
          fx({
            quality: 16,
            robustness: 20,
            explanation: 20,
            costMonthly: 60,
            traits: ['class-weights', 'explainable'],
          }),
        ),
        opt(
          'boost-plain',
          'Бустинг без весов',
          'Ловит сложные паттерны, но оптимизирует долю верных ответов.',
          fx({ quality: 26, robustness: 6, explanation: -4, costMonthly: 180 }),
        ),
        opt(
          'boost-balanced',
          'Бустинг + веса',
          'Максимум качества на редком классе, дороже и сложнее в объяснении.',
          fx({
            quality: 28,
            robustness: 16,
            explanation: 2,
            costMonthly: 230,
            traits: ['class-weights'],
          }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Что считаем при 1,2% фрода?', [
        opt(
          'accuracy',
          'Accuracy',
          '98,8% достигается предсказанием «не фрод» для всех.',
          fx({ quality: -12, robustness: -10, explanation: -10, costMonthly: 0 }),
        ),
        opt(
          'pr-auc',
          'PR-AUC',
          'Качество на редком классе с учётом ложных тревог.',
          fx({
            quality: 14,
            robustness: 10,
            explanation: 14,
            costMonthly: 0,
            traits: ['pr-auc'],
          }),
        ),
        opt(
          'recall',
          'Recall@1%',
          'Доля пойманного фрода в первых 1% операций на ручную проверку.',
          fx({
            quality: 10,
            robustness: 4,
            explanation: 10,
            costMonthly: 0,
            traits: ['recall'],
          }),
        ),
      ]),
    ],
    baseMetrics: { quality: 20, robustness: 20, explanation: 14 },
    baseCostMonthly: 60,
    budget: 700,
    cases: [
      {
        id: 'contamination',
        title: 'Синтетика в test',
        scenario:
          'SMOTE создал 20 000 синтетических фродов. Разделение на train и test сделали после.',
        goal: 'Синтетика не попадает в test.',
        passNote: 'Синтетика осталась в train, test — только реальные операции.',
        checks: [
          {
            kind: 'forbidsLeak',
            message:
              'SMOTE до разделения: синтетические копии попали в test — метрика завышена.',
          },
        ],
      },
      {
        id: 'imbalance',
        title: '98,8% «не фрод»',
        scenario:
          'Модель без весов классов предсказывает «не фрод» и получает 98,8% accuracy.',
        goal: 'Редкий класс учтён в обучении или метрике.',
        passNote: 'Веса классов и PR-AUC не дают редкому классу исчезнуть.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['class-weights', 'pr-auc', 'recall'],
            message:
              'Фрод — 1,2%: без весов классов и метрики для редкого класса модель учится на «всё чисто».',
          },
        ],
      },
      {
        id: 'stratify',
        title: '47 фродов в test',
        scenario:
          'В случайном test оказалось 47 фродов из 1,4 млн. Один удачный запуск меняет recall на 2 п.п.',
        goal: 'Стратификация сохраняет долю класса.',
        passNote:
          'Стратифицированный split держит 1,2% фрода в каждой выборке.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'stratified',
            message:
              'Случайный split оставил в test считанные фроды — метрика прыгает от запуска к запуску.',
          },
        ],
      },
    ],
    hint: 'При 1,2% positives accuracy почти бесполезна. Сначала честный split, потом веса классов и PR-AUC.',
    debrief:
      'Синтетика до разделения — это train/test contamination: модель проверяют на копиях того, что она уже видела. Стратификация сохраняет редкий класс в обеих выборках. Веса классов и PR-AUC нужны не для красоты, а чтобы 1,2% не растворились в 98,8%.',
    assumptions: [
      'Все синтетические строки помечены; test содержит только реальные операции.',
      'Стоимость false negative и false positive фиксирована бизнесом.',
    ],
  },
  {
    id: 5,
    chapter: 2,
    title: 'Baseline и сигнал',
    subtitle: 'Сначала медиана, потом бустинг',
    objective: 'Доказать, что модель лучше baseline, и не разориться на инференсе',
    brief:
      'Прокат велосипедов прогнозирует спрос на час вперёд: 24 000 наблюдений, пик в 18:00. Медиана по часу даёт MAE 41. Нужно понять, стоит ли бустинг своих денег, и не забыть, что baseline — это пол, а не конкурент.',
    dataset: bikeDemand,
    slots: [
      slot('data', 'data', 'Данные', 'Как проверить, что модель не врёт?', [
        opt(
          'holdout',
          'Holdout 20%',
          'Отложить последние 20% по времени и зафиксировать seed.',
          fx({
            quality: 10,
            robustness: 14,
            explanation: 12,
            costMonthly: 30,
            traits: ['holdout'],
          }),
        ),
        opt(
          'no-split',
          'Без split',
          'Считать MAE на всех 24 000 часах, где модель обучалась.',
          fx({ quality: 2, robustness: -10, explanation: -4, costMonthly: 0 }),
        ),
        opt(
          'cv-five',
          '5-fold CV',
          'Пять фолдов с одинаковым горизонтом прогноза.',
          fx({
            quality: 12,
            robustness: 24,
            explanation: 16,
            costMonthly: 80,
            traits: ['cv-5'],
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что объясняет суточный ритм?', [
        opt(
          'calendar',
          'Календарь и погода',
          'Час, день недели, температура и осадки.',
          fx({ quality: 18, robustness: 14, explanation: 14, costMonthly: 20 }),
        ),
        opt(
          'lags',
          'Лаги спроса',
          'Спрос за прошлый час, сутки и неделю плюс календарь.',
          fx({
            quality: 28,
            robustness: 12,
            explanation: 6,
            costMonthly: 50,
            traits: ['lags'],
          }),
        ),
        opt(
          'temperature-only',
          'Только температура',
          'Один признак: чем теплее, тем больше прогулка.',
          fx({ quality: 4, robustness: 8, explanation: 4, costMonthly: 0 }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Чем прогнозировать спрос?', [
        opt(
          'baseline',
          'Медиана по часу',
          'Baseline за ноль рублей: медианный спрос для каждого часа.',
          fx({
            quality: 2,
            robustness: 12,
            explanation: 6,
            costMonthly: 0,
            traits: ['baseline'],
          }),
        ),
        opt(
          'linear',
          'Линейная регрессия',
          'Читаемые коэффициенты, быстрый инференс, умеренное качество.',
          fx({
            quality: 18,
            robustness: 18,
            explanation: 24,
            costMonthly: 40,
            traits: ['explainable'],
          }),
        ),
        opt(
          'boost',
          'Градиентный бустинг',
          'Лучше ловит пики, но стоит $140/мес сверху.',
          fx({ quality: 28, robustness: 10, explanation: -2, costMonthly: 140 }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Как сравнивать с медианой?', [
        opt(
          'mae',
          'MAE, поездки',
          'Средняя ошибка в поездках — та же единица, что у baseline.',
          fx({
            quality: 10,
            robustness: 8,
            explanation: 12,
            costMonthly: 0,
            traits: ['mae'],
          }),
        ),
        opt(
          'rmse',
          'RMSE, поездки',
          'Сильнее наказывает редкие большие промахи.',
          fx({ quality: 2, robustness: 2, explanation: 2, costMonthly: 0 }),
        ),
        opt(
          'r2',
          'R²',
          'Доля объяснённой дисперсии без сравнения с медианой.',
          fx({ quality: -2, robustness: -2, explanation: -2, costMonthly: 0 }),
        ),
      ]),
    ],
    baseMetrics: { quality: 20, robustness: 24, explanation: 18 },
    baseCostMonthly: 40,
    budget: 500,
    cases: [
      {
        id: 'holdout',
        title: 'MAE на обучении',
        scenario:
          'Аналитик посчитал MAE на всех данных и получил 39. Это лучше baseline 41.',
        goal: 'Оценка на данных, которых модель не видела.',
        passNote: 'Holdout или CV отделяют оценку от обучения.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['holdout', 'cv-5'],
            message:
              'MAE 39 посчитан на обучении: без holdout или CV модель не с чем сравнивать.',
          },
        ],
      },
      {
        id: 'lags',
        title: 'Пик в 18:00',
        scenario:
          'Утренний пик в 8:00 и вечерний в 18:00. Модель без лагов выдаёт среднее по дню.',
        goal: 'Признаки, которые видят суточный ритм.',
        passNote: 'Лаги спроса возвращают утренний и вечерний пики.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'lags',
            message:
              'Без лагов спроса модель не видит утренний пик и путает будни с выходными.',
          },
        ],
      },
      {
        id: 'cost',
        title: 'Смета $300',
        scenario:
          'Бустинг стоит $140/мес сверху. Экономия от трёх поездок MAE — $90/мес.',
        goal: 'Сборка в бюджете $300/мес.',
        passNote: 'Модель окупается: смета ниже $300/мес.',
        checks: [
          {
            kind: 'maxMonthlyCost',
            value: 300,
            message:
              'Сборка дороже $300/мес: экономия от MAE не окупает инференс.',
          },
        ],
      },
    ],
    hint: 'Baseline нужен, чтобы понять, есть ли сигнал. Но сравнивать надо на данных, которых модель не видела.',
    debrief:
      'Baseline — это пол, ниже которого модель бесполезна. Оценка на обучении этот пол не проверяет. Лаги спроса дают моделям суточный ритм, а MAE позволяет сравнивать с медианой в одних единицах. Самый дорогой бустинг здесь проигрывает по смете.',
    assumptions: [
      'Горизонт прогноза — один час; лаги не выходят за момент прогноза.',
      'Holdout — последние 20% по времени, а не случайные строки.',
    ],
  },
  {
    id: 6,
    chapter: 2,
    title: 'Переобучение',
    subtitle: '120 признаков на 480 анкет',
    objective: 'Найти модель, которая не запоминает сотрудников, а обобщает',
    brief:
      'HR-аналитика прогнозирует уход сотрудника. В датасете 480 анкет, 120 признаков и 16% ушедших. Дерево без ограничений показывает AUC 0,97 на обучении. На новых сотрудниках качество падает сильнее, чем хотелось бы. Нужна честная проверка и регуляризация.',
    dataset: hrAttrition,
    slots: [
      slot('data', 'data', 'Данные', 'Как проверить обобщение?', [
        opt(
          'holdout',
          'Holdout 20%',
          'Отложить 96 анкет и не трогать их до отчёта.',
          fx({
            quality: 8,
            robustness: 14,
            explanation: 10,
            costMonthly: 30,
            traits: ['holdout'],
          }),
        ),
        opt(
          'cv-five',
          '5-fold CV',
          'Пять фолдов, метрика — среднее и разброс.',
          fx({
            quality: 12,
            robustness: 24,
            explanation: 16,
            costMonthly: 80,
            traits: ['cv-5'],
          }),
        ),
        opt(
          'no-split',
          'Обучение на всех 480',
          'Считать AUC на тех же анкетах, где модель училась.',
          fx({
            quality: 26,
            robustness: -30,
            explanation: -12,
            costMonthly: 10,
            leak: 'Метрика посчитана на обучении: модель проверили на тех же 480 строках.',
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что делать с 120 колонками?', [
        opt(
          'all-120',
          'Все 120 признаков',
          'Отдать модели все опросы и категории как есть.',
          fx({
            quality: 24,
            robustness: -18,
            explanation: -8,
            costMonthly: 40,
            traits: ['high-dimensional'],
          }),
        ),
        opt(
          'select-12',
          'Отбор 12 признаков',
          'Оставить признаки с устойчивой связью и убрать утечки.',
          fx({
            quality: 16,
            robustness: 22,
            explanation: 16,
            costMonthly: 50,
            traits: ['feature-selection'],
          }),
        ),
        opt(
          'target-encode',
          'Target encoding всех категорий',
          'Кодировать каждую категорию средним исходом на полном датасете.',
          fx({
            quality: 26,
            robustness: -24,
            explanation: -8,
            costMonthly: 60,
            leak: 'Target encoding обучен на всём датасете, включая validation — утечка.',
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Как ограничить сложность?', [
        opt(
          'tree-unlimited',
          'Дерево без ограничений',
          'Пусть дерево растёт, пока в листьях не останется по одному сотруднику.',
          fx({
            quality: 28,
            robustness: -28,
            explanation: -12,
            costMonthly: 70,
            traits: ['unlimited-depth'],
          }),
        ),
        opt(
          'logreg-l2',
          'LogReg L2',
          'Линейная модель с регуляризацией и читаемыми коэффициентами.',
          fx({
            quality: 14,
            robustness: 22,
            explanation: 22,
            costMonthly: 40,
            traits: ['regularized', 'explainable'],
          }),
        ),
        opt(
          'boost-early',
          'Бустинг + early stopping',
          'Остановка по validation-метрике, глубина ограничена.',
          fx({
            quality: 26,
            robustness: 16,
            explanation: 4,
            costMonthly: 150,
            traits: ['early-stopping'],
          }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Как увидеть переобучение?', [
        opt(
          'roc-auc',
          'ROC-AUC',
          'Сравнить train и validation на одном пороге.',
          fx({ quality: 8, robustness: 6, explanation: 8, costMonthly: 0 }),
        ),
        opt(
          'accuracy',
          'Accuracy',
          'Доля верных ответов при пороге 0,5.',
          fx({ quality: -8, robustness: -8, explanation: -8, costMonthly: 0 }),
        ),
        opt(
          'pr-auc',
          'PR-AUC',
          'Качество на 16% ушедших и разрыв train/validation.',
          fx({
            quality: 12,
            robustness: 8,
            explanation: 12,
            costMonthly: 0,
            traits: ['pr-auc'],
          }),
        ),
      ]),
    ],
    baseMetrics: { quality: 20, robustness: 24, explanation: 16 },
    baseCostMonthly: 40,
    budget: 500,
    cases: [
      {
        id: 'same-rows',
        title: 'AUC 0,97',
        scenario:
          'Модель проверили на тех же 480 анкетах, где она училась, и получили 0,97.',
        goal: 'Метрика на данных, которых модель не видела.',
        passNote: 'Валидация отделена от обучения, 0,97 больше не обманывает.',
        checks: [
          {
            kind: 'forbidsLeak',
            message:
              'Модель проверили на тех же 480 строках, где училась: 0,97 AUC не значит ничего.',
          },
        ],
      },
      {
        id: 'overfit',
        title: 'Разрыв 31 п.п.',
        scenario:
          'На train AUC 0,97, на validation — 0,66. Дерево выросло до 480 листьев.',
        goal: 'Сложность ограничена, разрыв объяснён.',
        passNote: 'Ограничение глубины и регуляризация сократили разрыв.',
        checks: [
          {
            kind: 'forbidsTrait',
            trait: 'unlimited-depth',
            message:
              'Дерево без ограничения глубины запомнило 480 анкет — на новых сотрудниках качество падает.',
          },
          {
            kind: 'minRobustness',
            value: 68,
            message:
              'Разрыв train/validation 31 п.п.: модель переобучена, а не научилась.',
          },
        ],
      },
      {
        id: 'selection',
        title: '120 колонок',
        scenario:
          'На 480 строк приходится 120 признаков. Часть колонок — случайный шум из опроса.',
        goal: 'Отбор признаков или регуляризация.',
        passNote: 'Отбор и регуляризация убрали шум из модели.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['feature-selection', 'regularized', 'early-stopping'],
            message:
              '120 признаков на 480 строках без отбора и регуляризации — шум побеждает сигнал.',
          },
        ],
      },
    ],
    hint: 'На маленьком датасете сложная модель почти всегда показывает отличный train. Смотри на разрыв, а не на пиковую цифру.',
    debrief:
      'Переобучение — это не «плохая модель», а разрыв между train и validation. На 480 строках дерево без ограничений запоминает анкеты. Отбор признаков, L2 и early stopping возвращают задаче смысл. Метрика на обучении не считается проверкой.',
    assumptions: [
      '480 анкет — вся доступная история; новых данных до следующего квартала не будет.',
      'Разрыв train/validation оценивается по одной и той же метрике.',
    ],
  },
  {
    id: 7,
    chapter: 2,
    title: 'Метрика под задачу',
    subtitle: 'Тикет, который нельзя пропустить',
    objective: 'Выбрать метрику, которая отражает цену ошибки, а не удобство отчёта',
    brief:
      'Поддержка получает 80 000 тикетов, 6% из них критичны в ближайшие четыре часа. Пропущенный критичный тикет останавливает оплату у клиента, ложная тревога стоит 15 минут дежурного. Модель уже умеет читать текст, но команда всё ещё смотрит на accuracy.',
    dataset: supportPriority,
    slots: [
      slot('data', 'data', 'Данные', 'Как разделить редкие критические тикеты?', [
        opt(
          'random-split',
          'Случайный split',
          '20% тикетов в test без контроля доли критичных.',
          fx({ quality: 6, robustness: -14, explanation: -6, costMonthly: 40 }),
        ),
        opt(
          'stratified',
          'Стратификация',
          'Сохранить 6% критичных в train и test, убрать дубли.',
          fx({
            quality: 10,
            robustness: 22,
            explanation: 14,
            costMonthly: 70,
            traits: ['stratified', 'dedupe'],
          }),
        ),
        opt(
          'upsample-first',
          'Апсемплинг до split',
          'Размножить критические тикеты, потом разделить выборку.',
          fx({
            quality: 24,
            robustness: -24,
            explanation: -8,
            costMonthly: 80,
            traits: ['upsample-before-split'],
            leak: 'Апсемплинг до разделения: копии тикетов попали в test — загрязнение выборки.',
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что видит модель в тикете?', [
        opt(
          'keywords',
          'Только ключевые слова',
          'Словарь «не работает», «оплата», «срочно».',
          fx({ quality: 8, robustness: 8, explanation: 6, costMonthly: 20 }),
        ),
        opt(
          'text',
          'Текст + канал',
          'TF-IDF по тексту и канал обращения.',
          fx({
            quality: 20,
            robustness: 12,
            explanation: 10,
            costMonthly: 60,
            traits: ['text-tfidf'],
          }),
        ),
        opt(
          'text-meta',
          'Текст + метаданные',
          'Текст, канал, тариф и история клиента.',
          fx({
            quality: 26,
            robustness: 16,
            explanation: 12,
            costMonthly: 100,
            traits: ['text-tfidf', 'metadata'],
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Кто расставляет приоритет?', [
        opt(
          'logreg',
          'LogReg + веса',
          'Быстрый и объяснимый классификатор с class_weight.',
          fx({
            quality: 16,
            robustness: 20,
            explanation: 20,
            costMonthly: 60,
            traits: ['explainable', 'class-weights'],
          }),
        ),
        opt(
          'boost',
          'Градиентный бустинг',
          'Лучше на тексте, но дороже и медленнее на 80k тикетов.',
          fx({ quality: 28, robustness: 8, explanation: -2, costMonthly: 190 }),
        ),
        opt(
          'rules',
          'Правила по словам',
          'Если в теме «оплата» и «срочно» — критично.',
          fx({ quality: 6, robustness: 14, explanation: 10, costMonthly: 0 }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Что оптимизирует дежурный?', [
        opt(
          'accuracy',
          'Accuracy',
          '94% достигается ответом «не критично» для всех.',
          fx({ quality: -12, robustness: -10, explanation: -10, costMonthly: 0 }),
        ),
        opt(
          'roc-auc',
          'ROC-AUC',
          'Общее ранжирование по всем порогам.',
          fx({ quality: 6, robustness: 6, explanation: 6, costMonthly: 0 }),
        ),
        opt(
          'pr-auc',
          'PR-AUC',
          'Качество на 6% критичных с ценой ложной тревоги.',
          fx({
            quality: 16,
            robustness: 8,
            explanation: 14,
            costMonthly: 0,
            traits: ['pr-auc'],
          }),
        ),
      ]),
    ],
    baseMetrics: { quality: 20, robustness: 20, explanation: 16 },
    baseCostMonthly: 50,
    budget: 700,
    cases: [
      {
        id: 'stratify',
        title: '6% критичных',
        scenario:
          'В test из 16 000 тикетов должно остаться около 960 критичных, а не 47.',
        goal: 'Редкий класс сохранён в обеих выборках.',
        passNote: 'Стратификация сохранила 6% критичных в test.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'stratified',
            message:
              'Случайный split оставляет в test слишком мало критичных, чтобы доверять PR-AUC.',
          },
        ],
      },
      {
        id: 'metric',
        title: 'Accuracy 94%',
        scenario:
          'Модель отвечает «не критично» всем и получает accuracy 94%. Пропущенные критичные тикеты останавливают оплату.',
        goal: 'Метрика видит редкий класс.',
        passNote: 'PR-AUC отражает качество на критичных тикетах.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'pr-auc',
            message:
              'Accuracy 94% достигается ответом «не критично»; для 6% критичных нужен PR-AUC.',
          },
        ],
      },
      {
        id: 'cost',
        title: '80 000 тикетов',
        scenario:
          'Бустинг на тексте стоит $190/мес. Дежурный и так перегружен, а ложная тревога стоит 15 минут.',
        goal: 'Сборка в бюджете $380/мес.',
        passNote: 'Модель укладывается в $380/мес и не срывает SLA поддержки.',
        checks: [
          {
            kind: 'maxMonthlyCost',
            value: 380,
            message:
              'Сборка дороже $380/мес: 80 000 тикетов не окупят лишние 100 мс инференса.',
          },
        ],
      },
    ],
    hint: 'Сначала спроси, что дороже: пропустить событие или поднять ложную тревогу. Метрика следует из ответа.',
    debrief:
      'Accuracy удобна, когда классы равны. Здесь критичных 6%, а пропуск дороже ложной тревоги. PR-AUC и recall отражают именно эту асимметрию. Стратификация нужна, чтобы редкий класс не исчез в test. И метрика не отменяет смету: 80 000 тикетов в месяц быстро превращают лишние признаки в счёт.',
    assumptions: [
      'Критичный тикет определён как инцидент, влияющий на оплату в ближайшие 4 часа.',
      'Стоимость ложной тревоги и пропуска фиксирована в брифинге.',
    ],
  },
  {
    id: 8,
    chapter: 2,
    title: 'Кросс-валидация',
    subtitle: 'Прогноз на сутки — только вперёд',
    objective: 'Построить валидацию по времени, а не случайные фолды',
    brief:
      'Энергосеть прогнозирует потребление на сутки вперёд: три года по часам. Случайный k-fold перемешивает даты, и модель незаметно учится на будущем. Нужно сохранить хронологию, лаги и честную метрику в МВт.',
    dataset: energyLoad,
    slots: [
      slot('data', 'data', 'Данные', 'Как делить временной ряд?', [
        opt(
          'random-kfold',
          'Случайный k-fold',
          'Перемешать все часы и разделить на пять случайных фолдов.',
          fx({
            quality: 12,
            robustness: -26,
            explanation: -8,
            costMonthly: 50,
            traits: ['random-kfold'],
            leak: 'Случайный k-fold перемешал даты: модель обучалась на будущем — утечка времени.',
          }),
        ),
        opt(
          'time-split',
          'Хронологический split',
          'Последний год — test, внутри train — rolling-origin.',
          fx({
            quality: 10,
            robustness: 24,
            explanation: 16,
            costMonthly: 70,
            traits: ['time-split', 'rolling-origin'],
          }),
        ),
        opt(
          'train-test',
          'Train = test',
          'Проверить на тех же часах, на которых модель училась.',
          fx({
            quality: 24,
            robustness: -30,
            explanation: -12,
            costMonthly: 20,
            leak: 'Train и test — одни и те же часы; метрика не про перенос на завтра.',
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что доступно на момент прогноза?', [
        opt(
          'calendar',
          'Календарь и погода',
          'Час, день недели, праздник и прогноз температуры.',
          fx({ quality: 16, robustness: 14, explanation: 12, costMonthly: 40 }),
        ),
        opt(
          'lags',
          'Лаги нагрузки',
          'Нагрузка за прошлые сутки и неделю плюс календарь.',
          fx({
            quality: 26,
            robustness: 18,
            explanation: 12,
            costMonthly: 80,
            traits: ['lags', 'weather'],
          }),
        ),
        opt(
          'future-load',
          'Нагрузка завтра',
          'Фактическая нагрузка на следующие сутки — идеальный, но недоступный признак.',
          fx({
            quality: 30,
            robustness: -24,
            explanation: -10,
            costMonthly: 60,
            leak: 'Нагрузка завтра известна только после прогноза — утечка будущего.',
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Чем прогнозировать МВт?', [
        opt(
          'seasonal-naive',
          'Сезонный naive',
          'Повторить нагрузку вчерашнего дня. Baseline за ноль рублей.',
          fx({
            quality: 2,
            robustness: 10,
            explanation: 4,
            costMonthly: 0,
            traits: ['baseline'],
          }),
        ),
        opt(
          'linear',
          'Линейная регрессия',
          'Лаги и температура в понятной форме, быстрый инференс.',
          fx({
            quality: 18,
            robustness: 20,
            explanation: 24,
            costMonthly: 60,
            traits: ['explainable'],
          }),
        ),
        opt(
          'boost',
          'Градиентный бустинг',
          'Лучше на нелинейных пиках, но дороже и капризнее к дрифту.',
          fx({ quality: 28, robustness: 12, explanation: 0, costMonthly: 180 }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'В чём считать ошибку?', [
        opt(
          'mae',
          'MAE, МВт',
          'Средняя ошибка в мегаваттах — понятна диспетчеру.',
          fx({
            quality: 10,
            robustness: 8,
            explanation: 12,
            costMonthly: 0,
            traits: ['mae'],
          }),
        ),
        opt(
          'rmse',
          'RMSE, МВт',
          'Сильнее наказывает редкие пиковые промахи.',
          fx({ quality: 4, robustness: 2, explanation: 2, costMonthly: 0 }),
        ),
        opt(
          'r2',
          'R²',
          'Доля дисперсии без физической единицы.',
          fx({ quality: -2, robustness: -2, explanation: -2, costMonthly: 0 }),
        ),
      ]),
    ],
    baseMetrics: { quality: 20, robustness: 20, explanation: 16 },
    baseCostMonthly: 40,
    budget: 600,
    cases: [
      {
        id: 'future',
        title: 'Случайные фолды',
        scenario:
          'В случайном k-fold модель обучалась на вторнике и проверялась на понедельнике того же месяца.',
        goal: 'Валидация не подглядывает в будущее.',
        passNote: 'Хронологический split: модель всегда проверяется на будущем.',
        checks: [
          {
            kind: 'forbidsLeak',
            message:
              'Случайный k-fold перемешал даты: модель видела будущее — MAE 3,1 МВт недостижим в проде.',
          },
        ],
      },
      {
        id: 'chronology',
        title: 'Последний год',
        scenario:
          'Диспетчер просит проверить модель на последнем годе, а не на случайных часах.',
        goal: 'Test идёт после train по времени.',
        passNote: 'Последний год отделён от train, внутри train — rolling-origin.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['time-split', 'rolling-origin'],
            message:
              'Нужна валидация по времени: последний год — test, а не случайные часы.',
          },
        ],
      },
      {
        id: 'signal',
        title: 'Вечерний пик',
        scenario:
          'В 18:00 нагрузка растёт на 30%. Без лагов модель прогнозирует среднее по больнице.',
        goal: 'Лаги нагрузки и метрика в МВт.',
        passNote: 'Лаги и MAE дают прогноз, который диспетчер может проверить.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'lags',
            message:
              'Без лагов нагрузки модель не знает вечернего пика и прогнозирует среднее.',
          },
          {
            kind: 'requires',
            blockId: 'mae',
            message:
              'Для прогноза в МВт считай MAE: R² не показывает, на сколько мегаватт ты ошибся.',
          },
        ],
      },
    ],
    hint: 'Временной ряд нельзя перемешивать. Если test идёт раньше train, метрика уже не про прод.',
    debrief:
      'Случайный k-fold на временном ряду — это утечка будущего: модель видит соседние часы, которых в проде ещё нет. Хронологический split и rolling-origin воспроизводят реальный горизонт. Лаги дают вечерний пик, MAE говорит на языке диспетчера.',
    assumptions: [
      'Прогноз строится на сутки вперёд; лаги не выходят за момент прогноза.',
      'Последний календарный год считается test-периодом.',
    ],
  },
  {
    id: 9,
    chapter: 3,
    title: 'Дрифт спроса',
    subtitle: 'Когда вчерашняя модель устарела',
    objective: 'Заметить смену данных до того, как упадут MAE и жалобы',
    brief:
      'Прокат велосипедов живёт в проде второй год. После переезда офисов спрос сместился: утренний пик стал позже, а вечерний — короче. MAE вырос с 38 до 57. В логах только предсказания, поэтому непонятно, какой признак изменился. Пора строить мониторинг.',
    dataset: bikeDemand,
    slots: [
      slot('data', 'data', 'Данные', 'Что писать в логи продакшна?', [
        opt(
          'prediction-only',
          'Только предсказания',
          'Сохранять predicted_rentals и timestamp. Дёшево и почти бесполезно.',
          fx({ quality: 2, robustness: -20, explanation: -6, costMonthly: 40 }),
        ),
        opt(
          'full-logging',
          'Вход + предсказание + факт',
          'Логировать признаки, прогноз и фактический спрос для PSI и разбора.',
          fx({
            quality: 12,
            robustness: 24,
            explanation: 18,
            costMonthly: 90,
            traits: ['drift-monitor', 'input-logs'],
          }),
        ),
        opt(
          'sample-one',
          'Сэмпл 1% трафика',
          'Логировать каждый сотый запрос с признаками и прогнозом.',
          fx({
            quality: 4,
            robustness: 8,
            explanation: 2,
            costMonthly: 30,
            traits: ['input-logs'],
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Как не потерять версию фичи?', [
        opt(
          'static-schema',
          'Статичная схема',
          'Одна версия признаков без владельца и истории изменений.',
          fx({ quality: 6, robustness: -14, explanation: -4, costMonthly: 20 }),
        ),
        opt(
          'versioned',
          'Версии фич + owner',
          'У каждой фичи версия, владелец и дата изменения.',
          fx({
            quality: 16,
            robustness: 20,
            explanation: 18,
            costMonthly: 60,
            traits: ['feature-versioning'],
          }),
        ),
        opt(
          'auto-encode',
          'Непрерывное кодирование',
          'Автоматически перекодировать категории без версии.',
          fx({
            quality: 18,
            robustness: -6,
            explanation: -8,
            costMonthly: 50,
            traits: ['auto-encode'],
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Когда переобучать?', [
        opt(
          'freeze',
          'Заморозить модель',
          'Не трогать модель до следующего квартала.',
          fx({ quality: 4, robustness: 10, explanation: 8, costMonthly: 0 }),
        ),
        opt(
          'scheduled',
          'Раз в месяц',
          'Плановое переобучение по календарю.',
          fx({
            quality: 14,
            robustness: 16,
            explanation: 10,
            costMonthly: 80,
            traits: ['scheduled-retrain'],
          }),
        ),
        opt(
          'drift-trigger',
          'Переобучение по PSI > 0,2',
          'Триггер по дрифту плюс еженедельная проверка качества.',
          fx({
            quality: 22,
            robustness: 24,
            explanation: 16,
            costMonthly: 120,
            traits: ['drift-trigger', 'retrain-policy'],
          }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Как поймать смену данных?', [
        opt(
          'psi',
          'PSI + MAE',
          'Сдвиг распределения признаков и ошибка прогноза вместе.',
          fx({
            quality: 14,
            robustness: 12,
            explanation: 14,
            costMonthly: 0,
            traits: ['psi', 'mae'],
          }),
        ),
        opt(
          'mae-only',
          'Только MAE',
          'Следить за ошибкой раз в сутки.',
          fx({
            quality: 8,
            robustness: 4,
            explanation: 6,
            costMonthly: 0,
            traits: ['mae'],
          }),
        ),
        opt(
          'accuracy',
          'Accuracy',
          'Считать долю точных попаданий в поездку.',
          fx({ quality: -10, robustness: -10, explanation: -10, costMonthly: 0 }),
        ),
      ]),
    ],
    baseMetrics: { quality: 24, robustness: 24, explanation: 18 },
    baseCostMonthly: 50,
    budget: 500,
    event: {
      id: 'drift-alert',
      kind: 'drift',
      title: 'Drift alert · PSI 0,34',
      signal: 'Понедельник, 09:12',
      detail:
        'Доля поездок из делового центра упала на 18%, средняя дистанция выросла. PSI по ключевым признакам — 0,34.',
      requiresAnyTrait: ['drift-monitor', 'psi'],
      penalty: { quality: 10, robustness: 20 },
      passNote: 'Дрифт поймали до падения MAE: переобучение запущено по политике.',
      failNote:
        'PSI 0,34: парк поездок сменился, но без входных логов и PSI дрифт заметили только по жалобам.',
    },
    cases: [
      {
        id: 'logs',
        title: 'В логах только прогноз',
        scenario:
          'Продакшн пишет predicted_rentals, но не сохраняет входные признаки.',
        goal: 'По логам можно восстановить, что изменилось.',
        passNote: 'Входные признаки логируются, PSI считается по реальным данным.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'input-logs',
            message:
              'В логах только предсказания: нельзя посчитать PSI и понять, какие признаки ушли.',
          },
        ],
      },
      {
        id: 'retrain',
        title: 'MAE 38 → 57',
        scenario:
          'Спрос сместился после переезда офисов. Модель заморожена с прошлого квартала.',
        goal: 'Есть политика переобучения.',
        passNote: 'Модель переобучается по триггеру, а не по календарю.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['drift-trigger', 'retrain-policy', 'scheduled-retrain'],
            message:
              'Модель заморожена: при смене спроса MAE растёт, а переобучения нет.',
          },
        ],
      },
      {
        id: 'psi',
        title: 'Какой признак ушёл?',
        scenario:
          'Нужно понять, изменилось ли расстояние, время или погода, до следующего отчёта.',
        goal: 'Метрика сдвига распределения.',
        passNote: 'PSI показывает сдвиг признаков, MAE — последствие.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'psi',
            message:
              'Без PSI дрифт замечают по MAE, когда поездки уже сорваны.',
          },
        ],
      },
    ],
    hint: 'Дрифт — это не только падение метрики. Сначала меняется распределение входов, потом качество, потом приходят жалобы.',
    debrief:
      'Модель в проде стареет вместе с данными. Если логировать только предсказания, нельзя ответить на вопрос «что изменилось». Входные признаки, версии фич и PSI дают раннее предупреждение. Переобучение по триггеру дешевле, чем реакция на жалобы.',
    assumptions: [
      'PSI считается по ключевым признакам на окне в семь дней.',
      'Переобучение запускается автоматически при PSI > 0,2 и подтверждается дежурным.',
    ],
  },
  {
    id: 10,
    chapter: 3,
    title: 'Мониторинг',
    subtitle: 'Recall упал, а алерта нет',
    objective: 'Связать модель, данные и дежурного в один контур наблюдения',
    brief:
      'Антифрод в проде ловит 81% фрода на пороге ручной проверки. За неделю recall упал до 63%, но дашборд показывал «всё зелёное»: смотрели только технические метрики. Нужно построить мониторинг качества, lineage признаков и безопасный выкат.',
    dataset: payments,
    slots: [
      slot('data', 'data', 'Данные', 'Что должно разбудить дежурного?', [
        opt(
          'weekly-dashboard',
          'Дашборд раз в неделю',
          'Смотреть recall по понедельникам, без алертов.',
          fx({ quality: 4, robustness: -10, explanation: 2, costMonthly: 40 }),
        ),
        opt(
          'alerts',
          'Алерты на recall',
          'Recall, доля отказов и объём ручных проверок с порогами.',
          fx({
            quality: 12,
            robustness: 24,
            explanation: 18,
            costMonthly: 90,
            traits: ['alerts', 'recall-monitor'],
          }),
        ),
        opt(
          'tech-logs',
          'Только технические логи',
          'CPU, latency и 5xx. Качество модели не входит.',
          fx({ quality: 2, robustness: -16, explanation: -8, costMonthly: 30 }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Как объяснить, что сломалось?', [
        opt(
          'lineage',
          'Lineage фич',
          'Владелец, источник и версия каждого признака.',
          fx({
            quality: 14,
            robustness: 20,
            explanation: 18,
            costMonthly: 70,
            traits: ['lineage'],
          }),
        ),
        opt(
          'no-lineage',
          'Без lineage',
          'Фичи собираются скриптом, источник знает один аналитик.',
          fx({ quality: 8, robustness: -10, explanation: -6, costMonthly: 20 }),
        ),
        opt(
          'shadow-features',
          'Shadow-фичи',
          'Новые признаки считаются в проде, но не влияют на решение.',
          fx({
            quality: 16,
            robustness: 10,
            explanation: 8,
            costMonthly: 60,
            traits: ['shadow-features'],
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Как выкатывать новую версию?', [
        opt(
          'canary',
          'Canary 5% + сравнение',
          'Пять процентов трафика, автоматическое сравнение recall и precision.',
          fx({
            quality: 16,
            robustness: 22,
            explanation: 14,
            costMonthly: 100,
            traits: ['canary'],
          }),
        ),
        opt(
          'big-bang',
          'Big bang на 100%',
          'Выключить старую модель и включить новую на всём трафике.',
          fx({ quality: 20, robustness: -20, explanation: -8, costMonthly: 40 }),
        ),
        opt(
          'manual-canary',
          'Canary, rollback вручную',
          'Пять процентов трафика, откат по звонку дежурного.',
          fx({
            quality: 12,
            robustness: 12,
            explanation: 8,
            costMonthly: 80,
            traits: ['canary'],
          }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Что видит дежурный?', [
        opt(
          'pr-recall',
          'PR-AUC + recall',
          'Качество на редком классе и доля пойманного фрода.',
          fx({
            quality: 14,
            robustness: 10,
            explanation: 14,
            costMonthly: 0,
            traits: ['pr-auc', 'recall'],
          }),
        ),
        opt(
          'roc-only',
          'Только ROC-AUC',
          'Общее ранжирование без порога ручной проверки.',
          fx({ quality: 6, robustness: 4, explanation: 6, costMonthly: 0 }),
        ),
        opt(
          'accuracy',
          'Accuracy',
          'Доля верных ответов при пороге 0,5.',
          fx({ quality: -10, robustness: -10, explanation: -10, costMonthly: 0 }),
        ),
      ]),
    ],
    baseMetrics: { quality: 28, robustness: 24, explanation: 18 },
    baseCostMonthly: 60,
    budget: 600,
    event: {
      id: 'recall-drop',
      kind: 'monitoring',
      title: 'Recall 81% → 63%',
      signal: 'Среда, 14:40',
      detail:
        'Доля пойманного фрода упала на 18 п.п. Технические метрики в норме, жалоб пока нет.',
      requiresAnyTrait: ['alerts', 'recall-monitor'],
      penalty: { quality: 10, robustness: 20 },
      passNote: 'Алерт сработал на recall, дежурный поднял порог до разбора.',
      failNote:
        'Recall упал с 81% до 63%, алерта нет — о проблеме узнали из жалоб.',
    },
    cases: [
      {
        id: 'alert',
        title: 'Зелёный дашборд',
        scenario:
          'Latency и 5xx в норме, а recall падает. Дежурный смотрит только технические метрики.',
        goal: 'Алерт на качество модели.',
        passNote: 'Алерт на recall сработал раньше жалоб.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'alerts',
            message:
              'Нет алерта на recall: падение с 81% до 63% замечают только по жалобам.',
          },
        ],
      },
      {
        id: 'lineage',
        title: 'Какой признак сломался?',
        scenario:
          'После релиза фича-стора один признак стал приходить с задержкой в шесть часов.',
        goal: 'Источник и владелец признака известны.',
        passNote: 'Lineage показал, какой признак и какой релиз изменили распределение.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'lineage',
            message:
              'Без lineage неясно, какой признак изменился; фича-стор и модель расходятся.',
          },
        ],
      },
      {
        id: 'release',
        title: 'Выкат на 100%',
        scenario:
          'Новая модель показывает +2 п.п. PR-AUC на исторических данных. Её хотят включить на всех клиентах сразу.',
        goal: 'Безопасный выкат с возможностью отката.',
        passNote: 'Canary ограничил радиус поражения, сравнение прошло до полного выката.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'canary',
            message:
              'Big bang на 100%: откат занимает часы, а фрод уже прошёл.',
          },
        ],
      },
    ],
    hint: 'Технические метрики не заменяют метрики качества. Алерт должен быть на recall или PR-AUC, а выкат — сначала на пяти процентах.',
    debrief:
      'Мониторинг — это не дашборд, на который никто не смотрит. Нужны пороги на recall и PR-AUC, lineage признаков и canary-выкат. Big bang экономит час инженера и стоит часы ручных разборов. Дежурный должен получить сигнал до того, как его заметит клиент.',
    assumptions: [
      'Recall считается на размеченной выборке ручных проверок за последние 24 часа.',
      'Canary сравнивает новую модель со старой на одном и том же трафике.',
    ],
  },
  {
    id: 11,
    chapter: 3,
    title: 'Стоимость инференса',
    subtitle: '3,1 млн прогнозов в день',
    objective: 'Сохранить качество, когда счёт за инференс вырос в 2,4 раза',
    brief:
      'Сервис прогнозирует спрос на велосипеды для 3,1 млн запросов в день. После добавления 120 признаков и бустинга счёт вырос с $450 до $1 080 в месяц. MAE улучшился на 2,3 поездки. Нужно решить, что из этого действительно стоит денег.',
    dataset: bikeDemand,
    slots: [
      slot('data', 'data', 'Данные', 'Как считать прогнозы?', [
        opt(
          'full-traffic',
          'На каждом запросе',
          'Считать полный пайплайн на каждый из 3,1 млн запросов.',
          fx({ quality: 10, robustness: -10, explanation: 2, costMonthly: 120 }),
        ),
        opt(
          'sampling-cache',
          'Сэмплинг + кэш',
          'Кэшировать повторяющиеся запросы и считать 10% уникальных.',
          fx({
            quality: 8,
            robustness: -6,
            explanation: 4,
            costMonthly: 50,
            traits: ['sampling', 'cache'],
          }),
        ),
        opt(
          'batching',
          'Батчинг раз в 5 минут',
          'Считать прогнозы пакетами, допуская задержку до пяти минут.',
          fx({
            quality: 12,
            robustness: 14,
            explanation: 8,
            costMonthly: 40,
            traits: ['batching'],
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Сколько признаков тянуть в онлайн?', [
        opt(
          'all-features',
          '120 признаков',
          'Все фичи из витрины, включая редкие и тяжёлые.',
          fx({ quality: 24, robustness: 6, explanation: -8, costMonthly: 160 }),
        ),
        opt(
          'top-12',
          '12 признаков',
          'Отбор по важности и стоимости расчёта.',
          fx({
            quality: 20,
            robustness: 18,
            explanation: 12,
            costMonthly: 50,
            traits: ['feature-selection'],
          }),
        ),
        opt(
          'embeddings',
          'Эмбеддинги 768',
          'Тяжёлые векторные признаки для максимального качества.',
          fx({ quality: 22, robustness: -4, explanation: -10, costMonthly: 200 }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Чем платить за качество?', [
        opt(
          'boost',
          'Бустинг',
          'Лучшее качество, самый дорогой инференс.',
          fx({ quality: 28, robustness: 8, explanation: -4, costMonthly: 240 }),
        ),
        opt(
          'distilled',
          'Дистилляция в LogReg',
          'LogReg учится на предсказаниях бустинга: дешевле в 3 раза.',
          fx({
            quality: 18,
            robustness: 20,
            explanation: 18,
            costMonthly: 70,
            traits: ['distilled', 'explainable'],
          }),
        ),
        opt(
          'rules',
          'Правила по часу',
          'Простые пороги для будней и выходных.',
          fx({ quality: 4, robustness: 14, explanation: 8, costMonthly: 10 }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Что оптимизировать?', [
        opt(
          'mae',
          'MAE',
          'Качество в поездках, без учёта счёта.',
          fx({
            quality: 10,
            robustness: 8,
            explanation: 12,
            costMonthly: 0,
            traits: ['mae'],
          }),
        ),
        opt(
          'cost-per-prediction',
          'MAE + $/прогноз',
          'Качество и стоимость на один запрос в одном отчёте.',
          fx({
            quality: 12,
            robustness: 10,
            explanation: 16,
            costMonthly: 0,
            traits: ['mae', 'cost-metric'],
          }),
        ),
        opt(
          'rmse',
          'RMSE',
          'Качество с сильным штрафом за пиковые промахи.',
          fx({ quality: 2, robustness: 2, explanation: 2, costMonthly: 0 }),
        ),
      ]),
    ],
    baseMetrics: { quality: 30, robustness: 24, explanation: 18 },
    baseCostMonthly: 50,
    budget: 600,
    event: {
      id: 'cost-spike',
      kind: 'cost',
      title: 'Cost spike · ×2,4',
      signal: 'Пятница, 11:05',
      detail:
        'Счёт за инференс вырос с $450 до $1 080. 120 признаков и бустинг считаются на каждом запросе.',
      requiresAnyTrait: ['feature-selection', 'distilled', 'batching'],
      penalty: { quality: 8, robustness: 12, costMonthly: 220 },
      passNote: 'Контроль стоимости сработал: счёт вернулся к $460/мес.',
      failNote:
        'Инференс вырос в 2,4×: 120 признаков и бустинг на каждом запросе. Счёт $1 080/мес.',
    },
    cases: [
      {
        id: 'features',
        title: '120 признаков',
        scenario:
          'Каждый запрос тянет 120 полей из витрины. Половина не влияет на прогноз.',
        goal: 'Стоимость признаков под контролем.',
        passNote: 'Отбор признаков или дистилляция убрали лишнюю работу.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['feature-selection', 'distilled'],
            message:
              '120 признаков на каждом запросе — счёт растёт быстрее качества.',
          },
        ],
      },
      {
        id: 'unit-economics',
        title: 'Качество или счёт',
        scenario:
          'MAE улучшился на 2,3 поездки, а счёт вырос на $630 в месяц.',
        goal: 'Стоимость прогноза измеряется вместе с качеством.',
        passNote: 'MAE и $/прогноз смотрят в одном отчёте.',
        checks: [
          {
            kind: 'requiresTrait',
            trait: 'cost-metric',
            message:
              'Считай MAE и стоимость предсказания вместе: иначе оптимизируешь только качество.',
          },
        ],
      },
      {
        id: 'budget',
        title: 'Смета $450',
        scenario:
          'На 3,1 млн запросов в день даже $0,0001 за прогноз превращается в реальный счёт.',
        goal: 'Сборка в бюджете $450/мес.',
        passNote: 'Сборка укладывается в $450/мес без потери сигнала.',
        checks: [
          {
            kind: 'maxMonthlyCost',
            value: 450,
            message:
              'Инференс дороже $450/мес на 3,1 млн запросов — юнит-экономика отрицательная.',
          },
        ],
      },
    ],
    hint: 'Стоимость — тоже метрика. Сравнивай прирост MAE с приростом счёта, а не с абстрактным «качеством».',
    debrief:
      'На больших объёмах стоимость инференса становится продуктовой метрикой. 120 признаков и бустинг дают +2,3 поездки MAE и +$630 счёта. Дистилляция, отбор признаков и батчинг возвращают юнит-экономику. Считать MAE и $/прогноз нужно вместе.',
    assumptions: [
      'Стоимость включает онлайн-признаки и инференс, но не разметку.',
      'Задержка батчинга до пяти минут допустима для прогноза спроса.',
    ],
  },
  {
    id: 12,
    chapter: 3,
    title: 'Запуск в прод',
    subtitle: 'Ночь, когда скор выходит к заёмщикам',
    objective: 'Собрать пять слотов: данные, признаки, модель, метрику и план запуска',
    brief:
      'Кредитный скор готов к запуску на 10 418 заявках в месяц. Нужно собрать пять слотов: данные, признаки, модель, метрику и план запуска. В витрине есть decision_status и refund_issued_at, обновляемые после решения. Служба риска требует PR-AUC, canary и понятный откат. Это финальный экзамен по всем трём главам.',
    dataset: creditApps,
    boss: true,
    slots: [
      slot('data', 'data', 'Данные', 'Какой срез и split пойдут в прод?', [
        opt(
          'snapshot',
          'Снимок + дедуп + стратификация',
          'Только поля до решения, дубли удалены, 8% дефолтов сохранены в split.',
          fx({
            quality: 14,
            robustness: 24,
            explanation: 18,
            costMonthly: 120,
            traits: ['dedupe', 'stratified', 'cutoff', 'pre-event'],
          }),
        ),
        opt(
          'fast-export',
          'Быстрый экспорт витрины',
          'Все поля, включая decision_status и refund_issued_at: AUC будет отличным.',
          fx({
            quality: 24,
            robustness: -28,
            explanation: -10,
            costMonthly: 50,
            leak: 'Витрина содержит decision_status после решения — целевая утечка при запуске.',
          }),
        ),
        opt(
          'historical',
          'Историческое окно 24 мес',
          'Два года истории, дедупликация и хронологический split.',
          fx({
            quality: 10,
            robustness: 18,
            explanation: 12,
            costMonthly: 90,
            traits: ['time-split', 'dedupe'],
          }),
        ),
      ]),
      slot('features', 'features', 'Признаки', 'Что увидит модель в момент скоринга?', [
        opt(
          'ratios',
          'Долг/доход + стаж',
          'Отношения и стаж, доступные из заявки.',
          fx({
            quality: 20,
            robustness: 18,
            explanation: 18,
            costMonthly: 60,
            traits: ['ratios'],
          }),
        ),
        opt(
          'crm-status',
          'Статус заявки из CRM',
          'Текущий статус и сумма одобрения из CRM.',
          fx({
            quality: 28,
            robustness: -24,
            explanation: -8,
            costMonthly: 40,
            leak: 'Статус заявки из CRM обновляется после решения — утечка.',
          }),
        ),
        opt(
          'bureau',
          'Бюро + история',
          'Кредитная история из бюро и прошлые заявки клиента.',
          fx({
            quality: 26,
            robustness: 16,
            explanation: 12,
            costMonthly: 120,
            traits: ['bureau'],
          }),
        ),
      ]),
      slot('model', 'model', 'Модель', 'Что выйдет к заёмщикам?', [
        opt(
          'logreg',
          'LogReg L2',
          'Прозрачные коэффициенты, стабильный инференс, дешёвый аудит.',
          fx({
            quality: 16,
            robustness: 20,
            explanation: 22,
            costMonthly: 80,
            traits: ['explainable', 'regularized'],
          }),
        ),
        opt(
          'boost',
          'Градиентный бустинг',
          'Выше качество, но нужен отдельный контур объяснений.',
          fx({ quality: 28, robustness: 10, explanation: 2, costMonthly: 220 }),
        ),
        opt(
          'ensemble',
          'Бустинг + LogReg',
          'Ансамбль двух моделей: максимум качества и стоимости.',
          fx({
            quality: 30,
            robustness: 16,
            explanation: 8,
            costMonthly: 280,
            traits: ['ensemble'],
          }),
        ),
      ]),
      slot('metric', 'metric', 'Метрика', 'Что показывает совету директоров?', [
        opt(
          'pr-auc',
          'PR-AUC + recall',
          'Качество на 8% дефолтов и доля пойманных на пороге.',
          fx({
            quality: 14,
            robustness: 8,
            explanation: 14,
            costMonthly: 0,
            traits: ['pr-auc', 'recall'],
          }),
        ),
        opt(
          'roc-auc',
          'ROC-AUC',
          'Общее ранжирование без цены ошибки.',
          fx({ quality: 8, robustness: 6, explanation: 8, costMonthly: 0 }),
        ),
        opt(
          'accuracy',
          'Accuracy',
          'Доля верных ответов при пороге 0,5.',
          fx({ quality: -12, robustness: -10, explanation: -12, costMonthly: 0 }),
        ),
      ]),
      slot('release', 'release', 'План запуска', 'Как выкатываем и откатываем?', [
        opt(
          'canary',
          'Canary 5% + авто-rollback',
          'Пять процентов на 48 часов, drift- и recall-алерты, откат по порогу.',
          fx({
            quality: 12,
            robustness: 26,
            explanation: 18,
            costMonthly: 120,
            traits: ['canary', 'drift-monitor', 'auto-rollback'],
          }),
        ),
        opt(
          'big-bang',
          'Big bang на 100%',
          'Включить всем сразу, откат вручную по звонку.',
          fx({ quality: 8, robustness: -26, explanation: -10, costMonthly: 30 }),
        ),
        opt(
          'shadow',
          'Shadow 2 недели → canary 10%',
          'Две недели теневого режима, затем 10% с rollback по чек-листу.',
          fx({
            quality: 10,
            robustness: 22,
            explanation: 20,
            costMonthly: 90,
            traits: ['shadow', 'canary', 'manual-rollback', 'drift-monitor'],
          }),
        ),
      ]),
    ],
    baseMetrics: { quality: 24, robustness: 24, explanation: 18 },
    baseCostMonthly: 80,
    budget: 700,
    event: {
      id: 'boss-drift',
      kind: 'drift',
      title: 'Drift alert · PSI 0,29',
      signal: 'Ночь запуска, 02:18',
      detail:
        'Через три дня после canary PSI по debt_ratio вырос до 0,29. Precision на канареечной группе упал на 6 п.п.',
      requiresAnyTrait: ['drift-monitor'],
      penalty: { quality: 8, robustness: 18 },
      passNote: 'Drift-алерт сработал, canary остановлен до полного выката.',
      failNote:
        'PSI 0,29: без drift-мониторинга модель скорила новых заёмщиков по старым правилам.',
    },
    cases: [
      {
        id: 'snapshot',
        title: 'Снимок до решения',
        scenario:
          'В витрине есть decision_status и refund_issued_at. Они обновляются после решения по заявке.',
        goal: 'Ни одного post-event признака.',
        passNote: 'Снимок и признаки доступны в момент скоринга.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['pre-event', 'cutoff'],
            message:
              'В витрине есть decision_status после решения — модель видит будущее.',
          },
          {
            kind: 'forbidsLeak',
            message:
              'Целевая утечка: decision_status или refund_issued_at появляются после решения.',
          },
        ],
      },
      {
        id: 'metric',
        title: 'Цена пропущенного дефолта',
        scenario:
          'Дефолтов 8%. Пропущенный дефолт стоит 240 000 ₽, ложная тревога — 4 000 ₽.',
        goal: 'Метрика отражает цену ошибки.',
        passNote: 'PR-AUC и recall отражают цену пропущенного дефолта.',
        checks: [
          {
            kind: 'requires',
            blockId: 'pr-auc',
            message:
              'Accuracy 92% достигается отказом всем; при цене пропуска нужен PR-AUC.',
          },
        ],
      },
      {
        id: 'launch',
        title: 'Ночь запуска',
        scenario:
          'Canary 5% на 48 часов. PSI ползёт, precision падает на 6 п.п. Нужен план действий.',
        goal: 'Запуск с мониторингом, откатом и сметой.',
        passNote: 'Canary, drift-алерт и откат сработали до роста отказов.',
        checks: [
          {
            kind: 'requiresAnyTrait',
            traits: ['canary'],
            message:
              'Big bang без canary: первый баг увидит заёмщик, а не дежурный.',
          },
          {
            kind: 'requiresAnyTrait',
            traits: ['drift-monitor'],
            message:
              'Нет drift-мониторинга: PSI 0,29 заметят по росту отказов.',
          },
          {
            kind: 'requiresAnyTrait',
            traits: ['auto-rollback', 'manual-rollback'],
            message:
              'Нет плана отката: при падении precision модель останется в проде.',
          },
          {
            kind: 'maxMonthlyCost',
            value: 700,
            message:
              'Запуск дороже $700/мес: скор на 10 418 заявках не окупит ансамбль и лишние признаки.',
          },
        ],
      },
    ],
    hint: 'Финальный уровень проверяет всё сразу: снимок до решения, PR-AUC, canary, drift-алерт и откат. Один слот не спасает остальные.',
    debrief:
      'Запуск — это не момент, когда модель стала «готовой», а набор решений: какие поля доступны в момент скоринга, как измеряется цена ошибки, что произойдёт при дрифте и кто нажмёт откат. Canary ограничивает радиус поражения. PR-AUC не даёт 8% дефолтов раствориться в accuracy. План отката существует до инцидента, а не после.',
    assumptions: [
      'Бюджет $700/мес включает инференс, мониторинг и canary-контур.',
      'Canary длится 48 часов; откат возвращает предыдущую версию скора без потери заявок.',
      'Все данные синтетические; целевая метрика задана службой риска.',
    ],
  },
]

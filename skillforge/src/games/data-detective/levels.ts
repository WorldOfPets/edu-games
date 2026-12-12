import type {
  AggregateFn,
  CompareOp,
  DataLevel,
  Database,
  HavingCondition,
  JoinClause,
  LevelCheck,
  OrderItem,
  SelectItem,
  SqlQuery,
  WhereCondition,
} from './types'

export const DATA_DETECTIVE_TOTAL_LEVELS = 12

export const DATA_DETECTIVE_CHAPTERS = [
  {
    id: 1,
    name: 'SQL',
    title: 'Глава 1 · SQL',
    subtitle: 'SELECT и WHERE, JOIN, GROUP BY с HAVING, подзапрос',
  },
  {
    id: 2,
    name: 'Качество данных',
    title: 'Глава 2 · Качество данных',
    subtitle: 'NULL, дубли, выбросы и устаревшие логи',
  },
  {
    id: 3,
    name: 'Дела',
    title: 'Глава 3 · Дела',
    subtitle: 'Кольцо подрядчиков, утечка, отчёт совету и суд',
  },
] as const

const grusha: Database = {
  id: 'grusha',
  label: 'Лавка «Груша»',
  description:
    'Онлайн-лавка продуктов в трёх городах. Четыре таблицы: клиенты, курьеры, заказы и позиции заказов.',
  note:
    'total_rub в orders — сумма после скидок, поэтому она не обязана совпадать с суммой order_items. Это не ошибка, а правило витрины.',
  tables: [
    {
      name: 'customers',
      label: 'Клиенты',
      description: 'Профили покупателей: город, сегмент, дата регистрации.',
      columns: [
        { name: 'id', label: 'ID клиента', type: 'integer' },
        { name: 'name', label: 'Имя', type: 'text' },
        { name: 'city', label: 'Город', type: 'text' },
        { name: 'segment', label: 'Сегмент', type: 'text' },
        { name: 'created_at', label: 'Дата регистрации', type: 'date' },
      ],
      rows: [
        { id: 1, name: 'Анна Петрова', city: 'Казань', segment: 'постоянный', created_at: '2025-11-02' },
        { id: 2, name: 'Ильдар Сафин', city: 'Казань', segment: 'новый', created_at: '2026-01-14' },
        { id: 3, name: 'Мария Ким', city: 'Самара', segment: 'постоянный', created_at: '2025-09-21' },
        { id: 4, name: 'Олег Дрозд', city: 'Самара', segment: 'новый', created_at: '2026-02-03' },
        { id: 5, name: 'Нина Волкова', city: 'Уфа', segment: 'постоянный', created_at: '2025-12-11' },
        { id: 6, name: 'Тимур Асланов', city: 'Уфа', segment: 'новый', created_at: '2026-02-27' },
      ],
    },
    {
      name: 'couriers',
      label: 'Курьеры',
      description: 'Штатные курьеры и их основная зона.',
      columns: [
        { name: 'id', label: 'ID курьера', type: 'integer' },
        { name: 'name', label: 'Имя', type: 'text' },
        { name: 'zone', label: 'Зона', type: 'text' },
        { name: 'transport', label: 'Транспорт', type: 'text' },
        { name: 'hired_at', label: 'Дата найма', type: 'date' },
      ],
      rows: [
        { id: 1, name: 'Аскольд Гринёв', zone: 'Казань', transport: 'велосипед', hired_at: '2024-04-01' },
        { id: 2, name: 'Лейла Мустафина', zone: 'Самара', transport: 'авто', hired_at: '2025-02-10' },
        { id: 3, name: 'Пётр Соколов', zone: 'Уфа', transport: 'пешком', hired_at: '2025-07-15' },
        { id: 4, name: 'Дина Ершова', zone: 'Казань', transport: 'авто', hired_at: '2026-01-09' },
      ],
    },
    {
      name: 'orders',
      label: 'Заказы',
      description: 'Один заказ — одна строка. Статус меняется вручную в админке.',
      columns: [
        { name: 'id', label: 'ID заказа', type: 'integer' },
        { name: 'customer_id', label: 'Клиент', type: 'integer' },
        { name: 'courier_id', label: 'Курьер', type: 'integer' },
        { name: 'placed_at', label: 'Дата заказа', type: 'date' },
        { name: 'total_rub', label: 'Сумма, ₽', type: 'integer' },
        { name: 'status', label: 'Статус', type: 'text' },
      ],
      rows: [
        { id: 1, customer_id: 1, courier_id: 1, placed_at: '2026-03-01', total_rub: 2400, status: 'доставлен' },
        { id: 2, customer_id: 2, courier_id: 4, placed_at: '2026-03-02', total_rub: 1180, status: 'доставлен' },
        { id: 3, customer_id: 3, courier_id: 2, placed_at: '2026-03-02', total_rub: 5600, status: 'доставлен' },
        { id: 4, customer_id: 4, courier_id: 2, placed_at: '2026-03-03', total_rub: 730, status: 'отменён' },
        { id: 5, customer_id: 5, courier_id: 3, placed_at: '2026-03-04', total_rub: 3120, status: 'доставлен' },
        { id: 6, customer_id: 1, courier_id: 4, placed_at: '2026-03-05', total_rub: 980, status: 'доставлен' },
        { id: 7, customer_id: 6, courier_id: 3, placed_at: '2026-03-06', total_rub: 4310, status: 'доставлен' },
        { id: 8, customer_id: 3, courier_id: 2, placed_at: '2026-03-07', total_rub: 2750, status: 'доставлен' },
        { id: 9, customer_id: 2, courier_id: 1, placed_at: '2026-03-08', total_rub: 6400, status: 'доставлен' },
        { id: 10, customer_id: 5, courier_id: 1, placed_at: '2026-03-09', total_rub: 1500, status: 'отменён' },
      ],
    },
    {
      name: 'order_items',
      label: 'Позиции заказов',
      description: 'Товары внутри заказа. Скидки применяются к orders.total_rub.',
      columns: [
        { name: 'id', label: 'ID позиции', type: 'integer' },
        { name: 'order_id', label: 'Заказ', type: 'integer' },
        { name: 'product', label: 'Товар', type: 'text' },
        { name: 'qty', label: 'Количество', type: 'integer' },
        { name: 'price_rub', label: 'Цена, ₽', type: 'integer' },
      ],
      rows: [
        { id: 1, order_id: 1, product: 'яблоки', qty: 2, price_rub: 500 },
        { id: 2, order_id: 1, product: 'сыр', qty: 1, price_rub: 900 },
        { id: 3, order_id: 1, product: 'хлеб', qty: 5, price_rub: 100 },
        { id: 4, order_id: 2, product: 'кофе', qty: 1, price_rub: 890 },
        { id: 5, order_id: 2, product: 'молоко', qty: 2, price_rub: 145 },
        { id: 6, order_id: 3, product: 'мясо', qty: 2, price_rub: 1900 },
        { id: 7, order_id: 3, product: 'соус', qty: 1, price_rub: 1800 },
        { id: 8, order_id: 4, product: 'чай', qty: 1, price_rub: 730 },
        { id: 9, order_id: 5, product: 'рыба', qty: 1, price_rub: 2700 },
        { id: 10, order_id: 5, product: 'сыр', qty: 1, price_rub: 420 },
        { id: 11, order_id: 6, product: 'кофе', qty: 1, price_rub: 890 },
        { id: 12, order_id: 6, product: 'хлеб', qty: 2, price_rub: 45 },
        { id: 13, order_id: 7, product: 'мясо', qty: 1, price_rub: 2900 },
        { id: 14, order_id: 7, product: 'яблоки', qty: 2, price_rub: 180 },
        { id: 15, order_id: 7, product: 'сыр', qty: 1, price_rub: 1050 },
        { id: 16, order_id: 8, product: 'рыба', qty: 1, price_rub: 2150 },
        { id: 17, order_id: 8, product: 'молоко', qty: 2, price_rub: 300 },
        { id: 18, order_id: 9, product: 'мясо', qty: 2, price_rub: 2500 },
        { id: 19, order_id: 9, product: 'сыр', qty: 1, price_rub: 1400 },
        { id: 20, order_id: 10, product: 'чай', qty: 1, price_rub: 730 },
        { id: 21, order_id: 10, product: 'кофе', qty: 1, price_rub: 770 },
      ],
    },
  ],
}

const osina: Database = {
  id: 'osina',
  label: 'Пункт выдачи «Осина»',
  description:
    'Склад и пункт выдачи партнёрской сети. Отправления, сканы и справочник пунктов.',
  note:
    'В shipments намеренно грязные данные: NULL в delivered_at, дубли order_id, смешанные форматы дат и выбросы duration_min.',
  tables: [
    {
      name: 'points',
      label: 'Пункты выдачи',
      description: 'Четыре пункта в трёх городах и часы работы.',
      columns: [
        { name: 'id', label: 'ID пункта', type: 'integer' },
        { name: 'city', label: 'Город', type: 'text' },
        { name: 'address', label: 'Адрес', type: 'text' },
        { name: 'open_from', label: 'Открытие', type: 'text' },
        { name: 'open_to', label: 'Закрытие', type: 'text' },
      ],
      rows: [
        { id: 1, city: 'Казань', address: 'Осиновая, 14', open_from: '08:00', open_to: '21:00' },
        { id: 2, city: 'Самара', address: 'Речная, 3', open_from: '09:00', open_to: '20:00' },
        { id: 3, city: 'Уфа', address: 'Лесной, 27', open_from: '10:00', open_to: '19:00' },
        { id: 4, city: 'Казань', address: 'Северная, 8', open_from: '08:00', open_to: '22:00' },
      ],
    },
    {
      name: 'couriers',
      label: 'Курьеры',
      description: 'Три курьера, прикреплённые к пунктам.',
      columns: [
        { name: 'id', label: 'ID курьера', type: 'integer' },
        { name: 'name', label: 'Имя', type: 'text' },
        { name: 'point_id', label: 'Пункт', type: 'integer' },
        { name: 'transport', label: 'Транспорт', type: 'text' },
        { name: 'hired_at', label: 'Дата найма', type: 'date' },
      ],
      rows: [
        { id: 1, name: 'Аскольд Гринёв', point_id: 1, transport: 'велосипед', hired_at: '2024-04-01' },
        { id: 2, name: 'Лейла Мустафина', point_id: 2, transport: 'авто', hired_at: '2025-02-10' },
        { id: 3, name: 'Пётр Соколов', point_id: 3, transport: 'пешком', hired_at: '2025-07-15' },
      ],
    },
    {
      name: 'shipments',
      label: 'Отправления',
      description: 'Одна строка — одно отправление. duration_min заполняется сканером.',
      columns: [
        { name: 'id', label: 'ID отправления', type: 'integer' },
        { name: 'order_id', label: 'Заказ', type: 'integer' },
        { name: 'courier_id', label: 'Курьер', type: 'integer' },
        { name: 'shipped_at', label: 'Отправлено', type: 'datetime' },
        { name: 'delivered_at', label: 'Доставлено', type: 'datetime' },
        { name: 'duration_min', label: 'Длительность, мин', type: 'integer' },
        { name: 'status', label: 'Статус', type: 'text' },
      ],
      rows: [
        { id: 1, order_id: 501, courier_id: 1, shipped_at: '2026-02-01T09:10', delivered_at: '2026-02-01T10:05', duration_min: 55, status: 'доставлен' },
        { id: 2, order_id: 502, courier_id: 2, shipped_at: '2026-02-01T09:20', delivered_at: null, duration_min: null, status: 'в пути' },
        { id: 3, order_id: 503, courier_id: 1, shipped_at: '2026-02-02T08:00', delivered_at: '2026-02-02T08:06', duration_min: 6, status: 'доставлен' },
        { id: 4, order_id: 503, courier_id: 1, shipped_at: '2026-02-02T08:00', delivered_at: '2026-02-02T08:04', duration_min: 4, status: 'доставлен' },
        { id: 5, order_id: 504, courier_id: 3, shipped_at: '2026-02-03T12:00', delivered_at: '03.02.2026 16:40', duration_min: 280, status: 'доставлен' },
        { id: 6, order_id: 505, courier_id: 2, shipped_at: '2026-02-03T13:15', delivered_at: '2026-02-04T09:30', duration_min: 1215, status: 'доставлен' },
        { id: 7, order_id: 506, courier_id: 3, shipped_at: '2026-02-04T10:00', delivered_at: null, duration_min: null, status: 'отменён' },
        { id: 8, order_id: 507, courier_id: 1, shipped_at: '2026-02-04T11:30', delivered_at: '2026-02-04T12:20', duration_min: 50, status: 'доставлен' },
        { id: 9, order_id: 507, courier_id: 2, shipped_at: '2026-02-05T09:00', delivered_at: '2026-02-05T09:50', duration_min: 50, status: 'доставлен' },
        { id: 10, order_id: 508, courier_id: 3, shipped_at: '2026-02-05T15:00', delivered_at: '2026-02-05T15:45', duration_min: 45, status: 'доставлен' },
        { id: 11, order_id: 509, courier_id: 2, shipped_at: '2026-02-06T08:45', delivered_at: '2026-02-06 12:10', duration_min: 205, status: 'доставлен' },
        { id: 12, order_id: 510, courier_id: 1, shipped_at: '2026-02-06T14:00', delivered_at: null, duration_min: null, status: 'в пути' },
        { id: 13, order_id: 511, courier_id: 3, shipped_at: '2026-02-07T10:20', delivered_at: '2026-02-07T10:34', duration_min: 14, status: 'доставлен' },
        { id: 14, order_id: 512, courier_id: 2, shipped_at: '2026-02-07T16:00', delivered_at: '2026-02-07T19:50', duration_min: 230, status: 'доставлен' },
      ],
    },
    {
      name: 'scans',
      label: 'Сканы',
      description: 'События сканера. Лог пишется асинхронно и иногда приходит с задержкой.',
      columns: [
        { name: 'id', label: 'ID скана', type: 'integer' },
        { name: 'shipment_id', label: 'Отправление', type: 'integer' },
        { name: 'courier_id', label: 'Курьер', type: 'integer' },
        { name: 'action', label: 'Действие', type: 'text' },
        { name: 'scanned_at', label: 'Время скана', type: 'datetime' },
        { name: 'device', label: 'Устройство', type: 'text' },
      ],
      rows: [
        { id: 1, shipment_id: 1, courier_id: 1, action: 'выдано', scanned_at: '2026-02-01T10:06', device: 'ТСД-04' },
        { id: 2, shipment_id: 3, courier_id: 1, action: 'выдано', scanned_at: '2026-02-02T08:07', device: 'ТСД-04' },
        { id: 3, shipment_id: 6, courier_id: 2, action: 'в пути', scanned_at: '2026-02-03T13:16', device: 'ТСД-07' },
        { id: 4, shipment_id: 6, courier_id: 2, action: 'выдано', scanned_at: '2026-02-04T09:31', device: 'ТСД-07' },
        { id: 5, shipment_id: 8, courier_id: 1, action: 'выдано', scanned_at: '2026-02-04T12:21', device: 'ТСД-04' },
        { id: 6, shipment_id: 9, courier_id: 2, action: 'выдано', scanned_at: '2026-02-05T09:51', device: 'ТСД-07' },
        { id: 7, shipment_id: 10, courier_id: 3, action: 'выдано', scanned_at: '2026-02-05T15:44', device: 'ТСД-02' },
        { id: 8, shipment_id: 13, courier_id: 3, action: 'выдано', scanned_at: '2026-02-07T10:33', device: 'ТСД-02' },
        { id: 9, shipment_id: 2, courier_id: 2, action: 'в пути', scanned_at: '2026-03-01T08:00', device: 'ТСД-07' },
        { id: 10, shipment_id: 12, courier_id: 1, action: 'возврат', scanned_at: '2026-02-20T18:00', device: 'ТСД-04' },
        { id: 11, shipment_id: 5, courier_id: 3, action: 'выдано', scanned_at: '2026-02-03T16:42', device: 'ТСД-02' },
        { id: 12, shipment_id: 14, courier_id: 2, action: 'выдано', scanned_at: '2026-02-07T19:51', device: 'ТСД-07' },
      ],
    },
  ],
}

const most: Database = {
  id: 'most',
  label: 'Фонд «Мост»',
  description:
    'Городской фонд: сотрудники, подрядчики, платежи, документы и лог доступа.',
  note:
    'Суммы в рублях. payments.approved_by хранит id сотрудника, который одобрил платёж. access_log пишется системой без редактирования.',
  tables: [
    {
      name: 'staff',
      label: 'Сотрудники',
      description: 'Пять сотрудников фонда и их подразделения.',
      columns: [
        { name: 'id', label: 'ID сотрудника', type: 'integer' },
        { name: 'name', label: 'Имя', type: 'text' },
        { name: 'department', label: 'Подразделение', type: 'text' },
        { name: 'role', label: 'Роль', type: 'text' },
        { name: 'hired_at', label: 'Дата найма', type: 'date' },
      ],
      rows: [
        { id: 1, name: 'Вера Крылова', department: 'закупки', role: 'руководитель', hired_at: '2023-02-01' },
        { id: 2, name: 'Глеб Орлов', department: 'закупки', role: 'специалист', hired_at: '2024-06-10' },
        { id: 3, name: 'Ника Белова', department: 'ИТ', role: 'администратор', hired_at: '2022-11-05' },
        { id: 4, name: 'Руслан Титов', department: 'финансы', role: 'аналитик', hired_at: '2025-01-20' },
        { id: 5, name: 'Эмма Лаврова', department: 'коммуникации', role: 'редактор', hired_at: '2024-09-15' },
      ],
    },
    {
      name: 'vendors',
      label: 'Подрядчики',
      description: 'Пять поставщиков с оценкой риска и датой регистрации.',
      columns: [
        { name: 'id', label: 'ID подрядчика', type: 'integer' },
        { name: 'name', label: 'Название', type: 'text' },
        { name: 'inn', label: 'ИНН', type: 'text' },
        { name: 'risk', label: 'Риск', type: 'text' },
        { name: 'created_at', label: 'Дата регистрации', type: 'date' },
      ],
      rows: [
        { id: 1, name: 'Чистый лист', inn: '7701001001', risk: 'низкий', created_at: '2024-01-10' },
        { id: 2, name: 'Быстрый подряд', inn: '7702002002', risk: 'высокий', created_at: '2025-12-20' },
        { id: 3, name: 'Северный мост', inn: '7703003003', risk: 'низкий', created_at: '2023-05-05' },
        { id: 4, name: 'Тихий двор', inn: '7704004004', risk: 'высокий', created_at: '2026-01-11' },
        { id: 5, name: 'Офис-плюс', inn: '7705005005', risk: 'средний', created_at: '2024-03-03' },
      ],
    },
    {
      name: 'payments',
      label: 'Платежи',
      description: 'Платежи подрядчикам. approved_by — сотрудник, одобривший платёж.',
      columns: [
        { name: 'id', label: 'ID платежа', type: 'integer' },
        { name: 'vendor_id', label: 'Подрядчик', type: 'integer' },
        { name: 'staff_id', label: 'Инициатор', type: 'integer' },
        { name: 'amount_rub', label: 'Сумма, ₽', type: 'integer' },
        { name: 'purpose', label: 'Назначение', type: 'text' },
        { name: 'created_at', label: 'Дата', type: 'date' },
        { name: 'approved_by', label: 'Одобрил', type: 'integer' },
      ],
      rows: [
        { id: 1, vendor_id: 1, staff_id: 1, amount_rub: 120000, purpose: 'поставка бумаги', created_at: '2026-01-12', approved_by: 4 },
        { id: 2, vendor_id: 3, staff_id: 1, amount_rub: 98000, purpose: 'аренда склада', created_at: '2026-01-15', approved_by: 4 },
        { id: 3, vendor_id: 2, staff_id: 2, amount_rub: 74000, purpose: 'консультации', created_at: '2026-01-20', approved_by: 2 },
        { id: 4, vendor_id: 2, staff_id: 2, amount_rub: 73000, purpose: 'консультации', created_at: '2026-01-27', approved_by: 2 },
        { id: 5, vendor_id: 2, staff_id: 2, amount_rub: 71000, purpose: 'консультации', created_at: '2026-02-03', approved_by: 2 },
        { id: 6, vendor_id: 4, staff_id: 1, amount_rub: 68000, purpose: 'ремонт', created_at: '2026-02-05', approved_by: 2 },
        { id: 7, vendor_id: 4, staff_id: 1, amount_rub: 69000, purpose: 'ремонт', created_at: '2026-02-12', approved_by: 2 },
        { id: 8, vendor_id: 4, staff_id: 1, amount_rub: 67000, purpose: 'ремонт', created_at: '2026-02-19', approved_by: 2 },
        { id: 9, vendor_id: 5, staff_id: 5, amount_rub: 15000, purpose: 'печать', created_at: '2026-02-20', approved_by: 1 },
        { id: 10, vendor_id: 3, staff_id: 4, amount_rub: 210000, purpose: 'аудит', created_at: '2026-02-21', approved_by: 1 },
        { id: 11, vendor_id: 2, staff_id: 2, amount_rub: 72000, purpose: 'консультации', created_at: '2026-02-25', approved_by: 2 },
        { id: 12, vendor_id: 4, staff_id: 1, amount_rub: 66000, purpose: 'ремонт', created_at: '2026-03-02', approved_by: 2 },
      ],
    },
    {
      name: 'documents',
      label: 'Документы',
      description: 'Шесть документов с уровнями доступа и владельцем.',
      columns: [
        { name: 'id', label: 'ID документа', type: 'integer' },
        { name: 'title', label: 'Название', type: 'text' },
        { name: 'classification', label: 'Гриф', type: 'text' },
        { name: 'owner_id', label: 'Владелец', type: 'integer' },
        { name: 'updated_at', label: 'Обновлён', type: 'date' },
      ],
      rows: [
        { id: 1, title: 'Бюджет 2026', classification: 'секретно', owner_id: 4, updated_at: '2026-02-01' },
        { id: 2, title: 'Список сотрудников', classification: 'внутренний', owner_id: 3, updated_at: '2026-01-20' },
        { id: 3, title: 'Договор с подрядчиком', classification: 'секретно', owner_id: 1, updated_at: '2026-02-06' },
        { id: 4, title: 'Пресс-релиз', classification: 'публичный', owner_id: 5, updated_at: '2026-02-18' },
        { id: 5, title: 'Данные получателей выплат', classification: 'секретно', owner_id: 4, updated_at: '2026-02-09' },
        { id: 6, title: 'Смета закупок', classification: 'внутренний', owner_id: 1, updated_at: '2026-02-15' },
      ],
    },
    {
      name: 'access_log',
      label: 'Лог доступа',
      description: 'Просмотры, экспорт и редактирование документов. Одна строка — одно действие.',
      columns: [
        { name: 'id', label: 'ID записи', type: 'integer' },
        { name: 'staff_id', label: 'Сотрудник', type: 'integer' },
        { name: 'document_id', label: 'Документ', type: 'integer' },
        { name: 'action', label: 'Действие', type: 'text' },
        { name: 'at', label: 'Время', type: 'datetime' },
        { name: 'result', label: 'Результат', type: 'text' },
      ],
      rows: [
        { id: 1, staff_id: 4, document_id: 1, action: 'просмотр', at: '2026-02-10T09:00', result: 'разрешено' },
        { id: 2, staff_id: 3, document_id: 1, action: 'просмотр', at: '2026-02-10T09:05', result: 'разрешено' },
        { id: 3, staff_id: 2, document_id: 1, action: 'просмотр', at: '2026-02-11T21:40', result: 'разрешено' },
        { id: 4, staff_id: 2, document_id: 5, action: 'экспорт', at: '2026-02-11T21:44', result: 'разрешено' },
        { id: 5, staff_id: 5, document_id: 4, action: 'редактирование', at: '2026-02-12T10:00', result: 'разрешено' },
        { id: 6, staff_id: 1, document_id: 3, action: 'просмотр', at: '2026-02-13T08:20', result: 'разрешено' },
        { id: 7, staff_id: 2, document_id: 5, action: 'экспорт', at: '2026-02-18T23:10', result: 'разрешено' },
        { id: 8, staff_id: 2, document_id: 1, action: 'экспорт', at: '2026-02-19T00:05', result: 'разрешено' },
        { id: 9, staff_id: 3, document_id: 2, action: 'просмотр', at: '2026-02-19T09:00', result: 'разрешено' },
        { id: 10, staff_id: 4, document_id: 6, action: 'просмотр', at: '2026-02-20T11:00', result: 'запрещено' },
        { id: 11, staff_id: 2, document_id: 5, action: 'экспорт', at: '2026-03-01T22:15', result: 'разрешено' },
        { id: 12, staff_id: 5, document_id: 4, action: 'просмотр', at: '2026-03-02T10:00', result: 'разрешено' },
      ],
    },
  ],
}

export const DATA_DETECTIVE_DATABASES: Record<string, Database> = {
  grusha,
  osina,
  most,
}

function query(partial: {
  from: string
  select: SelectItem[]
  joins?: JoinClause[]
  where?: WhereCondition[]
  groupBy?: string[]
  having?: HavingCondition[]
  orderBy?: OrderItem[]
  limit?: number | null
}): SqlQuery {
  return {
    from: partial.from,
    select: partial.select,
    joins: partial.joins ?? [],
    where: partial.where ?? [],
    groupBy: partial.groupBy ?? [],
    having: partial.having ?? [],
    orderBy: partial.orderBy ?? [],
    limit: partial.limit ?? null,
  }
}

function col(column: string): SelectItem {
  return { kind: 'column', column }
}

function agg(fn: AggregateFn, column: string): SelectItem {
  return { kind: 'aggregate', fn, column }
}

function join(
  table: string,
  left: string,
  right: string,
  type: JoinClause['type'] = 'inner',
): JoinClause {
  return { table, type, left, right }
}

function cmp(column: string, op: CompareOp, value: string | number): WhereCondition {
  return { kind: 'compare', column, op, value }
}

function same(column: string, value: string | number): WhereCondition {
  return { kind: 'compare', column, op: '=', value }
}

function nullCheck(column: string): WhereCondition {
  return { kind: 'null', column, negate: false }
}

function inList(column: string, values: (string | number)[]): WhereCondition {
  return { kind: 'in', column, values }
}

function outside(column: string, from: number, to: number): WhereCondition {
  return { kind: 'between', column, from, to, negate: true }
}

function aboveAverage(column: string): WhereCondition {
  return {
    kind: 'subquery',
    column,
    op: '>',
    subquery: { table: 'orders', fn: 'avg', column: 'orders.total_rub' },
  }
}

function check(
  id: string,
  title: string,
  question: string,
  hint: string,
  required: LevelCheck['required'],
  reference: SqlQuery,
): LevelCheck {
  return { id, title, question, hint, required, reference }
}

const level1: DataLevel = {
  id: 1,
  chapter: 1,
  title: 'Отмены в отчёте',
  subtitle: 'SELECT, WHERE, COUNT, SUM',
  objective:
    'Сверь отчёт операционного менеджера с таблицей заказов и назови точное число и сумму отмен.',
  brief:
    'На планёрке операционный менеджер сказал: «За неделю четыре отмены, все дорогие». В orders всего десять строк. Проверь статусы и суммы, прежде чем повторять эту цифру в отчёте.',
  question: 'Сколько заказов отменено, на какую сумму и какой из них самый дорогой?',
  databaseId: 'grusha',
  startTable: 'orders',
  checks: [
    check(
      'c1',
      'Число отмен',
      'Посчитай все заказы со статусом «отменён».',
      'Агрегат COUNT(*) и одно условие WHERE по orders.status.',
      ['where', 'aggregate'],
      query({
        from: 'orders',
        select: [agg('count', '*')],
        where: [same('orders.status', 'отменён')],
      }),
    ),
    check(
      'c2',
      'Дорогая отмена',
      'Покажи отменённые заказы дороже 1 000 ₽, начиная с самого дорогого.',
      'Два условия через AND: статус и сумма. Для порядка нужен ORDER BY по сумме.',
      ['where', 'orderBy'],
      query({
        from: 'orders',
        select: [col('orders.id'), col('orders.total_rub')],
        where: [same('orders.status', 'отменён'), cmp('orders.total_rub', '>', 1000)],
        orderBy: [{ index: 1, direction: 'desc' }],
      }),
    ),
    check(
      'c3',
      'Сумма отмен',
      'Сложи суммы всех отменённых заказов.',
      'SUM(orders.total_rub) с тем же фильтром по статусу.',
      ['where', 'aggregate'],
      query({
        from: 'orders',
        select: [agg('sum', 'orders.total_rub')],
        where: [same('orders.status', 'отменён')],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кто ошибся с цифрой?',
    who: [
      { id: 'manager', label: 'Операционный менеджер: заявил четыре отмены' },
      { id: 'courier', label: 'Курьер Аскольд: срывает доставки', falseAccusation: true },
      { id: 'clients', label: 'Клиенты: массово отказываются от заказов' },
    ],
    whatLabel: 'Что на самом деле в данных?',
    what: [
      { id: 'two', label: 'Две отмены на 2 230 ₽; самая дорогая — заказ №10 на 1 500 ₽' },
      { id: 'four', label: 'Четыре отмены, и каждая дороже 1 000 ₽' },
      { id: 'none', label: 'Отмен нет, просто статусы не заполнены' },
    ],
    evidenceLabel: 'Чем подтверждаешь цифру?',
    evidence: [
      { id: 'count', label: 'COUNT(*) по статусу «отменён»', requires: ['c1'] },
      { id: 'sums', label: 'Список отмен и общая сумма', requires: ['c2', 'c3'] },
      { id: 'meeting', label: 'Слова менеджера на планёрке', requires: [], noQuery: true },
    ],
    limitationLabel: 'Что данные не доказывают?',
    limitation: [
      {
        id: 'noReason',
        label: 'В orders нет причины отмены: вину курьера по этим строкам не доказать',
      },
      { id: 'client', label: 'Причина всегда в клиенте' },
      { id: 'lost', label: '2 230 ₽ — это упущенная выручка за все месяцы' },
    ],
    conclusionLabel: 'Что делать дальше?',
    conclusion: [
      { id: 'fix', label: 'Исправить отчёт и запросить причины отмен в CRM' },
      { id: 'fine', label: 'Оштрафовать Аскольда за обе отмены' },
      { id: 'disable', label: 'Отключить отмены в системе' },
    ],
    correct: {
      who: 'manager',
      what: 'two',
      evidence: 'sums',
      limitation: 'noReason',
      conclusion: 'fix',
    },
  },
  hint:
    'Начни с COUNT(*) и WHERE по статусу. Потом убери агрегат и выведи id и total_rub, чтобы увидеть сами строки.',
  debrief:
    'Отмен две, а не четыре: заказы №4 на 730 ₽ и №10 на 1 500 ₽. Сумма 2 230 ₽, самая дорогая отмена — №10. Причины отмены в orders нет, поэтому обвинять курьера по этим данным нельзя. Отчёт чинится запросом, а не поиском виноватого.',
  assumptions: [
    'Статус «отменён» — единственный признак отмены; истории статусов в базе нет.',
    'total_rub — сумма после скидок, поэтому не сверяется с order_items построчно.',
    'Неделя в игре — десять заказов с 1 по 9 марта 2026 года.',
  ],
}

const level2: DataLevel = {
  id: 2,
  chapter: 1,
  title: 'Кто возил по Казани',
  subtitle: 'INNER JOIN',
  objective:
    'Соедини заказы с курьерами и найди доставки курьеров из Казани, средний чек и самую крупную из них.',
  brief:
    'Логистика спрашивает, кто из курьеров закрывает казанские доставки. В orders лежит только courier_id, имя — в couriers. Без JOIN ответа не будет: цифры сойдутся, а имя нет.',
  question: 'Сколько доставленных заказов у курьеров из Казани, на какую сумму и у кого самый крупный?',
  databaseId: 'grusha',
  startTable: 'orders',
  checks: [
    check(
      'c1',
      'Доставки в Казани',
      'Покажи id заказа, имя курьера и сумму для доставленных заказов курьеров из Казани.',
      'JOIN orders с couriers по courier_id = id. Затем два условия: статус и зона.',
      ['join', 'where', 'orderBy'],
      query({
        from: 'orders',
        select: [col('orders.id'), col('couriers.name'), col('orders.total_rub')],
        joins: [join('couriers', 'orders.courier_id', 'couriers.id')],
        where: [same('orders.status', 'доставлен'), same('couriers.zone', 'Казань')],
        orderBy: [{ index: 2, direction: 'desc' }],
      }),
    ),
    check(
      'c2',
      'Самый крупный заказ',
      'Найди самый дорогой доставленный заказ курьера из Казани.',
      'Тот же JOIN и фильтры, затем ORDER BY по сумме и LIMIT 1.',
      ['join', 'where', 'orderBy', 'limit'],
      query({
        from: 'orders',
        select: [col('orders.id'), col('couriers.name'), col('orders.total_rub')],
        joins: [join('couriers', 'orders.courier_id', 'couriers.id')],
        where: [same('orders.status', 'доставлен'), same('couriers.zone', 'Казань')],
        orderBy: [{ index: 2, direction: 'desc' }],
        limit: 1,
      }),
    ),
    check(
      'c3',
      'Средний чек',
      'Посчитай средний чек доставленных заказов курьеров из Казани.',
      'JOIN + WHERE + AVG(orders.total_rub). Среднее считается по четырём строкам.',
      ['join', 'where', 'aggregate'],
      query({
        from: 'orders',
        select: [agg('avg', 'orders.total_rub')],
        joins: [join('couriers', 'orders.courier_id', 'couriers.id')],
        where: [same('orders.status', 'доставлен'), same('couriers.zone', 'Казань')],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кто доставил самый крупный заказ?',
    who: [
      { id: 'askold', label: 'Аскольд Гринёв: заказ №9 на 6 400 ₽' },
      { id: 'dina', label: 'Дина Ершова: новичок, поэтому и ошибки', falseAccusation: true },
      { id: 'leyla', label: 'Лейла Мустафина: чаще всех берёт заказы' },
    ],
    whatLabel: 'Что показывают заказы?',
    what: [
      { id: 'four', label: 'Четыре доставленных заказа, средний чек 2 740 ₽, максимум — №9 на 6 400 ₽' },
      { id: 'two', label: 'Два заказа, средний чек 4 400 ₽' },
      { id: 'none', label: 'Казанских доставок нет: зона курьера не совпала' },
    ],
    evidenceLabel: 'Какой запрос решает вопрос?',
    evidence: [
      { id: 'join', label: 'JOIN заказов и курьеров с зоной «Казань»', requires: ['c1'] },
      { id: 'avg', label: 'Средний чек через AVG', requires: ['c3'] },
      { id: 'legend', label: 'Легенда про «новичка»', requires: [], noQuery: true },
    ],
    limitationLabel: 'Где предел вывода?',
    limitation: [
      { id: 'zone', label: 'Зона курьера не равна адресу заказа: город клиента здесь не проверен' },
      { id: 'new', label: 'Новичок всегда ошибается' },
      { id: 'all', label: 'Эти три заказа описывают весь месяц' },
    ],
    conclusionLabel: 'Что предложить логистике?',
    conclusion: [
      { id: 'distribution', label: 'Проверить распределение заказов по зонам, а не наказывать курьера' },
      { id: 'fire', label: 'Уволить Дину как новичка' },
      { id: 'ban', label: 'Запретить Аскольду брать заказы дороже 5 000 ₽' },
    ],
    correct: {
      who: 'askold',
      what: 'four',
      evidence: 'join',
      limitation: 'zone',
      conclusion: 'distribution',
    },
  },
  hint:
    'JOIN добавляет таблицу couriers. Проверь, что связь идёт по orders.courier_id = couriers.id, а фильтр по зоне стоит после соединения.',
  debrief:
    'У курьеров с зоной «Казань» четыре доставленных заказа: №9 на 6 400 ₽, №1 на 2 400 ₽, №2 на 1 180 ₽ и №6 на 980 ₽. Средний чек 2 740 ₽, самый крупный заказ у Аскольда. Но зона курьера — не адрес клиента: для вывода о районе нужен JOIN с customers.',
  assumptions: [
    'Зона курьера — штатная зона, а не фактический адрес доставки.',
    'Отменённый заказ №10 не входит в доставленные, хотя у него тоже казанский курьер.',
    'Средний чек считается по трём доставленным заказам, без весов и скидок.',
  ],
}

const level3: DataLevel = {
  id: 3,
  chapter: 1,
  title: 'Щедрые города',
  subtitle: 'GROUP BY и HAVING',
  objective:
    'Сгруппируй доставленные заказы по городу клиента и найди города со средним чеком выше 3 000 ₽.',
  brief:
    'Маркетинг хочет запустить акцию в «щедрых городах». Нужны не отдельные чеки, а средние по городу и порог. Один крупный заказ не должен решать судьбу города.',
  question: 'В каких городах средний чек доставленных заказов выше 3 000 ₽ и хотя бы по два заказа?',
  databaseId: 'grusha',
  startTable: 'orders',
  checks: [
    check(
      'c1',
      'Средний чек по городам',
      'Покажи город, число доставленных заказов и средний чек по каждому городу.',
      'JOIN orders с customers, затем GROUP BY customers.city и два агрегата.',
      ['join', 'groupBy', 'aggregate'],
      query({
        from: 'orders',
        select: [col('customers.city'), agg('count', '*'), agg('avg', 'orders.total_rub')],
        joins: [join('customers', 'orders.customer_id', 'customers.id')],
        where: [same('orders.status', 'доставлен')],
        groupBy: ['customers.city'],
        orderBy: [{ index: 0, direction: 'asc' }],
      }),
    ),
    check(
      'c2',
      'Порог 3 000 ₽',
      'Оставь города, где средний чек выше 3 000 ₽ и доставленных заказов не меньше двух.',
      'Два условия HAVING: AVG(orders.total_rub) > 3000 и COUNT(*) >= 2.',
      ['join', 'groupBy', 'having'],
      query({
        from: 'orders',
        select: [col('customers.city'), agg('count', '*'), agg('avg', 'orders.total_rub')],
        joins: [join('customers', 'orders.customer_id', 'customers.id')],
        where: [same('orders.status', 'доставлен')],
        groupBy: ['customers.city'],
        having: [
          { fn: 'avg', column: 'orders.total_rub', op: '>', value: 3000 },
          { fn: 'count', column: '*', op: '>=', value: 2 },
        ],
        orderBy: [{ index: 2, direction: 'desc' }],
      }),
    ),
    check(
      'c3',
      'Лидер по среднему',
      'Найди город с самым высоким средним чеком среди прошедших порог.',
      'Тот же запрос, ORDER BY по среднему DESC и LIMIT 1.',
      ['join', 'groupBy', 'having', 'orderBy', 'limit'],
      query({
        from: 'orders',
        select: [col('customers.city'), agg('count', '*'), agg('avg', 'orders.total_rub')],
        joins: [join('customers', 'orders.customer_id', 'customers.id')],
        where: [same('orders.status', 'доставлен')],
        groupBy: ['customers.city'],
        having: [
          { fn: 'avg', column: 'orders.total_rub', op: '>', value: 3000 },
          { fn: 'count', column: '*', op: '>=', value: 2 },
        ],
        orderBy: [{ index: 2, direction: 'desc' }],
        limit: 1,
      }),
    ),
  ],
  report: {
    whoLabel: 'Какой город лидирует?',
    who: [
      { id: 'samara', label: 'Самара: средний чек 4 175 ₽' },
      { id: 'leyla', label: 'Курьер Лейла: завышает чеки', falseAccusation: true },
      { id: 'kazan', label: 'Казань: больше всего заказов' },
    ],
    whatLabel: 'Что видно по городам?',
    what: [
      {
        id: 'twoCities',
        label: 'Самара 4 175 ₽ и Уфа 3 715 ₽ выше порога; Казань 2 740 ₽ — ниже',
      },
      { id: 'all', label: 'Все три города выше 3 000 ₽' },
      { id: 'none', label: 'Ни один город не проходит порог' },
    ],
    evidenceLabel: 'Какой запрос держит вывод?',
    evidence: [
      { id: 'groups', label: 'GROUP BY по городам и HAVING по порогу', requires: ['c2'] },
      { id: 'counts', label: 'Число заказов и средние по городам', requires: ['c1'] },
      { id: 'guess', label: 'Ощущение, что Самара богаче', requires: [], noQuery: true },
    ],
    limitationLabel: 'Что здесь слабое место?',
    limitation: [
      { id: 'small', label: 'Среднее по двум заказам нестабильно: нужна выборка за квартал' },
      { id: 'mean', label: 'Среднее всегда точно описывает город' },
      { id: 'courier', label: 'Курьер Лейла отвечает за все чеки Самары' },
    ],
    conclusionLabel: 'Что делать маркетингу?',
    conclusion: [
      { id: 'sample', label: 'Не менять цены по двум заказам, собрать выборку за квартал' },
      { id: 'launch', label: 'Запустить акцию в Самаре и Уфе без оговорок' },
      { id: 'ignore', label: 'Игнорировать города: выборка не нужна' },
    ],
    correct: {
      who: 'samara',
      what: 'twoCities',
      evidence: 'groups',
      limitation: 'small',
      conclusion: 'sample',
    },
  },
  hint:
    'Сначала GROUP BY customers.city и AVG. Потом добавь HAVING: он фильтрует уже готовые группы, а не строки.',
  debrief:
    'Выше 3 000 ₽ проходят Самара (4 175 ₽ по двум заказам) и Уфа (3 715 ₽ по двум). Казань — 2 740 ₽ по четырём. Лидер Самара, но два заказа — слишком мало для решения о ценах. GROUP BY отвечает на вопрос «по городам», HAVING — «какие группы оставить».',
  assumptions: [
    'Средний чек — арифметическое среднее total_rub по доставленным заказам.',
    'Порог 3 000 ₽ задан маркетингом, а не выведен из данных.',
    'Город берётся из customers, а не из зоны курьера.',
  ],
}

const level4: DataLevel = {
  id: 4,
  chapter: 1,
  title: 'Выше среднего',
  subtitle: 'Скалярный подзапрос',
  objective:
    'Сравни каждый заказ со средним чеком всей базы через подзапрос и найди клиентов с крупными заказами.',
  brief:
    'Маркетинг просит список клиентов «выше среднего». Среднее по всем заказам нельзя посчитать одним SELECT без подзапроса: агрегат и построчные значения живут на разных уровнях.',
  question: 'Какие заказы выше среднего чека по всей базе и кто их сделал?',
  databaseId: 'grusha',
  startTable: 'orders',
  checks: [
    check(
      'c1',
      'Средний чек базы',
      'Посчитай средний чек по всем десяти заказам.',
      'Один агрегат AVG(orders.total_rub) без GROUP BY.',
      ['aggregate'],
      query({ from: 'orders', select: [agg('avg', 'orders.total_rub')] }),
    ),
    check(
      'c2',
      'Заказы выше среднего',
      'Покажи id и сумму заказов выше среднего чека базы, начиная с крупного.',
      'В WHERE используй подзапрос: (SELECT AVG(total_rub) FROM orders).',
      ['where', 'subquery', 'orderBy'],
      query({
        from: 'orders',
        select: [col('orders.id'), col('orders.total_rub')],
        where: [aboveAverage('orders.total_rub')],
        orderBy: [{ index: 1, direction: 'desc' }],
      }),
    ),
    check(
      'c3',
      'Клиенты выше среднего',
      'Добавь имя клиента к заказам выше среднего.',
      'JOIN customers и тот же подзапрос в WHERE. ORDER BY по сумме сохраняет порядок.',
      ['join', 'where', 'subquery', 'orderBy'],
      query({
        from: 'orders',
        select: [col('customers.name'), col('orders.id'), col('orders.total_rub')],
        joins: [join('customers', 'orders.customer_id', 'customers.id')],
        where: [aboveAverage('orders.total_rub')],
        orderBy: [{ index: 2, direction: 'desc' }],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кто сделал самый крупный заказ?',
    who: [
      { id: 'ildar', label: 'Ильдар Сафин: заказ №9 на 6 400 ₽' },
      { id: 'anna', label: 'Анна Петрова: её заказы ниже среднего' },
      { id: 'all', label: 'Все клиенты: у каждого есть заказ выше среднего' },
    ],
    whatLabel: 'Что показывает среднее?',
    what: [
      { id: 'four', label: 'Четыре заказа выше среднего 2 897 ₽; максимум №9 на 6 400 ₽' },
      { id: 'five', label: 'Пять заказов выше среднего' },
      { id: 'zero', label: 'Ни один заказ не выше среднего' },
    ],
    evidenceLabel: 'Чем доказан порог?',
    evidence: [
      { id: 'subquery', label: 'Подзапрос со средним и список заказов выше него', requires: ['c2'] },
      { id: 'avg', label: 'Только AVG по базе', requires: ['c1'] },
      { id: 'feeling', label: '«На глаз»: 6 000 ₽ звучит много', requires: [], noQuery: true },
    ],
    limitationLabel: 'Что важно оговорить?',
    limitation: [
      { id: 'median', label: 'Среднее смещено крупным заказом: медиана 2 575 ₽ ниже' },
      { id: 'mean', label: 'Среднее — это типичный чек каждого клиента' },
      { id: 'nobody', label: 'Подзапрос доказывает вину клиента' },
    ],
    conclusionLabel: 'Что делать с порогом?',
    conclusion: [
      { id: 'medianRule', label: 'Считать порог по медиане и явно называть правило «выше среднего»' },
      { id: 'reward', label: 'Наградить всех, кто попал в среднее' },
      { id: 'drop', label: 'Удалить крупные заказы как выбросы' },
    ],
    correct: {
      who: 'ildar',
      what: 'four',
      evidence: 'subquery',
      limitation: 'median',
      conclusion: 'medianRule',
    },
  },
  hint:
    'Подзапрос в WHERE — это отдельный SELECT в скобках. Он возвращает одно число, с которым сравнивается каждая строка.',
  debrief:
    'Средний чек по базе — 2 897 ₽. Выше него четыре заказа: №9 (6 400), №3 (5 600), №7 (4 310) и №5 (3 120). Самый крупный — у Ильдара Сафина. Но среднее смещено: медиана 2 575 ₽. Подзапрос даёт порог, а не приговор клиенту.',
  assumptions: [
    'Среднее считается по всем заказам, включая отменённые: так задан вопрос.',
    'Подзапрос возвращает ровно одно число (AVG), поэтому сравнение построчное.',
    'Медиана посчитана вручную в дебрифинге, в SQL-подмножестве игры её нет.',
  ],
}

const level5: DataLevel = {
  id: 5,
  chapter: 2,
  title: 'Пустые даты',
  subtitle: 'NULL не равен нулю',
  objective:
    'Найди отправления без delivered_at, разложи их по статусам и не спутай NULL с нулевой длительностью.',
  brief:
    'Пункт «Осина» прислал отчёт: «средняя доставка 55 минут, три нуля». В shipments у трёх строк delivered_at = NULL. Если считать NULL за ноль, среднее и отчёт поедут вниз.',
  question: 'Сколько отправлений без даты доставки, в каких они статусах и кто их вёз?',
  databaseId: 'osina',
  startTable: 'shipments',
  checks: [
    check(
      'c1',
      'Строки без даты',
      'Покажи id, order_id и статус отправлений, где delivered_at пустой.',
      'Условие IS NULL, а не сравнение с нулём или пустой строкой.',
      ['where'],
      query({
        from: 'shipments',
        select: [col('shipments.id'), col('shipments.order_id'), col('shipments.status')],
        where: [nullCheck('shipments.delivered_at')],
      }),
    ),
    check(
      'c2',
      'NULL по статусам',
      'Посчитай строки без delivered_at в каждом статусе.',
      'WHERE IS NULL, затем GROUP BY shipments.status и COUNT(*).',
      ['where', 'groupBy', 'aggregate'],
      query({
        from: 'shipments',
        select: [col('shipments.status'), agg('count', '*')],
        where: [nullCheck('shipments.delivered_at')],
        groupBy: ['shipments.status'],
      }),
    ),
    check(
      'c3',
      'Кто вёз',
      'Добавь имя курьера к строкам без даты доставки.',
      'JOIN couriers и тот же IS NULL. Курьера бери по shipments.courier_id.',
      ['join', 'where'],
      query({
        from: 'shipments',
        select: [col('shipments.id'), col('couriers.name'), col('shipments.status')],
        joins: [join('couriers', 'shipments.courier_id', 'couriers.id')],
        where: [nullCheck('shipments.delivered_at')],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кого можно обвинить по этим данным?',
    who: [
      { id: 'nobody', label: 'Никого: три записи без даты, две ещё в пути' },
      { id: 'petr', label: 'Пётр Соколов: потерял заказ №506', falseAccusation: true },
      { id: 'clients', label: 'Клиенты: не пришли за заказами' },
    ],
    whatLabel: 'Что означает NULL здесь?',
    what: [
      { id: 'three', label: 'Три NULL: два «в пути» и один «отменён»; NULL не равен 0 минут' },
      { id: 'zero', label: 'Три доставки по 0 минут' },
      { id: 'error', label: 'Все три строки — дубли' },
    ],
    evidenceLabel: 'Какой запрос показывает NULL?',
    evidence: [
      { id: 'nulls', label: 'IS NULL на delivered_at', requires: ['c1'] },
      { id: 'statuses', label: 'COUNT(*) по статусам', requires: ['c2'] },
      { id: 'zero', label: 'NULL = 0 по умолчанию', requires: [], noQuery: true },
    ],
    limitationLabel: 'Что NULL не объясняет?',
    limitation: [
      { id: 'cause', label: 'NULL не говорит о причине: статус мог просто не обновиться' },
      { id: 'zero', label: 'NULL доказывает, что доставка заняла ноль минут' },
      { id: 'theft', label: 'NULL доказывает кражу заказа' },
    ],
    conclusionLabel: 'Что делать с отчётом?',
    conclusion: [
      { id: 'exclude', label: 'Не считать NULL нулевой доставкой; обновить статусы вручную' },
      { id: 'replace', label: 'Заменить NULL нулями для красоты графика' },
      { id: 'delete', label: 'Удалить строки без даты' },
    ],
    correct: {
      who: 'nobody',
      what: 'three',
      evidence: 'nulls',
      limitation: 'cause',
      conclusion: 'exclude',
    },
  },
  hint:
    'IS NULL проверяет отсутствие значения. `= NULL` в SQL не сработает: NULL не равен даже самому себе.',
  debrief:
    'Без delivered_at три строки: №2 и №12 в статусе «в пути», №7 — «отменён». Их везли Лейла, Аскольд и Пётр, но это только факт назначения. NULL означает «данных нет», а не «ноль минут» и не вину курьера. Для среднего такие строки надо исключать или считать отдельно.',
  assumptions: [
    'NULL в delivered_at — отсутствие данных, а не нулевая длительность.',
    'duration_min для этих строк тоже NULL, поэтому среднее по нему не считается.',
    'Статус «отменён» не обязательно означает ошибку курьера.',
  ],
}

const level6: DataLevel = {
  id: 6,
  chapter: 2,
  title: 'Двойники заказов',
  subtitle: 'GROUP BY + HAVING для дублей',
  objective:
    'Найди order_id, которые встречаются в shipments больше одного раза, и покажи строки-двойники.',
  brief:
    'Бухгалтерия видит четыре доставки там, где заказов два. В shipments есть дубли order_id: 503 и 507. Прежде чем списывать деньги, нужно найти все строки и понять, дубль это или повторное вручение.',
  question: 'Какие order_id встречаются дважды, сколько всего строк и кто их оформил?',
  databaseId: 'osina',
  startTable: 'shipments',
  checks: [
    check(
      'c1',
      'Дубли order_id',
      'Сгруппируй отправления по order_id и оставь те, где строк больше одной.',
      'GROUP BY shipments.order_id, COUNT(*) и HAVING COUNT(*) > 1.',
      ['groupBy', 'having', 'aggregate'],
      query({
        from: 'shipments',
        select: [col('shipments.order_id'), agg('count', '*')],
        groupBy: ['shipments.order_id'],
        having: [{ fn: 'count', column: '*', op: '>', value: 1 }],
      }),
    ),
    check(
      'c2',
      'Строки заказа 507',
      'Покажи обе строки order_id 507 с датой отправки и именем курьера.',
      'JOIN couriers и WHERE shipments.order_id = 507.',
      ['join', 'where'],
      query({
        from: 'shipments',
        select: [col('shipments.order_id'), col('shipments.shipped_at'), col('couriers.name')],
        joins: [join('couriers', 'shipments.courier_id', 'couriers.id')],
        where: [same('shipments.order_id', 507)],
      }),
    ),
    check(
      'c3',
      'Всего строк в дублях',
      'Посчитай строки, у которых order_id равен 503 или 507.',
      'IN (503, 507) и COUNT(*). Это ровно те строки, что попали в дубли.',
      ['where', 'aggregate'],
      query({
        from: 'shipments',
        select: [agg('count', '*')],
        where: [inList('shipments.order_id', [503, 507])],
      }),
    ),
  ],
  report: {
    whoLabel: 'Где источник дублей?',
    who: [
      { id: 'process', label: 'Процесс приёмки: в shipments две пары строк на один заказ' },
      { id: 'askold', label: 'Курьер Аскольд: оформил лишние доставки', falseAccusation: true },
      { id: 'clients', label: 'Клиенты: дважды заказали один и тот же товар' },
    ],
    whatLabel: 'Что именно найдено?',
    what: [
      { id: 'pairs', label: 'Заказы 503 и 507 встречаются по два раза, всего четыре строки' },
      { id: 'one', label: 'Один дубль: заказ 503' },
      { id: 'all', label: 'Все заказы задублированы' },
    ],
    evidenceLabel: 'Какой запрос доказывает дубли?',
    evidence: [
      { id: 'having', label: 'GROUP BY order_id и HAVING COUNT(*) > 1', requires: ['c1'] },
      { id: 'rows', label: 'Строки заказа 507 и общий COUNT', requires: ['c2', 'c3'] },
      { id: 'suspicion', label: 'Подозрение, что курьер хитрит', requires: [], noQuery: true },
    ],
    limitationLabel: 'Чего дубль не доказывает?',
    limitation: [
      { id: 'repeat', label: 'Дубль может быть повторным вручением, а не ошибкой; нужны накладные' },
      { id: 'theft', label: 'Дубль доказывает кражу' },
      { id: 'client', label: 'Дубль доказывает двойной заказ клиента' },
    ],
    conclusionLabel: 'Что делать?',
    conclusion: [
      { id: 'reconcile', label: 'Сверить с накладными и добавить уникальный ключ на order_id' },
      { id: 'delete', label: 'Удалить вторые строки без проверки' },
      { id: 'pay', label: 'Оплатить все четыре доставки' },
    ],
    correct: {
      who: 'process',
      what: 'pairs',
      evidence: 'having',
      limitation: 'repeat',
      conclusion: 'reconcile',
    },
  },
  hint:
    'HAVING фильтрует группы после GROUP BY. Для поиска дублей нужен COUNT(*) > 1, а не DISTINCT.',
  debrief:
    'Дублируются order_id 503 (строки 3 и 4) и 507 (строки 8 и 9) — всего четыре строки. У 507 разные курьеры и разные дни, поэтому это скорее повторное вручение или ошибка приёмки, чем двойной заказ. Уникальный ключ и сверка с накладными решают проблему; удаление строк без проверки — нет.',
  assumptions: [
    'order_id — внешний номер заказа, а не первичный ключ shipments.',
    'Повторное вручение и ошибочный дубль по данным неразличимы.',
    'Накладные и звонки клиентам в базе отсутствуют.',
  ],
}

const level7: DataLevel = {
  id: 7,
  chapter: 2,
  title: 'Слишком быстро и слишком долго',
  subtitle: 'Выбросы и NOT BETWEEN',
  objective:
    'Найди длительности вне коридора 10–180 минут, посчитай их и проверь максимальную строку.',
  brief:
    'Сканер пишет duration_min автоматически, но иногда срывается: 4 минуты, 6 минут, 1 215 минут. Средняя длительность по таким данным ничего не значит. Сначала найди выбросы и только потом решай, кто виноват.',
  question: 'Какие доставки выходят за коридор 10–180 минут и насколько велик максимум?',
  databaseId: 'osina',
  startTable: 'shipments',
  checks: [
    check(
      'c1',
      'Список выбросов',
      'Покажи id, order_id, длительность и статус доставок вне коридора 10–180 минут.',
      'Условие NOT BETWEEN 10 AND 180. NULL автоматически не попадёт в выборку.',
      ['where'],
      query({
        from: 'shipments',
        select: [
          col('shipments.id'),
          col('shipments.order_id'),
          col('shipments.duration_min'),
          col('shipments.status'),
        ],
        where: [outside('shipments.duration_min', 10, 180)],
      }),
    ),
    check(
      'c2',
      'Сколько выбросов',
      'Посчитай доставки вне коридора 10–180 минут.',
      'COUNT(*) с тем же NOT BETWEEN.',
      ['where', 'aggregate'],
      query({
        from: 'shipments',
        select: [agg('count', '*')],
        where: [outside('shipments.duration_min', 10, 180)],
      }),
    ),
    check(
      'c3',
      'Максимальная строка',
      'Найди доставку с максимальной duration_min и её курьера.',
      'JOIN couriers, ORDER BY duration_min DESC, LIMIT 1. NULL уйдёт в конец.',
      ['join', 'orderBy', 'limit'],
      query({
        from: 'shipments',
        select: [
          col('shipments.id'),
          col('shipments.order_id'),
          col('couriers.name'),
          col('shipments.duration_min'),
        ],
        joins: [join('couriers', 'shipments.courier_id', 'couriers.id')],
        orderBy: [{ index: 3, direction: 'desc' }],
        limit: 1,
      }),
    ),
  ],
  report: {
    whoLabel: 'Кого можно назвать виноватым?',
    who: [
      { id: 'nobody', label: 'Никого: шесть аномалий, но причина в данных не видна' },
      { id: 'leyla', label: 'Лейла Мустафина: украла заказ №505', falseAccusation: true },
      { id: 'everyone', label: 'Все курьеры работают слишком медленно' },
    ],
    whatLabel: 'Что показывают длительности?',
    what: [
      { id: 'six', label: 'Шесть из четырнадцати значений вне 10–180 минут; максимум 1 215' },
      { id: 'two', label: 'Только две аномалии: 4 и 6 минут' },
      { id: 'none', label: 'Аномалий нет, коридор выбран неверно' },
    ],
    evidenceLabel: 'Чем подтверждается аномалия?',
    evidence: [
      { id: 'list', label: 'Список строк вне коридора', requires: ['c1'] },
      { id: 'max', label: 'Максимальная длительность и курьер', requires: ['c3'] },
      { id: 'slow', label: '«Долго — значит украл»', requires: [], noQuery: true },
    ],
    limitationLabel: 'Почему нельзя обвинять?',
    limitation: [
      { id: 'sensor', label: 'Аномалия не равна нарушению: возможен сбой сканера или ручной ввод' },
      { id: 'proof', label: '1 215 минут доказывают кражу' },
      { id: 'all', label: 'Все длительности в базе точные' },
    ],
    conclusionLabel: 'Что делать с выбросами?',
    conclusion: [
      { id: 'logs', label: 'Проверить ТСД и логи, не наказывать по одной строке' },
      { id: 'fix', label: 'Заменить все выбросы средним и закрыть вопрос' },
      { id: 'fire', label: 'Уволить курьера с максимальной строкой' },
    ],
    correct: {
      who: 'nobody',
      what: 'six',
      evidence: 'list',
      limitation: 'sensor',
      conclusion: 'logs',
    },
  },
  hint:
    'NOT BETWEEN 10 AND 180 отсекает и слишком быстрые, и слишком долгие строки. NULL при этом не считается выбросом.',
  debrief:
    'Вне коридора шесть строк: 4, 6, 205, 230, 280 и 1 215 минут. Максимум — отправление №6, заказ 505, курьер Лейла. Но 1 215 минут — это 20 часов; скорее сбой сканера или ручной ввод, чем доказанная кража. Сначала проверяют устройство и лог, а потом ищут виноватого.',
  assumptions: [
    'Коридор 10–180 минут задан операционным регламентом, а не выведен из данных.',
    'duration_min — единственный источник длительности; GPS-трека в базе нет.',
    'NULL duration_min не считается выбросом и не заменяется нулём.',
  ],
}

const level8: DataLevel = {
  id: 8,
  chapter: 2,
  title: 'Старые логи',
  subtitle: 'Смешанные даты и невозможный порядок',
  objective:
    'Найди сканы позже 10 февраля и сканы, которые произошли раньше delivered_at. Учти смешанные форматы дат.',
  brief:
    'В логах сканера два сюрприза: события от 20 февраля и 1 марта по заказам, которые всё ещё «в пути», и сканы выдачи на минуту раньше delivered_at. Плюс часть дат записана как DD.MM.YYYY — строковое сравнение их молча пропускает.',
  question: 'Какие сканы устарели и какие произошли раньше времени доставки?',
  databaseId: 'osina',
  startTable: 'scans',
  checks: [
    check(
      'c1',
      'Сканы после 10 февраля',
      'Покажи id, shipment_id, действие и время сканов позже 10 февраля 2026 года.',
      'Сравнение scanned_at > \'2026-02-10\' работает для ISO-дат.',
      ['where'],
      query({
        from: 'scans',
        select: [col('scans.id'), col('scans.shipment_id'), col('scans.action'), col('scans.scanned_at')],
        where: [{ kind: 'compare', column: 'scans.scanned_at', op: '>', value: '2026-02-10' }],
      }),
    ),
    check(
      'c2',
      'Устаревшие отправления',
      'Добавь order_id и статус отправления к сканам после 10 февраля.',
      'JOIN scans с shipments по shipment_id = id, условие по scanned_at сохраняется.',
      ['join', 'where'],
      query({
        from: 'scans',
        select: [col('scans.id'), col('shipments.order_id'), col('scans.action'), col('shipments.status')],
        joins: [join('shipments', 'scans.shipment_id', 'shipments.id')],
        where: [{ kind: 'compare', column: 'scans.scanned_at', op: '>', value: '2026-02-10' }],
      }),
    ),
    check(
      'c3',
      'Скан раньше выдачи',
      'Покажи сканы, где scanned_at меньше delivered_at того же отправления.',
      'JOIN scans с shipments и сравни две колонки через условие «колонка = колонка» с оператором <.',
      ['join', 'where'],
      query({
        from: 'scans',
        select: [col('scans.id'), col('scans.shipment_id'), col('scans.scanned_at'), col('shipments.delivered_at')],
        joins: [join('shipments', 'scans.shipment_id', 'shipments.id')],
        where: [
          same('scans.action', 'выдано'),
          { kind: 'column', left: 'scans.scanned_at', op: '<', right: 'shipments.delivered_at' },
        ],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кто виноват в странных логах?',
    who: [
      { id: 'process', label: 'Процесс: два старых лога и два скана раньше выдачи' },
      { id: 'petr', label: 'Пётр Соколов: подделал выдачу', falseAccusation: true },
      { id: 'clients', label: 'Клиенты: не забрали заказы' },
    ],
    whatLabel: 'Что показывают логи?',
    what: [
      {
        id: 'twoTwo',
        label: 'Логи №9–10 пришли после 10 февраля, а сканы №7–8 раньше delivered_at',
      },
      { id: 'one', label: 'Только один старый лог' },
      { id: 'clean', label: 'Логи чистые: это нормальная задержка' },
    ],
    evidenceLabel: 'Какой запрос показывает сбой?',
    evidence: [
      { id: 'before', label: 'Сканы раньше delivered_at', requires: ['c3'] },
      { id: 'stale', label: 'Старые сканы с order_id и статусом', requires: ['c2'] },
      { id: 'trust', label: 'Лог всегда прав', requires: [], noQuery: true },
    ],
    limitationLabel: 'Что логи не объясняют?',
    limitation: [
      {
        id: 'iso',
        label: 'Причина задержки неизвестна, а даты DD.MM.YYYY не сравниваются как ISO',
      },
      { id: 'fake', label: 'Скан раньше выдачи доказывает подделку' },
      { id: 'stale', label: 'Старый лог доказывает кражу' },
    ],
    conclusionLabel: 'Что делать с отчётом?',
    conclusion: [
      { id: 'rebuild', label: 'Пересобрать отчёт по ISO-логам и проверить ТСД-02' },
      { id: 'delete', label: 'Удалить старые логи' },
      { id: 'blame', label: 'Наказать Петра по двум сканам' },
    ],
    correct: {
      who: 'process',
      what: 'twoTwo',
      evidence: 'before',
      limitation: 'iso',
      conclusion: 'rebuild',
    },
  },
  hint:
    'Для сравнения двух колонок используй условие «колонка = колонка» с оператором <. Смешанные даты в shipments не станут ISO от JOIN.',
  debrief:
    'После 10 февраля пришли два скана: №9 (1 марта, заказ 502 всё ещё в пути) и №10 (20 февраля, возврат по заказу 510). Ещё два скана раньше delivered_at: №7 на 15:44 при доставке 15:45 и №8 на 10:33 при 10:34. Строки с датой «03.02.2026 16:40» в сравнение не попали: формат другой. Это не подделка, а грязный процесс и грязные даты.',
  assumptions: [
    'Сканы пишутся асинхронно, поэтому задержка лога сама по себе не нарушение.',
    'Сравнение дат строковое: ISO-даты сравнимы, DD.MM.YYYY — нет.',
    'Часовой пояс у всех записей один и тот же.',
  ],
}

const level9: DataLevel = {
  id: 9,
  chapter: 3,
  title: 'Кольцо подрядчиков',
  subtitle: 'JOIN, HAVING и самоодобрение',
  objective:
    'Найди высокорисковых подрядчиков, их платежи и проверь, кто одобрял эти платежи.',
  brief:
    'В фонде «Мост» два новых подрядчика с высоким риском получили по четыре платежа. Суммы подозрительно ровные, все ниже 75 000 ₽. Свяжи платежи с подрядчиками и проверь, не одобрял ли инициатор сам себя.',
  question: 'Кто получил платежи, сколько их и есть ли самоодобрение?',
  databaseId: 'most',
  startTable: 'payments',
  checks: [
    check(
      'c1',
      'Платежи высокого риска',
      'Покажи id платежа, название подрядчика, сумму и дату для подрядчиков с риском «высокий», начиная с крупных.',
      'JOIN payments с vendors по vendor_id = id и WHERE vendors.risk = \'высокий\'.',
      ['join', 'where', 'orderBy'],
      query({
        from: 'payments',
        select: [col('payments.id'), col('vendors.name'), col('payments.amount_rub'), col('payments.created_at')],
        joins: [join('vendors', 'payments.vendor_id', 'vendors.id')],
        where: [same('vendors.risk', 'высокий')],
        orderBy: [{ index: 2, direction: 'desc' }],
      }),
    ),
    check(
      'c2',
      'Четыре платежа на подрядчика',
      'Сгруппируй платежи высокого риска по подрядчику и оставь тех, у кого четыре платежа и больше.',
      'GROUP BY vendors.name, COUNT(*), SUM(amount_rub), HAVING COUNT(*) >= 4.',
      ['join', 'groupBy', 'having', 'aggregate'],
      query({
        from: 'payments',
        select: [col('vendors.name'), agg('count', '*'), agg('sum', 'payments.amount_rub')],
        joins: [join('vendors', 'payments.vendor_id', 'vendors.id')],
        where: [same('vendors.risk', 'высокий')],
        groupBy: ['vendors.name'],
        having: [{ fn: 'count', column: '*', op: '>=', value: 4 }],
      }),
    ),
    check(
      'c3',
      'Самоодобрение',
      'Покажи платежи, где инициатор и одобряющий — один и тот же сотрудник.',
      'Сравни две колонки одной таблицы: payments.approved_by = payments.staff_id.',
      ['where'],
      query({
        from: 'payments',
        select: [col('payments.id'), col('payments.staff_id'), col('payments.amount_rub')],
        where: [{ kind: 'column', left: 'payments.approved_by', op: '=', right: 'payments.staff_id' }],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кто участвует в схеме?',
    who: [
      { id: 'ring', label: 'Глеб Орлов и Вера Крылова: платежи и одобрение внутри группы' },
      { id: 'ruslan', label: 'Руслан Титов: финансовый аналитик', falseAccusation: true },
      { id: 'nika', label: 'Ника Белова: администратор ИТ', falseAccusation: true },
    ],
    whatLabel: 'Что складывается в схему?',
    what: [
      {
        id: 'pattern',
        label: 'Восемь платежей на 560 000 ₽ двум новым подрядчикам, все ниже 75 000 ₽; четыре самоодобрения',
      },
      { id: 'two', label: 'Два обычных платежа на 140 000 ₽' },
      { id: 'all', label: 'Все двенадцать платежей мошеннические' },
    ],
    evidenceLabel: 'Что доказывает схему?',
    evidence: [
      { id: 'pattern', label: 'Платежи и группировка по подрядчикам', requires: ['c1', 'c2'] },
      { id: 'self', label: 'Только самоодобрение', requires: ['c3'] },
      { id: 'rumor', label: 'Слух о «странных подрядчиках»', requires: [], noQuery: true },
    ],
    limitationLabel: 'Чего не хватает для вывода?',
    limitation: [
      { id: 'bank', label: 'Нет банковских выписок: вывод средств и родство пока не доказаны' },
      { id: 'guilty', label: 'Всё доказано, можно выносить приговор' },
      { id: 'normal', label: 'Дробление сумм — обычная практика' },
    ],
    conclusionLabel: 'Что делать фонду?',
    conclusion: [
      { id: 'compliance', label: 'Приостановить платежи и передать в комплаенс' },
      { id: 'ignore', label: 'Ничего: суммы ниже 75 000 ₽' },
      { id: 'public', label: 'Опубликовать имена без проверки' },
    ],
    correct: {
      who: 'ring',
      what: 'pattern',
      evidence: 'pattern',
      limitation: 'bank',
      conclusion: 'compliance',
    },
  },
  hint:
    'Самоодобрение ищется сравнением колонок одной таблицы, без JOIN. Сначала найди подрядчиков с четырьмя платежами, потом проверь, кто их одобрял.',
  debrief:
    '«Быстрый подряд» и «Тихий двор» зарегистрированы недавно, имеют высокий риск и получили по четыре платежа: 290 000 ₽ и 270 000 ₽, всего 560 000 ₽. Все суммы ниже 75 000 ₽ — похоже на обход порога. Четыре платежа Глеба Орлова одобрены им же; платежи Веры Крыловой одобрял Глеб. Это схема для проверки, но не приговор: нужны выписки и связи бенефициаров.',
  assumptions: [
    'risk — внутренняя оценка комплаенса, а не приговор подрядчику.',
    'Порог 75 000 ₽ — условный лимит ручного согласования, заданный в сценарии.',
    'Связи между сотрудниками и подрядчиками в базе не хранятся.',
  ],
}

const level10: DataLevel = {
  id: 10,
  chapter: 3,
  title: 'Ночной экспорт',
  subtitle: 'Лог доступа и контекст документа',
  objective:
    'Соедини лог доступа, сотрудников и документы; найди экспорт секретных файлов после рабочего дня.',
  brief:
    'Служба безопасности заметила ночную активность. В access_log только id. Нужно добавить имя сотрудника, гриф документа и время, а затем отделить рабочие действия администратора от экспорта чужих секретных файлов.',
  question: 'Кто экспортировал секретные документы после 20:00 и какие это были документы?',
  databaseId: 'most',
  startTable: 'access_log',
  checks: [
    check(
      'c1',
      'Все экспорты',
      'Покажи id записи, сотрудника, документ и время для действия «экспорт», от ранних к поздним.',
      'WHERE access_log.action = \'экспорт\' и ORDER BY по времени.',
      ['where', 'orderBy'],
      query({
        from: 'access_log',
        select: [col('access_log.id'), col('access_log.staff_id'), col('access_log.document_id'), col('access_log.at')],
        where: [same('access_log.action', 'экспорт')],
        orderBy: [{ index: 3, direction: 'asc' }],
      }),
    ),
    check(
      'c2',
      'Гриф документов',
      'Добавь название и гриф документа к экспортам.',
      'JOIN documents по document_id = id. Условие по action остаётся.',
      ['join', 'where'],
      query({
        from: 'access_log',
        select: [
          col('access_log.id'),
          col('access_log.staff_id'),
          col('documents.classification'),
          col('documents.title'),
          col('access_log.at'),
        ],
        joins: [join('documents', 'access_log.document_id', 'documents.id')],
        where: [same('access_log.action', 'экспорт')],
      }),
    ),
    check(
      'c3',
      'Ночной экспорт секретного',
      'Покажи имя сотрудника, название документа и время для экспорта секретных документов после 20:00.',
      'Два JOIN: staff и documents. WHERE: action, classification, at > \'2026-02-11T20:00\'.',
      ['join', 'where'],
      query({
        from: 'access_log',
        select: [col('staff.name'), col('documents.title'), col('access_log.at')],
        joins: [
          join('staff', 'access_log.staff_id', 'staff.id'),
          join('documents', 'access_log.document_id', 'documents.id'),
        ],
        where: [
          same('access_log.action', 'экспорт'),
          same('documents.classification', 'секретно'),
          { kind: 'compare', column: 'access_log.at', op: '>', value: '2026-02-11T20:00' },
        ],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кто выгружал секретные файлы?',
    who: [
      { id: 'gleb', label: 'Глеб Орлов: четыре экспорта после 21:40' },
      { id: 'nika', label: 'Ника Белова: администратор, значит виновата', falseAccusation: true },
      { id: 'vera', label: 'Вера Крылова: владелец договора' },
    ],
    whatLabel: 'Что подтверждает лог?',
    what: [
      {
        id: 'four',
        label: 'Четыре экспорта секретных документов, все после 21:40; два — после 23:00',
      },
      { id: 'one', label: 'Один экспорт, остальное — просмотры' },
      { id: 'normal', label: 'Ничего особенного: обычная работа' },
    ],
    evidenceLabel: 'На чём держится вывод?',
    evidence: [
      { id: 'context', label: 'JOIN лога со staff и documents', requires: ['c3'] },
      { id: 'exports', label: 'Список всех экспортов', requires: ['c1'] },
      { id: 'role', label: '«Администратор всегда виноват»', requires: [], noQuery: true },
    ],
    limitationLabel: 'Что лог не показывает?',
    limitation: [
      { id: 'destination', label: 'Лог не показывает, куда ушли файлы и кто их открыл после скачивания' },
      { id: 'guilt', label: 'Лог доказывает передачу данных третьим лицам' },
      { id: 'admin', label: 'Администратор не имеет права на доступ' },
    ],
    conclusionLabel: 'Что делать службе безопасности?',
    conclusion: [
      { id: 'block', label: 'Заблокировать экспорт, проверить почту и носители, не обвинять ИТ' },
      { id: 'fire', label: 'Уволить администратора ИТ' },
      { id: 'ignore', label: 'Закрыть дело: доступ был разрешён' },
    ],
    correct: {
      who: 'gleb',
      what: 'four',
      evidence: 'context',
      limitation: 'destination',
      conclusion: 'block',
    },
  },
  hint:
    'Сначала выведи все экспорты, затем добавь documents. Для финальной проверки нужны два JOIN: staff и documents.',
  debrief:
    'Четыре экспорта: 11 февраля 21:44, 18 февраля 23:10, 19 февраля 00:05 и 1 марта 22:15. Все — секретные документы «Данные получателей выплат» и «Бюджет 2026». Автор — Глеб Орлов из закупок. Администратор ИТ Ника смотрела бюджет в рабочее время, и это не экспорт. Лог доказывает действие, но не получателя файлов.',
  assumptions: [
    'Разрешённый доступ не означает, что действие соответствует роли.',
    'Часовой пояс один; «после 20:00» — локальное время фонда.',
    'Лог не содержит IP, почты и устройств, поэтому получатель файла неизвестен.',
  ],
}

const level11: DataLevel = {
  id: 11,
  chapter: 3,
  title: 'Отчёт для совета',
  subtitle: 'Суммы, доли и оговорки',
  objective:
    'Посчитай общий объём платежей, разложи его по подрядчикам и оцени средний платёж высокого риска.',
  brief:
    'Совету нужны три цифры: сколько фонд заплатил всего, кому больше всех и сколько в среднем уходит высокорисковым подрядчикам. Отчёт без долей и оговорок превращается в охоту на ведьм.',
  question: 'Какая доля платежей уходит двум высокорисковым подрядчикам и как её защитить?',
  databaseId: 'most',
  startTable: 'payments',
  checks: [
    check(
      'c1',
      'Общий объём',
      'Посчитай сумму всех платежей фонда.',
      'SUM(payments.amount_rub) без группировки.',
      ['aggregate'],
      query({ from: 'payments', select: [agg('sum', 'payments.amount_rub')] }),
    ),
    check(
      'c2',
      'Топ подрядчиков',
      'Покажи подрядчиков и суммы платежей, начиная с самого крупного. Пять строк достаточно.',
      'JOIN vendors, GROUP BY vendors.name, SUM(amount_rub), ORDER BY суммы DESC и LIMIT 5.',
      ['join', 'groupBy', 'orderBy', 'limit'],
      query({
        from: 'payments',
        select: [col('vendors.name'), agg('sum', 'payments.amount_rub')],
        joins: [join('vendors', 'payments.vendor_id', 'vendors.id')],
        groupBy: ['vendors.name'],
        orderBy: [{ index: 1, direction: 'desc' }],
        limit: 5,
      }),
    ),
    check(
      'c3',
      'Средний платёж риска',
      'Посчитай средний платёж подрядчикам с высоким риском.',
      'JOIN vendors, WHERE risk = \'высокий\', AVG(amount_rub).',
      ['join', 'where', 'aggregate'],
      query({
        from: 'payments',
        select: [agg('avg', 'payments.amount_rub')],
        joins: [join('vendors', 'payments.vendor_id', 'vendors.id')],
        where: [same('vendors.risk', 'высокий')],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кого называть в отчёте?',
    who: [
      { id: 'vendors', label: 'Два высокорисковых подрядчика — и только они' },
      { id: 'department', label: 'Весь отдел закупок виноват целиком', falseAccusation: true },
      { id: 'all', label: 'Все пять подрядчиков одинаково опасны' },
    ],
    whatLabel: 'Что показать совету?',
    what: [
      {
        id: 'share',
        label: '560 000 ₽ из 1 003 000 ₽ (55,8%) у двух подрядчиков; средний платёж 70 000 ₽',
      },
      { id: 'half', label: 'Ровно половина бюджета у одного подрядчика' },
      { id: 'nothing', label: 'Данных недостаточно даже для суммы' },
    ],
    evidenceLabel: 'Какие запросы стоят за цифрой?',
    evidence: [
      { id: 'all', label: 'Сумма, топ подрядчиков и средний платёж', requires: ['c1', 'c2', 'c3'] },
      { id: 'top', label: 'Только топ подрядчиков', requires: ['c2'] },
      { id: 'slide', label: 'Готовая цифра из презентации', requires: [], noQuery: true },
    ],
    limitationLabel: 'Что нужно сказать совету?',
    limitation: [
      { id: 'market', label: 'Нет рыночных цен и выписок: завышение не доказано, есть только концентрация' },
      { id: 'proven', label: 'Завышение доказано суммой' },
      { id: 'nothing', label: 'Оговорки не нужны, совет решит сам' },
    ],
    conclusionLabel: 'Какое решение предложить?',
    conclusion: [
      { id: 'review', label: 'Вынести на совет с оговорками и проверить контракты' },
      { id: 'cut', label: 'Разорвать все договоры сегодня же' },
      { id: 'silent', label: 'Не показывать цифры, чтобы не паниковать' },
    ],
    correct: {
      who: 'vendors',
      what: 'share',
      evidence: 'all',
      limitation: 'market',
      conclusion: 'review',
    },
  },
  hint:
    'Для доли нужны два числа: сумма высокого риска и общая сумма. Топ подрядчиков считается через GROUP BY и SUM.',
  debrief:
    'Всего фонд заплатил 1 003 000 ₽. Два высокорисковых подрядчика получили 560 000 ₽ — 55,8%. Средний платёж по ним ровно 70 000 ₽, но доли и средние не доказывают завышение: нужны рыночные цены и банковские выписки. Совету показывают концентрацию и оговорку, а не ярлык «весь отдел виноват».',
  assumptions: [
    'Все платежи в базе — за январь–март 2026 года, других периодов нет.',
    'Доля считается от суммы платежей, а не от бюджета фонда.',
    'Риск подрядчика — внутренняя оценка, не доказательство нарушения.',
  ],
}

const level12: DataLevel = {
  id: 12,
  chapter: 3,
  title: 'Дело слушается в суде',
  subtitle: 'Финальный босс: каждое слово под запрос',
  objective:
    'Собери четыре доказательства: схему платежей, самоодобрение, ночной экспорт и исключение добросовестного подрядчика.',
  brief:
    'Совет фонда слушает дело. Юрист требует, чтобы каждое утверждение держалось на выполненном запросе. Одного подозрения мало: нужно показать схему, самоодобрение, утечку и честно исключить того, кто в схему не входит.',
  question: 'Что доказано запросами, а что остаётся версией?',
  databaseId: 'most',
  startTable: 'payments',
  checks: [
    check(
      'c1',
      'Схема платежей',
      'Покажи подрядчика, инициатора, одобряющего, число платежей и сумму для пар «подрядчик — сотрудник — одобряющий» с четырьмя платежами и больше.',
      'Два JOIN: vendors и staff. GROUP BY трёх колонок, COUNT(*), SUM(amount_rub), HAVING COUNT(*) >= 4.',
      ['join', 'groupBy', 'having', 'aggregate'],
      query({
        from: 'payments',
        select: [
          col('vendors.name'),
          col('staff.name'),
          col('payments.approved_by'),
          agg('count', '*'),
          agg('sum', 'payments.amount_rub'),
        ],
        joins: [
          join('vendors', 'payments.vendor_id', 'vendors.id'),
          join('staff', 'payments.staff_id', 'staff.id'),
        ],
        groupBy: ['vendors.name', 'staff.name', 'payments.approved_by'],
        having: [{ fn: 'count', column: '*', op: '>=', value: 4 }],
      }),
    ),
    check(
      'c2',
      'Самоодобрение',
      'Посчитай платежи, где инициатор и одобряющий — один сотрудник.',
      'WHERE payments.approved_by = payments.staff_id, COUNT(*).',
      ['where', 'aggregate'],
      query({
        from: 'payments',
        select: [agg('count', '*')],
        where: [{ kind: 'column', left: 'payments.approved_by', op: '=', right: 'payments.staff_id' }],
      }),
    ),
    check(
      'c3',
      'Ночной экспорт',
      'Покажи имя сотрудника, документ и время экспорта секретных документов после 20:00.',
      'JOIN staff и documents, WHERE action, гриф и время.',
      ['join', 'where'],
      query({
        from: 'access_log',
        select: [col('staff.name'), col('documents.title'), col('access_log.at')],
        joins: [
          join('staff', 'access_log.staff_id', 'staff.id'),
          join('documents', 'access_log.document_id', 'documents.id'),
        ],
        where: [
          same('access_log.action', 'экспорт'),
          same('documents.classification', 'секретно'),
          { kind: 'compare', column: 'access_log.at', op: '>', value: '2026-02-11T20:00' },
        ],
      }),
    ),
    check(
      'c4',
      'Исключение «Северного моста»',
      'Посчитай число и сумму платежей подрядчику «Северный мост». Он не входит в схему.',
      'JOIN vendors, WHERE vendors.name = \'Северный мост\', COUNT(*) и SUM(amount_rub).',
      ['join', 'where', 'aggregate'],
      query({
        from: 'payments',
        select: [agg('count', '*'), agg('sum', 'payments.amount_rub')],
        joins: [join('vendors', 'payments.vendor_id', 'vendors.id')],
        where: [same('vendors.name', 'Северный мост')],
      }),
    ),
  ],
  report: {
    whoLabel: 'Кто отвечает по делу?',
    who: [
      { id: 'ring', label: 'Глеб Орлов и Вера Крылова: платежи и одобрение внутри группы' },
      { id: 'nika', label: 'Ника Белова: администратор ИТ', falseAccusation: true },
      { id: 'ruslan', label: 'Руслан Титов: финансовый аналитик', falseAccusation: true },
      { id: 'department', label: 'Весь отдел закупок', falseAccusation: true },
    ],
    whatLabel: 'Что доказано?',
    what: [
      {
        id: 'both',
        label: 'Восемь платежей на 560 000 ₽ ниже порога 75 000 ₽ и четыре ночных экспорта секретных файлов',
      },
      { id: 'leak', label: 'Только утечка: платежи чистые' },
      { id: 'all', label: 'Все двенадцать платежей — мошенничество' },
    ],
    evidenceLabel: 'Что предъявить суду?',
    evidence: [
      {
        id: 'all',
        label: 'Все четыре проверки: схема, самоодобрение, экспорт и исключение «Северного моста»',
        requires: ['c1', 'c2', 'c3', 'c4'],
      },
      { id: 'payments', label: 'Только схема платежей', requires: ['c1'] },
      { id: 'leak', label: 'Только ночной экспорт', requires: ['c3'] },
      { id: 'testimony', label: 'Показания без запроса', requires: [], noQuery: true },
    ],
    limitationLabel: 'Где граница доказанного?',
    limitation: [
      {
        id: 'bank',
        label: 'Нет банковских выписок и получателя файлов: доказаны доступ и одобрение, не вывод денег',
      },
      { id: 'done', label: 'Всё доказано, можно выносить приговор' },
      { id: 'fake', label: 'Данные подделаны, делу не место' },
    ],
    conclusionLabel: 'Какое решение вынести?',
    conclusion: [
      { id: 'compliance', label: 'Передать в комплаенс и юристу, отстранить от платежей до проверки' },
      { id: 'fireAll', label: 'Уволить всех в закупках' },
      { id: 'close', label: 'Закрыть дело: платежи ниже 75 000 ₽' },
    ],
    correct: {
      who: 'ring',
      what: 'both',
      evidence: 'all',
      limitation: 'bank',
      conclusion: 'compliance',
    },
  },
  hint:
    'Суд требует не одну яркую строку, а связку: схема платежей + самоодобрение + экспорт + исключение добросовестного подрядчика. Все четыре проверки должны быть закрыты.',
  debrief:
    'Запросы показывают: две пары «подрядчик — сотрудник — одобряющий» с четырьмя платежами каждая (560 000 ₽), четыре самоодобрения, четыре ночных экспорта секретных документов и два обычных платежа «Северному мосту» на 308 000 ₽. Последнее важно: самый крупный подрядчик не обязательно участник схемы. Доказаны доступ и одобрение; вывод денег и получатель файлов требуют выписок и расследования.',
  assumptions: [
    'Суд в сценарии учебный; реальные правовые выводы требуют доказательств вне базы.',
    'Платежи ниже 75 000 ₽ — признак обхода порога, но не доказательство мотива.',
    'Лог доступа не содержит конечного получателя экспортированных файлов.',
  ],
  boss: true,
  requireDecisiveEvidence: true,
}

export const dataDetectiveLevels: DataLevel[] = [
  level1,
  level2,
  level3,
  level4,
  level5,
  level6,
  level7,
  level8,
  level9,
  level10,
  level11,
  level12,
]

export function getDataDetectiveDatabase(level: DataLevel): Database {
  const database = DATA_DETECTIVE_DATABASES[level.databaseId]
  if (!database) throw new Error(`База «${level.databaseId}» не найдена.`)
  return database
}

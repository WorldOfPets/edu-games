/**
 * Pure model for the Data Detective query-board campaign.
 *
 * The board is a tiny relational engine: a base table flows through joins and
 * filters. Joins on non-unique keys fan rows out; inner joins on cold keys
 * drop rows; filters remove everything that does not match. Twelve cases run
 * in three chapters of four: fan-out, cold keys, then chained joins. The boss
 * combines all three. The model returns a verdict and the per-gate row flow so
 * the scene can animate it.
 */

export type CellValue = string | number | null
export type TableRow = Record<string, CellValue>

export type QueryTable = {
  id: string
  label: string
  title: string
  accent: number
  rows: TableRow[]
}

export type JoinKey = {
  id: string
  joinTable: string
  left: string
  right: string
  note: string
}

export type QueryFilter = {
  id: string
  table: string
  column: string
  op: '=' | '>' | '<'
  value: string | number
  note: string
}

export type ChapterId = 1 | 2 | 3

/** One rule each chapter adds on top of the pipeline. */
export type QueryTwist = 'fanout' | 'coldkey' | 'chain'

export type QueryChapter = {
  id: ChapterId
  twist: QueryTwist
  title: string
}

export const CHAPTERS: QueryChapter[] = [
  { id: 1, twist: 'fanout', title: 'FAN-OUT' },
  { id: 2, twist: 'coldkey', title: 'COLD KEY' },
  { id: 3, twist: 'chain', title: 'CHAIN' },
]

export type QueryLevel = {
  id: number
  chapter: ChapterId
  title: string
  caseLabel: string
  goal: string
  shortGoal: string
  seconds: number
  fromTable: string
  tables: QueryTable[]
  joinTables: string[]
  keys: JoinKey[]
  filters: QueryFilter[]
  maxJoins: number
  maxFilters: number
  target: number[]
  requiredColumns: string[]
  requiredValues: Record<string, string[]>
  hint: string
}

export type JoinStep = {
  table: string
  keyId: string
}

export type Pipeline = {
  joins: JoinStep[]
  filters: string[]
}

export type DockCardKind = 'table' | 'key' | 'filter'

export type DockCard = {
  kind: DockCardKind
  id: string
  title: string
  sub: string
  tone: string
}

export type SlotStage = 'join-table' | 'join-key' | 'filter' | 'ready'

export type SlotView = {
  stage: SlotStage
  joinIndex: number
  filterIndex: number
  title: string
  hint: string
  cards: DockCard[]
}

export type EvidenceRow = {
  index: number
  baseId: number
  values: (string | null)[]
  duplicate: boolean
}

export type BaseFlow = {
  baseId: number
  afterJoin: number
  final: number
}

export type QueryVerdictCode =
  | 'ok'
  | 'empty'
  | 'hidden'
  | 'duplicates'
  | 'missing'
  | 'extra'
  | 'values'

export type QueryVerdict = {
  ok: boolean
  code: QueryVerdictCode
  reason: string
  rows: EvidenceRow[]
  flows: BaseFlow[]
  uniqueIds: number[]
  missingIds: number[]
  extraIds: number[]
  duplicates: number
  hiddenColumns: string[]
  filteredOut: number
}

type InternalRow = {
  baseId: number
  cells: Record<string, CellValue>
}

export const LEVELS: QueryLevel[] = []

export function emptyPipeline(): Pipeline {
  return { joins: [], filters: [] }
}

/* ------------------------------------------------------------------ data */

const orders: QueryTable = {
  id: 'orders',
  label: 'ORDERS',
  title: 'Orders',
  accent: 0xe8b86a,
  rows: [
    { id: 1, customer_id: 1, courier_id: 1, total_rub: 2400, status: 'доставлен' },
    { id: 2, customer_id: 2, courier_id: 4, total_rub: 1180, status: 'доставлен' },
    { id: 3, customer_id: 3, courier_id: 2, total_rub: 5600, status: 'доставлен' },
    { id: 4, customer_id: 4, courier_id: 2, total_rub: 730, status: 'отменён' },
    { id: 5, customer_id: 5, courier_id: 3, total_rub: 3120, status: 'доставлен' },
    { id: 6, customer_id: 1, courier_id: 4, total_rub: 980, status: 'доставлен' },
    { id: 7, customer_id: 6, courier_id: 3, total_rub: 4310, status: 'доставлен' },
    { id: 8, customer_id: 3, courier_id: 2, total_rub: 2750, status: 'доставлен' },
    { id: 9, customer_id: 2, courier_id: 1, total_rub: 6400, status: 'доставлен' },
    { id: 10, customer_id: 5, courier_id: 1, total_rub: 1500, status: 'отменён' },
  ],
}

const couriers: QueryTable = {
  id: 'couriers',
  label: 'COURIERS',
  title: 'Couriers',
  accent: 0x7fc4b2,
  rows: [
    { id: 1, name: 'Аскольд Гринёв', zone: 'Казань', transport: 'велосипед' },
    { id: 2, name: 'Лейла Мустафина', zone: 'Самара', transport: 'авто' },
    { id: 3, name: 'Пётр Соколов', zone: 'Уфа', transport: 'пешком' },
    { id: 4, name: 'Дина Ершова', zone: 'Казань', transport: 'авто' },
  ],
}

const shipments: QueryTable = {
  id: 'shipments',
  label: 'SHIPMENTS',
  title: 'Shipments',
  accent: 0xe8b86a,
  rows: [
    { id: 1, order_id: 501, courier_id: 1, duration_min: 55, status: 'доставлен' },
    { id: 2, order_id: 502, courier_id: 2, duration_min: null, status: 'в пути' },
    { id: 3, order_id: 503, courier_id: 1, duration_min: 6, status: 'доставлен' },
    { id: 4, order_id: 503, courier_id: 1, duration_min: 4, status: 'доставлен' },
    { id: 5, order_id: 504, courier_id: 3, duration_min: 280, status: 'доставлен' },
    { id: 6, order_id: 505, courier_id: 2, duration_min: 1215, status: 'доставлен' },
    { id: 7, order_id: 506, courier_id: 3, duration_min: null, status: 'отменён' },
    { id: 8, order_id: 507, courier_id: 1, duration_min: 50, status: 'доставлен' },
    { id: 9, order_id: 507, courier_id: 2, duration_min: 50, status: 'доставлен' },
    { id: 10, order_id: 508, courier_id: 3, duration_min: 45, status: 'доставлен' },
    { id: 11, order_id: 509, courier_id: 2, duration_min: 205, status: 'доставлен' },
    { id: 12, order_id: 510, courier_id: 1, duration_min: null, status: 'в пути' },
    { id: 13, order_id: 511, courier_id: 3, duration_min: 14, status: 'доставлен' },
    { id: 14, order_id: 512, courier_id: 2, duration_min: 230, status: 'доставлен' },
  ],
}

const scans: QueryTable = {
  id: 'scans',
  label: 'SCANS',
  title: 'Scans',
  accent: 0x9aa7b8,
  rows: [
    { id: 1, shipment_id: 1, courier_id: 1, action: 'выдано' },
    { id: 2, shipment_id: 3, courier_id: 1, action: 'выдано' },
    { id: 3, shipment_id: 6, courier_id: 2, action: 'в пути' },
    { id: 4, shipment_id: 6, courier_id: 2, action: 'выдано' },
    { id: 5, shipment_id: 8, courier_id: 1, action: 'выдано' },
    { id: 6, shipment_id: 9, courier_id: 2, action: 'выдано' },
    { id: 7, shipment_id: 10, courier_id: 3, action: 'выдано' },
    { id: 8, shipment_id: 13, courier_id: 3, action: 'выдано' },
    { id: 9, shipment_id: 2, courier_id: 2, action: 'в пути' },
    { id: 10, shipment_id: 12, courier_id: 1, action: 'возврат' },
    { id: 11, shipment_id: 5, courier_id: 3, action: 'выдано' },
    { id: 12, shipment_id: 14, courier_id: 2, action: 'выдано' },
  ],
}

const payments: QueryTable = {
  id: 'payments',
  label: 'PAYMENTS',
  title: 'Payments',
  accent: 0xe8b86a,
  rows: [
    { id: 1, vendor_id: 1, staff_id: 1, amount_rub: 120000, approved_by: 4 },
    { id: 2, vendor_id: 3, staff_id: 1, amount_rub: 98000, approved_by: 4 },
    { id: 3, vendor_id: 2, staff_id: 2, amount_rub: 74000, approved_by: 2 },
    { id: 4, vendor_id: 2, staff_id: 2, amount_rub: 73000, approved_by: 2 },
    { id: 5, vendor_id: 2, staff_id: 2, amount_rub: 71000, approved_by: 2 },
    { id: 6, vendor_id: 4, staff_id: 1, amount_rub: 68000, approved_by: 2 },
    { id: 7, vendor_id: 4, staff_id: 1, amount_rub: 69000, approved_by: 2 },
    { id: 8, vendor_id: 4, staff_id: 1, amount_rub: 67000, approved_by: 2 },
    { id: 9, vendor_id: 5, staff_id: 5, amount_rub: 15000, approved_by: 1 },
    { id: 10, vendor_id: 3, staff_id: 4, amount_rub: 210000, approved_by: 1 },
    { id: 11, vendor_id: 2, staff_id: 2, amount_rub: 72000, approved_by: 2 },
    { id: 12, vendor_id: 4, staff_id: 1, amount_rub: 66000, approved_by: 2 },
  ],
}

const vendors: QueryTable = {
  id: 'vendors',
  label: 'VENDORS',
  title: 'Vendors',
  accent: 0xe07a5f,
  rows: [
    { id: 1, name: 'Чистый лист', risk: 'низкий' },
    { id: 2, name: 'Быстрый подряд', risk: 'высокий' },
    { id: 3, name: 'Северный мост', risk: 'низкий' },
    { id: 4, name: 'Тихий двор', risk: 'высокий' },
    { id: 5, name: 'Офис-плюс', risk: 'средний' },
  ],
}

const staff: QueryTable = {
  id: 'staff',
  label: 'STAFF',
  title: 'Staff',
  accent: 0x7fc4b2,
  rows: [
    { id: 1, name: 'Вера Крылова', department: 'закупки', role: 'руководитель' },
    { id: 2, name: 'Глеб Орлов', department: 'закупки', role: 'специалист' },
    { id: 3, name: 'Ника Белова', department: 'ИТ', role: 'администратор' },
    { id: 4, name: 'Руслан Титов', department: 'финансы', role: 'аналитик' },
    { id: 5, name: 'Эмма Лаврова', department: 'коммуникации', role: 'редактор' },
  ],
}

const customers: QueryTable = {
  id: 'customers',
  label: 'CUSTOMERS',
  title: 'Customers',
  accent: 0x8fb4e8,
  rows: [
    { id: 1, name: 'Ирина Волкова', city: 'Казань', tier: 'gold' },
    { id: 2, name: 'Марк Лебедев', city: 'Самара', tier: 'silver' },
    { id: 3, name: 'Аня Ким', city: 'Уфа', tier: 'gold' },
    { id: 4, name: 'Тимур Асланов', city: 'Казань', tier: 'silver' },
    { id: 5, name: 'Ольга Мирная', city: 'Москва', tier: 'gold' },
    { id: 6, name: 'Данил Крылов', city: 'Пермь', tier: 'bronze' },
  ],
}

const zones: QueryTable = {
  id: 'zones',
  label: 'ZONES',
  title: 'Zones',
  accent: 0x8fb4e8,
  rows: [
    { id: 1, name: 'Казань', region: 'Волга', hub: 'A' },
    { id: 2, name: 'Самара', region: 'Волга', hub: 'B' },
    { id: 3, name: 'Уфа', region: 'Урал', hub: 'B' },
    { id: 4, name: 'Пермь', region: 'Урал', hub: 'C' },
  ],
}

const contracts: QueryTable = {
  id: 'contracts',
  label: 'CONTRACTS',
  title: 'Contracts',
  accent: 0xd8a5e8,
  rows: [
    { id: 1, vendor_id: 1, tier: 'A', signed: 2025 },
    { id: 2, vendor_id: 2, tier: 'C', signed: 2024 },
    { id: 3, vendor_id: 3, tier: 'B', signed: 2025 },
    { id: 4, vendor_id: 4, tier: 'C', signed: 2023 },
    { id: 5, vendor_id: 5, tier: 'A', signed: 2024 },
  ],
}

LEVELS.push(
  {
    id: 1,
    chapter: 1,
    title: 'KAZAN',
    caseLabel: 'CASE 01',
    goal: 'Four delivered orders — couriers from Kazan.',
    shortGoal: 'Delivered + Kazan',
    seconds: 60,
    fromTable: 'orders',
    tables: [orders, couriers],
    joinTables: ['couriers'],
    keys: [
      {
        id: 'k-courier',
        joinTable: 'couriers',
        left: 'orders.courier_id',
        right: 'couriers.id',
        note: 'one courier per order',
      },
      {
        id: 'k-customer',
        joinTable: 'couriers',
        left: 'orders.customer_id',
        right: 'couriers.id',
        note: 'customer is not a courier',
      },
      {
        id: 'k-order',
        joinTable: 'couriers',
        left: 'orders.id',
        right: 'couriers.id',
        note: 'order number is not a courier',
      },
    ],
    filters: [
      {
        id: 'f-zone',
        table: 'couriers',
        column: 'zone',
        op: '=',
        value: 'Казань',
        note: 'courier zone',
      },
      {
        id: 'f-delivered',
        table: 'orders',
        column: 'status',
        op: '=',
        value: 'доставлен',
        note: 'not cancelled',
      },
      {
        id: 'f-cancelled',
        table: 'orders',
        column: 'status',
        op: '=',
        value: 'отменён',
        note: 'cancelled only',
      },
      {
        id: 'f-big',
        table: 'orders',
        column: 'total_rub',
        op: '>',
        value: 3000,
        note: 'big orders only',
      },
    ],
    maxJoins: 1,
    maxFilters: 2,
    target: [1, 2, 6, 9],
    requiredColumns: ['couriers.name', 'couriers.zone'],
    requiredValues: {
      'couriers.name': ['Аскольд Гринёв', 'Дина Ершова'],
      'couriers.zone': ['Казань'],
    },
    hint: 'Join on courier_id, then keep only Kazan and delivered rows.',
  },
  {
    id: 2,
    chapter: 1,
    title: 'TWIN',
    caseLabel: 'CASE 02',
    goal: 'Two shipments — same order, one courier.',
    shortGoal: 'Duplicate order 503',
    seconds: 60,
    fromTable: 'shipments',
    tables: [shipments, couriers, scans],
    joinTables: ['couriers', 'scans'],
    keys: [
      {
        id: 'k-courier',
        joinTable: 'couriers',
        left: 'shipments.courier_id',
        right: 'couriers.id',
        note: 'one courier per shipment',
      },
      {
        id: 'k-scan',
        joinTable: 'scans',
        left: 'shipments.id',
        right: 'scans.shipment_id',
        note: 'one scan per shipment',
      },
      {
        id: 'k-scan-courier',
        joinTable: 'scans',
        left: 'shipments.courier_id',
        right: 'scans.courier_id',
        note: 'courier appears in many scans',
      },
      {
        id: 'k-scan-id',
        joinTable: 'scans',
        left: 'shipments.order_id',
        right: 'scans.id',
        note: 'order number is not a scan',
      },
    ],
    filters: [
      {
        id: 'f-order',
        table: 'shipments',
        column: 'order_id',
        op: '=',
        value: 503,
        note: 'the duplicate order',
      },
      {
        id: 'f-status',
        table: 'shipments',
        column: 'status',
        op: '=',
        value: 'доставлен',
        note: 'delivered only',
      },
      {
        id: 'f-slow',
        table: 'shipments',
        column: 'duration_min',
        op: '>',
        value: 100,
        note: 'slow deliveries only',
      },
      {
        id: 'f-courier',
        table: 'shipments',
        column: 'courier_id',
        op: '=',
        value: 1,
        note: 'one courier only',
      },
    ],
    maxJoins: 1,
    maxFilters: 1,
    target: [3, 4],
    requiredColumns: ['couriers.name'],
    requiredValues: { 'couriers.name': ['Аскольд Гринёв'] },
    hint: 'Join the courier table, then isolate order 503.',
  },
  {
    id: 3,
    chapter: 1,
    title: 'RISK',
    caseLabel: 'CASE 03',
    goal: 'Four high-risk payments above 70 000 ₽.',
    shortGoal: 'High risk over 70k',
    seconds: 60,
    fromTable: 'payments',
    tables: [payments, vendors],
    joinTables: ['vendors'],
    keys: [
      {
        id: 'k-vendor',
        joinTable: 'vendors',
        left: 'payments.vendor_id',
        right: 'vendors.id',
        note: 'one vendor per payment',
      },
      {
        id: 'k-vendor-payment',
        joinTable: 'vendors',
        left: 'payments.id',
        right: 'vendors.id',
        note: 'payment number is not a vendor',
      },
      {
        id: 'k-vendor-amount',
        joinTable: 'vendors',
        left: 'payments.amount_rub',
        right: 'vendors.id',
        note: 'amount is not an id',
      },
    ],
    filters: [
      {
        id: 'f-risk',
        table: 'vendors',
        column: 'risk',
        op: '=',
        value: 'высокий',
        note: 'high risk vendor',
      },
      {
        id: 'f-amount',
        table: 'payments',
        column: 'amount_rub',
        op: '>',
        value: 70000,
        note: 'above 70 000',
      },
      {
        id: 'f-low',
        table: 'vendors',
        column: 'risk',
        op: '=',
        value: 'низкий',
        note: 'low risk only',
      },
      {
        id: 'f-wide',
        table: 'payments',
        column: 'amount_rub',
        op: '>',
        value: 60000,
        note: 'too wide',
      },
    ],
    maxJoins: 1,
    maxFilters: 2,
    target: [3, 4, 5, 11],
    requiredColumns: ['vendors.name'],
    requiredValues: { 'vendors.name': ['Быстрый подряд'] },
    hint: 'One vendor join, two filters. A payment id is not a vendor id.',
  },
  {
    id: 4,
    chapter: 1,
    title: 'SCAN',
    caseLabel: 'CASE 04',
    goal: 'Three delivered scans on long shipments.',
    shortGoal: 'Delivered scans over 100 min',
    seconds: 60,
    fromTable: 'scans',
    tables: [scans, shipments],
    joinTables: ['shipments'],
    keys: [
      {
        id: 'k-shipment',
        joinTable: 'shipments',
        left: 'scans.shipment_id',
        right: 'shipments.id',
        note: 'one shipment per scan',
      },
      {
        id: 'k-shipment-courier',
        joinTable: 'shipments',
        left: 'scans.courier_id',
        right: 'shipments.courier_id',
        note: 'courier appears on many shipments',
      },
      {
        id: 'k-shipment-id',
        joinTable: 'shipments',
        left: 'scans.id',
        right: 'shipments.id',
        note: 'scan number is not a shipment',
      },
    ],
    filters: [
      {
        id: 'f-action',
        table: 'scans',
        column: 'action',
        op: '=',
        value: 'выдано',
        note: 'handed over',
      },
      {
        id: 'f-duration',
        table: 'shipments',
        column: 'duration_min',
        op: '>',
        value: 100,
        note: 'long shipments only',
      },
      {
        id: 'f-transit',
        table: 'scans',
        column: 'action',
        op: '=',
        value: 'в пути',
        note: 'still moving',
      },
      {
        id: 'f-delivered',
        table: 'shipments',
        column: 'status',
        op: '=',
        value: 'доставлен',
        note: 'delivered only',
      },
    ],
    maxJoins: 1,
    maxFilters: 2,
    target: [4, 11, 12],
    requiredColumns: ['shipments.duration_min', 'shipments.status'],
    requiredValues: {
      'shipments.duration_min': ['1215', '280', '230'],
      'shipments.status': ['доставлен'],
    },
    hint: 'Join the shipment once. The courier column fans every scan out.',
  },
  {
    id: 5,
    chapter: 2,
    title: 'GOLD',
    caseLabel: 'CASE 05',
    goal: 'Five delivered orders from gold customers.',
    shortGoal: 'Gold + delivered',
    seconds: 60,
    fromTable: 'orders',
    tables: [orders, customers, couriers],
    joinTables: ['customers', 'couriers'],
    keys: [
      {
        id: 'k-customer',
        joinTable: 'customers',
        left: 'orders.customer_id',
        right: 'customers.id',
        note: 'one customer per order',
      },
      {
        id: 'k-customer-order',
        joinTable: 'customers',
        left: 'orders.id',
        right: 'customers.id',
        note: 'order number is not a customer',
      },
      {
        id: 'k-customer-total',
        joinTable: 'customers',
        left: 'orders.total_rub',
        right: 'customers.id',
        note: 'total is not a customer',
      },
      {
        id: 'k-courier',
        joinTable: 'couriers',
        left: 'orders.courier_id',
        right: 'couriers.id',
        note: 'one courier per order',
      },
      {
        id: 'k-courier-customer',
        joinTable: 'couriers',
        left: 'orders.customer_id',
        right: 'couriers.id',
        note: 'customer is not a courier',
      },
      {
        id: 'k-courier-order',
        joinTable: 'couriers',
        left: 'orders.id',
        right: 'couriers.id',
        note: 'order number is not a courier',
      },
    ],
    filters: [
      {
        id: 'f-tier',
        table: 'customers',
        column: 'tier',
        op: '=',
        value: 'gold',
        note: 'gold customers',
      },
      {
        id: 'f-delivered',
        table: 'orders',
        column: 'status',
        op: '=',
        value: 'доставлен',
        note: 'delivered only',
      },
      {
        id: 'f-silver',
        table: 'customers',
        column: 'tier',
        op: '=',
        value: 'silver',
        note: 'silver customers',
      },
      {
        id: 'f-cancelled',
        table: 'orders',
        column: 'status',
        op: '=',
        value: 'отменён',
        note: 'cancelled only',
      },
    ],
    maxJoins: 2,
    maxFilters: 2,
    target: [1, 3, 5, 6, 8],
    requiredColumns: ['customers.name', 'couriers.name'],
    requiredValues: {
      'customers.name': ['Ирина Волкова', 'Аня Ким', 'Ольга Мирная'],
      'couriers.name': [
        'Аскольд Гринёв',
        'Дина Ершова',
        'Лейла Мустафина',
        'Пётр Соколов',
      ],
    },
    hint: 'Two direct joins from orders: customer and courier. Then two filters.',
  },
  {
    id: 6,
    chapter: 2,
    title: 'AUDIT',
    caseLabel: 'CASE 06',
    goal: 'High-risk payments over 70 000 with the approver named.',
    shortGoal: 'Risk, amount, approver',
    seconds: 60,
    fromTable: 'payments',
    tables: [payments, vendors, staff],
    joinTables: ['vendors', 'staff'],
    keys: [
      {
        id: 'k-vendor',
        joinTable: 'vendors',
        left: 'payments.vendor_id',
        right: 'vendors.id',
        note: 'one vendor per payment',
      },
      {
        id: 'k-vendor-payment',
        joinTable: 'vendors',
        left: 'payments.id',
        right: 'vendors.id',
        note: 'payment number is not a vendor',
      },
      {
        id: 'k-vendor-amount',
        joinTable: 'vendors',
        left: 'payments.amount_rub',
        right: 'vendors.id',
        note: 'amount is not an id',
      },
      {
        id: 'k-staff',
        joinTable: 'staff',
        left: 'payments.approved_by',
        right: 'staff.id',
        note: 'one approver per payment',
      },
      {
        id: 'k-staff-payment',
        joinTable: 'staff',
        left: 'payments.id',
        right: 'staff.id',
        note: 'payment number is not a person',
      },
      {
        id: 'k-staff-amount',
        joinTable: 'staff',
        left: 'payments.amount_rub',
        right: 'staff.id',
        note: 'amount is not a person',
      },
    ],
    filters: [
      {
        id: 'f-risk',
        table: 'vendors',
        column: 'risk',
        op: '=',
        value: 'высокий',
        note: 'high risk vendor',
      },
      {
        id: 'f-amount',
        table: 'payments',
        column: 'amount_rub',
        op: '>',
        value: 70000,
        note: 'above 70 000',
      },
      {
        id: 'f-low',
        table: 'vendors',
        column: 'risk',
        op: '=',
        value: 'низкий',
        note: 'low risk only',
      },
      {
        id: 'f-wide',
        table: 'payments',
        column: 'amount_rub',
        op: '>',
        value: 60000,
        note: 'too wide',
      },
    ],
    maxJoins: 2,
    maxFilters: 2,
    target: [3, 4, 5, 11],
    requiredColumns: ['vendors.name', 'staff.name'],
    requiredValues: {
      'vendors.name': ['Быстрый подряд'],
      'staff.name': ['Глеб Орлов'],
    },
    hint: 'Two direct joins: vendor for risk, approver for the name.',
  },
  {
    id: 7,
    chapter: 2,
    title: 'BIKE',
    caseLabel: 'CASE 07',
    goal: 'Three handed-over scans on the bike courier route.',
    shortGoal: 'Bike + handed over',
    seconds: 60,
    fromTable: 'shipments',
    tables: [shipments, couriers, scans],
    joinTables: ['couriers', 'scans'],
    keys: [
      {
        id: 'k-courier',
        joinTable: 'couriers',
        left: 'shipments.courier_id',
        right: 'couriers.id',
        note: 'one courier per shipment',
      },
      {
        id: 'k-courier-id',
        joinTable: 'couriers',
        left: 'shipments.id',
        right: 'couriers.id',
        note: 'shipment number is not a courier',
      },
      {
        id: 'k-courier-order',
        joinTable: 'couriers',
        left: 'shipments.order_id',
        right: 'couriers.id',
        note: 'order number is not a courier',
      },
      {
        id: 'k-scan',
        joinTable: 'scans',
        left: 'shipments.id',
        right: 'scans.shipment_id',
        note: 'one scan per shipment',
      },
      {
        id: 'k-scan-courier',
        joinTable: 'scans',
        left: 'shipments.courier_id',
        right: 'scans.courier_id',
        note: 'courier appears in many scans',
      },
      {
        id: 'k-scan-id',
        joinTable: 'scans',
        left: 'shipments.order_id',
        right: 'scans.id',
        note: 'order number is not a scan',
      },
    ],
    filters: [
      {
        id: 'f-action',
        table: 'scans',
        column: 'action',
        op: '=',
        value: 'выдано',
        note: 'handed over',
      },
      {
        id: 'f-transport',
        table: 'couriers',
        column: 'transport',
        op: '=',
        value: 'велосипед',
        note: 'bike courier',
      },
      {
        id: 'f-transit',
        table: 'scans',
        column: 'action',
        op: '=',
        value: 'в пути',
        note: 'still moving',
      },
      {
        id: 'f-walk',
        table: 'couriers',
        column: 'transport',
        op: '=',
        value: 'пешком',
        note: 'walking courier',
      },
    ],
    maxJoins: 2,
    maxFilters: 2,
    target: [1, 3, 8],
    requiredColumns: ['couriers.name', 'scans.action'],
    requiredValues: {
      'couriers.name': ['Аскольд Гринёв'],
      'scans.action': ['выдано'],
    },
    hint: 'Join courier and scan. Scan by shipment; scan by courier splits rows.',
  },
  {
    id: 8,
    chapter: 2,
    title: 'ECHO',
    caseLabel: 'CASE 08',
    goal: 'Three handed-over scans from the bike courier.',
    shortGoal: 'Scan, shipment, courier',
    seconds: 60,
    fromTable: 'scans',
    tables: [scans, shipments, couriers],
    joinTables: ['shipments', 'couriers'],
    keys: [
      {
        id: 'k-shipment',
        joinTable: 'shipments',
        left: 'scans.shipment_id',
        right: 'shipments.id',
        note: 'one shipment per scan',
      },
      {
        id: 'k-shipment-courier',
        joinTable: 'shipments',
        left: 'scans.courier_id',
        right: 'shipments.courier_id',
        note: 'courier appears on many shipments',
      },
      {
        id: 'k-shipment-id',
        joinTable: 'shipments',
        left: 'scans.id',
        right: 'shipments.id',
        note: 'scan number is not a shipment',
      },
      {
        id: 'k-scan-courier',
        joinTable: 'couriers',
        left: 'scans.courier_id',
        right: 'couriers.id',
        note: 'one courier per scan',
      },
      {
        id: 'k-scan-id-courier',
        joinTable: 'couriers',
        left: 'scans.id',
        right: 'couriers.id',
        note: 'scan number is not a courier',
      },
      {
        id: 'k-scan-shipment-courier',
        joinTable: 'couriers',
        left: 'scans.shipment_id',
        right: 'couriers.id',
        note: 'shipment number is not a courier',
      },
    ],
    filters: [
      {
        id: 'f-action',
        table: 'scans',
        column: 'action',
        op: '=',
        value: 'выдано',
        note: 'handed over',
      },
      {
        id: 'f-transport',
        table: 'couriers',
        column: 'transport',
        op: '=',
        value: 'велосипед',
        note: 'bike courier',
      },
      {
        id: 'f-delivered',
        table: 'shipments',
        column: 'status',
        op: '=',
        value: 'доставлен',
        note: 'delivered only',
      },
      {
        id: 'f-transit',
        table: 'scans',
        column: 'action',
        op: '=',
        value: 'в пути',
        note: 'still moving',
      },
    ],
    maxJoins: 2,
    maxFilters: 2,
    target: [1, 2, 5],
    requiredColumns: ['shipments.status', 'couriers.name'],
    requiredValues: {
      'shipments.status': ['доставлен'],
      'couriers.name': ['Аскольд Гринёв'],
    },
    hint: 'From scans, join shipment and courier directly. Two filters close it.',
  },
  {
    id: 9,
    chapter: 3,
    title: 'URAL',
    caseLabel: 'CASE 09',
    goal: 'Two delivered orders routed through the Ural zone.',
    shortGoal: 'Delivered + Ural',
    seconds: 75,
    fromTable: 'orders',
    tables: [orders, couriers, zones],
    joinTables: ['couriers', 'zones'],
    keys: [
      {
        id: 'k-courier',
        joinTable: 'couriers',
        left: 'orders.courier_id',
        right: 'couriers.id',
        note: 'one courier per order',
      },
      {
        id: 'k-courier-customer',
        joinTable: 'couriers',
        left: 'orders.customer_id',
        right: 'couriers.id',
        note: 'customer is not a courier',
      },
      {
        id: 'k-courier-order',
        joinTable: 'couriers',
        left: 'orders.id',
        right: 'couriers.id',
        note: 'order number is not a courier',
      },
      {
        id: 'k-zone',
        joinTable: 'zones',
        left: 'couriers.zone',
        right: 'zones.name',
        note: 'zone lives on the courier table',
      },
      {
        id: 'k-zone-id',
        joinTable: 'zones',
        left: 'couriers.id',
        right: 'zones.id',
        note: 'courier id is not a zone',
      },
      {
        id: 'k-zone-order',
        joinTable: 'zones',
        left: 'orders.id',
        right: 'zones.id',
        note: 'order number is not a zone',
      },
    ],
    filters: [
      {
        id: 'f-region',
        table: 'zones',
        column: 'region',
        op: '=',
        value: 'Урал',
        note: 'Ural region',
      },
      {
        id: 'f-delivered',
        table: 'orders',
        column: 'status',
        op: '=',
        value: 'доставлен',
        note: 'delivered only',
      },
      {
        id: 'f-volga',
        table: 'zones',
        column: 'region',
        op: '=',
        value: 'Волга',
        note: 'Volga region',
      },
      {
        id: 'f-cancelled',
        table: 'orders',
        column: 'status',
        op: '=',
        value: 'отменён',
        note: 'cancelled only',
      },
    ],
    maxJoins: 2,
    maxFilters: 2,
    target: [5, 7],
    requiredColumns: ['zones.region', 'couriers.name'],
    requiredValues: {
      'zones.region': ['Урал'],
      'couriers.name': ['Пётр Соколов'],
    },
    hint: 'Courier first, then zone. The zone key reads couriers.zone.',
  },
  {
    id: 10,
    chapter: 3,
    title: 'TIER',
    caseLabel: 'CASE 10',
    goal: 'High-risk payments over 70 000 on tier C contracts.',
    shortGoal: 'Risk + tier C + amount',
    seconds: 75,
    fromTable: 'payments',
    tables: [payments, vendors, contracts],
    joinTables: ['vendors', 'contracts'],
    keys: [
      {
        id: 'k-vendor',
        joinTable: 'vendors',
        left: 'payments.vendor_id',
        right: 'vendors.id',
        note: 'one vendor per payment',
      },
      {
        id: 'k-vendor-payment',
        joinTable: 'vendors',
        left: 'payments.id',
        right: 'vendors.id',
        note: 'payment number is not a vendor',
      },
      {
        id: 'k-vendor-amount',
        joinTable: 'vendors',
        left: 'payments.amount_rub',
        right: 'vendors.id',
        note: 'amount is not an id',
      },
      {
        id: 'k-contract',
        joinTable: 'contracts',
        left: 'vendors.id',
        right: 'contracts.vendor_id',
        note: 'contract hangs off the vendor',
      },
      {
        id: 'k-contract-payment',
        joinTable: 'contracts',
        left: 'payments.vendor_id',
        right: 'contracts.vendor_id',
        note: 'skips the vendor name',
      },
      {
        id: 'k-contract-id',
        joinTable: 'contracts',
        left: 'payments.id',
        right: 'contracts.id',
        note: 'payment number is not a contract',
      },
    ],
    filters: [
      {
        id: 'f-risk',
        table: 'vendors',
        column: 'risk',
        op: '=',
        value: 'высокий',
        note: 'high risk vendor',
      },
      {
        id: 'f-tier',
        table: 'contracts',
        column: 'tier',
        op: '=',
        value: 'C',
        note: 'tier C contract',
      },
      {
        id: 'f-amount',
        table: 'payments',
        column: 'amount_rub',
        op: '>',
        value: 70000,
        note: 'above 70 000',
      },
      {
        id: 'f-tier-a',
        table: 'contracts',
        column: 'tier',
        op: '=',
        value: 'A',
        note: 'tier A contract',
      },
    ],
    maxJoins: 2,
    maxFilters: 3,
    target: [3, 4, 5, 11],
    requiredColumns: ['vendors.name', 'contracts.tier'],
    requiredValues: {
      'vendors.name': ['Быстрый подряд'],
      'contracts.tier': ['C'],
    },
    hint: 'Vendor first, contract second. The contract key reads vendors.id.',
  },
  {
    id: 11,
    chapter: 3,
    title: 'RELAY',
    caseLabel: 'CASE 11',
    goal: 'Four fast Volga scans handed over to a courier.',
    shortGoal: 'Scan + zone + speed',
    seconds: 75,
    fromTable: 'scans',
    tables: [scans, shipments, couriers, zones],
    joinTables: ['shipments', 'couriers', 'zones'],
    keys: [
      {
        id: 'k-shipment',
        joinTable: 'shipments',
        left: 'scans.shipment_id',
        right: 'shipments.id',
        note: 'one shipment per scan',
      },
      {
        id: 'k-shipment-courier',
        joinTable: 'shipments',
        left: 'scans.courier_id',
        right: 'shipments.courier_id',
        note: 'courier appears on many shipments',
      },
      {
        id: 'k-shipment-id',
        joinTable: 'shipments',
        left: 'scans.id',
        right: 'shipments.id',
        note: 'scan number is not a shipment',
      },
      {
        id: 'k-scan-courier',
        joinTable: 'couriers',
        left: 'scans.courier_id',
        right: 'couriers.id',
        note: 'one courier per scan',
      },
      {
        id: 'k-scan-id-courier',
        joinTable: 'couriers',
        left: 'scans.id',
        right: 'couriers.id',
        note: 'scan number is not a courier',
      },
      {
        id: 'k-scan-shipment-courier',
        joinTable: 'couriers',
        left: 'scans.shipment_id',
        right: 'couriers.id',
        note: 'shipment number is not a courier',
      },
      {
        id: 'k-zone',
        joinTable: 'zones',
        left: 'couriers.zone',
        right: 'zones.name',
        note: 'zone lives on the courier table',
      },
      {
        id: 'k-zone-id',
        joinTable: 'zones',
        left: 'couriers.id',
        right: 'zones.id',
        note: 'courier id is not a zone',
      },
      {
        id: 'k-zone-scan',
        joinTable: 'zones',
        left: 'scans.id',
        right: 'zones.id',
        note: 'scan number is not a zone',
      },
    ],
    filters: [
      {
        id: 'f-action',
        table: 'scans',
        column: 'action',
        op: '=',
        value: 'выдано',
        note: 'handed over',
      },
      {
        id: 'f-duration',
        table: 'shipments',
        column: 'duration_min',
        op: '<',
        value: 100,
        note: 'fast shipments only',
      },
      {
        id: 'f-region',
        table: 'zones',
        column: 'region',
        op: '=',
        value: 'Волга',
        note: 'Volga region',
      },
      {
        id: 'f-ural',
        table: 'zones',
        column: 'region',
        op: '=',
        value: 'Урал',
        note: 'Ural region',
      },
    ],
    maxJoins: 3,
    maxFilters: 3,
    target: [1, 2, 5, 6],
    requiredColumns: ['shipments.duration_min', 'zones.region', 'couriers.name'],
    requiredValues: {
      'shipments.duration_min': ['55', '6', '50'],
      'zones.region': ['Волга'],
      'couriers.name': ['Аскольд Гринёв', 'Лейла Мустафина'],
    },
    hint: 'Shipment, courier, zone. The zone key reads couriers.zone.',
  },
  {
    id: 12,
    chapter: 3,
    title: 'BOSS',
    caseLabel: 'BOSS',
    goal: 'Four high-risk tier C payments over 70 000 with the approver named.',
    shortGoal: 'All three twists',
    seconds: 90,
    fromTable: 'payments',
    tables: [payments, vendors, contracts, staff],
    joinTables: ['vendors', 'contracts', 'staff'],
    keys: [
      {
        id: 'k-vendor',
        joinTable: 'vendors',
        left: 'payments.vendor_id',
        right: 'vendors.id',
        note: 'one vendor per payment',
      },
      {
        id: 'k-vendor-payment',
        joinTable: 'vendors',
        left: 'payments.id',
        right: 'vendors.id',
        note: 'payment number is not a vendor',
      },
      {
        id: 'k-vendor-amount',
        joinTable: 'vendors',
        left: 'payments.amount_rub',
        right: 'vendors.id',
        note: 'amount is not an id',
      },
      {
        id: 'k-contract',
        joinTable: 'contracts',
        left: 'vendors.id',
        right: 'contracts.vendor_id',
        note: 'contract hangs off the vendor',
      },
      {
        id: 'k-contract-payment',
        joinTable: 'contracts',
        left: 'payments.vendor_id',
        right: 'contracts.vendor_id',
        note: 'skips the vendor name',
      },
      {
        id: 'k-contract-id',
        joinTable: 'contracts',
        left: 'payments.id',
        right: 'contracts.id',
        note: 'payment number is not a contract',
      },
      {
        id: 'k-staff',
        joinTable: 'staff',
        left: 'payments.approved_by',
        right: 'staff.id',
        note: 'one approver per payment',
      },
      {
        id: 'k-staff-payment',
        joinTable: 'staff',
        left: 'payments.id',
        right: 'staff.id',
        note: 'payment number is not a person',
      },
      {
        id: 'k-staff-amount',
        joinTable: 'staff',
        left: 'payments.amount_rub',
        right: 'staff.id',
        note: 'amount is not a person',
      },
    ],
    filters: [
      {
        id: 'f-risk',
        table: 'vendors',
        column: 'risk',
        op: '=',
        value: 'высокий',
        note: 'high risk vendor',
      },
      {
        id: 'f-tier',
        table: 'contracts',
        column: 'tier',
        op: '=',
        value: 'C',
        note: 'tier C contract',
      },
      {
        id: 'f-amount',
        table: 'payments',
        column: 'amount_rub',
        op: '>',
        value: 70000,
        note: 'above 70 000',
      },
      {
        id: 'f-low',
        table: 'vendors',
        column: 'risk',
        op: '=',
        value: 'низкий',
        note: 'low risk only',
      },
    ],
    maxJoins: 3,
    maxFilters: 3,
    target: [3, 4, 5, 11],
    requiredColumns: ['vendors.name', 'contracts.tier', 'staff.name'],
    requiredValues: {
      'vendors.name': ['Быстрый подряд'],
      'contracts.tier': ['C'],
      'staff.name': ['Глеб Орлов'],
    },
    hint: 'Chain vendor, contract, approver. Three filters finish the case.',
  },
)

export const TOTAL_LEVELS = LEVELS.length
export const MAX_STARS = TOTAL_LEVELS * 3

export function levelById(id: number): QueryLevel | undefined {
  return LEVELS.find((level) => level.id === id)
}

export function isBossLevel(level: QueryLevel): boolean {
  return level.id === TOTAL_LEVELS
}

export function chapterTwist(chapter: ChapterId): QueryTwist {
  return CHAPTERS.find((entry) => entry.id === chapter)?.twist ?? 'fanout'
}

/* --------------------------------------------------------------- pipeline */

function tableById(level: QueryLevel, id: string): QueryTable | null {
  return level.tables.find((table) => table.id === id) ?? null
}

function keyById(level: QueryLevel, id: string): JoinKey | null {
  return level.keys.find((key) => key.id === id) ?? null
}

function filterById(level: QueryLevel, id: string): QueryFilter | null {
  return level.filters.find((filter) => filter.id === id) ?? null
}

function tableCard(table: QueryTable): DockCard {
  return {
    kind: 'table',
    id: table.id,
    title: table.label,
    sub: `${table.rows.length} rows`,
    tone: table.id,
  }
}

function keyCard(key: JoinKey): DockCard {
  return {
    kind: 'key',
    id: key.id,
    title: key.left,
    sub: `= ${key.right}`,
    tone: 'key',
  }
}

function filterCard(filter: QueryFilter): DockCard {
  return {
    kind: 'filter',
    id: filter.id,
    title: `${filter.table}.${filter.column}`,
    sub: `${filter.op} ${filter.value}`,
    tone: 'filter',
  }
}

export function nextSlot(level: QueryLevel, pipeline: Pipeline): SlotView {
  for (let index = 0; index < level.maxJoins; index += 1) {
    const join = pipeline.joins[index]
    if (!join) {
      const used = new Set(pipeline.joins.map((step) => step.table))
      const cards = level.joinTables
        .map((id) => tableById(level, id))
        .filter((table): table is QueryTable => table !== null && !used.has(table.id))
        .map(tableCard)
      return {
        stage: 'join-table',
        joinIndex: index,
        filterIndex: -1,
        title: 'JOIN · pick a table',
        hint: 'Each join adds one table to the pipeline.',
        cards,
      }
    }
    if (!join.keyId) {
      const used = new Set(pipeline.joins.map((step) => step.keyId))
      const cards = level.keys
        .filter((key) => key.joinTable === join.table && !used.has(key.id))
        .map(keyCard)
      return {
        stage: 'join-key',
        joinIndex: index,
        filterIndex: -1,
        title: 'JOIN · pick the key',
        hint: 'Match one column to one column. Unique keys stay one row.',
        cards,
      }
    }
  }

  if (pipeline.filters.length < level.maxFilters) {
    const used = new Set(pipeline.filters)
    const cards = level.filters.filter((filter) => !used.has(filter.id)).map(filterCard)
    return {
      stage: 'filter',
      joinIndex: -1,
      filterIndex: pipeline.filters.length,
      title: 'WHERE · pick a filter',
      hint: 'A filter removes the anomaly — if it is the right one.',
      cards,
    }
  }

  return {
    stage: 'ready',
    joinIndex: -1,
    filterIndex: -1,
    title: 'Pipeline ready',
    hint: 'Run the query and watch the tray.',
    cards: [],
  }
}

export function placeCard(
  level: QueryLevel,
  pipeline: Pipeline,
  kind: DockCardKind,
  id: string,
): Pipeline | null {
  const slot = nextSlot(level, pipeline)
  if (!slot.cards.some((card) => card.kind === kind && card.id === id)) return null

  if (slot.stage === 'join-table' && kind === 'table') {
    return {
      joins: [...pipeline.joins, { table: id, keyId: '' }],
      filters: [...pipeline.filters],
    }
  }
  if (slot.stage === 'join-key' && kind === 'key') {
    const key = keyById(level, id)
    if (!key) return null
    const joins = pipeline.joins.map((join, index) =>
      index === slot.joinIndex ? { ...join, keyId: id } : join,
    )
    return { joins, filters: [...pipeline.filters] }
  }
  if (slot.stage === 'filter' && kind === 'filter') {
    return {
      joins: pipeline.joins.map((join) => ({ ...join })),
      filters: [...pipeline.filters, id],
    }
  }
  return null
}

export function removeJoin(level: QueryLevel, pipeline: Pipeline, index: number): Pipeline {
  const removed = pipeline.joins[index]
  if (!removed) return pipeline
  const joins = pipeline.joins
    .filter((_, position) => position !== index)
    .map((join) => ({ ...join }))
  const filters = pipeline.filters.filter((id) => {
    const filter = filterById(level, id)
    return filter ? filter.table !== removed.table : true
  })
  return { joins, filters }
}

export function removeFilter(pipeline: Pipeline, id: string): Pipeline {
  return {
    joins: pipeline.joins.map((join) => ({ ...join })),
    filters: pipeline.filters.filter((filter) => filter !== id),
  }
}

export function clearJoinKey(pipeline: Pipeline, index: number): Pipeline {
  return {
    joins: pipeline.joins.map((join, position) =>
      position === index ? { ...join, keyId: '' } : { ...join },
    ),
    filters: [...pipeline.filters],
  }
}

export function undoStep(level: QueryLevel, pipeline: Pipeline): Pipeline {
  if (pipeline.filters.length > 0) {
    return removeFilter(pipeline, pipeline.filters[pipeline.filters.length - 1])
  }
  if (pipeline.joins.length > 0) {
    return removeJoin(level, pipeline, pipeline.joins.length - 1)
  }
  return emptyPipeline()
}

/* --------------------------------------------------------------- evaluate */

function prefixRow(table: QueryTable, row: TableRow, fallback: number): InternalRow {
  const cells: Record<string, CellValue> = {}
  for (const [column, value] of Object.entries(row)) {
    cells[`${table.id}.${column}`] = value
  }
  const rawId = Number(row.id)
  return { baseId: Number.isFinite(rawId) ? rawId : fallback, cells }
}

function columnsForJoin(key: JoinKey, joinTable: string): { left: string; right: string } {
  const leftIsJoin = key.left.startsWith(`${joinTable}.`)
  const rightIsJoin = key.right.startsWith(`${joinTable}.`)
  if (leftIsJoin && !rightIsJoin) return { left: key.right, right: key.left }
  return { left: key.left, right: key.right }
}

function matchesFilter(row: InternalRow, filter: QueryFilter): boolean {
  const value = row.cells[`${filter.table}.${filter.column}`]
  if (value === undefined || value === null || value === '') return false
  if (filter.op === '=') return String(value) === String(filter.value)
  const numeric = Number(value)
  const bound = Number(filter.value)
  if (!Number.isFinite(numeric) || !Number.isFinite(bound)) return false
  return filter.op === '>' ? numeric > bound : numeric < bound
}

export function formatCell(value: CellValue): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  }
  return String(value)
}

export function evaluateQuery(level: QueryLevel, pipeline: Pipeline): QueryVerdict {
  const base = tableById(level, level.fromTable)
  if (!base) {
    return {
      ok: false,
      code: 'empty',
      reason: 'No table selected.',
      rows: [],
      flows: [],
      uniqueIds: [],
      missingIds: [],
      extraIds: [],
      duplicates: 0,
      hiddenColumns: [],
      filteredOut: 0,
    }
  }

  let rows: InternalRow[] = base.rows.map((row, index) =>
    prefixRow(base, row, index + 1),
  )
  const sourceCount = rows.length

  for (const joinStep of pipeline.joins) {
    if (!joinStep.table || !joinStep.keyId) continue
    const joinTable = tableById(level, joinStep.table)
    const key = keyById(level, joinStep.keyId)
    if (!joinTable || !key) continue
    const columns = columnsForJoin(key, joinTable.id)
    const rightRows = joinTable.rows.map((row, index) =>
      prefixRow(joinTable, row, index + 1),
    )
    const joined: InternalRow[] = []
    for (const row of rows) {
      const leftValue = row.cells[columns.left]
      if (leftValue === undefined || leftValue === null) continue
      for (const right of rightRows) {
        const rightValue = right.cells[columns.right]
        if (rightValue === undefined || rightValue === null) continue
        if (String(leftValue) !== String(rightValue)) continue
        joined.push({ baseId: row.baseId, cells: { ...row.cells, ...right.cells } })
      }
    }
    rows = joined
  }

  const afterJoinCounts = new Map<number, number>()
  for (const row of rows) {
    afterJoinCounts.set(row.baseId, (afterJoinCounts.get(row.baseId) ?? 0) + 1)
  }

  const seenFilters = new Set<string>()
  for (const filterId of pipeline.filters) {
    if (seenFilters.has(filterId)) continue
    seenFilters.add(filterId)
    const filter = filterById(level, filterId)
    if (!filter) continue
    rows = rows.filter((row) => matchesFilter(row, filter))
  }

  const counts = new Map<number, number>()
  for (const row of rows) {
    counts.set(row.baseId, (counts.get(row.baseId) ?? 0) + 1)
  }

  const duplicates = rows.length - counts.size
  const uniqueIds = [...counts.keys()].sort((a, b) => a - b)
  const targetSet = new Set(level.target)
  const missingIds = level.target.filter((id) => !counts.has(id))
  const extraIds = uniqueIds.filter((id) => !targetSet.has(id))

  const hiddenColumns = level.requiredColumns.filter((column) => {
    if (rows.length === 0) return false
    return rows.some((row) => {
      const value = row.cells[column]
      return value === undefined || value === null || value === ''
    })
  })

  const badValues: string[] = []
  for (const column of level.requiredColumns) {
    const allowed = level.requiredValues[column]
    if (!allowed || rows.length === 0) continue
    const mismatch = rows.some((row) => {
      const value = row.cells[column]
      if (value === undefined || value === null) return false
      return !allowed.includes(String(value))
    })
    if (mismatch) badValues.push(column)
  }

  const evidenceRows: EvidenceRow[] = rows.map((row, index) => ({
    index,
    baseId: row.baseId,
    values: level.requiredColumns.map((column) => {
      const value = row.cells[column]
      return value === undefined || value === null || value === ''
        ? null
        : formatCell(value)
    }),
    duplicate: (counts.get(row.baseId) ?? 0) > 1,
  }))

  const flows: BaseFlow[] = base.rows.map((row, index) => {
    const rawId = Number(row.id)
    const baseId = Number.isFinite(rawId) ? rawId : index + 1
    return {
      baseId,
      afterJoin: afterJoinCounts.get(baseId) ?? 0,
      final: counts.get(baseId) ?? 0,
    }
  })

  let code: QueryVerdictCode = 'ok'
  if (rows.length === 0) code = 'empty'
  else if (duplicates > 0) code = 'duplicates'
  else if (hiddenColumns.length > 0) code = 'hidden'
  else if (missingIds.length > 0) code = 'missing'
  else if (extraIds.length > 0) code = 'extra'
  else if (badValues.length > 0) code = 'values'

  const ok =
    rows.length === level.target.length &&
    missingIds.length === 0 &&
    extraIds.length === 0 &&
    duplicates === 0 &&
    hiddenColumns.length === 0 &&
    badValues.length === 0

  const reason = ok
    ? 'Evidence set secured.'
    : code === 'empty'
      ? 'No rows reached the tray.'
      : code === 'hidden'
        ? 'Names are hidden — a join is missing.'
        : code === 'duplicates'
          ? 'The key matched many rows — evidence split into copies.'
          : code === 'missing'
            ? 'Rows never arrived — the join key dropped them.'
            : code === 'extra'
              ? 'Extra rows in the tray — the filter is too wide.'
              : 'Wrong table joined — the names do not match.'

  return {
    ok,
    code: ok ? 'ok' : code,
    reason,
    rows: evidenceRows,
    flows,
    uniqueIds,
    missingIds,
    extraIds,
    duplicates,
    hiddenColumns,
    filteredOut: Math.max(0, sourceCount - counts.size),
  }
}

/* ------------------------------------------------------------------ score */

export function scoreLevel(input: { timeLeftMs: number; attempts: number }): number {
  const time = Math.max(0, Math.round(input.timeLeftMs / 1000)) * 4
  const clean = input.attempts <= 1 ? 150 : 0
  const penalty = Math.max(0, input.attempts - 1) * 40
  return Math.max(0, 300 + time + clean - penalty)
}

export function starsFor(score: number): number {
  if (score >= 600) return 3
  if (score >= 480) return 2
  return 1
}

export function findTable(level: QueryLevel, id: string): QueryTable | null {
  return tableById(level, id)
}

export function findKey(level: QueryLevel, id: string): JoinKey | null {
  return keyById(level, id)
}

export function findFilter(level: QueryLevel, id: string): QueryFilter | null {
  return filterById(level, id)
}

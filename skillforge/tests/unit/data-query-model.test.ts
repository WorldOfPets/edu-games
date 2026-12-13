import { describe, expect, it } from 'vitest'
import {
  CHAPTERS,
  LEVELS,
  MAX_STARS,
  TOTAL_LEVELS,
  chapterTwist,
  emptyPipeline,
  evaluateQuery,
  formatCell,
  isBossLevel,
  nextSlot,
  placeCard,
  removeJoin,
  scoreLevel,
  starsFor,
  undoStep,
} from '../../src/arcade/data-query-model'
import type { Pipeline } from '../../src/arcade/data-query-model'

function build(levelIndex: number, steps: { kind: 'table' | 'key' | 'filter'; id: string }[]) {
  const level = LEVELS[levelIndex]
  let pipeline: Pipeline = emptyPipeline()
  for (const step of steps) {
    const next = placeCard(level, pipeline, step.kind, step.id)
    expect(next).not.toBeNull()
    pipeline = next as Pipeline
  }
  return { level, pipeline }
}

describe('query board pipeline', () => {
  it('walks a level from join table to key to both filters', () => {
    const level = LEVELS[0]
    let pipeline = emptyPipeline()

    expect(nextSlot(level, pipeline).stage).toBe('join-table')
    pipeline = placeCard(level, pipeline, 'table', 'couriers') as Pipeline
    expect(nextSlot(level, pipeline).stage).toBe('join-key')
    pipeline = placeCard(level, pipeline, 'key', 'k-courier') as Pipeline
    expect(nextSlot(level, pipeline).stage).toBe('filter')
    pipeline = placeCard(level, pipeline, 'filter', 'f-zone') as Pipeline
    expect(nextSlot(level, pipeline).stage).toBe('filter')
    pipeline = placeCard(level, pipeline, 'filter', 'f-delivered') as Pipeline
    expect(nextSlot(level, pipeline).stage).toBe('ready')
  })

  it('rejects a card that does not belong to the active slot', () => {
    const level = LEVELS[0]
    const pipeline = emptyPipeline()
    expect(placeCard(level, pipeline, 'key', 'k-courier')).toBeNull()
    expect(placeCard(level, pipeline, 'filter', 'f-zone')).toBeNull()
    expect(placeCard(level, pipeline, 'table', 'orders')).toBeNull()
  })

  it('drops filters that reference a removed join', () => {
    const { level, pipeline } = build(0, [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-zone' },
      { kind: 'filter', id: 'f-delivered' },
    ])
    const next = removeJoin(level, pipeline, 0)
    expect(next.joins).toEqual([])
    expect(next.filters).toEqual(['f-delivered'])
  })

  it('undoes filters before joins', () => {
    const { level, pipeline } = build(0, [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-zone' },
    ])
    expect(undoStep(level, pipeline).filters).toEqual([])
    expect(undoStep(level, undoStep(level, pipeline)).joins).toHaveLength(0)
  })
})

describe('level 1 — missing join hides evidence', () => {
  const level = LEVELS[0]

  it('solves the case with the courier key and two filters', () => {
    const { pipeline } = build(0, [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-zone' },
      { kind: 'filter', id: 'f-delivered' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(true)
    expect(verdict.rows.map((row) => row.baseId)).toEqual([1, 2, 6, 9])
    expect(verdict.rows[0].values).toEqual(['Аскольд Гринёв', 'Казань'])
    expect(verdict.duplicates).toBe(0)
  })

  it('reports hidden names when the join never runs', () => {
    const verdict = evaluateQuery(level, emptyPipeline())
    expect(verdict.ok).toBe(false)
    expect(verdict.code).toBe('hidden')
    expect(verdict.hiddenColumns).toContain('couriers.name')
  })

  it('loses evidence when the key matches the wrong column', () => {
    const { pipeline } = build(0, [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-customer' },
      { kind: 'filter', id: 'f-zone' },
      { kind: 'filter', id: 'f-delivered' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(false)
    expect(verdict.code).toBe('missing')
    expect(verdict.missingIds).toEqual([2, 9])
  })

  it('keeps extra rows when the status filter is missing', () => {
    const { pipeline } = build(0, [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-zone' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(false)
    expect(verdict.code).toBe('extra')
    expect(verdict.extraIds).toEqual([10])
  })
})

describe('level 2 — a non-unique key duplicates rows', () => {
  const level = LEVELS[1]

  it('solves the duplicate order with the courier table', () => {
    const { pipeline } = build(1, [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-order' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(true)
    expect(verdict.rows.map((row) => row.baseId)).toEqual([3, 4])
    expect(verdict.rows.every((row) => row.values[0] === 'Аскольд Гринёв')).toBe(true)
  })

  it('splits shipments when scans are joined by courier instead of shipment', () => {
    const { pipeline } = build(1, [
      { kind: 'table', id: 'scans' },
      { kind: 'key', id: 'k-scan-courier' },
      { kind: 'filter', id: 'f-order' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.code).toBe('duplicates')
    expect(verdict.duplicates).toBe(6)
    expect(verdict.rows.filter((row) => row.baseId === 3)).toHaveLength(4)
  })

  it('hides the courier name when scans join on shipment id', () => {
    const { pipeline } = build(1, [
      { kind: 'table', id: 'scans' },
      { kind: 'key', id: 'k-scan' },
      { kind: 'filter', id: 'f-order' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.code).toBe('hidden')
    expect(verdict.hiddenColumns).toContain('couriers.name')
  })

  it('lets extra rows through when the status filter is too wide', () => {
    const { pipeline } = build(1, [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-status' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.code).toBe('extra')
    expect(verdict.extraIds).toContain(1)
    expect(verdict.extraIds).toContain(14)
  })
})

describe('level 3 — one join, two filters', () => {
  const level = LEVELS[2]

  it('solves the high-risk payment set', () => {
    const { pipeline } = build(2, [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-amount' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(true)
    expect(verdict.rows.map((row) => row.baseId)).toEqual([3, 4, 5, 11])
    expect(verdict.rows[0].values).toEqual(['Быстрый подряд'])
  })

  it('hides vendor names when the join never runs', () => {
    const verdict = evaluateQuery(level, emptyPipeline())
    expect(verdict.code).toBe('hidden')
    expect(verdict.hiddenColumns).toContain('vendors.name')
  })

  it('keeps high-risk rows when the amount filter is too wide', () => {
    const { pipeline } = build(2, [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-wide' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.code).toBe('extra')
    expect(verdict.extraIds).toEqual([6, 7, 8, 12])
  })

  it('rejects a payment id as a vendor key', () => {
    const { pipeline } = build(2, [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor-payment' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-amount' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(false)
  })
})

type Step = { kind: 'table' | 'key' | 'filter'; id: string }

const SOLUTIONS: Array<{ level: number; steps: Step[]; target: number[] }> = [
  {
    level: 1,
    steps: [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-zone' },
      { kind: 'filter', id: 'f-delivered' },
    ],
    target: [1, 2, 6, 9],
  },
  {
    level: 2,
    steps: [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-order' },
    ],
    target: [3, 4],
  },
  {
    level: 3,
    steps: [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-amount' },
    ],
    target: [3, 4, 5, 11],
  },
  {
    level: 4,
    steps: [
      { kind: 'table', id: 'shipments' },
      { kind: 'key', id: 'k-shipment' },
      { kind: 'filter', id: 'f-action' },
      { kind: 'filter', id: 'f-duration' },
    ],
    target: [4, 11, 12],
  },
  {
    level: 5,
    steps: [
      { kind: 'table', id: 'customers' },
      { kind: 'key', id: 'k-customer' },
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'filter', id: 'f-tier' },
      { kind: 'filter', id: 'f-delivered' },
    ],
    target: [1, 3, 5, 6, 8],
  },
  {
    level: 6,
    steps: [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'table', id: 'staff' },
      { kind: 'key', id: 'k-staff' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-amount' },
    ],
    target: [3, 4, 5, 11],
  },
  {
    level: 7,
    steps: [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'table', id: 'scans' },
      { kind: 'key', id: 'k-scan' },
      { kind: 'filter', id: 'f-action' },
      { kind: 'filter', id: 'f-transport' },
    ],
    target: [1, 3, 8],
  },
  {
    level: 8,
    steps: [
      { kind: 'table', id: 'shipments' },
      { kind: 'key', id: 'k-shipment' },
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-scan-courier' },
      { kind: 'filter', id: 'f-action' },
      { kind: 'filter', id: 'f-transport' },
    ],
    target: [1, 2, 5],
  },
  {
    level: 9,
    steps: [
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-courier' },
      { kind: 'table', id: 'zones' },
      { kind: 'key', id: 'k-zone' },
      { kind: 'filter', id: 'f-region' },
      { kind: 'filter', id: 'f-delivered' },
    ],
    target: [5, 7],
  },
  {
    level: 10,
    steps: [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'table', id: 'contracts' },
      { kind: 'key', id: 'k-contract' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-tier' },
      { kind: 'filter', id: 'f-amount' },
    ],
    target: [3, 4, 5, 11],
  },
  {
    level: 11,
    steps: [
      { kind: 'table', id: 'shipments' },
      { kind: 'key', id: 'k-shipment' },
      { kind: 'table', id: 'couriers' },
      { kind: 'key', id: 'k-scan-courier' },
      { kind: 'table', id: 'zones' },
      { kind: 'key', id: 'k-zone' },
      { kind: 'filter', id: 'f-action' },
      { kind: 'filter', id: 'f-duration' },
      { kind: 'filter', id: 'f-region' },
    ],
    target: [1, 2, 5, 6],
  },
  {
    level: 12,
    steps: [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'table', id: 'contracts' },
      { kind: 'key', id: 'k-contract' },
      { kind: 'table', id: 'staff' },
      { kind: 'key', id: 'k-staff' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-tier' },
      { kind: 'filter', id: 'f-amount' },
    ],
    target: [3, 4, 5, 11],
  },
]

describe('campaign of 12 cases', () => {
  it('has three chapters of four, with the boss last', () => {
    expect(TOTAL_LEVELS).toBe(12)
    expect(MAX_STARS).toBe(36)
    expect(CHAPTERS.map((chapter) => chapter.id)).toEqual([1, 2, 3])
    expect(CHAPTERS.map((chapter) => chapter.twist)).toEqual(['fanout', 'coldkey', 'chain'])
    for (const chapter of CHAPTERS) {
      expect(LEVELS.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
      expect(chapterTwist(chapter.id)).toBe(chapter.twist)
    }
    expect(isBossLevel(LEVELS[11])).toBe(true)
    expect(LEVELS.filter(isBossLevel)).toHaveLength(1)
  })

  it('gives every level a 60–90 second clock and a boss rule', () => {
    for (const level of LEVELS) {
      expect(level.seconds).toBeGreaterThanOrEqual(60)
      expect(level.seconds).toBeLessThanOrEqual(90)
      expect(level.goal.split(/\s+/).length).toBeLessThanOrEqual(40)
      expect(level.filters.length).toBeLessThanOrEqual(4)
    }
  })

  for (const solution of SOLUTIONS) {
    it(`solves case ${solution.level} with the intended pipeline`, () => {
      const { level, pipeline } = build(solution.level - 1, solution.steps)
      expect(pipeline.joins).toHaveLength(level.maxJoins)
      expect(pipeline.filters).toHaveLength(level.maxFilters)
      const verdict = evaluateQuery(level, pipeline)
      expect(verdict.reason).toBe('Evidence set secured.')
      expect(verdict.rows.map((row) => row.baseId)).toEqual(solution.target)
      expect(verdict.duplicates).toBe(0)
      expect(verdict.hiddenColumns).toEqual([])
    })
  }

  it('keeps the chain twist dependent on a joined table', () => {
    const chain = LEVELS[8]
    const zonesKey = chain.keys.find((key) => key.id === 'k-zone')
    expect(zonesKey?.left.startsWith('couriers.')).toBe(true)
    const boss = LEVELS[11]
    expect(boss.maxJoins).toBe(3)
    expect(boss.maxFilters).toBe(3)
  })

  it('reports the hidden zone when the chain join is skipped', () => {
    const level = LEVELS[8]
    const pipeline: Pipeline = {
      joins: [{ table: 'couriers', keyId: 'k-courier' }],
      filters: [],
    }
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(false)
    expect(verdict.code).toBe('hidden')
    expect(verdict.hiddenColumns).toContain('zones.region')
  })
})

describe('score and helpers', () => {
  it('formats money with thin grouping spaces', () => {
    expect(formatCell(120000)).toBe('120 000')
    expect(formatCell('Казань')).toBe('Казань')
    expect(formatCell(null)).toBe('—')
  })

  it('rewards a fast, clean solve with three stars', () => {
    const score = scoreLevel({ timeLeftMs: 54_000, attempts: 1 })
    expect(score).toBe(666)
    expect(starsFor(score)).toBe(3)
  })

  it('drops stars after retries and time loss', () => {
    const score = scoreLevel({ timeLeftMs: 38_000, attempts: 3 })
    expect(score).toBe(300 + 152 - 80)
    expect(starsFor(score)).toBe(1)
    expect(starsFor(scoreLevel({ timeLeftMs: 5_000, attempts: 4 }))).toBe(1)
  })
})

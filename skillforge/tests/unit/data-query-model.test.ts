import { describe, expect, it } from 'vitest'
import {
  LEVELS,
  emptyPipeline,
  evaluateQuery,
  formatCell,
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

describe('level 3 — two joins and two filters', () => {
  const level = LEVELS[2]

  it('solves the high-risk payment set', () => {
    const { pipeline } = build(2, [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'table', id: 'staff' },
      { kind: 'key', id: 'k-staff' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-amount' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(true)
    expect(verdict.rows.map((row) => row.baseId)).toEqual([3, 4, 5, 11])
    expect(verdict.rows[0].values).toEqual(['Быстрый подряд', 'Глеб Орлов'])
  })

  it('rejects the payment id as a staff key', () => {
    const { pipeline } = build(2, [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'table', id: 'staff' },
      { kind: 'key', id: 'k-staff-payment' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-amount' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.ok).toBe(false)
    expect(verdict.rows.map((row) => row.baseId)).toEqual([3, 4, 5])
    expect(verdict.missingIds).toContain(11)
  })

  it('keeps vendor 4 when the amount filter is too wide', () => {
    const { pipeline } = build(2, [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'table', id: 'staff' },
      { kind: 'key', id: 'k-staff' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-wide' },
    ])
    const verdict = evaluateQuery(level, pipeline)
    expect(verdict.code).toBe('extra')
    expect(verdict.extraIds).toEqual([6, 7, 8, 12])
  })

  it('reports missing approver names without the staff join', () => {
    const { pipeline } = build(2, [
      { kind: 'table', id: 'vendors' },
      { kind: 'key', id: 'k-vendor' },
      { kind: 'table', id: 'staff' },
      { kind: 'key', id: 'k-staff' },
      { kind: 'filter', id: 'f-risk' },
      { kind: 'filter', id: 'f-amount' },
    ])
    const withoutStaff = removeJoin(level, pipeline, 1)
    const verdict = evaluateQuery(level, withoutStaff)
    expect(verdict.code).toBe('hidden')
    expect(verdict.hiddenColumns).toContain('staff.name')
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

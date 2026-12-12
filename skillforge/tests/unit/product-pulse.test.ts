// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { MetricKey, ProductLevel } from '../../src/games/product-pulse/types'
import GameApp from '../../src/games/product-pulse/GameApp'
import {
  PRODUCT_TOTAL_LEVELS,
  productChapters,
  productLevels,
} from '../../src/games/product-pulse/levels'
import {
  applyEffects,
  ltvCacRatio,
  scoreRationale,
  simulateLevel,
  starsForScore,
} from '../../src/games/product-pulse/engine'
import {
  createProductProgress,
  getProductChapterCompleted,
  getProductChapterStars,
  getProductCompletedCount,
  getProductLevelProgress,
  getProductNextLevel,
  getProductTotalStars,
  isProductLevelUnlocked,
  mergeProductProgress,
  parseProductProgress,
  recordProductCompletion,
  serializeProductProgress,
} from '../../src/games/product-pulse/progress'

const METRIC_NAMES: MetricKey[] = [
  'revenue',
  'activation',
  'retention',
  'cac',
  'ltv',
  'capacity',
  'trust',
  'evidence',
]

const BOSS_RATIONALE =
  'К концу квартала держим retention 84% и payback до пяти месяцев. Отказываемся от экспансии в Казахстан: CAC вырастет, а команда нужна на отток. Проверим через квартал по когорте и health-score.'

function bestPicks(level: ProductLevel): Record<string, string> {
  const picks: Record<string, string> = {}
  for (const decision of level.decisions) {
    const best = decision.options.reduce((winner, option) =>
      option.quality > winner.quality ? option : winner,
    )
    picks[decision.id] = best.id
  }
  return picks
}

describe('product pulse content', () => {
  it('has 12 levels in three chapters of four', () => {
    expect(PRODUCT_TOTAL_LEVELS).toBe(12)
    expect(productChapters).toHaveLength(3)
    for (const chapter of productChapters) {
      expect(productLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(productLevels.map((level) => level.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
  })

  it('gives every level three or four decisions with three options each', () => {
    for (const level of productLevels) {
      expect(level.decisions.length).toBeGreaterThanOrEqual(3)
      expect(level.decisions.length).toBeLessThanOrEqual(4)
      const decisionIds = new Set(level.decisions.map((decision) => decision.id))
      expect(decisionIds.size).toBe(level.decisions.length)
      for (const decision of level.decisions) {
        expect(decision.options).toHaveLength(3)
        expect(new Set(decision.options.map((option) => option.id)).size).toBe(3)
        for (const option of decision.options) {
          expect(Object.keys(option.effects).length).toBeGreaterThanOrEqual(2)
          for (const key of Object.keys(option.effects)) {
            expect(METRIC_NAMES).toContain(key as MetricKey)
          }
          expect(option.consequence.length).toBeGreaterThan(30)
          expect(option.evidence.length).toBeGreaterThan(20)
          expect(option.tags.length).toBeGreaterThan(0)
        }
      }
      expect(level.brief.length).toBeGreaterThan(80)
      expect(level.event.detail.length).toBeGreaterThan(40)
      expect(level.hypothesis.length).toBeGreaterThan(30)
      expect(level.debrief.length).toBeGreaterThan(60)
      expect(level.hint.length).toBeGreaterThan(30)
      expect(level.backlog.length).toBeGreaterThanOrEqual(3)
      expect(level.outcomes.length).toBeGreaterThanOrEqual(3)
      expect(level.outcomes.some((outcome) => outcome.critical)).toBe(true)
      for (const key of METRIC_NAMES) {
        expect(level.baseline[key]).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('puts the only boss and only rationale requirement on level 12', () => {
    expect(productLevels[11].boss).toBeDefined()
    expect(productLevels.slice(0, 11).every((level) => !level.boss)).toBe(true)
    const boss = productLevels[11].boss
    expect(boss?.rubric).toHaveLength(3)
    expect(boss?.minLength).toBeGreaterThanOrEqual(40)
    expect(boss?.rubric.map((criterion) => criterion.id)).toEqual([
      'metric',
      'tradeoff',
      'test',
    ])
  })
})

describe('product pulse engine', () => {
  it('scores the strongest decision path as three stars on every level', () => {
    for (const level of productLevels) {
      const result = simulateLevel(level, bestPicks(level), BOSS_RATIONALE)
      expect(result.traces).toHaveLength(level.decisions.length)
      expect(result.criticalFailures).toEqual([])
      expect(result.outcomes.every((outcome) => outcome.passed)).toBe(true)
      expect(result.passed).toBe(true)
      expect(result.stars).toBe(3)
      expect(result.score).toBeGreaterThanOrEqual(86)
    }
  })

  it('is deterministic for the same picks and rationale', () => {
    const level = productLevels[6]
    const first = simulateLevel(level, bestPicks(level))
    const second = simulateLevel(level, bestPicks(level))
    expect(first).toEqual(second)
  })

  it('fails a weak path on level 1', () => {
    const level = productLevels[0]
    const picks: Record<string, string> = {}
    for (const decision of level.decisions) {
      picks[decision.id] = decision.options[decision.options.length - 1].id
    }
    const result = simulateLevel(level, picks)
    expect(result.passed).toBe(false)
    expect(result.stars).toBe(0)
    expect(result.score).toBeLessThan(45)
    expect(result.criticalFailures.length).toBeGreaterThan(0)
  })

  it('clamps metric effects and handles a zero CAC ratio', () => {
    const baseline = productLevels[8].baseline
    const clamped = applyEffects(baseline, { trust: 1000, capacity: -1000, cac: -999999 })
    expect(clamped.trust).toBe(100)
    expect(clamped.capacity).toBe(0)
    expect(clamped.cac).toBe(0)
    expect(ltvCacRatio(clamped)).toBe(0)
    expect(ltvCacRatio(baseline)).toBeCloseTo(2.5, 2)
  })

  it('requires a rationale before the board accepts the strategy', () => {
    const level = productLevels[11]
    const missing = simulateLevel(level, bestPicks(level), 'Коротко.')
    expect(missing.missingRationale).toBe(true)
    expect(missing.passed).toBe(false)
    expect(missing.stars).toBe(0)
    expect(missing.score).toBeLessThanOrEqual(44)

    const full = simulateLevel(level, bestPicks(level), BOSS_RATIONALE)
    expect(full.missingRationale).toBe(false)
    expect(full.passed).toBe(true)
    expect(full.rationale?.points).toBe(6)
  })

  it('caps the board result when the rationale misses the rubric', () => {
    const level = productLevels[11]
    const weak = simulateLevel(
      level,
      bestPicks(level),
      'Это решение кажется мне правильным, потому что команда давно хотела попробовать нечто подобное.',
    )
    expect(weak.missingRationale).toBe(false)
    expect(weak.rationale?.points).toBe(0)
    expect(weak.passed).toBe(true)
    expect(weak.stars).toBe(1)

    const partial = simulateLevel(
      level,
      bestPicks(level),
      'Retention вырастет до 84 процентов, и этого достаточно для совета директоров.',
    )
    expect(partial.rationale?.points).toBe(2)
    expect(partial.stars).toBe(2)
  })

  it('scores rationale criteria independently', () => {
    const boss = productLevels[11].boss
    if (!boss) throw new Error('Boss is required')
    const full = scoreRationale(BOSS_RATIONALE, boss)
    expect(full.criteria.every((criterion) => criterion.passed)).toBe(true)
    expect(full.points).toBe(6)
    expect(full.maxPoints).toBe(6)

    const empty = scoreRationale('', boss)
    expect(empty.points).toBe(0)
    expect(empty.criteria.every((criterion) => !criterion.passed)).toBe(true)

    const partial = scoreRationale('Retention вырастет до 84% через квартал.', boss)
    expect(partial.criteria.find((criterion) => criterion.id === 'metric')?.passed).toBe(true)
    expect(partial.criteria.find((criterion) => criterion.id === 'test')?.passed).toBe(true)
    expect(partial.criteria.find((criterion) => criterion.id === 'tradeoff')?.passed).toBe(false)
  })

  it('maps scores to stars at the documented boundaries', () => {
    expect(starsForScore(0)).toBe(0)
    expect(starsForScore(44)).toBe(0)
    expect(starsForScore(45)).toBe(1)
    expect(starsForScore(64)).toBe(1)
    expect(starsForScore(65)).toBe(2)
    expect(starsForScore(85)).toBe(2)
    expect(starsForScore(86)).toBe(3)
    expect(starsForScore(100)).toBe(3)
  })
})

describe('product pulse progress', () => {

  it('starts with level 1 unlocked and level 2 locked', () => {
    const progress = createProductProgress()
    expect(isProductLevelUnlocked(progress, 1)).toBe(true)
    expect(isProductLevelUnlocked(progress, 2)).toBe(false)
    expect(getProductLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getProductLevelProgress(progress, 2).status).toBe('locked')
    expect(getProductCompletedCount(progress)).toBe(0)
    expect(getProductNextLevel(progress)).toBe(1)
  })

  it('completes a level, unlocks the next and opens the first achievement', () => {
    let progress = createProductProgress()
    progress = recordProductCompletion(progress, 1, 3, 100)
    expect(getProductCompletedCount(progress)).toBe(1)
    expect(getProductTotalStars(progress)).toBe(3)
    expect(isProductLevelUnlocked(progress, 2)).toBe(true)
    expect(getProductNextLevel(progress)).toBe(2)
    expect(getProductLevelProgress(progress, 1).bestScore).toBe(100)
    expect(progress.games['product-pulse'].achievements).toContain('first-decision')
  })

  it('does not downgrade a better result and counts attempts', () => {
    let progress = createProductProgress()
    progress = recordProductCompletion(progress, 1, 3, 100)
    progress = recordProductCompletion(progress, 1, 1, 70)
    const level = getProductLevelProgress(progress, 1)
    expect(level.bestScore).toBe(100)
    expect(level.stars).toBe(3)
    expect(level.attempts).toBe(2)
  })

  it('ignores a failed attempt', () => {
    const progress = createProductProgress()
    const next = recordProductCompletion(progress, 1, 0, 30)
    expect(next).toBe(progress)
    expect(getProductCompletedCount(next)).toBe(0)
  })

  it('opens chapter and completion achievements', () => {
    let progress = createProductProgress()
    for (let levelId = 1; levelId <= 12; levelId += 1) {
      progress = recordProductCompletion(progress, levelId, 3, 100)
    }
    expect(getProductCompletedCount(progress)).toBe(12)
    expect(getProductTotalStars(progress)).toBe(36)
    expect(getProductChapterCompleted(progress, 1)).toBe(4)
    expect(getProductChapterStars(progress, 3)).toBe(12)
    expect(progress.games['product-pulse'].achievements).toEqual(
      expect.arrayContaining(['first-decision', 'discovery-loop', 'delivery-shipped', 'board-ready', 'perfect-pulse']),
    )
  })

  it('round-trips export and import, including a UTF-8 BOM', () => {
    let progress = createProductProgress()
    progress = recordProductCompletion(progress, 1, 2, 88)
    progress = recordProductCompletion(progress, 2, 3, 95)
    const serialized = serializeProductProgress(progress)
    const imported = parseProductProgress(`\uFEFF${serialized}`)
    expect(imported.schemaVersion).toBe(1)
    expect(imported.games['product-pulse'].levels['1'].stars).toBe(2)
    expect(imported.games['product-pulse'].levels['1'].bestScore).toBe(88)
    expect(imported.games['product-pulse'].levels['2'].stars).toBe(3)
  })

  it('merges best results and achievements without losing progress', () => {
    let current = createProductProgress()
    current = recordProductCompletion(current, 1, 3, 100)
    let incoming = createProductProgress()
    incoming = recordProductCompletion(incoming, 1, 1, 70)
    for (let levelId = 2; levelId <= 5; levelId += 1) {
      incoming = recordProductCompletion(incoming, levelId, 2, 80)
    }
    const merged = mergeProductProgress(current, incoming)
    expect(merged.games['product-pulse'].levels['1'].stars).toBe(3)
    expect(merged.games['product-pulse'].levels['1'].bestScore).toBe(100)
    expect(merged.games['product-pulse'].levels['5'].stars).toBe(2)
    expect(getProductCompletedCount(merged)).toBe(5)
    expect(merged.games['product-pulse'].achievements).toContain('discovery-loop')
  })

  it('rejects an unsupported schema, broken JSON and invalid level data', () => {
    const raw = JSON.parse(serializeProductProgress(createProductProgress()))
    raw.schemaVersion = 2
    expect(() => parseProductProgress(JSON.stringify(raw))).toThrow(/версия/i)
    expect(() => parseProductProgress('{')).toThrow(/JSON/i)

    const invalidStars = JSON.parse(serializeProductProgress(createProductProgress()))
    invalidStars.games['product-pulse'].levels['1'] = {
      status: 'completed',
      stars: 4,
      bestScore: 100,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseProductProgress(JSON.stringify(invalidStars))).toThrow(/звёзды/i)

    const invalidKey = JSON.parse(serializeProductProgress(createProductProgress()))
    invalidKey.games['product-pulse'].levels['13'] = {
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseProductProgress(JSON.stringify(invalidKey))).toThrow(/уровень/i)
  })
})

describe('product pulse screens', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
  })

  function prepareBrowser() {
    window.localStorage.clear()
    Object.defineProperty(window, 'scrollTo', { configurable: true, value: vi.fn() })
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: false })),
    })
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    })
  }

  it('renders the hub with chapters and the first level available', () => {
    prepareBrowser()
    window.location.hash = '#/games/product-pulse'
    render(createElement(GameApp))
    expect(screen.getByRole('heading', { level: 1, name: /Продукт растёт/ })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'Карта продукта' })).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /Уровень 1: Восемь разговоров\. Доступен\./ }),
    ).toBeTruthy()
  })

  it('renders an unlocked level with its pulse dashboard', () => {
    prepareBrowser()
    window.location.hash = '#/games/product-pulse/play/1'
    render(createElement(GameApp))
    expect(screen.getByRole('heading', { level: 1, name: 'Восемь разговоров' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Пульс продукта' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Открыть решение/ })).toBeTruthy()
  })

  it('plays level 1 through decisions and saves a three-star result', async () => {
    prepareBrowser()
    window.location.hash = '#/games/product-pulse/play/1'
    render(createElement(GameApp))

    fireEvent.click(screen.getByRole('button', { name: /Открыть решение/ }))
    expect(screen.getByRole('heading', { name: 'Кого звать на интервью?' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /6 владельцев кофеен/ }))
    fireEvent.click(screen.getByRole('button', { name: /Принять решение/ }))
    expect(screen.getByRole('heading', { name: 'Что произошло' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Следующее решение/ }))

    fireEvent.click(screen.getByRole('button', { name: /Расскажите про последнюю неделю/ }))
    fireEvent.click(screen.getByRole('button', { name: /Принять решение/ }))
    fireEvent.click(screen.getByRole('button', { name: /Следующее решение/ }))

    fireEvent.click(screen.getByRole('button', { name: /Разметить цитаты по JTBD/ }))
    fireEvent.click(screen.getByRole('button', { name: /Принять решение/ }))
    fireEvent.click(screen.getByRole('button', { name: /К результату/ }))

    expect(screen.getByRole('heading', { name: 'Ставка сработала' })).toBeTruthy()
    await waitFor(() => {
      const saved = window.localStorage.getItem('skillforge.product-pulse.v1')
      expect(saved).toContain('"stars": 3')
      expect(saved).toContain('"bestScore": 100')
    })
  })
})

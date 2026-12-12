// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { BridgeLevel } from '../../src/games/bridge-the-gap/types'
import GameApp from '../../src/games/bridge-the-gap/GameApp'
import {
  BTG_TOTAL_LEVELS,
  bridgeChapters,
  bridgeLevels,
} from '../../src/games/bridge-the-gap/levels'
import {
  buildMeters,
  simulateExplanation,
  starsForScore,
  validateBuild,
} from '../../src/games/bridge-the-gap/engine'
import {
  BTG_STORAGE_KEY,
  createBridgeProgress,
  getBridgeChapterCompleted,
  getBridgeChapterStars,
  getBridgeCompletedCount,
  getBridgeLevelProgress,
  getBridgeNextLevel,
  getBridgeTotalStars,
  isBridgeLevelUnlocked,
  mergeBridgeProgress,
  parseBridgeProgress,
  recordBridgeCompletion,
  serializeBridgeProgress,
} from '../../src/games/bridge-the-gap/progress'

function strongAnswer(level: BridgeLevel): string {
  const option = level.objection.options.find((item) => item.quality === 'strong')
  if (!option) throw new Error(`Level ${level.id} has no strong objection answer`)
  return option.id
}

function weakAnswer(level: BridgeLevel): string {
  const option = level.objection.options.find((item) => item.quality === 'weak')
  if (!option) throw new Error(`Level ${level.id} has no weak objection answer`)
  return option.id
}

function wrongAudienceBuild(level: BridgeLevel): string[] {
  return level.blocks
    .filter((block) => !block.fits.includes(level.audience.id))
    .slice(0, 3)
    .map((block) => block.id)
}

function findLevel(id: number): BridgeLevel {
  const level = bridgeLevels.find((item) => item.id === id)
  if (!level) throw new Error(`Level ${id} is missing`)
  return level
}

describe('bridge the gap content', () => {
  it('has 12 levels in three chapters of four', () => {
    expect(BTG_TOTAL_LEVELS).toBe(12)
    expect(bridgeChapters).toHaveLength(3)
    for (const chapter of bridgeChapters) {
      expect(bridgeLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(bridgeLevels.map((level) => level.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
  })

  it('gives every level an audience, a constraint, blocks and an objection', () => {
    for (const level of bridgeLevels) {
      expect(level.audience.name.length).toBeGreaterThan(4)
      expect(level.audience.hiddenConcern.length).toBeGreaterThan(30)
      expect(level.constraint.label.length).toBeGreaterThan(4)
      expect(level.constraint.rule.length).toBeGreaterThan(20)
      expect(level.constraint.maxSeconds).toBeGreaterThanOrEqual(30)
      expect(level.constraint.maxAttention).toBeGreaterThan(0)
      expect(level.constraint.minBlocks).toBeGreaterThanOrEqual(3)
      expect(level.constraint.maxBlocks).toBeLessThanOrEqual(5)
      expect(level.blocks.length).toBeGreaterThanOrEqual(6)
      expect(level.objection.options).toHaveLength(3)
      expect(level.objection.options.filter((option) => option.quality === 'strong')).toHaveLength(
        1,
      )
      expect(level.hint.length).toBeGreaterThan(30)
      expect(level.debrief.length).toBeGreaterThan(60)

      const ids = level.blocks.map((block) => block.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(
        level.blocks
          .filter((block) => block.fits.includes(level.audience.id))
          .every((block) => typeof block.heard === 'string'),
      ).toBe(true)
      expect(new Set(level.objection.options.map((option) => option.id)).size).toBe(3)
      for (const coreId of level.coreFactIds) {
        expect(ids).toContain(coreId)
      }
      expect(level.intendedBlockIds.length).toBeGreaterThanOrEqual(3)
      expect(level.intendedBlockIds.length).toBeLessThanOrEqual(5)
      expect(new Set(level.intendedBlockIds).size).toBe(level.intendedBlockIds.length)
    }
  })

  it('keeps the intended build inside the format and on the audience', () => {
    for (const level of bridgeLevels) {
      const intended = level.intendedBlockIds.map((id) => {
        const block = level.blocks.find((item) => item.id === id)
        if (!block) throw new Error(`Level ${level.id} intended block ${id} is missing`)
        return block
      })
      expect(intended.every((block) => block.fits.includes(level.audience.id))).toBe(true)
      expect(intended.every((block) => typeof block.heard === 'string')).toBe(true)
      expect(intended.some((block) => block.ask)).toBe(true)
      expect(intended.some((block) => block.concern)).toBe(true)
      expect(level.coreFactIds.every((id) => level.intendedBlockIds.includes(id))).toBe(true)
      const meters = buildMeters(level, level.intendedBlockIds)
      expect(meters.seconds).toBeLessThanOrEqual(level.constraint.maxSeconds)
      expect(meters.attention).toBeLessThanOrEqual(level.constraint.maxAttention)
      expect(validateBuild(level, level.intendedBlockIds)).toEqual([])
    }
  })

  it('offers at least three blocks that do not fit the audience on every level', () => {
    for (const level of bridgeLevels) {
      const wrong = level.blocks.filter(
        (block) => !block.fits.includes(level.audience.id),
      )
      expect(wrong.length).toBeGreaterThanOrEqual(3)
      expect(wrong.every((block) => (block.misread ?? '').length > 20)).toBe(true)
    }
  })

  it('puts the only three-check council on level 12', () => {
    expect(bridgeLevels[11].councilChecks).toHaveLength(3)
    expect(bridgeLevels.slice(0, 11).every((level) => !level.councilChecks)).toBe(true)
    expect(bridgeLevels[11].councilChecks?.map((check) => check.dimension)).toEqual([
      'fidelity',
      'usefulness',
      'trust',
    ])
  })
})

describe('bridge the gap engine', () => {
  it('scores every intended build as three stars with a strong objection answer', () => {
    for (const level of bridgeLevels) {
      const result = simulateExplanation(
        level,
        level.intendedBlockIds,
        strongAnswer(level),
      )
      expect(result.retelling.misfits).toBe(0)
      expect(result.unexplainedJargon).toEqual([])
      expect(result.askIncluded).toBe(true)
      expect(result.coreCovered).toBe(true)
      expect(result.constraintPassed).toBe(true)
      expect(result.passed).toBe(true)
      expect(result.stars).toBe(3)
      expect(result.score).toBeGreaterThanOrEqual(86)
    }
  })

  it('passes all three council checks on the boss build', () => {
    const boss = bridgeLevels[11]
    const result = simulateExplanation(boss, boss.intendedBlockIds, strongAnswer(boss))
    expect(result.council).toHaveLength(3)
    expect(result.council.every((check) => check.passed)).toBe(true)
    expect(result.council.map((check) => check.actual)).toEqual([98, 100, 100])
  })

  it('rejects the boss when one council check fails', () => {
    const boss = bridgeLevels[11]
    const withoutCore = boss.intendedBlockIds.filter(
      (id) => !boss.coreFactIds.includes(id),
    )
    const result = simulateExplanation(boss, withoutCore, strongAnswer(boss))
    expect(result.council.some((check) => !check.passed)).toBe(true)
    expect(result.passed).toBe(false)
    expect(result.stars).toBeLessThanOrEqual(1)
  })

  it('returns the same retelling and score for the same build', () => {
    const level = findLevel(3)
    const first = simulateExplanation(level, level.intendedBlockIds, strongAnswer(level))
    const second = simulateExplanation(level, level.intendedBlockIds, strongAnswer(level))
    expect(first).toEqual(second)
    expect(first.retelling.summary).toBe(second.retelling.summary)
    expect(first.breakdown).toEqual(second.breakdown)
  })

  it('fails a build made for the wrong audience on every level', () => {
    for (const level of bridgeLevels) {
      const result = simulateExplanation(level, wrongAudienceBuild(level), strongAnswer(level))
      expect(result.retelling.misfits).toBe(3)
      expect(result.passed).toBe(false)
      expect(result.stars).toBe(0)
      expect(result.score).toBeLessThan(50)
      expect(result.retelling.lines.some((line) => line.kind === 'misread')).toBe(true)
      expect(result.retelling.summary.length).toBeGreaterThan(40)
    }
  })

  it('caps a missing core fact at two stars', () => {
    const level = findLevel(3)
    const withoutCore = level.intendedBlockIds.filter(
      (id) => !level.coreFactIds.includes(id),
    )
    const result = simulateExplanation(level, withoutCore, strongAnswer(level))
    expect(result.coreCovered).toBe(false)
    expect(result.breakdown.fidelity).toBeLessThanOrEqual(52)
    expect(result.stars).toBeLessThanOrEqual(2)
    expect(result.passed).toBe(true)
  })

  it('caps a message without an explicit ask', () => {
    const level = findLevel(1)
    const result = simulateExplanation(
      level,
      ['limit', 'fuse', 'grace'],
      strongAnswer(level),
    )
    expect(result.askIncluded).toBe(false)
    expect(result.passed).toBe(true)
    expect(result.stars).toBeLessThanOrEqual(2)
    expect(result.retelling.lines.some((line) => line.kind === 'missing')).toBe(true)
  })

  it('caps a weak objection answer at two stars', () => {
    const level = findLevel(1)
    const result = simulateExplanation(level, level.intendedBlockIds, weakAnswer(level))
    expect(result.objection?.quality).toBe('weak')
    expect(result.stars).toBe(2)
    expect(result.passed).toBe(true)
    expect(result.score).toBeGreaterThanOrEqual(68)
  })

  it('enforces the no-jargon format', () => {
    const level = findLevel(6)
    const withJargon = ['two-steps', 'door-code', 'setup-ask', 'otp-name']
    const result = simulateExplanation(level, withJargon, strongAnswer(level))
    expect(result.unexplainedJargon).toEqual(['OTP'])
    expect(result.constraintPassed).toBe(false)
    expect(result.passed).toBe(false)
    expect(result.stars).toBeLessThanOrEqual(2)
    expect(result.retelling.lines.some((line) => line.kind === 'jargon')).toBe(true)
  })

  it('validates block count, duplicates, unknown ids and budget overruns', () => {
    const level = findLevel(1)

    expect(validateBuild(level, []).map((issue) => issue.code)).toContain('too-few')
    expect(
      validateBuild(level, level.blocks.slice(0, 6).map((block) => block.id)).map(
        (issue) => issue.code,
      ),
    ).toContain('too-many')
    expect(validateBuild(level, ['limit', 'limit']).map((issue) => issue.code)).toContain(
      'duplicate',
    )
    expect(validateBuild(level, ['nope']).map((issue) => issue.code)).toContain('unknown')

    const overloaded = ['limit', 'fuse', 'peak', 'grace', 'sdk']
    const codes = validateBuild(level, overloaded).map((issue) => issue.code)
    expect(codes).toContain('over-time')
    expect(codes).toContain('over-attention')

    const meters = buildMeters(level, level.intendedBlockIds)
    expect(meters.seconds).toBe(75)
    expect(meters.attention).toBe(37)
    expect(meters.count).toBe(4)
  })

  it('maps scores to stars at the documented boundaries', () => {
    expect(starsForScore(0)).toBe(0)
    expect(starsForScore(49)).toBe(0)
    expect(starsForScore(50)).toBe(1)
    expect(starsForScore(67)).toBe(1)
    expect(starsForScore(68)).toBe(2)
    expect(starsForScore(85)).toBe(2)
    expect(starsForScore(86)).toBe(3)
    expect(starsForScore(100)).toBe(3)
  })
})

describe('bridge the gap progress', () => {
  it('starts with level 1 unlocked and level 2 locked', () => {
    const progress = createBridgeProgress()
    expect(isBridgeLevelUnlocked(progress, 1)).toBe(true)
    expect(isBridgeLevelUnlocked(progress, 2)).toBe(false)
    expect(getBridgeLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getBridgeLevelProgress(progress, 2).status).toBe('locked')
    expect(getBridgeCompletedCount(progress)).toBe(0)
    expect(getBridgeNextLevel(progress)).toBe(1)
  })

  it('records a completion, unlocks the next level and keeps the best result', () => {
    let progress = createBridgeProgress()
    progress = recordBridgeCompletion(progress, 1, 3, 92)
    expect(getBridgeCompletedCount(progress)).toBe(1)
    expect(getBridgeTotalStars(progress)).toBe(3)
    expect(isBridgeLevelUnlocked(progress, 2)).toBe(true)
    expect(getBridgeNextLevel(progress)).toBe(2)
    expect(progress.games['bridge-the-gap'].achievements).toContain('first-bridge')

    progress = recordBridgeCompletion(progress, 1, 1, 70)
    const level = getBridgeLevelProgress(progress, 1)
    expect(level.bestScore).toBe(92)
    expect(level.stars).toBe(3)
    expect(level.attempts).toBe(2)
  })

  it('ignores a failed attempt', () => {
    const progress = createBridgeProgress()
    expect(recordBridgeCompletion(progress, 1, 0, 30)).toBe(progress)
    expect(getBridgeCompletedCount(progress)).toBe(0)
  })

  it('opens chapter and perfect achievements', () => {
    let progress = createBridgeProgress()
    for (let levelId = 1; levelId <= 12; levelId += 1) {
      progress = recordBridgeCompletion(progress, levelId, 3, 92)
    }
    expect(getBridgeCompletedCount(progress)).toBe(12)
    expect(getBridgeTotalStars(progress)).toBe(36)
    expect(getBridgeChapterCompleted(progress, 1)).toBe(4)
    expect(getBridgeChapterStars(progress, 3)).toBe(12)
    expect(progress.games['bridge-the-gap'].achievements).toEqual(
      expect.arrayContaining([
        'first-bridge',
        'four-audiences',
        'formats',
        'hard-talks',
        'perfect-bridge',
      ]),
    )
  })

  it('round-trips export and import with a UTF-8 BOM', () => {
    let progress = createBridgeProgress()
    progress = recordBridgeCompletion(progress, 1, 2, 88)
    progress = recordBridgeCompletion(progress, 2, 3, 95)
    const serialized = serializeBridgeProgress(progress)
    const imported = parseBridgeProgress(`\uFEFF${serialized}`)
    expect(imported.schemaVersion).toBe(1)
    expect(imported.games['bridge-the-gap'].levels['1'].stars).toBe(2)
    expect(imported.games['bridge-the-gap'].levels['1'].bestScore).toBe(88)
    expect(imported.games['bridge-the-gap'].levels['2'].stars).toBe(3)
    expect(imported.games['bridge-the-gap'].levels['2'].attempts).toBe(1)
  })

  it('merges best results and achievements without losing progress', () => {
    let current = createBridgeProgress()
    current = recordBridgeCompletion(current, 1, 3, 92)
    let incoming = createBridgeProgress()
    incoming = recordBridgeCompletion(incoming, 1, 1, 70)
    for (let levelId = 2; levelId <= 5; levelId += 1) {
      incoming = recordBridgeCompletion(incoming, levelId, 2, 80)
    }
    const merged = mergeBridgeProgress(current, incoming)
    expect(merged.games['bridge-the-gap'].levels['1'].stars).toBe(3)
    expect(merged.games['bridge-the-gap'].levels['1'].bestScore).toBe(92)
    expect(merged.games['bridge-the-gap'].levels['5'].stars).toBe(2)
    expect(getBridgeCompletedCount(merged)).toBe(5)
    expect(merged.games['bridge-the-gap'].achievements).toContain('four-audiences')
  })

  it('rejects broken JSON, an unsupported schema and invalid level data', () => {
    expect(() => parseBridgeProgress('{')).toThrow(/JSON/i)

    const raw = JSON.parse(serializeBridgeProgress(createBridgeProgress()))
    raw.schemaVersion = 2
    expect(() => parseBridgeProgress(JSON.stringify(raw))).toThrow(/версия/i)

    const invalidStars = JSON.parse(serializeBridgeProgress(createBridgeProgress()))
    invalidStars.games['bridge-the-gap'].levels['1'] = {
      status: 'completed',
      stars: 4,
      bestScore: 100,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseBridgeProgress(JSON.stringify(invalidStars))).toThrow(/звёзды/i)

    const invalidKey = JSON.parse(serializeBridgeProgress(createBridgeProgress()))
    invalidKey.games['bridge-the-gap'].levels['13'] = {
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseBridgeProgress(JSON.stringify(invalidKey))).toThrow(/уровень/i)

    const foreign = JSON.parse(serializeBridgeProgress(createBridgeProgress()))
    delete foreign.games['bridge-the-gap']
    expect(() => parseBridgeProgress(JSON.stringify(foreign))).toThrow(/Bridge the Gap/i)
  })
})

describe('bridge the gap screens', () => {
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

  it('renders the hub with three chapters and locked levels', () => {
    prepareBrowser()
    window.location.hash = '#/games/bridge-the-gap'
    render(createElement(GameApp))
    expect(screen.getByRole('heading', { level: 1, name: /Объясни так/ })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'Сначала понять, потом объяснять' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 3, name: 'Аудитории' })).toBeTruthy()
    const first = screen.getByRole('button', {
      name: /Уровень 1: Лимит, который спасает прод/,
    })
    expect(first.hasAttribute('disabled')).toBe(false)
    const second = screen.getByRole('button', {
      name: /Уровень 2: Почему релиз едет на неделю/,
    })
    expect(second.hasAttribute('disabled')).toBe(true)
  })

  it('plays level 1 through the composer, retelling and objection', async () => {
    prepareBrowser()
    window.location.hash = '#/games/bridge-the-gap/play/1'
    render(createElement(GameApp))

    expect(
      screen.getByRole('heading', { level: 1, name: 'Лимит, который спасает прод' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Собрать объяснение/ }))
    expect(screen.getByRole('heading', { name: 'Что скажешь?' })).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: /Каждый ключ получает потолок/ }),
    )
    fireEvent.click(screen.getByRole('button', { name: /Это предохранитель в щитке/ }))
    fireEvent.click(
      screen.getByRole('button', { name: /Существующие интеграции получают 30 дней/ }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: /Обнови SDK до пятницы и включи 429/ }),
    )
    fireEvent.click(screen.getByRole('button', { name: /Как это услышат/ }))

    expect(screen.getByRole('heading', { name: 'Пересказ: Тимур' })).toBeTruthy()
    expect(screen.getByText(/Лимит по ключу, 10 тысяч в минуту/)).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: /Нет\. Потолок выше твоего пика/ }),
    )
    fireEvent.click(screen.getByRole('button', { name: /Ответить и увидеть счёт/ }))

    expect(screen.getByRole('heading', { name: 'Поняли с первого раза' })).toBeTruthy()
    await waitFor(() => {
      const saved = window.localStorage.getItem(BTG_STORAGE_KEY)
      expect(saved).toContain('"stars": 3')
      expect(saved).toContain('"bestScore": 94')
    })
  })
})

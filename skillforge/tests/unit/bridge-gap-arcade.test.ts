import { describe, expect, it } from 'vitest'
import {
  CHAPTERS,
  LEVELS,
  MAX_STARS,
  MIN_TILES,
  REASON_COPY,
  TARGET,
  TOTAL_LEVELS,
  chapterTwist,
  evaluate,
  formatClock,
  isBossLevel,
  scoreForLevel,
  scoreNoun,
  starsFor,
  tileNoun,
  twistOf,
} from '../../src/arcade/bridge-gap-arcade'
import type { Level, Reason } from '../../src/arcade/bridge-gap-arcade'

const REASONS: Reason[] = [
  'clear',
  'missingCore',
  'missingSupport',
  'missingAsk',
  'jargon',
  'noise',
  'unanswered',
  'weakAnswer',
]

function level(id: number): Level {
  const found = LEVELS.find((entry) => entry.id === id)
  if (!found) throw new Error(`missing level ${id}`)
  return found
}

function intended(entry: Level): string[] {
  return [...entry.intended]
}

describe('bridge the gap arcade levels', () => {
  it('has 12 levels in three chapters of four, boss last', () => {
    expect(TOTAL_LEVELS).toBe(12)
    expect(MAX_STARS).toBe(36)
    expect(LEVELS.map((entry) => entry.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    for (const chapter of [1, 2, 3] as const) {
      expect(LEVELS.filter((entry) => entry.chapter === chapter)).toHaveLength(4)
    }
    expect(isBossLevel(level(12))).toBe(true)
    expect(isBossLevel(level(11))).toBe(false)
  })

  it('gives every level an audience, concern, budget and timed loop', () => {
    for (const entry of LEVELS) {
      expect(entry.audience.name.length).toBeGreaterThan(2)
      expect(entry.audience.role.length).toBeGreaterThan(4)
      expect(entry.goal.length).toBeGreaterThan(10)
      expect(entry.concern.length).toBeGreaterThan(0)
      expect(entry.seconds).toBeGreaterThanOrEqual(60)
      expect(entry.seconds).toBeLessThanOrEqual(90)
      expect(entry.maxTiles).toBeGreaterThanOrEqual(MIN_TILES)
      expect(entry.maxTiles).toBeLessThanOrEqual(5)
      expect(entry.tiles.length).toBeGreaterThanOrEqual(6)
      expect(entry.tiles.length).toBeLessThanOrEqual(8)
      expect(entry.tiles.filter((tile) => tile.role === 'core')).toHaveLength(1)
      expect(entry.tiles.filter((tile) => tile.role === 'ask')).toHaveLength(1)
      expect(entry.tiles.filter((tile) => tile.role === 'jargon')).toHaveLength(1)
      if (entry.id !== 12) {
        expect(entry.tiles.filter((tile) => tile.role === 'noise').length).toBeGreaterThan(0)
      }
      expect(new Set(entry.tiles.map((tile) => tile.id)).size).toBe(entry.tiles.length)
      expect(entry.intended.length).toBeGreaterThanOrEqual(MIN_TILES)
      expect(entry.intended.length).toBeLessThanOrEqual(entry.maxTiles)
      expect(new Set(entry.intended).size).toBe(entry.intended.length)
      for (const id of entry.intended) {
        expect(entry.tiles.some((tile) => tile.id === id)).toBe(true)
      }
      for (const reason of REASONS) {
        expect(entry.retell[reason].length).toBeGreaterThan(10)
        expect(REASON_COPY[reason].length).toBeGreaterThan(5)
      }
    }
  })

  it('lets every intended build finish with a clear retelling', () => {
    for (const entry of LEVELS) {
      const verdict = evaluate(entry, intended(entry))
      expect(verdict.success).toBe(true)
      expect(verdict.reason).toBe('clear')
      expect(verdict.score).toBeGreaterThanOrEqual(TARGET)
    }
  })

  it('adds one twist per chapter and combines answer plus council on the boss', () => {
    expect(chapterTwist(1)).toBe('concern')
    expect(chapterTwist(2)).toBe('answer')
    expect(chapterTwist(3)).toBe('council')
    for (const entry of LEVELS.filter((item) => item.chapter === 1)) {
      expect(twistOf(entry)).toBe('concern')
      expect(entry.tiles.some((tile) => tile.role === 'answer')).toBe(false)
      expect(entry.second).toBeUndefined()
    }
    for (const entry of LEVELS.filter((item) => item.chapter === 2)) {
      expect(twistOf(entry)).toBe('answer')
      expect(entry.tiles.filter((tile) => tile.role === 'answer')).toHaveLength(2)
      expect(entry.second).toBeUndefined()
    }
    for (const entry of LEVELS.filter((item) => item.chapter === 3)) {
      expect(twistOf(entry)).toBe('council')
      expect(entry.second).toBeDefined()
      expect(entry.tiles.filter((tile) => tile.role === 'ask2')).toHaveLength(1)
    }
    expect(twistOf(level(12))).toBe('council')
    expect(level(12).tiles.filter((tile) => tile.role === 'answer')).toHaveLength(2)
    expect(level(12).second?.name).toBe('Виктор')
  })

  it('requires the support tile to answer a visible concern', () => {
    const entry = level(1)
    const miss = entry.tiles.find((tile) => tile.role === 'support' && tile.answers === 'chart')
    expect(miss).toBeDefined()
    const selected = intended(entry).map((id) => (id === 'flag' ? 'load' : id))
    const verdict = evaluate(entry, selected)
    expect(verdict.reason).toBe('missingSupport')
    expect(verdict.success).toBe(false)
    expect(evaluate(entry, [...intended(entry).slice(0, 3), 'load']).reason).toBe(
      'missingSupport',
    )
  })

  it('requires a strong answer instead of the weak reply', () => {
    const entry = level(5)
    const withWeak = intended(entry).map((id) => (id === 'failclose' ? 'everyone' : id))
    expect(evaluate(entry, withWeak).reason).toBe('weakAnswer')
    const withoutAnswer = intended(entry).filter((id) => id !== 'failclose')
    expect(evaluate(entry, withoutAnswer).reason).toBe('unanswered')
    const both = [...intended(entry), 'everyone']
    expect(evaluate(entry, both).reason).toBe('weakAnswer')
  })

  it('requires both asks when a second stakeholder is present', () => {
    const entry = level(9)
    const onlyOne = intended(entry).filter((id) => id !== 'script')
    expect(evaluate(entry, onlyOne).reason).toBe('missingAsk')
    const both = intended(entry)
    expect(evaluate(entry, both).success).toBe(true)
  })

  it('fails jargon, noise and missing core before anything else', () => {
    const entry = level(3)
    expect(evaluate(entry, ['limit']).reason).toBe('missingCore')
    expect(evaluate(entry, [...intended(entry), 'totp']).reason).toBe('jargon')
    expect(evaluate(entry, [...intended(entry), 'tariff']).reason).toBe('noise')
  })

  it('keeps details optional and caps their score bonus', () => {
    const entry = level(2)
    const base = intended(entry).filter((id) => id !== 'cap')
    const withDetail = evaluate(entry, intended(entry))
    const withoutDetail = evaluate(entry, base)
    expect(withoutDetail.success).toBe(true)
    expect(withDetail.score).toBe(withoutDetail.score + 5)
    expect(withDetail.score).toBeLessThanOrEqual(100)
  })

  it('maps attempts to stars and adds time plus efficiency to the best score', () => {
    expect(starsFor(1)).toBe(3)
    expect(starsFor(2)).toBe(2)
    expect(starsFor(4)).toBe(1)
    const verdict = evaluate(level(1), intended(level(1)))
    expect(scoreForLevel(verdict, 40_000, 1)).toBe(verdict.score + 80 + 20)
    expect(scoreForLevel(verdict, 0, 3)).toBe(verdict.score)
  })

  it('formats the clock and the tile noun', () => {
    expect(formatClock(65_000)).toBe('1:05')
    expect(formatClock(75_000)).toBe('1:15')
    expect(formatClock(0)).toBe('0:00')
    expect(tileNoun(1)).toBe('плитка')
    expect(tileNoun(3)).toBe('плитки')
    expect(tileNoun(5)).toBe('плиток')
    expect(scoreNoun(1)).toBe('очко')
    expect(scoreNoun(2)).toBe('очка')
    expect(scoreNoun(5)).toBe('очков')
    expect(scoreNoun(11)).toBe('очков')
    expect(scoreNoun(21)).toBe('очко')
    expect(CHAPTERS.map((chapter) => chapter.id)).toEqual([1, 2, 3])
  })
})

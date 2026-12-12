import { describe, expect, it } from 'vitest'
import { levels, chapters, TOTAL_LEVELS } from '../../src/levels'

describe('level content', () => {
  it('has 12 levels and 3 chapters of 4', () => {
    expect(TOTAL_LEVELS).toBe(12)
    expect(chapters).toHaveLength(3)
    for (const chapter of chapters) {
      expect(levels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
  })

  it('gives every level four checks and at least two relevant ones', () => {
    for (const level of levels) {
      expect(level.checks).toHaveLength(4)
      expect(level.checks.filter((check) => check.relevant).length).toBeGreaterThanOrEqual(2)
      expect(level.diagnosis).toHaveLength(3)
      expect(level.diagnosis.filter((option) => option.correct)).toHaveLength(1)
      expect(level.metrics).toHaveLength(3)
      expect(level.chart.series.length).toBeGreaterThan(0)
      expect(level.brief.length).toBeGreaterThan(20)
      expect(level.question.length).toBeGreaterThan(5)
    }
  })

  it('ends with a boss follow-up', () => {
    expect(levels[11].followUp).toBeDefined()
    expect(levels[11].followUp?.options.filter((option) => option.correct)).toHaveLength(1)
    expect(levels.slice(0, 11).every((level) => !level.followUp)).toBe(true)
  })
})

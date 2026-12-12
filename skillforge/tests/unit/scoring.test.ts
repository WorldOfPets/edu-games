import { describe, expect, it } from 'vitest'
import { levels } from '../../src/levels'
import { scoreLevel, starsForScore } from '../../src/scoring'

const level1 = levels[0]
const boss = levels[11]

describe('scoreLevel', () => {
  it('gives three stars for the correct diagnosis and two relevant checks', () => {
    const result = scoreLevel(level1, ['orders', 'aov'], 'aov-growth')
    expect(result.correct).toBe(true)
    expect(result.relevantChecks).toBe(2)
    expect(result.wrongChecks).toBe(0)
    expect(result.score).toBe(90)
    expect(result.stars).toBe(3)
  })

  it('penalizes a wrong check', () => {
    const result = scoreLevel(level1, ['orders', 'aov', 'returns'], 'aov-growth')
    expect(result.score).toBe(70)
    expect(result.stars).toBe(2)
  })

  it('gives no completion for a wrong diagnosis', () => {
    const result = scoreLevel(level1, ['orders', 'aov'], 'data-error')
    expect(result.correct).toBe(false)
    expect(result.score).toBe(0)
    expect(result.stars).toBe(0)
  })

  it('requires the follow-up action for the boss score', () => {
    const correct = scoreLevel(
      boss,
      ['device', 'season', 'checkout'],
      'mobile',
      'rollback',
    )
    expect(correct.score).toBe(100)
    expect(correct.stars).toBe(3)
    expect(correct.followUpCorrect).toBe(true)

    const wrongAction = scoreLevel(
      boss,
      ['device', 'season', 'checkout'],
      'mobile',
      'discount',
    )
    expect(wrongAction.correct).toBe(true)
    expect(wrongAction.score).toBe(90)
    expect(wrongAction.followUpCorrect).toBe(false)
  })

  it('maps scores to stars', () => {
    expect(starsForScore(0)).toBe(0)
    expect(starsForScore(69)).toBe(1)
    expect(starsForScore(70)).toBe(2)
    expect(starsForScore(89)).toBe(2)
    expect(starsForScore(90)).toBe(3)
    expect(starsForScore(100)).toBe(3)
  })
})

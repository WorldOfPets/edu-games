import { describe, expect, it } from 'vitest'
import { promptLevels, promptChapters, PROMPT_TOTAL_LEVELS } from '../../src/prompt-forge/levels'
import { promptScoreForRun, runPromptTests } from '../../src/prompt-forge/engine'

describe('prompt forge levels', () => {
  it('has 12 levels and 3 chapters of 4', () => {
    expect(PROMPT_TOTAL_LEVELS).toBe(12)
    expect(promptChapters).toHaveLength(3)
    for (const chapter of promptChapters) {
      expect(promptLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
  })

  it('gives every level modules, cases and a solvable required set', () => {
    for (const level of promptLevels) {
      expect(level.modules.length).toBeGreaterThanOrEqual(5)
      expect(level.cases).toHaveLength(3)
      expect(level.slots).toBeGreaterThanOrEqual(3)
      expect(level.slots).toBeLessThanOrEqual(level.modules.length)
      const moduleIds = new Set(level.modules.map((module) => module.id))
      for (const testCase of level.cases) {
        expect(testCase.needs.length).toBeGreaterThan(0)
        for (const id of testCase.needs) expect(moduleIds.has(id)).toBe(true)
        for (const id of testCase.forbidden ?? []) expect(moduleIds.has(id)).toBe(true)
      }
      const required = [...new Set(level.cases.flatMap((testCase) => testCase.needs))]
      expect(required.length).toBeLessThanOrEqual(level.slots)
    }
  })

  it('passes level 1 with the required modules and fails with a trap', () => {
    const level = promptLevels[0]
    const pass = runPromptTests(level, ['role', 'context', 'format'])
    expect(pass.passed).toBe(true)
    expect(promptScoreForRun(1, pass.passed)).toEqual({ score: 100, stars: 3 })

    const fail = runPromptTests(level, ['role', 'context', 'promise'])
    expect(fail.passed).toBe(false)
    expect(fail.results.some((result) => !result.passed)).toBe(true)
    expect(fail.safety).toBeLessThan(90)
  })

  it('awards fewer stars after repeated runs', () => {
    expect(promptScoreForRun(1, true).stars).toBe(3)
    expect(promptScoreForRun(2, true).stars).toBe(2)
    expect(promptScoreForRun(4, true).stars).toBe(1)
    expect(promptScoreForRun(3, false).stars).toBe(0)
  })
})

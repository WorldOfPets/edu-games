import { describe, expect, it } from 'vitest'
import {
  createPromptProgress,
  getPromptCompletedCount,
  getPromptLevelProgress,
  getPromptNextLevel,
  getPromptTotalStars,
  isPromptLevelUnlocked,
  mergePromptProgress,
  parsePromptProgress,
  recordPromptCompletion,
  serializePromptProgress,
} from '../../src/prompt-forge/progress'

describe('prompt forge progress', () => {
  it('starts with level 1 unlocked and level 2 locked', () => {
    const progress = createPromptProgress()
    expect(isPromptLevelUnlocked(progress, 1)).toBe(true)
    expect(isPromptLevelUnlocked(progress, 2)).toBe(false)
    expect(getPromptLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getPromptLevelProgress(progress, 2).status).toBe('locked')
  })

  it('completes a level and unlocks the next one', () => {
    let progress = createPromptProgress()
    progress = recordPromptCompletion(progress, 1, 3, 100)
    expect(getPromptCompletedCount(progress)).toBe(1)
    expect(getPromptTotalStars(progress)).toBe(3)
    expect(isPromptLevelUnlocked(progress, 2)).toBe(true)
    expect(getPromptNextLevel(progress)).toBe(2)
    expect(getPromptLevelProgress(progress, 1).bestScore).toBe(100)
  })

  it('round-trips export and import', () => {
    let progress = createPromptProgress()
    progress = recordPromptCompletion(progress, 1, 2, 88)
    const imported = parsePromptProgress(serializePromptProgress(progress))
    expect(imported.games['prompt-forge'].levels['1'].stars).toBe(2)
    expect(imported.games['prompt-forge'].levels['1'].bestScore).toBe(88)
  })

  it('accepts a UTF-8 BOM', () => {
    const progress = createPromptProgress()
    const imported = parsePromptProgress(`\uFEFF${serializePromptProgress(progress)}`)
    expect(imported.schemaVersion).toBe(1)
  })

  it('merges best results and achievements', () => {
    const current = recordPromptCompletion(createPromptProgress(), 1, 3, 100)
    const incoming = recordPromptCompletion(createPromptProgress(), 1, 1, 70)
    const merged = mergePromptProgress(current, incoming)
    expect(merged.games['prompt-forge'].levels['1'].stars).toBe(3)
    expect(merged.games['prompt-forge'].levels['1'].bestScore).toBe(100)
    expect(merged.games['prompt-forge'].achievements).toContain('first-agent')
  })

  it('rejects an unsupported schema', () => {
    const raw = JSON.parse(serializePromptProgress(createPromptProgress()))
    raw.schemaVersion = 2
    expect(() => parsePromptProgress(JSON.stringify(raw))).toThrow(/версия/i)
  })

  it('rejects broken JSON', () => {
    expect(() => parsePromptProgress('{')).toThrow(/JSON/i)
  })
})

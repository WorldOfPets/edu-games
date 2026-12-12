// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CaseEvaluation, DomainCase, DomainProgress, Submission } from '../../src/games/domain-detective/types'
import {
  DOMAIN_DETECTIVE_CHAPTERS,
  DOMAIN_DETECTIVE_TOTAL_LEVELS,
  domainDetectiveLevels,
} from '../../src/games/domain-detective/levels'
import { evaluateCase, matchedEntities, signalMatches } from '../../src/games/domain-detective/engine'
import {
  DOMAIN_DETECTIVE_STORAGE_KEY,
  createDomainProgress,
  getDomainChapterCompleted,
  getDomainChapterStars,
  getDomainCompletedCount,
  getDomainLevelProgress,
  getDomainNextLevel,
  getDomainTotalStars,
  isDomainLevelUnlocked,
  mergeDomainProgress,
  parseDomainProgress,
  recordDomainRun,
  serializeDomainProgress,
} from '../../src/games/domain-detective/progress'
import DomainDetectiveApp from '../../src/games/domain-detective/GameApp'

function goldSubmission(level: DomainCase): Submission {
  return {
    signals: level.signals
      .filter((signal) => signal.evidence)
      .map((signal) => ({ signalId: signal.id, choiceIndex: signal.correctChoice })),
    mechanism: level.mechanism.correct,
  }
}

function truthIds(level: DomainCase): string[] {
  return level.entities.filter((entity) => entity.anomaly).map((entity) => entity.id)
}

function sorted(ids: string[]): string[] {
  return [...ids].sort()
}

function withChangedChoice(level: DomainCase, signalId: string, choiceIndex: number): Submission {
  const submission = goldSubmission(level)
  return {
    ...submission,
    signals: submission.signals.map((selection) =>
      selection.signalId === signalId ? { ...selection, choiceIndex } : selection,
    ),
  }
}

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/games/domain-detective'
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('Domain Detective content', () => {
  it('has 12 cases in three chapters of four, with a final boss', () => {
    expect(DOMAIN_DETECTIVE_TOTAL_LEVELS).toBe(12)
    expect(DOMAIN_DETECTIVE_CHAPTERS).toHaveLength(3)
    expect(domainDetectiveLevels).toHaveLength(12)
    expect(domainDetectiveLevels.map((level) => level.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
    for (const chapter of DOMAIN_DETECTIVE_CHAPTERS) {
      expect(domainDetectiveLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(domainDetectiveLevels[11].boss).toBe(true)
    expect(domainDetectiveLevels[11].chapter).toBe(3)
    expect(domainDetectiveLevels[11].domain).toBe('govtech')
  })

  it('uses three domains and one new mechanic per level', () => {
    expect(new Set(domainDetectiveLevels.map((level) => level.domain))).toEqual(
      new Set(['fintech', 'retail', 'govtech']),
    )
    expect(new Set(domainDetectiveLevels.map((level) => level.mechanic)).size).toBe(12)
    expect(new Set(domainDetectiveLevels.map((level) => level.caseCode)).size).toBe(12)
    for (const chapter of DOMAIN_DETECTIVE_CHAPTERS) {
      expect(domainDetectiveLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
  })

  it('keeps compact, concrete cases with short briefs and two hints', () => {
    for (const level of domainDetectiveLevels) {
      expect(level.entities.length, `level ${level.id} entities`).toBeGreaterThanOrEqual(10)
      expect(level.entities.length, `level ${level.id} entities`).toBeLessThanOrEqual(14)
      expect(level.fields.length, `level ${level.id} fields`).toBeGreaterThanOrEqual(3)
      expect(level.fields.length, `level ${level.id} fields`).toBeLessThanOrEqual(5)
      expect(level.signals.length, `level ${level.id} signals`).toBeGreaterThanOrEqual(4)
      expect(level.hints.length, `level ${level.id} hints`).toBeGreaterThanOrEqual(2)
      expect(level.mechanism.options, `level ${level.id} mechanisms`).toHaveLength(3)
      expect(level.slots, `level ${level.id} slots`).toBeGreaterThanOrEqual(2)
      expect(level.slots, `level ${level.id} slots`).toBeLessThanOrEqual(3)
      expect(level.minPrecision).toBeGreaterThan(0)
      expect(level.minPrecision).toBeLessThanOrEqual(1)
      expect(level.minRecall).toBeGreaterThan(0)
      expect(level.minRecall).toBeLessThanOrEqual(1)
      expect(level.brief.trim().split(/\s+/).length, `level ${level.id} brief`).toBeLessThanOrEqual(80)
      expect(level.objective.length, `level ${level.id} objective`).toBeGreaterThan(20)
      expect(level.stakes.length, `level ${level.id} stakes`).toBeGreaterThan(20)
      expect(level.debrief.length, `level ${level.id} debrief`).toBeGreaterThan(60)
      expect(level.mechanism.options.some((option) => option.id === level.mechanism.correct)).toBe(true)
      expect(level.entities.some((entity) => entity.anomaly)).toBe(true)
      expect(new Set(level.entities.map((entity) => entity.id)).size).toBe(level.entities.length)
      expect(new Set(level.signals.map((signal) => signal.id)).size).toBe(level.signals.length)
    }
  })

  it('references only existing attributes and valid choices', () => {
    for (const level of domainDetectiveLevels) {
      const fieldKeys = new Set(level.fields.map((field) => field.key))
      const evidence = level.signals.filter((signal) => signal.evidence)
      expect(evidence.length, `level ${level.id} evidence signals`).toBeGreaterThanOrEqual(2)
      expect(evidence.length, `level ${level.id} evidence signals`).toBeLessThanOrEqual(level.slots)
      for (const signal of level.signals) {
        expect(signal.choices.length, `level ${level.id} ${signal.id} choices`).toBeGreaterThan(0)
        expect(signal.correctChoice, `level ${level.id} ${signal.id} correct choice`).toBeGreaterThanOrEqual(0)
        expect(signal.correctChoice, `level ${level.id} ${signal.id} correct choice`).toBeLessThan(
          signal.choices.length,
        )
        expect(fieldKeys.has(signal.field), `level ${level.id} ${signal.id} field ${signal.field}`).toBe(
          true,
        )
        for (const entity of level.entities) {
          expect(
            Object.prototype.hasOwnProperty.call(entity.attrs, signal.field),
            `level ${level.id} entity ${entity.id} lacks ${signal.field}`,
          ).toBe(true)
        }
      }
    }
  })

  it('solves every case with the gold rule and full evidence', () => {
    for (const level of domainDetectiveLevels) {
      const evaluation = evaluateCase(level, goldSubmission(level))
      expect(evaluation.matched.length, `level ${level.id} matched`).toBe(truthIds(level).length)
      expect(sorted(evaluation.matched), `level ${level.id} ids`).toEqual(sorted(truthIds(level)))
      expect(evaluation.passed, `level ${level.id} passed: ${evaluation.failures.join(' ')}`).toBe(true)
      expect(evaluation.precision, `level ${level.id} precision`).toBe(1)
      expect(evaluation.recall, `level ${level.id} recall`).toBe(1)
      expect(evaluation.falsePositives, `level ${level.id} fp`).toEqual([])
      expect(evaluation.falseNegatives, `level ${level.id} fn`).toEqual([])
      expect(evaluation.evidence.complete, `level ${level.id} evidence`).toBe(true)
      expect(evaluation.evidence.decoys, `level ${level.id} decoys`).toEqual([])
      expect(evaluation.stars, `level ${level.id} stars`).toBe(3)
      expect(evaluation.score, `level ${level.id} score`).toBe(100)
    }
  })

  it('is deterministic for the same rule', () => {
    for (const level of [domainDetectiveLevels[0], domainDetectiveLevels[6], domainDetectiveLevels[11]]) {
      const first = evaluateCase(level, goldSubmission(level))
      const second = evaluateCase(level, goldSubmission(level))
      expect(second).toEqual(first)
      expect(matchedEntities(level, goldSubmission(level).signals)).toEqual(first.matched)
    }
  })
})

describe('Domain Detective engine', () => {
  it('flags a too-low threshold as a false accusation', () => {
    const level = domainDetectiveLevels[0]
    const evaluation = evaluateCase(level, withChangedChoice(level, 'f1-attempts', 0))
    expect(evaluation.recall).toBe(1)
    expect(evaluation.precision).toBe(0.6)
    expect(evaluation.falsePositives).toEqual(['F-104', 'F-110'])
    expect(evaluation.falseAccusation).toBe(true)
    expect(evaluation.ruleOk).toBe(false)
    expect(evaluation.passed).toBe(false)
    expect(evaluation.stars).toBe(0)
    expect(evaluation.score).toBeLessThanOrEqual(59)
    expect(evaluation.failures.join(' ')).toContain('Ложные срабатывания')
  })

  it('fails a rule that misses an anomaly even with perfect precision', () => {
    const level = domainDetectiveLevels[1]
    const evaluation = evaluateCase(level, {
      signals: [{ signalId: 'f2-device', choiceIndex: 0 }],
      mechanism: level.mechanism.correct,
    })
    expect(evaluation.matched).toHaveLength(6)
    expect(evaluation.precision).toBeLessThan(1)
    expect(evaluation.recall).toBe(1)
    expect(evaluation.passed).toBe(false)
  })

  it('requires the mechanism, not only matching rows', () => {
    const level = domainDetectiveLevels[0]
    const submission = goldSubmission(level)
    const evaluation = evaluateCase(level, {
      ...submission,
      mechanism: 'forgot',
    })
    expect(evaluation.ruleOk).toBe(true)
    expect(evaluation.mechanismOk).toBe(false)
    expect(evaluation.passed).toBe(false)
    expect(evaluation.stars).toBe(0)
    expect(evaluation.score).toBeLessThanOrEqual(59)
    expect(evaluation.failures.join(' ')).toContain('Механизм')
  })

  it('rejects a leaky feature even when it matches every churner', () => {
    const level = domainDetectiveLevels[6]
    const leak = level.signals.find((signal) => signal.leak)
    expect(leak).toBeDefined()
    if (!leak) return
    const evaluation = evaluateCase(level, {
      signals: [{ signalId: leak.id, choiceIndex: 0 }],
      mechanism: level.mechanism.correct,
    })
    expect(evaluation.matched).toEqual(truthIds(level))
    expect(evaluation.precision).toBe(1)
    expect(evaluation.recall).toBe(1)
    expect(evaluation.leakUsed).toBe(true)
    expect(evaluation.passed).toBe(false)
    expect(evaluation.stars).toBe(0)
    expect(evaluation.failures.join(' ')).toContain('Утечка')
  })

  it('awards two stars for a clean match with incomplete evidence', () => {
    const level = domainDetectiveLevels[1]
    const evaluation = evaluateCase(level, {
      signals: [
        { signalId: 'f2-device', choiceIndex: 0 },
        { signalId: 'f2-transfers', choiceIndex: 0 },
      ],
      mechanism: level.mechanism.correct,
    })
    expect(evaluation.precision).toBe(1)
    expect(evaluation.recall).toBe(1)
    expect(evaluation.evidence.complete).toBe(false)
    expect(evaluation.evidence.decoys).toEqual(['f2-transfers'])
    expect(evaluation.passed).toBe(true)
    expect(evaluation.stars).toBe(2)
    expect(evaluation.score).toBe(88)
  })

  it('allows one controlled false positive on a retention budget level', () => {
    const level = domainDetectiveLevels[4]
    const evaluation = evaluateCase(level, withChangedChoice(level, 'r5-tickets', 0))
    expect(evaluation.matched).toHaveLength(4)
    expect(evaluation.precision).toBe(0.75)
    expect(evaluation.recall).toBe(1)
    expect(evaluation.falsePositives).toEqual(['R-508'])
    expect(evaluation.passed).toBe(true)
    expect(evaluation.stars).toBe(1)
    expect(evaluation.score).toBeLessThan(100)
  })

  it('fails empty and unknown rules instead of treating them as all records', () => {
    const level = domainDetectiveLevels[0]
    const empty = evaluateCase(level, { signals: [], mechanism: level.mechanism.correct })
    expect(empty.matched).toEqual([])
    expect(empty.passed).toBe(false)
    expect(empty.failures[0]).toContain('ни один признак')

    const unknown = evaluateCase(level, {
      signals: [{ signalId: 'nope', choiceIndex: 0 }],
      mechanism: level.mechanism.correct,
    })
    expect(unknown.matched).toEqual([])
    expect(unknown.passed).toBe(false)

    const badChoice = evaluateCase(level, {
      signals: [{ signalId: 'f1-attempts', choiceIndex: 99 }],
      mechanism: level.mechanism.correct,
    })
    expect(badChoice.matched).toEqual([])
    expect(badChoice.passed).toBe(false)
  })

  it('returns the exact match set for a single signal', () => {
    const level = domainDetectiveLevels[8]
    const signal = level.signals.find((item) => item.id === 'g9-name')
    expect(signal).toBeDefined()
    if (!signal) return
    expect(sorted(signalMatches(level, signal, 0))).toEqual(
      sorted(level.entities.filter((entity) => entity.attrs.name_match === true).map((entity) => entity.id)),
    )
  })
})

describe('Domain Detective progress', () => {
  it('starts locked, unlocks level 1 and advances after completion', () => {
    let progress = createDomainProgress()
    expect(isDomainLevelUnlocked(progress, 1)).toBe(true)
    expect(isDomainLevelUnlocked(progress, 2)).toBe(false)
    expect(getDomainLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getDomainLevelProgress(progress, 2).status).toBe('locked')
    expect(getDomainNextLevel(progress)).toBe(1)

    progress = recordDomainRun(progress, 1, { passed: true, stars: 2, score: 82 })
    expect(getDomainLevelProgress(progress, 1)).toMatchObject({
      status: 'completed',
      stars: 2,
      bestScore: 82,
      attempts: 1,
    })
    expect(isDomainLevelUnlocked(progress, 2)).toBe(true)
    expect(getDomainNextLevel(progress)).toBe(2)
    expect(getDomainCompletedCount(progress)).toBe(1)
    expect(getDomainTotalStars(progress)).toBe(2)
    expect(getDomainChapterCompleted(progress, 1)).toBe(1)
    expect(getDomainChapterStars(progress, 1)).toBe(2)
  })

  it('counts attempts, keeps the best result and never lowers stars', () => {
    let progress = createDomainProgress()
    progress = recordDomainRun(progress, 1, { passed: true, stars: 3, score: 100 })
    progress = recordDomainRun(progress, 1, { passed: false, stars: 0, score: 40 })
    progress = recordDomainRun(progress, 1, { passed: true, stars: 1, score: 70 })
    const level = getDomainLevelProgress(progress, 1)
    expect(level.status).toBe('completed')
    expect(level.stars).toBe(3)
    expect(level.bestScore).toBe(100)
    expect(level.attempts).toBe(3)
    expect(level.completedAt).toBeTruthy()
  })

  it('records an in-progress level after a failed attempt', () => {
    let progress = createDomainProgress()
    progress = recordDomainRun(progress, 2, { passed: false, stars: 0, score: 30 })
    const level = getDomainLevelProgress(progress, 2)
    expect(level.status).toBe('in_progress')
    expect(level.stars).toBe(0)
    expect(level.bestScore).toBe(0)
    expect(level.attempts).toBe(1)
    expect(level.completedAt).toBeNull()
    expect(isDomainLevelUnlocked(progress, 3)).toBe(false)
  })

  it('unlocks achievements from completion, stars and chapters', () => {
    let progress = createDomainProgress()
    progress = recordDomainRun(progress, 1, { passed: true, stars: 3, score: 100 })
    expect(progress.games['domain-detective'].achievements).toContain('first-case')
    expect(progress.games['domain-detective'].achievements).toContain('clean-case')
    progress = recordDomainRun(progress, 2, { passed: true, stars: 3, score: 100 })
    expect(progress.games['domain-detective'].achievements).toContain('ring-breaker')
    for (const levelId of [3, 4, 5, 6, 7, 8]) {
      progress = recordDomainRun(progress, levelId, { passed: true, stars: 3, score: 100 })
    }
    expect(progress.games['domain-detective'].achievements).toContain('structuring')
    expect(progress.games['domain-detective'].achievements).toContain('churn-cohort')
    expect(progress.games['domain-detective'].achievements).toContain('sharp-eye')
  })

  it('round-trips through JSON with and without a BOM', () => {
    let progress = createDomainProgress()
    progress = recordDomainRun(progress, 1, { passed: true, stars: 3, score: 100 })
    progress = recordDomainRun(progress, 2, { passed: false, stars: 0, score: 35 })
    const text = serializeDomainProgress(progress)
    const parsed = parseDomainProgress(text)
    expect(parsed.games['domain-detective'].levels).toEqual(progress.games['domain-detective'].levels)
    expect(parsed.games['domain-detective'].achievements).toEqual(
      progress.games['domain-detective'].achievements,
    )
    expect(parseDomainProgress(`\uFEFF${text}`).games['domain-detective'].levels).toEqual(
      progress.games['domain-detective'].levels,
    )
  })

  it('merges best results and unions achievements', () => {
    const current: DomainProgress = {
      ...createDomainProgress(),
      games: {
        'domain-detective': {
          version: '1.0.0',
          levels: {
            '1': {
              status: 'completed',
              stars: 3,
              bestScore: 100,
              attempts: 2,
              completedAt: '2026-03-01T00:00:00.000Z',
            },
          },
          achievements: ['first-case', 'clean-case'],
        },
      },
    }
    const incoming: DomainProgress = {
      ...createDomainProgress(),
      games: {
        'domain-detective': {
          version: '1.0.0',
          levels: {
            '1': {
              status: 'completed',
              stars: 1,
              bestScore: 70,
              attempts: 4,
              completedAt: '2026-02-01T00:00:00.000Z',
            },
            '2': {
              status: 'completed',
              stars: 2,
              bestScore: 82,
              attempts: 1,
              completedAt: '2026-02-02T00:00:00.000Z',
            },
          },
          achievements: ['ring-breaker'],
        },
      },
    }

    const merged = mergeDomainProgress(current, incoming)
    expect(merged.games['domain-detective'].levels['1']).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 4,
      completedAt: '2026-02-01T00:00:00.000Z',
    })
    expect(merged.games['domain-detective'].levels['2']).toMatchObject({
      status: 'completed',
      stars: 2,
      bestScore: 82,
    })
    expect(merged.games['domain-detective'].achievements).toEqual(
      expect.arrayContaining(['first-case', 'clean-case', 'ring-breaker']),
    )
    expect(getDomainNextLevel(merged)).toBe(3)
  })

  it('rejects broken JSON, wrong schema, wrong app and bad level values', () => {
    expect(() => parseDomainProgress('{')).toThrow('корректным JSON')
    expect(() => parseDomainProgress('{}')).toThrow('схемы')
    expect(() =>
      parseDomainProgress(JSON.stringify({ schemaVersion: 1, app: 'other', games: {} })),
    ).toThrow('SkillForge')
    expect(() =>
      parseDomainProgress(
        JSON.stringify({ schemaVersion: 1, app: 'skillforge', games: {} }),
      ),
    ).toThrow('Domain Detective')

    const base = createDomainProgress()
    const make = (levels: unknown): string =>
      JSON.stringify({
        ...base,
        games: {
          'domain-detective': {
            version: '1.0.0',
            levels,
            achievements: [],
          },
        },
      })

    expect(() => parseDomainProgress(make({ '13': {} }))).toThrow('Неизвестный уровень')
    expect(() =>
      parseDomainProgress(
        make({
          '1': { status: 'done', stars: 0, bestScore: 0, attempts: 0 },
        }),
      ),
    ).toThrow('статус')
    expect(() =>
      parseDomainProgress(
        make({
          '1': { status: 'completed', stars: 4, bestScore: 100, attempts: 1 },
        }),
      ),
    ).toThrow('звёзды')
    expect(() =>
      parseDomainProgress(
        make({
          '1': { status: 'completed', stars: 3, bestScore: 101, attempts: 1 },
        }),
      ),
    ).toThrow('score')
    expect(() =>
      parseDomainProgress(
        make({
          '1': { status: 'completed', stars: 3, bestScore: 100, attempts: -1 },
        }),
      ),
    ).toThrow('attempts')
  })
})

describe('Domain Detective UI', () => {
  it('renders the case board and closes case 1 with the gold rule', async () => {
    window.location.hash = '#/games/domain-detective/play/1'
    render(createElement(DomainDetectiveApp))

    expect(screen.getByRole('heading', { name: 'Три попытки в час' })).toBeTruthy()
    expect(screen.getByText('10 счетов')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Входов за 10 минут/ }))
    fireEvent.click(screen.getByRole('button', { name: '≥ 5' }))
    fireEvent.click(screen.getByRole('button', { name: /Вход из новой страны/ }))
    fireEvent.click(screen.getByRole('button', { name: /Перебор паролей/ }))
    fireEvent.click(screen.getByRole('button', { name: /Проверить гипотезу/ }))

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Дело закрыто чисто' })).toBeTruthy()
      },
      { timeout: 4000 },
    )

    expect(
      screen.getByText('Точность 100%, полнота 100%, доказательство собрано полностью.'),
    ).toBeTruthy()

    const stored = window.localStorage.getItem(DOMAIN_DETECTIVE_STORAGE_KEY)
    expect(stored).toBeTruthy()
    if (!stored) return
    const parsed = parseDomainProgress(stored)
    expect(parsed.games['domain-detective'].levels['1']).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
    })
  })

  it('explains a failed run and keeps the attempt', async () => {
    window.location.hash = '#/games/domain-detective/play/1'
    render(createElement(DomainDetectiveApp))

    fireEvent.click(screen.getByRole('button', { name: /Входов за 10 минут/ }))
    fireEvent.click(screen.getByRole('button', { name: /Вход из новой страны/ }))
    fireEvent.click(screen.getByRole('button', { name: /Перебор паролей/ }))
    fireEvent.click(screen.getByRole('button', { name: /Проверить гипотезу/ }))

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: /В списке лишние|Аномалия прошла мимо/ })).toBeTruthy()
      },
      { timeout: 4000 },
    )

    const stored = window.localStorage.getItem(DOMAIN_DETECTIVE_STORAGE_KEY)
    expect(stored).toBeTruthy()
    if (!stored) return
    const parsed = parseDomainProgress(stored)
    expect(parsed.games['domain-detective'].levels['1']?.attempts).toBe(1)
    expect(parsed.games['domain-detective'].levels['1']?.status).toBe('in_progress')
  })
})

describe('Domain Detective result shape', () => {
  it('has a stable evaluation shape for the UI', () => {
    const level = domainDetectiveLevels[11]
    const evaluation: CaseEvaluation = evaluateCase(level, goldSubmission(level))
    expect(Object.keys(evaluation).sort()).toEqual(
      [
        'evidence',
        'failures',
        'falseAccusation',
        'falseNegatives',
        'falsePositives',
        'leakUsed',
        'levelId',
        'matched',
        'mechanismOk',
        'passed',
        'precision',
        'recall',
        'ruleOk',
        'score',
        'stars',
        'truePositives',
      ].sort(),
    )
    expect(evaluation.truePositives).toHaveLength(4)
  })
})

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import type { Build, PipelineLevel, RunOutcome } from '../../src/games/ml-flow/types'
import MlFlowApp from '../../src/games/ml-flow/GameApp'
import {
  ML_FLOW_CHAPTERS,
  ML_FLOW_TOTAL_LEVELS,
  mlFlowLevels,
} from '../../src/games/ml-flow/levels'
import {
  detectLeaks,
  estimateCost,
  isBuildComplete,
  simulateLevel,
  starsForScore,
} from '../../src/games/ml-flow/engine'
import {
  ML_FLOW_STORAGE_KEY,
  createMlFlowProgress,
  getMlFlowChapterCompleted,
  getMlFlowChapterStars,
  getMlFlowCompletedCount,
  getMlFlowLevelProgress,
  getMlFlowNextLevel,
  getMlFlowTotalStars,
  isMlFlowLevelUnlocked,
  loadMlFlowProgress,
  mergeMlFlowProgress,
  parseMlFlowProgress,
  recordMlFlowRun,
  serializeMlFlowProgress,
} from '../../src/games/ml-flow/progress'

function allBuilds(level: PipelineLevel): Build[] {
  let result: Build[] = [{}]
  for (const slot of level.slots) {
    const next: Build[] = []
    for (const build of result) {
      for (const option of slot.options) {
        next.push({ ...build, [slot.id]: option.id })
      }
    }
    result = next
  }
  return result
}

function bestRun(level: PipelineLevel): {
  build: Build
  simulation: ReturnType<typeof simulateLevel>
} | null {
  let best: { build: Build; simulation: ReturnType<typeof simulateLevel> } | null = null
  for (const build of allBuilds(level)) {
    const simulation = simulateLevel(level, build)
    if (!simulation.passed) continue
    if (!best || simulation.score > best.simulation.score) {
      best = { build, simulation }
    }
  }
  return best
}

const bestByLevel = mlFlowLevels.map((level) => ({ level, best: bestRun(level) }))

const GOOD_OUTCOME: RunOutcome = {
  passed: true,
  stars: 3,
  score: 90,
  costRatio: 0.5,
}

function completeLevel(
  progress: ReturnType<typeof createMlFlowProgress>,
  levelId: number,
  outcome: RunOutcome = GOOD_OUTCOME,
) {
  return recordMlFlowRun(progress, levelId, outcome)
}

function invalidProgress(levels: unknown): string {
  return JSON.stringify({
    schemaVersion: 1,
    app: 'skillforge',
    exportedAt: new Date().toISOString(),
    player: { alias: 'test', createdAt: new Date().toISOString() },
    games: {
      'ml-flow': {
        version: '1.0.0',
        levels,
        achievements: [],
      },
    },
  })
}

afterEach(() => {
  cleanup()
})

describe('ML Flow content', () => {
  it('has 12 levels in three chapters of four', () => {
    expect(ML_FLOW_TOTAL_LEVELS).toBe(12)
    expect(ML_FLOW_CHAPTERS).toHaveLength(3)
    expect(mlFlowLevels).toHaveLength(12)
    expect(mlFlowLevels.map((level) => level.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
    for (const chapter of ML_FLOW_CHAPTERS) {
      expect(mlFlowLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
  })

  it('gives every level three cases framed by a fictional dataset', () => {
    for (const level of mlFlowLevels) {
      expect(level.cases).toHaveLength(3)
      expect(level.dataset.columns).toHaveLength(3)
      expect(level.dataset.rows.length).toBeGreaterThanOrEqual(3)
      for (const row of level.dataset.rows) {
        expect(row).toHaveLength(level.dataset.columns.length)
      }
      expect(level.assumptions.length).toBeGreaterThan(0)
      expect(level.debrief.length).toBeGreaterThan(40)
      for (const testCase of level.cases) {
        expect(testCase.checks.length).toBeGreaterThan(0)
        for (const check of testCase.checks) {
          expect(check.message.length).toBeGreaterThan(20)
        }
      }
    }
    expect(new Set(mlFlowLevels.map((level) => level.dataset.id)).size).toBe(8)
  })

  it('uses four slots for levels and five for the boss, three options each', () => {
    for (const level of mlFlowLevels) {
      expect(level.slots).toHaveLength(level.boss ? 5 : 4)
      expect(new Set(level.slots.map((slot) => slot.id)).size).toBe(level.slots.length)
      for (const slot of level.slots) {
        expect(slot.options).toHaveLength(3)
        expect(new Set(slot.options.map((option) => option.id)).size).toBe(3)
        for (const option of slot.options) {
          expect(option.summary.length).toBeGreaterThan(10)
          expect(Number.isFinite(option.effect.quality)).toBe(true)
          expect(Number.isFinite(option.effect.costMonthly)).toBe(true)
        }
      }
    }
    expect(mlFlowLevels[11].boss).toBe(true)
    expect(mlFlowLevels[11].chapter).toBe(3)
  })

  it('solves every level inside its slots with a three-star run', () => {
    for (const { level, best } of bestByLevel) {
      expect(best, `level ${level.id} has no passing build`).not.toBeNull()
      if (!best) continue
      expect(isBuildComplete(level, best.build)).toBe(true)
      expect(Object.keys(best.build)).toHaveLength(level.slots.length)
      expect(best.simulation.passed).toBe(true)
      expect(best.simulation.stars).toBe(3)
      expect(best.simulation.score).toBeGreaterThanOrEqual(80)
      expect(best.simulation.score).toBeLessThanOrEqual(100)
      expect(best.simulation.costMonthly).toBe(estimateCost(level, best.build))
    }
  })

  it('keeps the simulation deterministic', () => {
    const level = mlFlowLevels[11]
    const best = bestByLevel[11].best
    expect(best).not.toBeNull()
    if (!best) return
    const first = simulateLevel(level, best.build)
    const second = simulateLevel(level, best.build)
    expect(second).toEqual(first)
  })
})

describe('ML Flow engine', () => {
  it('rejects an incomplete pipeline', () => {
    const level = mlFlowLevels[0]
    const simulation = simulateLevel(level, {})
    expect(simulation.complete).toBe(false)
    expect(simulation.stars).toBe(0)
    expect(simulation.passed).toBe(false)
    expect(simulation.failures[0]).toContain('не собран')
  })

  it('names concrete failures for a bad level 1 build', () => {
    const level = mlFlowLevels[0]
    const build: Build = {
      data: 'raw-drop',
      features: 'base-six',
      model: 'baseline',
      metric: 'accuracy',
    }
    const simulation = simulateLevel(level, build)
    const problems = simulation.cases.flatMap((testCase) => testCase.problems).join(' ')
    expect(simulation.passed).toBe(false)
    expect(simulation.stars).toBe(0)
    expect(problems).toContain('312 дублей')
    expect(problems).toContain('флага пропуска')
    expect(problems).toContain('Accuracy')
    expect(simulation.failures.length).toBeGreaterThan(0)
  })

  it('detects target leakage and train/test contamination', () => {
    const leakageLevel = mlFlowLevels[1]
    const leakageBuild: Build = {
      data: 'all-fields',
      features: 'basket',
      model: 'logreg',
      metric: 'roc-auc',
    }
    const leaks = detectLeaks(leakageLevel, leakageBuild)
    expect(leaks).toHaveLength(1)
    expect(leaks[0].note).toContain('refund_issued_at')
    expect(simulateLevel(leakageLevel, leakageBuild).passed).toBe(false)

    const contaminationLevel = mlFlowLevels[3]
    const contaminationBuild: Build = {
      data: 'smote-first',
      features: 'amount-hour',
      model: 'logreg-balanced',
      metric: 'pr-auc',
    }
    const contamination = detectLeaks(contaminationLevel, contaminationBuild)
    expect(contamination).toHaveLength(1)
    expect(contamination[0].note).toContain('SMOTE')
    expect(simulateLevel(contaminationLevel, contaminationBuild).passed).toBe(false)
  })

  it('assigns stars per run and keeps score in range', () => {
    expect(starsForScore(100)).toBe(3)
    expect(starsForScore(80)).toBe(3)
    expect(starsForScore(79)).toBe(2)
    expect(starsForScore(66)).toBe(2)
    expect(starsForScore(65)).toBe(1)
    expect(starsForScore(0)).toBe(1)

    const failed = simulateLevel(mlFlowLevels[0], {
      data: 'raw-drop',
      features: 'base-six',
      model: 'baseline',
      metric: 'accuracy',
    })
    expect(failed.stars).toBe(0)
    expect(failed.score).toBeGreaterThanOrEqual(0)
    expect(failed.score).toBeLessThanOrEqual(100)

    for (const { level, best } of bestByLevel) {
      expect(best).not.toBeNull()
      if (!best) continue
      expect(best.simulation.stars).toBeGreaterThanOrEqual(1)
      expect(best.simulation.stars).toBeLessThanOrEqual(3)
      expect(best.simulation.quality).toBeGreaterThanOrEqual(0)
      expect(best.simulation.quality).toBeLessThanOrEqual(100)
      expect(best.simulation.robustness).toBeGreaterThanOrEqual(0)
      expect(best.simulation.robustness).toBeLessThanOrEqual(100)
      expect(best.simulation.explanation).toBeGreaterThanOrEqual(0)
      expect(best.simulation.explanation).toBeLessThanOrEqual(100)
      expect(estimateCost(level, best.build)).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('ML Flow progress', () => {
  it('unlocks levels sequentially and tracks the next level', () => {
    let progress = createMlFlowProgress()
    expect(getMlFlowCompletedCount(progress)).toBe(0)
    expect(getMlFlowTotalStars(progress)).toBe(0)
    expect(getMlFlowNextLevel(progress)).toBe(1)
    expect(isMlFlowLevelUnlocked(progress, 1)).toBe(true)
    expect(isMlFlowLevelUnlocked(progress, 2)).toBe(false)
    expect(getMlFlowLevelProgress(progress, 2).status).toBe('locked')

    for (let levelId = 1; levelId <= 11; levelId += 1) {
      expect(isMlFlowLevelUnlocked(progress, levelId)).toBe(true)
      expect(isMlFlowLevelUnlocked(progress, levelId + 1)).toBe(false)
      progress = completeLevel(progress, levelId)
      expect(isMlFlowLevelUnlocked(progress, levelId + 1)).toBe(true)
      expect(getMlFlowNextLevel(progress)).toBe(levelId + 1)
    }

    expect(getMlFlowCompletedCount(progress)).toBe(11)
    expect(getMlFlowChapterCompleted(progress, 3)).toBe(3)
    expect(getMlFlowChapterStars(progress, 3)).toBe(9)
  })

  it('records failed attempts without overwriting a best pass', () => {
    let progress = createMlFlowProgress()
    progress = recordMlFlowRun(progress, 1, {
      passed: false,
      stars: 0,
      score: 0,
      costRatio: 1.4,
    })
    let level = getMlFlowLevelProgress(progress, 1)
    expect(level.status).toBe('in_progress')
    expect(level.attempts).toBe(1)
    expect(level.stars).toBe(0)
    expect(level.bestScore).toBe(0)
    expect(isMlFlowLevelUnlocked(progress, 2)).toBe(false)

    progress = recordMlFlowRun(progress, 1, {
      passed: true,
      stars: 2,
      score: 75,
      costRatio: 0.8,
    })
    level = getMlFlowLevelProgress(progress, 1)
    expect(level.status).toBe('completed')
    expect(level.attempts).toBe(2)
    expect(level.stars).toBe(2)
    expect(level.bestScore).toBe(75)
    expect(level.completedAt).not.toBeNull()

    progress = recordMlFlowRun(progress, 1, {
      passed: true,
      stars: 3,
      score: 91,
      costRatio: 0.9,
    })
    progress = recordMlFlowRun(progress, 1, {
      passed: true,
      stars: 1,
      score: 40,
      costRatio: 0.4,
    })
    level = getMlFlowLevelProgress(progress, 1)
    expect(level.attempts).toBe(4)
    expect(level.stars).toBe(3)
    expect(level.bestScore).toBe(91)
    expect(progress.games['ml-flow'].achievements).toContain('first-pipeline')
  })

  it('unlocks and labels achievements across all chapters', () => {
    let progress = createMlFlowProgress()
    for (let levelId = 1; levelId <= ML_FLOW_TOTAL_LEVELS; levelId += 1) {
      progress = completeLevel(progress, levelId)
    }
    const achievements = progress.games['ml-flow'].achievements
    expect(getMlFlowCompletedCount(progress)).toBe(12)
    expect(getMlFlowTotalStars(progress)).toBe(36)
    expect(getMlFlowChapterCompleted(progress, 1)).toBe(4)
    expect(getMlFlowChapterCompleted(progress, 2)).toBe(4)
    expect(getMlFlowChapterCompleted(progress, 3)).toBe(4)
    for (const id of [
      'first-pipeline',
      'data-hygiene',
      'model-tuner',
      'prod-ready',
      'boss-solver',
      'leak-hunter',
      'drift-ready',
      'budget-keeper',
      'three-star-pipeline',
      'perfect-flow',
    ]) {
      expect(achievements).toContain(id)
    }
  })

  it('exports, imports with BOM, merges best results and replaces cleanly', () => {
    let progress = createMlFlowProgress()
    progress = recordMlFlowRun(progress, 1, {
      passed: true,
      stars: 2,
      score: 75,
      costRatio: 0.8,
    })
    progress = recordMlFlowRun(progress, 2, {
      passed: true,
      stars: 1,
      score: 68,
      costRatio: 1.1,
    })

    const serialized = serializeMlFlowProgress(progress)
    const roundTrip = parseMlFlowProgress(serialized)
    expect(roundTrip.games).toEqual(progress.games)
    expect(roundTrip.player).toEqual(progress.player)
    expect(parseMlFlowProgress(`\uFEFF${serialized}`)).toEqual(roundTrip)
    expect(serialized).toContain('"schemaVersion": 1')
    expect(serialized).toContain('"app": "skillforge"')

    const incoming = createMlFlowProgress()
    const incomingWith = recordMlFlowRun(incoming, 1, {
      passed: true,
      stars: 3,
      score: 90,
      costRatio: 0.6,
    })
    const merged = mergeMlFlowProgress(progress, incomingWith)
    const mergedLevel1 = getMlFlowLevelProgress(merged, 1)
    expect(mergedLevel1.stars).toBe(3)
    expect(mergedLevel1.bestScore).toBe(90)
    expect(mergedLevel1.attempts).toBe(1)
    expect(mergedLevel1.status).toBe('completed')
    expect(getMlFlowLevelProgress(progress, 1).stars).toBe(2)

    const replaced = parseMlFlowProgress(serializeMlFlowProgress(incomingWith))
    expect(getMlFlowLevelProgress(replaced, 1).stars).toBe(3)
    expect(getMlFlowLevelProgress(replaced, 2).status).toBe('unlocked')
  })

  it('rejects invalid JSON and invalid schemas', () => {
    expect(() => parseMlFlowProgress('{')).toThrow('JSON')
    expect(() =>
      parseMlFlowProgress(
        JSON.stringify({ schemaVersion: 2, app: 'skillforge', games: {} }),
      ),
    ).toThrow('схемы')
    expect(() =>
      parseMlFlowProgress(JSON.stringify({ schemaVersion: 1, app: 'other', games: {} })),
    ).toThrow('SkillForge')
    expect(() =>
      parseMlFlowProgress(JSON.stringify({ schemaVersion: 1, app: 'skillforge' })),
    ).toThrow('games')
    expect(() => parseMlFlowProgress(JSON.stringify({ schemaVersion: 1, app: 'skillforge', games: {} }))).toThrow(
      'ML Flow',
    )

    const validLevel = {
      status: 'completed',
      stars: 2,
      bestScore: 80,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseMlFlowProgress(invalidProgress({ '13': validLevel }))).toThrow(
      'Неизвестный уровень',
    )
    expect(() => parseMlFlowProgress(invalidProgress({ '01': validLevel }))).toThrow(
      'Неизвестный уровень',
    )
    expect(() =>
      parseMlFlowProgress(invalidProgress({ '1': { ...validLevel, stars: 4 } })),
    ).toThrow('звёзды')
    expect(() =>
      parseMlFlowProgress(invalidProgress({ '1': { ...validLevel, bestScore: 101 } })),
    ).toThrow('score')
    expect(() =>
      parseMlFlowProgress(invalidProgress({ '1': { ...validLevel, attempts: -1 } })),
    ).toThrow('attempts')
    expect(() =>
      parseMlFlowProgress(invalidProgress({ '1': { ...validLevel, status: 'done' } })),
    ).toThrow('статус')
  })

  it('loads an empty profile when localStorage is corrupted', () => {
    window.localStorage.setItem(ML_FLOW_STORAGE_KEY, '{not json')
    const progress = loadMlFlowProgress()
    expect(getMlFlowCompletedCount(progress)).toBe(0)
    expect(isMlFlowLevelUnlocked(progress, 1)).toBe(true)
  })
})

describe('ML Flow app shell', () => {
  it('renders the hub with twelve level cards', () => {
    window.localStorage.clear()
    window.location.hash = '#/games/ml-flow'
    render(createElement(MlFlowApp))
    expect(
      screen.getByRole('heading', { level: 1, name: /Собери пайплайн/i }),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /Уровень 1: Пропуски в заявках/ }),
    ).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Уровень \d+:/ })).toHaveLength(12)
  })
})

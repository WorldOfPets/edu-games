// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import GameApp from '../../src/games/learning-loop/GameApp'
import {
  LEARNING_TOTAL_LEVELS,
  LEARNING_TOTAL_STARS,
  learningChapters,
  learningLevels,
} from '../../src/games/learning-loop/levels'
import {
  DAY_LABELS,
  describeLoop,
  emptyPlan,
  normalizePlan,
  simulateWeek,
  starsForCriteria,
} from '../../src/games/learning-loop/engine'
import type { WeekLevel, WeekMetrics, WeekPlan } from '../../src/games/learning-loop/types'
import {
  createLearningProgress,
  getLearningChapterCompleted,
  getLearningChapterStars,
  getLearningCompletedCount,
  getLearningLevelProgress,
  getLearningNextLevel,
  getLearningStreak,
  getLearningTotalStars,
  isLearningLevelUnlocked,
  mergeLearningProgress,
  parseLearningProgress,
  recordLearningAttempt,
  serializeLearningProgress,
} from '../../src/games/learning-loop/progress'

function fullPlans(level: WeekLevel): WeekPlan[] {
  const result: WeekPlan[] = []
  const chosen: string[] = []
  function walk() {
    if (chosen.length === level.slots) {
      result.push([...chosen])
      return
    }
    for (const card of level.hand) {
      if (chosen.includes(card.id)) continue
      chosen.push(card.id)
      walk()
      chosen.pop()
    }
  }
  walk()
  return result
}

function bestRun(level: WeekLevel) {
  let best = simulateWeek(level, emptyPlan(level))
  for (const plan of fullPlans(level)) {
    const run = simulateWeek(level, plan)
    if (run.stars > best.stars || (run.stars === best.stars && run.score > best.score)) {
      best = run
    }
  }
  return best
}

const METRIC_KEYS: Array<keyof WeekMetrics> = ['skill', 'retention', 'energy', 'consistency']

describe('learning loop content', () => {
  it('has 12 weeks in three chapters of four', () => {
    expect(LEARNING_TOTAL_LEVELS).toBe(12)
    expect(LEARNING_TOTAL_STARS).toBe(36)
    expect(learningChapters).toHaveLength(3)
    for (const chapter of learningChapters) {
      expect(learningLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(learningLevels.map((level) => level.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
  })

  it('gives every week a usable hand, slots and targets', () => {
    for (const level of learningLevels) {
      expect(level.title.length).toBeGreaterThan(4)
      expect(level.brief.length).toBeGreaterThan(100)
      expect(level.objective.length).toBeGreaterThan(20)
      expect(level.rule.length).toBeGreaterThan(10)
      expect(level.debrief.length).toBeGreaterThan(60)
      expect(level.hint.length).toBeGreaterThan(30)
      expect([3, 4]).toContain(level.slots)
      expect(level.slotDays).toHaveLength(level.slots)
      expect(new Set(level.slotDays).size).toBe(level.slots)
      expect([...level.slotDays].sort((a, b) => a - b)).toEqual(level.slotDays)
      for (const day of level.slotDays) {
        expect(day).toBeGreaterThanOrEqual(0)
        expect(day).toBeLessThanOrEqual(6)
        expect(DAY_LABELS[day]).toBeTruthy()
      }
      expect(level.hand.length).toBeGreaterThanOrEqual(6)
      expect(new Set(level.hand.map((card) => card.id)).size).toBe(level.hand.length)
      for (const card of level.hand) {
        expect(card.title.length).toBeGreaterThan(3)
        expect(card.detail.length).toBeGreaterThan(15)
        for (const key of METRIC_KEYS) {
          expect(Number.isFinite(card.effect[key])).toBe(true)
        }
        expect(card.minutes).toBeGreaterThanOrEqual(0)
      }
      for (const key of METRIC_KEYS) {
        expect(level.baseline[key]).toBeGreaterThanOrEqual(0)
        expect(level.baseline[key]).toBeLessThanOrEqual(100)
      }
      expect(level.targets.skill).toBeGreaterThanOrEqual(level.baseline.skill)
      expect(level.targets.retention).toBeGreaterThan(0)
      expect(level.targets.consistency).toBeGreaterThan(0)
      expect(level.targets.efficiency).toBeGreaterThan(0)
      expect(level.targets.par).toBeGreaterThan(0)
      expect(level.dueReviews).toBeGreaterThanOrEqual(0)
    }
  })

  it('puts the boss, exam and key actions where the chapters need them', () => {
    expect(learningLevels.filter((level) => level.boss)).toHaveLength(1)
    const boss = learningLevels[11]
    expect(boss.boss?.title).toBe('12-недельный экзамен')
    expect(boss.examCardId).toBe('exam')
    expect(boss.hand.some((card) => card.id === 'exam')).toBe(true)
    expect(learningLevels.slice(0, 11).every((level) => level.examCardId === undefined)).toBe(true)

    expect(learningLevels[3].requiredCardId).toBe('project')
    expect(learningLevels[6].requiredCardId).toBe('project')
    expect(learningLevels[10].requiredCardId).toBe('project')
    expect(learningLevels[2].minReviews).toBe(2)
    expect(learningLevels[5].minReviews).toBe(2)
    expect(learningLevels[8].gainMultiplier).toBeLessThan(1)
  })
})

describe('learning loop engine', () => {
  it('solves every week with three stars using a real plan', () => {
    for (const level of learningLevels) {
      const best = bestRun(level)
      expect(best.goalMet, `week ${level.id} should be solvable`).toBe(true)
      expect(best.stars, `week ${level.id} should reach 3 stars`).toBe(3)
      expect(best.criteria.retention).toBe(true)
      expect(best.criteria.consistency).toBe(true)
      expect(best.criteria.efficiency).toBe(true)
      expect(best.score).toBeGreaterThanOrEqual(80)
    }
  })

  it('fails an empty week and a week without its key action', () => {
    for (const level of learningLevels) {
      const blank = simulateWeek(level, emptyPlan(level))
      expect(blank.goalMet).toBe(false)
      expect(blank.stars).toBe(0)
    }

    const projectWeek = learningLevels[3]
    const noProject = projectWeek.hand
      .filter((card) => card.id !== 'project')
      .slice(0, projectWeek.slots)
      .map((card) => card.id)
    const result = simulateWeek(projectWeek, noProject)
    expect(result.goalMet).toBe(false)

    const earlyProject = simulateWeek(projectWeek, ['project', 'theory', 'practice', 'teach'])
    expect(earlyProject.goalMet).toBe(false)
    expect(earlyProject.verdict).toMatch(/Ключевое действие/i)

    const boss = learningLevels[11]
    const noExam = boss.hand
      .filter((card) => card.id !== 'exam')
      .slice(0, boss.slots)
      .map((card) => card.id)
    const bossResult = simulateWeek(boss, noExam)
    expect(bossResult.goalMet).toBe(false)
    expect(bossResult.examPlaced).toBe(false)
    expect(bossResult.headline).toBe('Экзамен остался в руке')
  })

  it('is deterministic for the same plan', () => {
    const level = learningLevels[5]
    const plan: WeekPlan = ['theory', 'recall', 'errors', 'rest']
    const first = simulateWeek(level, plan)
    const second = simulateWeek(level, plan)
    expect(first).toEqual(second)
    expect(first.days).toHaveLength(7)
    expect(first.efficiency).toBe(second.efficiency)
    expect(first.final).toEqual(second.final)
  })

  it('normalizes duplicate and unknown cards without mutating the level', () => {
    const level = learningLevels[0]
    const plan: WeekPlan = ['theory', 'theory', 'unknown-card']
    expect(normalizePlan(level, plan)).toEqual(['theory', null, null])
    expect(level.hand).toHaveLength(6)
  })

  it('moves the board forward day by day', () => {
    const level = learningLevels[0]
    const run = simulateWeek(level, ['theory', 'practice', 'recall'])
    expect(run.days.map((day) => day.day)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(run.days[0].skill).toBeGreaterThan(level.baseline.skill)
    expect(run.final.skill).toBeGreaterThanOrEqual(run.days[5].skill)
    expect(run.log.length).toBeGreaterThan(3)
  })
})

describe('spaced repetition', () => {
  it('rewards two review points separated by an interval', () => {
    const level = learningLevels[1]
    const crammed = simulateWeek(level, ['recall', 'errors', 'rest', 'theory'])
    const spaced = simulateWeek(level, ['recall', 'rest', 'errors', 'theory'])
    expect(crammed.crammed).toBe(true)
    expect(spaced.spaced).toBe(true)
    expect(spaced.final.retention).toBeGreaterThan(crammed.final.retention)
    expect(spaced.reviewEchoes).toBe(crammed.reviewEchoes)
  })

  it('describes the loop and schedules return days', () => {
    const level = learningLevels[5]
    const plan: WeekPlan = ['theory', 'recall', 'errors', 'rest']
    const loop = describeLoop(level, plan)
    expect(loop.reviewDays.map((point) => point.day)).toEqual([2, 4])
    expect(loop.gap).toBe(2)
    expect(loop.spaced).toBe(true)
    expect(loop.echoDays).toEqual([3, 5])
    expect(loop.status).toMatch(/петля работает/i)
  })

  it('resurfaces missed reviews when the loop is empty', () => {
    const level = learningLevels[2]
    const missed = simulateWeek(level, ['theory', 'practice', 'rest'])
    const closed = simulateWeek(level, ['recall', 'errors', 'rest'])
    expect(level.dueReviews).toBe(2)
    expect(missed.missedReviews).toBe(2)
    expect(closed.missedReviews).toBe(0)
    expect(closed.final.retention).toBeGreaterThan(missed.final.retention)
    expect(describeLoop(level, ['theory', 'practice', 'rest']).status).toMatch(/не замкнута/i)
  })

  it('gives earlier reviews more returns inside the week', () => {
    const level = learningLevels[0]
    const early = simulateWeek(level, ['recall', 'theory', 'practice'])
    const late = simulateWeek(level, ['theory', 'practice', 'recall'])
    expect(early.reviewEchoes).toBeGreaterThan(late.reviewEchoes)
    expect(early.final.retention).toBeGreaterThan(late.final.retention)
  })
})

describe('energy and burnout', () => {
  it('burns out on a week of heavy cards and never goes below zero', () => {
    const level = learningLevels[7]
    const run = simulateWeek(level, ['allnighter', 'practice', 'errors', 'recall'])
    expect(run.burnout).toBe(true)
    expect(run.goalMet).toBe(false)
    expect(run.stars).toBe(0)
    expect(run.final.energy).toBe(0)
    expect(run.days.length).toBeLessThan(7)
    expect(run.score).toBeLessThanOrEqual(34)
  })

  it('keeps a sensible plan alive through the week', () => {
    const level = learningLevels[7]
    const run = simulateWeek(level, ['rest', 'theory', 'practice', 'recall'])
    expect(run.burnout).toBe(false)
    expect(run.goalMet).toBe(true)
    expect(run.final.energy).toBeGreaterThan(0)
    expect(run.final.energy).toBeLessThanOrEqual(100)
  })

  it('reduces effects when practice starts below 30 energy', () => {
    const base = learningLevels[7]
    const plan: WeekPlan = ['practice', 'recall', 'errors', 'rest']
    const low = { ...base, baseline: { ...base.baseline, energy: 34 } }
    const high = { ...base, baseline: { ...base.baseline, energy: 70 } }
    const tired = simulateWeek(low, plan)
    const rested = simulateWeek(high, plan)
    expect(tired.producedSkill).toBeLessThan(rested.producedSkill)
    expect(tired.final.energy).toBeLessThan(rested.final.energy)
    expect(tired.log.some((entry) => entry.text.includes('без сил'))).toBe(true)
  })
})

describe('scoring and stars', () => {
  it('maps goal and criteria to stars at every boundary', () => {
    const none = { retention: false, consistency: false, efficiency: false }
    const retention = { retention: true, consistency: false, efficiency: false }
    const two = { retention: true, consistency: true, efficiency: false }
    const all = { retention: true, consistency: true, efficiency: true }
    expect(starsForCriteria(false, all)).toBe(0)
    expect(starsForCriteria(true, none)).toBe(1)
    expect(starsForCriteria(true, retention)).toBe(1)
    expect(starsForCriteria(true, two)).toBe(2)
    expect(starsForCriteria(true, all)).toBe(3)
  })

  it('caps failed and burned-out scores', () => {
    const level = learningLevels[0]
    const empty = simulateWeek(level, emptyPlan(level))
    expect(empty.score).toBeLessThanOrEqual(58)
    expect(empty.headline).toMatch(/Цель|Ключевое/)

    const burned = simulateWeek(learningLevels[7], ['allnighter', 'practice', 'errors', 'recall'])
    expect(burned.score).toBeLessThanOrEqual(34)
    expect(burned.headline).toBe('Выгорание на неделе')
  })

  it('keeps all final metrics in range on every solvable win', () => {
    for (const level of learningLevels) {
      const run = bestRun(level)
      for (const key of METRIC_KEYS) {
        expect(run.final[key]).toBeGreaterThanOrEqual(0)
        expect(run.final[key]).toBeLessThanOrEqual(100)
      }
      expect(run.efficiency).toBeGreaterThanOrEqual(0)
      expect(run.efficiency).toBeLessThanOrEqual(100)
      expect(run.score).toBeGreaterThanOrEqual(0)
      expect(run.score).toBeLessThanOrEqual(100)
    }
  })
})

describe('learning loop progress', () => {
  it('starts with week 1 open and week 2 locked', () => {
    const progress = createLearningProgress()
    expect(isLearningLevelUnlocked(progress, 1)).toBe(true)
    expect(isLearningLevelUnlocked(progress, 2)).toBe(false)
    expect(getLearningLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getLearningLevelProgress(progress, 2).status).toBe('locked')
    expect(getLearningCompletedCount(progress)).toBe(0)
    expect(getLearningNextLevel(progress)).toBe(1)
    expect(getLearningStreak(progress)).toBe(0)
  })

  it('records attempts, unlocks the next week and opens the first achievement', () => {
    let progress = createLearningProgress()
    progress = recordLearningAttempt(progress, 1, 3, 92)
    expect(getLearningCompletedCount(progress)).toBe(1)
    expect(getLearningTotalStars(progress)).toBe(3)
    expect(isLearningLevelUnlocked(progress, 2)).toBe(true)
    expect(getLearningNextLevel(progress)).toBe(2)
    expect(getLearningLevelProgress(progress, 1).attempts).toBe(1)
    expect(getLearningLevelProgress(progress, 1).bestScore).toBe(92)
    expect(getLearningStreak(progress)).toBe(1)
    expect(progress.games['learning-loop'].achievements).toContain('first-week')

    progress = recordLearningAttempt(progress, 1, 1, 70)
    const week = getLearningLevelProgress(progress, 1)
    expect(week.stars).toBe(3)
    expect(week.bestScore).toBe(92)
    expect(week.attempts).toBe(2)
  })

  it('counts a failed attempt without completing the week', () => {
    let progress = createLearningProgress()
    progress = recordLearningAttempt(progress, 1, 0, 41)
    const week = getLearningLevelProgress(progress, 1)
    expect(week.attempts).toBe(1)
    expect(week.stars).toBe(0)
    expect(week.status).toBe('unlocked')
    expect(getLearningCompletedCount(progress)).toBe(0)
    expect(isLearningLevelUnlocked(progress, 2)).toBe(false)
  })

  it('opens chapter, semester and perfect-run achievements', () => {
    let progress = createLearningProgress()
    for (let levelId = 1; levelId <= 12; levelId += 1) {
      progress = recordLearningAttempt(progress, levelId, 3, 95)
    }
    expect(getLearningCompletedCount(progress)).toBe(12)
    expect(getLearningTotalStars(progress)).toBe(36)
    expect(getLearningChapterCompleted(progress, 1)).toBe(4)
    expect(getLearningChapterStars(progress, 3)).toBe(12)
    expect(getLearningStreak(progress)).toBe(12)
    expect(progress.games['learning-loop'].achievements).toEqual(
      expect.arrayContaining([
        'first-week',
        'goal-setter',
        'loop-builder',
        'calm-finish',
        'exam-passed',
        'semester',
        'three-star-exam',
        'perfect-loop',
      ]),
    )
  })

  it('round-trips export and import, including a UTF-8 BOM', () => {
    let progress = createLearningProgress()
    progress = recordLearningAttempt(progress, 1, 2, 88)
    progress = recordLearningAttempt(progress, 2, 3, 95)
    const serialized = serializeLearningProgress(progress)
    const imported = parseLearningProgress(`\uFEFF${serialized}`)
    expect(imported.schemaVersion).toBe(1)
    expect(imported.games['learning-loop'].levels['1'].stars).toBe(2)
    expect(imported.games['learning-loop'].levels['1'].bestScore).toBe(88)
    expect(imported.games['learning-loop'].levels['1'].attempts).toBe(1)
    expect(imported.games['learning-loop'].levels['2'].stars).toBe(3)
    expect(imported.games['learning-loop'].achievements).toContain('first-week')
  })

  it('merges best results and achievements without losing progress', () => {
    let current = createLearningProgress()
    current = recordLearningAttempt(current, 1, 3, 100)
    let incoming = createLearningProgress()
    incoming = recordLearningAttempt(incoming, 1, 1, 70)
    for (let levelId = 2; levelId <= 5; levelId += 1) {
      incoming = recordLearningAttempt(incoming, levelId, 2, 80)
    }
    const merged = mergeLearningProgress(current, incoming)
    expect(merged.games['learning-loop'].levels['1'].stars).toBe(3)
    expect(merged.games['learning-loop'].levels['1'].bestScore).toBe(100)
    expect(merged.games['learning-loop'].levels['5'].stars).toBe(2)
    expect(getLearningCompletedCount(merged)).toBe(5)
    expect(merged.games['learning-loop'].achievements).toContain('goal-setter')
  })

  it('rejects an unsupported schema, broken JSON and invalid week data', () => {
    const raw = JSON.parse(serializeLearningProgress(createLearningProgress()))
    raw.schemaVersion = 2
    expect(() => parseLearningProgress(JSON.stringify(raw))).toThrow(/версия/i)
    expect(() => parseLearningProgress('{')).toThrow(/JSON/i)

    const invalidStars = JSON.parse(serializeLearningProgress(createLearningProgress()))
    invalidStars.games['learning-loop'].levels['1'] = {
      status: 'completed',
      stars: 4,
      bestScore: 100,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseLearningProgress(JSON.stringify(invalidStars))).toThrow(/звёзды/i)

    const invalidKey = JSON.parse(serializeLearningProgress(createLearningProgress()))
    invalidKey.games['learning-loop'].levels['13'] = {
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseLearningProgress(JSON.stringify(invalidKey))).toThrow(/неделя/i)

    const invalidStatus = JSON.parse(serializeLearningProgress(createLearningProgress()))
    invalidStatus.games['learning-loop'].levels['1'] = {
      status: 'maybe',
      stars: 1,
      bestScore: 50,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseLearningProgress(JSON.stringify(invalidStatus))).toThrow(/статус/i)

    const invalidAttempts = JSON.parse(serializeLearningProgress(createLearningProgress()))
    invalidAttempts.games['learning-loop'].levels['1'] = {
      status: 'unlocked',
      stars: 0,
      bestScore: 0,
      attempts: -2,
      completedAt: null,
    }
    expect(() => parseLearningProgress(JSON.stringify(invalidAttempts))).toThrow(/attempts/i)

    const invalidScore = JSON.parse(serializeLearningProgress(createLearningProgress()))
    invalidScore.games['learning-loop'].levels['1'] = {
      status: 'completed',
      stars: 1,
      bestScore: 101,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseLearningProgress(JSON.stringify(invalidScore))).toThrow(/score/i)
  })
})

describe('learning loop screens', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
  })

  function prepareBrowser() {
    window.localStorage.clear()
    Object.defineProperty(window, 'scrollTo', { configurable: true, value: vi.fn() })
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    })
  }

  it('renders the semester map with chapters and the first week open', () => {
    prepareBrowser()
    window.location.hash = '#/games/learning-loop'
    render(createElement(GameApp))
    expect(screen.getByRole('heading', { level: 1, name: /Двенадцать недель/ })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'Цель и время' })).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /Неделя 1: Цель, а не желание\. Доступна\./ }),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /Неделя 2: Час, которого нет\. Закрыта\./ }),
    ).toBeTruthy()
    expect(screen.getByText(/Дерево навыка/)).toBeTruthy()
  })

  it('renders a week board with calendar, loop and practice cards', () => {
    prepareBrowser()
    window.location.hash = '#/games/learning-loop/play/1'
    render(createElement(GameApp))
    expect(screen.getByRole('heading', { level: 1, name: 'Цель, а не желание' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Доска недели' })).toBeTruthy()
    expect(screen.getByText('Петля повторений')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Карточка: Практика 45 минут/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Прожить неделю' })).toBeTruthy()
  })

  it('plays a winning week and saves three stars', async () => {
    prepareBrowser()
    window.location.hash = '#/games/learning-loop/play/1'
    render(createElement(GameApp))

    fireEvent.click(screen.getByRole('button', { name: /Карточка: Разбор темы/ }))
    fireEvent.click(screen.getByRole('button', { name: /Понедельник: пустой слот/ }))
    fireEvent.click(screen.getByRole('button', { name: /Карточка: Практика 45 минут/ }))
    fireEvent.click(screen.getByRole('button', { name: /Среда: пустой слот/ }))
    fireEvent.click(screen.getByRole('button', { name: /Карточка: Сон и прогулка/ }))
    fireEvent.click(screen.getByRole('button', { name: /Пятница: пустой слот/ }))

    fireEvent.click(screen.getByRole('button', { name: 'Прожить неделю' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Неделя собрана' })).toBeTruthy()
    })
    await waitFor(() => {
      const saved = window.localStorage.getItem('skillforge.learning-loop.v1')
      expect(saved).toContain('"stars": 3')
      expect(saved).toContain('"status": "completed"')
    })
    expect(screen.getAllByRole('img', { name: '3 из 3 звёзд' }).length).toBeGreaterThan(0)
  })

  it('falls back to the map for a locked week', () => {
    prepareBrowser()
    window.location.hash = '#/games/learning-loop/play/5'
    render(createElement(GameApp))
    expect(screen.getByRole('heading', { level: 1, name: /Двенадцать недель/ })).toBeTruthy()
  })
})

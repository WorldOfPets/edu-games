import { describe, expect, it } from 'vitest'
import {
  CB_CHAPTERS,
  CB_ROLE_CAST,
  CB_TOTAL_LEVELS,
  CB_TOTAL_STARS,
  crisisBridgeLevels,
} from '../../src/games/crisis-bridge/levels'
import {
  bestOption,
  evaluateLevel,
  evaluateRun,
  isOptionAvailable,
  knownFactIds,
  knowledgeFor,
  maskTimelineForRole,
  metricsForSteps,
  minutesForSteps,
  stepsFromParts,
} from '../../src/games/crisis-bridge/engine'
import {
  CB_GAME_ID,
  CB_STORAGE_KEY,
  createCrisisProgress,
  getCrisisChapterCompleted,
  getCrisisChapterStars,
  getCrisisCompletedCount,
  getCrisisLevelProgress,
  getCrisisNextLevel,
  getCrisisTotalStars,
  isCrisisLevelUnlocked,
  mergeCrisisProgress,
  parseCrisisProgress,
  recordCrisisAttempt,
  serializeCrisisProgress,
} from '../../src/games/crisis-bridge/progress'
import {
  FACT_KINDS,
  METRIC_KEYS,
  ROLE_IDS,
  type Choice,
  type CrisisLevel,
  type CrisisResult,
  type Handoff,
  type HandoffTarget,
  type Quality,
  type RunStep,
} from '../../src/games/crisis-bridge/types'

function choicesFor(level: CrisisLevel, quality: Quality): Choice[] {
  return level.decisions.map((decision) => {
    const option = decision.options.find((item) => item.quality === quality)
    if (!option) throw new Error(`Level ${level.id} has no ${quality} option`)
    return { decisionId: decision.id, optionId: option.id }
  })
}

function usefulTargetFor(
  level: CrisisLevel,
  factId: string,
  role: (typeof ROLE_IDS)[number],
): HandoffTarget {
  const fact = level.facts.find((item) => item.id === factId)
  if (!fact) throw new Error(`Missing fact ${factId} on level ${level.id}`)
  const target = fact.targets.find(
    (item) => item.role === role && item.quality === 'useful',
  )
  if (!target) throw new Error(`No useful ${factId} → ${role} on level ${level.id}`)
  return target
}

function bestRun(level: CrisisLevel): RunStep[] {
  const steps: RunStep[] = []
  const handoffs: Handoff[] = []

  for (const decision of level.decisions) {
    const option = bestOption(decision)
    if (!option) throw new Error(`Level ${level.id} has no best option`)
    if (
      option.requiresFact &&
      !knownFactIds(level, decision.role, handoffs).has(option.requiresFact)
    ) {
      const fact = level.facts.find((item) => item.id === option.requiresFact)
      if (!fact) throw new Error(`Missing required fact ${option.requiresFact}`)
      usefulTargetFor(level, fact.id, decision.role)
      steps.push({ kind: 'handoff', factId: fact.id, to: decision.role })
      handoffs.push({ factId: fact.id, to: decision.role })
    }
    steps.push({
      kind: 'choice',
      decisionId: decision.id,
      optionId: option.id,
    })
  }

  return steps
}

function bestResult(level: CrisisLevel): CrisisResult {
  return evaluateRun(level, bestRun(level))
}

function findHarmfulTarget(level: CrisisLevel): {
  factId: string
  target: HandoffTarget
} {
  for (const fact of level.facts) {
    const target = fact.targets.find((item) => item.quality === 'harmful')
    if (target) return { factId: fact.id, target }
  }
  throw new Error(`Level ${level.id} has no harmful handoff target`)
}

describe('crisis bridge levels', () => {
  it('has 12 scenarios, 3 chapters of 4 and one boss', () => {
    expect(CB_TOTAL_LEVELS).toBe(12)
    expect(CB_TOTAL_STARS).toBe(36)
    expect(CB_CHAPTERS).toHaveLength(3)
    expect(crisisBridgeLevels).toHaveLength(12)
    for (const chapter of CB_CHAPTERS) {
      expect(crisisBridgeLevels.filter((level) => level.chapter === chapter.id)).toHaveLength(
        4,
      )
    }
    expect(crisisBridgeLevels.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    expect(crisisBridgeLevels[11].boss).toBe(true)
    expect(crisisBridgeLevels[11].timeBudget).toBeLessThanOrEqual(15)
    expect(crisisBridgeLevels[11].decisions).toHaveLength(5)
    expect(crisisBridgeLevels.slice(0, 11).every((level) => !level.boss)).toBe(true)
  })

  it('gives every scenario three roles, hidden facts and 3–5 decisions', () => {
    for (const level of crisisBridgeLevels) {
      expect(Object.keys(level.roles).sort()).toEqual([...ROLE_IDS].sort())
      expect(level.timeBudget).toBeGreaterThan(0)
      expect(level.brief.length).toBeGreaterThan(120)
      expect(level.debrief.length).toBeGreaterThan(40)
      expect(level.facts.length).toBeGreaterThanOrEqual(4)
      expect(level.decisions.length).toBeGreaterThanOrEqual(3)
      expect(level.decisions.length).toBeLessThanOrEqual(5)

      for (const role of ROLE_IDS) {
        expect(CB_ROLE_CAST[role].name.length).toBeGreaterThan(2)
        expect(level.roles[role].sees.length).toBeGreaterThan(10)
        expect(level.roles[role].blind.length).toBeGreaterThan(10)
        expect(level.facts.some((fact) => fact.owner === role)).toBe(true)
      }

      const factIds = new Set<string>()
      for (const fact of level.facts) {
        expect(factIds.has(fact.id)).toBe(false)
        factIds.add(fact.id)
        expect(FACT_KINDS).toContain(fact.kind)
        expect(ROLE_IDS).toContain(fact.owner)
        expect(fact.detail.length).toBeGreaterThan(30)
        expect(fact.targets.length).toBeGreaterThan(0)

        for (const target of fact.targets) {
          expect(ROLE_IDS).toContain(target.role)
          expect(target.role).not.toBe(fact.owner)
          expect(target.minutes).toBeGreaterThan(0)
          expect(['useful', 'noise', 'harmful']).toContain(target.quality)
          expect(target.note.length).toBeGreaterThan(20)
          for (const key of Object.keys(target.effects ?? {})) {
            expect(METRIC_KEYS).toContain(key)
          }
        }
      }

      expect(
        level.facts.some((fact) =>
          fact.targets.some((target) => target.quality !== 'useful'),
        ),
      ).toBe(true)

      for (const key of METRIC_KEYS) {
        expect(level.initialMetrics[key]).toBeGreaterThanOrEqual(0)
        expect(level.initialMetrics[key]).toBeLessThanOrEqual(100)
      }

      const decisionIds = new Set<string>()
      let hasCommunication = false
      let hasEscalation = false
      for (const decision of level.decisions) {
        expect(decisionIds.has(decision.id)).toBe(false)
        decisionIds.add(decision.id)
        expect(ROLE_IDS).toContain(decision.role)
        expect(decision.prompt.length).toBeGreaterThan(10)
        expect(decision.context.length).toBeGreaterThan(20)
        expect(decision.options.length).toBeGreaterThanOrEqual(3)
        expect(decision.options.length).toBeLessThanOrEqual(4)
        expect(decision.options.filter((option) => option.quality === 'best')).toHaveLength(1)

        const optionIds = new Set<string>()
        for (const option of decision.options) {
          expect(optionIds.has(option.id)).toBe(false)
          optionIds.add(option.id)
          expect(option.minutes).toBeGreaterThanOrEqual(0)
          expect(option.feedback.length).toBeGreaterThan(30)
          expect(Object.keys(option.effects).length).toBeGreaterThan(0)
          for (const key of Object.keys(option.effects)) {
            expect(METRIC_KEYS).toContain(key)
          }
          if (option.requiresFact) {
            expect(factIds.has(option.requiresFact)).toBe(true)
          }
          for (const tag of option.tags ?? []) {
            if (tag === 'communication') hasCommunication = true
            if (tag === 'escalation') hasEscalation = true
          }
        }
      }
      expect(hasCommunication).toBe(true)
      expect(hasEscalation).toBe(true)
    }
  })

  it('has a reachable best path with three stars inside the budget', () => {
    for (const level of crisisBridgeLevels) {
      const result = bestResult(level)
      expect(result.failed, `Level ${level.id} failed: ${result.failureReasons.join(' ')}`).toBe(
        false,
      )
      expect(result.correct, `Level ${level.id} correct`).toBe(level.decisions.length)
      expect(result.minutesUsed, `Level ${level.id} time`).toBeLessThanOrEqual(
        level.timeBudget,
      )
      expect(result.usefulHandoffs, `Level ${level.id} handoffs`).toBeGreaterThanOrEqual(1)
      expect(result.bridgeAccuracy).toBe(100)
      expect(result.score, `Level ${level.id} score`).toBeGreaterThanOrEqual(82)
      expect(result.stars).toBe(3)
      expect(result.passed).toBe(true)
      expect(result.outcomeKey).toBe('bridged')
    }
  })

  it('fails an all-bad path without handoffs', () => {
    for (const level of crisisBridgeLevels) {
      const result = evaluateLevel(level, choicesFor(level, 'bad'), [])
      expect(result.failed, `Level ${level.id} should fail`).toBe(true)
      expect(result.failureReasons.length).toBeGreaterThan(0)
      expect(result.stars).toBe(0)
      expect(result.score).toBeLessThanOrEqual(45)
      expect(result.passed).toBe(false)
    }
  })
})

describe('crisis bridge engine', () => {
  it('hides facts until they are handed to a role', () => {
    const level = crisisBridgeLevels[0]
    const decision = level.decisions[1]
    const option = bestOption(decision)
    expect(option?.requiresFact).toBeTruthy()
    expect(decision.role).toBe('engineer')
    if (!option) throw new Error('Level 1 has no best engineer option')

    const fact = level.facts.find((item) => item.id === option.requiresFact)
    expect(fact?.owner).toBe('commander')
    expect(knowledgeFor(level, 'engineer', []).some((item) => item.id === fact?.id)).toBe(
      false,
    )
    expect(isOptionAvailable(level, decision, option, [])).toBe(false)

    const handoff: Handoff = { factId: fact?.id ?? '', to: 'engineer' }
    expect(isOptionAvailable(level, decision, option, [handoff])).toBe(true)
    expect(
      knowledgeFor(level, 'engineer', [handoff]).some((item) => item.id === fact?.id),
    ).toBe(true)

    const choice: Choice = { decisionId: decision.id, optionId: option.id }
    const before = evaluateRun(level, [
      { kind: 'choice', decisionId: choice.decisionId, optionId: choice.optionId },
    ])
    expect(before.correct).toBe(0)
    expect(before.failed).toBe(true)

    const after = evaluateRun(level, [
      { kind: 'handoff', factId: handoff.factId, to: handoff.to },
      { kind: 'choice', decisionId: choice.decisionId, optionId: choice.optionId },
    ])
    expect(after.correct).toBe(1)
  })

  it('applies handoff time and metric effects, including harmful sharing', () => {
    const level = crisisBridgeLevels[0]
    const { factId, target } = findHarmfulTarget(level)
    const steps: RunStep[] = [{ kind: 'handoff', factId, to: target.role }]
    const before = metricsForSteps(level, [])
    const after = metricsForSteps(level, steps)
    expect(minutesForSteps(level, steps)).toBe(target.minutes)

    const effectKeys = Object.keys(target.effects ?? {})
    expect(effectKeys.length).toBeGreaterThan(0)
    for (const key of effectKeys) {
      const metricKey = key as (typeof METRIC_KEYS)[number]
      expect(after[metricKey]).not.toBe(before[metricKey])
    }

    const result = evaluateRun(level, steps)
    expect(result.harmfulHandoffs).toBe(1)
    expect(result.usefulHandoffs).toBe(0)
    expect(result.bridgeAccuracy).toBe(0)
    expect(result.handoffReviews[0].quality).toBe('harmful')
    expect(result.minutesUsed).toBe(target.minutes)
  })

  it('rewards useful handoffs and ignores redundant sharing', () => {
    const level = crisisBridgeLevels[1]
    const fact = level.facts[0]
    const target = fact.targets.find((item) => item.quality === 'useful')
    expect(target).toBeTruthy()
    const handoff: Handoff = { factId: fact.id, to: target?.role ?? 'commander' }
    const once = evaluateRun(level, [{ kind: 'handoff', ...handoff }])
    expect(once.usefulHandoffs).toBe(1)
    expect(once.bridgeAccuracy).toBe(100)

    const twice = evaluateRun(level, [
      { kind: 'handoff', ...handoff },
      { kind: 'handoff', ...handoff },
    ])
    expect(twice.usefulHandoffs).toBe(1)
    expect(twice.failed).toBe(true)
    expect(twice.failureReasons.some((reason) => /факт/i.test(reason))).toBe(true)
  })

  it('builds a deterministic timeline without random events', () => {
    const level = crisisBridgeLevels[5]
    const steps = bestRun(level)
    const first = evaluateRun(level, steps)
    const second = evaluateRun(level, steps)
    expect(first).toEqual(second)
    expect(first.timeline).toHaveLength(steps.length)
    expect(first.timeline.every((entry) => entry.at.length > 0)).toBe(true)
    expect(first.timeline.at(-1)?.minutes).toBe(first.minutesUsed)
    expect(first.timeline.some((entry) => entry.kind === 'handoff')).toBe(true)
    expect(first.timeline.some((entry) => entry.kind === 'decision')).toBe(true)
  })

  it('masks handoff titles from roles that do not hold the fact', () => {
    const level = crisisBridgeLevels[0]
    const fact = level.facts[0]
    const handoff: Handoff = { factId: fact.id, to: 'commander' }
    const run = evaluateRun(level, [{ kind: 'handoff', ...handoff }])

    const commanderView = maskTimelineForRole(level, 'commander', [handoff], run.timeline)
    expect(commanderView[0].title).toContain(fact.title)

    const engineerView = maskTimelineForRole(level, 'engineer', [handoff], run.timeline)
    expect(engineerView[0].title).toContain(fact.title)

    const commsView = maskTimelineForRole(level, 'comms', [handoff], run.timeline)
    expect(commsView[0].title).toBe('Факт передан другой роли')
    expect(commsView[0].detail).toMatch(/скрыто/i)
    expect(commsView[0].title).not.toContain(fact.title)
  })

  it('scores stars and caps failed runs', () => {
    const level = crisisBridgeLevels[0]
    const best = bestResult(level)
    const weak = evaluateLevel(level, choicesFor(level, 'bad'), [])
    expect(best.score).toBeGreaterThan(weak.score)
    expect(best.stars).toBe(3)
    expect(weak.stars).toBe(0)
    expect(weak.score).toBeLessThanOrEqual(45)
    expect(weak.outcomeKey).toBe('failed')
    expect(weak.dimensions).toHaveLength(6)
  })

  it('reports overtime as a failure', () => {
    const level = crisisBridgeLevels[0]
    const result = evaluateLevel(level, choicesFor(level, 'bad'), [])
    expect(result.overtime).toBeGreaterThan(0)
    expect(result.failureReasons.some((reason) => /Бюджет времени/i.test(reason))).toBe(
      true,
    )
  })

  it('keeps the run deterministic when parts are evaluated in one batch', () => {
    const level = crisisBridgeLevels[3]
    const steps = bestRun(level)
    const choices = steps.flatMap((step) =>
      step.kind === 'choice'
        ? [{ decisionId: step.decisionId, optionId: step.optionId }]
        : [],
    )
    const handoffs = steps.flatMap((step) =>
      step.kind === 'handoff' ? [{ factId: step.factId, to: step.to }] : [],
    )
    const batched = evaluateLevel(level, choices, handoffs)
    const sequential = evaluateRun(level, steps)
    expect(batched.score).toBe(sequential.score)
    expect(batched.metrics).toEqual(sequential.metrics)
    expect(batched.stars).toBe(sequential.stars)
    expect(batched.timeline).toHaveLength(sequential.timeline.length)
    expect(stepsFromParts(handoffs, choices)).toEqual([
      ...handoffs.map<RunStep>((handoff) => ({ kind: 'handoff', ...handoff })),
      ...choices.map<RunStep>((choice) => ({ kind: 'choice', ...choice })),
    ])
  })
})

describe('crisis bridge progress', () => {
  it('uses the required storage key and game slice', () => {
    expect(CB_STORAGE_KEY).toBe('skillforge.crisis-bridge.v1')
    expect(CB_GAME_ID).toBe('crisis-bridge')
  })

  it('starts with level 1 unlocked and nothing completed', () => {
    const progress = createCrisisProgress()
    expect(isCrisisLevelUnlocked(progress, 1)).toBe(true)
    expect(isCrisisLevelUnlocked(progress, 2)).toBe(false)
    expect(getCrisisLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getCrisisLevelProgress(progress, 2).status).toBe('locked')
    expect(getCrisisCompletedCount(progress)).toBe(0)
    expect(getCrisisNextLevel(progress)).toBe(1)
  })

  it('records a completion, keeps the best score and unlocks the next level', () => {
    const level = crisisBridgeLevels[0]
    const result = bestResult(level)
    let progress = recordCrisisAttempt(createCrisisProgress(), 1, result)
    expect(getCrisisLevelProgress(progress, 1).status).toBe('completed')
    expect(getCrisisLevelProgress(progress, 1).stars).toBe(3)
    expect(getCrisisLevelProgress(progress, 1).bestScore).toBe(result.score)
    expect(getCrisisLevelProgress(progress, 1).attempts).toBe(1)
    expect(getCrisisLevelProgress(progress, 1).state?.health).toBe(result.metrics.health)
    expect(isCrisisLevelUnlocked(progress, 2)).toBe(true)
    expect(getCrisisNextLevel(progress)).toBe(2)
    expect(getCrisisTotalStars(progress)).toBe(3)
    expect(progress.games['crisis-bridge'].achievements).toContain('first-bridge')

    const weak = evaluateLevel(level, choicesFor(level, 'bad'), [])
    progress = recordCrisisAttempt(progress, 1, weak)
    expect(getCrisisLevelProgress(progress, 1).attempts).toBe(2)
    expect(getCrisisLevelProgress(progress, 1).stars).toBe(3)
    expect(getCrisisLevelProgress(progress, 1).bestScore).toBe(result.score)
  })

  it('does not complete a level on a failed attempt', () => {
    const level = crisisBridgeLevels[0]
    const weak = evaluateLevel(level, choicesFor(level, 'bad'), [])
    const progress = recordCrisisAttempt(createCrisisProgress(), 1, weak)
    expect(getCrisisLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getCrisisLevelProgress(progress, 1).attempts).toBe(1)
    expect(getCrisisLevelProgress(progress, 1).stars).toBe(0)
    expect(isCrisisLevelUnlocked(progress, 2)).toBe(false)
    expect(getCrisisNextLevel(progress)).toBe(1)
  })

  it('tracks chapter completion, stars and achievements', () => {
    let progress = createCrisisProgress()
    for (const level of crisisBridgeLevels.slice(0, 4)) {
      progress = recordCrisisAttempt(progress, level.id, bestResult(level))
    }
    expect(getCrisisChapterCompleted(progress, 1)).toBe(4)
    expect(getCrisisChapterStars(progress, 1)).toBe(12)
    expect(getCrisisChapterCompleted(progress, 2)).toBe(0)
    expect(progress.games['crisis-bridge'].achievements).toContain('signal-closed')
  })

  it('completes the full night and awards the perfect bridge', () => {
    let progress = createCrisisProgress()
    for (const level of crisisBridgeLevels) {
      progress = recordCrisisAttempt(progress, level.id, bestResult(level))
    }
    expect(getCrisisCompletedCount(progress)).toBe(CB_TOTAL_LEVELS)
    expect(getCrisisTotalStars(progress)).toBe(CB_TOTAL_STARS)
    expect(progress.games['crisis-bridge'].achievements).toEqual(
      expect.arrayContaining([
        'full-night',
        'perfect-bridge',
        'fire-closed',
        'boss-cleared',
      ]),
    )
  })

  it('round-trips export and import, including a UTF-8 BOM', () => {
    const level = crisisBridgeLevels[0]
    const result = bestResult(level)
    const progress = recordCrisisAttempt(createCrisisProgress(), 1, result)
    const text = serializeCrisisProgress(progress)
    const imported = parseCrisisProgress(text)
    expect(imported.games['crisis-bridge'].levels['1'].stars).toBe(3)
    expect(imported.games['crisis-bridge'].levels['1'].bestScore).toBe(result.score)
    expect(imported.games['crisis-bridge'].levels['1'].state?.bridge).toBe(100)

    const withBom = parseCrisisProgress(`\uFEFF${text}`)
    expect(withBom.games['crisis-bridge'].levels['1'].attempts).toBe(1)
  })

  it('merges best results and achievements', () => {
    const level1 = crisisBridgeLevels[0]
    const level2 = crisisBridgeLevels[1]
    const strong = recordCrisisAttempt(
      createCrisisProgress(),
      1,
      bestResult(level1),
    )
    let incoming = recordCrisisAttempt(
      createCrisisProgress(),
      1,
      evaluateLevel(level1, choicesFor(level1, 'bad'), []),
    )
    incoming = recordCrisisAttempt(incoming, 2, bestResult(level2))
    const merged = mergeCrisisProgress(strong, incoming)
    expect(merged.games['crisis-bridge'].levels['1'].stars).toBe(3)
    expect(merged.games['crisis-bridge'].levels['1'].bestScore).toBe(
      strong.games['crisis-bridge'].levels['1'].bestScore,
    )
    expect(merged.games['crisis-bridge'].levels['1'].attempts).toBe(1)
    expect(merged.games['crisis-bridge'].levels['2'].status).toBe('completed')
    expect(merged.games['crisis-bridge'].achievements).toContain('first-bridge')
  })

  it('rejects unsupported, broken and foreign files', () => {
    const text = serializeCrisisProgress(createCrisisProgress())
    const raw = JSON.parse(text) as Record<string, unknown>
    raw.schemaVersion = 2
    expect(() => parseCrisisProgress(JSON.stringify(raw))).toThrow(/версия/i)

    expect(() => parseCrisisProgress('{')).toThrow(/JSON/i)

    const foreign = JSON.parse(text) as { games: Record<string, unknown> }
    foreign.games = {}
    expect(() => parseCrisisProgress(JSON.stringify(foreign))).toThrow(/Crisis Bridge/i)

    const badStars = JSON.parse(text) as {
      games: { 'crisis-bridge': { levels: Record<string, unknown> } }
    }
    badStars.games['crisis-bridge'].levels['1'] = {
      status: 'completed',
      stars: 5,
      bestScore: 90,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseCrisisProgress(JSON.stringify(badStars))).toThrow(/звёзды/i)

    const badLevel = JSON.parse(text) as {
      games: { 'crisis-bridge': { levels: Record<string, unknown> } }
    }
    badLevel.games['crisis-bridge'].levels['13'] = {
      status: 'completed',
      stars: 1,
      bestScore: 50,
      attempts: 1,
    }
    expect(() => parseCrisisProgress(JSON.stringify(badLevel))).toThrow(
      /Неизвестный уровень/i,
    )

    const badState = JSON.parse(text) as {
      games: { 'crisis-bridge': { levels: Record<string, unknown> } }
    }
    badState.games['crisis-bridge'].levels['1'] = {
      status: 'completed',
      stars: 3,
      bestScore: 90,
      attempts: 1,
      completedAt: null,
      state: { health: 101, bridge: 100, outcome: 'bridged' },
    }
    expect(() => parseCrisisProgress(JSON.stringify(badState))).toThrow(/здоровье/i)
  })
})

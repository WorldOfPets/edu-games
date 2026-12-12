import { describe, expect, it } from 'vitest'
import {
  COMMS_CHAPTERS,
  COMMS_ROLE_CAST,
  COMMS_TOTAL_LEVELS,
  COMMS_TOTAL_STARS,
  commsRelayLevels,
} from '../../src/games/comms-relay/levels'
import {
  activeTargets,
  createRelayState,
  formatClock,
  isFragmentUnlocked,
  receivedFragments,
  simulateRelay,
  transmissionError,
  transmissionsFor,
  visibleFragments,
} from '../../src/games/comms-relay/engine'
import {
  COMMS_GAME_ID,
  COMMS_STORAGE_KEY,
  createRelayProgress,
  getRelayChapterCompleted,
  getRelayChapterStars,
  getRelayCompletedCount,
  getRelayLevelProgress,
  getRelayNextLevel,
  getRelayTotalStars,
  isRelayLevelUnlocked,
  mergeRelayProgress,
  parseRelayProgress,
  recordRelayAttempt,
  serializeRelayProgress,
} from '../../src/games/comms-relay/progress'
import {
  FRAGMENT_KINDS,
  LINK_IDS,
  NODE_IDS,
  ROLE_IDS,
  type RelayLevel,
  type RelayResult,
  type Transmission,
} from '../../src/games/comms-relay/types'

function solutionResult(level: RelayLevel): RelayResult {
  return simulateRelay(level, transmissionsFor(level, level.solution))
}

function failedNoiseRun(level: RelayLevel): RelayResult {
  const distractors = level.fragments
    .filter((fragment) => !level.solution.includes(fragment.id))
    .map((fragment) => fragment.id)
  const used = [...distractors, ...level.solution].slice(0, level.transmissionLimit)
  return simulateRelay(level, transmissionsFor(level, used))
}

function recordAllSolutions(): ReturnType<typeof createRelayProgress> {
  let progress = createRelayProgress()
  for (const level of commsRelayLevels) {
    progress = recordRelayAttempt(progress, level.id, solutionResult(level))
  }
  return progress
}

describe('comms relay levels', () => {
  it('has 12 shifts, 3 chapters of 4 and a final boss', () => {
    expect(COMMS_TOTAL_LEVELS).toBe(12)
    expect(COMMS_TOTAL_STARS).toBe(36)
    expect(COMMS_CHAPTERS).toHaveLength(3)
    expect(commsRelayLevels).toHaveLength(12)
    for (const chapter of COMMS_CHAPTERS) {
      expect(
        commsRelayLevels.filter((level) => level.chapter === chapter.id),
      ).toHaveLength(4)
    }
    expect(commsRelayLevels.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    expect(commsRelayLevels[11].boss).toBe(true)
    expect(commsRelayLevels.slice(0, 11).every((level) => !level.boss)).toBe(true)
  })

  it('gives every shift 3–4 stations, fragments, a trap and a solvable path', () => {
    for (const level of commsRelayLevels) {
      expect(level.roleIds.length).toBeGreaterThanOrEqual(3)
      expect(level.roleIds.length).toBeLessThanOrEqual(4)
      expect(new Set(level.roleIds).size).toBe(level.roleIds.length)
      for (const role of level.roleIds) {
        expect(ROLE_IDS).toContain(role)
        expect(level.fragments.some((fragment) => fragment.owner === role)).toBe(true)
        expect(level.stationNotes[role]?.length ?? 0).toBeGreaterThan(10)
        expect(COMMS_ROLE_CAST[role].name.length).toBeGreaterThan(2)
      }
      expect(Object.keys(level.nodeLabels).sort()).toEqual([...NODE_IDS].sort())
      expect(level.transmissionLimit).toBeGreaterThanOrEqual(3)
      expect(level.transmissionLimit).toBeLessThanOrEqual(5)
      expect(level.secondsBudget).toBeGreaterThan(20)
      expect(level.integrityFloor).toBeGreaterThan(0)
      expect(level.integrityFloor).toBeLessThan(100)
      expect(level.maxNoise).toBeGreaterThanOrEqual(0)
      expect(level.targets.length).toBeGreaterThanOrEqual(2)
      expect(level.targets.length).toBeLessThanOrEqual(4)
      expect(level.brief.trim().split(/\s+/u).length).toBeLessThanOrEqual(80)
      expect(level.debrief.length).toBeGreaterThan(40)
      expect(level.hint.length).toBeGreaterThan(20)
      expect(level.outcomes.success.length).toBeGreaterThan(8)
      expect(level.outcomes.degraded.length).toBeGreaterThan(8)
      expect(level.outcomes.failed.length).toBeGreaterThan(8)

      const fragments = new Set<string>()
      for (const fragment of level.fragments) {
        expect(fragments.has(fragment.id)).toBe(false)
        fragments.add(fragment.id)
        expect(level.roleIds).toContain(fragment.owner)
        expect(FRAGMENT_KINDS).toContain(fragment.kind)
        expect(fragment.detail.length).toBeGreaterThan(20)
        expect(fragment.note.length).toBeGreaterThan(10)
        expect(fragment.seconds).toBeGreaterThan(0)
        for (const link of [...fragment.activates, ...fragment.breaks]) {
          expect(LINK_IDS).toContain(link)
        }
        for (const required of fragment.requires) {
          expect(fragments.has(required) || level.fragments.some((item) => item.id === required)).toBe(
            true,
          )
        }
        if (fragment.trap) {
          for (const required of fragment.trap.safeAfter) {
            expect(level.fragments.some((item) => item.id === required)).toBe(true)
          }
          for (const link of fragment.trap.unsafeBreaks) {
            expect(LINK_IDS).toContain(link)
          }
          expect(fragment.trap.unsafeNote.length).toBeGreaterThan(10)
        }
      }

      expect(level.fragments.filter((fragment) => fragment.trap).length).toBe(1)
      expect(
        level.fragments.some(
          (fragment) => !level.solution.includes(fragment.id) && !fragment.trap,
        ),
      ).toBe(true)

      const solution = new Set(level.solution)
      expect(solution.size).toBe(level.solution.length)
      expect(level.solution.length).toBeGreaterThanOrEqual(1)
      expect(level.solution.length).toBeLessThanOrEqual(level.transmissionLimit)
      for (const id of level.solution) {
        expect(level.fragments.some((fragment) => fragment.id === id)).toBe(true)
      }
      for (const target of level.targets) {
        expect(LINK_IDS).toContain(target)
      }
    }
  })

  it('solves every authored path with three stars and no noise', () => {
    for (const level of commsRelayLevels) {
      const result = solutionResult(level)
      expect(
        result.passed,
        `Level ${level.id} failed: ${result.failureReasons.join(' ')}`,
      ).toBe(true)
      expect(result.failed).toBe(false)
      expect(result.stars).toBe(3)
      expect(result.score).toBeGreaterThanOrEqual(85)
      expect(result.useful).toBe(level.solution.length)
      expect(result.chatter).toBe(0)
      expect(result.trapsSprung).toBe(0)
      expect(result.activeTargets.sort()).toEqual([...level.targets].sort())
      expect(activeTargets(level, result.state).sort()).toEqual([...level.targets].sort())
      expect(result.seconds).toBeLessThanOrEqual(level.secondsBudget)
      expect(result.timeline).toHaveLength(level.solution.length)
    }
  })
})

describe('comms relay engine', () => {
  it('hides station fragments until they are transmitted', () => {
    const level = commsRelayLevels[0]
    const before = visibleFragments(level, 'engineer', [])
    expect(before.every((fragment) => fragment.owner === 'engineer')).toBe(true)
    expect(before.some((fragment) => fragment.id === 'l1-map')).toBe(false)

    const operatorFact = level.fragments.find((fragment) => fragment.id === 'l1-map')
    expect(operatorFact?.owner).toBe('operator')
    const key = level.fragments.find((fragment) => fragment.id === 'l1-key')
    expect(key).toBeTruthy()
    if (!key) throw new Error('Level 1 has no key fragment')

    expect(isFragmentUnlocked(key, new Set())).toBe(false)
    expect(transmissionError(level, createRelayState(level), key.id, 'engineer', new Set())).toMatch(
      /Сначала передай/,
    )
    expect(
      transmissionError(level, createRelayState(level), 'l1-map', 'engineer', new Set()),
    ).toMatch(/другому пульту/)

    const received = receivedFragments(level, 'engineer', ['l1-map'])
    expect(received.map((fragment) => fragment.id)).toEqual(['l1-map'])
    expect(visibleFragments(level, 'engineer', ['l1-map']).map((fragment) => fragment.id)).toContain(
      'l1-map',
    )

    const after = simulateRelay(level, transmissionsFor(level, ['l1-map', 'l1-key']))
    expect(after.state.links.l1).toBe('active')
    expect(after.state.links.l2).toBe('active')
    expect(after.frames).toHaveLength(2)
  })

  it('rejects transmissions from the wrong station and keeps the timeline deterministic', () => {
    const level = commsRelayLevels[3]
    const bad: Transmission[] = [{ factId: 'l4-map', from: 'engineer' }]
    const rejected = simulateRelay(level, bad)
    expect(rejected.frames).toHaveLength(0)
    expect(rejected.failed).toBe(true)
    expect(rejected.failureReasons.some((reason) => /проверку/i.test(reason))).toBe(true)

    const steps = transmissionsFor(level, level.solution)
    const first = simulateRelay(level, steps)
    const second = simulateRelay(level, steps)
    expect(first).toEqual(second)
    expect(first.timeline.map((entry) => entry.factId)).toEqual(level.solution)
    for (let index = 1; index < first.timeline.length; index += 1) {
      expect(first.timeline[index].atSeconds).toBeGreaterThan(
        first.timeline[index - 1].atSeconds,
      )
    }
    expect(first.timeline.at(-1)?.atSeconds).toBe(first.seconds)
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(46)).toBe('0:46')
  })

  it('applies link effects and makes an early trap visibly harmful', () => {
    const level = commsRelayLevels[0]
    const early = simulateRelay(
      level,
      transmissionsFor(level, ['l1-map', 'l1-key', 'l1-reserve']),
    )
    expect(early.frames[2].trap).toBe(true)
    expect(early.frames[2].broken).toContain('l3')
    expect(early.state.links.l3).toBe('fault')
    expect(early.integrity).toBe(75)
    expect(early.passed).toBe(false)
    expect(early.trapsSprung).toBe(1)

    const safe = simulateRelay(
      level,
      transmissionsFor(level, ['l1-map', 'l1-key', 'l1-client', 'l1-reserve']),
    )
    expect(safe.frames[2].trap).toBe(false)
    expect(safe.state.links.l3).toBe('active')
    expect(safe.trapsSprung).toBe(0)
  })

  it('rewards a repair after a trap and penalizes the recovered run', () => {
    const level = commsRelayLevels[0]
    const clean = solutionResult(level)
    const recovered = simulateRelay(
      level,
      transmissionsFor(level, ['l1-map', 'l1-key', 'l1-reserve', 'l1-client']),
    )
    expect(recovered.passed).toBe(true)
    expect(recovered.trapsSprung).toBe(1)
    expect(recovered.harmful).toBe(1)
    expect(recovered.score).toBeLessThan(clean.score)
    expect(recovered.integrity).toBe(75)
    expect(recovered.state.links.l3).toBe('active')
  })

  it('fails a noise run, an incomplete run and an out-of-time run', () => {
    for (const level of commsRelayLevels) {
      const noiseRun = failedNoiseRun(level)
      expect(noiseRun.passed).toBe(false)
      expect(noiseRun.stars).toBe(0)
      expect(noiseRun.score).toBeLessThanOrEqual(45)
      expect(noiseRun.failed).toBe(true)
      expect(noiseRun.failureReasons.length).toBeGreaterThan(0)
    }

    const level = commsRelayLevels[0]
    const incomplete = simulateRelay(level, transmissionsFor(level, ['l1-map']))
    expect(incomplete.passed).toBe(false)
    expect(incomplete.failed).toBe(false)
    expect(incomplete.activeTargets).toEqual(['l1'])

    const slowLevel = commsRelayLevels[3]
    const slow = simulateRelay(
      slowLevel,
      transmissionsFor(slowLevel, [
        'l4-noise',
        'l4-map',
        'l4-freq',
        'l4-key',
        'l4-client',
      ]),
    )
    expect(slow.seconds).toBeGreaterThan(slowLevel.secondsBudget)
    expect(slow.failed).toBe(true)
    expect(slow.failureReasons.some((reason) => /бюджет/i.test(reason))).toBe(true)
    expect(slow.chatter).toBeLessThanOrEqual(slowLevel.maxNoise)
  })
})

describe('comms relay progress', () => {
  it('uses the required storage key and game slice', () => {
    expect(COMMS_STORAGE_KEY).toBe('skillforge.comms-relay.v1')
    expect(COMMS_GAME_ID).toBe('comms-relay')
  })

  it('starts with shift 1 unlocked and nothing completed', () => {
    const progress = createRelayProgress()
    expect(isRelayLevelUnlocked(progress, 1)).toBe(true)
    expect(isRelayLevelUnlocked(progress, 2)).toBe(false)
    expect(getRelayLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getRelayLevelProgress(progress, 2).status).toBe('locked')
    expect(getRelayCompletedCount(progress)).toBe(0)
    expect(getRelayNextLevel(progress)).toBe(1)
  })

  it('records a win, keeps the best score and unlocks the next shift', () => {
    const level = commsRelayLevels[0]
    const result = solutionResult(level)
    let progress = recordRelayAttempt(createRelayProgress(), 1, result)
    expect(getRelayLevelProgress(progress, 1).status).toBe('completed')
    expect(getRelayLevelProgress(progress, 1).stars).toBe(3)
    expect(getRelayLevelProgress(progress, 1).bestScore).toBe(result.score)
    expect(getRelayLevelProgress(progress, 1).attempts).toBe(1)
    expect(isRelayLevelUnlocked(progress, 2)).toBe(true)
    expect(getRelayNextLevel(progress)).toBe(2)
    expect(getRelayTotalStars(progress)).toBe(3)
    expect(progress.games['comms-relay'].achievements).toContain('first-signal')

    const failed = simulateRelay(
      level,
      transmissionsFor(level, ['l1-weather', 'l1-canteen', 'l1-reserve', 'l1-map']),
    )
    progress = recordRelayAttempt(progress, 1, failed)
    expect(getRelayLevelProgress(progress, 1).status).toBe('completed')
    expect(getRelayLevelProgress(progress, 1).attempts).toBe(2)
    expect(getRelayLevelProgress(progress, 1).stars).toBe(3)
    expect(getRelayLevelProgress(progress, 1).bestScore).toBe(result.score)
  })

  it('does not complete a shift on a failed attempt', () => {
    const level = commsRelayLevels[0]
    const failed = simulateRelay(
      level,
      transmissionsFor(level, ['l1-weather', 'l1-canteen', 'l1-reserve', 'l1-map']),
    )
    const progress = recordRelayAttempt(createRelayProgress(), 1, failed)
    expect(getRelayLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getRelayLevelProgress(progress, 1).attempts).toBe(1)
    expect(getRelayLevelProgress(progress, 1).stars).toBe(0)
    expect(isRelayLevelUnlocked(progress, 2)).toBe(false)
    expect(getRelayNextLevel(progress)).toBe(1)
  })

  it('tracks chapter completion, stars and the full network', () => {
    let progress = createRelayProgress()
    for (const level of commsRelayLevels.slice(0, 4)) {
      progress = recordRelayAttempt(progress, level.id, solutionResult(level))
    }
    expect(getRelayChapterCompleted(progress, 1)).toBe(4)
    expect(getRelayChapterStars(progress, 1)).toBe(12)
    expect(getRelayChapterCompleted(progress, 2)).toBe(0)
    expect(progress.games['comms-relay'].achievements).toContain('chapter-tuning')

    const full = recordAllSolutions()
    expect(getRelayCompletedCount(full)).toBe(COMMS_TOTAL_LEVELS)
    expect(getRelayTotalStars(full)).toBe(COMMS_TOTAL_STARS)
    expect(full.games['comms-relay'].achievements).toEqual(
      expect.arrayContaining([
        'full-network',
        'perfect-line',
        'boss-cleared',
        'chapter-silence',
        'silent-shift',
      ]),
    )
  })

  it('round-trips export and import, including a UTF-8 BOM', () => {
    const progress = recordRelayAttempt(
      createRelayProgress(),
      1,
      solutionResult(commsRelayLevels[0]),
    )
    const text = serializeRelayProgress(progress)
    const imported = parseRelayProgress(text)
    expect(imported.games['comms-relay'].levels['1'].stars).toBe(3)
    expect(imported.games['comms-relay'].levels['1'].attempts).toBe(1)
    const withBom = parseRelayProgress(`\uFEFF${text}`)
    expect(withBom.games['comms-relay'].levels['1'].bestScore).toBe(
      getRelayLevelProgress(progress, 1).bestScore,
    )
  })

  it('merges best results and achievements', () => {
    const strong = recordRelayAttempt(
      createRelayProgress(),
      1,
      solutionResult(commsRelayLevels[0]),
    )
    let incoming = recordRelayAttempt(
      createRelayProgress(),
      1,
      simulateRelay(
        commsRelayLevels[0],
        transmissionsFor(commsRelayLevels[0], [
          'l1-weather',
          'l1-canteen',
          'l1-reserve',
          'l1-map',
        ]),
      ),
    )
    incoming = recordRelayAttempt(incoming, 2, solutionResult(commsRelayLevels[1]))
    const merged = mergeRelayProgress(strong, incoming)
    expect(merged.games['comms-relay'].levels['1'].stars).toBe(3)
    expect(merged.games['comms-relay'].levels['1'].bestScore).toBe(
      getRelayLevelProgress(strong, 1).bestScore,
    )
    expect(merged.games['comms-relay'].levels['1'].attempts).toBe(1)
    expect(merged.games['comms-relay'].levels['2'].status).toBe('completed')
    expect(merged.games['comms-relay'].achievements).toContain('first-signal')
  })

  it('rejects broken, unsupported and foreign files', () => {
    const text = serializeRelayProgress(createRelayProgress())
    expect(() => parseRelayProgress('{')).toThrow(/JSON/i)

    const future = JSON.parse(text) as Record<string, unknown>
    future.schemaVersion = 2
    expect(() => parseRelayProgress(JSON.stringify(future))).toThrow(/версия/i)

    const foreign = JSON.parse(text) as { games: Record<string, unknown> }
    foreign.games = {}
    expect(() => parseRelayProgress(JSON.stringify(foreign))).toThrow(/Comms Relay/i)

    const badStars = JSON.parse(text) as {
      games: { 'comms-relay': { levels: Record<string, unknown> } }
    }
    badStars.games['comms-relay'].levels['1'] = {
      status: 'completed',
      stars: 4,
      bestScore: 90,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseRelayProgress(JSON.stringify(badStars))).toThrow(/звёзды/i)

    const badScore = JSON.parse(text) as {
      games: { 'comms-relay': { levels: Record<string, unknown> } }
    }
    badScore.games['comms-relay'].levels['1'] = {
      status: 'completed',
      stars: 2,
      bestScore: 101,
      attempts: 1,
      completedAt: null,
    }
    expect(() => parseRelayProgress(JSON.stringify(badScore))).toThrow(/счёт/i)

    const badAttempts = JSON.parse(text) as {
      games: { 'comms-relay': { levels: Record<string, unknown> } }
    }
    badAttempts.games['comms-relay'].levels['1'] = {
      status: 'completed',
      stars: 2,
      bestScore: 80,
      attempts: -1,
      completedAt: null,
    }
    expect(() => parseRelayProgress(JSON.stringify(badAttempts))).toThrow(/попытки/i)

    const unknownLevel = JSON.parse(text) as {
      games: { 'comms-relay': { levels: Record<string, unknown> } }
    }
    unknownLevel.games['comms-relay'].levels['13'] = {
      status: 'completed',
      stars: 1,
      bestScore: 50,
      attempts: 1,
    }
    expect(() => parseRelayProgress(JSON.stringify(unknownLevel))).toThrow(
      /Неизвестный уровень/i,
    )
  })
})

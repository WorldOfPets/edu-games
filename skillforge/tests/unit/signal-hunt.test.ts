import { describe, expect, it } from 'vitest'
import {
  CHAPTERS,
  DEFAULT_WINDOW_INDEX,
  EVIDENCE_TARGET,
  LEVELS,
  MAX_COMBO,
  SAMPLE_COUNT,
  TOTAL_LEVELS,
  WINDOWS,
  CLAIM_RADIUS,
  applyWrongClaim,
  buildTrace,
  chapterTwist,
  clampWindowIndex,
  comboAfterClaim,
  dedupeCandidates,
  findCandidates,
  formatClock,
  isBossLevel,
  isMoving,
  isSolved,
  matchAnomaly,
  movingAverage,
  resolveClaim,
  revealMsFor,
  scoreLevel,
  starsFor,
  twistOf,
} from '../../src/arcade/signal-hunt'
import type { Candidate, Trace } from '../../src/arcade/signal-hunt'

function matchedAnomalies(trace: Trace): Set<number> {
  const matched = new Set<number>()
  for (const candidate of trace.candidates) {
    const hit = matchAnomaly(
      trace.anomalyCenters,
      candidate.index,
      [],
      trace.anomalyChannels,
      candidate.channel ?? 0,
    )
    if (hit >= 0) matched.add(hit)
  }
  return matched
}

function candidateNear(trace: Trace, center: number | null): boolean {
  if (center === null) return false
  return trace.candidates.some((candidate) => Math.abs(candidate.index - center) < CLAIM_RADIUS)
}

function level(id: number) {
  const found = LEVELS.find((entry) => entry.id === id)
  if (!found) throw new Error(`missing level ${id}`)
  return found
}

describe('moving average', () => {
  it('leaves a raw series untouched', () => {
    const values = [4, 9, 1, 7]
    expect(movingAverage(values, 1)).toEqual(values)
  })

  it('spreads an impulse across the window and shrinks its peak', () => {
    const smoothed = movingAverage([0, 0, 9, 0, 0], 3)
    expect(smoothed).toEqual([0, 3, 3, 3, 0])
  })

  it('averages only the samples that exist at the edges', () => {
    expect(movingAverage([0, 9], 3)).toEqual([4.5, 4.5])
  })
})

describe('level arc', () => {
  it('has twelve levels in three chapters of four, boss last', () => {
    expect(TOTAL_LEVELS).toBe(12)
    expect(LEVELS.map((entry) => entry.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    for (const chapter of [1, 2, 3] as const) {
      const inChapter = LEVELS.filter((entry) => entry.chapter === chapter)
      expect(inChapter).toHaveLength(4)
      expect(inChapter.map((entry) => entry.id)).toEqual([
        1 + (chapter - 1) * 4,
        2 + (chapter - 1) * 4,
        3 + (chapter - 1) * 4,
        4 + (chapter - 1) * 4,
      ])
    }
    expect(isBossLevel(level(12))).toBe(true)
    expect(isBossLevel(level(11))).toBe(false)
  })

  it('adds one twist per chapter: drift, decoys, two traces', () => {
    expect(CHAPTERS.map((entry) => entry.twist)).toEqual(['drift', 'decoy', 'multi'])
    expect(chapterTwist(1)).toBe('drift')
    expect(twistOf(level(1))).toBe('static')
    expect(twistOf(level(2))).toBe('drift')
    expect(twistOf(level(5))).toBe('decoy')
    expect(twistOf(level(9))).toBe('multi')
    for (const entry of LEVELS) {
      if (entry.chapter === 1) {
        expect(entry.channels).toBe(1)
        expect(entry.decoys).toBeUndefined()
      }
      if (entry.chapter === 2) {
        expect(entry.channels).toBe(1)
        expect(entry.decoys?.length ?? 0).toBeGreaterThan(0)
        expect(entry.anomalies.every(isMoving)).toBe(true)
      }
      if (entry.chapter === 3) {
        expect(entry.channels).toBe(2)
        expect(entry.anomalies.every(isMoving)).toBe(true)
      }
      expect(entry.anomalies).toHaveLength(entry.evidenceTarget)
    }
  })

  it('lets chapter one start static and keeps later chapters moving', () => {
    expect(level(1).anomalies.some(isMoving)).toBe(false)
    for (const entry of LEVELS.slice(1)) {
      expect(entry.anomalies.some(isMoving)).toBe(true)
    }
  })

  it('turns the finale into a longer four-evidence boss', () => {
    const boss = level(12)
    expect(boss.evidenceTarget).toBe(4)
    expect(boss.pulses).toBe(4)
    expect(boss.seconds).toBe(75)
    expect(boss.channels).toBe(2)
    expect(boss.decoys?.length).toBe(2)
    expect(boss.anomalies.map((spec) => spec.channel)).toEqual([0, 0, 1, 1])
    expect(revealMsFor(boss)).toBeGreaterThan(revealMsFor(level(1)))
  })
})

describe('scan candidates', () => {
  it('reveals every anomaly at the default window at any time', () => {
    for (const entry of LEVELS) {
      for (let time = 0; time <= 60; time += 1) {
        const trace = buildTrace(entry, time, DEFAULT_WINDOW_INDEX)
        expect(matchedAnomalies(trace).size).toBe(entry.evidenceTarget)
        expect(trace.candidates.length).toBeLessThanOrEqual(
          entry.maxCandidates * entry.channels,
        )
      }
    }
  })

  it('turns raw noise into extra candidates', () => {
    for (const entry of LEVELS) {
      const trace = buildTrace(entry, 0, 0)
      expect(trace.candidates.length).toBeGreaterThan(entry.evidenceTarget)
    }
  })

  it('lets too much smoothing hide real spikes after the first level', () => {
    const lastWindow = WINDOWS.length - 1
    for (const entry of LEVELS.slice(1)) {
      const quiet = { ...entry, noise: 0 }
      for (const time of [0, 17, 31, 44]) {
        const trace = buildTrace(quiet, time, lastWindow)
        expect(matchedAnomalies(trace).size).toBeLessThan(entry.evidenceTarget)
      }
    }
  })

  it('drops narrow decoys at the default window but rings them raw', () => {
    for (const entry of LEVELS.filter((item) => (item.decoys?.length ?? 0) > 0)) {
      const quiet = { ...entry, noise: 0 }
      const raw = buildTrace(quiet, 0, 0)
      const smoothed = buildTrace(quiet, 0, DEFAULT_WINDOW_INDEX)

      raw.decoyCenters.forEach((center, index) => {
        const channel = raw.decoyChannels[index]
        const rawHit = raw.candidates.some(
          (candidate) =>
            (candidate.channel ?? 0) === channel && Math.abs(candidate.index - center) <= 1,
        )
        const smoothedHit = smoothed.candidates.some(
          (candidate) =>
            (candidate.channel ?? 0) === channel && Math.abs(candidate.index - center) <= 1,
        )
        expect(rawHit).toBe(true)
        expect(smoothedHit).toBe(false)
      })
    }
  })

  it('keeps both traces independent on dual levels', () => {
    for (const entry of LEVELS.filter((item) => item.channels === 2)) {
      const trace = buildTrace(entry, 0, DEFAULT_WINDOW_INDEX)
      expect(trace.channels).toHaveLength(2)
      expect(trace.channels[0].fullSmooth).not.toEqual(trace.channels[1].fullSmooth)
      const channelsSeen = new Set(trace.candidates.map((candidate) => candidate.channel ?? 0))
      expect(channelsSeen.has(0)).toBe(true)
      expect(channelsSeen.has(1)).toBe(true)
      expect(trace.anomalyChannels).toEqual(
        entry.anomalies.map((spec) => spec.channel ?? 0),
      )
    }
  })

  it('is deterministic for the same level, time and window', () => {
    const first = buildTrace(level(12), 12.5, 2)
    const second = buildTrace(level(12), 12.5, 2)
    expect(first.fullSmooth).toEqual(second.fullSmooth)
    expect(first.candidates).toEqual(second.candidates)
  })

  it('keeps one candidate per anomaly when peaks are close', () => {
    const candidates: Candidate[] = [
      { index: 10, prominence: 20 },
      { index: 12, prominence: 18 },
      { index: 40, prominence: 14 },
    ]
    const kept = dedupeCandidates(candidates, [10.5, 40.5])
    expect(kept.filter((candidate) => candidate.index < 20)).toHaveLength(1)
    expect(kept).toHaveLength(2)
  })

  it('dedupes anomalies per channel, not across the two traces', () => {
    const candidates: Candidate[] = [
      { index: 10, prominence: 20, channel: 0 },
      { index: 10, prominence: 19, channel: 1 },
    ]
    const kept = dedupeCandidates(candidates, [10, 10], [0, 1])
    expect(kept).toHaveLength(2)
  })

  it('rejects peaks that do not clear the level threshold', () => {
    const quiet = new Array(SAMPLE_COUNT).fill(0)
    expect(findCandidates(quiet, 9, 6)).toHaveLength(0)
  })
})

describe('claims and score', () => {
  it('matches a claim to the nearest unclaimed anomaly', () => {
    expect(matchAnomaly([10, 30, 50], 11)).toBe(0)
    expect(matchAnomaly([10, 30, 50], 11, [0])).toBe(-1)
    expect(matchAnomaly([10, 30, 50], 20)).toBe(-1)
  })

  it('keeps the two traces apart when indices collide', () => {
    expect(matchAnomaly([10, 30], 10, [], [0, 1], 0)).toBe(0)
    expect(matchAnomaly([10, 30], 30, [], [0, 1], 1)).toBe(1)
    expect(matchAnomaly([10, 30], 30, [], [0, 1], 0)).toBe(-1)
    expect(matchAnomaly([10, 30], 10, [], [0, 1], 1)).toBe(-1)
  })

  it('turns every decoy into a penalty, not evidence', () => {
    for (const entry of LEVELS.filter((item) => (item.decoys?.length ?? 0) > 0)) {
      for (let time = 0; time <= 60; time += 1) {
        const trace = buildTrace(entry, time, 0)
        trace.decoyCenters.forEach((center, index) => {
          const channel = trace.decoyChannels[index]
          const decoyCandidate = trace.candidates.find(
            (candidate) =>
              (candidate.channel ?? 0) === channel &&
              Math.abs(candidate.index - center) <= 1,
          )
          expect(decoyCandidate).toBeDefined()
          const outcome = resolveClaim(trace, decoyCandidate!.index, [], channel)
          expect(outcome.correct).toBe(false)
          expect(outcome.decoy).toBe(true)
        })
      }
    }

    const entry = level(5)
    const trace = buildTrace(entry, 0, 0)
    const trueCandidate = trace.candidates.find(
      (candidate) => matchAnomaly(trace.anomalyCenters, candidate.index) >= 0,
    )
    expect(trueCandidate).toBeDefined()
    const correct = resolveClaim(trace, trueCandidate!.index)
    expect(correct.correct).toBe(true)
    expect(correct.anomalyIndex).toBeGreaterThanOrEqual(0)
    expect(resolveClaim(trace, trueCandidate!.index, [correct.anomalyIndex]).correct).toBe(false)
  })

  it('resolves a second-channel claim only on the second channel', () => {
    const entry = level(9)
    const trace = buildTrace(entry, 0, DEFAULT_WINDOW_INDEX)
    const candidate = trace.candidates.find(
      (item) =>
        (item.channel ?? 0) === 1 &&
        matchAnomaly(trace.anomalyCenters, item.index, [], trace.anomalyChannels, 1) >= 0,
    )
    expect(candidate).toBeDefined()
    const right = resolveClaim(trace, candidate!.index, [], 1)
    expect(right.correct).toBe(true)
    expect(right.anomalyIndex).toBeGreaterThanOrEqual(0)
    expect(resolveClaim(trace, candidate!.index, [], 0).correct).toBe(false)
    expect(candidateNear(trace, trace.decoyCenters[0] ?? null)).toBe(false)
  })

  it('builds a combo on correct claims and resets on a wrong one', () => {
    expect(comboAfterClaim(0, true)).toBe(1)
    expect(comboAfterClaim(1, true)).toBe(2)
    expect(comboAfterClaim(MAX_COMBO, true)).toBe(MAX_COMBO)
    expect(comboAfterClaim(4, false)).toBe(0)
  })

  it('costs four seconds for a wrong claim and never goes negative', () => {
    expect(applyWrongClaim(30_000)).toBe(26_000)
    expect(applyWrongClaim(2_500)).toBe(0)
  })

  it('solves only with the level evidence target', () => {
    expect(isSolved(2)).toBe(false)
    expect(isSolved(3)).toBe(true)
    expect(isSolved(3, 4)).toBe(false)
    expect(isSolved(4, 4)).toBe(true)
  })

  it('pays more for time, pulses, combo and a clean run', () => {
    const strong = scoreLevel({
      solved: true,
      timeLeftMs: 42_000,
      pulsesLeft: 2,
      comboMax: 4,
      wrongClaims: 0,
    })
    const weak = scoreLevel({
      solved: true,
      timeLeftMs: 8_000,
      pulsesLeft: 0,
      comboMax: 1,
      wrongClaims: 2,
    })
    expect(strong).toBeGreaterThan(weak)
    expect(
      scoreLevel({
        solved: false,
        timeLeftMs: 60_000,
        pulsesLeft: 3,
        comboMax: 5,
        wrongClaims: 0,
      }),
    ).toBe(0)
    expect(starsFor(strong)).toBe(3)
    expect(starsFor(weak)).toBe(1)
  })

  it('scales the score and stars for the four-evidence boss', () => {
    const boss = scoreLevel({
      solved: true,
      timeLeftMs: 42_000,
      pulsesLeft: 2,
      comboMax: 4,
      wrongClaims: 0,
      evidenceTarget: 4,
    })
    const standard = scoreLevel({
      solved: true,
      timeLeftMs: 42_000,
      pulsesLeft: 2,
      comboMax: 4,
      wrongClaims: 0,
    })
    expect(boss).toBeGreaterThan(standard)
    expect(starsFor(standard, 4)).toBeLessThanOrEqual(starsFor(standard))
    expect(EVIDENCE_TARGET).toBe(3)
  })
})

describe('ui helpers', () => {
  it('clamps and formats', () => {
    expect(clampWindowIndex(-4)).toBe(0)
    expect(clampWindowIndex(99)).toBe(WINDOWS.length - 1)
    expect(formatClock(60_000)).toBe('1:00')
    expect(formatClock(59_100)).toBe('1:00')
    expect(formatClock(9_000)).toBe('0:09')
    expect(formatClock(0)).toBe('0:00')
  })
})

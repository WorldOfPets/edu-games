import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WINDOW_INDEX,
  EVIDENCE_TARGET,
  LEVELS,
  MAX_COMBO,
  SAMPLE_COUNT,
  WINDOWS,
  applyWrongClaim,
  buildTrace,
  clampWindowIndex,
  comboAfterClaim,
  dedupeCandidates,
  findCandidates,
  formatClock,
  isSolved,
  matchAnomaly,
  movingAverage,
  resolveClaim,
  scoreLevel,
  starsFor,
} from '../../src/arcade/signal-hunt'
import type { Candidate } from '../../src/arcade/signal-hunt'

function matchedAnomalies(trace: ReturnType<typeof buildTrace>): Set<number> {
  const matched = new Set<number>()
  for (const candidate of trace.candidates) {
    const hit = matchAnomaly(trace.anomalyCenters, candidate.index)
    if (hit >= 0) matched.add(hit)
  }
  return matched
}

function candidateNear(trace: ReturnType<typeof buildTrace>, center: number | null): boolean {
  if (center === null) return false
  return trace.candidates.some((candidate) => Math.abs(candidate.index - center) < 2.75)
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

describe('level design', () => {
  it('has three escalating levels of sixty seconds each', () => {
    expect(LEVELS).toHaveLength(3)
    expect(LEVELS.map((level) => level.id)).toEqual([1, 2, 3])
    expect(LEVELS[0].noise).toBeLessThan(LEVELS[1].noise)
    expect(LEVELS[1].noise).toBeLessThan(LEVELS[2].noise)
    expect(LEVELS[2].decoy).toBeDefined()
    expect(LEVELS[0].decoy).toBeUndefined()
    for (const level of LEVELS) {
      expect(level.anomalies).toHaveLength(EVIDENCE_TARGET)
    }
  })

  it('keeps level one static and moves anomalies on later levels', () => {
    for (const level of LEVELS) {
      const start = buildTrace(level, 0, DEFAULT_WINDOW_INDEX)
      const later = buildTrace(level, 24, DEFAULT_WINDOW_INDEX)
      const moved = start.anomalyCenters.some(
        (center, index) => Math.abs(center - later.anomalyCenters[index]) > 0.5,
      )
      expect(moved).toBe(level.id > 1)
    }
  })
})

describe('scan candidates', () => {
  it('reveals every anomaly at the default window', () => {
    for (const level of LEVELS) {
      for (const time of [0, 30]) {
        const trace = buildTrace(level, time, DEFAULT_WINDOW_INDEX)
        expect(matchedAnomalies(trace).size).toBe(3)
        expect(trace.candidates.length).toBeLessThanOrEqual(level.maxCandidates)
      }
    }
  })

  it('turns raw noise into extra candidates', () => {
    for (const level of LEVELS) {
      const trace = buildTrace(level, 0, 0)
      expect(trace.candidates.length).toBeGreaterThan(3)
    }
  })

  it('lets too much smoothing hide real spikes', () => {
    const lastWindow = WINDOWS.length - 1
    for (const level of LEVELS.slice(1)) {
      const trace = buildTrace(level, 0, lastWindow)
      expect(matchedAnomalies(trace).size).toBeLessThan(3)
    }
  })

  it('marks the level three decoy only at low smoothing', () => {
    const level = LEVELS[2]
    const raw = buildTrace(level, 0, 0)
    const smoothed = buildTrace(level, 0, DEFAULT_WINDOW_INDEX)
    expect(candidateNear(raw, raw.decoyCenter)).toBe(true)
    expect(candidateNear(smoothed, smoothed.decoyCenter)).toBe(false)
  })

  it('is deterministic for the same level, time and window', () => {
    const first = buildTrace(LEVELS[2], 12.5, 2)
    const second = buildTrace(LEVELS[2], 12.5, 2)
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

  it('turns the level three decoy into a penalty, not evidence', () => {
    const trace = buildTrace(LEVELS[2], 0, 0)
    const decoyCandidate = trace.candidates.find(
      (candidate) => Math.abs(candidate.index - (trace.decoyCenter ?? 0)) < 2.75,
    )
    const trueCandidate = trace.candidates.find(
      (candidate) => matchAnomaly(trace.anomalyCenters, candidate.index) >= 0,
    )
    expect(decoyCandidate).toBeDefined()
    expect(trueCandidate).toBeDefined()

    const decoy = resolveClaim(trace, decoyCandidate!.index)
    expect(decoy.correct).toBe(false)
    expect(decoy.decoy).toBe(true)

    const correct = resolveClaim(trace, trueCandidate!.index)
    expect(correct.correct).toBe(true)
    expect(correct.anomalyIndex).toBeGreaterThanOrEqual(0)
    expect(resolveClaim(trace, trueCandidate!.index, [correct.anomalyIndex]).correct).toBe(false)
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

  it('solves only with three evidence pieces', () => {
    expect(isSolved(2)).toBe(false)
    expect(isSolved(3)).toBe(true)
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

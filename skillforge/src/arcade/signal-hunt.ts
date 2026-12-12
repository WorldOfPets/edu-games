/**
 * Pure model for the Signal Hunt prototype.
 *
 * The chart is a live trace. Outside a scan pulse only the noise band is
 * rendered; a pulse exposes the full trace and its candidate peaks. The moving
 * average window decides which peaks are strong enough to survive.
 */

export const SAMPLE_COUNT = 60
export const LEVEL_SECONDS = 60
export const PULSES_PER_LEVEL = 3
export const EVIDENCE_TARGET = 3
export const REVEAL_MS = 2000
export const SWEEP_MS = 360
export const WRONG_CLAIM_MS = 4000
export const MAX_COMBO = 5

/** Moving-average window sizes. Odd numbers keep the filter centred. */
export const WINDOWS = [1, 3, 5, 7, 9, 11, 13] as const
export const DEFAULT_WINDOW_INDEX = 3

export type AnomalySpec = {
  /** Sample index around which the bump sits at t=0. */
  base: number
  amplitude: number
  /** Width of the bump in samples. Narrow bumps vanish under smoothing. */
  sigma: number
  /** Amplitude of the horizontal drift, in samples. */
  drift: number
  /** Angular speed of the drift, radians per second. */
  speed: number
  phase: number
}

export type SignalLevel = {
  id: number
  seed: number
  /** Peak amplitude of the per-sample uniform noise. */
  noise: number
  /** Prominence a peak needs before a pulse marks it. */
  threshold: number
  maxCandidates: number
  anomalies: AnomalySpec[]
  /** A narrow spike that a pulse marks but that is not evidence. */
  decoy?: AnomalySpec
}

export type Candidate = {
  index: number
  prominence: number
}

export type Trace = {
  /** Noise-only series (baseline + noise), no anomalies. */
  noiseSeries: number[]
  /** Every sample, including anomalies and a decoy. */
  fullSeries: number[]
  noiseSmooth: number[]
  fullSmooth: number[]
  /** Fractional anomaly centres at the sampled time. */
  anomalyCenters: number[]
  /** Fractional decoy centre, or null. */
  decoyCenter: number | null
  candidates: Candidate[]
  windowIndex: number
  time: number
}

export type LevelScoreInput = {
  solved: boolean
  timeLeftMs: number
  pulsesLeft: number
  comboMax: number
  wrongClaims: number
}

export const LEVELS: SignalLevel[] = [
  {
    id: 1,
    seed: 1337,
    noise: 12,
    threshold: 9,
    maxCandidates: 6,
    anomalies: [
      { base: 13, amplitude: 31, sigma: 1.5, drift: 0, speed: 0, phase: 0 },
      { base: 31, amplitude: 27, sigma: 1.5, drift: 0, speed: 0, phase: 0 },
      { base: 48, amplitude: 29, sigma: 1.5, drift: 0, speed: 0, phase: 0 },
    ],
  },
  {
    id: 2,
    seed: 2718,
    noise: 13,
    threshold: 10,
    maxCandidates: 7,
    anomalies: [
      { base: 13, amplitude: 36, sigma: 1.4, drift: 5, speed: 0.3, phase: 0 },
      { base: 31, amplitude: 32, sigma: 1.4, drift: 4, speed: 0.36, phase: 2.1 },
      { base: 50, amplitude: 34, sigma: 1.4, drift: 5, speed: 0.24, phase: 4.2 },
    ],
  },
  {
    id: 3,
    seed: 3141,
    noise: 14,
    threshold: 13,
    maxCandidates: 8,
    anomalies: [
      { base: 13, amplitude: 40, sigma: 1.35, drift: 5, speed: 0.46, phase: 0 },
      { base: 31, amplitude: 35, sigma: 1.35, drift: 3, speed: 0.4, phase: 2.2 },
      { base: 48, amplitude: 37, sigma: 1.35, drift: 4, speed: 0.55, phase: 4.1 },
    ],
    decoy: { base: 38, amplitude: 44, sigma: 0.45, drift: 0, speed: 0, phase: 0 },
  },
]

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function clampWindowIndex(index: number): number {
  return clamp(Math.round(index), 0, WINDOWS.length - 1)
}

/** Deterministic white noise in [-1, 1]. */
function noiseUnit(seed: number, index: number): number {
  let h = Math.imul(seed ^ (index + 0x9e3779b1), 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return ((h >>> 0) / 0xffffffff) * 2 - 1
}

export function baselineAt(index: number): number {
  return 54 + Math.sin(index * 0.18) * 4.5 + Math.sin(index * 0.063 + 1.2) * 2.5
}

/** Symmetric moving average; edges average the samples that exist. */
export function movingAverage(values: number[], windowSize: number): number[] {
  const width = Math.max(1, Math.round(windowSize))
  const half = Math.floor(width / 2)
  return values.map((_, index) => {
    let sum = 0
    let count = 0
    for (let offset = -half; offset <= half; offset += 1) {
      const cursor = index + offset
      if (cursor < 0 || cursor >= values.length) continue
      sum += values[cursor]
      count += 1
    }
    return count === 0 ? 0 : sum / count
  })
}

export function anomalyCenter(spec: AnomalySpec, timeSeconds: number): number {
  return clamp(
    spec.base + Math.sin(timeSeconds * spec.speed + spec.phase) * spec.drift,
    8,
    SAMPLE_COUNT - 8,
  )
}

function addBump(series: number[], spec: AnomalySpec, center: number): number[] {
  const next = series.slice()
  for (let index = 4; index < SAMPLE_COUNT - 4; index += 1) {
    const distance = (index - center) / spec.sigma
    next[index] += spec.amplitude * Math.exp(-0.5 * distance * distance)
  }
  return next
}

/**
 * Local maxima of the smoothed trace measured against the expected baseline.
 * Ranking keeps real spikes ahead of noise at raw settings; smoothing shrinks
 * narrow spikes below the threshold and erases them from the scan.
 */
export function findCandidates(
  smooth: number[],
  threshold: number,
  maxCandidates: number,
): Candidate[] {
  const residual = smooth.map((value, index) => value - baselineAt(index))
  const peaks: Candidate[] = []
  for (let index = 4; index < smooth.length - 4; index += 1) {
    const value = residual[index]
    const previous = residual[index - 1] ?? value
    const next = residual[index + 1] ?? value
    if (value < previous || value < next) continue
    if (value === previous && value === next) continue
    if (value >= threshold) peaks.push({ index, prominence: value })
  }

  peaks.sort((a, b) => b.prominence - a.prominence)
  const chosen: Candidate[] = []
  for (const peak of peaks) {
    if (chosen.some((other) => Math.abs(other.index - peak.index) < 4)) continue
    chosen.push(peak)
    if (chosen.length >= maxCandidates) break
  }
  return chosen.sort((a, b) => a.index - b.index)
}

/** Keep one claim target per anomaly; noise and decoys still get a ring. */
export function dedupeCandidates(candidates: Candidate[], centers: number[]): Candidate[] {
  const assigned = new Set<number>()
  const kept: Candidate[] = []
  const ranked = candidates.slice().sort((a, b) => b.prominence - a.prominence)
  for (const candidate of ranked) {
    let nearest = -1
    let nearestDistance = 2.75
    centers.forEach((center, index) => {
      const distance = Math.abs(center - candidate.index)
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearest = index
      }
    })
    if (nearest >= 0) {
      if (assigned.has(nearest)) continue
      assigned.add(nearest)
    }
    kept.push(candidate)
  }
  return kept.sort((a, b) => a.index - b.index)
}

export function buildTrace(
  level: SignalLevel,
  timeSeconds: number,
  windowIndex: number,
): Trace {
  const clampedWindow = clampWindowIndex(windowIndex)
  const windowSize = WINDOWS[clampedWindow]

  const noiseSeries = Array.from({ length: SAMPLE_COUNT }, (_, index) => {
    const noise = noiseUnit(level.seed, index) * level.noise
    return baselineAt(index) + noise
  })

  let fullSeries = noiseSeries.slice()
  const anomalyCenters = level.anomalies.map((spec) => anomalyCenter(spec, timeSeconds))
  for (let index = 0; index < anomalyCenters.length; index += 1) {
    fullSeries = addBump(fullSeries, level.anomalies[index], anomalyCenters[index])
  }
  const decoyCenter = level.decoy ? anomalyCenter(level.decoy, timeSeconds) : null
  if (level.decoy && decoyCenter !== null) {
    fullSeries = addBump(fullSeries, level.decoy, decoyCenter)
  }

  const fullSmooth = movingAverage(fullSeries, windowSize)
  const noiseSmooth = movingAverage(noiseSeries, windowSize)
  const candidates = dedupeCandidates(
    findCandidates(fullSmooth, level.threshold, level.maxCandidates),
    anomalyCenters,
  )

  return {
    noiseSeries,
    fullSeries,
    noiseSmooth,
    fullSmooth,
    anomalyCenters,
    decoyCenter,
    candidates,
    windowIndex: clampedWindow,
    time: timeSeconds,
  }
}

/**
 * Returns the index of the closest anomaly when a candidate is within the
 * claim radius, otherwise -1. Claimed anomalies are skipped.
 */
export function matchAnomaly(
  anomalyCenters: number[],
  candidateIndex: number,
  claimed: number[] = [],
): number {
  let best = -1
  let bestDistance = 2.75
  anomalyCenters.forEach((center, index) => {
    if (claimed.includes(index)) return
    const distance = Math.abs(center - candidateIndex)
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  })
  return best
}

export type ClaimResolution = {
  correct: boolean
  anomalyIndex: number
  decoy: boolean
}

/** Resolve a scan marker against the frozen trace. */
export function resolveClaim(
  trace: Trace,
  candidateIndex: number,
  claimed: number[] = [],
): ClaimResolution {
  const anomalyIndex = matchAnomaly(trace.anomalyCenters, candidateIndex, claimed)
  if (anomalyIndex >= 0) {
    return { correct: true, anomalyIndex, decoy: false }
  }
  const decoy =
    trace.decoyCenter !== null && Math.abs(candidateIndex - trace.decoyCenter) < 2.75
  return { correct: false, anomalyIndex: -1, decoy }
}

export function comboAfterClaim(combo: number, correct: boolean): number {
  if (!correct) return 0
  return Math.min(MAX_COMBO, Math.max(0, combo) + 1)
}

export function applyWrongClaim(timeLeftMs: number): number {
  return Math.max(0, timeLeftMs - WRONG_CLAIM_MS)
}

export function isSolved(evidence: number): boolean {
  return evidence >= EVIDENCE_TARGET
}

export function scoreLevel(input: LevelScoreInput): number {
  if (!input.solved) return 0
  const time = Math.max(0, Math.round(input.timeLeftMs / 1000)) * 4
  const pulses = input.pulsesLeft * 60
  const combo = Math.max(0, input.comboMax - 1) * 80
  const clean = input.wrongClaims === 0 ? 100 : 0
  return 300 + time + pulses + combo + clean - input.wrongClaims * 40
}

export function starsFor(score: number): number {
  if (score >= 750) return 3
  if (score >= 500) return 2
  return 1
}

export function formatClock(timeLeftMs: number): string {
  const seconds = Math.max(0, Math.ceil(timeLeftMs / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

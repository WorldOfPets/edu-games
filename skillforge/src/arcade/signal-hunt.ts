/**
 * Pure model for Signal Hunt.
 *
 * A level is a live trace: noise-only outside a scan pulse, the full series
 * plus marked peaks inside one. The moving-average window decides which peaks
 * survive. Three chapters add one twist each: moving anomalies, narrow decoys,
 * and a second trace channel.
 */

export const SAMPLE_COUNT = 60
export const LEVEL_SECONDS = 60
export const PULSES_PER_LEVEL = 3
export const EVIDENCE_TARGET = 3
export const REVEAL_MS = 2000
export const SWEEP_MS = 360
export const WRONG_CLAIM_MS = 4000
export const MAX_COMBO = 5
export const BOSS_EVIDENCE = 4
/** Samples between a marked peak and the anomaly it claims. */
export const CLAIM_RADIUS = 3.25

/** Moving-average window sizes. Odd numbers keep the filter centred. */
export const WINDOWS = [1, 3, 5, 7, 9, 11, 13] as const
export const DEFAULT_WINDOW_INDEX = 3

export type SignalChannel = 0 | 1
export type SignalTwist = 'static' | 'drift' | 'decoy' | 'multi'
export type ChapterId = 1 | 2 | 3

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
  /** Trace the bump belongs to. Defaults to the first channel. */
  channel?: SignalChannel
}

export type SignalLevel = {
  id: number
  chapter: ChapterId
  /** One word for the map and the HUD. */
  title: string
  seed: number
  /** Peak amplitude of the per-sample uniform noise. */
  noise: number
  /** Prominence a peak needs before a pulse marks it. */
  threshold: number
  /** Cap per channel, so a dual trace cannot flood the chart. */
  maxCandidates: number
  evidenceTarget: number
  pulses: number
  seconds: number
  channels: 1 | 2
  anomalies: AnomalySpec[]
  /** Narrow spikes that a pulse marks but that are not evidence. */
  decoys?: AnomalySpec[]
}

export type Candidate = {
  index: number
  prominence: number
  /** Trace the peak belongs to. Older helpers assume the first channel. */
  channel?: SignalChannel
}

export type ChannelTrace = {
  channel: SignalChannel
  /** Noise-only series (baseline + noise), no anomalies. */
  noiseSeries: number[]
  /** Every sample, including anomalies and decoys. */
  fullSeries: number[]
  noiseSmooth: number[]
  fullSmooth: number[]
  anomalyCenters: number[]
  decoyCenters: number[]
  candidates: Candidate[]
}

export type Trace = {
  channels: ChannelTrace[]
  /**
   * First-channel aliases. The canvas and most tests can treat a single trace
   * as a flat series; dual-trace levels read `channels` instead.
   */
  noiseSeries: number[]
  fullSeries: number[]
  noiseSmooth: number[]
  fullSmooth: number[]
  /** Every anomaly centre in level order. */
  anomalyCenters: number[]
  /** Channel of each anomaly, aligned with `anomalyCenters`. */
  anomalyChannels: SignalChannel[]
  decoyCenters: number[]
  decoyChannels: SignalChannel[]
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
  /** Defaults to the three-evidence standard level. */
  evidenceTarget?: number
}

const moving = (
  base: number,
  amplitude: number,
  drift: number,
  speed: number,
  phase: number,
  channel: SignalChannel = 0,
): AnomalySpec => ({
  base,
  amplitude,
  sigma: 1.38,
  drift,
  speed,
  phase,
  channel,
})

const still = (base: number, amplitude: number): AnomalySpec => ({
  base,
  amplitude,
  sigma: 1.5,
  drift: 0,
  speed: 0,
  phase: 0,
})

const decoy = (base: number, amplitude: number, channel: SignalChannel = 0): AnomalySpec => ({
  base,
  amplitude,
  sigma: 0.45,
  drift: 0,
  speed: 0,
  phase: 0,
  channel,
})

export const LEVELS: SignalLevel[] = [
  {
    id: 1,
    chapter: 1,
    title: 'STATIC',
    seed: 1337,
    noise: 12,
    threshold: 9,
    maxCandidates: 6,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [still(13, 31), still(31, 27), still(48, 29)],
  },
  {
    id: 2,
    chapter: 1,
    title: 'GLIDE',
    seed: 2718,
    noise: 13,
    threshold: 10,
    maxCandidates: 7,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [moving(12, 35, 5, 0.3, 0), moving(31, 32, 4, 0.36, 2.1), moving(49, 34, 5, 0.24, 4.2)],
  },
  {
    id: 3,
    chapter: 1,
    title: 'SWAY',
    seed: 3141,
    noise: 13,
    threshold: 11,
    maxCandidates: 7,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [moving(14, 38, 5, 0.42, 0), moving(32, 34, 4, 0.5, 2.2), moving(50, 36, 5, 0.38, 4.1)],
  },
  {
    id: 4,
    chapter: 1,
    title: 'CROSS',
    seed: 1618,
    noise: 14,
    threshold: 12,
    maxCandidates: 8,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [moving(11, 42, 5, 0.55, 0), moving(30, 38, 4, 0.62, 1.7), moving(49, 40, 5, 0.48, 3.9)],
  },
  {
    id: 5,
    chapter: 2,
    title: 'ECHO',
    seed: 2024,
    noise: 14,
    threshold: 12,
    maxCandidates: 8,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [moving(13, 38, 4, 0.34, 0), moving(32, 35, 5, 0.4, 2.1), moving(50, 36, 4, 0.3, 4.3)],
    decoys: [decoy(22, 36)],
  },
  {
    id: 6,
    chapter: 2,
    title: 'SHADOW',
    seed: 4096,
    noise: 15,
    threshold: 13,
    maxCandidates: 9,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [moving(12, 40, 5, 0.44, 0), moving(31, 36, 4, 0.38, 2.2), moving(49, 38, 5, 0.5, 4.4)],
    decoys: [decoy(22, 48)],
  },
  {
    id: 7,
    chapter: 2,
    title: 'MIRAGE',
    seed: 5040,
    noise: 15,
    threshold: 13,
    maxCandidates: 9,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [moving(13, 41, 4, 0.48, 0), moving(33, 37, 4, 0.42, 2.3), moving(51, 39, 4, 0.55, 4.5)],
    decoys: [decoy(23, 36), decoy(42, 38)],
  },
  {
    id: 8,
    chapter: 2,
    title: 'VEIL',
    seed: 6100,
    noise: 16,
    threshold: 14,
    maxCandidates: 10,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 1,
    anomalies: [moving(11, 44, 4, 0.56, 0), moving(30, 40, 4, 0.5, 2.4), moving(50, 42, 4, 0.62, 4.6)],
    decoys: [decoy(20, 38), decoy(40, 40)],
  },
  {
    id: 9,
    chapter: 3,
    title: 'TWIN',
    seed: 7211,
    noise: 13,
    threshold: 10,
    maxCandidates: 5,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 2,
    anomalies: [moving(14, 40, 4, 0.3, 0, 0), moving(42, 38, 5, 0.4, 2, 0), moving(27, 42, 5, 0.36, 4.1, 1)],
  },
  {
    id: 10,
    chapter: 3,
    title: 'SPLIT',
    seed: 8123,
    noise: 14,
    threshold: 11,
    maxCandidates: 5,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 2,
    anomalies: [moving(12, 42, 5, 0.42, 0, 0), moving(46, 40, 6, 0.38, 2.1, 0), moving(29, 44, 4, 0.46, 4.2, 1)],
    decoys: [decoy(38, 36, 1)],
  },
  {
    id: 11,
    chapter: 3,
    title: 'GHOST',
    seed: 9127,
    noise: 15,
    threshold: 12,
    maxCandidates: 5,
    evidenceTarget: 3,
    pulses: 3,
    seconds: 60,
    channels: 2,
    anomalies: [moving(16, 44, 6, 0.5, 0, 0), moving(34, 42, 4, 0.44, 2.2, 1), moving(50, 44, 4, 0.52, 4.3, 1)],
    decoys: [decoy(25, 36, 1)],
  },
  {
    id: 12,
    chapter: 3,
    title: 'NEXUS',
    seed: 12345,
    noise: 16,
    threshold: 12,
    maxCandidates: 6,
    evidenceTarget: BOSS_EVIDENCE,
    pulses: 4,
    seconds: 75,
    channels: 2,
    anomalies: [
      moving(12, 46, 6, 0.5, 0, 0),
      moving(44, 44, 7, 0.62, 1.8, 0),
      moving(28, 46, 5, 0.44, 3.2, 1),
      moving(50, 48, 5, 0.56, 4.8, 1),
    ],
    decoys: [decoy(23, 36, 0), decoy(39, 38, 1)],
  },
]

export const TOTAL_LEVELS = LEVELS.length
export const MAX_STARS = TOTAL_LEVELS * 3

export const CHAPTERS: Array<{ id: ChapterId; twist: Exclude<SignalTwist, 'static'> }> = [
  { id: 1, twist: 'drift' },
  { id: 2, twist: 'decoy' },
  { id: 3, twist: 'multi' },
]

export function levelById(id: number): SignalLevel | undefined {
  return LEVELS.find((level) => level.id === id)
}

export function isBossLevel(level: SignalLevel): boolean {
  return level.id === TOTAL_LEVELS
}

export function isMoving(spec: AnomalySpec): boolean {
  return spec.drift > 0
}

/** The newest rule a level asks the player to handle. */
export function twistOf(level: SignalLevel): SignalTwist {
  if (level.channels > 1) return 'multi'
  if ((level.decoys?.length ?? 0) > 0) return 'decoy'
  if (level.anomalies.some(isMoving)) return 'drift'
  return 'static'
}

export function chapterTwist(chapter: ChapterId): Exclude<SignalTwist, 'static'> {
  return CHAPTERS.find((entry) => entry.id === chapter)?.twist ?? 'drift'
}

/** Longer reveals for more targets; bosses get the widest window. */
export function revealMsFor(level: SignalLevel): number {
  return 4200 + level.evidenceTarget * 800
}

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
export function dedupeCandidates(
  candidates: Candidate[],
  centers: number[],
  channels: number[] = centers.map(() => 0),
): Candidate[] {
  const assigned = new Set<number>()
  const kept: Candidate[] = []
  const ranked = candidates.slice().sort((a, b) => b.prominence - a.prominence)
  for (const candidate of ranked) {
    const candidateChannel = candidate.channel ?? 0
    let nearest = -1
    let nearestDistance = CLAIM_RADIUS
    centers.forEach((center, index) => {
      if ((channels[index] ?? 0) !== candidateChannel) return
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
  return kept.sort((a, b) => (a.channel ?? 0) - (b.channel ?? 0) || a.index - b.index)
}

function buildChannel(
  level: SignalLevel,
  channel: SignalChannel,
  timeSeconds: number,
  windowSize: number,
): ChannelTrace {
  const noiseSeries = Array.from({ length: SAMPLE_COUNT }, (_, index) => {
    const noise = noiseUnit(level.seed + channel * 7919, index) * level.noise
    return baselineAt(index) + noise
  })

  const channelAnomalies = level.anomalies.filter(
    (spec) => (spec.channel ?? 0) === channel,
  )
  const anomalyCenters = channelAnomalies.map((spec) => anomalyCenter(spec, timeSeconds))
  const channelDecoys = (level.decoys ?? []).filter(
    (spec) => (spec.channel ?? 0) === channel,
  )
  const decoyCenters = channelDecoys.map((spec) => anomalyCenter(spec, timeSeconds))

  let fullSeries = noiseSeries.slice()
  channelAnomalies.forEach((spec, index) => {
    fullSeries = addBump(fullSeries, spec, anomalyCenters[index])
  })
  channelDecoys.forEach((spec, index) => {
    fullSeries = addBump(fullSeries, spec, decoyCenters[index])
  })

  const fullSmooth = movingAverage(fullSeries, windowSize)
  const noiseSmooth = movingAverage(noiseSeries, windowSize)
  const candidates = dedupeCandidates(
    findCandidates(fullSmooth, level.threshold, level.maxCandidates),
    anomalyCenters,
  ).map((candidate) => ({ ...candidate, channel }))

  return {
    channel,
    noiseSeries,
    fullSeries,
    noiseSmooth,
    fullSmooth,
    anomalyCenters,
    decoyCenters,
    candidates,
  }
}

export function buildTrace(
  level: SignalLevel,
  timeSeconds: number,
  windowIndex: number,
): Trace {
  const clampedWindow = clampWindowIndex(windowIndex)
  const windowSize = WINDOWS[clampedWindow]
  const channelCount = level.channels
  const channels = Array.from({ length: channelCount }, (_, index) =>
    buildChannel(level, index as SignalChannel, timeSeconds, windowSize),
  )

  const anomalyCenters: number[] = []
  const anomalyChannels: SignalChannel[] = []
  const decoyCenters: number[] = []
  const decoyChannels: SignalChannel[] = []

  level.anomalies.forEach((spec) => {
    const channel = spec.channel ?? 0
    anomalyCenters.push(anomalyCenter(spec, timeSeconds))
    anomalyChannels.push(channel)
  })
  ;(level.decoys ?? []).forEach((spec) => {
    decoyCenters.push(anomalyCenter(spec, timeSeconds))
    decoyChannels.push(spec.channel ?? 0)
  })

  const candidates = channels
    .flatMap((channelTrace) => channelTrace.candidates)
    .sort((a, b) => (a.channel ?? 0) - (b.channel ?? 0) || a.index - b.index)

  const primary = channels[0]
  return {
    channels,
    noiseSeries: primary.noiseSeries,
    fullSeries: primary.fullSeries,
    noiseSmooth: primary.noiseSmooth,
    fullSmooth: primary.fullSmooth,
    anomalyCenters,
    anomalyChannels,
    decoyCenters,
    decoyChannels,
    candidates,
    windowIndex: clampedWindow,
    time: timeSeconds,
  }
}

/**
 * Returns the index of the closest anomaly when a candidate is within the
 * claim radius, otherwise -1. Claimed anomalies are skipped. When channels are
 * supplied only anomalies on the candidate's channel match.
 */
export function matchAnomaly(
  anomalyCenters: number[],
  candidateIndex: number,
  claimed: number[] = [],
  anomalyChannels?: number[],
  channel = 0,
): number {
  let best = -1
  let bestDistance = CLAIM_RADIUS
  anomalyCenters.forEach((center, index) => {
    if (claimed.includes(index)) return
    if (anomalyChannels && anomalyChannels[index] !== channel) return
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
  channel: SignalChannel = 0,
): ClaimResolution {
  const anomalyIndex = matchAnomaly(
    trace.anomalyCenters,
    candidateIndex,
    claimed,
    trace.anomalyChannels,
    channel,
  )
  if (anomalyIndex >= 0) {
    return { correct: true, anomalyIndex, decoy: false }
  }
  const decoy = trace.decoyCenters.some(
    (center, index) =>
      (trace.decoyChannels[index] ?? 0) === channel &&
      Math.abs(candidateIndex - center) < CLAIM_RADIUS,
  )
  return { correct: false, anomalyIndex: -1, decoy }
}

export function comboAfterClaim(combo: number, correct: boolean): number {
  if (!correct) return 0
  return Math.min(MAX_COMBO, Math.max(0, combo) + 1)
}

export function applyWrongClaim(timeLeftMs: number): number {
  return Math.max(0, timeLeftMs - WRONG_CLAIM_MS)
}

export function isSolved(evidence: number, target: number = EVIDENCE_TARGET): boolean {
  return evidence >= target
}

export function scoreLevel(input: LevelScoreInput): number {
  if (!input.solved) return 0
  const target = input.evidenceTarget ?? EVIDENCE_TARGET
  const time = Math.max(0, Math.round(input.timeLeftMs / 1000)) * 4
  const pulses = input.pulsesLeft * 60
  const combo = Math.max(0, input.comboMax - 1) * 80
  const clean = input.wrongClaims === 0 ? 100 : 0
  return target * 100 + time + pulses + combo + clean - input.wrongClaims * 40
}

export function starsFor(score: number, evidenceTarget: number = EVIDENCE_TARGET): number {
  const scale = evidenceTarget / EVIDENCE_TARGET
  if (score >= Math.round(750 * scale)) return 3
  if (score >= Math.round(500 * scale)) return 2
  return 1
}

export function formatClock(timeLeftMs: number): string {
  const seconds = Math.max(0, Math.ceil(timeLeftMs / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

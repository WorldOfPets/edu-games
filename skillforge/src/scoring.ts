import type { Level, ScoreResult } from './types'

export const MAX_CHECKS = 3

export function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score <= 0) return 0
  if (score >= 90) return 3
  if (score >= 70) return 2
  return 1
}

export function scoreLevel(
  level: Level,
  selectedCheckIds: string[],
  diagnosisId: string,
  followUpId?: string,
): ScoreResult {
  const diagnosis = level.diagnosis.find((option) => option.id === diagnosisId)
  const relevantChecks = level.checks.filter(
    (check) => selectedCheckIds.includes(check.id) && check.relevant,
  ).length
  const wrongChecks = level.checks.filter(
    (check) => selectedCheckIds.includes(check.id) && !check.relevant,
  ).length

  if (!diagnosis?.correct) {
    return {
      correct: false,
      score: 0,
      stars: 0,
      relevantChecks,
      wrongChecks,
      followUpCorrect: level.followUp ? false : null,
    }
  }

  const followUpCorrect = level.followUp
    ? Boolean(level.followUp.options.find((option) => option.id === followUpId)?.correct)
    : null

  const base = level.followUp ? 50 : 60
  let score =
    base +
    Math.min(relevantChecks, 3) * 10 +
    (wrongChecks === 0 ? 10 : 0) -
    wrongChecks * 10

  if (level.followUp && followUpCorrect) score += 10
  score = Math.max(0, Math.min(100, score))

  return {
    correct: true,
    score,
    stars: starsForScore(score),
    relevantChecks,
    wrongChecks,
    followUpCorrect,
  }
}

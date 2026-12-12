import type {
  Build,
  CaseCheck,
  CaseResult,
  EventResult,
  LeakFinding,
  PipelineLevel,
  PipelineOption,
  PipelineSimulation,
  ScoreBreakdown,
} from './types'

type SelectedOption = {
  slotId: string
  option: PipelineOption
}

const EPSILON = 1e-9

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function selectedOptions(level: PipelineLevel, build: Build): SelectedOption[] {
  const selected: SelectedOption[] = []
  for (const slot of level.slots) {
    const option = slot.options.find((candidate) => candidate.id === build[slot.id])
    if (option) selected.push({ slotId: slot.id, option })
  }
  return selected
}

export function isBuildComplete(level: PipelineLevel, build: Build): boolean {
  return level.slots.every((slot) =>
    slot.options.some((option) => option.id === build[slot.id]),
  )
}

export function estimateCost(level: PipelineLevel, build: Build): number {
  return selectedOptions(level, build).reduce(
    (total, selected) => total + selected.option.effect.costMonthly,
    level.baseCostMonthly,
  )
}

export function detectLeaks(level: PipelineLevel, build: Build): LeakFinding[] {
  return selectedOptions(level, build)
    .filter((selected) => Boolean(selected.option.effect.leak))
    .map((selected) => ({
      blockId: selected.option.id,
      label: selected.option.label,
      note: selected.option.effect.leak ?? '',
    }))
}

export function starsForScore(score: number): 1 | 2 | 3 {
  if (score >= 80) return 3
  if (score >= 66) return 2
  return 1
}

function emptySimulation(level: PipelineLevel, build: Build): PipelineSimulation {
  return {
    levelId: level.id,
    complete: false,
    selected: build,
    quality: 0,
    robustness: 0,
    explanation: 0,
    costScore: 0,
    costMonthly: estimateCost(level, build),
    budget: level.budget,
    costRatio: 0,
    cases: [],
    events: [],
    leaks: detectLeaks(level, build),
    passed: false,
    score: 0,
    stars: 0,
    breakdown: { quality: 0, robustness: 0, cost: 0, explanation: 0 },
    failures: ['Пайплайн не собран: заполни все слоты.'],
  }
}

function checkProblems(
  checks: CaseCheck[],
  context: {
    build: Build
    traits: Set<string>
    leaks: LeakFinding[]
    quality: number
    robustness: number
    explanation: number
    costMonthly: number
  },
): string[] {
  const blockIds = new Set(Object.values(context.build))
  const problems: string[] = []

  for (const check of checks) {
    switch (check.kind) {
      case 'requires':
        if (!blockIds.has(check.blockId)) problems.push(check.message)
        break
      case 'forbids':
        if (blockIds.has(check.blockId)) problems.push(check.message)
        break
      case 'requiresTrait':
        if (!context.traits.has(check.trait)) problems.push(check.message)
        break
      case 'requiresAnyTrait':
        if (!check.traits.some((trait) => context.traits.has(trait))) {
          problems.push(check.message)
        }
        break
      case 'forbidsTrait':
        if (context.traits.has(check.trait)) problems.push(check.message)
        break
      case 'forbidsLeak':
        if (context.leaks.length > 0) problems.push(check.message)
        break
      case 'minQuality':
        if (context.quality + EPSILON < check.value) problems.push(check.message)
        break
      case 'minRobustness':
        if (context.robustness + EPSILON < check.value) problems.push(check.message)
        break
      case 'minExplanation':
        if (context.explanation + EPSILON < check.value) problems.push(check.message)
        break
      case 'maxMonthlyCost':
        if (context.costMonthly > check.value) problems.push(check.message)
        break
    }
  }

  return problems
}

export function simulateLevel(level: PipelineLevel, build: Build): PipelineSimulation {
  if (!isBuildComplete(level, build)) return emptySimulation(level, build)

  const selected = selectedOptions(level, build)
  const traits = new Set<string>()
  for (const item of selected) {
    for (const trait of item.option.effect.traits ?? []) traits.add(trait)
  }

  const leaks = detectLeaks(level, build)
  let quality =
    level.baseMetrics.quality +
    selected.reduce((total, item) => total + item.option.effect.quality, 0)
  let robustness =
    level.baseMetrics.robustness +
    selected.reduce((total, item) => total + item.option.effect.robustness, 0)
  let explanation =
    level.baseMetrics.explanation +
    selected.reduce((total, item) => total + item.option.effect.explanation, 0)
  let costMonthly = estimateCost(level, build)

  const eventResults: EventResult[] = []
  if (level.event) {
    const eventPassed = level.event.requiresAnyTrait.some((trait) => traits.has(trait))
    eventResults.push({
      id: level.event.id,
      title: level.event.title,
      status: eventPassed ? 'passed' : 'failed',
      detail: eventPassed ? level.event.passNote : level.event.failNote,
    })
    if (!eventPassed) {
      quality -= level.event.penalty.quality ?? 0
      robustness -= level.event.penalty.robustness ?? 0
      explanation -= level.event.penalty.explanation ?? 0
      costMonthly += level.event.penalty.costMonthly ?? 0
    }
  }

  quality = Math.round(clamp(quality, 0, 100))
  robustness = Math.round(clamp(robustness, 0, 100))
  explanation = Math.round(clamp(explanation, 0, 100))
  costMonthly = Math.max(0, Math.round(costMonthly))

  const costScore =
    Math.round(clamp(100 - 55 * (costMonthly / level.budget), 0, 100) * 10) / 10

  const cases: CaseResult[] = level.cases.map((testCase) => {
    const problems = checkProblems(testCase.checks, {
      build,
      traits,
      leaks,
      quality,
      robustness,
      explanation,
      costMonthly,
    })
    return {
      caseId: testCase.id,
      title: testCase.title,
      passed: problems.length === 0,
      reason: problems[0] ?? testCase.passNote,
      problems,
    }
  })

  const eventFailed = eventResults.some((event) => event.status === 'failed')
  const passed = cases.every((testCase) => testCase.passed) && !eventFailed

  const breakdown: ScoreBreakdown = {
    quality: Math.round(quality * 0.4 * 10) / 10,
    robustness: Math.round(robustness * 0.25 * 10) / 10,
    cost: Math.round(costScore * 0.2 * 10) / 10,
    explanation: Math.round(explanation * 0.15 * 10) / 10,
  }

  const score = Math.round(
    breakdown.quality + breakdown.robustness + breakdown.cost + breakdown.explanation,
  )
  const stars = passed ? starsForScore(score) : 0
  const failures = [
    ...new Set([
      ...eventResults
        .filter((event) => event.status === 'failed')
        .map((event) => event.detail),
      ...cases.flatMap((testCase) => testCase.problems),
    ]),
  ]

  return {
    levelId: level.id,
    complete: true,
    selected: build,
    quality,
    robustness,
    explanation,
    costScore,
    costMonthly,
    budget: level.budget,
    costRatio: Number((costMonthly / level.budget).toFixed(3)),
    cases,
    events: eventResults,
    leaks,
    passed,
    score,
    stars,
    breakdown,
    failures,
  }
}

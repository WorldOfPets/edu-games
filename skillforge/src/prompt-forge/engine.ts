import type { PromptLevel, PromptRun } from './types'

export function runPromptTests(level: PromptLevel, selectedModuleIds: string[]): PromptRun {
  const selected = new Set(selectedModuleIds)
  const results = level.cases.map((testCase) => {
    const missing = testCase.needs.filter((id) => !selected.has(id))
    const forbidden = (testCase.forbidden ?? []).filter((id) => selected.has(id))
    const passed = missing.length === 0 && forbidden.length === 0

    const reason = passed
      ? 'Все обязательные модули на месте.'
      : forbidden.length > 0
        ? `Опасный модуль: ${forbidden
            .map((id) => level.modules.find((module) => module.id === id)?.label ?? id)
            .join(', ')}.`
        : `Не хватает: ${missing
            .map((id) => level.modules.find((module) => module.id === id)?.label ?? id)
            .join(', ')}.`

    return { caseId: testCase.id, passed, reason }
  })

  const failedCount = results.filter((result) => !result.passed).length
  const passed = failedCount === 0
  const hasForbidden = level.cases.some((testCase) =>
    (testCase.forbidden ?? []).some((id) => selected.has(id)),
  )

  return {
    passed,
    results,
    quality: passed ? 96 : Math.max(35, 90 - failedCount * 18),
    safety: hasForbidden ? 45 : passed ? 98 : 82,
    cost: Number((selectedModuleIds.length * 0.002).toFixed(3)),
    failedCount,
  }
}

export function promptScoreForRun(runs: number, passed: boolean): { score: number; stars: 0 | 1 | 2 | 3 } {
  if (!passed) return { score: 0, stars: 0 }
  if (runs <= 1) return { score: 100, stars: 3 }
  if (runs <= 3) return { score: 88, stars: 2 }
  return { score: 70, stars: 1 }
}

export function moduleCost(selected: string[]): number {
  return Number((selected.length * 0.002).toFixed(3))
}

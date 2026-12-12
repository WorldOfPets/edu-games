import type {
  AttrValue,
  CaseEntity,
  CaseEvaluation,
  CaseSignal,
  DomainCase,
  EvidenceResult,
  SignalRule,
  SignalSelection,
  Submission,
} from './types'

const PRECISION_POINTS = 45
const RECALL_POINTS = 35
const EVIDENCE_POINTS = 15
const MECHANISM_POINTS = 5
const FAILED_SCORE_CAP = 59
const EPSILON = 1e-9

function entityMatchesRule(value: AttrValue | undefined, rule: SignalRule): boolean {
  if (value === undefined) return false
  switch (rule.op) {
    case 'eq':
      return value === rule.value
    case 'neq':
      return value !== rule.value
    case 'gte': {
      const numeric = Number(value)
      return Number.isFinite(numeric) && numeric >= rule.value
    }
    case 'lte': {
      const numeric = Number(value)
      return Number.isFinite(numeric) && numeric <= rule.value
    }
    case 'between': {
      const numeric = Number(value)
      return Number.isFinite(numeric) && numeric >= rule.from && numeric <= rule.to
    }
    default:
      return false
  }
}

export function entityMatchesSignal(
  entity: CaseEntity,
  signal: CaseSignal,
  choiceIndex: number,
): boolean {
  const choice = signal.choices[choiceIndex]
  if (!choice) return false
  const value = entity.attrs[signal.field]
  return entityMatchesRule(value, choice.rule)
}

export function signalMatches(level: DomainCase, signal: CaseSignal, choiceIndex: number): string[] {
  return level.entities
    .filter((entity) => entityMatchesSignal(entity, signal, choiceIndex))
    .map((entity) => entity.id)
}

function normalizeSelections(
  level: DomainCase,
  selections: SignalSelection[],
): Map<string, number> {
  const resolved = new Map<string, number>()
  for (const selection of selections) {
    const signal = level.signals.find((item) => item.id === selection.signalId)
    if (!signal) continue
    if (!Number.isInteger(selection.choiceIndex)) continue
    if (selection.choiceIndex < 0 || selection.choiceIndex >= signal.choices.length) continue
    resolved.set(signal.id, selection.choiceIndex)
  }
  return resolved
}

export function matchedEntities(
  level: DomainCase,
  selections: SignalSelection[],
): string[] {
  const resolved = normalizeSelections(level, selections)
  if (resolved.size === 0) return []
  let matched = level.entities.map((entity) => entity.id)

  for (const [signalId, choiceIndex] of resolved) {
    const signal = level.signals.find((item) => item.id === signalId)
    if (!signal) continue
    const allowed = new Set(signalMatches(level, signal, choiceIndex))
    matched = matched.filter((id) => allowed.has(id))
  }

  return matched
}

function entityName(level: DomainCase, id: string): string {
  return level.entities.find((entity) => entity.id === id)?.name ?? id
}

function joinNames(level: DomainCase, ids: string[]): string {
  const names = ids.slice(0, 3).map((id) => entityName(level, id))
  if (ids.length <= 3) return names.join(', ')
  return `${names.join(', ')} и ещё ${ids.length - 3}`
}

function evidenceFor(
  level: DomainCase,
  resolved: Map<string, number>,
): EvidenceResult {
  const requiredSignals = level.signals.filter((signal) => signal.evidence)
  const missing = requiredSignals
    .filter((signal) => resolved.get(signal.id) !== signal.correctChoice)
    .map((signal) => signal.id)
  const decoys = [...resolved.keys()].filter((id) => {
    const signal = level.signals.find((item) => item.id === id)
    return signal ? !signal.evidence : false
  })

  return {
    required: requiredSignals.length,
    selected: requiredSignals.length - missing.length,
    complete: missing.length === 0,
    missing,
    decoys,
  }
}

export function evaluateCase(level: DomainCase, submission: Submission): CaseEvaluation {
  const resolved = normalizeSelections(level, submission.signals)
  const matched = matchedEntities(level, submission.signals)
  const truth = level.entities.filter((entity) => entity.anomaly).map((entity) => entity.id)
  const truePositives = matched.filter((id) => truth.includes(id))
  const falsePositives = matched.filter((id) => !truth.includes(id))
  const falseNegatives = truth.filter((id) => !matched.includes(id))

  const precision = matched.length === 0 ? 0 : truePositives.length / matched.length
  const recall = truth.length === 0 ? 0 : truePositives.length / truth.length
  const evidence = evidenceFor(level, resolved)
  const mechanismOk = submission.mechanism === level.mechanism.correct
  const leakSignals = [...resolved.keys()]
    .map((id) => level.signals.find((signal) => signal.id === id))
    .filter((signal): signal is CaseSignal => Boolean(signal?.leak))
  const leakUsed = leakSignals.length > 0
  const ruleOk =
    matched.length > 0 &&
    precision + EPSILON >= level.minPrecision &&
    recall + EPSILON >= level.minRecall
  const passed = ruleOk && mechanismOk && !leakUsed

  const precisionPoints = Math.round(PRECISION_POINTS * precision)
  const recallPoints = Math.round(RECALL_POINTS * recall)
  const evidencePoints = evidence.required === 0
    ? EVIDENCE_POINTS
    : Math.round((EVIDENCE_POINTS * evidence.selected) / evidence.required)
  const mechanismPoints = mechanismOk ? MECHANISM_POINTS : 0
  const decoyPenalty = evidence.decoys.length > 0 ? 5 : 0
  const leakPenalty = leakUsed ? 25 : 0
  const rawScore = Math.max(
    0,
    precisionPoints +
      recallPoints +
      evidencePoints +
      mechanismPoints -
      decoyPenalty -
      leakPenalty,
  )
  const score = passed ? rawScore : Math.min(rawScore, FAILED_SCORE_CAP)

  let stars: 0 | 1 | 2 | 3 = 0
  if (passed) {
    if (
      precision === 1 &&
      recall === 1 &&
      evidence.complete &&
      evidence.decoys.length === 0 &&
      !leakUsed
    ) {
      stars = 3
    } else if (precision === 1 && recall === 1) {
      stars = 2
    } else {
      stars = 1
    }
  }

  const failures: string[] = []
  if (resolved.size === 0) {
    failures.push('На доску гипотезы не поставлен ни один признак.')
  } else if (matched.length === 0) {
    failures.push('Правило не поймало ни одной записи. Ослабь порог или убери условие.')
  } else if (recall < level.minRecall - EPSILON) {
    failures.push(
      `Пропущено ${falseNegatives.length}: ${joinNames(level, falseNegatives)}. Эти записи не попали в правило.`,
    )
  } else if (precision < level.minPrecision - EPSILON) {
    failures.push(
      `Ложные срабатывания — ${falsePositives.length}: ${joinNames(level, falsePositives)}. Они не аномалии.`,
    )
  }
  if (leakUsed) {
    failures.push(
      `Утечка: «${leakSignals[0]?.label ?? 'признак'}» заполняется после результата. На истории он идеален, в проде бесполезен.`,
    )
  }
  if (!mechanismOk) {
    failures.push('Механизм не объясняет данные. Версия держится на признаках, но причина названа неверно.')
  }

  return {
    levelId: level.id,
    matched,
    truePositives,
    falsePositives,
    falseNegatives,
    precision,
    recall,
    ruleOk,
    mechanismOk,
    leakUsed,
    falseAccusation: falsePositives.length > 0,
    evidence,
    passed,
    score,
    stars,
    failures,
  }
}

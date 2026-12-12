import { EVIDENCE_BY_ID, RISK_CATEGORY_META, statementsForLevel } from './levels'
import type {
  AuditFinding,
  AuditReport,
  CaseStatement,
  ComplianceLevel,
  Submission,
  Verdict,
} from './types'

export function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score >= 92) return 3
  if (score >= 72) return 2
  if (score >= 50) return 1
  return 0
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function listLabels(labels: string[]): string {
  return labels.length > 0 ? labels.join(', ') : '—'
}

function claimLabel(index: number): string {
  return `Утверждение ${String(index + 1).padStart(2, '0')}`
}

function statementFinding(
  statement: CaseStatement,
  index: number,
  submission: Submission,
  level: ComplianceLevel,
): { finding: AuditFinding | null; supported: boolean; wrong: boolean; misplaced: boolean } {
  const evidenceId = submission.evidence[statement.id]

  if (statement.kind === 'context') {
    if (!evidenceId) {
      return { finding: null, supported: false, wrong: false, misplaced: false }
    }
    const card = EVIDENCE_BY_ID[evidenceId]
    return {
      finding: {
        id: `statement-${statement.id}`,
        target: statement.id,
        label: claimLabel(index),
        detail: card
          ? `Карточка «${card.title}» приложена к контексту, который не требует доказательств.`
          : 'К контексту приложена неизвестная карточка.',
        result: 'warn',
      },
      supported: false,
      wrong: false,
      misplaced: true,
    }
  }

  if (!evidenceId) {
    return {
      finding: {
        id: `statement-${statement.id}`,
        target: statement.id,
        label: claimLabel(index),
        detail: 'Нет карточки. Утверждение осталось без доказательства.',
        result: 'fail',
      },
      supported: false,
      wrong: false,
      misplaced: false,
    }
  }

  const card = EVIDENCE_BY_ID[evidenceId]
  if (!card) {
    return {
      finding: {
        id: `statement-${statement.id}`,
        target: statement.id,
        label: claimLabel(index),
        detail: 'Карточка не найдена в реестре доказательств.',
        result: 'fail',
      },
      supported: false,
      wrong: true,
      misplaced: false,
    }
  }

  const inPool = level.evidencePool.includes(evidenceId)
  const supported = inPool && card.supports.includes(statement.id)

  if (!supported) {
    return {
      finding: {
        id: `statement-${statement.id}`,
        target: statement.id,
        label: claimLabel(index),
        detail: inPool
          ? `Карточка «${card.title}» не подтверждает это утверждение.`
          : `Карточка «${card.title}» не входит в материалы этого дела.`,
        result: 'fail',
      },
      supported: false,
      wrong: true,
      misplaced: false,
    }
  }

  return {
    finding: {
      id: `statement-${statement.id}`,
      target: statement.id,
      label: claimLabel(index),
      detail: `Подтверждено: «${card.title}».`,
      result: 'pass',
    },
    supported: true,
    wrong: false,
    misplaced: false,
  }
}

function controlsFinding(
  level: ComplianceLevel,
  selected: string[],
  missing: string[],
  extra: number,
  weak: number,
): AuditFinding {
  const missingLabels = missing.flatMap((id) => {
    const control = level.controls.find((item) => item.id === id)
    return control ? [control.label] : []
  })
  const weakLabels = selected.flatMap((id) => {
    const control = level.controls.find((item) => item.id === id)
    return control && control.role === 'weak' ? [control.label] : []
  })

  if (missing.length > 0 || weak > 0) {
    const parts: string[] = []
    if (missing.length > 0) parts.push(`не хватает: ${listLabels(missingLabels)}`)
    if (weak > 0) parts.push(`слабые меры: ${listLabels(weakLabels)}`)
    return {
      id: 'controls',
      target: 'controls',
      label: 'План мер',
      detail: `${parts.join('; ')}.`,
      result: 'fail',
    }
  }

  if (extra > 0) {
    return {
      id: 'controls',
      target: 'controls',
      label: 'План мер',
      detail: `Обязательные меры на месте, но ${extra} ${extra === 1 ? 'мера' : 'меры'} сверх плана.`,
      result: 'warn',
    }
  }

  return {
    id: 'controls',
    target: 'controls',
    label: 'План мер',
    detail: 'Меры пропорциональны риску и закрывают обязательные пробелы.',
    result: 'pass',
  }
}

function verdictFor(
  classificationCorrect: boolean,
  claimsTotal: number,
  claimsSupported: number,
  missingControls: number,
  weakControls: number,
  score: number,
): Verdict {
  const complete =
    classificationCorrect &&
    claimsTotal > 0 &&
    claimsSupported === claimsTotal &&
    missingControls === 0 &&
    weakControls === 0

  if (complete) return 'approved'
  if (classificationCorrect && claimsSupported > 0 && score >= 50) return 'conditions'
  return 'rejected'
}

function headlineFor(verdict: Verdict): string {
  if (verdict === 'approved') return 'Дело принято'
  if (verdict === 'conditions') return 'Нужны условия'
  return 'Дело отклонено'
}

export function evaluateLevel(level: ComplianceLevel, submission: Submission): AuditReport {
  const statements = statementsForLevel(level)
  const expectedCategory = level.classify?.correct ?? level.stage.risk
  const submittedCategory = level.classify ? submission.category : expectedCategory
  const classificationCorrect = submittedCategory === expectedCategory
  const classificationScore = classificationCorrect ? 20 : 0

  const findings: AuditFinding[] = []
  const unsupportedClaims: string[] = []
  const wrongEvidence: string[] = []
  const misplacedEvidence: string[] = []
  let claimsTotal = 0
  let claimsSupported = 0

  findings.push({
    id: 'classification',
    target: 'classification',
    label: 'Классификация',
    detail: level.classify
      ? classificationCorrect
        ? `Режим «${RISK_CATEGORY_META[expectedCategory].label}» подтверждён.`
        : submittedCategory
          ? `Выбран «${RISK_CATEGORY_META[submittedCategory].label}», ожидался «${RISK_CATEGORY_META[expectedCategory].label}».`
          : 'Штамп классификации не поставлен.'
      : `Режим «${RISK_CATEGORY_META[expectedCategory].label}» унаследован и не менялся.`,
    result: classificationCorrect ? 'pass' : 'fail',
  })

  statements.forEach((statement, index) => {
    const result = statementFinding(statement, index, submission, level)
    if (result.finding) findings.push(result.finding)
    if (statement.kind === 'claim') {
      claimsTotal += 1
      if (result.supported) claimsSupported += 1
      else unsupportedClaims.push(statement.id)
      if (result.wrong) wrongEvidence.push(statement.id)
    }
    if (result.misplaced) misplacedEvidence.push(statement.id)
  })

  const selected = [...new Set(submission.controls)].filter((id) =>
    level.controls.some((control) => control.id === id),
  )
  const missingControls = level.requiredControls.filter((id) => !selected.includes(id))
  const extraControls = selected.filter((id) => !level.requiredControls.includes(id)).length
  const weakControls = selected.filter((id) => {
    const control = level.controls.find((item) => item.id === id)
    return control?.role === 'weak'
  }).length
  const coreSelected = level.requiredControls.length - missingControls.length
  const coreTotal = level.requiredControls.length

  const controlsScore = clamp(
    (coreTotal > 0 ? coreSelected / coreTotal : 1) * 25 - weakControls * 8,
    0,
    25,
  )
  const evidenceScore = claimsTotal > 0 ? (claimsSupported / claimsTotal) * 40 : 40
  const precisionScore = clamp(
    15 - extraControls * 6 - misplacedEvidence.length * 4 - wrongEvidence.length * 3,
    0,
    15,
  )
  const score = clamp(
    Math.round(classificationScore + evidenceScore + controlsScore + precisionScore),
    0,
    100,
  )
  const verdict = verdictFor(
    classificationCorrect,
    claimsTotal,
    claimsSupported,
    missingControls.length,
    weakControls,
    score,
  )
  const stars = Math.min(starsForScore(score), classificationCorrect ? 3 : 1) as 0 | 1 | 2 | 3
  const bureaucracy = clamp(
    extraControls * 25 + weakControls * 15 + misplacedEvidence.length * 10 + wrongEvidence.length * 8,
    0,
    100,
  )

  findings.push(
    controlsFinding(level, selected, missingControls, extraControls, weakControls),
  )

  if (level.boss) {
    findings.push({
      id: 'final-decision',
      target: 'final',
      label: 'Финальное решение',
      detail:
        verdict === 'approved'
          ? 'Пакет полный. Совет может одобрить масштаб.'
          : verdict === 'conditions'
            ? 'Совет получает решение с условиями, а не полное одобрение.'
            : 'Совет не получает оснований для запуска.',
      result: verdict === 'approved' ? 'pass' : verdict === 'conditions' ? 'warn' : 'fail',
    })
  }

  const issues: string[] = []
  if (!classificationCorrect) issues.push('неверная классификация')
  if (unsupportedClaims.length > 0) {
    issues.push(
      `${unsupportedClaims.length} ${unsupportedClaims.length === 1 ? 'утверждение' : 'утверждений'} без доказательств`,
    )
  }
  if (missingControls.length > 0) {
    const labels = missingControls.flatMap((id) => {
      const control = level.controls.find((item) => item.id === id)
      return control ? [control.label] : []
    })
    issues.push(`не хватает мер: ${listLabels(labels)}`)
  }
  if (weakControls > 0) issues.push('выбраны слабые меры')
  if (extraControls > 0) issues.push(`${extraControls} мер сверх плана`)

  const summary =
    verdict === 'approved'
      ? 'Классификация верна, утверждения подтверждены, обязательные меры на месте. Лишних бумаг нет.'
      : `Аудитор видит пробелы: ${issues.join('; ')}.`

  return {
    score,
    stars,
    verdict,
    headline: headlineFor(verdict),
    summary,
    classificationCorrect,
    classificationScore,
    claimsTotal,
    claimsSupported,
    unsupportedClaims,
    wrongEvidence,
    misplacedEvidence,
    coreTotal,
    coreSelected,
    missingControls,
    extraControls,
    weakControls,
    evidenceScore: Math.round(evidenceScore),
    controlsScore: Math.round(controlsScore),
    precisionScore: Math.round(precisionScore),
    bureaucracy,
    findings,
  }
}

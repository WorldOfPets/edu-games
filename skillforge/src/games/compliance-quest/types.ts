export const RISK_CATEGORIES = ['prohibited', 'high', 'limited', 'minimal'] as const
export type RiskCategory = (typeof RISK_CATEGORIES)[number]

export type StatementKind = 'claim' | 'context'

export type CaseStatement = {
  id: string
  kind: StatementKind
  text: string
}

export type EvidenceKind = 'document' | 'log' | 'test' | 'contract'

export type EvidenceCard = {
  id: string
  title: string
  source: string
  kind: EvidenceKind
  summary: string
  supports: string[]
}

export type ControlRole = 'core' | 'helpful' | 'excess' | 'weak'
export type ControlKind = 'process' | 'tech' | 'legal' | 'paper' | 'contract'

export type ControlOption = {
  id: string
  label: string
  detail: string
  kind: ControlKind
  role: ControlRole
}

export type ClassificationTask = {
  prompt: string
  options: RiskCategory[]
  correct: RiskCategory
}

export type SystemStage = {
  name: string
  version: string
  purpose: string
  data: string
  change: string
  risk: RiskCategory
}

export type ComplianceLevel = {
  id: number
  chapter: 1 | 2 | 3
  title: string
  stage: SystemStage
  brief: string
  objective: string
  classify?: ClassificationTask
  statements: string[]
  evidencePool: string[]
  controls: ControlOption[]
  requiredControls: string[]
  maxControls: number
  hint: string
  debrief: string
  auditor: string
  regulation: string
  boss?: boolean
}

export type Submission = {
  category: RiskCategory | null
  evidence: Record<string, string>
  controls: string[]
}

export type FindingResult = 'pass' | 'fail' | 'warn'

export type AuditFinding = {
  id: string
  target: string
  label: string
  detail: string
  result: FindingResult
}

export type Verdict = 'approved' | 'conditions' | 'rejected'

export type AuditReport = {
  score: number
  stars: 0 | 1 | 2 | 3
  verdict: Verdict
  headline: string
  summary: string
  classificationCorrect: boolean
  classificationScore: number
  claimsTotal: number
  claimsSupported: number
  unsupportedClaims: string[]
  wrongEvidence: string[]
  misplacedEvidence: string[]
  coreTotal: number
  coreSelected: number
  missingControls: string[]
  extraControls: number
  weakControls: number
  evidenceScore: number
  controlsScore: number
  precisionScore: number
  bureaucracy: number
  findings: AuditFinding[]
}

export type ComplianceLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type ComplianceGameProgress = {
  version: string
  levels: Record<string, ComplianceLevelProgress>
  achievements: string[]
}

export type ComplianceProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'compliance-quest': ComplianceGameProgress
  }
}

export type ComplianceResultInput = {
  stars: 0 | 1 | 2 | 3
  score: number
  passed: boolean
}

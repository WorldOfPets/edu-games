import { describe, expect, it } from 'vitest'
import {
  CASE_STATEMENTS,
  COMPLIANCE_CHAPTERS,
  COMPLIANCE_LEVELS,
  COMPLIANCE_TOTAL_LEVELS,
  EVIDENCE_BY_ID,
  EVIDENCE_CARDS,
  RISK_CATEGORY_META,
  statementsForLevel,
} from '../../src/games/compliance-quest/levels'
import { evaluateLevel, starsForScore } from '../../src/games/compliance-quest/engine'
import {
  COMPLIANCE_ACHIEVEMENTS,
  COMPLIANCE_GAME_ID,
  COMPLIANCE_STORAGE_KEY,
  createComplianceProgress,
  getChapterCompleted,
  getChapterStars,
  getComplianceGame,
  getComplianceLevelProgress,
  getCompletedCount,
  getNextLevel,
  getTotalStars,
  isComplianceLevelUnlocked,
  mergeComplianceProgress,
  parseComplianceProgress,
  recordLevelResult,
  serializeComplianceProgress,
} from '../../src/games/compliance-quest/progress'
import { RISK_CATEGORIES } from '../../src/games/compliance-quest/types'
import type {
  ComplianceLevel,
  ComplianceLevelProgress,
  ComplianceProgress,
  Submission,
} from '../../src/games/compliance-quest/types'

function optimalSubmission(level: ComplianceLevel): Submission {
  const evidence: Record<string, string> = {}
  const used = new Set<string>()

  for (const statement of statementsForLevel(level)) {
    if (statement.kind !== 'claim') continue
    const card = level.evidencePool
      .map((id) => EVIDENCE_BY_ID[id])
      .find((item) => item && !used.has(item.id) && item.supports.includes(statement.id))
    if (!card) {
      throw new Error(`Уровень ${level.id}: нет доказательства для ${statement.id}`)
    }
    evidence[statement.id] = card.id
    used.add(card.id)
  }

  return {
    category: level.classify?.correct ?? level.stage.risk,
    evidence,
    controls: [...level.requiredControls],
  }
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

describe('compliance-quest levels', () => {
  it('has 12 levels, 3 chapters of 4, and a final boss', () => {
    expect(COMPLIANCE_TOTAL_LEVELS).toBe(12)
    expect(COMPLIANCE_LEVELS.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    expect(COMPLIANCE_CHAPTERS.map((chapter) => chapter.id)).toEqual([1, 2, 3])
    for (const chapter of COMPLIANCE_CHAPTERS) {
      expect(COMPLIANCE_LEVELS.filter((level) => level.chapter === chapter.id)).toHaveLength(4)
    }
    expect(COMPLIANCE_LEVELS[11].boss).toBe(true)
    expect(COMPLIANCE_LEVELS.filter((level) => level.boss)).toHaveLength(1)
  })

  it('keeps briefs under 70 words and gives every level a concrete debrief', () => {
    for (const level of COMPLIANCE_LEVELS) {
      expect(wordCount(level.brief), `level ${level.id} brief`).toBeLessThanOrEqual(70)
      expect(level.brief.length).toBeGreaterThan(80)
      expect(level.objective.length).toBeGreaterThan(10)
      expect(level.hint.length).toBeGreaterThan(20)
      expect(level.debrief.length).toBeGreaterThan(40)
      expect(level.auditor.length).toBeGreaterThan(10)
      expect(level.regulation.length).toBeGreaterThan(5)
      expect(level.stage.name.length).toBeGreaterThan(2)
    }
    expect(new Set(COMPLIANCE_LEVELS.map((level) => level.title)).size).toBe(12)
  })

  it('ships exactly 40 unique statements with valid kinds and text', () => {
    expect(CASE_STATEMENTS).toHaveLength(40)
    expect(new Set(CASE_STATEMENTS.map((statement) => statement.id)).size).toBe(40)
    for (const statement of CASE_STATEMENTS) {
      expect(statement.text.length).toBeGreaterThan(20)
      expect(['claim', 'context']).toContain(statement.kind)
    }
    expect(CASE_STATEMENTS.filter((statement) => statement.kind === 'claim').length).toBe(29)
    expect(CASE_STATEMENTS.filter((statement) => statement.kind === 'context').length).toBe(11)
  })

  it('ships exactly 20 unique evidence cards that only support real statements', () => {
    expect(EVIDENCE_CARDS).toHaveLength(20)
    expect(new Set(EVIDENCE_CARDS.map((card) => card.id)).size).toBe(20)
    const statementIds = new Set(CASE_STATEMENTS.map((statement) => statement.id))
    for (const card of EVIDENCE_CARDS) {
      expect(card.title.length).toBeGreaterThan(3)
      expect(card.summary.length).toBeGreaterThan(10)
      expect(card.supports.length).toBeGreaterThan(0)
      for (const statementId of card.supports) {
        expect(statementIds.has(statementId), `${card.id} supports ${statementId}`).toBe(true)
      }
    }
  })

  it('references only known statements and evidence in every level', () => {
    const statementIds = new Set(CASE_STATEMENTS.map((statement) => statement.id))
    const evidenceIds = new Set(EVIDENCE_CARDS.map((card) => card.id))
    const usedStatements = new Set<string>()

    for (const level of COMPLIANCE_LEVELS) {
      expect(level.statements.length).toBeGreaterThanOrEqual(3)
      expect(level.statements.length).toBeLessThanOrEqual(4)
      expect(new Set(level.statements).size).toBe(level.statements.length)
      expect(new Set(level.evidencePool).size).toBe(level.evidencePool.length)
      expect(level.evidencePool.length).toBeGreaterThanOrEqual(4)
      for (const statementId of level.statements) {
        expect(statementIds.has(statementId), `level ${level.id} statement ${statementId}`).toBe(true)
        usedStatements.add(statementId)
      }
      for (const evidenceId of level.evidencePool) {
        expect(evidenceIds.has(evidenceId), `level ${level.id} evidence ${evidenceId}`).toBe(true)
      }
    }

    expect(usedStatements.size).toBe(40)
  })

  it('gives every claim at least one distinct evidence card in its own pool', () => {
    for (const level of COMPLIANCE_LEVELS) {
      const used = new Set<string>()
      for (const statement of statementsForLevel(level)) {
        if (statement.kind !== 'claim') continue
        const card = level.evidencePool
          .map((id) => EVIDENCE_BY_ID[id])
          .find((item) => item && !used.has(item.id) && item.supports.includes(statement.id))
        expect(card, `level ${level.id}, ${statement.id}`).toBeTruthy()
        if (card) used.add(card.id)
      }
    }
  })

  it('validates classification metadata and options', () => {
    expect(RISK_CATEGORIES).toHaveLength(4)
    for (const category of RISK_CATEGORIES) {
      expect(RISK_CATEGORY_META[category].label.length).toBeGreaterThan(3)
      expect(RISK_CATEGORY_META[category].description.length).toBeGreaterThan(20)
    }
    for (const level of COMPLIANCE_LEVELS) {
      expect(RISK_CATEGORIES).toContain(level.stage.risk)
      if (!level.classify) continue
      expect(level.classify.options.length).toBeGreaterThanOrEqual(2)
      expect(new Set(level.classify.options).size).toBe(level.classify.options.length)
      expect(level.classify.options).toContain(level.classify.correct)
      for (const option of level.classify.options) {
        expect(RISK_CATEGORIES).toContain(option)
      }
    }
    expect(COMPLIANCE_LEVELS.filter((level) => level.classify)).toHaveLength(4)
  })

  it('keeps the control rack consistent and proportional', () => {
    const allControlIds = new Set<string>()
    for (const level of COMPLIANCE_LEVELS) {
      expect(level.controls.length).toBeGreaterThanOrEqual(5)
      expect(level.maxControls).toBeGreaterThanOrEqual(level.requiredControls.length)
      expect(level.maxControls).toBeLessThanOrEqual(level.controls.length)
      expect(new Set(level.controls.map((control) => control.id)).size).toBe(level.controls.length)
      for (const control of level.controls) {
        expect(allControlIds.has(control.id), `duplicate control ${control.id}`).toBe(false)
        allControlIds.add(control.id)
        expect(control.label.length).toBeGreaterThan(4)
        expect(control.detail.length).toBeGreaterThan(15)
      }
      for (const requiredId of level.requiredControls) {
        const control = level.controls.find((item) => item.id === requiredId)
        expect(control, `level ${level.id} required ${requiredId}`).toBeTruthy()
        expect(control?.role).toBe('core')
      }
      const coreIds = level.controls
        .filter((control) => control.role === 'core')
        .map((control) => control.id)
      expect(new Set(coreIds)).toEqual(new Set(level.requiredControls))
    }
  })

  it('makes every level solvable with an approved 100-point pack', () => {
    for (const level of COMPLIANCE_LEVELS) {
      const report = evaluateLevel(level, optimalSubmission(level))
      expect(report.verdict, `level ${level.id}`).toBe('approved')
      expect(report.score, `level ${level.id}`).toBe(100)
      expect(report.stars, `level ${level.id}`).toBe(3)
      expect(report.claimsSupported).toBe(report.claimsTotal)
      expect(report.missingControls).toEqual([])
      expect(report.unsupportedClaims).toEqual([])
      expect(report.extraControls).toBe(0)
      expect(report.precisionScore).toBe(15)
      expect(report.findings.some((finding) => finding.result === 'fail')).toBe(false)
    }
  })
})

describe('compliance-quest engine', () => {
  const first = COMPLIANCE_LEVELS[0]
  const optimal = optimalSubmission(first)

  it('scores a correct classification and a complete pack', () => {
    const report = evaluateLevel(first, optimal)
    expect(report.classificationCorrect).toBe(true)
    expect(report.classificationScore).toBe(20)
    expect(report.evidenceScore).toBe(40)
    expect(report.controlsScore).toBe(25)
    expect(report.score).toBe(100)
    expect(report.stars).toBe(3)
    expect(report.bureaucracy).toBe(0)
    expect(report.findings[0]?.result).toBe('pass')
  })

  it('rejects a wrong classification even with a complete pack', () => {
    const report = evaluateLevel(first, { ...optimal, category: 'minimal' })
    expect(report.classificationCorrect).toBe(false)
    expect(report.classificationScore).toBe(0)
    expect(report.verdict).toBe('rejected')
    expect(report.stars).toBe(1)
    expect(report.findings[0]?.result).toBe('fail')
  })

  it('marks missing evidence as unsupported and forces conditions', () => {
    const report = evaluateLevel(first, {
      ...optimal,
      evidence: { s03: 'e02' },
    })
    expect(report.claimsTotal).toBe(2)
    expect(report.claimsSupported).toBe(1)
    expect(report.unsupportedClaims).toEqual(['s02'])
    expect(report.verdict).toBe('conditions')
    expect(report.score).toBe(80)
    expect(report.stars).toBe(2)
  })

  it('detects a wrong evidence card and penalises precision', () => {
    const report = evaluateLevel(first, {
      ...optimal,
      evidence: { s02: 'e04', s03: 'e02' },
    })
    expect(report.wrongEvidence).toEqual(['s02'])
    expect(report.unsupportedClaims).toEqual(['s02'])
    expect(report.precisionScore).toBe(12)
    expect(report.verdict).toBe('conditions')
    const finding = report.findings.find((item) => item.target === 's02')
    expect(finding?.result).toBe('fail')
    expect(finding?.detail).toContain('не подтверждает')
  })

  it('warns when evidence is clipped to a context row', () => {
    const level = COMPLIANCE_LEVELS[1]
    const base = optimalSubmission(level)
    const report = evaluateLevel(level, {
      ...base,
      evidence: { ...base.evidence, s04: 'e08' },
    })
    expect(report.misplacedEvidence).toEqual(['s04'])
    expect(report.precisionScore).toBe(11)
    const finding = report.findings.find((item) => item.target === 's04')
    expect(finding?.result).toBe('warn')
    expect(report.verdict).toBe('approved')
  })

  it('separates missing core controls from extra bureaucracy', () => {
    const missing = evaluateLevel(first, { ...optimal, controls: ['l1-human-check'] })
    expect(missing.missingControls).toEqual(['l1-appeal'])
    expect(missing.verdict).toBe('conditions')
    expect(missing.stars).toBe(2)

    const extra = evaluateLevel(first, {
      ...optimal,
      controls: [...first.requiredControls, 'l1-model-card', 'l1-nda'],
    })
    expect(extra.extraControls).toBe(2)
    expect(extra.precisionScore).toBe(3)
    expect(extra.score).toBe(88)
    expect(extra.stars).toBe(2)
    expect(extra.bureaucracy).toBe(50)
  })

  it('never approves a plan with a weak control', () => {
    const level = COMPLIANCE_LEVELS[1]
    const report = evaluateLevel(level, {
      ...optimalSubmission(level),
      controls: [...level.requiredControls, 'l2-forever'],
    })
    expect(report.weakControls).toBe(1)
    expect(report.verdict).toBe('conditions')
    expect(report.controlsScore).toBe(17)
  })

  it('uses stable star thresholds', () => {
    expect(starsForScore(100)).toBe(3)
    expect(starsForScore(92)).toBe(3)
    expect(starsForScore(91)).toBe(2)
    expect(starsForScore(72)).toBe(2)
    expect(starsForScore(71)).toBe(1)
    expect(starsForScore(50)).toBe(1)
    expect(starsForScore(49)).toBe(0)
  })

  it('is deterministic for the same submission', () => {
    const a = evaluateLevel(first, optimal)
    const b = evaluateLevel(first, optimal)
    expect(a).toEqual(b)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('resolves the boss with the same auditor rules', () => {
    const boss = COMPLIANCE_LEVELS[11]
    const report = evaluateLevel(boss, optimalSubmission(boss))
    expect(report.verdict).toBe('approved')
    expect(report.findings.some((finding) => finding.id === 'final-decision')).toBe(true)
    expect(report.findings.at(-1)?.result).toBe('pass')
  })
})

describe('compliance-quest progress', () => {
  it('uses the scoped storage key and starts with only level 1 open', () => {
    const progress = createComplianceProgress()
    expect(COMPLIANCE_STORAGE_KEY).toBe('skillforge.compliance-quest.v1')
    expect(COMPLIANCE_GAME_ID).toBe('compliance-quest')
    expect(getComplianceGame(progress).levels).toEqual({})
    expect(isComplianceLevelUnlocked(progress, 1)).toBe(true)
    expect(isComplianceLevelUnlocked(progress, 2)).toBe(false)
    expect(getComplianceLevelProgress(progress, 1).status).toBe('unlocked')
    expect(getComplianceLevelProgress(progress, 2).status).toBe('locked')
    expect(getNextLevel(progress)).toBe(1)
    expect(getCompletedCount(progress)).toBe(0)
    expect(getTotalStars(progress)).toBe(0)
  })

  it('records a passed run, unlocks the next level and keeps the best result', () => {
    let progress = createComplianceProgress()
    progress = recordLevelResult(progress, 1, { stars: 3, score: 96, passed: true })
    const first = getComplianceLevelProgress(progress, 1)
    expect(first.status).toBe('completed')
    expect(first.stars).toBe(3)
    expect(first.bestScore).toBe(96)
    expect(first.attempts).toBe(1)
    expect(first.completedAt).toBeTruthy()
    expect(isComplianceLevelUnlocked(progress, 2)).toBe(true)
    expect(getNextLevel(progress)).toBe(2)

    progress = recordLevelResult(progress, 1, { stars: 1, score: 80, passed: true })
    const again = getComplianceLevelProgress(progress, 1)
    expect(again.stars).toBe(3)
    expect(again.bestScore).toBe(96)
    expect(again.attempts).toBe(2)
    expect(again.completedAt).toBe(first.completedAt)
  })

  it('counts failed attempts without completing the level', () => {
    let progress = createComplianceProgress()
    progress = recordLevelResult(progress, 1, { stars: 1, score: 52, passed: false })
    const level = getComplianceLevelProgress(progress, 1)
    expect(level.status).toBe('unlocked')
    expect(level.stars).toBe(0)
    expect(level.bestScore).toBe(52)
    expect(level.attempts).toBe(1)
    expect(level.completedAt).toBeNull()
    expect(isComplianceLevelUnlocked(progress, 2)).toBe(false)
  })

  it('tracks chapter stars and total stars', () => {
    let progress = createComplianceProgress()
    progress = recordLevelResult(progress, 1, { stars: 3, score: 100, passed: true })
    progress = recordLevelResult(progress, 2, { stars: 2, score: 85, passed: true })
    expect(getChapterCompleted(progress, 1)).toBe(2)
    expect(getChapterStars(progress, 1)).toBe(5)
    expect(getChapterStars(progress, 2)).toBe(0)
    expect(getTotalStars(progress)).toBe(5)
    expect(getCompletedCount(progress)).toBe(2)
  })

  it('awards achievements for completed cases and a clean shelf', () => {
    let progress = createComplianceProgress()
    for (let levelId = 1; levelId <= 12; levelId += 1) {
      progress = recordLevelResult(progress, levelId, { stars: 3, score: 100, passed: true })
    }
    const achievements = getComplianceGame(progress).achievements
    for (const achievement of COMPLIANCE_ACHIEVEMENTS) {
      expect(achievements).toContain(achievement.id)
    }
    expect(getNextLevel(progress)).toBe(12)
    expect(getTotalStars(progress)).toBe(36)
  })

  it('exports schema v1 and parses its own export with a BOM', () => {
    let progress = createComplianceProgress()
    progress = recordLevelResult(progress, 1, { stars: 3, score: 97, passed: true })
    const text = serializeComplianceProgress(progress)
    expect(text).toContain('"schemaVersion": 1')
    expect(text).toContain('"app": "skillforge"')
    expect(text).toContain('"compliance-quest"')
    const parsed = parseComplianceProgress(`\uFEFF${text}`)
    expect(parsed.schemaVersion).toBe(1)
    expect(parsed.app).toBe('skillforge')
    expect(parsed.games['compliance-quest'].levels['1']?.bestScore).toBe(97)
  })

  it('rejects invalid JSON, schema and level values', () => {
    expect(() => parseComplianceProgress('not json')).toThrow('корректным JSON')
    expect(() => parseComplianceProgress(JSON.stringify({ schemaVersion: 2 }))).toThrow(
      'версия схемы',
    )
    expect(() =>
      parseComplianceProgress(
        JSON.stringify({ schemaVersion: 1, app: 'other', games: {} }),
      ),
    ).toThrow('SkillForge')
    expect(() =>
      parseComplianceProgress(JSON.stringify({ schemaVersion: 1, app: 'skillforge', games: {} })),
    ).toThrow('Compliance Quest')

    const badLevels = (levels: Record<string, unknown>): string =>
      JSON.stringify({
        schemaVersion: 1,
        app: 'skillforge',
        exportedAt: '2026-12-12T00:00:00.000Z',
        player: { alias: 'player', createdAt: '2026-12-12T00:00:00.000Z' },
        games: {
          'compliance-quest': { version: '1.0.0', levels, achievements: [] },
        },
      })

    expect(() =>
      parseComplianceProgress(
        badLevels({
          '13': { status: 'completed', stars: 3, bestScore: 10, attempts: 1, completedAt: null },
        }),
      ),
    ).toThrow('Неизвестный уровень')
    expect(() =>
      parseComplianceProgress(
        badLevels({
          '1': { status: 'completed', stars: 4, bestScore: 10, attempts: 1, completedAt: null },
        }),
      ),
    ).toThrow('звёзды')
    expect(() =>
      parseComplianceProgress(
        badLevels({
          '1': { status: 'completed', stars: 2, bestScore: 120, attempts: 1, completedAt: null },
        }),
      ),
    ).toThrow('score')
    expect(() =>
      parseComplianceProgress(
        badLevels({
          '1': { status: 'completed', stars: 2, bestScore: 90, attempts: -1, completedAt: null },
        }),
      ),
    ).toThrow('attempts')
  })

  it('derives achievements from imported completed levels even if the list is empty', () => {
    const parsed = parseComplianceProgress(
      JSON.stringify({
        schemaVersion: 1,
        app: 'skillforge',
        exportedAt: '2026-12-12T00:00:00.000Z',
        player: { alias: 'player', createdAt: '2026-12-12T00:00:00.000Z' },
        games: {
          'compliance-quest': {
            version: '1.0.0',
            levels: {
              '1': {
                status: 'completed',
                stars: 3,
                bestScore: 100,
                attempts: 1,
                completedAt: '2026-12-12T00:00:00.000Z',
              },
            },
            achievements: [],
          },
        },
      }),
    )
    expect(parsed.games['compliance-quest'].achievements).toContain('first-case')
  })

  it('merges progress by maximum result and completed status', () => {
    let current = createComplianceProgress()
    current = recordLevelResult(current, 1, { stars: 3, score: 96, passed: true })
    current = recordLevelResult(current, 2, { stars: 1, score: 70, passed: true })

    let incoming = createComplianceProgress()
    incoming = recordLevelResult(incoming, 1, { stars: 2, score: 100, passed: true })
    incoming = recordLevelResult(incoming, 1, { stars: 1, score: 60, passed: true })
    incoming = recordLevelResult(incoming, 3, { stars: 2, score: 88, passed: true })

    const merged = mergeComplianceProgress(current, incoming)
    const level1 = getComplianceLevelProgress(merged, 1)
    const level2 = getComplianceLevelProgress(merged, 2)
    const level3 = getComplianceLevelProgress(merged, 3)
    expect(level1.stars).toBe(3)
    expect(level1.bestScore).toBe(100)
    expect(level1.attempts).toBe(2)
    expect(level2.stars).toBe(1)
    expect(level2.bestScore).toBe(70)
    expect(level3.status).toBe('completed')
    expect(getCompletedCount(merged)).toBe(3)
  })

  it('never lowers a completed level when later attempts fail', () => {
    let progress = createComplianceProgress()
    progress = recordLevelResult(progress, 1, { stars: 3, score: 100, passed: true })
    const completedAt = getComplianceLevelProgress(progress, 1).completedAt
    progress = recordLevelResult(progress, 1, { stars: 0, score: 30, passed: false })
    const level: ComplianceLevelProgress = getComplianceLevelProgress(progress, 1)
    expect(level.status).toBe('completed')
    expect(level.stars).toBe(3)
    expect(level.bestScore).toBe(100)
    expect(level.completedAt).toBe(completedAt)
  })

  it('keeps the player payload and achievements across a merge', () => {
    let current: ComplianceProgress = createComplianceProgress()
    current.player.alias = 'student'
    let incoming = createComplianceProgress()
    incoming = recordLevelResult(incoming, 1, { stars: 3, score: 100, passed: true })
    incoming.games['compliance-quest'].achievements.push('first-case')
    const merged = mergeComplianceProgress(current, incoming)
    expect(merged.player.alias).toBe('student')
    expect(merged.games['compliance-quest'].achievements).toContain('first-case')
  })
})

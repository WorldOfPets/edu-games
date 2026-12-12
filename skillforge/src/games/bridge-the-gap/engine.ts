import type {
  BlockKind,
  BlockTrace,
  BridgeLevel,
  BuildIssue,
  BuildMeters,
  CouncilCheckResult,
  Dimension,
  ExplanationResult,
  MessageBlock,
  ObjectionOption,
  ObjectionResult,
  Retelling,
  RetellingLine,
} from './types'

export const DIMENSION_KEYS: Dimension[] = [
  'fidelity',
  'usefulness',
  'trust',
  'clarity',
]

export const DIMENSION_LABELS: Record<Dimension, string> = {
  fidelity: 'Точность',
  usefulness: 'Польза',
  trust: 'Доверие',
  clarity: 'Ясность',
}

export const DIMENSION_HINTS: Record<Dimension, string> = {
  fidelity: 'Совпадает ли пересказ с тем, что ты хотел сказать.',
  usefulness: 'Понятно ли человеку, что делать дальше и зачем это ему.',
  trust: 'Не спрятал ли ты риск, цену или неприятную часть.',
  clarity: 'Уложился ли ты в формат и обошёлся ли без непонятных слов.',
}

export const KIND_LABELS: Record<BlockKind, string> = {
  fact: 'Факт',
  analogy: 'Аналогия',
  number: 'Число',
  risk: 'Риск',
  action: 'Действие',
  caveat: 'Оговорка',
  nextStep: 'Следующий шаг',
}

export const QUALITY_LABELS: Record<ObjectionOption['quality'], string> = {
  strong: 'точный',
  partial: 'частичный',
  weak: 'слабый',
}

export const BASE_SCORE = 50

const MISFIT_PENALTY = {
  fidelity: 16,
  usefulness: 12,
  trust: 12,
  clarity: 10,
}

const OBJECTION_EFFECTS: Record<
  ObjectionOption['quality'],
  { trust: number; usefulness: number }
> = {
  strong: { trust: 8, usefulness: 5 },
  partial: { trust: 1, usefulness: 0 },
  weak: { trust: -26, usefulness: -10 },
}

export function clampDimension(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function starsForScore(score: number): 0 | 1 | 2 | 3 {
  if (score >= 86) return 3
  if (score >= 68) return 2
  if (score >= 50) return 1
  return 0
}

export function blockFits(level: BridgeLevel, block: MessageBlock): boolean {
  return block.fits.includes(level.audience.id)
}

function selectedBlocks(level: BridgeLevel, blockIds: string[]): MessageBlock[] {
  const selected = new Set(blockIds)
  return level.blocks.filter((block) => selected.has(block.id))
}

export function buildMeters(level: BridgeLevel, blockIds: string[]): BuildMeters {
  const blocks = selectedBlocks(level, blockIds)
  return {
    seconds: blocks.reduce((sum, block) => sum + block.seconds, 0),
    attention: blocks.reduce((sum, block) => sum + block.attention, 0),
    count: blockIds.length,
    maxSeconds: level.constraint.maxSeconds,
    maxAttention: level.constraint.maxAttention,
    minBlocks: level.constraint.minBlocks,
    maxBlocks: level.constraint.maxBlocks,
  }
}

export function validateBuild(level: BridgeLevel, blockIds: string[]): BuildIssue[] {
  const issues: BuildIssue[] = []
  const known = new Map(level.blocks.map((block) => [block.id, block] as const))
  const seen = new Set<string>()

  for (const id of blockIds) {
    if (!known.has(id)) {
      issues.push({
        code: 'unknown',
        message: `Блока «${id}» нет в этом брифинге.`,
      })
      continue
    }
    if (seen.has(id)) {
      issues.push({
        code: 'duplicate',
        message: `Блок «${known.get(id)?.label ?? id}» выбран дважды.`,
      })
    }
    seen.add(id)
  }

  if (blockIds.length < level.constraint.minBlocks) {
    issues.push({
      code: 'too-few',
      message: `Нужно минимум ${level.constraint.minBlocks} блока, выбрано ${blockIds.length}.`,
    })
  }
  if (blockIds.length > level.constraint.maxBlocks) {
    issues.push({
      code: 'too-many',
      message: `В формат влезает не больше ${level.constraint.maxBlocks} блоков, выбрано ${blockIds.length}.`,
    })
  }

  const meters = buildMeters(level, blockIds)
  if (meters.seconds > level.constraint.maxSeconds) {
    issues.push({
      code: 'over-time',
      message: `Речь длится ${meters.seconds} секунд при лимите ${level.constraint.maxSeconds}.`,
    })
  }
  if (meters.attention > level.constraint.maxAttention) {
    issues.push({
      code: 'over-attention',
      message: `Слишком много деталей: ${meters.attention} из ${level.constraint.maxAttention} внимания.`,
    })
  }

  return issues
}

function assertBuild(level: BridgeLevel, blockIds: string[]): void {
  const issues = validateBuild(level, blockIds)
  if (issues.length > 0) {
    throw new Error(issues.map((issue) => issue.message).join(' '))
  }
}

function findObjection(
  level: BridgeLevel,
  objectionId: string,
): ObjectionOption {
  const option = level.objection.options.find((item) => item.id === objectionId)
  if (!option) {
    throw new Error(`Неизвестный ответ на возражение: «${objectionId}».`)
  }
  return option
}

function buildRetelling(
  level: BridgeLevel,
  blocks: MessageBlock[],
  unexplained: string[],
  askBlock: MessageBlock | null,
): { retelling: Retelling; misfits: number } {
  const lines: RetellingLine[] = []
  let misfits = 0

  for (const block of blocks) {
    if (blockFits(level, block)) {
      lines.push({
        id: `${block.id}-heard`,
        kind: 'heard',
        text: block.heard ?? block.text,
      })
    } else {
      misfits += 1
      lines.push({
        id: `${block.id}-misread`,
        kind: 'misread',
        text:
          block.misread ??
          `«${block.label}» прозвучало мимо: я услышал(а) детали, но не понял(а), зачем они мне.`,
      })
    }
  }

  for (const term of unexplained) {
    lines.push({
      id: `jargon-${term}`,
      kind: 'jargon',
      text: `Слово «${term}» я не понял(а).`,
    })
  }

  if (!askBlock) {
    lines.push({
      id: 'missing-ask',
      kind: 'missing',
      text: 'Чего ты хочешь от меня, не прозвучало.',
    })
  }

  const content = lines
    .filter((line) => line.kind === 'heard' || line.kind === 'misread')
    .map((line) => line.text)
    .join(' ')

  return {
    misfits,
    retelling: {
      summary: content || 'После такого объяснения у меня не осталось картины.',
      lines,
      jargon: unexplained,
      heardAsk: askBlock?.heard ?? null,
      misfits,
    },
  }
}

function lowestDimension(breakdown: Record<Dimension, number>): Dimension {
  return DIMENSION_KEYS.reduce((lowest, key) =>
    breakdown[key] < breakdown[lowest] ? key : lowest,
  )
}

function resultHeadline(
  level: BridgeLevel,
  stars: 0 | 1 | 2 | 3,
  council: CouncilCheckResult[],
): string {
  if (level.councilChecks && council.length > 0) {
    const passed = council.filter((check) => check.passed).length
    if (passed === council.length) return 'Совет увидел цену и план'
    if (passed === 0) return 'Совет не поверил'
    return 'Совет не свёл картину'
  }
  if (stars === 3) return 'Поняли с первого раза'
  if (stars === 2) return 'Поняли, но не всё'
  if (stars === 1) return 'Услышали половину'
  return 'Пересказ развалился'
}

function resultVerdict(
  level: BridgeLevel,
  breakdown: Record<Dimension, number>,
  stars: 0 | 1 | 2 | 3,
  unexplained: string[],
  askIncluded: boolean,
  council: CouncilCheckResult[],
  objection: ObjectionResult | null,
): string {
  if (level.councilChecks && council.length > 0) {
    const failed = council.filter((check) => !check.passed)
    if (failed.length > 0) {
      return `Совет не пропустил решение: ${failed
        .map((check) => `${check.audience} — ${check.actual} при пороге ${check.min}`)
        .join('; ')}. Даже сильные части не заменяют проваленную проверку.`
    }
  }
  if (level.constraint.noJargon && unexplained.length > 0) {
    return `Ограничение «без жаргона» нарушено: ${unexplained.join(', ')}. Пересказ выдал тебя с головой.`
  }
  if (level.constraint.requireAsk && !askIncluded) {
    return 'Аудитория поняла идею, но не поняла, что от неё требуется. Без просьбы разговор не заканчивается действием.'
  }
  if (objection?.quality === 'weak') {
    return 'Основное объяснение дошло, но ответ на возражение разрушил доверие. Человек услышал не заботу, а отговорку.'
  }
  if (stars === 3) {
    return 'Пересказ совпал с замыслом: факт, цена и просьба дошли без искажений. Можно двигаться дальше.'
  }
  if (stars === 2) {
    return `Главное дошло, но провисла «${DIMENSION_LABELS[
      lowestDimension(breakdown)
    ].toLowerCase()}». Пересобери объяснение под этот провал.`
  }
  if (stars === 1) {
    return 'Человек собрал только часть картины. Слишком много деталей или не тот язык — проверь, что осталось в пересказе.'
  }
  return 'Аудитория не поняла ни решения, ни своей роли. Это не провал знания, а провал перевода на её язык.'
}

export function simulateExplanation(
  level: BridgeLevel,
  blockIds: string[],
  objectionId?: string,
): ExplanationResult {
  assertBuild(level, blockIds)

  const blocks = selectedBlocks(level, blockIds)
  const selectedIds = new Set(blockIds)
  const coreCovered = level.coreFactIds.every((id) => selectedIds.has(id))

  let fidelity = BASE_SCORE
  let usefulness = BASE_SCORE
  let trust = BASE_SCORE
  let clarity = BASE_SCORE

  const traces: BlockTrace[] = []
  const introduced = new Set<string>()
  const explained = new Set<string>()
  let askBlock: MessageBlock | null = null
  let concernAddressed = false

  for (const block of blocks) {
    const fits = blockFits(level, block)
    if (fits) {
      fidelity += block.effects.fidelity
      usefulness += block.effects.usefulness
      trust += block.effects.trust
      clarity += block.effects.clarity
      if (block.concern) concernAddressed = true
    } else {
      fidelity -= MISFIT_PENALTY.fidelity
      usefulness -= MISFIT_PENALTY.usefulness
      trust -= MISFIT_PENALTY.trust
      clarity -= MISFIT_PENALTY.clarity
    }

    for (const term of block.jargon ?? []) introduced.add(term)
    for (const term of block.explains ?? []) explained.add(term)
    if (block.ask) askBlock = block

    traces.push({
      blockId: block.id,
      kind: block.kind,
      label: block.label,
      text: block.text,
      fits,
      seconds: block.seconds,
      attention: block.attention,
      heard: fits
        ? (block.heard ?? block.text)
        : (block.misread ?? block.heard ?? block.text),
    })
  }

  if (concernAddressed) trust += 6

  const unexplained = [...introduced].filter((term) => !explained.has(term))
  const askIncluded = askBlock !== null
  const askRequired = level.constraint.requireAsk

  if (askIncluded) {
    usefulness += 4
    trust += 2
  }

  if (!coreCovered) fidelity = Math.min(fidelity, 52)
  if (askRequired && !askIncluded) {
    usefulness = Math.min(usefulness, 62)
    trust = Math.min(trust, 72)
    clarity = Math.min(clarity, 75)
  }

  clarity -= unexplained.length * 11
  trust -= unexplained.length * 4

  let objection: ObjectionResult | null = null
  if (objectionId) {
    const option = findObjection(level, objectionId)
    const effect = OBJECTION_EFFECTS[option.quality]
    trust += effect.trust
    usefulness += effect.usefulness
    objection = {
      optionId: option.id,
      label: option.label,
      quality: option.quality,
      reply: option.reply,
    }
  }

  const breakdown: Record<Dimension, number> = {
    fidelity: clampDimension(fidelity),
    usefulness: clampDimension(usefulness),
    trust: clampDimension(trust),
    clarity: clampDimension(clarity),
  }

  const noJargonViolation = level.constraint.noJargon && unexplained.length > 0
  if (noJargonViolation) {
    breakdown.clarity = Math.min(breakdown.clarity, 58)
    breakdown.trust = Math.min(breakdown.trust, 70)
  }

  const score = Math.round(
    breakdown.fidelity * 0.34 +
      breakdown.usefulness * 0.26 +
      breakdown.trust * 0.24 +
      breakdown.clarity * 0.16,
  )

  let stars = starsForScore(score)
  if (askRequired && !askIncluded) stars = Math.min(stars, 2) as 0 | 1 | 2 | 3
  if (noJargonViolation) stars = Math.min(stars, 2) as 0 | 1 | 2 | 3
  if (objection?.quality === 'weak') stars = Math.min(stars, 2) as 0 | 1 | 2 | 3

  const council: CouncilCheckResult[] = (level.councilChecks ?? []).map((check) => ({
    ...check,
    actual: breakdown[check.dimension],
    passed: breakdown[check.dimension] >= check.min,
  }))
  const councilPassed = council.every((check) => check.passed)
  if (level.councilChecks && !councilPassed) {
    stars = Math.min(stars, 1) as 0 | 1 | 2 | 3
  }

  const constraintPassed = !noJargonViolation
  const passed =
    stars > 0 &&
    constraintPassed &&
    (!level.councilChecks || councilPassed)

  const { retelling } = buildRetelling(level, blocks, unexplained, askBlock)

  return {
    levelId: level.id,
    blockIds: [...blockIds],
    breakdown,
    score,
    stars,
    passed,
    coreCovered,
    askIncluded,
    unexplainedJargon: unexplained,
    constraintPassed,
    retelling,
    traces,
    objection,
    council,
    headline: resultHeadline(level, stars, council),
    verdict: resultVerdict(
      level,
      breakdown,
      stars,
      unexplained,
      askIncluded,
      council,
      objection,
    ),
    lowestDimension: lowestDimension(breakdown),
  }
}

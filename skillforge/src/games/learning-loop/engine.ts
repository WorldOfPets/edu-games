import type {
  LoopSummary,
  PracticeCard,
  WeekCriteria,
  WeekDay,
  WeekLevel,
  WeekLogEntry,
  WeekMetrics,
  WeekPlan,
  WeekResult,
} from './types'

export const DAY_LABELS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
export const DAY_LONG = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье',
]

const NATURAL_RECOVERY = 2
const TIRED_BELOW = 30
const TIRED_FACTOR = 0.7
const REVIEW_ECHO_RETENTION = 4
const REVIEW_ECHO_SKILL = 1

export function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function emptyPlan(level: WeekLevel): WeekPlan {
  return Array.from({ length: level.slots }, () => null)
}

export function normalizePlan(level: WeekLevel, plan: WeekPlan): WeekPlan {
  const used = new Set<string>()
  return Array.from({ length: level.slots }, (_, index) => {
    const id = plan[index] ?? null
    if (!id || used.has(id)) return null
    if (!level.hand.some((card) => card.id === id)) return null
    used.add(id)
    return id
  })
}

export function findCard(level: WeekLevel, id: string | null): PracticeCard | undefined {
  if (!id) return undefined
  return level.hand.find((card) => card.id === id)
}

export function planCards(level: WeekLevel, plan: WeekPlan): Array<PracticeCard | undefined> {
  const clean = normalizePlan(level, plan)
  return clean.map((id) => findCard(level, id))
}

export function planFilled(plan: WeekPlan): number {
  return plan.filter((id) => id !== null).length
}

type ReviewPoint = { index: number; day: number; card: PracticeCard }

function reviewPoints(level: WeekLevel, plan: WeekPlan): ReviewPoint[] {
  const clean = normalizePlan(level, plan)
  const points: ReviewPoint[] = []
  clean.forEach((id, index) => {
    const card = findCard(level, id)
    if (card?.kind === 'review') {
      points.push({ index, day: level.slotDays[index] ?? 6, card })
    }
  })
  return points
}

function reviewGap(points: ReviewPoint[]): number | null {
  if (points.length < 2) return null
  let gap = 7
  for (let index = 1; index < points.length; index += 1) {
    gap = Math.min(gap, points[index].day - points[index - 1].day)
  }
  return gap
}

function echoDaysFor(points: ReviewPoint[]): number[] {
  const days = new Set<number>()
  for (const point of points) {
    for (const offset of [1, 3]) {
      const day = point.day + offset
      if (day <= 6) days.add(day)
    }
  }
  return [...days].sort((a, b) => a - b)
}

export function describeLoop(level: WeekLevel, plan: WeekPlan): LoopSummary {
  const points = reviewPoints(level, plan)
  const gap = reviewGap(points)
  const echoDays = echoDaysFor(points)
  const spaced = points.length >= 2 && gap !== null && gap >= 2
  const crammed = points.length >= 2 && gap !== null && gap < 2

  let status: string
  let tone: LoopSummary['tone']
  if (points.length === 0) {
    status =
      level.dueReviews > 0
        ? `Петля не замкнута: ${level.dueReviews} старых повторений всплывут.`
        : 'Нет повторений: удержание просядет к воскресенью.'
    tone = 'bad'
  } else if (crammed) {
    status = 'Две точки подряд — это зубрёжка, а не петля.'
    tone = 'bad'
  } else if (points.length === 1) {
    status = `Одна точка и ${echoDays.length} возврата — петля началась.`
    tone = level.dueReviews > 0 ? 'warn' : 'good'
  } else {
    status = `Интервалы по ${gap} дня — петля работает.`
    tone = 'good'
  }

  return {
    reviewDays: points.map((point) => ({
      index: point.index,
      day: point.day,
      title: point.card.title,
    })),
    echoDays,
    gap,
    spaced,
    crammed,
    status,
    tone,
  }
}

function applyMetrics(metrics: WeekMetrics, effect: Partial<WeekMetrics>): void {
  if (effect.skill !== undefined) metrics.skill = clamp(metrics.skill + effect.skill)
  if (effect.retention !== undefined) {
    metrics.retention = clamp(metrics.retention + effect.retention)
  }
  if (effect.consistency !== undefined) {
    metrics.consistency = clamp(metrics.consistency + effect.consistency)
  }
  if (effect.energy !== undefined) metrics.energy = clamp(metrics.energy + effect.energy)
}

export function starsForCriteria(goalMet: boolean, criteria: WeekCriteria): 0 | 1 | 2 | 3 {
  if (!goalMet) return 0
  const met = [criteria.retention, criteria.consistency, criteria.efficiency].filter(Boolean).length
  if (met === 0) return 1
  return Math.min(3, met) as 1 | 2 | 3
}

export function simulateWeek(level: WeekLevel, plan: WeekPlan): WeekResult {
  const clean = normalizePlan(level, plan)
  const points = reviewPoints(level, clean)
  const gap = reviewGap(points)
  const crammed = points.length >= 2 && gap !== null && gap < 2
  const spaced = points.length >= 2 && gap !== null && gap >= 2
  const echoCounts = new Map<number, number[]>()
  for (const point of points) {
    for (const offset of [1, 3]) {
      const day = point.day + offset
      if (day > 6) continue
      const list = echoCounts.get(day) ?? []
      list.push(point.day)
      echoCounts.set(day, list)
    }
  }

  const metrics: WeekMetrics = { ...level.baseline }
  const log: WeekLogEntry[] = []
  const days: WeekDay[] = []
  const scheduled = new Map<number, PracticeCard>()
  clean.forEach((id, index) => {
    const card = findCard(level, id)
    if (card) scheduled.set(level.slotDays[index] ?? 6, card)
  })

  let spent = 0
  let producedSkill = 0
  let lastTheoryDay: number | null = null
  let burnout = false
  let missedReviews = 0
  let reviewEchoes = 0
  let examPlaced = false
  let examOnTime = false
  let examTooEarly = false
  let requiredCompleted = level.requiredCardId === undefined

  if (points.length > 0 && level.dueReviews > 0) {
    metrics.retention = clamp(metrics.retention + 2)
    log.push({
      day: 1,
      tone: 'good',
      text: `Старый долг закрыт: ${level.dueReviews} повторений вернулись в петлю. +2 удержания.`,
    })
  }

  for (let day = 0; day < 7; day += 1) {
    const notes: string[] = []
    const echoes = echoCounts.get(day) ?? []
    const card = scheduled.get(day)
    const event = level.events.find((item) => item.day === day)

    metrics.energy = clamp(metrics.energy + NATURAL_RECOVERY)

    if (event) {
      if (event.effect) applyMetrics(metrics, event.effect)
      notes.push(`${event.title}: ${event.detail}`)
      log.push({ day, tone: event.tone, text: `${event.title}. ${event.detail}` })
    }

    if (echoes.length > 0) {
      const echoFactor = crammed ? 0.4 : 1
      const retentionGain = Math.max(1, Math.round(echoes.length * REVIEW_ECHO_RETENTION * echoFactor))
      const skillGain = Math.max(1, Math.round(echoes.length * REVIEW_ECHO_SKILL * echoFactor))
      metrics.retention = clamp(metrics.retention + retentionGain)
      metrics.skill = clamp(metrics.skill + skillGain)
      producedSkill += skillGain
      reviewEchoes += echoes.length
      notes.push(`Петля вернула карточки: +${retentionGain} удержания.`)
      log.push({
        day,
        tone: crammed ? 'bad' : 'good',
        text: `Повторение из петли: +${retentionGain} удержания, +${skillGain} навыка.`,
      })
    }

    if (day === 1 && level.dueReviews > 0 && points.length === 0) {
      missedReviews = level.dueReviews
      metrics.retention = clamp(metrics.retention - 9)
      notes.push(`Просрочено повторений: ${missedReviews}. −9 удержания.`)
      log.push({
        day,
        tone: 'bad',
        text: `${missedReviews} просроченных повторений всплыли. Удержание −9.`,
      })
    }

    if (card) {
      const energyBefore = metrics.energy
      const tired = energyBefore < TIRED_BELOW
      let skillGain = card.effect.skill
      let retentionGain = card.effect.retention
      let consistencyGain = card.effect.consistency
      let multiplier = tired ? TIRED_FACTOR : 1
      if (level.gainMultiplier !== undefined) multiplier *= level.gainMultiplier
      if (crammed && card.kind === 'review') multiplier *= 0.6

      let specialNote: string | null = null
      let specialTone: WeekLogEntry['tone'] = 'neutral'
      let projectFailed = false

      if (card.requiresSkill !== undefined) {
        if (metrics.skill < card.requiresSkill) {
          projectFailed = true
          skillGain = 2
          retentionGain = -4
          consistencyGain = -3
          specialNote = `Проект раньше времени: нужно ${card.requiresSkill} навыка, было ${metrics.skill}.`
          specialTone = 'bad'
        } else {
          specialNote = `Проект пошёл: навык ${metrics.skill} ≥ ${card.requiresSkill}.`
        }
      }

      if (card.kind === 'exam') {
        examPlaced = true
        if (day < 4) {
          examTooEarly = true
          skillGain = 2
          retentionGain = -2
          consistencyGain = 0
          specialNote = 'Экзамен назначен слишком рано: комиссия ещё не готова.'
        } else {
          examOnTime = true
          skillGain = Math.round(5 + metrics.retention * 0.18)
          retentionGain = 2
          consistencyGain = 4
          specialNote = `Экзамен сдан: ${skillGain} навыка из ${metrics.retention} удержания.`
        }
      }

      let synergy = 0
      if (card.focus && lastTheoryDay !== null && day - lastTheoryDay <= 2 && !card.requiresSkill) {
        synergy = 3
        notes.push('Теория рядом с практикой: +3 навыка.')
        log.push({ day, tone: 'good', text: 'Теория → практика: связь сработала, +3 навыка.' })
      }
      if (card.focus && lastTheoryDay !== null && day - lastTheoryDay <= 2 && card.requiresSkill) {
        synergy = 2
      }

      if (tired) {
        notes.push('Мало энергии: эффект карточки снижен.')
        log.push({ day, tone: 'bad', text: 'Ты садишься за стол без сил: эффект снижен на 30%.' })
      }

      metrics.energy = clamp(metrics.energy + card.effect.energy)
      if (card.effect.energy < 0) spent += Math.abs(card.effect.energy)

      const appliedSkill = Math.round(skillGain * multiplier) + synergy
      metrics.skill = clamp(metrics.skill + appliedSkill)
      metrics.retention = clamp(metrics.retention + Math.round(retentionGain * multiplier))
      metrics.consistency = clamp(metrics.consistency + consistencyGain)
      if (appliedSkill > 0) producedSkill += appliedSkill

      if (card.kind === 'theory') lastTheoryDay = day
      if (card.id === level.requiredCardId && !projectFailed) requiredCompleted = true

      if (specialNote) {
        notes.push(specialNote)
        log.push({ day, tone: specialTone, text: specialNote })
      }

      log.push({
        day,
        tone: tired ? 'bad' : 'neutral',
        text: `${card.title}: навык ${metrics.skill}, удержание ${metrics.retention}, энергия ${metrics.energy}.`,
      })

      if (metrics.energy <= 0) {
        burnout = true
        notes.push('Энергия кончилась. Неделя оборвалась.')
        log.push({ day, tone: 'bad', text: 'Выгорание: энергия на нуле, неделя оборвалась.' })
        days.push(snapshot(day, card.id, echoes, event?.title ?? null, metrics, notes))
        break
      }
    } else if (level.slotDays.includes(day)) {
      notes.push('Пустой день: привычка не закрепилась.')
    }

    days.push(snapshot(day, card?.id ?? null, echoes, event?.title ?? null, metrics, notes))
  }

  if (burnout) {
    metrics.consistency = clamp(metrics.consistency - 25)
  }

  const emptySlots = clean.filter((id) => id === null).length
  if (emptySlots > 0) metrics.consistency = clamp(metrics.consistency - emptySlots * 7)
  if (spaced) metrics.consistency = clamp(metrics.consistency + 5)
  if (crammed) metrics.consistency = clamp(metrics.consistency - 7)

  const skillGain = Math.max(0, metrics.skill - level.baseline.skill)
  const retentionGain = metrics.retention - level.baseline.retention
  const energySpent = Math.max(1, spent)
  const efficiency = clamp((producedSkill / energySpent / Math.max(0.1, level.targets.par)) * 100)

  const examRequired = level.examCardId !== undefined
  const reviewsPlaced = points.length >= (level.minReviews ?? 0)
  const goalMet =
    !burnout &&
    metrics.skill >= level.targets.skill &&
    requiredCompleted &&
    reviewsPlaced &&
    (!examRequired || (examPlaced && examOnTime))

  const criteria: WeekCriteria = {
    retention: metrics.retention >= level.targets.retention,
    consistency: metrics.consistency >= level.targets.consistency,
    efficiency: efficiency >= level.targets.efficiency,
  }
  const stars = starsForCriteria(goalMet, criteria)

  const skillRatio = Math.min(1, metrics.skill / Math.max(1, level.targets.skill))
  let score = Math.round(
    skillRatio * 35 +
      metrics.retention * 0.25 +
      metrics.consistency * 0.15 +
      efficiency * 0.15 +
      metrics.energy * 0.1,
  )
  score = clamp(score)
  if (!goalMet) score = Math.min(score, 58)
  if (burnout) score = Math.min(score, 34)

  const headline = burnout
    ? 'Выгорание на неделе'
    : !goalMet && examRequired && !examPlaced
      ? 'Экзамен остался в руке'
      : !goalMet && !requiredCompleted
        ? 'Ключевое действие не сделано'
        : !goalMet && !reviewsPlaced
          ? 'Петля не собрана'
          : !goalMet
            ? 'Цель недели не взята'
            : stars === 3
              ? points.length > 0
                ? 'Петля замкнулась'
                : 'Неделя собрана'
              : 'Неделя прожита'

  const missing: string[] = []
  if (!criteria.retention) missing.push('удержание')
  if (!criteria.consistency) missing.push('регулярность')
  if (!criteria.efficiency) missing.push('КПД')
  let verdict: string
  if (burnout) {
    verdict = 'Энергия кончилась раньше воскресенья. Отдых — часть плана, а не награда за него.'
  } else if (examRequired && !examPlaced) {
    verdict = 'Ты дошёл до конца недели, но не поставил экзамен в календарь. Защита не состоялась.'
  } else if (examTooEarly) {
    verdict = 'Экзамен нельзя сдать в середине недели: сначала нужны практика и повторения.'
  } else if (!requiredCompleted) {
    const required = level.hand.find((card) => card.id === level.requiredCardId)
    verdict = required
      ? `Ключевое действие «${required.title}» не сработало. Без него цель недели не считается взятой.`
      : 'Ключевое действие недели не сработало. Без него цель не считается взятой.'
  } else if (!reviewsPlaced) {
    verdict = `Для этой недели нужно минимум ${level.minReviews ?? 0} точки петли. Повторения — не бонус.`
  } else if (!goalMet) {
    const deficit = Math.max(0, level.targets.skill - metrics.skill)
    verdict = `До цели ${deficit} навыка. Смотри, какие действия сработали, и переиграй неделю.`
  } else if (stars === 3) {
    verdict = 'Навык, удержание и регулярность в зелёной зоне. Неделя собрана как петля, а не как рывок.'
  } else {
    verdict = `Цель взята, но провисает: ${missing.join(', ')}. Переиграй, чтобы забрать третью звезду.`
  }

  return {
    levelId: level.id,
    plan: clean,
    days,
    final: metrics,
    efficiency,
    energySpent,
    skillGain,
    producedSkill,
    retentionGain,
    goalMet,
    burnout,
    examPlaced,
    examOnTime,
    missedReviews,
    reviewEchoes,
    spaced,
    crammed,
    criteria,
    stars,
    score,
    headline,
    verdict,
    log,
  }
}

function snapshot(
  day: number,
  cardId: string | null,
  echoes: number[],
  eventTitle: string | null,
  metrics: WeekMetrics,
  notes: string[],
): WeekDay {
  return {
    day,
    label: DAY_LABELS[day],
    cardId,
    echoFrom: [...echoes],
    eventTitle,
    energy: metrics.energy,
    skill: metrics.skill,
    retention: metrics.retention,
    consistency: metrics.consistency,
    notes: [...notes],
  }
}

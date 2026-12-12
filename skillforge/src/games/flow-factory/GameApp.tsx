import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import type {
  Build,
  Decision,
  DecisionOption,
  EventResponse,
  EventResponses,
  FactoryEvent,
  FlowProgress,
  Level,
  RunOutcome,
  Simulation,
  Station,
  TickPoint,
} from './types'
import {
  FF_CHAPTERS,
  FF_TOTAL_LEVELS,
  flowFactoryLevels,
  findFlowLevel,
} from './levels'
import {
  FLOW_SCORE_MAX,
  isBuildComplete,
  previewLine,
  simulateLevel,
} from './engine'
import {
  FLOW_ACHIEVEMENT_LABELS,
  getFlowChapterCompleted,
  getFlowChapterStars,
  getFlowCompletedCount,
  getFlowLevelProgress,
  getFlowNextLevel,
  getFlowTotalStars,
  isFlowLevelUnlocked,
  loadFlowProgress,
  mergeFlowProgress,
  parseFlowProgress,
  recordFlowRun,
  resetFlowProgress,
  saveFlowProgress,
  serializeFlowProgress,
} from './progress'
import './styles.css'

type FlowRoute = { name: 'hub' } | { name: 'play'; level: number }

const HUB_HASH = '#/games/flow-factory'

const DECISION_KIND_LABELS: Record<Decision['kind'], string> = {
  machines: 'Оборудование',
  buffer: 'Буфер',
  staffing: 'Бригада',
  energy: 'Энергия',
  routing: 'Маршрут',
  automation: 'Автоматизация',
}

const EVENT_KIND_LABELS: Record<FactoryEvent['kind'], string> = {
  failure: 'Поломка',
  energy: 'Энергия',
  supplier: 'Поставка',
  quality: 'Качество',
}

function readRoute(): FlowRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/flow-factory\/play\/(\d+)$/)
  if (match) {
    const level = Number(match[1])
    if (level >= 1 && level <= FF_TOTAL_LEVELS) return { name: 'play', level }
  }
  return { name: 'hub' }
}

function playHash(level: number): string {
  return `${HUB_HASH}/play/${level}`
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function formatMoney(value: number): string {
  return `${formatNumber(Math.round(value))} ₽`
}

function formatMoneyRate(value: number): string {
  return `${formatMoney(value)}/ч`
}

function formatPercent(value: number, digits = 0): string {
  return `${formatNumber(value, digits)}%`
}

function formatTick(tick: number): string {
  return `${tick + 1}-я минута`
}

function preferReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function scrollTo(node: HTMLElement | null): void {
  if (!node) return
  node.scrollIntoView({ behavior: preferReducedMotion() ? 'auto' : 'smooth', block: 'start' })
}

function stationName(level: Level, id: string | undefined): string {
  if (!id) return 'линия'
  return level.stations.find((station) => station.id === id)?.name ?? id
}

function optionFacts(level: Level, option: DecisionOption): string[] {
  const effect = option.effect
  const facts: string[] = []
  if (effect.costPerHour > 0) facts.push(`+${formatMoneyRate(effect.costPerHour)}`)
  if (effect.energyKw > 0) facts.push(`+${formatNumber(effect.energyKw)} кВт`)
  if (effect.energyKw < 0) facts.push(`−${formatNumber(Math.abs(effect.energyKw))} кВт`)
  if (effect.capacityMultiplier > 0) {
    facts.push(`+${formatNumber(effect.capacityMultiplier * 100)}% линии`)
  }
  if (effect.stationId && effect.stationMultiplier !== 1) {
    const delta = (effect.stationMultiplier - 1) * 100
    facts.push(
      `${stationName(level, effect.stationId)} ${delta >= 0 ? '+' : '−'}${formatNumber(
        Math.abs(delta),
      )}%`,
    )
  }
  if (effect.bufferCapacity !== null) {
    facts.push(`буфер ${formatNumber(effect.bufferCapacity)} ед.`)
  }
  if (effect.yieldBonus > 0) {
    facts.push(`брак −${formatNumber(effect.yieldBonus * 100, 1)} п.п.`)
  }
  if (effect.yieldBonus < 0) {
    facts.push(`брак +${formatNumber(Math.abs(effect.yieldBonus) * 100, 1)} п.п.`)
  }
  if (effect.recoveryBonus > 0) {
    facts.push(`ремонт −${formatNumber(effect.recoveryBonus)} мин`)
  }
  if (effect.recoveryBonus < 0) {
    facts.push(`ремонт +${formatNumber(Math.abs(effect.recoveryBonus))} мин`)
  }
  if (effect.energyProtection > 0) {
    facts.push(`энергия: защита ${formatNumber(effect.energyProtection * 100)}%`)
  }
  if (effect.disruptionProtection > 0) {
    facts.push(`сбои: −${formatNumber(effect.disruptionProtection * 100)}%`)
  }
  if (effect.supplyProtection > 0) {
    facts.push(`поставки: защита ${formatNumber(effect.supplyProtection * 100)}%`)
  }
  if (effect.staff > 0) facts.push(`+${formatNumber(effect.staff)} чел.`)
  if (effect.staff < 0) facts.push(`−${formatNumber(Math.abs(effect.staff))} чел.`)
  return facts.length > 0 ? facts.slice(0, 6) : ['без доплат']
}

function responseFacts(response: EventResponse): string[] {
  const effect = response.effect
  const facts: string[] = []
  if (effect.cost > 0) facts.push(`+${formatMoney(effect.cost)}`)
  if (effect.durationDelta < 0) {
    facts.push(`простой −${formatNumber(Math.abs(effect.durationDelta))} мин`)
  }
  if (effect.durationDelta > 0) {
    facts.push(`простой +${formatNumber(effect.durationDelta)} мин`)
  }
  if (effect.capacityProtection > 0) {
    facts.push(`мощность +${formatNumber(effect.capacityProtection * 100)}%`)
  }
  if (effect.energyProtection > 0) {
    facts.push(`энергия +${formatNumber(effect.energyProtection * 100)}%`)
  }
  if (effect.supplyProtection > 0) {
    facts.push(`поставки +${formatNumber(effect.supplyProtection * 100)}%`)
  }
  if (effect.scrapPenalty > 0) {
    facts.push(`брак +${formatNumber(effect.scrapPenalty * 100, 1)} п.п.`)
  }
  if (effect.scrapPenalty < 0) {
    facts.push(`брак −${formatNumber(Math.abs(effect.scrapPenalty) * 100, 1)} п.п.`)
  }
  return facts.length > 0 ? facts : ['без затрат']
}

function StarIcon({ filled = true }: { filled?: boolean }) {
  return (
    <svg
      className={filled ? 'star star-filled' : 'star'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function StarRow({ stars }: { stars: number }) {
  return (
    <span className="star-row" role="img" aria-label={`${stars} из 3 звёзд`}>
      {[1, 2, 3].map((value) => (
        <StarIcon key={value} filled={value <= stars} />
      ))}
    </span>
  )
}

function ArrowIcon() {
  return (
    <svg className="arrow-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="lock-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function CheckIcon({ danger = false }: { danger?: boolean }) {
  return danger ? (
    <svg className="ff-alert-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  ) : (
    <svg className="check-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function FactoryGlyph() {
  return (
    <svg className="ff-factory-glyph" viewBox="0 0 420 190" aria-hidden="true" focusable="false">
      <path className="ff-glyph-line" d="M18 154h384" />
      <path className="ff-glyph-roof" d="M28 154V86l52-28 52 28v68M132 154V64l52-28 52 28v90M236 154V94l48-24 48 24v60h48V54" />
      <path className="ff-glyph-window" d="M48 108h16v18H48zM78 108h16v18H78zM152 92h16v18h-16zM182 92h16v18h-16zM256 112h16v18h-16zM286 112h16v18h-16z" />
      <path className="ff-glyph-pipe" d="M330 54v-20h28V18" />
      <circle className="ff-glyph-dot" cx="66" cy="154" r="4" />
      <circle className="ff-glyph-dot" cx="192" cy="154" r="4" />
      <circle className="ff-glyph-dot" cx="322" cy="154" r="4" />
    </svg>
  )
}

function LevelCard({
  level,
  progress,
  onPlay,
}: {
  level: Level
  progress: FlowProgress
  onPlay: (id: number) => void
}) {
  const state = getFlowLevelProgress(progress, level.id)
  const unlocked = isFlowLevelUnlocked(progress, level.id)
  const label =
    state.status === 'completed'
      ? `Уровень ${level.id}: ${level.title}. ${state.stars} из 3 звёзд, лучший счёт ${state.bestScore}.`
      : unlocked
        ? `Уровень ${level.id}: ${level.title}. Доступен.`
        : `Уровень ${level.id}: ${level.title}. Заблокирован.`

  return (
    <button
      type="button"
      className={`level-card ff-level-card ${
        state.status === 'completed' ? 'is-completed' : ''
      } ${!unlocked ? 'is-locked' : ''}`}
      disabled={!unlocked}
      onClick={() => onPlay(level.id)}
      aria-label={label}
    >
      <span className="level-index">{String(level.id).padStart(2, '0')}</span>
      <span className="level-name">{level.title}</span>
      {unlocked ? (
        state.status === 'completed' ? (
          <StarRow stars={state.stars} />
        ) : (
          <span className="level-state">
            <ArrowIcon />
          </span>
        )
      ) : (
        <span className="level-state">
          <LockIcon />
        </span>
      )}
      <span className="ff-level-sub">
        {level.subtitle}
        {state.status === 'completed' ? ` · ${state.bestScore}/100` : ''}
      </span>
    </button>
  )
}

function TargetList({ level, simulation }: { level: Level; simulation: Simulation | null }) {
  const checks = simulation?.finished ? simulation.checks : []
  return (
    <ul className="ff-targets">
      <li className={checks.find((check) => check.id === 'throughput')?.pass ? 'is-pass' : ''}>
        <span>Выпуск</span>
        <b>≥ {formatNumber(level.target.throughput)} ед./ч</b>
      </li>
      <li className={checks.find((check) => check.id === 'cost')?.pass ? 'is-pass' : ''}>
        <span>Смета</span>
        <b>≤ {formatMoneyRate(level.target.budget)}</b>
      </li>
      <li className={checks.find((check) => check.id === 'scrap')?.pass ? 'is-pass' : ''}>
        <span>Брак</span>
        <b>≤ {formatNumber(level.target.maxScrap * 100, 1)}%</b>
      </li>
      <li className={checks.find((check) => check.id === 'resilience')?.pass ? 'is-pass' : ''}>
        <span>Потери от событий</span>
        <b>≤ {formatNumber(level.target.maxEventLoss, 1)} ед.</b>
      </li>
      <li>
        <span>Незавершёнка</span>
        <b>≤ {formatNumber(level.target.maxWip)} ед.</b>
      </li>
    </ul>
  )
}

function BudgetMeter({
  cost,
  budget,
}: {
  cost: number
  budget: number
}) {
  const ratio = budget > 0 ? cost / budget : 0
  const over = cost > budget
  return (
    <div
      className={`ff-budget ${over ? 'is-over' : ''}`}
      role="group"
      aria-label={`Смета смены: ${formatMoneyRate(cost)} из ${formatMoneyRate(budget)}`}
    >
      <div className="ff-budget-head">
        <span>Смета смены</span>
        <strong>{formatMoneyRate(cost)}</strong>
      </div>
      <div className="ff-meter-track" aria-hidden="true">
        <span style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <small>
        {over
          ? `Перерасход ${formatMoneyRate(cost - budget)}`
          : `Запас ${formatMoneyRate(budget - cost)}`}
      </small>
    </div>
  )
}

function FloorMap({
  level,
  preview,
  simulation,
  selectedId,
  onSelect,
}: {
  level: Level
  preview: ReturnType<typeof previewLine>
  simulation: Simulation | null
  selectedId: string
  onSelect: (id: string) => void
}) {
  const bottleneckId = simulation?.bottleneckId ?? preview.bottleneckId
  return (
    <div className="ff-floor" role="group" aria-label="План производственной линии">
      {level.stations.map((station, index) => {
        const result = simulation?.stations.find((item) => item.id === station.id)
        const previewStation = preview.stations.find((item) => item.id === station.id)
        const capacity =
          result?.capacityPerHour ?? previewStation?.capacityPerHour ?? station.baseRate
        const utilization = result?.utilization ?? 0
        const queue = result?.avgQueue ?? 0
        const isBottleneck = bottleneckId === station.id
        const isSelected = selectedId === station.id
        const queueText =
          index === 0
            ? 'вход из приёмки'
            : `очередь ${formatNumber(queue, 1)} ед.`
        const aria = `${station.name}. Мощность ${formatNumber(capacity)} единиц в час. ${
          result ? `Загрузка ${formatPercent(utilization)}. ${queueText}` : 'Смена ещё не запущена.'
        } ${isBottleneck ? 'Узкое место линии.' : ''}`
        return (
          <button
            type="button"
            key={station.id}
            className={`ff-station ${isSelected ? 'is-selected' : ''} ${
              isBottleneck ? 'is-bottleneck' : ''
            }`}
            aria-pressed={isSelected}
            aria-label={aria}
            onClick={() => onSelect(station.id)}
          >
            <span className="ff-station-top">
              <span className="mono">{String(index + 1).padStart(2, '0')}</span>
              <span className="ff-station-short">{station.short}</span>
            </span>
            <strong>{station.name}</strong>
            <span className="ff-station-rate">{formatNumber(capacity)} ед./ч</span>
            <span
              className="ff-station-meter"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(utilization)}
              aria-label={`Загрузка ${station.name}: ${formatPercent(utilization)}`}
            >
              <i
                className={utilization >= 95 ? 'is-hot' : utilization >= 75 ? 'is-warm' : ''}
                style={{ width: `${Math.min(100, Math.max(0, utilization))}%` }}
              />
            </span>
            <span className="ff-station-meta">
              {result ? `${formatPercent(utilization)} · ${queueText}` : station.role}
            </span>
            {isBottleneck && <span className="ff-station-badge">узкое место</span>}
          </button>
        )
      })}
    </div>
  )
}

function StationInspector({
  level,
  station,
  preview,
  simulation,
}: {
  level: Level
  station: Station
  preview: ReturnType<typeof previewLine>
  simulation: Simulation | null
}) {
  const result = simulation?.stations.find((item) => item.id === station.id)
  const previewStation = preview.stations.find((item) => item.id === station.id)
  const bottleneckId = simulation?.bottleneckId ?? preview.bottleneckId
  const isBottleneck = bottleneckId === station.id
  const index = level.stations.findIndex((item) => item.id === station.id)
  const previous = index > 0 ? level.stations[index - 1] : null
  const next = index < level.stations.length - 1 ? level.stations[index + 1] : null

  return (
    <section className="aside-card ff-inspector" aria-labelledby="ff-inspector-title">
      <span className="mono">Инспектор участка</span>
      <h2 id="ff-inspector-title">{station.name}</h2>
      <p className="ff-inspector-role">{station.role}</p>

      <dl className="ff-inspector-grid">
        <div>
          <dt>Мощность</dt>
          <dd>{formatNumber(result?.capacityPerHour ?? previewStation?.capacityPerHour ?? station.baseRate)} ед./ч</dd>
        </div>
        <div>
          <dt>Загрузка</dt>
          <dd>{result ? formatPercent(result.utilization) : 'до запуска'}</dd>
        </div>
        <div>
          <dt>Очередь</dt>
          <dd>{result ? `${formatNumber(result.avgQueue, 1)} ед.` : '—'}</dd>
        </div>
        <div>
          <dt>Макс. очередь</dt>
          <dd>{result ? `${formatNumber(result.maxQueue, 1)} ед.` : '—'}</dd>
        </div>
        <div>
          <dt>Энергия</dt>
          <dd>{formatNumber(station.energyKw)} кВт</dd>
        </div>
        <div>
          <dt>Смена</dt>
          <dd>{formatNumber(station.staff)} чел.</dd>
        </div>
      </dl>

      <div className={`ff-inspector-callout ${isBottleneck ? 'is-bottleneck' : ''}`}>
        <strong>{isBottleneck ? 'Это узкое место линии' : 'Участок не ограничивает выпуск'}</strong>
        <p>
          {isBottleneck
            ? 'Здесь самая низкая мощность. Очередь перед участком растёт, а следующие операции ждут. Добавь станок, смени маршрут или сократи простой.'
            : 'Мощность выше, чем у узкого места. Ускорять этот участок бессмысленно, пока не расшито ограничение.'}
        </p>
      </div>

      {result && (
        <div className="ff-inspector-ticks">
          <span>Простой из-за нехватки входа: {result.starvedTicks} мин</span>
          <span>Блокировка полным буфером: {result.blockedTicks} мин</span>
        </div>
      )}

      <p className="ff-inspector-route">
        {previous ? `После: ${previous.name}` : 'Вход линии'}
        {' · '}
        {next ? `Дальше: ${next.name}` : 'Выход на склад'}
      </p>
    </section>
  )
}

function BriefPanel({
  level,
  preview,
}: {
  level: Level
  preview: ReturnType<typeof previewLine>
}) {
  return (
    <section className="panel ff-brief" aria-labelledby="ff-brief-title">
      <div className="panel-label">
        <span className="mono">Брифинг смены</span>
        <span className="mono">
          {level.decisions.length} {plural(level.decisions.length, ['решение', 'решения', 'решений'])}
        </span>
      </div>
      <h2 id="ff-brief-title" className="ff-section-title">
        Что нужно сделать
      </h2>
      <p className="brief-text">{level.brief}</p>
      <ul className="ff-constraints">
        {level.constraints.map((constraint) => (
          <li key={constraint}>{constraint}</li>
        ))}
      </ul>
      <div className="ff-brief-foot">
        <span className="mono">Узкое место до запуска</span>
        <strong>{preview.bottleneckName}</strong>
        <span>{formatNumber(preview.capacityPerHour)} ед./ч</span>
      </div>
      <details className="ff-event-plan">
        <summary>
          План смены · {level.events.length}{' '}
          {plural(level.events.length, ['событие', 'события', 'событий'])}
        </summary>
        <ol>
          {level.events.map((request) => (
            <li key={request.id}>
              <span className="mono">{formatTick(request.atTick)}</span>
              <span>
                <b>{request.title}</b>
                <span>{EVENT_KIND_LABELS[request.kind]}</span>
              </span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}

function DecisionPanel({
  level,
  build,
  onChange,
  onRun,
  onReset,
  decisionsRef,
}: {
  level: Level
  build: Build
  onChange: (decisionId: string, optionId: string) => void
  onRun: () => void
  onReset: () => void
  decisionsRef: RefObject<HTMLElement | null>
}) {
  const selectedCount = level.decisions.filter((decision) =>
    decision.options.some((option) => option.id === build[decision.id]),
  ).length
  const complete = isBuildComplete(level, build)

  return (
    <section
      className="panel ff-builder"
      ref={decisionsRef}
      tabIndex={-1}
      aria-labelledby="ff-builder-title"
    >
      <div className="panel-label">
        <span className="mono">Конфигурация</span>
        <span className="mono">
          {selectedCount}/{level.decisions.length} решений
        </span>
      </div>
      <h2 id="ff-builder-title" className="ff-section-title">
        Собери линию под эту смену
      </h2>
      <p className="ff-builder-lead">
        Каждое решение меняет мощность, стоимость или устойчивость. После запуска можно
        вернуться и переиграть смену.
      </p>

      <div className="ff-decisions">
        {level.decisions.map((decision, index) => (
          <fieldset className="ff-decision" key={decision.id}>
            <legend>
              <span className="mono">
                {String(index + 1).padStart(2, '0')} · {DECISION_KIND_LABELS[decision.kind]}
              </span>
              <strong>{decision.label}</strong>
              <span>{decision.question}</span>
            </legend>
            <p className="ff-decision-hint">{decision.hint}</p>
            <div className="ff-options">
              {decision.options.map((option) => {
                const selected = build[decision.id] === option.id
                return (
                  <button
                    type="button"
                    className={`ff-option ${selected ? 'is-selected' : ''}`}
                    aria-pressed={selected}
                    key={option.id}
                    onClick={() => onChange(decision.id, option.id)}
                  >
                    <span className="ff-option-head">
                      <b>{option.label}</b>
                      <span>
                        {option.effect.costPerHour > 0
                          ? formatMoneyRate(option.effect.costPerHour)
                          : 'без доплат'}
                      </span>
                    </span>
                    <span className="ff-option-summary">{option.summary}</span>
                    <span className="ff-option-facts">
                      {optionFacts(level, option).map((fact) => (
                        <i key={fact}>{fact}</i>
                      ))}
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="ff-builder-foot">
        <p>
          {complete
            ? 'Все решения приняты. Симуляция покажет выпуск, смету и очереди.'
            : `Осталось решений: ${level.decisions.length - selectedCount}.`}
        </p>
        <div className="ff-builder-actions">
          <button type="button" className="button button-quiet" onClick={onReset}>
            Сбросить
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={onRun}
            disabled={!complete}
          >
            Запустить смену <ArrowIcon />
          </button>
        </div>
      </div>
    </section>
  )
}

function EventCard({
  level,
  event,
  simulation,
  onRespond,
  eventRef,
}: {
  level: Level
  event: FactoryEvent
  simulation: Simulation
  onRespond: (eventId: string, responseId: string) => void
  eventRef: RefObject<HTMLElement | null>
}) {
  return (
    <section
      className="panel ff-event"
      ref={eventRef}
      tabIndex={-1}
      aria-labelledby="ff-event-title"
    >
      <div className="panel-label">
        <span className="mono">Событие · {formatTick(event.atTick)}</span>
        <span className="mono">
          {EVENT_KIND_LABELS[event.kind]}
          {event.stationId ? ` · ${stationName(level, event.stationId)}` : ''}
        </span>
      </div>
      <h2 id="ff-event-title" className="ff-section-title">
        {event.title}
      </h2>
      <p className="ff-event-detail">{event.detail}</p>
      <div className="ff-event-live">
        Смена остановлена на {formatTick(event.atTick)}. Выпуск на этот момент:{' '}
        {formatNumber(simulation.throughput, 1)} ед./ч в пересчёте на час. Выбери реакцию —
        она войдёт в расчёт с этой минуты.
      </div>
      <div className="ff-event-options">
        {event.responses.map((response) => (
          <button
            type="button"
            className="ff-event-option"
            key={response.id}
            onClick={() => onRespond(event.id, response.id)}
            aria-label={`${response.label}. ${response.summary}. ${responseFacts(response).join(', ')}`}
          >
            <span className="ff-option-head">
              <b>{response.label}</b>
              <span>
                {response.effect.cost > 0 ? formatMoney(response.effect.cost) : 'бесплатно'}
              </span>
            </span>
            <span className="ff-option-summary">{response.summary}</span>
            <span className="ff-option-facts">
              {responseFacts(response).map((fact) => (
                <i key={fact}>{fact}</i>
              ))}
            </span>
          </button>
        ))}
      </div>
      <p className="ff-event-note">
        Реакция применяется к этой смене. Отменить её нельзя, но смену можно переиграть
        с новым планом.
      </p>
    </section>
  )
}

function CheckRow({ check }: { check: Simulation['checks'][number] }) {
  let value = ''
  if (check.id === 'throughput') value = `${formatNumber(check.value, 1)} ед./ч`
  else if (check.id === 'cost') value = formatMoneyRate(check.value)
  else if (check.id === 'scrap') value = formatPercent(check.value, 1)
  else value = `${formatNumber(check.value, 1)} ед.`
  const target =
    check.id === 'throughput'
      ? `≥ ${formatNumber(check.target, 1)}`
      : check.id === 'cost'
        ? `≤ ${formatMoneyRate(check.target)}`
        : check.id === 'scrap'
          ? `≤ ${formatNumber(check.target, 1)}%`
          : `≤ ${formatNumber(check.target, 1)} ед.`
  return (
    <li className={`ff-check ${check.pass ? 'is-pass' : 'is-fail'}`}>
      <span className="ff-check-icon">{check.pass ? <CheckIcon /> : <CheckIcon danger />}</span>
      <span className="ff-check-body">
        <span className="ff-check-head">
          <b>{check.label}</b>
          <span>
            {value} / цель {target}
          </span>
        </span>
        <span className="ff-check-track" aria-hidden="true">
          <i
            style={{
              width: `${
                check.pass
                  ? 100
                  : Math.max(4, Math.min(96, (check.value / Math.max(0.01, check.target)) * 100))
              }%`,
            }}
          />
        </span>
        <small>{check.pass ? 'выполнено' : 'ниже цели'}</small>
      </span>
    </li>
  )
}

function Timeline({ points }: { points: TickPoint[] }) {
  if (points.length === 0) return null
  const max = Math.max(1, ...points.map((point) => Math.max(point.output, point.wip)))
  return (
    <figure className="ff-timeline">
      <figcaption>
        <span className="mono">Профиль смены</span>
        <span>
          {points.length} {plural(points.length, ['минута', 'минуты', 'минут'])}
        </span>
      </figcaption>
      <div
        className="ff-timeline-bars"
        role="img"
        aria-label={`Выпуск и незавершёнка по минутам. Максимум ${formatNumber(
          max,
          1,
        )} единиц.`}
      >
        {points.map((point) => (
          <span className="ff-timeline-col" key={point.tick}>
            <i
              className="ff-timeline-wip"
              style={{ height: `${Math.max(2, (point.wip / max) * 100)}%` }}
            />
            <i
              className="ff-timeline-out"
              style={{ height: `${Math.max(2, (point.output / max) * 100)}%` }}
            />
          </span>
        ))}
      </div>
      <div className="ff-timeline-legend">
        <span>
          <i className="ff-legend-out" /> выпуск
        </span>
        <span>
          <i className="ff-legend-wip" /> незавершёнка
        </span>
      </div>
    </figure>
  )
}

function ScoreBreakdown({ simulation }: { simulation: Simulation }) {
  const items = [
    {
      id: 'throughput',
      label: 'Пропускная способность',
      value: simulation.breakdown.throughput,
      max: FLOW_SCORE_MAX.throughput,
    },
    {
      id: 'efficiency',
      label: 'Эффективность',
      value: simulation.breakdown.efficiency,
      max: FLOW_SCORE_MAX.efficiency,
    },
    {
      id: 'resilience',
      label: 'Устойчивость',
      value: simulation.breakdown.resilience,
      max: FLOW_SCORE_MAX.resilience,
    },
    {
      id: 'cost',
      label: 'Стоимость',
      value: simulation.breakdown.cost,
      max: FLOW_SCORE_MAX.cost,
    },
  ]
  return (
    <div className="ff-breakdown">
      <span className="mono">Из чего сложился счёт</span>
      {items.map((item) => (
        <div className="ff-score-row" key={item.id}>
          <span>{item.label}</span>
          <span className="ff-score-track" aria-hidden="true">
            <i style={{ width: `${(item.value / item.max) * 100}%` }} />
          </span>
          <b>
            {formatNumber(item.value, 1)} / {item.max}
          </b>
        </div>
      ))}
    </div>
  )
}

function ResultPanel({
  level,
  simulation,
  bestScore,
  nextUnlocked,
  onEdit,
  onBack,
  onNext,
  resultRef,
}: {
  level: Level
  simulation: Simulation
  bestScore: number
  nextUnlocked: boolean
  onEdit: () => void
  onBack: () => void
  onNext: () => void
  resultRef: RefObject<HTMLElement | null>
}) {
  const passed = simulation.stars > 0
  const isBoss = level.id === FF_TOTAL_LEVELS
  const heading = !passed
    ? 'Смена не сдана'
    : simulation.stars === 3
      ? isBoss
        ? 'Мегафабрика запущена'
        : 'Линия держит темп'
      : simulation.stars === 2
        ? 'Работает, но запас тонкий'
        : 'Цель есть, цена спорная'
  const bottleneck = simulation.stations.find(
    (station) => station.id === simulation.bottleneckId,
  )

  return (
    <section
      className={`panel result-panel ff-result ${passed ? 'is-correct' : 'is-wrong'}`}
      aria-labelledby="ff-result-title"
      ref={resultRef}
      tabIndex={-1}
    >
      <p className="visually-hidden" role="status" aria-live="polite">
        {passed
          ? `Смена сдана. ${simulation.stars} из 3 звёзд. Счёт ${simulation.score} из 100.`
          : `Смена не сдана. ${simulation.failures.join(', ')}. Счёт ${simulation.score} из 100.`}
      </p>
      <div className="result-top">
        <div>
          <span className="mono">{passed ? 'Смена сдана' : 'Смена не сдана'}</span>
          <h2 id="ff-result-title">{heading}</h2>
        </div>
        <div className="result-score">
          <strong>{simulation.score}</strong>
          <span>/ 100</span>
        </div>
      </div>

      <div className="result-stars">
        <StarRow stars={simulation.stars} />
        <span>
          {simulation.stars === 0
            ? 'Нужно закрыть все четыре проверки — тогда смена зачтётся'
            : `${simulation.stars} из 3 звёзд · лучший результат ${bestScore}/100`}
        </span>
      </div>

      {simulation.failures.length > 0 && (
        <p className="ff-result-failures">
          Не сходится: {simulation.failures.join(', ')}. Отчёт ниже показывает, где линия
          потеряла темп или деньги.
        </p>
      )}

      <p className="result-why">
        {passed ? level.debrief : level.hint}
      </p>

      <div className="ff-result-facts" aria-label="Итоги смены">
        <span>
          <b>{formatNumber(simulation.throughput, 1)}</b> ед./ч выпуск
        </span>
        <span>
          <b>{formatMoneyRate(simulation.costPerHour)}</b> смета
        </span>
        <span>
          <b>{formatPercent(simulation.scrapRate, 1)}</b> брак
        </span>
        <span>
          <b>{formatNumber(simulation.wipAvg, 1)}</b> незавершёнка
        </span>
      </div>

      {bottleneck && (
        <div className="ff-bottleneck-callout">
          <span className="mono">Узкое место смены</span>
          <strong>{bottleneck.name}</strong>
          <p>
            Загрузка {formatPercent(bottleneck.utilization)} · средняя очередь{' '}
            {formatNumber(bottleneck.avgQueue, 1)} ед. · максимум{' '}
            {formatNumber(bottleneck.maxQueue, 1)} ед. Именно здесь линия теряет темп.
          </p>
        </div>
      )}

      <div className="ff-result-actions">
        {passed ? (
          <>
            <button
              type="button"
              className="button button-primary"
              onClick={isBoss ? onBack : onNext}
              disabled={!isBoss && !nextUnlocked}
            >
              {isBoss ? 'К карте' : 'Следующий уровень'} <ArrowIcon />
            </button>
            <button type="button" className="button button-secondary" onClick={onEdit}>
              Переиграть смену
            </button>
            {!isBoss && (
              <button type="button" className="button button-quiet" onClick={onBack}>
                К карте
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" className="button button-primary" onClick={onEdit}>
              Изменить план <ArrowIcon />
            </button>
            <button type="button" className="button button-secondary" onClick={onBack}>
              К карте
            </button>
          </>
        )}
      </div>

      <div className="ff-result-breakdown">
        <ScoreBreakdown simulation={simulation} />
      </div>
    </section>
  )
}

function ReportPanel({ level, simulation }: { level: Level; simulation: Simulation }) {
  return (
    <section className="panel ff-report" aria-labelledby="ff-report-title">
      <div className="panel-label">
        <span className="mono">Отчёт симуляции</span>
        <span className="mono">
          {simulation.elapsedTicks} {plural(simulation.elapsedTicks, ['минута', 'минуты', 'минут'])}
        </span>
      </div>
      <h2 id="ff-report-title" className="ff-section-title">
        Что показала смена
      </h2>

      <div className="ff-report-metrics">
        <div>
          <span>Выпуск</span>
          <strong>{formatNumber(simulation.throughput, 1)} ед./ч</strong>
        </div>
        <div>
          <span>Смета</span>
          <strong>{formatMoneyRate(simulation.costPerHour)}</strong>
        </div>
        <div>
          <span>Энергия</span>
          <strong>
            {formatNumber(simulation.energyKw)} кВт · {formatMoney(simulation.energyCost)}
          </strong>
        </div>
        <div>
          <span>Смена</span>
          <strong>{simulation.staff} чел.</strong>
        </div>
        <div>
          <span>Брак</span>
          <strong>{formatPercent(simulation.scrapRate, 1)}</strong>
        </div>
        <div>
          <span>Незавершёнка</span>
          <strong>
            {formatNumber(simulation.wipAvg, 1)} / макс {formatNumber(simulation.wipMax, 1)}
          </strong>
        </div>
      </div>

      <div className="ff-report-section">
        <h3>Проверки смены</h3>
        <ul className="ff-checks">
          {simulation.checks.map((check) => (
            <CheckRow key={check.id} check={check} />
          ))}
        </ul>
      </div>

      <div className="ff-report-section">
        <h3>Загрузка участков</h3>
        <table className="ff-table">
          <caption className="visually-hidden">
            Мощность, загрузка, очередь и простои по участкам
          </caption>
          <thead>
            <tr>
              <th scope="col">Участок</th>
              <th scope="col">Мощность</th>
              <th scope="col">Загрузка</th>
              <th scope="col">Очередь</th>
              <th scope="col">Блокировка</th>
            </tr>
          </thead>
          <tbody>
            {simulation.stations.map((station) => (
              <tr key={station.id}>
                <th scope="row">{station.name}</th>
                <td>{formatNumber(station.capacityPerHour)}</td>
                <td>{formatPercent(station.utilization)}</td>
                <td>{formatNumber(station.avgQueue, 1)}</td>
                <td>{station.blockedTicks} мин</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="ff-report-section">
        <h3>События и реакции</h3>
        <ol className="ff-event-results">
          {simulation.events.map((result) => {
            const plan = level.events.find((request) => request.id === result.id)
            return (
              <li className={`ff-event-result is-${result.status}`} key={result.id}>
                <span className="mono">{formatTick(result.atTick)}</span>
                <span className="ff-event-result-body">
                  <b>{result.title}</b>
                  <span>{result.detail}</span>
                  <small>
                    {result.responseLabel} · потеряно {formatNumber(result.lossUnits, 1)} ед.
                    {result.cost > 0 ? ` · ${formatMoney(result.cost)}` : ''}
                  </small>
                  {plan && <small className="ff-event-lesson">{plan.lesson}</small>}
                </span>
                <span className="ff-event-status">
                  {result.status === 'passed'
                    ? 'пройдено'
                    : result.status === 'degraded'
                      ? 'просадка'
                      : 'потеря'}
                </span>
              </li>
            )
          })}
        </ol>
      </div>

      <Timeline points={simulation.timeline} />

      <div className="ff-report-section">
        <h3>Почему так вышло</h3>
        <p className="ff-report-debrief">
          {simulation.failures.length > 0
            ? `${level.debrief} Сейчас не закрыто: ${simulation.failures.join(', ')}.`
            : level.debrief}
        </p>
        <p className="ff-report-note">
          Узкое место: {simulation.bottleneckName}. Буфер: {simulation.bufferCapacity} ед.
          Реакции на события: {formatMoney(simulation.responseCost)}.
        </p>
      </div>
    </section>
  )
}

function LockedScreen({ level, onBack }: { level: Level; onBack: () => void }) {
  return (
    <div className="app-shell ff-shell">
      <header className="topbar">
        <button type="button" className="back-link" onClick={onBack}>
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Уровень {String(level.id).padStart(2, '0')} / 12</span>
        </div>
        <div className="topbar-actions" />
      </header>
      <main className="ff-locked">
        <section className="panel">
          <span className="mono">Доступ закрыт</span>
          <h1 className="ff-locked-title">Сначала пройди предыдущую смену</h1>
          <p>
            Уровень «{level.title}» откроется после сдачи смены {level.id - 1}. Прогресс
            хранится в браузере.
          </p>
          <button type="button" className="button button-primary" onClick={onBack}>
            Вернуться к карте <ArrowIcon />
          </button>
        </section>
      </main>
    </div>
  )
}

function Hub({
  progress,
  onPlay,
  onExport,
  onImport,
  onReset,
}: {
  progress: FlowProgress
  onPlay: (id: number) => void
  onExport: () => void
  onImport: () => void
  onReset: () => void
}) {
  const completed = getFlowCompletedCount(progress)
  const stars = getFlowTotalStars(progress)
  const next = getFlowNextLevel(progress)
  const achievements = progress.games['flow-factory'].achievements
  const allDone = completed === FF_TOTAL_LEVELS

  function jump(id: string) {
    scrollTo(document.getElementById(id))
  }

  return (
    <div className="app-shell ff-shell">
      <button
        type="button"
        className="ff-skip"
        onClick={() => {
          const main = document.getElementById('ff-main')
          main?.focus()
          scrollTo(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <a className="brand" href={HUB_HASH} aria-label="Flow Factory — на карту смен">
          <span className="brand-mark">FF</span>
          <span>
            <b>Flow Factory</b>
            <small>SkillForge · производство</small>
          </span>
        </a>
        <div className="topbar-actions">
          <a className="button button-quiet" href="#/">
            SkillForge
          </a>
          <button type="button" className="button button-quiet" onClick={onImport}>
            Импорт
          </button>
          <button type="button" className="button button-quiet" onClick={onExport}>
            Экспорт
          </button>
        </div>
      </header>

      <main id="ff-main" tabIndex={-1}>
        <section className="hub-hero ff-hero">
          <div className="hub-hero-copy">
            <span className="eyebrow">12 смен · 3 главы · 3–5 решений</span>
            <h1>
              Собери линию,
              <br />
              <em>которая держит темп.</em>
            </h1>
            <p className="hero-lead">
              Двенадцать производственных смен, один бюджет и настоящие узкие места.
              Расставляй станки, считай буферы, переживай поломки и отвечай за выпуск.
            </p>
            <div className="hero-actions">
              <button type="button" className="button button-primary" onClick={() => onPlay(next)}>
                {allDone ? 'Переиграть босса' : completed > 0 ? 'Продолжить смену' : 'Начать смену'}
                <ArrowIcon />
              </button>
              <button type="button" className="button button-ghost" onClick={() => jump('ff-how')}>
                Как играть
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <strong>{completed}/12</strong>
                <span>смен сдано</span>
              </div>
              <div>
                <strong>{stars}/36</strong>
                <span>звёзд собрано</span>
              </div>
              <div>
                <strong>{achievements.length}</strong>
                <span>{plural(achievements.length, ['достижение', 'достижения', 'достижений'])}</span>
              </div>
            </div>
          </div>
          <aside className="hero-case ff-hero-case">
            <span className="mono">Диспетчерская</span>
            <h2>Мощность видна. Очередь тоже.</h2>
            <p>
              На карте каждый участок показывает мощность, загрузку и очередь. Узкое
              место не спрячется в тексте — оно упрётся в потолок.
            </p>
            <div className="ff-hero-line" aria-hidden="true">
              <span>ПРМ</span>
              <i />
              <span>ШТМ</span>
              <i />
              <span>СВР</span>
              <i />
              <span>ПКР</span>
              <i />
              <span>СБР</span>
            </div>
            <ul className="case-list">
              <li>Прочитай цель и бюджет.</li>
              <li>Найди участок с минимальной мощностью.</li>
              <li>Запусти смену и ответь на события.</li>
            </ul>
            <FactoryGlyph />
          </aside>
        </section>

        <section className="section" id="ff-progress">
          <div className="section-head">
            <span className="section-label">Карта смен</span>
            <div>
              <h2>Двенадцать производственных дней</h2>
              <p>
                От первого пресса до мегафабрики. Главы добавляют логистику, энергетику,
                поломки и большую линию с четырьмя событиями.
              </p>
            </div>
          </div>
          <div className="progress-line" aria-hidden="true">
            <span style={{ width: `${(completed / FF_TOTAL_LEVELS) * 100}%` }} />
          </div>
          <div className="chapters">
            {FF_CHAPTERS.map((chapter) => (
              <section className="chapter" key={chapter.id}>
                <div className="chapter-head">
                  <div>
                    <span className="mono">Глава {chapter.id}</span>
                    <h3>{chapter.title.replace(/^Глава \d+ · /, '')}</h3>
                    <p>{chapter.subtitle}</p>
                  </div>
                  <span className="chapter-count">
                    {getFlowChapterCompleted(progress, chapter.id)}/4 ·{' '}
                    {getFlowChapterStars(progress, chapter.id)}★
                  </span>
                </div>
                <div className="level-grid">
                  {flowFactoryLevels
                    .filter((level) => level.chapter === chapter.id)
                    .map((level) => (
                      <LevelCard key={level.id} level={level} progress={progress} onPlay={onPlay} />
                    ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="section section-how" id="ff-how">
          <div className="section-head">
            <span className="section-label">Инструкция</span>
            <div>
              <h2>Как найти узкое место</h2>
              <p>Никаких лекций до запуска. Один экран — одна линия и её цена.</p>
            </div>
          </div>
          <div className="how-grid">
            <article>
              <span className="how-num">01</span>
              <h3>Смотри на мощность</h3>
              <p>
                Линия не может выпускать больше самого медленного участка. Сравни
                мощность каждого станка с целью, а не с просьбами мастеров.
              </p>
            </article>
            <article>
              <span className="how-num">02</span>
              <h3>Считай буфер и смену</h3>
              <p>
                Буфер покупает время при остановке, но замораживает детали. Бригада
                сокращает ремонт, но стоит денег каждый час.
              </p>
            </article>
            <article>
              <span className="how-num">03</span>
              <h3>Отвечай на сбой</h3>
              <p>
                Симуляция остановится на событии. Выбор реакции изменит следующие минуты,
                смету и итоговые звёзды. Один и тот же план даёт один и тот же результат.
              </p>
            </article>
          </div>
        </section>

        <section className="section section-save" id="ff-save">
          <div className="save-grid">
            <div>
              <span className="mono">Прогресс</span>
              <h2>Фабрика живёт в браузере</h2>
              <p>
                Никаких аккаунтов и облачных вызовов. Экспортируй JSON, чтобы перенести
                прогресс, или импортируй и продолжить с лучшего результата.
              </p>
              {achievements.length > 0 && (
                <div className="achievements" aria-label="Достижения">
                  {achievements.map((achievement) => (
                    <span key={achievement} className="achievement">
                      {FLOW_ACHIEVEMENT_LABELS[achievement] ?? achievement}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="save-actions">
              <button type="button" className="button button-primary" onClick={onExport}>
                Экспорт JSON
              </button>
              <button type="button" className="button button-secondary" onClick={onImport}>
                Импорт JSON
              </button>
              <button type="button" className="button button-danger" onClick={onReset}>
                Сбросить прогресс
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>Flow Factory · SkillForge</span>
        <span>12 смен · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function GameScreen({
  level,
  progress,
  onBack,
  onNext,
  onRecord,
}: {
  level: Level
  progress: FlowProgress
  onBack: () => void
  onNext: (levelId: number) => void
  onRecord: (levelId: number, outcome: RunOutcome) => void
}) {
  const [build, setBuild] = useState<Build>({})
  const [responses, setResponses] = useState<EventResponses>({})
  const [simulation, setSimulation] = useState<Simulation | null>(null)
  const [selectedStationId, setSelectedStationId] = useState(level.stations[0].id)
  const [runs, setRuns] = useState(0)
  const startedAt = useRef(0)
  const decisionsRef = useRef<HTMLElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const eventRef = useRef<HTMLElement>(null)

  const preview = useMemo(() => previewLine(level, build), [level, build])
  const selectedStation =
    level.stations.find((station) => station.id === selectedStationId) ?? level.stations[0]
  const stored = getFlowLevelProgress(progress, level.id)
  const nextLevelId = Math.min(level.id + 1, FF_TOTAL_LEVELS)
  const nextUnlocked = isFlowLevelUnlocked(progress, nextLevelId)
  const pendingEvent = simulation?.pendingEventId
    ? level.events.find((request) => request.id === simulation.pendingEventId) ?? null
    : null
  const cost = simulation ? simulation.costPerHour : preview.costPerHour

  useEffect(() => {
    if (!simulation) return
    if (pendingEvent) {
      scrollTo(eventRef.current)
      eventRef.current?.focus({ preventScroll: true })
    } else if (simulation.finished) {
      scrollTo(resultRef.current)
      resultRef.current?.focus({ preventScroll: true })
    }
  }, [simulation, pendingEvent])

  function commit(next: Simulation) {
    setSimulation(next)
    if (!next.finished) return
    const now = Date.now()
    if (startedAt.current === 0) startedAt.current = now
    const resilience = next.checks.find((check) => check.id === 'resilience')
    setRuns((current) => current + 1)
    onRecord(level.id, {
      passed: next.stars > 0,
      stars: next.stars,
      score: next.score,
      timeMs: now - startedAt.current,
      costRatio: next.costPerHour / level.target.budget,
      eventLoss: resilience?.value ?? 0,
    })
  }

  function changeDecision(decisionId: string, optionId: string) {
    setBuild((current) => ({ ...current, [decisionId]: optionId }))
    setResponses({})
    setSimulation(null)
  }

  function runSimulation() {
    if (!isBuildComplete(level, build)) return
    const now = Date.now()
    if (startedAt.current === 0) startedAt.current = now
    commit(simulateLevel(level, build, responses))
  }

  function respondToEvent(eventId: string, responseId: string) {
    const nextResponses: EventResponses = { ...responses, [eventId]: responseId }
    setResponses(nextResponses)
    commit(simulateLevel(level, build, nextResponses))
  }

  function editConfiguration() {
    setSimulation(null)
    setResponses({})
    setRuns(0)
    startedAt.current = 0
    window.requestAnimationFrame(() => {
      scrollTo(decisionsRef.current)
      decisionsRef.current?.focus({ preventScroll: true })
    })
  }

  function resetBuild() {
    setBuild({})
    setResponses({})
    setSimulation(null)
    setRuns(0)
    startedAt.current = 0
    setSelectedStationId(level.stations[0].id)
  }

  const status = simulation?.finished
    ? simulation.stars > 0
      ? 'Смена сдана'
      : 'Разбор смены'
    : pendingEvent
      ? 'Событие'
      : 'В работе'

  return (
    <div className="app-shell game-shell ff-shell">
      <button
        type="button"
        className="ff-skip"
        onClick={() => {
          const main = document.getElementById('ff-main')
          main?.focus()
          scrollTo(main)
        }}
      >
        Перейти к содержанию
      </button>
      <header className="topbar">
        <button
          type="button"
          className="back-link"
          onClick={onBack}
          aria-label="Вернуться к карте смен Flow Factory"
        >
          <span aria-hidden="true">←</span> Карта
        </button>
        <div className="game-top-meta">
          <span className="mono">Смена {String(level.id).padStart(2, '0')} / 12</span>
          <span className="top-sep" aria-hidden="true">·</span>
          <span className="mono">Глава {level.chapter}</span>
        </div>
        <div className="topbar-actions">
          <span className={`move-counter ff-top-cost ${cost > level.target.budget ? 'is-empty' : ''}`}>
            {formatMoneyRate(cost)} / {formatMoneyRate(level.target.budget)}
          </span>
        </div>
      </header>

      <main id="ff-main" tabIndex={-1}>
        <section className="game-hero">
          <div className="game-hero-copy">
            <span className="eyebrow">
              Глава {level.chapter} · {level.subtitle}
            </span>
            <h1>{level.title}</h1>
            <p className="level-objective">{level.objective}</p>
          </div>
          <div className="case-status">
            <span className="mono">Статус смены</span>
            <strong>{status}</strong>
            <span>
              {stored.attempts > 0
                ? `${stored.attempts} ${plural(stored.attempts, ['попытка', 'попытки', 'попыток'])}`
                : runs === 0
                  ? 'запусков не было'
                  : `${runs} ${plural(runs, ['запуск', 'запуска', 'запусков'])}`}
            </span>
          </div>
        </section>

        <p className="visually-hidden" role="status" aria-live="polite">
          {pendingEvent
            ? `Событие: ${pendingEvent.title}. Выбери реакцию.`
            : simulation?.finished
              ? `Смена завершена. ${simulation.stars} из 3 звёзд. Счёт ${simulation.score}.`
              : 'Смена в работе.'}
        </p>

        <div className="game-layout ff-layout">
          <div className="game-main">
            <BriefPanel level={level} preview={preview} />

            <section className="panel ff-floor-panel" aria-labelledby="ff-floor-title">
              <div className="panel-label">
                <span className="mono">План цеха</span>
                <span className="mono">
                  {preview.stations.length} участков · поток слева направо
                </span>
              </div>
              <div className="ff-floor-head">
                <h2 id="ff-floor-title" className="ff-section-title">
                  Линия и очередь
                </h2>
                <span className="ff-bottleneck-tag">
                  узкое место: <b>{preview.bottleneckName}</b>
                </span>
              </div>
              <FloorMap
                level={level}
                preview={preview}
                simulation={simulation}
                selectedId={selectedStationId}
                onSelect={setSelectedStationId}
              />
              <p className="ff-floor-note">
                {simulation
                  ? 'Загрузка считается за прошедшие минуты. Очередь — среднее число деталей перед участком.'
                  : 'До запуска показана проектная мощность. После старта появятся фактическая загрузка, очереди и простои.'}
              </p>
            </section>

            {pendingEvent && simulation ? (
              <EventCard
                level={level}
                event={pendingEvent}
                simulation={simulation}
                onRespond={respondToEvent}
                eventRef={eventRef}
              />
            ) : simulation?.finished ? (
              <>
                <ResultPanel
                  level={level}
                  simulation={simulation}
                  bestScore={Math.max(stored.bestScore, simulation.score)}
                  nextUnlocked={nextUnlocked}
                  onEdit={editConfiguration}
                  onBack={onBack}
                  onNext={() => onNext(nextLevelId)}
                  resultRef={resultRef}
                />
                <ReportPanel level={level} simulation={simulation} />
              </>
            ) : (
              <DecisionPanel
                level={level}
                build={build}
                onChange={changeDecision}
                onRun={runSimulation}
                onReset={resetBuild}
                decisionsRef={decisionsRef}
              />
            )}
          </div>

          <aside className="game-aside">
            <StationInspector
              level={level}
              station={selectedStation}
              preview={preview}
              simulation={simulation}
            />

            <section className="aside-card ff-aside-targets">
              <span className="mono">Контракт смены</span>
              <h2>Что обещано</h2>
              <TargetList level={level} simulation={simulation} />
              <div className="ff-aside-budget">
                <BudgetMeter cost={cost} budget={level.target.budget} />
              </div>
              <p className="aside-note">
                {stored.status === 'completed'
                  ? `Лучший результат: ${stored.bestScore}/100, ${stored.stars}★.`
                  : 'Смена зачтётся только при выполнении всех четырёх проверок.'}
              </p>
            </section>

            <section className="aside-card">
              <span className="mono">Поток</span>
              <h2>Мощность и цена</h2>
              <div className="ff-aside-metrics">
                <div>
                  <span>Проектный выпуск</span>
                  <strong>{formatNumber(preview.capacityPerHour)} ед./ч</strong>
                </div>
                <div>
                  <span>Энергия</span>
                  <strong>{formatNumber(preview.energyKw)} кВт</strong>
                </div>
                <div>
                  <span>Смена</span>
                  <strong>{preview.staff} чел.</strong>
                </div>
                <div>
                  <span>Буфер</span>
                  <strong>{preview.bufferCapacity} ед.</strong>
                </div>
              </div>
              <p className="aside-note">
                Симуляция детерминирована: те же решения и реакции дают тот же результат.
              </p>
            </section>

            <section className="aside-card aside-quote">
              <span className="mono">Правило смены</span>
              <p>«Узкое место не тот участок, который громче просит станок, а тот, у которого меньше мощность.»</p>
            </section>
          </aside>
        </div>
      </main>

      <footer className="footer">
        <button type="button" className="button button-quiet" onClick={onBack}>
          ← Выйти к карте
        </button>
        <span>Flow Factory · локальный прогресс · JSON v1</span>
      </footer>
    </div>
  )
}

function ImportDialog({
  candidate,
  error,
  onMerge,
  onReplace,
  onCancel,
}: {
  candidate: FlowProgress | null
  error: string
  onMerge: () => void
  onReplace: () => void
  onCancel: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    const focusable = dialog?.querySelector<HTMLElement>('button')
    focusable?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const nodes = Array.from(
        dialog.querySelectorAll<HTMLElement>('button, [href], input, select, textarea'),
      ).filter((node) => !node.hasAttribute('disabled'))
      if (nodes.length === 0) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  const completed = candidate ? getFlowCompletedCount(candidate) : 0
  const stars = candidate ? getFlowTotalStars(candidate) : 0

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        className="modal ff-import"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ff-import-title"
        ref={dialogRef}
      >
        <span className="mono">Импорт прогресса</span>
        <h2 id="ff-import-title">{error ? 'Файл не подошёл' : 'Проверь перед импортом'}</h2>
        {error ? (
          <>
            <p className="modal-error" role="alert">
              {error}
            </p>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={onCancel}>
                Закрыть
              </button>
            </div>
          </>
        ) : candidate ? (
          <>
            <p className="modal-copy">
              Найдено {completed} {plural(completed, ['смена', 'смены', 'смен'])} и {stars}{' '}
              {plural(stars, ['звезда', 'звезды', 'звёзд'])}. Слияние сохранит лучшие
              результаты, замена перезапишет текущий прогресс.
            </p>
            <div className="import-summary">
              {flowFactoryLevels.slice(0, 6).map((level) => {
                const imported = candidate.games['flow-factory'].levels[String(level.id)]
                return (
                  <span key={level.id}>
                    {String(level.id).padStart(2, '0')} ·{' '}
                    {imported?.status === 'completed'
                      ? `${imported.stars}★ / ${imported.bestScore}`
                      : '—'}
                  </span>
                )
              })}
            </div>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={onMerge}>
                Слить
              </button>
              <button type="button" className="button button-secondary" onClick={onReplace}>
                Заменить
              </button>
              <button type="button" className="button button-quiet" onClick={onCancel}>
                Отмена
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}

export default function GameApp() {
  const [progress, setProgress] = useState<FlowProgress>(() => loadFlowProgress())
  const [route, setRoute] = useState<FlowRoute>(() => readRoute())
  const [importCandidate, setImportCandidate] = useState<FlowProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const importTrigger = useRef<HTMLElement | null>(null)

  useEffect(() => {
    saveFlowProgress(progress)
  }, [progress])

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [route])

  useEffect(() => {
    if (route.name === 'play') {
      const level = findFlowLevel(route.level)
      document.title = level
        ? `${level.title} — Flow Factory — SkillForge`
        : 'Flow Factory — SkillForge'
    } else {
      document.title = 'Flow Factory — SkillForge'
    }
  }, [route])

  const activeLevel = useMemo(() => {
    if (route.name !== 'play') return null
    return findFlowLevel(route.level) ?? null
  }, [route])

  const openLevel = (levelId: number) => {
    if (!isFlowLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  const goHub = () => {
    window.location.hash = HUB_HASH
  }

  const openImport = () => {
    importTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setImportError('')
    fileInput.current?.click()
  }

  function closeImport() {
    setImportCandidate(null)
    setImportError('')
    window.requestAnimationFrame(() => importTrigger.current?.focus())
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) {
      setImportCandidate(null)
      setImportError('Файл больше 1 МБ. Это не похоже на файл прогресса.')
      return
    }
    try {
      const text = await file.text()
      setImportCandidate(parseFlowProgress(text))
      setImportError('')
    } catch (error) {
      setImportCandidate(null)
      setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
    }
  }

  function applyImport(mode: 'merge' | 'replace') {
    if (!importCandidate) return
    setProgress((current) =>
      mode === 'replace' ? importCandidate : mergeFlowProgress(current, importCandidate),
    )
    closeImport()
  }

  function exportProgress() {
    const blob = new Blob([serializeFlowProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-flow-factory-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function resetProgress() {
    if (window.confirm('Сбросить прогресс Flow Factory? Это действие нельзя отменить.')) {
      setProgress(resetFlowProgress())
    }
  }

  const dialogOpen = Boolean(importCandidate) || Boolean(importError)

  return (
    <>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        aria-label="Импорт файла прогресса Flow Factory"
        tabIndex={-1}
      />

      {route.name === 'play' && activeLevel ? (
        isFlowLevelUnlocked(progress, activeLevel.id) ? (
          <GameScreen
            key={activeLevel.id}
            level={activeLevel}
            progress={progress}
            onBack={goHub}
            onNext={openLevel}
            onRecord={(levelId, outcome) =>
              setProgress((current) => recordFlowRun(current, levelId, outcome))
            }
          />
        ) : (
          <LockedScreen level={activeLevel} onBack={goHub} />
        )
      ) : (
        <Hub
          progress={progress}
          onPlay={openLevel}
          onExport={exportProgress}
          onImport={openImport}
          onReset={resetProgress}
        />
      )}

      {dialogOpen && (
        <ImportDialog
          candidate={importCandidate}
          error={importError}
          onMerge={() => applyImport('merge')}
          onReplace={() => applyImport('replace')}
          onCancel={closeImport}
        />
      )}

      {route.name === 'hub' &&
        !dialogOpen &&
        progress.games['flow-factory'].levels['12']?.status === 'completed' && (
          <span className="visually-hidden" role="status">
            Все двенадцать смен пройдены.
          </span>
        )}
    </>
  )
}

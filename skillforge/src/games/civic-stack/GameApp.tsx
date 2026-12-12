import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  PointerEvent as ReactPointerEvent,
} from 'react'
import type {
  BuildBuilding,
  BuildFeature,
  BuildLink,
  BuildState,
  BuildingKind,
  Chapter,
  CivicProgress,
  CivicRunOutcome,
  DaySimulation,
  DistrictId,
  Level,
  TickDistrictState,
} from './types'
import {
  CITY_DISTRICTS,
  CIVIC_CHAPTERS,
  CIVIC_TOTAL_LEVELS,
  chapterLevels,
  civicLevels,
  getCivicLevel,
} from './levels'
import {
  CS_BUILDING_SPECS,
  CS_LINK_COST,
  CS_MAX_BUILDINGS_PER_DISTRICT,
  CS_OPS_PER_REQUEST,
  CS_TICKS,
  CS_TOGGLE_COSTS,
  CS_TOGGLE_LABELS,
  buildingCost,
  computeBuildCost,
  demandTotal,
  districtName,
  projectedCost,
  serviceLabel,
  simulateDay,
  startingBuild,
  validateBuildState,
} from './engine'
import {
  CIVIC_ACHIEVEMENT_LABELS,
  getCivicChapterCompleted,
  getCivicChapterStars,
  getCivicCompletedCount,
  getCivicLevelProgress,
  getCivicNextLevel,
  getCivicTotalStars,
  isCivicLevelUnlocked,
  loadCivicProgress,
  mergeCivicProgress,
  parseCivicProgress,
  recordCivicRun,
  resetCivicProgress,
  saveCivicProgress,
  serializeCivicProgress,
} from './progress'
import './styles.css'

type CivicRoute = { name: 'map' } | { name: 'play'; levelId: number }
type Phase = 'build' | 'running' | 'result'
type Preview = {
  uncovered: Set<string>
  districtMissing: Set<DistrictId>
}

const MAP_WIDTH = 1000
const MAP_HEIGHT = 600
const MIN_ZOOM = 0.9
const MAX_ZOOM = 1.6
const TIER_LABELS: Record<Chapter, string> = {
  1: 'Глава 1 · Первый контур',
  2: 'Глава 2 · Нагрузка',
  3: 'Глава 3 · Инциденты',
}

function readCivicRoute(): CivicRoute {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/games\/civic-stack\/play\/(\d+)\/?$/)
  if (match) {
    const levelId = Number(match[1])
    if (levelId >= 1 && levelId <= CIVIC_TOTAL_LEVELS) return { name: 'play', levelId }
  }
  return { name: 'map' }
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('ru-RU')
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`
}

function formatFlags(building: BuildBuilding): string {
  const flags: string[] = []
  if (building.boost) flags.push('усилен')
  if (building.accessible) flags.push('доступный канал')
  if (building.secure) flags.push('шифрованный контур')
  if (building.reserve) flags.push('резерв')
  return flags.join(', ')
}

function districtCenter(id: DistrictId): { x: number; y: number } {
  const district = CITY_DISTRICTS.find((item) => item.id === id)
  if (!district) return { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 }
  return { x: district.x + district.width / 2, y: district.y + district.height / 2 }
}

function linkPath(a: DistrictId, b: DistrictId): string {
  const start = districtCenter(a)
  const end = districtCenter(b)
  const dx = end.x - start.x
  const dy = end.y - start.y
  const cx = (start.x + end.x) / 2 - dy * 0.12
  const cy = (start.y + end.y) / 2 + dx * 0.12
  return `M ${start.x} ${start.y} Q ${cx} ${cy} ${end.x} ${end.y}`
}

function districtAtPoint(x: number, y: number): DistrictId | null {
  const element = document.elementFromPoint(x, y)
  const target = element?.closest('[data-district-id]')
  const id = target?.getAttribute('data-district-id')
  return CITY_DISTRICTS.some((district) => district.id === id) ? (id as DistrictId) : null
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  )
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return reduced
}

function demandByDistrict(level: Level, districtId: DistrictId) {
  return level.demand.filter((entry) => entry.district === districtId)
}

function previewCoverage(level: Level, build: BuildState): Preview {
  const adjacency = new Map<DistrictId, DistrictId[]>()
  for (const district of CITY_DISTRICTS) adjacency.set(district.id, [])
  for (const link of build.links) {
    adjacency.get(link.a)?.push(link.b)
    adjacency.get(link.b)?.push(link.a)
  }

  const reachCache = new Map<DistrictId, Set<DistrictId>>()
  const reachable = (origin: DistrictId): Set<DistrictId> => {
    const cached = reachCache.get(origin)
    if (cached) return cached
    const visited = new Set<DistrictId>([origin])
    const queue: DistrictId[] = [origin]
    while (queue.length > 0) {
      const current = queue.shift() as DistrictId
      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) continue
        visited.add(next)
        queue.push(next)
      }
    }
    reachCache.set(origin, visited)
    return visited
  }

  const uncovered = new Set<string>()
  const districtMissing = new Set<DistrictId>()
  for (const entry of level.demand) {
    const reach = reachable(entry.district)
    const hasCache = build.buildings.some(
      (building) => building.kind === 'cache' && building.district === entry.district,
    )
    const hasService = build.buildings.some(
      (building) => building.kind === entry.service && reach.has(building.district),
    )
    if (!hasCache && !hasService) {
      uncovered.add(`${entry.district}|${entry.service}`)
      districtMissing.add(entry.district)
    }
  }
  return { uncovered, districtMissing }
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'cs-star is-filled' : 'cs-star'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="cs-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function ArrowIcon({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'cs-arrow is-back' : 'cs-arrow'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="cs-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function ServiceIcon({ kind, size = 18 }: { kind: BuildingKind; size?: number }) {
  const props = {
    className: 'cs-service-icon',
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    'aria-hidden': true as const,
  }
  switch (kind) {
    case 'identity':
      return (
        <svg {...props}>
          <circle cx="8" cy="12" r="3.4" />
          <path d="M11.4 12H20M16 12v3M19 12v2" />
        </svg>
      )
    case 'payments':
      return (
        <svg {...props}>
          <rect x="3" y="5.5" width="18" height="13" rx="2.4" />
          <path d="M3 9.5h18M6.5 15h4" />
        </svg>
      )
    case 'transport':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="16" height="13" rx="2.6" />
          <path d="M4 11h16M8 17v2.5M16 17v2.5" />
          <circle cx="8" cy="14" r="0.8" />
          <circle cx="16" cy="14" r="0.8" />
        </svg>
      )
    case 'health':
      return (
        <svg {...props}>
          <path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z" />
        </svg>
      )
    case 'education':
      return (
        <svg {...props}>
          <path d="M4 5.5c3-1.1 5.5-.9 8 .8 2.5-1.7 5-1.9 8-.8v13c-3-1.1-5.5-.9-8 .8-2.5-1.7-5-1.9-8-.8z" />
          <path d="M12 6.3v13.8" />
        </svg>
      )
    case 'emergency':
      return (
        <svg {...props}>
          <path d="M12 3.5l7 3.2v5c0 4.1-2.8 7.3-7 8.8-4.2-1.5-7-4.7-7-8.8v-5z" />
          <path d="M12 8v4M12 15.5v.1" />
        </svg>
      )
    case 'cache':
      return (
        <svg {...props}>
          <path d="M12 3.5l8 4.2-8 4.2-8-4.2z" />
          <path d="M4 12l8 4.2 8-4.2M4 16.3l8 4.2 8-4.2" />
        </svg>
      )
  }
}

function LinkIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="cs-service-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <circle cx="5" cy="17" r="2.4" />
      <circle cx="19" cy="7" r="2.4" />
      <path d="M6.8 15.3L17.2 8.7" />
      <path d="M9 6h4M11 4v4" />
    </svg>
  )
}

function TargetIcon({ id }: { id: string }) {
  if (id === 'coverage') {
    return (
      <svg className="cs-target-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="4" width="6" height="6" rx="1" />
        <rect x="14" y="4" width="6" height="6" rx="1" />
        <rect x="4" y="14" width="6" height="6" rx="1" />
        <rect x="14" y="14" width="6" height="6" rx="1" />
      </svg>
    )
  }
  if (id === 'latency') {
    return (
      <svg className="cs-target-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7v5l3.5 2" />
      </svg>
    )
  }
  if (id === 'access') {
    return (
      <svg className="cs-target-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="5" r="2.2" />
        <path d="M12 8v6M8.5 10.5h7M9 21l3-7 3 7" />
      </svg>
    )
  }
  if (id === 'security') {
    return (
      <svg className="cs-target-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3.5l7 3v5c0 4-2.8 7-7 8.5-4.2-1.5-7-4.5-7-8.5v-5z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    )
  }
  return (
    <svg className="cs-target-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v10M9 9.5h4.5a2 2 0 0 1 0 4H9" />
    </svg>
  )
}

function Mascot({ mood }: { mood: 'idle' | 'happy' | 'sad' | 'busy' }) {
  return (
    <svg className={`cs-mascot-svg is-${mood}`} viewBox="0 0 80 80" aria-hidden="true">
      <ellipse className="cs-mascot-shadow" cx="40" cy="72" rx="20" ry="4" />
      <path className="cs-mascot-tail" d="M18 48l-9 5 8 4" />
      <ellipse className="cs-mascot-body" cx="39" cy="47" rx="23" ry="19" />
      <circle className="cs-mascot-head" cx="48" cy="27" r="14" />
      <path className="cs-mascot-wing" d="M27 42c9-6 18-4 22 4-7 4-16 3-22-4z" />
      <path className="cs-mascot-beak" d="M61 27l9 3-9 4z" />
      <circle className="cs-mascot-eye" cx="53" cy="24" r="2.4" />
      <path className="cs-mascot-feet" d="M31 64v5M43 64v5M28 69h7M40 69h7" />
      <path className="cs-mascot-bag" d="M19 45h10v9H19z" />
      <path className="cs-mascot-strap" d="M29 45l9-8" />
    </svg>
  )
}

function CivicTopbar({
  onImport,
  onExport,
}: {
  onImport: () => void
  onExport: () => void
}) {
  return (
    <header className="cs-topbar">
      <a className="cs-brand" href="#/games/civic-stack">
        <span className="cs-brand-mark">CS</span>
        <span>
          <b>Civic Stack</b>
          <small>город Рябиновск</small>
        </span>
      </a>
      <span className="cs-topbar-note">Платформа города · 12 смен</span>
      <div className="cs-topbar-actions">
        <button type="button" className="cs-ghost-button" onClick={onImport}>
          Импорт
        </button>
        <button type="button" className="cs-ghost-button" onClick={onExport}>
          Экспорт
        </button>
      </div>
    </header>
  )
}

function Hub({
  progress,
  onPlay,
  onImport,
  onExport,
  onReset,
}: {
  progress: CivicProgress
  onPlay: (levelId: number) => void
  onImport: () => void
  onExport: () => void
  onReset: () => void
}) {
  const completed = getCivicCompletedCount(progress)
  const stars = getCivicTotalStars(progress)
  const nextId = getCivicNextLevel(progress)
  const next = getCivicLevel(nextId) ?? civicLevels[0]
  const achievements = progress.games['civic-stack'].achievements
  const nextProgress = getCivicLevelProgress(progress, nextId)

  return (
    <main className="cs-map-main">
      <section className="cs-hero">
        <div className="cs-hero-copy">
          <span className="cs-kicker">Рябиновск · операционная платформа</span>
          <h1>
            Собери город.
            <br />
            <em>Запусти день.</em>
          </h1>
          <p>
            Ты — архитектор городской платформы. Ставь сервисы, тяни магистрали,
            включай резерв и смотри, как город живёт. Ошибка видна на карте:
            красный район, очередь у узла и заявки, которые не дошли.
          </p>
          <div className="cs-hero-actions">
            <button
              type="button"
              className="cs-primary-button"
              onClick={() => onPlay(next.id)}
            >
              {completed === 0
                ? 'Начать смену'
                : completed === CIVIC_TOTAL_LEVELS
                  ? 'Переиграть босса'
                  : 'Продолжить'}
              <ArrowIcon />
            </button>
            <button type="button" className="cs-quiet-button" onClick={onImport}>
              Импорт JSON
            </button>
            <button type="button" className="cs-quiet-button" onClick={onExport}>
              Экспорт
            </button>
          </div>
          <div className="cs-hero-stats">
            <div>
              <strong>{completed}/12</strong>
              <span>смен закрыто</span>
            </div>
            <div>
              <strong>{stars}/36</strong>
              <span>звёзд</span>
            </div>
            <div>
              <strong>{Math.round((stars / 36) * 100)}%</strong>
              <span>города в строю</span>
            </div>
          </div>
        </div>

        <aside className="cs-hero-card">
          <div className="cs-hero-mascot">
            <Mascot mood="idle" />
            <span className="cs-mascot-tag">РЯБИК · ГОРОДСКОЙ ГОЛУБЬ</span>
          </div>
          <div className="cs-hero-card-copy">
            <span className="cs-kicker">Следующая смена</span>
            <h2>{next.title}</h2>
            <p>{next.brief}</p>
            <div className="cs-hero-card-meta">
              <span>{TIER_LABELS[next.chapter]}</span>
              <span>уровень {next.id} / 12</span>
              {nextProgress.status === 'completed' && <Stars value={nextProgress.stars} />}
            </div>
          </div>
          <div className="cs-mascot-quote">
            <b>Рябик:</b> «Город держится на трёх вещах: связь, кэш и забота.
            Четвёртая — не забыть про резерв».
          </div>
        </aside>
      </section>

      <section className="cs-chapters" aria-label="Карта смен">
        {CIVIC_CHAPTERS.map((chapter) => {
          const levels = chapterLevels(chapter.id)
          const chapterStars = getCivicChapterStars(progress, chapter.id)
          const chapterDone = getCivicChapterCompleted(progress, chapter.id)
          return (
            <article className="cs-chapter" key={chapter.id}>
              <header className="cs-chapter-head">
                <div>
                  <span className="cs-kicker">Глава {chapter.id}</span>
                  <h2>{chapter.title}</h2>
                  <p>{chapter.subtitle}</p>
                </div>
                <div className="cs-chapter-score">
                  <strong>
                    {chapterDone}/4 · {chapterStars}/12
                  </strong>
                  <span>{chapter.tagline}</span>
                </div>
              </header>
              <div className="cs-level-row">
                {levels.map((level) => {
                  const unlocked = isCivicLevelUnlocked(progress, level.id)
                  const saved = getCivicLevelProgress(progress, level.id)
                  const current =
                    level.id === next.id && unlocked && saved.status !== 'completed'
                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={`cs-level-card${saved.status === 'completed' ? ' is-done' : ''}${
                        current ? ' is-current' : ''
                      }${unlocked ? '' : ' is-locked'}`}
                      onClick={() => onPlay(level.id)}
                      disabled={!unlocked}
                    >
                      <span className="cs-level-index">{String(level.id).padStart(2, '0')}</span>
                      <span className="cs-level-copy">
                        <b>{level.title}</b>
                        <small>{level.mechanic}</small>
                      </span>
                      <span className="cs-level-foot">
                        {unlocked ? (
                          <>
                            <Stars value={saved.stars} />
                            <span>
                              {saved.status === 'completed'
                                ? `${saved.bestScore}/100`
                                : current
                                  ? 'играть'
                                  : 'открыто'}
                            </span>
                          </>
                        ) : (
                          <>
                            <LockIcon />
                            <span>закрыто</span>
                          </>
                        )}
                      </span>
                      {current && <span className="cs-level-here">ты здесь</span>}
                    </button>
                  )
                })}
              </div>
            </article>
          )
        })}
      </section>

      <section className="cs-achievements" aria-labelledby="cs-achievements-title">
        <div className="cs-section-head">
          <span className="cs-kicker">Значки города</span>
          <h2 id="cs-achievements-title">Что уже получилось</h2>
          <p>
            Значки выдаются за смены, экономию бюджета и город без очередей.
            Прогресс хранится в localStorage и переносится JSON-файлом.
          </p>
        </div>
        <div className="cs-achievement-grid">
          {(Object.entries(CIVIC_ACHIEVEMENT_LABELS) as Array<[string, string]>).map(
            ([id, label]) => {
              const earned = achievements.includes(id)
              return (
                <div className={`cs-achievement${earned ? ' is-earned' : ''}`} key={id}>
                  <span className="cs-achievement-mark" aria-hidden="true">
                    {earned ? '★' : '·'}
                  </span>
                  <span>
                    <b>{label}</b>
                    <small>{earned ? 'получен' : 'ещё впереди'}</small>
                  </span>
                </div>
              )
            },
          )}
        </div>
        <div className="cs-save-row">
          <p>
            Локальный прогресс можно сбросить. Экспортируй JSON заранее, если
            хочешь сохранить звёзды.
          </p>
          <button type="button" className="cs-quiet-button cs-reset" onClick={onReset}>
            Сбросить прогресс
          </button>
        </div>
      </section>

      <footer className="cs-footer">
        <span>Civic Stack · SkillForge</span>
        <span>12 смен · 6 районов · 1 вымышленный город</span>
      </footer>
    </main>
  )
}

type MapBoardProps = {
  level: Level
  build: BuildState
  phase: Phase
  selectedKind: BuildingKind | null
  linkMode: boolean
  linkStart: DistrictId | null
  linkDragStart: DistrictId | null
  hoverDistrict: DistrictId | null
  selectedBuildingId: string | null
  selectedLinkId: string | null
  simulation: DaySimulation | null
  playTick: number
  preview: Preview
  reducedMotion: boolean
  mascotText: string
  onDistrictClick: (id: DistrictId) => void
  onDistrictPointerDown: (
    event: ReactPointerEvent<HTMLElement>,
    id: DistrictId,
  ) => void
  onDistrictPointerUp: (event: ReactPointerEvent<HTMLElement>, id: DistrictId) => void
  onSelectBuilding: (id: string) => void
  onSelectLink: (id: string) => void
}

function MapBoard({
  level,
  build,
  phase,
  selectedKind,
  linkMode,
  linkStart,
  linkDragStart,
  hoverDistrict,
  selectedBuildingId,
  selectedLinkId,
  simulation,
  playTick,
  preview,
  reducedMotion,
  mascotText,
  onDistrictClick,
  onDistrictPointerDown,
  onDistrictPointerUp,
  onSelectBuilding,
  onSelectLink,
}: MapBoardProps) {
  const currentTick = simulation
    ? simulation.ticks[Math.min(Math.max(playTick, 1), CS_TICKS) - 1]
    : null
  const finalStats = useMemo(() => {
    const map = new Map<DistrictId, DaySimulation['districts'][number]>()
    for (const stat of simulation?.districts ?? []) map.set(stat.district, stat)
    return map
  }, [simulation])

  const districtState = (id: DistrictId): TickDistrictState & { uncovered: boolean } => {
    const entries = demandByDistrict(level, id)
    const total = entries.reduce((sum, entry) => sum + entry.amount, 0)
    if (phase === 'running' && currentTick) {
      return { ...currentTick.districts[id], uncovered: false }
    }
    if (phase === 'result' && simulation) {
      const stat = finalStats.get(id)
      const demand = stat?.demand ?? total
      const served = stat?.served ?? 0
      const ratio = demand > 0 ? served / demand : 1
      return {
        demand,
        served,
        queued: stat?.peakQueue ?? 0,
        down: demand > 0 && ratio < 0.8,
        uncovered: false,
      }
    }
    return {
      demand: total,
      served: 0,
      queued: 0,
      down: false,
      uncovered: preview.districtMissing.has(id),
    }
  }

  const showLive = phase === 'running' || phase === 'result'
  const mood = phase === 'result' ? (simulation?.passed ? 'happy' : 'sad') : phase === 'running' ? 'busy' : 'idle'

  return (
    <div
      className={`cs-board${selectedKind ? ' is-placing' : ''}${linkMode ? ' is-linking' : ''}${
        phase === 'running' ? ' is-running' : ''
      }`}
    >
      <svg
        className="cs-board-svg"
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="cs-river-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2a6470" stopOpacity="0.45" />
            <stop offset="1" stopColor="#173b46" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          className="cs-board-river"
          d="M -30 210 C 130 250, 140 360, 270 400 S 430 520, 470 640"
          fill="none"
          stroke="url(#cs-river-gradient)"
          strokeWidth="42"
        />
        <path
          className="cs-board-river-line"
          d="M -30 210 C 130 250, 140 360, 270 400 S 430 520, 470 640"
          fill="none"
        />
      </svg>

      <svg
        className="cs-links-layer"
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {build.links.map((link) => {
          const down =
            showLive &&
            currentTick !== null &&
            phase === 'running' &&
            (currentTick.isolated.includes(link.a) || currentTick.isolated.includes(link.b))
          const path = linkPath(link.a, link.b)
          const start = districtCenter(link.a)
          const end = districtCenter(link.b)
          const selected = selectedLinkId === link.id
          const dotStyle = {
            '--cs-x1': `${start.x}px`,
            '--cs-y1': `${start.y}px`,
            '--cs-x2': `${end.x}px`,
            '--cs-y2': `${end.y}px`,
          } as CSSProperties
          return (
            <g key={link.id}>
              <path
                className={`cs-link-halo${selected ? ' is-selected' : ''}${down ? ' is-down' : ''}`}
                d={path}
                onClick={(event) => {
                  event.stopPropagation()
                  onSelectLink(link.id)
                }}
              />
              <path
                className={`cs-link-line${selected ? ' is-selected' : ''}${
                  phase === 'running' ? ' is-active' : ''
                }${down ? ' is-down' : ''}`}
                d={path}
              />
              {phase === 'running' && !reducedMotion && !down && (
                <>
                  <circle className="cs-request-dot" r="3.6" style={dotStyle} />
                  <circle
                    className="cs-request-dot is-second"
                    r="2.8"
                    style={{ ...dotStyle, animationDelay: '0.7s' } as CSSProperties}
                  />
                </>
              )}
            </g>
          )
        })}
      </svg>

      {CITY_DISTRICTS.map((district) => {
        const entries = demandByDistrict(level, district.id)
        const state = districtState(district.id)
        const buildings = build.buildings.filter(
          (building) => building.district === district.id,
        )
        const topEntries = [...entries].sort((a, b) => b.amount - a.amount).slice(0, 3)
        const extra = entries.length - topEntries.length
        const ratio = state.demand > 0 ? state.served / state.demand : 1
        const isolated =
          phase === 'running' && currentTick !== null && currentTick.isolated.includes(district.id)
        const down =
          (phase === 'running' || phase === 'result') && state.down && (entries.length > 0 || state.demand > 0)
        const statusLabel =
          phase === 'build'
            ? state.uncovered
              ? 'нет узла'
              : entries.length === 0
                ? 'тихо'
                : 'связано'
            : phase === 'running'
              ? down
                ? 'авария'
                : isolated
                  ? state.served > 0
                    ? 'локально'
                    : 'обрыв'
                  : state.demand > 0
                    ? formatPercent(ratio)
                    : 'тихо'
              : entries.length > 0
                ? formatPercent(ratio)
                : 'тихо'
        const queue = state.queued >= 1 ? Math.round(state.queued) : 0
        const isHover = hoverDistrict === district.id
        const isLinkTarget =
          linkMode && linkDragStart !== null && linkDragStart !== district.id
        const canToggleLink = linkMode && (linkStart !== district.id || linkDragStart !== null)

        return (
          <article
            key={district.id}
            data-district-id={district.id}
            className={`cs-district cs-district-${district.id}${down ? ' is-down' : ''}${
              state.uncovered && phase === 'build' ? ' is-uncovered' : ''
            }${isHover ? ' is-hover' : ''}${selectedKind ? ' is-drop-target' : ''}${
              linkMode ? ' is-linkable' : ''
            }${linkStart === district.id ? ' is-link-start' : ''}${
              canToggleLink ? ' is-link-target' : ''
            }${isLinkTarget ? ' is-link-over' : ''}${isolated ? ' is-isolated' : ''}`}
            style={{
              left: `${(district.x / MAP_WIDTH) * 100}%`,
              top: `${(district.y / MAP_HEIGHT) * 100}%`,
              width: `${(district.width / MAP_WIDTH) * 100}%`,
              height: `${(district.height / MAP_HEIGHT) * 100}%`,
            }}
            onClick={() => onDistrictClick(district.id)}
            onPointerDown={(event) => onDistrictPointerDown(event, district.id)}
            onPointerUp={(event) => onDistrictPointerUp(event, district.id)}
            aria-label={`${district.name}. ${entries.length > 0 ? `Заявок за день: ${formatNumber(entries.reduce((sum, entry) => sum + entry.amount, 0))}.` : 'Заявок нет.'} Узлов: ${buildings.length}. ${statusLabel}.`}
          >
            <div className="cs-district-head">
              <div>
                <h3>{district.name}</h3>
                <span>{district.note}</span>
              </div>
              <span
                className={`cs-district-status${down ? ' is-alert' : ''}${
                  state.uncovered && phase === 'build' ? ' is-missing' : ''
                }${isolated && !down ? ' is-isolated' : ''}`}
              >
                {statusLabel}
              </span>
            </div>

            <div className="cs-demand-row" aria-label="Заявки по сервисам">
              {topEntries.length === 0 && <span className="cs-demand-empty">заявок нет</span>}
              {topEntries.map((entry) => {
                const uncovered = preview.uncovered.has(`${district.id}|${entry.service}`)
                return (
                  <span
                    key={entry.service}
                    className={`cs-demand-pill${uncovered ? ' is-uncovered' : ''}`}
                    title={`${serviceLabel(entry.service)}: ${formatNumber(entry.amount)} заявок`}
                  >
                    <i style={{ background: CS_BUILDING_SPECS[entry.service].color }} aria-hidden="true" />
                    {serviceLabel(entry.service)} <b>{formatNumber(entry.amount)}</b>
                  </span>
                )
              })}
              {extra > 0 && (
                <span className="cs-demand-more" title={entries.map((entry) => `${serviceLabel(entry.service)} ${formatNumber(entry.amount)}`).join(', ')}>
                  +{extra}
                </span>
              )}
            </div>

            <div className="cs-district-buildings">
              {buildings.length === 0 && (
                <span className="cs-slot-empty">
                  {selectedKind ? 'поставь сюда' : linkMode ? 'соедини район' : 'пусто'}
                </span>
              )}
              {buildings.map((building) => {
                const spec = CS_BUILDING_SPECS[building.kind]
                const flags = formatFlags(building)
                return (
                  <button
                    type="button"
                    key={building.id}
                    className={`cs-building-chip${
                      selectedBuildingId === building.id ? ' is-selected' : ''
                    }${building.reserve ? ' has-reserve' : ''}`}
                    style={{ '--cs-kind': spec.color } as CSSProperties}
                    onClick={(event) => {
                      event.stopPropagation()
                      onSelectBuilding(building.id)
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                    aria-pressed={selectedBuildingId === building.id}
                    aria-label={`${spec.short}. ${spec.label} в районе ${district.name}${flags ? `, ${flags}` : ''}. Выбрать узел.`}
                    title={`${spec.label}${flags ? ` · ${flags}` : ''}`}
                  >
                    <ServiceIcon kind={building.kind} size={16} />
                    <span>{spec.short}</span>
                    <i className="cs-building-badges" aria-hidden="true">
                      {building.boost && <em>↑</em>}
                      {building.accessible && <em>◎</em>}
                      {building.secure && <em>⌂</em>}
                      {building.reserve && <em>↺</em>}
                    </i>
                  </button>
                )
              })}
              {buildings.length > 0 && buildings.length < CS_MAX_BUILDINGS_PER_DISTRICT && selectedKind && (
                <span className="cs-slot-add" aria-hidden="true">
                  +
                </span>
              )}
            </div>

            {phase === 'running' && !reducedMotion && (
              <div className="cs-citizens" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            )}

            {queue > 0 && (
              <span className="cs-queue-bubble" title={`Очередь ${queue}`}>
                +{queue}
                <span className="visually-hidden">Очередь {queue}</span>
              </span>
            )}

            {phase === 'running' && currentTick?.event && (
              <span className="cs-event-dot" aria-hidden="true" />
            )}
          </article>
        )
      })}

      <div className="cs-mascot-map">
        <Mascot mood={mood as 'idle' | 'happy' | 'sad' | 'busy'} />
        <span className="cs-mascot-bubble">{mascotText}</span>
      </div>
    </div>
  )
}

type TargetRowProps = {
  id: string
  label: string
  value: string
  target: string
  pass: boolean | null
  detail?: string
}

function TargetRow({ id, label, value, target, pass, detail }: TargetRowProps) {
  return (
    <div
      className={`cs-target${pass === null ? '' : pass ? ' is-pass' : ' is-fail'}`}
      title={detail}
    >
      <span className="cs-target-mark">
        <TargetIcon id={id} />
      </span>
      <span className="cs-target-copy">
        <b>{label}</b>
        <small>цель {target}</small>
      </span>
      <span className="cs-target-value">{value}</span>
    </div>
  )
}

function PaletteCard({
  kind,
  remaining,
  selected,
  disabled,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onClick,
}: {
  kind: BuildingKind
  remaining: number
  selected: boolean
  disabled: boolean
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onPointerCancel: () => void
  onClick: () => void
}) {
  const spec = CS_BUILDING_SPECS[kind]
  return (
    <button
      type="button"
      className={`cs-palette-card${selected ? ' is-selected' : ''}`}
      style={{ '--cs-kind': spec.color } as CSSProperties}
      disabled={disabled}
      aria-pressed={selected}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={onClick}
    >
      <span className="cs-palette-icon">
        <ServiceIcon kind={kind} size={20} />
      </span>
      <span className="cs-palette-copy">
        <b>{spec.label}</b>
        <small>{spec.detail}</small>
      </span>
      <span className="cs-palette-meta">
        <b>{spec.cost}</b>
        <small>
          {remaining} {plural(remaining, ['узел', 'узла', 'узлов'])}
        </small>
      </span>
      <span className="visually-hidden">
        Перетащи на район или выбери и нажми район.
      </span>
    </button>
  )
}

function KeyboardPanel({
  level,
  build,
  canEdit,
  onPlace,
  onLink,
}: {
  level: Level
  build: BuildState
  canEdit: boolean
  onPlace: (kind: BuildingKind, district: DistrictId) => void
  onLink: (a: DistrictId, b: DistrictId) => void
}) {
  const [kind, setKind] = useState<BuildingKind>(
    level.palette.find(
      (entry) =>
        build.buildings.filter((building) => building.kind === entry.kind).length <
        entry.limit,
    )?.kind ??
      level.palette[0]?.kind ??
      'identity',
  )
  const [district, setDistrict] = useState<DistrictId>('center')
  const [linkA, setLinkA] = useState<DistrictId>('center')
  const [linkB, setLinkB] = useState<DistrictId>('river')

  return (
    <details className="cs-keyboard">
      <summary>Клавиатурный режим</summary>
      <div className="cs-keyboard-body">
        <p className="cs-keyboard-hint">
          Выбери сервис и район, затем поставь узел. Так же можно проложить
          магистраль между двумя районами.
        </p>
        <div className="cs-field-row">
          <label>
            Сервис
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value as BuildingKind)}
              disabled={!canEdit}
            >
              {level.palette.map((entry) => {
                const used = build.buildings.filter(
                  (building) => building.kind === entry.kind,
                ).length
                return (
                  <option key={entry.kind} value={entry.kind}>
                    {CS_BUILDING_SPECS[entry.kind].label} ({used}/{entry.limit})
                  </option>
                )
              })}
            </select>
          </label>
          <label>
            Район
            <select
              value={district}
              onChange={(event) => setDistrict(event.target.value as DistrictId)}
              disabled={!canEdit}
            >
              {CITY_DISTRICTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="cs-secondary-button"
            onClick={() => onPlace(kind, district)}
            disabled={!canEdit}
          >
            Поставить
          </button>
        </div>
        {level.features.includes('links') && (
          <div className="cs-field-row cs-field-row-link">
            <label>
              Магистраль: район А
              <select
                value={linkA}
                onChange={(event) => setLinkA(event.target.value as DistrictId)}
                disabled={!canEdit}
              >
                {CITY_DISTRICTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              район Б
              <select
                value={linkB}
                onChange={(event) => setLinkB(event.target.value as DistrictId)}
                disabled={!canEdit}
              >
                {CITY_DISTRICTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="cs-secondary-button"
              onClick={() => onLink(linkA, linkB)}
              disabled={!canEdit}
            >
              Проложить
            </button>
          </div>
        )}
      </div>
    </details>
  )
}

function ImportDialog({
  candidate,
  error,
  onMerge,
  onReplace,
  onClose,
}: {
  candidate: CivicProgress | null
  error: string
  onMerge: () => void
  onReplace: () => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const node = dialogRef.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusables = node
      ? Array.from(
          node.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => !element.hasAttribute('disabled'))
      : []
    focusables[0]?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab' || focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [])

  const levels = candidate ? Object.keys(candidate.games['civic-stack'].levels).length : 0
  const stars = candidate
    ? Object.values(candidate.games['civic-stack'].levels).reduce(
        (total, level) => total + level.stars,
        0,
      )
    : 0

  return (
    <div className="cs-modal-backdrop" role="presentation">
      <div
        className="cs-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cs-import-title"
        ref={dialogRef}
      >
        <span className="cs-kicker">JSON-прогресс</span>
        <h2 id="cs-import-title">
          {error ? 'Файл не подошёл' : 'Найден прогресс Civic Stack'}
        </h2>
        {error ? (
          <p className="cs-modal-copy">{error}</p>
        ) : (
          <>
            <p className="cs-modal-copy">
              {levels} {plural(levels, ['смена', 'смены', 'смен'])} · {stars} из 36 звёзд.
              Слить с текущим прогрессом или заменить его?
            </p>
            <div className="cs-import-summary">
              {civicLevels.slice(0, 4).map((level) => {
                const saved = candidate?.games['civic-stack'].levels[String(level.id)]
                return (
                  <span key={level.id}>
                    {String(level.id).padStart(2, '0')} ·{' '}
                    {saved ? `${saved.stars}★ / ${saved.bestScore}` : '—'}
                  </span>
                )
              })}
            </div>
          </>
        )}
        <div className="cs-modal-actions">
          {candidate && !error && (
            <>
              <button type="button" className="cs-primary-button" onClick={onMerge}>
                Слить
              </button>
              <button type="button" className="cs-secondary-button" onClick={onReplace}>
                Заменить
              </button>
            </>
          )}
          <button type="button" className="cs-quiet-button cs-modal-close" onClick={onClose}>
            {error ? 'Закрыть' : 'Отмена'}
          </button>
        </div>
      </div>
    </div>
  )
}

function LevelScreen({
  level,
  progress,
  onBack,
  onNext,
  onResult,
}: {
  level: Level
  progress: CivicProgress
  onBack: () => void
  onNext: () => void
  onResult: (levelId: number, outcome: CivicRunOutcome) => void
}) {
  const saved = getCivicLevelProgress(progress, level.id)
  const [build, setBuild] = useState<BuildState>(() => startingBuild(level))
  const [selectedKind, setSelectedKind] = useState<BuildingKind | null>(null)
  const [linkMode, setLinkMode] = useState(false)
  const [linkStart, setLinkStart] = useState<DistrictId | null>(null)
  const [linkDragStart, setLinkDragStart] = useState<DistrictId | null>(null)
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null)
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null)
  const [focusedDistrict, setFocusedDistrict] = useState<DistrictId | null>(null)
  const [hoverDistrict, setHoverDistrict] = useState<DistrictId | null>(null)
  const [phase, setPhase] = useState<Phase>('build')
  const [simulation, setSimulation] = useState<DaySimulation | null>(null)
  const [playTick, setPlayTick] = useState(0)
  const [message, setMessage] = useState('Собери стек и запусти день.')
  const [zoom, setZoom] = useState(1)
  const [drag, setDrag] = useState<{ kind: BuildingKind; x: number; y: number } | null>(null)
  const dragRef = useRef<{
    pointerId: number
    kind: BuildingKind
    startX: number
    startY: number
    active: boolean
  } | null>(null)
  const suppressPaletteClick = useRef(false)
  const suppressDistrictClick = useRef(false)
  const linkDragRef = useRef<DistrictId | null>(null)
  const nextId = useRef(1000)
  const recorded = useRef(false)
  const startedAt = useRef(0)
  const resultRef = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()

  const buildCost = computeBuildCost(build)
  const budget = level.target.budget
  const forecast = projectedCost(level, build)
  const preview = useMemo(() => previewCoverage(level, build), [level, build])
  const validationErrors = validateBuildState(level, build)
  const overBudget = buildCost > budget
  const canEdit = phase !== 'running'
  const selectedBuilding = build.buildings.find((building) => building.id === selectedBuildingId)
  const selectedLink = build.links.find((link) => link.id === selectedLinkId)

  const currentTick = simulation
    ? simulation.ticks[Math.min(Math.max(playTick, 1), CS_TICKS) - 1]
    : null

  const liveMetrics = useMemo(() => {
    if (!simulation) return null
    if (phase === 'result') {
      return {
        coverage: simulation.coverage,
        latency: simulation.latencyMs,
        accessibility: simulation.accessibility,
        security: simulation.security,
        cost: simulation.totalCost,
        served: simulation.served,
        queue: simulation.peakQueue,
      }
    }
    const done = simulation.ticks.slice(0, Math.max(playTick, 1))
    const demand = done.reduce((total, tick) => total + tick.demand, 0)
    const served = done.reduce((total, tick) => total + tick.served, 0)
    const accessible = done.reduce((total, tick) => total + tick.accessibleServed, 0)
    const secure = done.reduce((total, tick) => total + tick.secureServed, 0)
    const latencySum = done.reduce((total, tick) => total + tick.latencyMs * tick.served, 0)
    return {
      coverage: demand > 0 ? served / demand : 0,
      latency: served > 0 ? latencySum / served : 0,
      accessibility: demand > 0 ? accessible / demand : 0,
      security: demand > 0 ? secure / demand : 0,
      cost: simulation.buildCost + Math.round(served * CS_OPS_PER_REQUEST),
      served,
      queue: currentTick?.queue ?? 0,
    }
  }, [simulation, phase, playTick, currentTick])

  function commit(next: BuildState, text: string) {
    setBuild(next)
    setSimulation(null)
    setPhase('build')
    setPlayTick(0)
    recorded.current = false
    setMessage(text)
    setSelectedLinkId(null)
  }

  function selectKind(kind: BuildingKind) {
    if (!canEdit) return
    setLinkMode(false)
    setLinkStart(null)
    setSelectedBuildingId(null)
    setSelectedLinkId(null)
    setFocusedDistrict(null)
    setSelectedKind((current) => (current === kind ? null : kind))
    setMessage(
      `«${CS_BUILDING_SPECS[kind].label}» выбран. Кликни район на карте или перетащи карточку.`,
    )
  }

  function selectLinkTool() {
    if (!canEdit || !level.features.includes('links')) return
    setSelectedKind(null)
    setSelectedBuildingId(null)
    setSelectedLinkId(null)
    setLinkMode((current) => !current)
    setLinkStart(null)
    setMessage('Магистраль: выбери первый район, затем второй.')
  }

  function placeBuilding(kind: BuildingKind, district: DistrictId) {
    if (!canEdit) return
    const entry = level.palette.find((item) => item.kind === kind)
    if (!entry) return
    const used = build.buildings.filter((building) => building.kind === kind).length
    if (used >= entry.limit) {
      setMessage(`Лимит «${CS_BUILDING_SPECS[kind].label}» на этот уровень исчерпан.`)
      return
    }
    const inDistrict = build.buildings.filter(
      (building) => building.district === district,
    ).length
    if (inDistrict >= CS_MAX_BUILDINGS_PER_DISTRICT) {
      setMessage(
        `В районе «${districtName(district)}» уже ${CS_MAX_BUILDINGS_PER_DISTRICT} узла.`,
      )
      return
    }
    if (buildCost + CS_BUILDING_SPECS[kind].cost > budget) {
      setMessage(
        `Смета не выдержит: узел стоит ${CS_BUILDING_SPECS[kind].cost}, свободно ${budget - buildCost}.`,
      )
      return
    }
    nextId.current += 1
    const building: BuildBuilding = {
      id: `b-${nextId.current}`,
      kind,
      district,
      boost: false,
      accessible: false,
      secure: false,
      reserve: false,
    }
    const next = { ...build, buildings: [...build.buildings, building] }
    commit(next, `${CS_BUILDING_SPECS[kind].label} поставлен в «${districtName(district)}».`)
    setFocusedDistrict(district)
    setSelectedBuildingId(building.id)
    setSelectedKind(null)
  }

  function addLink(a: DistrictId, b: DistrictId): boolean {
    if (!canEdit) return false
    if (!level.features.includes('links')) {
      setMessage('Магистрали откроются на следующей смене.')
      return false
    }
    if (a === b) {
      setMessage('Магистраль не может соединять район сам с собой.')
      return false
    }
    const duplicate = build.links.some(
      (link) =>
        (link.a === a && link.b === b) || (link.a === b && link.b === a),
    )
    if (duplicate) {
      setMessage('Эти районы уже соединены.')
      return false
    }
    if (buildCost + CS_LINK_COST > budget) {
      setMessage(
        `Магистраль стоит ${CS_LINK_COST}, свободно ${budget - buildCost}. Сними лишний узел.`,
      )
      return false
    }
    nextId.current += 1
    const link: BuildLink = { id: `l-${nextId.current}`, a, b }
    commit(
      { ...build, links: [...build.links, link] },
      `Магистраль «${districtName(a)} — ${districtName(b)}» проложена за ${CS_LINK_COST}.`,
    )
    return true
  }

  function removeBuilding(id: string) {
    if (!canEdit) return
    const building = build.buildings.find((item) => item.id === id)
    if (!building) return
    commit(
      { ...build, buildings: build.buildings.filter((item) => item.id !== id) },
      `${CS_BUILDING_SPECS[building.kind].label} убран из «${districtName(building.district)}».`,
    )
    setSelectedBuildingId(null)
    setFocusedDistrict(building.district)
  }

  function removeLink(id: string) {
    if (!canEdit) return
    commit(
      { ...build, links: build.links.filter((link) => link.id !== id) },
      'Магистраль убрана, кредиты вернулись в смету.',
    )
    setSelectedLinkId(null)
  }

  function toggleBuilding(
    id: string,
    key: 'boost' | 'accessible' | 'secure' | 'reserve',
  ) {
    if (!canEdit) return
    const building = build.buildings.find((item) => item.id === id)
    if (!building) return
    const feature: BuildFeature =
      key === 'boost' ? 'boost' : key === 'accessible' ? 'access' : key === 'secure' ? 'secure' : 'reserve'
    if (!level.features.includes(feature)) return
    const active = building[key]
    const delta = active ? -CS_TOGGLE_COSTS[key] : CS_TOGGLE_COSTS[key]
    if (!active && buildCost + delta > budget) {
      setMessage(
        `«${CS_TOGGLE_LABELS[key]}» стоит ${CS_TOGGLE_COSTS[key]}, свободно ${budget - buildCost}.`,
      )
      return
    }
    const nextBuildings = build.buildings.map((item) =>
      item.id === id ? { ...item, [key]: !active } : item,
    )
    commit(
      { ...build, buildings: nextBuildings },
      `${CS_TOGGLE_LABELS[key]} ${active ? 'выключен' : 'включён'} у узла «${CS_BUILDING_SPECS[building.kind].label}».`,
    )
  }

  function resetBuild() {
    if (!canEdit) return
    setBuild(startingBuild(level))
    setSimulation(null)
    setPhase('build')
    setPlayTick(0)
    recorded.current = false
    setSelectedKind(null)
    setSelectedBuildingId(null)
    setSelectedLinkId(null)
    setFocusedDistrict(null)
    setLinkMode(false)
    setLinkStart(null)
    setMessage(
      level.startingBuildings?.length
        ? 'Сеть вернулась к наследству совета. Снова перегружена — снимай лишнее.'
        : 'Стек сброшен. Можно собрать заново.',
    )
  }

  function startDay() {
    if (phase === 'running') return
    if (validationErrors.length > 0) {
      setMessage(validationErrors[0])
      return
    }
    if (overBudget) {
      setMessage('Смета перегружена. Сними узел или магистраль, прежде чем запускать день.')
      return
    }
    const result = simulateDay(level, build)
    recorded.current = false
    startedAt.current = Date.now()
    setSimulation(result)
    setPlayTick(1)
    setPhase('running')
    setSelectedKind(null)
    setLinkMode(false)
    setLinkStart(null)
    setMessage('День пошёл. Смотри на очереди и цвет районов.')
  }

  function finishDay() {
    if (!simulation) return
    setPlayTick(CS_TICKS)
    setPhase('result')
  }

  function retryBuild() {
    setPhase('build')
    setSimulation(null)
    setPlayTick(0)
    recorded.current = false
    setMessage('Поправь стек и запусти день снова.')
    setSelectedKind(null)
    setLinkMode(false)
    setLinkStart(null)
  }

  function handleDistrictClick(id: DistrictId) {
    if (suppressDistrictClick.current) {
      suppressDistrictClick.current = false
      return
    }
    if (!canEdit) return
    setFocusedDistrict(id)
    if (selectedKind) {
      placeBuilding(selectedKind, id)
      return
    }
    if (!linkMode) {
      setSelectedBuildingId(null)
      setSelectedLinkId(null)
    }
  }

  function handleDistrictPointerDown(
    event: ReactPointerEvent<HTMLElement>,
    id: DistrictId,
  ) {
    if (!canEdit || !linkMode || event.button !== 0) return
    suppressDistrictClick.current = true
    linkDragRef.current = id
  }

  function handleDistrictPointerUp(
    event: ReactPointerEvent<HTMLElement>,
    id: DistrictId,
  ) {
    if (!canEdit || !linkMode) return
    event.stopPropagation()
    const dragStart = linkDragRef.current
    linkDragRef.current = null
    setLinkDragStart(null)
    if (!dragStart) return
    if (dragStart !== id) {
      if (addLink(dragStart, id)) setLinkStart(null)
      return
    }
    if (linkStart && linkStart !== id) {
      if (addLink(linkStart, id)) setLinkStart(null)
      return
    }
    if (linkStart === id) {
      setLinkStart(null)
      setMessage('Выбор района снят.')
      return
    }
    setLinkStart(id)
    setLinkDragStart(id)
    setMessage(`Первый район — «${districtName(id)}». Теперь выбери второй.`)
  }

  function handlePaletteDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    kind: BuildingKind,
  ) {
    if (!canEdit) return
    const entry = level.palette.find((item) => item.kind === kind)
    const used = build.buildings.filter((building) => building.kind === kind).length
    if (!entry || used >= entry.limit) return
    suppressPaletteClick.current = false
    dragRef.current = {
      pointerId: event.pointerId,
      kind,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    }
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // Synthetic pointer events have no active pointer to capture.
    }
  }

  function handlePaletteMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = dragRef.current
    if (!active || active.pointerId !== event.pointerId) return
    if (!active.active) {
      const distance = Math.hypot(
        event.clientX - active.startX,
        event.clientY - active.startY,
      )
      if (distance < 8) return
      active.active = true
      setMessage('Брось карточку на район.')
    }
    setDrag({ kind: active.kind, x: event.clientX, y: event.clientY })
    setHoverDistrict(districtAtPoint(event.clientX, event.clientY))
  }

  function handlePaletteUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = dragRef.current
    dragRef.current = null
    if (!active) return
    if (!active.active) {
      setHoverDistrict(null)
      return
    }
    const district = districtAtPoint(event.clientX, event.clientY)
    setDrag(null)
    setHoverDistrict(null)
    suppressPaletteClick.current = true
    if (district) {
      placeBuilding(active.kind, district)
    } else {
      setMessage('Район не выбран. Перетащи карточку на район или нажми её, чтобы выбрать сервис.')
    }
  }

  function handlePaletteClick(kind: BuildingKind) {
    if (suppressPaletteClick.current) {
      suppressPaletteClick.current = false
      return
    }
    selectKind(kind)
  }

  useEffect(() => {
    if (phase !== 'running' || !simulation) return
    if (playTick >= CS_TICKS) {
      const timer = window.setTimeout(
        () => setPhase('result'),
        reducedMotion ? 120 : 520,
      )
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(
      () => setPlayTick((tick) => tick + 1),
      reducedMotion ? 180 : 560,
    )
    return () => window.clearTimeout(timer)
  }, [phase, simulation, playTick, reducedMotion])

  useEffect(() => {
    if (phase !== 'result' || !simulation || recorded.current) return
    recorded.current = true
    onResult(level.id, {
      passed: simulation.passed,
      stars: simulation.stars,
      score: simulation.score,
      timeMs: Date.now() - startedAt.current,
      costRatio: simulation.totalCost / level.target.budget,
      peakQueue: simulation.peakQueue,
    })
    const timer = window.setTimeout(() => resultRef.current?.focus(), 40)
    return () => window.clearTimeout(timer)
  }, [phase, simulation, level.id, level.target.budget, onResult])

  const isDragging = drag !== null
  useEffect(() => {
    if (!isDragging) return
    const clearDrag = () => {
      dragRef.current = null
      setDrag(null)
      setHoverDistrict(null)
    }
    window.addEventListener('pointerup', clearDrag)
    window.addEventListener('pointercancel', clearDrag)
    window.addEventListener('blur', clearDrag)
    return () => {
      window.removeEventListener('pointerup', clearDrag)
      window.removeEventListener('pointercancel', clearDrag)
      window.removeEventListener('blur', clearDrag)
    }
  }, [isDragging])

  const selectedDistrict = focusedDistrict
  const chapter = CIVIC_CHAPTERS.find((item) => item.id === level.chapter)

  const checks = simulation?.checks ?? null
  const checkValue = (id: string) => checks?.find((check) => check.id === id)
  const costNow = phase === 'result' && simulation ? simulation.totalCost : phase === 'running' && liveMetrics ? liveMetrics.cost : buildCost
  const budgetPass = costNow <= budget
  const coverageNow = phase === 'running' && liveMetrics ? liveMetrics.coverage : phase === 'result' && simulation ? simulation.coverage : null
  const latencyNow = phase === 'running' && liveMetrics ? liveMetrics.latency : phase === 'result' && simulation ? simulation.latencyMs : null
  const accessNow = phase === 'running' && liveMetrics ? liveMetrics.accessibility : phase === 'result' && simulation ? simulation.accessibility : null
  const securityNow = phase === 'running' && liveMetrics ? liveMetrics.security : phase === 'result' && simulation ? simulation.security : null

  const statusText =
    phase === 'running'
      ? `День идёт · ${playTick}/${CS_TICKS}`
      : phase === 'result' && simulation
        ? simulation.passed
          ? 'Смена закрыта. Разбор и звёзды — ниже.'
          : 'День не выдержан. Разбор и подсказка — ниже.'
        : overBudget
          ? `Смета перегружена на ${buildCost - budget}. Сними узел или магистраль.`
          : validationErrors[0] ?? message

  const mascotText =
    phase === 'running'
      ? currentTick?.event
        ? 'Событие! Смотри, какой район просел.'
        : (currentTick?.queue ?? 0) > 20
          ? 'Очередь растёт. Где-то не хватает ёмкости.'
          : 'Заявки идут. Держи ритм.'
      : phase === 'result'
        ? simulation?.passed
          ? 'Город выдохнул. Можно лучше — за меньшие деньги.'
          : 'Красный район — это не приговор. Поправь стек и запусти снова.'
        : linkMode
          ? linkStart
            ? `Первый район — ${districtName(linkStart)}. Теперь второй.`
            : 'Выбери первый район для магистрали.'
          : selectedKind
            ? `Неси «${CS_BUILDING_SPECS[selectedKind].label}» на район.`
            : 'Перетащи сервис на район. Кликни узел, чтобы настроить.'

  const result = simulation

  return (
    <main className="cs-level-main">
      <p className="visually-hidden" role="status" aria-live="polite">
        {message}
      </p>
      {drag && (
        <div
          className="cs-drag-ghost"
          style={{
            left: drag.x,
            top: drag.y,
            '--cs-kind': CS_BUILDING_SPECS[drag.kind].color,
          } as CSSProperties}
          aria-hidden="true"
        >
          <span>
            <ServiceIcon kind={drag.kind} size={18} />
          </span>
          <b>{CS_BUILDING_SPECS[drag.kind].label}</b>
        </div>
      )}
      <header className="cs-level-head">
        <button type="button" className="cs-back-button" onClick={onBack}>
          <ArrowIcon back /> Карта
        </button>
        <div className="cs-level-meta">
          <span>{chapter ? `Глава ${chapter.id}` : ''}</span>
          <span>·</span>
          <span>Смена {String(level.id).padStart(2, '0')} / 12</span>
          <span className="cs-mechanic-chip">{level.mechanic}</span>
        </div>
        <div className="cs-level-best">
          {saved.status === 'completed' ? (
            <>
              <Stars value={saved.stars} />
              <span>{saved.bestScore}/100</span>
            </>
          ) : saved.attempts > 0 ? (
            <span>
              попыток: {saved.attempts}
            </span>
          ) : (
            <span>первая попытка</span>
          )}
        </div>
      </header>

      <section className="cs-brief">
        <div className="cs-brief-main">
          <span className="cs-kicker">
            {chapter ? TIER_LABELS[chapter.id] : ''} · смена {level.id}
          </span>
          <h1>{level.title}</h1>
          <p className="cs-brief-subtitle">{level.subtitle}</p>
          <p className="cs-brief-text">{level.brief}</p>
          <div className="cs-objective">
            <span className="cs-objective-mark" aria-hidden="true">
              ◎
            </span>
            <span>
              <b>Цель:</b> {level.objective}
            </span>
          </div>
        </div>
        <div className="cs-brief-side">
          <div className="cs-brief-mascot">
            <Mascot mood={phase === 'result' ? (simulation?.passed ? 'happy' : 'sad') : 'idle'} />
            <span>Рябик на смене</span>
          </div>
          <details className="cs-how">
            <summary>Как играть</summary>
            <ul>
              <li>Перетащи сервис из палитры на район или выбери его и кликни район.</li>
              <li>Соединяй районы магистралями — узел обслужит соседей.</li>
              <li>Кликни узел и включи усиление, доступность, резерв или шифрование.</li>
              <li>Нажми «Запустить день» и смотри, где копится очередь.</li>
            </ul>
            <p>
              Смета — кредиты. Смета не бесконечна: каждый узел, магистраль и
              переключатель стоит денег.
            </p>
          </details>
          <div className="cs-brief-stats">
            <span>
              <b>{formatNumber(demandTotal(level))}</b> заявок
            </span>
            <span>
              <b>{budget}</b> кредитов
            </span>
            <span>
              <b>{level.events.length}</b> {plural(level.events.length, ['событие', 'события', 'событий'])}
            </span>
          </div>
        </div>
      </section>

      <div className="cs-play-layout">
        <section className="cs-palette-panel" aria-labelledby="cs-palette-title">
          <div className="cs-panel-head">
            <div>
              <span className="cs-kicker">Палитра</span>
              <h2 id="cs-palette-title">Сервисы города</h2>
            </div>
            <span className="cs-panel-note">перетащи или выбери</span>
          </div>
          <div className="cs-palette-list">
            {level.palette.map((entry) => {
              const used = build.buildings.filter(
                (building) => building.kind === entry.kind,
              ).length
              const remaining = entry.limit - used
              return (
                <PaletteCard
                  key={entry.kind}
                  kind={entry.kind}
                  remaining={remaining}
                  selected={selectedKind === entry.kind}
                  disabled={!canEdit || remaining <= 0}
                  onPointerDown={(event) => handlePaletteDown(event, entry.kind)}
                  onPointerMove={handlePaletteMove}
                  onPointerUp={handlePaletteUp}
                  onPointerCancel={() => {
                    dragRef.current = null
                    setDrag(null)
                    setHoverDistrict(null)
                  }}
                  onClick={() => handlePaletteClick(entry.kind)}
                />
              )
            })}
            {level.features.includes('links') && (
              <button
                type="button"
                className={`cs-palette-card cs-palette-link${linkMode ? ' is-selected' : ''}`}
                disabled={!canEdit}
                aria-pressed={linkMode}
                onClick={selectLinkTool}
              >
                <span className="cs-palette-icon">
                  <LinkIcon size={20} />
                </span>
                <span className="cs-palette-copy">
                  <b>Магистраль</b>
                  <small>Связь между двумя районами</small>
                </span>
                <span className="cs-palette-meta">
                  <b>{CS_LINK_COST}</b>
                  <small>за линию</small>
                </span>
              </button>
            )}
          </div>
          <p className="cs-palette-hint">
            {linkMode
              ? linkStart
                ? `Первый район: ${districtName(linkStart)}. Нажми второй.`
                : 'Нажми первый район, затем второй.'
              : selectedKind
                ? `Кликни район, чтобы поставить «${CS_BUILDING_SPECS[selectedKind].label}».`
                : 'Максимум 3 узла в районе. Магистрали расширяют зону обслуживания.'}
          </p>
          <KeyboardPanel
            level={level}
            build={build}
            canEdit={canEdit}
            onPlace={placeBuilding}
            onLink={(a, b) => {
              addLink(a, b)
            }}
          />
        </section>

        <section className="cs-map-panel" aria-labelledby="cs-map-title">
          <div className="cs-map-toolbar">
            <div>
              <span className="cs-kicker">Рябиновск · карта</span>
              <h2 id="cs-map-title">Районы и сеть</h2>
            </div>
            <div className="cs-map-tools">
              <span className="cs-pan-hint" aria-hidden="true">сдвинь карту →</span>
              <span className="cs-map-legend">
                <i className="is-node" /> узел <i className="is-link" /> магистраль
              </span>
              <div className="cs-zoom" role="group" aria-label="Масштаб карты">
                <button
                  type="button"
                  aria-label="Уменьшить карту"
                  onClick={() => setZoom((value) => Math.max(MIN_ZOOM, Number((value - 0.1).toFixed(1))))}
                  disabled={zoom <= MIN_ZOOM}
                >
                  −
                </button>
                <span aria-live="polite">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  aria-label="Увеличить карту"
                  onClick={() => setZoom((value) => Math.min(MAX_ZOOM, Number((value + 0.1).toFixed(1))))}
                  disabled={zoom >= MAX_ZOOM}
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div
            className="cs-map-viewport"
            role="region"
            aria-label="Карта районов Рябиновска. Прокручивается по горизонтали."
            tabIndex={0}
          >
            <div
              className="cs-board-wrap"
              style={{ minWidth: `${Math.round(820 * zoom)}px` }}
            >
              <MapBoard
                level={level}
                build={build}
                phase={phase}
                selectedKind={selectedKind}
                linkMode={linkMode}
                linkStart={linkStart}
                linkDragStart={linkDragStart}
                hoverDistrict={hoverDistrict}
                selectedBuildingId={selectedBuildingId}
                selectedLinkId={selectedLinkId}
                simulation={simulation}
                playTick={playTick}
                preview={preview}
                reducedMotion={reducedMotion}
                mascotText={mascotText}
                onDistrictClick={handleDistrictClick}
                onDistrictPointerDown={handleDistrictPointerDown}
                onDistrictPointerUp={handleDistrictPointerUp}
                onSelectBuilding={(id) => {
                  if (!canEdit) return
                  setSelectedBuildingId(id)
                  setSelectedLinkId(null)
                  setSelectedKind(null)
                  setLinkMode(false)
                  setLinkStart(null)
                  setFocusedDistrict(null)
                  setMessage('Настрой узел справа или снизу.')
                }}
                onSelectLink={(id) => {
                  if (!canEdit) return
                  setSelectedLinkId(id)
                  setSelectedBuildingId(null)
                  setSelectedKind(null)
                  setLinkMode(false)
                  setLinkStart(null)
                  setFocusedDistrict(null)
                  setMessage('Магистраль выбрана.')
                }}
              />
            </div>
          </div>

          <div className="cs-map-footer">
            <p>
              <span className={`cs-live-dot${phase === 'running' ? ' is-live' : ''}`} />
              {phase === 'running'
                ? currentTick?.event ?? 'Заявки идут по магистралям'
                : phase === 'result'
                  ? simulation?.diagnostic
                  : preview.districtMissing.size > 0
                    ? `${preview.districtMissing.size} ${plural(preview.districtMissing.size, ['район', 'района', 'районов'])} без узла`
                    : 'Все заявки видят узел'}
            </p>
            <span className="cs-map-demand">{formatNumber(demandTotal(level))} заявок за день</span>
          </div>

          {phase === 'running' && currentTick?.event && (
            <div className="cs-event-banner" role="status" aria-live="polite">
              <span>Событие</span>
              <b>{currentTick.event}</b>
            </div>
          )}

          <div className="cs-runbar">
            <div className="cs-run-copy">
              <span className={`cs-run-status${phase === 'running' ? ' is-live' : ''}`}>
                {statusText}
              </span>
              <span className="cs-run-sub">
                {phase === 'build'
                  ? `Смета: ${buildCost} / ${budget} кредитов · прогноз дня ${forecast}`
                  : phase === 'running'
                    ? `Пик очереди: ${Math.round(currentTick?.queue ?? 0)}`
                    : `Итог: ${result?.served ? formatNumber(result.served) : 0} из ${formatNumber(result?.demand ?? 0)} заявок`}
              </span>
            </div>
            <div className="cs-run-actions">
              {phase === 'build' && (
                <>
                  <button type="button" className="cs-quiet-button" onClick={resetBuild}>
                    Сброс
                  </button>
                  <button
                    type="button"
                    className="cs-primary-button cs-run-button"
                    onClick={startDay}
                    disabled={overBudget || validationErrors.length > 0}
                  >
                    Запустить день <span aria-hidden="true">▶</span>
                  </button>
                </>
              )}
              {phase === 'running' && (
                <button type="button" className="cs-secondary-button" onClick={finishDay}>
                  Показать итог
                </button>
              )}
              {phase === 'result' && (
                <button
                  type="button"
                  className="cs-secondary-button"
                  onClick={() =>
                    resultRef.current?.scrollIntoView({
                      behavior: reducedMotion ? 'auto' : 'smooth',
                      block: 'start',
                    })
                  }
                >
                  К итогу
                </button>
              )}
            </div>
          </div>

          {phase === 'result' && result && (
            <section
              className={`cs-result${result.passed ? ' is-pass' : ' is-fail'}`}
              ref={resultRef}
              tabIndex={-1}
              role="region"
              aria-live="polite"
              aria-labelledby="cs-result-title"
            >
              {result.passed && (
                <div className="cs-confetti" aria-hidden="true">
                  {Array.from({ length: 18 }).map((_, index) => (
                    <i key={index} style={{ '--i': index } as CSSProperties} />
                  ))}
                </div>
              )}
              <div className="cs-result-head">
                <div>
                  <span className="cs-kicker">
                    {result.passed ? 'Смена закрыта' : 'День не выдержан'}
                  </span>
                  <h2 id="cs-result-title">
                    {result.passed
                      ? result.stars === 3
                        ? 'Чистый день. Город в строю.'
                        : 'День выдержан, но с запасом можно лучше.'
                      : 'Город просел. Смотри, где именно.'}
                  </h2>
                </div>
                {result.passed ? (
                  <div className="cs-result-score">
                    <Stars value={result.stars} />
                    <strong>{result.score}</strong>
                    <span>/ 100</span>
                  </div>
                ) : (
                  <span className="cs-result-fail-mark" aria-hidden="true">
                    ×
                  </span>
                )}
              </div>

              <div className="cs-result-checks">
                {result.checks.map((check) => (
                  <div
                    key={check.id}
                    className={`cs-result-check${check.pass ? ' is-pass' : ' is-fail'}`}
                  >
                    <span className="cs-result-check-icon" aria-hidden="true">
                      {check.pass ? '✓' : '×'}
                    </span>
                    <span>
                      <b>{check.label}</b>
                      <small>{check.detail}</small>
                    </span>
                    <span className="cs-result-check-target">
                      {check.id === 'coverage' || check.id === 'access' || check.id === 'security'
                        ? `≥ ${formatPercent(check.target)}`
                        : check.id === 'latency'
                          ? `≤ ${check.target} мс`
                          : `≤ ${check.target}`}
                    </span>
                  </div>
                ))}
              </div>

              <p className="cs-result-diagnostic">{result.diagnostic}</p>
              {!result.passed && result.failures.length > 0 && (
                <ul className="cs-result-failures">
                  {result.failures.map((failure) => (
                    <li key={failure}>{failure}</li>
                  ))}
                </ul>
              )}
              <div className="cs-result-copy">
                <div>
                  <span className="cs-kicker">{result.passed ? 'Разбор' : 'Подсказка'}</span>
                  <p>{result.passed ? level.debrief : level.hint}</p>
                </div>
                <div className="cs-result-metrics">
                  <span>
                    <b>{formatPercent(result.coverage)}</b> покрытие
                  </span>
                  <span>
                    <b>{result.latencyMs} мс</b> задержка
                  </span>
                  <span>
                    <b>
                      {result.totalCost}/{result.budget}
                    </b>{' '}
                    кредитов
                  </span>
                </div>
              </div>
              <div className="cs-result-actions">
                {result.passed ? (
                  <>
                    <button type="button" className="cs-primary-button" onClick={onNext}>
                      {level.id === 12 ? 'К карте' : 'Следующая смена'} <ArrowIcon />
                    </button>
                    <button type="button" className="cs-quiet-button" onClick={retryBuild}>
                      Переиграть
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="cs-primary-button" onClick={retryBuild}>
                      Поправить стек
                    </button>
                    <button type="button" className="cs-quiet-button" onClick={onBack}>
                      К карте
                    </button>
                  </>
                )}
              </div>
            </section>
          )}
        </section>

        <aside className="cs-side-panel" aria-label="Цели и настройка">
          <section className="cs-targets-panel" aria-labelledby="cs-targets-title">
            <div className="cs-panel-head">
              <div>
                <span className="cs-kicker">День · 12 часов</span>
                <h2 id="cs-targets-title">Цели смены</h2>
              </div>
              <span className={`cs-day-state${phase === 'running' ? ' is-live' : ''}`}>
                {phase === 'running' ? 'идёт' : phase === 'result' ? 'итог' : 'готов'}
              </span>
            </div>
            <TargetRow
              id="coverage"
              label="Покрытие"
              value={coverageNow === null ? '—' : formatPercent(coverageNow)}
              target={`${formatPercent(level.target.coverage)}`}
              pass={
                coverageNow === null
                  ? null
                  : coverageNow >= level.target.coverage
              }
              detail={checkValue('coverage')?.detail}
            />
            <TargetRow
              id="latency"
              label="Задержка"
              value={latencyNow === null ? '—' : `${Math.round(latencyNow)} мс`}
              target={`≤ ${level.target.latencyMs} мс`}
              pass={latencyNow === null ? null : latencyNow <= level.target.latencyMs}
              detail={checkValue('latency')?.detail}
            />
            {level.target.accessibility !== undefined && (
              <TargetRow
                id="access"
                label="Доступность"
                value={accessNow === null ? '—' : formatPercent(accessNow)}
                target={formatPercent(level.target.accessibility)}
                pass={
                  accessNow === null
                    ? null
                    : accessNow >= (level.target.accessibility ?? 0)
                }
                detail={checkValue('access')?.detail}
              />
            )}
            {level.target.security !== undefined && (
              <TargetRow
                id="security"
                label="Безопасность"
                value={securityNow === null ? '—' : formatPercent(securityNow)}
                target={formatPercent(level.target.security)}
                pass={
                  securityNow === null ? null : securityNow >= (level.target.security ?? 0)
                }
                detail={checkValue('security')?.detail}
              />
            )}
            <TargetRow
              id="budget"
              label="Бюджет"
              value={`${costNow} / ${budget}`}
              target={`${budget}`}
              pass={budgetPass}
              detail={checkValue('budget')?.detail}
            />
            <div
              className={`cs-budget-meter${budgetPass ? '' : ' is-over'}`}
              role="meter"
              aria-label="Бюджет"
              aria-valuemin={0}
              aria-valuemax={budget}
              aria-valuenow={Math.min(Math.round(costNow), budget)}
              aria-valuetext={`${Math.round(costNow)} из ${budget} кредитов`}
            >
              <span
                style={{
                  width: `${Math.min(100, Math.max(0, (costNow / budget) * 100))}%`,
                }}
              />
            </div>
            <div className="cs-budget-legend">
              <span>
                узел + {CS_LINK_COST} магистраль
              </span>
              <span>{forecast > budget ? 'прогноз выше сметы' : `прогноз ${forecast}`}</span>
            </div>
            {level.events.length > 0 && (
              <div className="cs-events-list">
                <span className="cs-kicker">События дня</span>
                {level.events.map((event) => (
                  <span key={`${event.kind}-${event.atTick}`}>
                    {event.atTick}:00 · {event.label}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="cs-inspector-panel" aria-labelledby="cs-inspector-title">
            <div className="cs-panel-head">
              <div>
                <span className="cs-kicker">Инспектор</span>
                <h2 id="cs-inspector-title">
                  {selectedBuilding
                    ? CS_BUILDING_SPECS[selectedBuilding.kind].label
                    : selectedLink
                      ? 'Магистраль'
                      : selectedDistrict
                        ? districtName(selectedDistrict)
                        : 'Выбери объект'}
                </h2>
              </div>
              {selectedBuilding && (
                <span
                  className="cs-kind-dot"
                  style={{
                    background: CS_BUILDING_SPECS[selectedBuilding.kind].color,
                  }}
                />
              )}
            </div>

            {selectedBuilding && (
              <div className="cs-inspector-building">
                <div className="cs-building-title">
                  <span
                    className="cs-building-icon"
                    style={{ '--cs-kind': CS_BUILDING_SPECS[selectedBuilding.kind].color } as CSSProperties}
                  >
                    <ServiceIcon kind={selectedBuilding.kind} size={20} />
                  </span>
                  <div>
                    <b>{CS_BUILDING_SPECS[selectedBuilding.kind].label}</b>
                    <span>
                      {districtName(selectedBuilding.district)} · {buildingCost(selectedBuilding)} кредитов
                    </span>
                  </div>
                </div>
                <p className="cs-inspector-copy">
                  Ёмкость {formatNumber(CS_BUILDING_SPECS[selectedBuilding.kind].capacity)} заявок/день,
                  база {CS_BUILDING_SPECS[selectedBuilding.kind].latencyMs} мс.
                  {selectedBuilding.kind === 'cache'
                    ? ' Забирает половину заявок своего района.'
                    : ' Переключатели меняют поведение узла в течение дня.'}
                </p>
                <div className="cs-toggles">
                  {(
                    [
                      ['boost', 'boost', 'Ёмкость +55%'],
                      ['accessible', 'access', 'Киоск и телефон'],
                      ['reserve', 'reserve', 'Переживает отключение'],
                      ['secure', 'secure', 'Шифрованный контур'],
                    ] as const
                  ).map(([key, feature, hint]) => {
                    if (!level.features.includes(feature)) return null
                    const active = selectedBuilding[key]
                    return (
                      <button
                        type="button"
                        key={key}
                        className={`cs-toggle${active ? ' is-on' : ''}`}
                        aria-pressed={active}
                        onClick={() => toggleBuilding(selectedBuilding.id, key)}
                        disabled={!canEdit}
                      >
                        <span>
                          <b>{CS_TOGGLE_LABELS[key]}</b>
                          <small>{hint}</small>
                        </span>
                        <span className="cs-toggle-cost">
                          {active ? 'выкл.' : `+${CS_TOGGLE_COSTS[key]}`}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <button
                  type="button"
                  className="cs-danger-button"
                  onClick={() => removeBuilding(selectedBuilding.id)}
                  disabled={!canEdit}
                >
                  Убрать узел · вернуть {buildingCost(selectedBuilding)}
                </button>
              </div>
            )}

            {selectedLink && (
              <div className="cs-inspector-link">
                <p className="cs-inspector-copy">
                  «{districtName(selectedLink.a)} — {districtName(selectedLink.b)}» расширяет
                  зону любого узла в этих районах. Каждая передача добавляет 26 мс за хоп.
                </p>
                <button
                  type="button"
                  className="cs-danger-button"
                  onClick={() => removeLink(selectedLink.id)}
                  disabled={!canEdit}
                >
                  Убрать магистраль · вернуть {CS_LINK_COST}
                </button>
              </div>
            )}

            {!selectedBuilding && !selectedLink && selectedDistrict && (
              <div className="cs-inspector-district">
                <p className="cs-inspector-copy">{CITY_DISTRICTS.find((d) => d.id === selectedDistrict)?.note}.</p>
                <div className="cs-district-demand-list">
                  {demandByDistrict(level, selectedDistrict).length === 0 && (
                    <span className="cs-empty-copy">Сегодня заявок нет.</span>
                  )}
                  {demandByDistrict(level, selectedDistrict).map((entry) => (
                    <span key={entry.service}>
                      <i style={{ background: CS_BUILDING_SPECS[entry.service].color }} />
                      {serviceLabel(entry.service)}
                      <b>{formatNumber(entry.amount)}</b>
                    </span>
                  ))}
                </div>
                <div className="cs-district-facts">
                  <span>
                    узлов: {build.buildings.filter((b) => b.district === selectedDistrict).length}
                  </span>
                  <span>
                    магистралей:{' '}
                    {build.links.filter(
                      (link) => link.a === selectedDistrict || link.b === selectedDistrict,
                    ).length}
                  </span>
                </div>
                {level.features.includes('links') && (
                  <button
                    type="button"
                    className="cs-secondary-button"
                    onClick={() => {
                      setLinkMode(true)
                      setLinkStart(selectedDistrict)
                      setSelectedBuildingId(null)
                      setSelectedLinkId(null)
                      setFocusedDistrict(null)
                      setMessage(
                        `Магистраль от «${districtName(selectedDistrict)}»: выбери второй район.`,
                      )
                    }}
                    disabled={!canEdit}
                  >
                    Проложить магистраль отсюда
                  </button>
                )}
              </div>
            )}

            {!selectedBuilding && !selectedLink && !selectedDistrict && (
              <div className="cs-inspector-empty">
                <span className="cs-inspector-ghost" aria-hidden="true">
                  ◈
                </span>
                <p>
                  Кликни узел на карте, чтобы включить усиление, доступность или
                  резерв. Кликни район, чтобы увидеть спрос.
                </p>
              </div>
            )}

            {build.links.length > 0 && (
              <div className="cs-link-list">
                <span className="cs-kicker">
                  Магистрали · {build.links.length}
                </span>
                <div>
                  {build.links.map((link) => (
                    <button
                      type="button"
                      key={link.id}
                      className={selectedLinkId === link.id ? 'is-selected' : ''}
                      aria-pressed={selectedLinkId === link.id}
                      onClick={() => {
                        setSelectedLinkId(link.id)
                        setSelectedBuildingId(null)
                        setSelectedKind(null)
                        setLinkMode(false)
                        setLinkStart(null)
                        setFocusedDistrict(null)
                      }}
                    >
                      <LinkIcon size={13} />
                      {districtName(link.a)} — {districtName(link.b)}
                      <span aria-hidden="true">×</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </aside>
      </div>
    </main>
  )
}

export default function GameApp() {
  const [route, setRoute] = useState<CivicRoute>(() => readCivicRoute())
  const [progress, setProgress] = useState<CivicProgress>(() => loadCivicProgress())
  const [candidate, setCandidate] = useState<CivicProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onHash = () => setRoute(readCivicRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveCivicProgress(progress)
  }, [progress])

  const activeLevel =
    route.name === 'play'
      ? civicLevels.find((level) => level.id === route.levelId)
      : undefined
  const canPlay = activeLevel ? isCivicLevelUnlocked(progress, activeLevel.id) : false

  const play = useCallback((levelId: number) => {
    window.location.hash = `#/games/civic-stack/play/${levelId}`
  }, [])

  const backToMap = useCallback(() => {
    window.location.hash = '#/games/civic-stack'
  }, [])

  const nextLevel = useCallback(() => {
    if (!activeLevel) return
    if (activeLevel.id >= CIVIC_TOTAL_LEVELS) {
      backToMap()
      return
    }
    play(activeLevel.id + 1)
  }, [activeLevel, backToMap, play])

  const recordResult = useCallback((levelId: number, outcome: CivicRunOutcome) => {
    setProgress((current) => recordCivicRun(current, levelId, outcome))
  }, [])

  const onImportClick = useCallback(() => {
    fileRef.current?.click()
  }, [])

  const exportProgress = useCallback(() => {
    const blob = new Blob([serializeCivicProgress(progress)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-civic-stack-progress.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }, [progress])

  async function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) {
      setCandidate(null)
      setImportError('Файл больше 1 МБ. Экспортируй прогресс заново из Civic Stack.')
      return
    }
    try {
      const text = await file.text()
      setCandidate(parseCivicProgress(text))
      setImportError('')
    } catch (error) {
      setCandidate(null)
      setImportError(
        error instanceof Error ? error.message : 'Не удалось прочитать файл.',
      )
    }
  }

  function resetProgress() {
    if (window.confirm('Сбросить прогресс Civic Stack? Звёзды и смены будут потеряны.')) {
      setProgress(resetCivicProgress())
    }
  }

  return (
    <div className="cs-app">
      <CivicTopbar onImport={onImportClick} onExport={exportProgress} />
      <div role="form" aria-label="Импорт прогресса Civic Stack">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="visually-hidden"
          onChange={onImportFile}
          aria-label="Импорт прогресса Civic Stack"
          tabIndex={-1}
        />
      </div>
      {activeLevel && canPlay ? (
        <LevelScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={backToMap}
          onNext={nextLevel}
          onResult={recordResult}
        />
      ) : (
        <Hub
          progress={progress}
          onPlay={play}
          onImport={onImportClick}
          onExport={exportProgress}
          onReset={resetProgress}
        />
      )}
      {(candidate || importError) && (
        <ImportDialog
          candidate={candidate}
          error={importError}
          onMerge={() => {
            if (!candidate) return
            setProgress((current) => mergeCivicProgress(current, candidate))
            setCandidate(null)
            setImportError('')
          }}
          onReplace={() => {
            if (!candidate) return
            setProgress(candidate)
            setCandidate(null)
            setImportError('')
          }}
          onClose={() => {
            setCandidate(null)
            setImportError('')
          }}
        />
      )}
    </div>
  )
}

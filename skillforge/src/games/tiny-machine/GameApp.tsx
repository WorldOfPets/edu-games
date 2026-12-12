import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  DragEvent,
  KeyboardEvent,
} from 'react'
import type {
  BlockTarget,
  BlockType,
  ConditionKind,
  GameLevel,
  ProgramBlock,
  RunFrame,
  RunResult,
  TinyProgress,
  TurnDirection,
} from './types'
import {
  TINY_TOTAL_LEVELS,
  getTinyChapterLevels,
  getTinyLevel,
  tinyChapters,
  tinyLevels,
} from './levels'
import {
  blockLabel,
  countBlocks,
  createBlock,
  describeBlock,
  describeCondition,
  findBlock,
  initialFrame,
  insertBlock,
  MAX_REPEAT,
  moveBlockTo,
  removeBlock,
  reorderBlock,
  runProgram,
  updateBlock,
} from './engine'
import {
  TINY_ACHIEVEMENTS,
  getTinyChapterCompleted,
  getTinyChapterStars,
  getTinyCompletedCount,
  getTinyGame,
  getTinyLevelProgress,
  getTinyNextLevel,
  getTinyTotalStars,
  isTinyLevelUnlocked,
  loadTinyProgress,
  mergeTinyProgress,
  parseTinyProgress,
  recordTinyRun,
  saveTinyProgress,
  serializeTinyProgress,
} from './progress'
import type { TinyRunRecord } from './progress'
import './styles.css'

type TinyRoute = { name: 'map' } | { name: 'play'; levelId: number }
type Phase = 'build' | 'running' | 'done'

type ParamPatch = {
  direction?: TurnDirection
  count?: number
  condition?: ConditionKind
  slot?: number
  value?: number
  amount?: number
}

type ProgramUpdater = (current: ProgramBlock[]) => ProgramBlock[]

type DragPayload =
  | { kind: 'palette'; type: BlockType }
  | { kind: 'block'; id: string }

function readRoute(): TinyRoute {
  const hash = window.location.hash.replace(/^#/, '').replace(/\/+$/, '')
  const match = hash.match(/^\/games\/tiny-machine\/play\/(\d+)$/)
  if (match) {
    const levelId = Number(match[1])
    if (levelId >= 1 && levelId <= TINY_TOTAL_LEVELS) return { name: 'play', levelId }
  }
  return { name: 'map' }
}

function playHash(levelId: number): string {
  return `#/games/tiny-machine/play/${levelId}`
}

function plural(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function ticksWord(count: number): string {
  return plural(count, ['такт', 'такта', 'тактов'])
}

const DIR_ROTATION = [0, 90, 180, 270]
const DIR_NAMES = ['восток', 'юг', 'запад', 'север']

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg className={filled ? 'tm-star is-filled' : 'tm-star'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.87l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 3.5z" />
    </svg>
  )
}

function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="tm-stars" role="img" aria-label={label ?? `${value} из 3 звёзд`}>
      {[1, 2, 3].map((index) => (
        <StarIcon key={index} filled={index <= value} />
      ))}
    </span>
  )
}

function ArrowIcon({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? 'tm-arrow is-back' : 'tm-arrow'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className="tm-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg className="tm-play-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5.5l11 6.5-11 6.5z" />
    </svg>
  )
}

function RobotMascot({ happy = false }: { happy?: boolean }) {
  return (
    <svg
      className={happy ? 'tm-mascot is-happy' : 'tm-mascot'}
      viewBox="0 0 140 140"
      aria-hidden="true"
    >
      <ellipse className="tm-mascot-shadow" cx="70" cy="124" rx="42" ry="9" />
      <path className="tm-mascot-antenna" d="M70 38V21" />
      <circle className="tm-mascot-bulb" cx="70" cy="16" r="7" />
      <rect className="tm-mascot-arm" x="12" y="72" width="18" height="13" rx="6" />
      <rect className="tm-mascot-arm" x="110" y="72" width="18" height="13" rx="6" />
      <rect className="tm-mascot-wheel" x="38" y="104" width="18" height="18" rx="6" />
      <rect className="tm-mascot-wheel" x="84" y="104" width="18" height="18" rx="6" />
      <rect className="tm-mascot-body" x="26" y="38" width="88" height="72" rx="26" />
      <rect className="tm-mascot-face" x="40" y="54" width="60" height="36" rx="15" />
      <circle className="tm-mascot-eye" cx="58" cy="70" r="4.5" />
      <circle className="tm-mascot-eye" cx="82" cy="70" r="4.5" />
      <path className="tm-mascot-mouth" d={happy ? 'M60 80c5 5 15 5 20 0' : 'M61 80h18'} />
      <circle className="tm-mascot-light" cx="70" cy="96" r="4" />
      <path className="tm-mascot-chest" d="M52 98h36" />
    </svg>
  )
}

function RobotUnit({ tone, carrying }: { tone: 'a' | 'b'; carrying: boolean }) {
  return (
    <svg className={`tm-robot-svg is-${tone}`} viewBox="0 0 64 64" aria-hidden="true">
      <ellipse className="tm-unit-shadow" cx="32" cy="37" rx="23" ry="19" />
      <rect className="tm-unit-tread" x="8" y="18" width="8" height="30" rx="4" />
      <rect className="tm-unit-tread" x="48" y="18" width="8" height="30" rx="4" />
      <circle className="tm-unit-body" cx="32" cy="32" r="22" />
      <rect className="tm-unit-bumper" x="43" y="19" width="14" height="26" rx="7" />
      <rect className="tm-unit-visor" x="27" y="23" width="26" height="18" rx="8" />
      <circle className="tm-unit-eye" cx="40" cy="31" r="2.8" />
      <circle className="tm-unit-eye" cx="47" cy="31" r="2.8" />
      <circle className="tm-unit-antenna" cx="19" cy="13" r="3.4" />
      <path className="tm-unit-antenna-stem" d="M21 17l7 8" />
      <circle className="tm-unit-bolt" cx="22" cy="34" r="2" />
      <path className="tm-unit-line" d="M18 42h11" />
      {carrying && (
        <g className="tm-unit-parcel">
          <rect x="45" y="36" width="16" height="15" rx="2" />
          <path d="M53 36v15M45 43h16" />
        </g>
      )}
    </svg>
  )
}

function cellPosition(x: number, y: number, width: number, height: number): CSSProperties {
  return {
    left: `${((x + 0.5) / width) * 100}%`,
    top: `${((y + 0.5) / height) * 100}%`,
    width: `calc(100% / ${width})`,
    height: `calc(100% / ${height})`,
  }
}

function worldDescription(level: GameLevel, frame: RunFrame): string {
  const parts = frame.robots.map(
    (robot) =>
      `Робот ${robot.id} на клетке ${robot.x + 1}, ${robot.y + 1}, смотрит на ${DIR_NAMES[robot.dir]}${robot.carrying ? ', несёт посылку' : ''}`,
  )
  if (frame.docks.length > 0) {
    const filled = frame.docks.filter((dock) => dock.filled).length
    parts.push(`Доки заполнены: ${filled} из ${frame.docks.length}`)
  }
  if (frame.doors.length > 0) {
    parts.push(
      frame.doors
        .map((door) => `дверь ${door.label} ${door.open ? 'открыта' : 'закрыта'}`)
        .join(', '),
    )
  }
  parts.push(`Память: A ${frame.memory[0]}, B ${frame.memory[1]}`)
  parts.push(
    level.world.goal === 'docks'
      ? 'Цель: заполнить все доки'
      : `Цель: поставить ${frame.robots.length > 1 ? 'роботов' : 'робота'} на плиты`,
  )
  return parts.join('. ')
}

function World({
  level,
  frame,
  phase,
}: {
  level: GameLevel
  frame: RunFrame
  phase: Phase
}) {
  const rows = level.world.rows
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0)
  const height = rows.length
  const dockMap = new Map(frame.docks.map((dock) => [`${dock.x},${dock.y}`, dock]))
  const plateMap = new Map(frame.plates.map((plate) => [`${plate.x},${plate.y}`, plate]))
  const bumpRobots = new Set(
    frame.events.filter((event) => event.kind === 'bump').map((event) => event.robotIndex),
  )

  const tiles: Array<{ x: number; y: number; char: string }> = []
  for (let y = 0; y < height; y += 1) {
    const row = rows[y] ?? ''
    for (let x = 0; x < width; x += 1) {
      tiles.push({ x, y, char: row[x] ?? '#' })
    }
  }

  return (
    <div
      className="tm-world"
      style={{
        aspectRatio: `${width} / ${height}`,
        maxWidth: `calc(50vh * ${(width / height).toFixed(3)})`,
      }}
      role="group"
      aria-label={`Склад «${level.title}»`}
    >
      <div className="tm-grid" style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))` }}>
        {tiles.map(({ x, y, char }) => {
          if (char === '#') {
            return <div key={`${x}-${y}`} className="tm-tile tm-wall" />
          }
          if (char === 'D') {
            const dock = dockMap.get(`${x},${y}`)
            return (
              <div
                key={`${x}-${y}`}
                className={`tm-tile tm-floor${(x + y) % 2 === 0 ? ' is-alt' : ''} tm-dock${dock?.filled ? ' is-filled' : ''}`}
              />
            )
          }
          if (char === 'o') {
            return (
              <div
                key={`${x}-${y}`}
                className={`tm-tile tm-floor${(x + y) % 2 === 0 ? ' is-alt' : ''} tm-pad`}
              />
            )
          }
          if (char === 'p') {
            const plate = plateMap.get(`${x},${y}`)
            return (
              <div
                key={`${x}-${y}`}
                className={`tm-tile tm-floor${(x + y) % 2 === 0 ? ' is-alt' : ''} tm-plate${plate?.pressed ? ' is-pressed' : ''}`}
              />
            )
          }
          return (
            <div
              key={`${x}-${y}`}
              className={`tm-tile tm-floor${(x + y) % 2 === 0 ? ' is-alt' : ''}`}
            />
          )
        })}
      </div>

      <div className="tm-layer" aria-hidden="true">
        {frame.doors.map((door) => (
          <div
            key={door.id}
            className={`tm-cell tm-door${door.open ? ' is-open' : ''}`}
            style={cellPosition(door.x, door.y, width, height)}
          >
            <div className="tm-door-shutter">
              <i />
              <i />
              <i />
            </div>
            <span className="tm-door-tag">
              {door.kind === 'memory' ? `код ${door.label}` : door.kind === 'plate' ? 'плита' : door.label}
            </span>
          </div>
        ))}

        {frame.crates.map((crate) => (
          <div
            key={crate.id}
            className="tm-cell tm-crate"
            style={cellPosition(crate.x, crate.y, width, height)}
          >
            <span className="tm-crate-box">
              <i />
              <i />
            </span>
          </div>
        ))}

        {frame.parcels.map((parcel) => (
          <div
            key={parcel.id}
            className="tm-cell tm-parcel"
            style={cellPosition(parcel.x, parcel.y, width, height)}
          >
            <span className="tm-parcel-box">
              <i />
            </span>
          </div>
        ))}

        {frame.robots.map((robot, index) => (
          <span
            key={`tile-${robot.id}`}
            className={`tm-cell tm-active-tile tm-active-tile-${index === 0 ? 'a' : 'b'}`}
            style={cellPosition(robot.x, robot.y, width, height)}
          />
        ))}

        {frame.robots.map((robot, index) => (
          <div
            key={robot.id}
            className={`tm-cell tm-robot tm-robot-${robot.id.toLowerCase()}${bumpRobots.has(index) ? ' is-bump' : ''}${phase === 'running' ? ' is-live' : ''}`}
            style={
              {
                ...cellPosition(robot.x, robot.y, width, height),
                '--dir': `${DIR_ROTATION[robot.dir]}deg`,
              } as CSSProperties
            }
          >
            <span className="tm-robot-halo" />
            <span className="tm-robot-turn">
              <RobotUnit tone={index === 0 ? 'a' : 'b'} carrying={Boolean(robot.carrying)} />
            </span>
            {frame.robots.length > 1 && <span className="tm-robot-tag">{robot.id}</span>}
          </div>
        ))}
      </div>

      <p className="visually-hidden">{worldDescription(level, frame)}</p>
    </div>
  )
}

function blockParam(block: ProgramBlock): string {
  switch (block.type) {
    case 'move':
      return 'вперёд'
    case 'turn':
      return block.direction === 'right' ? 'направо →' : '← налево'
    case 'pick':
      return 'груз'
    case 'drop':
      return 'на док'
    case 'wait':
      return '1 такт'
    case 'repeat':
      return `${block.count}×`
    case 'if':
      return `если ${describeCondition(block.condition, block.slot, block.value)}`
    case 'set':
      return `${block.slot === 0 ? 'A' : 'B'} = ${block.value}`
    case 'add':
      return `${block.slot === 0 ? 'A' : 'B'} + ${block.amount}`
  }
}

function targetLabel(program: ProgramBlock[], target: BlockTarget): string {
  if (target === 'root') return 'корень программы'
  const parts = target.split(':')
  const block = findBlock(program, parts[0] ?? '')
  if (!block) return 'корень программы'
  const label = blockLabel(block.type)
  if (parts[1] === 'else') return `ветка «иначе» блока «${label}»`
  if (parts[1] === 'then') return `ветка «то» блока «${label}»`
  return `тело «${label}»`
}

function applyPatch(block: ProgramBlock, patch: ParamPatch): ProgramBlock {
  switch (block.type) {
    case 'turn':
      return { ...block, direction: patch.direction ?? block.direction }
    case 'repeat':
      return { ...block, count: patch.count ?? block.count }
    case 'if':
      return {
        ...block,
        condition: patch.condition ?? block.condition,
        slot: patch.slot ?? block.slot,
        value: patch.value ?? block.value,
      }
    case 'set':
      return { ...block, slot: patch.slot ?? block.slot, value: patch.value ?? block.value }
    case 'add':
      return { ...block, slot: patch.slot ?? block.slot, amount: patch.amount ?? block.amount }
    default:
      return block
  }
}

type EditorHandlers = {
  disabled: boolean
  selectedId: string | null
  activeTarget: BlockTarget
  activeBlockMap: Record<string, number[]>
  failedBlockId: string | null
  dragOver: string | null
  onSelect: (id: string) => void
  onTarget: (target: BlockTarget) => void
  onProgram: (updater: ProgramUpdater) => void
  onDrop: (target: BlockTarget, beforeId?: string) => void
  onDragStartBlock: (event: DragEvent<HTMLElement>, id: string) => void
  onDragEnd: () => void
  setDragOver: (value: string | null) => void
  onRemove: (id: string) => void
}

function ListDropZone({
  target,
  editor,
  empty,
  nested,
}: {
  target: BlockTarget
  editor: EditorHandlers
  empty: boolean
  nested: boolean
}) {
  const isActive = editor.activeTarget === target
  const isOver = editor.dragOver === `list:${target}`
  return (
    <button
      type="button"
      className={`tm-drop${isActive ? ' is-target' : ''}${isOver ? ' is-over' : ''}${nested ? ' is-nested' : ''}`}
      onClick={() => editor.onTarget(target)}
      onDragOver={(event) => {
        event.preventDefault()
        event.stopPropagation()
        editor.setDragOver(`list:${target}`)
      }}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
        editor.onDrop(target)
      }}
      disabled={editor.disabled}
      aria-label={empty ? 'Добавить первый блок сюда' : 'Добавить блок в конец'}
    >
      <span aria-hidden="true">＋</span>
      {empty ? (nested ? 'блок' : 'перетащи блок сюда или нажми') : 'блок'}
    </button>
  )
}

function BlockList({
  blocks,
  target,
  depth,
  editor,
}: {
  blocks: ProgramBlock[]
  target: BlockTarget
  depth: number
  editor: EditorHandlers
}) {
  return (
    <div
      className={depth === 0 ? 'tm-block-list is-root' : 'tm-block-list is-nested'}
      role="group"
      aria-label={depth === 0 ? 'Блоки программы' : 'Вложенные блоки'}
    >
      {blocks.map((block, index) => (
        <div
          key={block.id}
          className={
            block.type === 'repeat' || block.type === 'if'
              ? 'tm-block-item is-container'
              : 'tm-block-item'
          }
        >
          <BlockCard block={block} target={target} index={index} depth={depth} editor={editor} />
        </div>
      ))}
      <ListDropZone target={target} editor={editor} empty={blocks.length === 0} nested={depth > 0} />
    </div>
  )
}

function BlockCard({
  block,
  target,
  index,
  depth,
  editor,
}: {
  block: ProgramBlock
  target: BlockTarget
  index: number
  depth: number
  editor: EditorHandlers
}) {
  const isSelected = editor.selectedId === block.id
  const isFailed = editor.failedBlockId === block.id
  const isOver = editor.dragOver === `block:${block.id}`
  const runners = editor.activeBlockMap[block.id] ?? []
  const isContainer = block.type === 'repeat' || block.type === 'if'

  return (
    <div
      className={`tm-block-card tm-type-${block.type}${isSelected ? ' is-selected' : ''}${isFailed ? ' is-failed' : ''}${isOver ? ' is-over' : ''}${runners.length > 0 ? ' is-active' : ''}`}
      draggable={!editor.disabled}
      onDragStart={(event) => {
        event.stopPropagation()
        editor.onDragStartBlock(event, block.id)
      }}
      onDragEnd={editor.onDragEnd}
      onDragOver={(event) => {
        event.preventDefault()
        event.stopPropagation()
        editor.setDragOver(`block:${block.id}`)
      }}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
        editor.onDrop(target, block.id)
      }}
    >
      <div className="tm-block-head">
        <span className="tm-grip" aria-hidden="true">
          ⠿
        </span>
        <span className="tm-block-index" aria-hidden="true">
          {pad(index + 1)}
        </span>
        <button
          type="button"
          className="tm-block-main"
          onClick={() => editor.onSelect(block.id)}
          onKeyDown={(event) => handleBlockKeys(event, block.id, editor)}
          aria-pressed={isSelected}
          aria-label={`${describeBlock(block)}${runners.length > 0 ? ', выполняется' : ''}. Нажми, чтобы настроить.`}
          disabled={editor.disabled}
        >
          <span className="tm-block-label">{blockLabel(block.type)}</span>
          <span className="tm-block-param">{blockParam(block)}</span>
        </button>
        {runners.length > 0 && (
          <span className="tm-block-runners" aria-hidden="true">
            {runners.map((runner) => (
              <i key={runner} className={`tm-runner tm-runner-${runner}`}>
                {runner === 0 ? 'A' : 'B'}
              </i>
            ))}
          </span>
        )}
        {isFailed && (
          <span className="tm-block-bang" aria-hidden="true">
            !
          </span>
        )}
      </div>

      {block.type === 'repeat' && (
        <div className="tm-block-body">
          <span className="tm-branch-label">тело · {block.count}×</span>
          <BlockList
            blocks={block.body}
            target={`${block.id}:body`}
            depth={depth + 1}
            editor={editor}
          />
        </div>
      )}

      {block.type === 'if' && (
        <div className="tm-block-body">
          <span className="tm-branch-label">то</span>
          <BlockList
            blocks={block.body}
            target={`${block.id}:then`}
            depth={depth + 1}
            editor={editor}
          />
          <span className="tm-branch-label is-else">иначе</span>
          <BlockList
            blocks={block.elseBody}
            target={`${block.id}:else`}
            depth={depth + 1}
            editor={editor}
          />
        </div>
      )}

      {isContainer && (
        <span className="tm-block-foot">
          <span>вложенный список</span>
          <span aria-hidden="true">↳</span>
        </span>
      )}
    </div>
  )
}

function handleBlockKeys(
  event: KeyboardEvent<HTMLButtonElement>,
  id: string,
  editor: EditorHandlers,
): void {
  if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault()
    editor.onProgram((current) =>
      reorderBlock(current, id, event.key === 'ArrowUp' ? 'up' : 'down'),
    )
    return
  }
  if (event.key === 'Delete') {
    event.preventDefault()
    editor.onRemove(id)
  }
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <div className="tm-stepper">
      <span className="tm-param-label">{label}</span>
      <div className="tm-stepper-controls">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Уменьшить: ${label}`}
        >
          −
        </button>
        <output aria-live="polite">{value}</output>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`Увеличить: ${label}`}
        >
          ＋
        </button>
      </div>
    </div>
  )
}

function SlotToggle({ value, onChange }: { value: number; onChange: (slot: number) => void }) {
  return (
    <div className="tm-param-block">
      <span className="tm-param-label">Ячейка памяти</span>
      <div className="tm-segmented" role="group" aria-label="Ячейка памяти">
        {[0, 1].map((slot) => (
          <button
            key={slot}
            type="button"
            className={value === slot ? 'is-on' : ''}
            onClick={() => onChange(slot)}
            aria-pressed={value === slot}
          >
            {slot === 0 ? 'A' : 'B'}
          </button>
        ))}
      </div>
    </div>
  )
}

function BlockInspector({
  block,
  onChange,
  onMove,
  onRemove,
  onClose,
}: {
  block: ProgramBlock
  onChange: (patch: ParamPatch) => void
  onMove: (direction: 'up' | 'down') => void
  onRemove: () => void
  onClose: () => void
}) {
  return (
    <section className="tm-inspector" aria-label={`Настройка блока «${blockLabel(block.type)}»`}>
      <header className="tm-inspector-head">
        <div>
          <span className="tm-kicker">Настройка блока</span>
          <h3>{blockLabel(block.type)}</h3>
        </div>
        <button type="button" className="tm-mini-button" onClick={onClose}>
          Готово
        </button>
      </header>

      {block.type === 'turn' && (
        <div className="tm-param-block">
          <span className="tm-param-label">Куда повернуть</span>
          <div className="tm-segmented" role="group" aria-label="Направление поворота">
            <button
              type="button"
              className={block.direction === 'left' ? 'is-on' : ''}
              onClick={() => onChange({ direction: 'left' })}
              aria-pressed={block.direction === 'left'}
            >
              ← Налево
            </button>
            <button
              type="button"
              className={block.direction === 'right' ? 'is-on' : ''}
              onClick={() => onChange({ direction: 'right' })}
              aria-pressed={block.direction === 'right'}
            >
              Направо →
            </button>
          </div>
        </div>
      )}

      {block.type === 'repeat' && (
        <Stepper
          label="Сколько раз"
          value={block.count}
          min={1}
          max={MAX_REPEAT}
          onChange={(count) => onChange({ count })}
        />
      )}

      {block.type === 'if' && (
        <>
          <div className="tm-param-block">
            <span className="tm-param-label">Проверить</span>
            <div className="tm-segmented is-wrap" role="group" aria-label="Условие">
              {[
                { kind: 'wallAhead' as ConditionKind, label: 'Стена' },
                { kind: 'carrying' as ConditionKind, label: 'Несёт груз' },
                { kind: 'memEquals' as ConditionKind, label: 'Память' },
              ].map((option) => (
                <button
                  key={option.kind}
                  type="button"
                  className={block.condition === option.kind ? 'is-on' : ''}
                  onClick={() => onChange({ condition: option.kind })}
                  aria-pressed={block.condition === option.kind}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          {block.condition === 'memEquals' && (
            <>
              <SlotToggle value={block.slot} onChange={(slot) => onChange({ slot })} />
              <Stepper
                label="Значение памяти"
                value={block.value}
                min={0}
                max={9}
                onChange={(value) => onChange({ value })}
              />
            </>
          )}
        </>
      )}

      {(block.type === 'set' || block.type === 'add') && (
        <>
          <SlotToggle value={block.slot} onChange={(slot) => onChange({ slot })} />
          {block.type === 'set' ? (
            <Stepper
              label="Записать значение"
              value={block.value}
              min={0}
              max={9}
              onChange={(value) => onChange({ value })}
            />
          ) : (
            <Stepper
              label="Прибавить"
              value={block.amount}
              min={1}
              max={3}
              onChange={(amount) => onChange({ amount })}
            />
          )}
        </>
      )}

      <p className="tm-inspector-desc">{describeBlock(block)}</p>

      <div className="tm-inspector-actions">
        <button type="button" className="tm-mini-button" onClick={() => onMove('up')}>
          ↑ Выше
        </button>
        <button type="button" className="tm-mini-button" onClick={() => onMove('down')}>
          ↓ Ниже
        </button>
        <button type="button" className="tm-mini-button is-danger" onClick={onRemove}>
          Удалить
        </button>
      </div>
    </section>
  )
}

function ProgramEditor({
  level,
  program,
  disabled,
  activeTarget,
  selectedId,
  activeBlockMap,
  failedBlockId,
  onProgram,
  onTarget,
  onSelect,
}: {
  level: GameLevel
  program: ProgramBlock[]
  disabled: boolean
  activeTarget: BlockTarget
  selectedId: string | null
  activeBlockMap: Record<string, number[]>
  failedBlockId: string | null
  onProgram: (updater: ProgramUpdater) => void
  onTarget: (target: BlockTarget) => void
  onSelect: (id: string | null) => void
}) {
  const [dragOver, setDragOver] = useState<string | null>(null)
  const dragRef = useRef<DragPayload | null>(null)
  const paletteHeadingRef = useRef<HTMLHeadingElement>(null)
  const programScrollRef = useRef<HTMLDivElement>(null)
  const selectedBlock = selectedId ? findBlock(program, selectedId) : null

  useEffect(() => {
    const container = programScrollRef.current
    if (!container) return
    const active = container.querySelector<HTMLElement>('.tm-block-card.is-active')
    if (!active) return
    const containerBox = container.getBoundingClientRect()
    const activeBox = active.getBoundingClientRect()
    if (activeBox.left < containerBox.left + 4 || activeBox.right > containerBox.right - 4) {
      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      container.scrollBy({
        left: activeBox.left - containerBox.left - 12,
        behavior: reduced ? 'auto' : 'smooth',
      })
    }
  }, [activeBlockMap])

  const editor: EditorHandlers = {
    disabled,
    selectedId,
    activeTarget,
    activeBlockMap,
    failedBlockId,
    dragOver,
    onSelect: (id) => onSelect(id),
    onTarget,
    onProgram,
    onDrop: handleDrop,
    onDragStartBlock: startBlockDrag,
    onDragEnd: endDrag,
    setDragOver,
    onRemove: handleRemove,
  }

  function startDrag(event: DragEvent<HTMLElement>, payload: DragPayload) {
    dragRef.current = payload
    event.dataTransfer.effectAllowed = 'copyMove'
    event.dataTransfer.setData(
      'text/plain',
      payload.kind === 'palette' ? `palette:${payload.type}` : `block:${payload.id}`,
    )
  }

  function startBlockDrag(event: DragEvent<HTMLElement>, id: string) {
    startDrag(event, { kind: 'block', id })
  }

  function endDrag() {
    dragRef.current = null
    setDragOver(null)
  }

  function addBlock(type: BlockType, target: BlockTarget, beforeId?: string) {
    const block = createBlock(type)
    onProgram((current) => {
      const next = insertBlock(current, target, block, beforeId)
      if (findBlock(next, block.id)) return next
      return insertBlock(current, 'root', block)
    })
    if (target !== 'root') {
      const containerId = target.split(':')[0] ?? ''
      if (!findBlock(program, containerId)) onTarget('root')
    }
    onSelect(block.id)
    if (block.type === 'repeat') {
      onTarget(`${block.id}:body`)
    } else if (block.type === 'if') {
      onTarget(`${block.id}:then`)
    } else {
      onTarget(target)
    }
  }

  function handleDrop(target: BlockTarget, beforeId?: string) {
    const payload = dragRef.current
    endDrag()
    if (!payload || disabled) return
    if (payload.kind === 'palette') {
      addBlock(payload.type, target, beforeId)
      return
    }
    onProgram((current) => moveBlockTo(current, payload.id, target, beforeId))
    onSelect(payload.id)
    onTarget(target)
  }

  function handleRemove(id: string) {
    const block = findBlock(program, id)
    onProgram((current) => removeBlock(current, id))
    if (selectedId === id) onSelect(null)
    if (block && activeTarget.startsWith(`${block.id}:`)) onTarget('root')
    window.setTimeout(() => paletteHeadingRef.current?.focus(), 0)
  }

  function patchSelected(patch: ParamPatch) {
    if (!selectedBlock) return
    onProgram((current) =>
      updateBlock(current, selectedBlock.id, (block) => applyPatch(block, patch)),
    )
  }

  function moveSelected(direction: 'up' | 'down') {
    if (!selectedBlock) return
    onProgram((current) => reorderBlock(current, selectedBlock.id, direction))
  }

  return (
    <section className="tm-builder" aria-labelledby="tm-builder-title">
      <header className="tm-builder-head">
        <div>
          <span className="tm-kicker">Программа робота</span>
          <h2 id="tm-builder-title">Собери смену</h2>
        </div>
        <div className="tm-builder-meta">
          <span>
            {countBlocks(program)} {plural(countBlocks(program), ['блок', 'блока', 'блоков'])}
          </span>
          <span className="tm-target-chip">→ {targetLabel(program, activeTarget)}</span>
        </div>
      </header>

      <div className="tm-palette-wrap">
        <h3 ref={paletteHeadingRef} tabIndex={-1}>
          Блоки
        </h3>
        <div className="tm-palette" aria-label="Доступные блоки">
          {level.palette.map((type) => {
            const isNew = level.newBlocks.includes(type)
            return (
              <div
                key={type}
                className={`tm-palette-item tm-type-${type}`}
                draggable={!disabled}
                onDragStart={(event) => startDrag(event, { kind: 'palette', type })}
                onDragEnd={endDrag}
              >
                <button
                  type="button"
                  className="tm-palette-button"
                  onClick={() => addBlock(type, activeTarget)}
                  disabled={disabled}
                  aria-label={`Добавить блок «${blockLabel(type)}»`}
                >
                  <span className="tm-palette-icon" aria-hidden="true">
                    {type === 'move' ? '↑' : type === 'turn' ? '↻' : type === 'pick' ? '↓' : type === 'drop' ? '⇣' : type === 'wait' ? '◷' : type === 'repeat' ? '↺' : type === 'if' ? '?' : type === 'set' ? '=' : '+'}
                  </span>
                  <span className="tm-palette-label">{blockLabel(type)}</span>
                  {isNew && <span className="tm-palette-new">новое</span>}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      <div className="tm-program-scroll" ref={programScrollRef}>
        <BlockList blocks={program} target="root" depth={0} editor={editor} />
      </div>

      <p className="tm-editor-hint">
        Нажми блок, чтобы настроить. Блоки можно перетаскивать. Alt + ↑/↓ меняет порядок, Delete
        убирает выбранный блок.
      </p>

      {selectedBlock ? (
        <BlockInspector
          block={selectedBlock}
          onChange={patchSelected}
          onMove={moveSelected}
          onRemove={() => handleRemove(selectedBlock.id)}
          onClose={() => onSelect(null)}
        />
      ) : (
        <div className="tm-inspector is-empty">
          <span className="tm-kicker">Настройка</span>
          <p>Выбери блок в программе — здесь появятся его параметры.</p>
        </div>
      )}

      <div className="tm-builder-foot">
        <button
          type="button"
          className="tm-button tm-button-quiet is-light"
          onClick={() => {
            onProgram(() => [])
            onSelect(null)
            onTarget('root')
            window.setTimeout(() => paletteHeadingRef.current?.focus(), 0)
          }}
          disabled={disabled || program.length === 0}
        >
          Очистить
        </button>
      </div>
    </section>
  )
}

function MapScreen({
  progress,
  onPlay,
}: {
  progress: TinyProgress
  onPlay: (levelId: number) => void
}) {
  const completed = getTinyCompletedCount(progress)
  const stars = getTinyTotalStars(progress)
  const nextLevel = getTinyNextLevel(progress)
  const next = getTinyLevel(nextLevel)
  const totalAttempts = Object.values(getTinyGame(progress).levels).reduce(
    (total, level) => total + level.attempts,
    0,
  )
  const unlockedAchievements = new Set(getTinyGame(progress).achievements)

  return (
    <main className="tm-map">
      <section className="tm-hero">
        <div className="tm-hero-copy">
          <span className="tm-kicker">Склад офисных роботов · 12 смен</span>
          <h1>
            Программируй.
            <br />
            <em>Доставляй.</em>
          </h1>
          <p>
            ТМ-01 ждёт программу. Собери её из блоков, нажми «Запустить» и смотри, как робот идёт
            по складу, толкает ящики и открывает двери.
          </p>
          <div className="tm-hero-actions">
            <button
              type="button"
              className="tm-button tm-button-primary"
              onClick={() => onPlay(next.id)}
            >
              {completed === 0 ? 'Начать смену' : completed === TINY_TOTAL_LEVELS ? 'Переиграть босса' : 'Продолжить'}
              <ArrowIcon />
            </button>
          </div>
          <div className="tm-hero-stats">
            <div>
              <strong>
                {completed}/{TINY_TOTAL_LEVELS}
              </strong>
              <span>смен закрыто</span>
            </div>
            <div>
              <strong>
                {stars}/{TINY_TOTAL_LEVELS * 3}
              </strong>
              <span>звёзд</span>
            </div>
            <div>
              <strong>{totalAttempts}</strong>
              <span>{plural(totalAttempts, ['запуск', 'запуска', 'запусков'])}</span>
            </div>
          </div>
        </div>

        <aside className="tm-hero-card" aria-label="Следующая смена">
          <div className="tm-hero-robot">
            <RobotMascot happy={completed > 0} />
            <span className="tm-hero-robot-tag">ТМ-01 · на складе</span>
          </div>
          <div className="tm-hero-card-copy">
            <span className="tm-kicker">Следующая смена</span>
            <h2>{next.title}</h2>
            <p>{next.brief}</p>
            <div className="tm-hero-card-meta">
              <span>Глава {next.chapter}</span>
              <span>{next.mechanic}</span>
              <span>оптимум {next.par}</span>
            </div>
            <button type="button" className="tm-hero-card-link" onClick={() => onPlay(next.id)}>
              {completed === 0 ? 'Открыть смену' : 'Продолжить'} <ArrowIcon />
            </button>
          </div>
        </aside>
      </section>

      <section className="tm-map-section" aria-label="Карта смен">
        <div className="tm-map-head">
          <span className="tm-kicker">План склада · 3 главы</span>
          <h2>Двенадцать смен на одном складе</h2>
          <p>Каждая смена добавляет одну механику. Три звезды — программа уложилась в оптимум.</p>
        </div>

        {tinyChapters.map((chapter) => {
          const chapterLevels = getTinyChapterLevels(chapter.id)
          const chapterStars = getTinyChapterStars(progress, chapter.id)
          const chapterDone = getTinyChapterCompleted(progress, chapter.id)
          return (
            <article className="tm-chapter" key={chapter.id}>
              <header className="tm-chapter-head">
                <div>
                  <span className="tm-kicker">Глава {chapter.id}</span>
                  <h3>{chapter.title}</h3>
                  <p>{chapter.subtitle}</p>
                </div>
                <div className="tm-chapter-score">
                  <span>
                    {chapterDone}/4 · {chapterStars}/12
                  </span>
                  <Stars
                    value={Math.ceil(chapterStars / 4)}
                    label={`${chapterStars} из 12 звёзд в главе`}
                  />
                </div>
              </header>

              <div className="tm-nodes">
                {chapterLevels.map((level) => {
                  const unlocked = isTinyLevelUnlocked(progress, level.id)
                  const saved = getTinyLevelProgress(progress, level.id)
                  const isCurrent = level.id === next.id && unlocked && saved.status !== 'completed'
                  const classes = [
                    'tm-node',
                    saved.status === 'completed' ? 'is-done' : '',
                    isCurrent ? 'is-current' : '',
                    !unlocked ? 'is-locked' : '',
                    level.id === TINY_TOTAL_LEVELS ? 'is-boss' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={classes}
                      onClick={() => onPlay(level.id)}
                      disabled={!unlocked}
                      aria-label={`Уровень ${level.id}: ${level.title}${unlocked ? '' : ', закрыт'}`}
                    >
                      <span className="tm-node-top">
                        <span className="tm-node-index">{pad(level.id)}</span>
                        <span className="tm-node-state">
                          {saved.status === 'completed'
                            ? 'пройдено'
                            : unlocked
                              ? 'играть'
                              : 'заперто'}
                        </span>
                      </span>
                      <span className="tm-node-title">{level.title}</span>
                      <span className="tm-node-mechanic">{level.mechanic}</span>
                      <span className="tm-node-foot">
                        {unlocked ? <Stars value={saved.stars} /> : <LockIcon />}
                        {saved.bestSteps !== null ? (
                          <span className="tm-node-best">
                            {saved.bestSteps} {ticksWord(saved.bestSteps)}
                          </span>
                        ) : (
                          <span className="tm-node-best">оптимум {level.par}</span>
                        )}
                      </span>
                      {isCurrent && (
                        <span className="tm-node-now">
                          <span className="tm-node-now-robot">
                            <RobotMascot happy />
                          </span>
                          ты здесь
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </article>
          )
        })}
      </section>

      <section className="tm-achievements" aria-label="Жетоны">
        <div className="tm-map-head">
          <span className="tm-kicker">Жетоны смены</span>
          <h2>Что уже закрыто</h2>
        </div>
        <ul>
          {TINY_ACHIEVEMENTS.map((achievement) => {
            const on = unlockedAchievements.has(achievement.id)
            return (
              <li
                key={achievement.id}
                className={on ? 'is-on' : ''}
                aria-label={`${achievement.title}: ${achievement.detail}${on ? ', получен' : ', не получен'}`}
              >
                <span className="tm-achievement-mark" aria-hidden="true">
                  {on ? '★' : '·'}
                </span>
                <span>
                  <b>{achievement.title}</b>
                  <small>{achievement.detail}</small>
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="tm-map-footer">
        <span>Прогресс хранится только в этом браузере.</span>
        <span>skillforge.tiny-machine.v1</span>
      </div>
    </main>
  )
}

function LevelScreen({
  level,
  progress,
  onBack,
  onNext,
  onRun,
}: {
  level: GameLevel
  progress: TinyProgress
  onBack: () => void
  onNext: () => void
  onRun: (levelId: number, record: TinyRunRecord) => void
}) {
  const [program, setProgram] = useState<ProgramBlock[]>([])
  const [phase, setPhase] = useState<Phase>('build')
  const [result, setResult] = useState<RunResult | null>(null)
  const [frameIndex, setFrameIndex] = useState(0)
  const [live, setLive] = useState('')
  const [notice, setNotice] = useState('')
  const [activeTarget, setActiveTarget] = useState<BlockTarget>('root')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const recordedRef = useRef(false)
  const resultRef = useRef<HTMLElement>(null)
  const saved = getTinyLevelProgress(progress, level.id)
  const startFrame = useMemo(() => initialFrame(level), [level])

  const currentFrame =
    phase !== 'build' && result
      ? result.frames[Math.min(frameIndex, result.frames.length - 1)]
      : startFrame

  const activeBlockMap = useMemo(() => {
    const map: Record<string, number[]> = {}
    for (const entry of currentFrame.active) {
      for (const id of entry.path) {
        const list = map[id] ?? []
        if (!list.includes(entry.robotIndex)) list.push(entry.robotIndex)
        map[id] = list
      }
    }
    return map
  }, [currentFrame])

  const failedBlockId = phase === 'done' && result?.status === 'fail' ? result.failureBlockId : null
  const winTitle =
    level.world.goal === 'docks'
      ? 'Груз на месте!'
      : startFrame.robots.length > 1
        ? 'Обе плиты заняты!'
        : 'Плита занята!'
  const lastEventText = currentFrame.events
    .slice(-2)
    .map((event) => event.text)
    .join(' ')

  const logEntries = result
    ? result.frames
        .slice(1, Math.min(frameIndex, result.frames.length - 1) + 1)
        .flatMap((frame) =>
          frame.events.map((event, eventIndex) => ({
            key: `${frame.tick}-${eventIndex}`,
            tick: frame.tick,
            text: event.text,
          })),
        )
    : []

  useEffect(() => {
    if (selectedId && !findBlock(program, selectedId)) setSelectedId(null)
    if (activeTarget !== 'root') {
      const containerId = activeTarget.split(':')[0] ?? ''
      if (!findBlock(program, containerId)) setActiveTarget('root')
    }
  }, [program, selectedId, activeTarget])

  useEffect(() => {
    if (phase !== 'running' || !result) return
    const lastIndex = result.frames.length - 1
    if (frameIndex >= lastIndex) {
      setPhase('done')
      const won = result.status === 'win'
      setLive(
        won
          ? `Смена закрыта за ${result.ticks} ${ticksWord(result.ticks)}. ${result.stars} ${plural(result.stars, ['звезда', 'звезды', 'звёзд'])}.`
          : `Смена остановлена: ${result.reason}`,
      )
      if (!recordedRef.current) {
        recordedRef.current = true
        onRun(level.id, {
          won,
          stars: result.stars,
          score: result.score,
          steps: won ? result.ticks : null,
        })
      }
      window.setTimeout(() => resultRef.current?.focus(), 40)
      return
    }
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const delay = reduced ? 90 : 390
    const timer = window.setTimeout(() => setFrameIndex((current) => current + 1), delay)
    return () => window.clearTimeout(timer)
  }, [phase, result, frameIndex, onRun, level.id])

  function reviseProgram(updater: ProgramUpdater) {
    setProgram(updater)
    if (phase !== 'build') {
      setPhase('build')
      setResult(null)
      setFrameIndex(0)
      setLive('Программа изменена. Запусти смену заново.')
      setNotice('')
    }
  }

  function startRun() {
    if (phase === 'running') return
    if (countBlocks(program) === 0) {
      setNotice('Добавь хотя бы один блок — роботу нечего выполнять.')
      setLive('Программа пуста. Добавь хотя бы один блок.')
      return
    }
    const next = runProgram(level, program)
    recordedRef.current = false
    setResult(next)
    setFrameIndex(0)
    setPhase('running')
    setSelectedId(null)
    setNotice('')
    setLive('Смена началась. Смотри на робота и подсветку блоков.')
  }

  function resetWorld() {
    setPhase('build')
    setResult(null)
    setFrameIndex(0)
    recordedRef.current = false
    setLive('Смена сброшена. Можно пересобрать программу.')
    setNotice('')
  }

  const statusText =
    phase === 'build'
      ? notice || `Оптимум — ${level.par} ${ticksWord(level.par)}. Собери программу и запусти смену.`
      : phase === 'running'
        ? lastEventText || `Такт ${currentFrame.tick}. Смена идёт.`
        : result?.status === 'win'
          ? `Смена закрыта за ${result.ticks} ${ticksWord(result.ticks)} из ${level.maxSteps}.`
          : `Смена остановлена: ${result?.reason ?? 'цель не достигнута.'}`

  const meter = Math.min(100, (currentFrame.tick / level.maxSteps) * 100)

  return (
    <main className="tm-level">
      <header className="tm-level-head">
        <button type="button" className="tm-back" onClick={onBack}>
          <ArrowIcon back /> Карта
        </button>
        <div className="tm-level-meta">
          <span>Глава {level.chapter}</span>
          <span>·</span>
          <span>
            Смена {pad(level.id)} / {TINY_TOTAL_LEVELS}
          </span>
        </div>
        <div className="tm-level-best">
          {saved.status === 'completed' ? (
            <>
              <Stars value={saved.stars} />
              <span>
                {saved.bestSteps !== null
                  ? `${saved.bestSteps} ${ticksWord(saved.bestSteps)}`
                  : '—'}{' '}
                · {saved.bestScore}/100
              </span>
            </>
          ) : (
            <span>первая смена</span>
          )}
        </div>
      </header>

      <section className="tm-brief">
        <div className="tm-mentor">
          <div className="tm-mentor-robot">
            <RobotMascot />
          </div>
          <span>ТМ-01, офисный робот</span>
        </div>
        <div className="tm-brief-copy">
          <span className="tm-kicker">
            Глава {level.chapter} · {level.mechanic}
          </span>
          <h1>{level.title}</h1>
          <p>{level.brief}</p>
          <div className="tm-brief-line">
            <span className="tm-objective">Цель: {level.objective}</span>
            {level.newBlocks.length > 0 && (
              <span className="tm-new-blocks">
                новое:
                {level.newBlocks.map((type) => (
                  <b key={type}>{blockLabel(type)}</b>
                ))}
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="tm-play-grid">
        <div className="tm-play-main">
          <section className="tm-arena" aria-label={`Смена ${level.id}`}>
            <div className="tm-arena-head">
              <span className="tm-arena-tag">
                <i aria-hidden="true" /> склад · смена {pad(level.id)}
              </span>
              <div className="tm-arena-head-actions">
                <span className="tm-arena-optimum">оптимум {level.par}</span>
                <div className="tm-desktop-run">
                  <button
                    type="button"
                    className="tm-button tm-button-quiet"
                    onClick={resetWorld}
                    disabled={phase === 'running' || phase === 'build'}
                  >
                    Сброс
                  </button>
                  <button
                    type="button"
                    className="tm-button tm-button-primary"
                    onClick={startRun}
                    disabled={phase === 'running'}
                  >
                    {phase === 'running' ? 'Идёт…' : phase === 'done' ? 'Ещё раз' : 'Запустить'}
                    <PlayIcon />
                  </button>
                </div>
              </div>
            </div>

            <div className="tm-step-row">
              <div className="tm-step-count" aria-live="off">
                <strong>{currentFrame.tick}</strong>
                <span>
                  / {level.maxSteps} {ticksWord(level.maxSteps)}
                </span>
              </div>
              <div
                className="tm-step-meter"
                role="progressbar"
                aria-label="Использовано тактов"
                aria-valuemin={0}
                aria-valuemax={level.maxSteps}
                aria-valuenow={currentFrame.tick}
              >
                <i style={{ width: `${meter}%` }} />
              </div>
              <div className="tm-memory" aria-label={`Память: A ${currentFrame.memory[0]}, B ${currentFrame.memory[1]}`}>
                <span className="tm-memory-label">память</span>
                {[0, 1].map((slot) => (
                  <span className="tm-memory-cell" key={slot}>
                    <b>{slot === 0 ? 'A' : 'B'}</b>
                    <output>{currentFrame.memory[slot]}</output>
                  </span>
                ))}
              </div>
            </div>

            <p className={`tm-run-status is-${phase}`}>{statusText}</p>

            <World level={level} frame={currentFrame} phase={phase} />

            <div className="tm-arena-foot">
              <div className="tm-doors" aria-label="Состояние дверей">
                {currentFrame.doors.length === 0 ? (
                  <span className="tm-door-note">Дверей на смене нет</span>
                ) : (
                  currentFrame.doors.map((door) => (
                    <span
                      key={door.id}
                      className={`tm-door-chip${door.open ? ' is-open' : ''}`}
                      title={door.open ? 'дверь открыта' : 'дверь закрыта'}
                    >
                      <i aria-hidden="true" />
                      {door.kind === 'memory'
                        ? `код ${door.label}`
                        : door.kind === 'plate'
                          ? 'платформа'
                          : `таймер ${door.label}`}
                      <b>{door.open ? 'открыта' : 'закрыта'}</b>
                    </span>
                  ))
                )}
              </div>
              <span className="tm-goal-note">
                {level.world.goal === 'docks' ? 'цель: заполнить доки' : 'цель: встать на плиты'}
              </span>
            </div>

            <p className="visually-hidden" aria-live="polite">
              {live}
            </p>

            <details className="tm-log">
              <summary>Журнал смены</summary>
              {logEntries.length === 0 ? (
                <p>Запусти смену — здесь появятся такты.</p>
              ) : (
                <ol>
                  {logEntries.map((entry) => (
                    <li key={entry.key}>
                      <span className="tm-log-tick">{pad(entry.tick)}</span>
                      {entry.text}
                    </li>
                  ))}
                </ol>
              )}
            </details>
          </section>

          {phase === 'done' && result && (
            <section
              className={result.status === 'win' ? 'tm-result is-win' : 'tm-result is-fail'}
              ref={resultRef}
              tabIndex={-1}
              aria-labelledby="tm-result-title"
            >
              {result.status === 'win' && (
                <div className="tm-confetti" aria-hidden="true">
                  {Array.from({ length: 18 }).map((_, index) => (
                    <i key={index} style={{ '--i': index } as CSSProperties} />
                  ))}
                </div>
              )}
              <div className="tm-result-top">
                <div>
                  <span className="tm-kicker">
                    {result.status === 'win' ? 'Смена закрыта' : 'Смена остановлена'}
                  </span>
                  <h2 id="tm-result-title">
                    {result.status === 'win' ? winTitle : 'Робот встал'}
                  </h2>
                </div>
                {result.status === 'win' ? (
                  <div className="tm-result-score">
                    <Stars value={result.stars} />
                    <strong>{result.score}</strong>
                    <span>/100</span>
                  </div>
                ) : (
                  <span className="tm-result-bang" aria-hidden="true">
                    !
                  </span>
                )}
              </div>

              <p className="tm-result-copy">
                {result.status === 'win' ? level.debrief : result.reason}
              </p>

              {result.status === 'win' ? (
                <div className="tm-result-stats">
                  <span>
                    <b>{result.ticks}</b> {ticksWord(result.ticks)}
                  </span>
                  <span>
                    оптимум <b>{level.par}</b>
                  </span>
                  <span>
                    <b>{result.blockCount}</b>{' '}
                    {plural(result.blockCount, ['блок', 'блока', 'блоков'])}
                  </span>
                  {result.stars === 3 && <span className="tm-result-perfect">идеальная смена</span>}
                </div>
              ) : (
                <div className="tm-result-hint">
                  <b>Подсказка</b>
                  <span>{level.hint}</span>
                </div>
              )}

              <div className="tm-result-actions">
                {result.status === 'win' ? (
                  <>
                    <button type="button" className="tm-button tm-button-primary" onClick={onNext}>
                      {level.id === TINY_TOTAL_LEVELS ? 'К карте' : 'Следующая смена'} <ArrowIcon />
                    </button>
                    <button type="button" className="tm-button tm-button-quiet is-light" onClick={resetWorld}>
                      Переиграть
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="tm-button tm-button-primary" onClick={resetWorld}>
                      Пересобрать
                    </button>
                    <button type="button" className="tm-button tm-button-quiet is-light" onClick={onBack}>
                      К карте
                    </button>
                  </>
                )}
              </div>
            </section>
          )}
        </div>

        <ProgramEditor
          level={level}
          program={program}
          disabled={phase === 'running'}
          activeTarget={activeTarget}
          selectedId={selectedId}
          activeBlockMap={activeBlockMap}
          failedBlockId={failedBlockId}
          onProgram={reviseProgram}
          onTarget={setActiveTarget}
          onSelect={setSelectedId}
        />

        <div className="tm-run-row">
          <div className="tm-run-hint">
            {notice ||
              (phase === 'running'
                ? 'Робот выполняет программу. Блоки подсвечиваются по очереди.'
                : result?.status === 'win'
                  ? 'Хочешь три звезды? Уложись ровно в оптимум.'
                  : 'Собери программу и нажми «Запустить». Ошибка покажет, какой блок подвёл.')}
          </div>
          <div className="tm-run-actions">
            <button
              type="button"
              className="tm-button tm-button-quiet is-light"
              onClick={resetWorld}
              disabled={phase === 'running' || phase === 'build'}
            >
              Сброс
            </button>
            <button
              type="button"
              className="tm-button tm-button-primary tm-run-button"
              onClick={startRun}
              disabled={phase === 'running'}
            >
              {phase === 'running'
                ? 'Смена идёт…'
                : phase === 'done'
                  ? 'Запустить снова'
                  : 'Запустить'}
              <PlayIcon />
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}

function ImportDialog({
  candidate,
  error,
  onMerge,
  onReplace,
  onClose,
}: {
  candidate: TinyProgress | null
  error: string
  onMerge: () => void
  onReplace: () => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const node = dialogRef.current
    node?.focus()
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !node) return
      const focusables = Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not([type="hidden"]):not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusables.length === 0) return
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
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const levelCount = candidate
    ? Object.keys(candidate.games['tiny-machine'].levels).length
    : 0

  return (
    <div className="tm-modal-backdrop" role="presentation">
      <section
        className="tm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tm-import-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <span className="tm-kicker">JSON-прогресс</span>
        <h2 id="tm-import-title">{error ? 'Файл не подошёл' : 'Найден прогресс'}</h2>
        {error ? (
          <p className="tm-modal-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="tm-modal-copy">
            {levelCount === 0
              ? 'В файле пока нет пройденных уровней. Всё равно заменить текущий прогресс?'
              : `В файле прогресс по ${levelCount} ${plural(levelCount, ['уровню', 'уровням', 'уровням'])}. Слить с текущим или заменить его?`}
          </p>
        )}
        <div className="tm-modal-actions">
          {candidate && (
            <>
              <button type="button" className="tm-button tm-button-primary" onClick={onMerge}>
                Слить
              </button>
              <button type="button" className="tm-button tm-button-quiet is-light" onClick={onReplace}>
                Заменить
              </button>
            </>
          )}
          <button type="button" className="tm-button tm-button-quiet is-light" onClick={onClose}>
            {error ? 'Закрыть' : 'Отмена'}
          </button>
        </div>
      </section>
    </div>
  )
}

export default function GameApp() {
  const [route, setRoute] = useState<TinyRoute>(() => readRoute())
  const [progress, setProgress] = useState<TinyProgress>(() => loadTinyProgress())
  const [candidate, setCandidate] = useState<TinyProgress | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const importButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveTinyProgress(progress)
  }, [progress])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [route])

  const activeLevel = route.name === 'play' ? tinyLevels.find((level) => level.id === route.levelId) : undefined
  const canPlay = activeLevel ? isTinyLevelUnlocked(progress, activeLevel.id) : false

  const closeImport = useCallback(() => {
    setCandidate(null)
    setImportError('')
    window.setTimeout(() => importButtonRef.current?.focus(), 0)
  }, [])

  const handleRun = useCallback((levelId: number, record: TinyRunRecord) => {
    setProgress((current) => recordTinyRun(current, levelId, record))
  }, [])

  function play(levelId: number) {
    if (!isTinyLevelUnlocked(progress, levelId)) return
    window.location.hash = playHash(levelId)
  }

  function backToMap() {
    window.location.hash = '#/games/tiny-machine'
  }

  function nextLevel() {
    if (!activeLevel) return
    if (activeLevel.id >= TINY_TOTAL_LEVELS) {
      backToMap()
      return
    }
    window.location.hash = playHash(activeLevel.id + 1)
  }

  function exportProgress() {
    const blob = new Blob([serializeTinyProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'skillforge-tiny-machine-progress.json'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  function openImport() {
    fileRef.current?.click()
  }

  function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        setCandidate(parseTinyProgress(String(reader.result ?? '')))
        setImportError('')
      } catch (error) {
        setCandidate(null)
        setImportError(error instanceof Error ? error.message : 'Не удалось прочитать файл.')
      }
    }
    reader.readAsText(file)
  }

  function mergeProgress() {
    if (!candidate) return
    setProgress((current) => mergeTinyProgress(current, candidate))
    closeImport()
  }

  function replaceProgress() {
    if (!candidate) return
    setProgress(candidate)
    closeImport()
  }

  return (
    <div className="tm-shell">
      <header className="tm-topbar">
        <a className="tm-brand" href="#/">
          <span className="tm-brand-mark">TM</span>
          <span>
            <b>Tiny Machine</b>
            <small>склад офисных роботов</small>
          </span>
        </a>
        {route.name === 'map' ? (
          <div className="tm-topbar-hint">Собери. Запусти. Доставь.</div>
        ) : (
          <div className="tm-topbar-hint">ТМ-01 на линии</div>
        )}
        <div className="tm-topbar-actions">
          <button
            type="button"
            className="tm-button tm-button-quiet"
            onClick={openImport}
            ref={importButtonRef}
          >
            Импорт
          </button>
          <button type="button" className="tm-button tm-button-quiet" onClick={exportProgress}>
            Экспорт
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="tm-file"
            onChange={onImportFile}
            aria-label="Импорт прогресса Tiny Machine"
            tabIndex={-1}
          />
        </div>
      </header>

      {route.name === 'play' && activeLevel && canPlay ? (
        <LevelScreen
          key={activeLevel.id}
          level={activeLevel}
          progress={progress}
          onBack={backToMap}
          onNext={nextLevel}
          onRun={handleRun}
        />
      ) : (
        <MapScreen
          progress={progress}
          onPlay={play}
        />
      )}

      {(candidate || importError) && (
        <ImportDialog
          candidate={candidate}
          error={importError}
          onMerge={mergeProgress}
          onReplace={replaceProgress}
          onClose={closeImport}
        />
      )}
    </div>
  )
}

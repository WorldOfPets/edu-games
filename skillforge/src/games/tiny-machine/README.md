# Tiny Machine

A block-programming game for SkillForge. The player runs a tiny office robot
(or two) across a warehouse floor, builds a program from instruction blocks,
presses **Запустить**, and watches the machine execute it tick by tick.

- Registry id: `tiny-machine`
- Skill focus: architecture, critical thinking, learning
- Engine: deterministic puzzle VM (no backend, no LLM, no network)

## Routes

- Map: `#/games/tiny-machine`
- Level: `#/games/tiny-machine/play/:level` (`1`–`12`)

The module owns both hash routes, reads `window.location.hash`, listens for
`hashchange`, and never modifies the shared router.

## Game loop

1. The map shows 12 shifts in 3 chapters, stars, best ticks and the next shift.
2. A shift opens with a 1–3 sentence brief, a visible goal, and the instruction
   palette. There is no report to fill in.
3. The player assembles a program from blocks: `move`, `turn`, `pick`, `drop`,
   `wait`, `repeat`, `if`, `set` and `add`.
4. **Запустить** runs the VM. The robot moves, the current block is highlighted,
   the current tile pulses, doors open, crates slide, memory updates, and the
   step budget burns down.
5. Success fills the docks / stands the robots on pads, opens the result card,
   plays confetti and awards 1–3 stars by tick efficiency.
6. Failure stops on the exact tick, highlights the failing block (when there is
   one), states the reason in plain Russian, shows a hint, and lets the player
   fix the program without a page reload.
7. Stars never go down. Attempts accumulate. A perfect run is par ticks.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Add a block | Click a palette block, or drag it into a drop zone | Tab to the palette, Enter |
| Choose where to add | Click the dashed `+ блок` zone (root or nested) | Tab + Enter on the zone |
| Edit a parameter | Click the block; use the inspector below the strip | Tab to inspector controls |
| Reorder | Drag a block onto another block / drop zone (desktop) | `Alt + ↑/↓` on a focused block, or “Выше / Ниже” |
| Delete | “Удалить” in the inspector | `Delete` on a focused block |
| Run / reset | “Запустить” in the cabinet (desktop) or the sticky bottom bar (tablet/mobile) | Tab + Enter |
| Close the import dialog | “Закрыть” / “Отмена” | `Escape` |

The program strip scrolls horizontally inside its own container. Nested bodies
are vertical drop zones inside repeat/if cards. On touch, adding, deleting and
reordering are available without drag.

## Levels

| # | Chapter | Title | New mechanic | Par |
| --- | --- | --- | --- | ---: |
| 1 | Первая смена | Первый шаг | Move | 4 |
| 2 | Первая смена | Поворот | Turn | 10 |
| 3 | Первая смена | Посылка | Pick / drop | 7 |
| 4 | Первая смена | Ставни | Wait + timed door | 10 |
| 5 | Логика | Длинный ряд | Repeat | 11 |
| 6 | Логика | Если стена | If / else | 10 |
| 7 | Логика | Код двери | Memory (`set`) | 9 |
| 8 | Логика | Два кода | Two memory doors | 13 |
| 9 | Машина | Два воркера | Two robots, one program | 6 |
| 10 | Машина | Общая память | Shared memory (`add`) | 8 |
| 11 | Машина | Погрузчик | Push crates onto plates | 13 |
| 12 | Машина | Смена | Boss: crates + memory + two docks | 18 |

Every level ships a reference solution in `levels.ts`; the unit test executes
all 12 and requires a 3-star win at `par`.

## VM model

`engine.ts` is pure and deterministic. The same level and program always return
the same `RunResult` and frame list.

- One tick = one primitive instruction per robot. `repeat` and `if` are free
  control blocks; their bodies are unrolled by the interpreter.
- All robots receive the same program but have independent cursors. They act in
  lockstep and share one two-cell memory (`A`, `B`).
- A move into a wall, closed door, another robot, or an un-pushable crate fails
  the run with a reason.
- Crates are pushed by moving into them. They can land on pressure plates, which
  open linked doors.
- Doors open by tick timer, memory threshold, or a crate on a plate.
- Goals are either “fill every dock” or “stand every robot on a pad”.
- The run stops when the goal is met, the program ends, a collision happens, or
  the tick budget is exhausted.
- Each frame snapshots robots, parcels, crates, docks, doors, plates, memory,
  active block path and events for replay in the UI.
- Stars: 3 at `par`, 2 within `par + 2`, 1 otherwise. Score starts at 100 and
  drops 6 per extra tick (floor 30).

## Progress

- Storage key: `skillforge.tiny-machine.v1`
- Schema: `schemaVersion: 1`, `app: "skillforge"`, game id `tiny-machine`.
- Level record: `status`, `stars`, `bestScore`, `bestSteps`, `attempts`,
  `completedAt`.
- Export/import accepts UTF-8 with or without a BOM. Import validates the schema,
  app, game, level keys, stars, score, attempts and best steps.
- Merge keeps the best stars/score, the fewest steps, the greatest attempts and
  the union of achievements. Replace swaps the whole Tiny Machine progress.
- Achievements: `first-shift`, `floor-team`, `logic-ready`, `two-robots`,
  `shift-master`, `three-star-shift`, `perfect-boss`.
- Unlock rule: level 1 is open; each next level opens after the previous one is
  completed. Failed attempts are recorded but cannot lower stars or best steps.

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "2026-12-12T00:00:00.000Z",
  "player": { "alias": "player", "createdAt": "2026-12-12T00:00:00.000Z" },
  "games": {
    "tiny-machine": {
      "version": "1.0.0",
      "levels": {
        "1": {
          "status": "completed",
          "stars": 3,
          "bestScore": 100,
          "bestSteps": 4,
          "attempts": 2,
          "completedAt": "2026-12-12T00:00:00.000Z"
        }
      },
      "achievements": ["first-shift"]
    }
  }
}
```

## Accessibility and responsive behavior

- All actions are real buttons; block cards, palette items, drop zones and
  inspector controls are keyboard reachable with visible focus.
- `aria-live` announces run start and finish; the step counter, memory, doors and
  world have accessible text. The run log is an expandable list of ticks.
- The world exposes a hidden text description of robot positions, doors, docks,
  memory and the goal.
- Error/result cards receive focus when the run ends; the import dialog is a
  modal with `Escape`, initial focus and a Tab trap.
- 390×844, 768×1024 and 1440×900 were checked manually: no page-level horizontal
  scroll; the program strip scrolls in its own container; the world is capped by
  viewport height and map aspect ratio; the run bar sticks to the bottom under
  1120 px.
- `prefers-reduced-motion` shortens VM playback and disables animations via the
  shared reduced-motion rules; confetti is hidden.

## Game Feel self-score

Scale from `GAME-DESIGN.md`, 0–2 per criterion.

| Criterion | Score | Why |
| --- | ---: | --- |
| Мир | 2 | Warehouse floor, visible robot(s), parcels, crates, plates, doors, docks/pads. |
| Глагол | 2 | Direct manipulation: add, nest, drag, configure and reorder instruction blocks. |
| Запуск | 2 | One button; the VM runs visibly with active block/tile and step budget. |
| Цель | 2 | Winning changes the world: docks fill, doors open, robot reaches the pad. |
| Сок | 1 | Movement, door shutters, crate slides, tile pulses, bump, confetti, counter. No audio. |
| Действие до чтения | 1 | Palette is visible immediately, but a brief and header still sit above the arena. |
| Реплей | 2 | Stars by tick efficiency, best steps, `par` shown, instant retry. |
| **Total** | **12/14** | Above the 10/14 portfolio threshold; Blockly reference is 13/14. |

## Tests

```bash
npx vitest run tests/unit/tiny-machine.test.ts
```

Current result: **38 tests passed**. Coverage includes:

- 12 levels, 3 chapters × 4, unique mechanics, rectangular maps, short briefs.
- Every reference solution wins at par with 3 stars.
- VM movement, turns, wall and robot collisions, step limit, program end.
- Repeat, if/else, `wallAhead`/`carrying`/`memEquals`, memory code doors, shared
  memory with two robots, timed door, crate push, boss, determinism.
- Star/score thresholds and block helper operations.
- Unlock, attempt recording, best score/steps, achievements, export/import,
  BOM, merge, broken JSON/schema/value validation.

A scoped `tsc --noEmit` over the five module files also passes with strict mode,
`noUnusedLocals`, `noUnusedParameters` and `noFallthroughCasesInSwitch`.

## Integration

The module is self-contained and deliberately does **not** edit shared files.
To mount it in the portal router:

```tsx
const TinyMachineApp = lazy(() => import('./games/tiny-machine/GameApp'))

if (hash.startsWith('#/games/tiny-machine')) {
  return (
    <Suspense fallback={null}>
      <TinyMachineApp />
    </Suspense>
  )
}
```

No new dependencies, backend, API keys, PII or runtime LLM calls were added.
The game is static and deployable to GitHub Pages with the existing Vite setup.

## Known gaps

- Not wired into `src/App.tsx`; the shared router owner must add the lazy import
  and hash prefix.
- No audio or sound settings.
- The program itself is not persisted between visits; only stars, score, steps
  and attempts are saved.
- Drag-and-drop is HTML5 desktop drag; touch users reorder with inspector
  buttons / keyboard, not a pointer drag gesture.
- Scoring is tick-based. Program length is shown but not scored, so loops are a
  readability tool rather than a hard star requirement.
- No undo/redo and no “show full solution” preview (solutions exist only for
  tests and level authoring).
- Nested programs may need horizontal scrolling on desktop; the inspector sits
  below the strip, so long programs require some vertical scrolling.
- Import accepts only schema version 1; no older-version migration chain exists
  yet.
- Progress exports only the `tiny-machine` game; other SkillForge games in an
  imported file are ignored.
- No `qa/evidence/tiny-machine/` screenshots, axe run or `game-quality-gate`
  review was produced in this implementation pass. Manual checks were performed
  at 390×844, 768×1024 and 1440×900, but they are not stored as evidence.
- No 5 external playtests yet.

# Comms Relay

Russian-language hotseat relay game for SkillForge. One device, three or four
stations, one shared relay line. Each station sees a different slice of the
system: the operator has the map, the engineer has the codebook, the dispatcher
has the client constraints, the observer has the live signal. A fact does not
exist for the other stations until it is transmitted.

All companies, clients, incidents and regulator details are fictional training
material. There is no real network, account, PII or multiplayer.

## Files

```text
src/games/comms-relay/
  GameApp.tsx      # default export; map hub, hotseat console, import/export
  levels.ts        # 12 shifts, 3 chapters × 4, stations and fragments
  engine.ts        # pure hidden-info gating, relay simulation, scoring
  progress.ts      # localStorage, JSON validation, merge, achievements
  styles.css       # scoped cr-* styles; no external assets
  types.ts         # strict game and progress types
  README.md
tests/unit/comms-relay.test.ts
```

No shared files were edited. No npm dependencies were added. There are no
network calls, API keys, accounts, PII, runtime LLM calls or WebRTC.

## Routes

The component owns both routes and listens for `hashchange`:

- `#/games/comms-relay` — network map, 12 shifts, stars, next shift, import/export.
- `#/games/comms-relay/play/1` … `/play/12` — active shift.

`GameApp` needs no props. It sets the document title when mounted. The registry
id, storage key and game slice are all `comms-relay`:
`skillforge.comms-relay.v1`, `games['comms-relay']`.

## Game loop

1. Pick a station tab. The panel renders only that station's own fragments and
   the fragments already transmitted by other stations. Inactive station facts
   are not in the DOM.
2. Drag a fragment into the relay line, or click it. The click path is the
   keyboard/touch fallback; a staged packet can be removed by clicking it again.
   The line holds at most three prepared packets. Switching pults clears prepared
   packets so only transmitted facts cross the station boundary.
3. Press «Передать». A pulse runs along the line and the simulation reveals one
   packet at a time: links light up, repair or break, integrity and airtime move,
   the station log announces the consequence, and the diagram changes.
4. If all target links are active and no failure condition is met, the shift is
   won. Otherwise the player can prepare the remaining packets; if the packet,
   integrity, airtime or noise budget is exhausted, the shift fails.
5. The debrief appears after the world has shown success or failure. Win:
   stars, score, next shift. Fail: concrete broken links, the failure reasons and
   a hint; replay is immediate.

The player starts acting from the level screen — there is no report form, no
briefing modal and no quiz. The relay line is the only way to make a fact
available to another station.

## Stations and hidden information

- `operator` — map, channels and node topology.
- `engineer` — keys, frequencies and switching order.
- `dispatcher` — SLA, client priority, public wording and bans.
- `observer` — live frequency, noise and integrity.

Each level uses 3 or 4 of these stations. Every station owns at least one
fragment. A fragment can have `requires`: the prerequisite must already be in
the relay line, not merely staged or visible at another pult. The UI shows the
missing fragment title and keeps the card locked.

Exactly one fragment per level is a trap: a true fact that is harmful if sent
before its `safeAfter` facts. Before that point it breaks links and removes
integrity; afterwards its safe effect applies. The trap is visible in the system
diagram as a red fault, not hidden in a score.

## Levels

| Chapter | Shifts |
| --- | --- |
| 1 · Настройка | Первый эфир · Двойная частота · Шум в канале · Смена по таймеру |
| 2 · Переговоры | Две правды · Эскалация · Приоритет клиента · Обратная связь |
| 3 · Тишина | Обрыв · Клиент на линии · Пресса у порога · Тишина в эфире (boss) |

Each shift has 3–5 transmission slots, 5–8 fragments, one trap and a 3–5 packet
solvable path. The final shift requires four active channels (С-1, С-2, С-3 and
the service air link) with zero extra packets. Shift 04 makes airtime a hard
constraint: four needed packets fit in 38 seconds, but using the fifth slot for a
noise packet pushes the shift over budget.

Briefs are ≤ 80 words. Facts are concrete and short; the first action is a click,
not reading a lore page.

## Simulation and score

The topology is six nodes and six links. Links are `dark`, `active` or `fault`.
A fragment can activate/repair links or break them. The engine is deterministic:
same transmissions, same frames, same timeline, same score.

Score (0–100):

```text
route 40 · integrity 20 · precision 15 · silence 10 · airtime 15
```

- route: active target links;
- integrity: current value above the level floor;
- precision: useful transmissions / used transmissions;
- silence: fewer noise and harmful packets;
- airtime: remaining seconds.

Stars: 3 at 85+, 2 at 70+, 1 at 55+. A failed shift is capped at 45 points and
awards 0 stars, so the next shift is not unlocked. Passing requires all target
links active, integrity at or above the floor, airtime within budget, no invalid
count, and `noise + harmful <= maxNoise`.

Failure reasons are explicit: missing channels, integrity below threshold,
airtime over budget, too many extra packets, or the packet budget exhausted.

## Progress and JSON

- Storage key: `skillforge.comms-relay.v1`.
- Schema: `schemaVersion: 1`, `app: 'skillforge'`, `games['comms-relay']`.
- Per-level fields: `status`, `stars`, `bestScore`, `attempts`, `completedAt`.
- Export file: `skillforge-comms-relay-progress.json`.
- Import strips a UTF-8 BOM, rejects files over 1 MB in the UI, validates JSON,
  schema, game slice, level ids 1–12, stars, score and attempts, then offers
  merge or replace.
- Merge keeps the best stars/score, completed precedence, the latest completion
  timestamp and the union of achievements.

Achievements: `first-signal`, `chapter-tuning`, `chapter-talks`,
`chapter-silence`, `full-network`, `clean-line`, `silent-shift`,
`through-noise`, `perfect-line`, `boss-cleared`.

## Accessibility and mobile

- Station tabs use `tablist` / `tab` semantics with roving focus, arrow keys,
  Home/End, `aria-selected` and a single visible `tabpanel`.
- Fact cards are native buttons with `aria-pressed` when staged. Locked cards
  keep focus and explain their missing prerequisite.
- The relay hint is a polite live region; transmitted facts are announced in the
  same line and remain readable as received cards.
- The relay line shows the packet, noise and airtime budgets, so the zero-noise
  boss rule is visible before the final transmission.
- Drag has a click/tap fallback. The result receives focus after the animation;
  the import dialog traps focus, closes on Escape and restores focus.
- Reduced motion shortens JS animation steps and disables CSS animation.
- At 390 px the station tabs stay in one row, facts stack in one column, the
  relay line is a stacked console and the page has no horizontal overflow.
- 390×844 and 1440×900 were rendered during implementation. A local axe-core
  WCAG 2.2 AA pass reported zero violations on the hub at 390 px and the play
  screen at 390 and 1440 px. No saved screenshots or evidence pack exist yet.

## Game Feel self-score

Scale is the SkillForge 0–14 standard. This is a self-score, not a gate result.

| Criterion | Score | Why |
| --- | ---: | --- |
| Мир | 2 | Relay console, six-node diagram, four stations and Rita the dispatcher. |
| Глагол | 2 | Switch the pult, drag/click a fragment into the shared line. |
| Запуск | 2 | «Передать» runs pulses, link changes, station reactions and a visible outcome. |
| Цель | 2 | The route on the diagram is the goal; a win changes the world, not only the score. |
| Сок | 1 | Signal pulses, lamps, packet flight, faults and confetti; no audio. |
| Действие до чтения | 1 | The brief is short, but the player still reads facts before a good transmission. |
| Реплей | 2 | Stars, best score, trap order, route choice and 12 shifts invite another run. |
| **Total** | **12/14** | Meets the ≥ 10 portfolio target; the audio gap keeps it below 13. |

## Tests

```bash
npx vitest run tests/unit/comms-relay.test.ts
```

16 tests cover:

- 12 shifts, 3 chapters × 4, boss, 3–4 stations, fragments, one trap and a
  solvable path per level;
- ≤ 80-word briefs and 3–5 transmission limits;
- hidden-info gating, prerequisite errors and wrong-station rejection;
- order/effects, early trap damage, safe trap behavior, repair after a trap;
- deterministic frames/timeline, scoring, stars, noise failures, incomplete runs
  and a natural airtime failure on shift 04;
- unlock, best score, attempts, failed attempts, chapter achievements and full
  network;
- JSON round-trip with BOM, merge, and invalid JSON/schema/score/stars/level files.

## Integration

`src/App.tsx` currently has no `comms-relay` branch. When integrating, add a lazy
import and hash branches, then a title branch:

```tsx
const CommsRelayApp = lazy(() => import('./games/comms-relay/GameApp'))

const game = hash.startsWith('#/games/comms-relay')
  ? <CommsRelayApp />
  : /* existing branches */

const title = hash.startsWith('#/games/comms-relay')
  ? 'Comms Relay — SkillForge'
  : /* existing title branches */
```

The module owns its hub and play routes; no other host change is required. The
registry already contains `comms-relay` (wave 3, `#g12`); its status is still
`planned` and was not edited here. The main app title effect runs after child
effects, so either add the title branch above or rely on the module's deferred
title update.

## Known gaps

- **Playtests:** 0/5 human sessions. No `qa/evidence/comms-relay/` pack, rendered
  390/768/1440 screenshots or quality-gate approval exists for this slice.
- **Accessibility audit:** local axe-core checks returned zero violations on the
  hub and play screens, but no saved report, result-screen audit, 768 px render or
  formal WCAG 2.2 AA evidence pack exists. The browser-qa gate is still open.
- **Audio:** no sound effects; the juice score is 1.
- **Action before reading:** the first shift still asks the player to compare a
  few facts before a confident transmission; level 1 is not as wordless as
  Blockly Games.
- **Mobile console:** the relay line sits below the fact panel, so after tapping a
  fact on 390 px the player scrolls to the run button. A sticky mobile mini-line
  would be the next improvement.
- **Airtime:** only shift 04 makes the airtime ceiling a hard failure; elsewhere
  airtime is a score dimension while packet/noise limits are the hard budget.
- **Schema migrations:** only schema version 1 is accepted. Future versions need
  an explicit migration path; current imports reject them with a clear message.
- **Real multiplayer:** intentionally out of scope. This is local hotseat, not
  network sync, WebRTC or PartyKit.
- **Localization:** Russian only. `levels.ts` is the single source of truth for a
  later English pass.
- **Import scope:** the file must contain the `comms-relay` slice; a global
  export with only other games is rejected.
- **Host integration:** without the `App.tsx` branch above, the route is reachable
  only by direct module mount/preview.

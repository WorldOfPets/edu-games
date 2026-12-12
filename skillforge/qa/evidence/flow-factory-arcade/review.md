# Flow Factory — arcade prototype evidence

- Date: 2026-12-13
- Scope: 3-level Phaser 4 vertical slice at `#/arcade/flow-factory`
- Source content: `src/games/flow-factory/levels.ts` (first shifts, rewritten as a line sim)
- Files: `src/arcade/FlowFactoryGame.tsx`, `src/arcade/flow-factory-game.ts`,
  `src/arcade/flow-factory-game.css`, `tests/unit/flow-factory-game.test.ts`
- Prototype evidence only. No human playtests and no 12-level quality gate.

## Mechanics

- Three shifts, 60 seconds each, three or four conveyor slots.
- Drag a machine card onto a slot, or use the HTML machine rail.
- Each slot owns a 1–6 buffer; buffer rows above the default cost money.
- The slowest machine caps the line. Its queue is drawn on the belt and tagged `SLOW`;
  a red triangle marks the station that will break.
- Each shift has a scripted stoppage. The machine auto-rebuilds after 7–10 seconds.
  A paid repair cuts the stop to 1.2 seconds and is charged against the shift budget.
- Pass gate: demand and budget. Stars at demand, 1.1× demand and 1.2× demand.
- Intended solutions:
  - First Shift: Lathe → Press → Press, buffer 3 on the first Press, no repair (33 / 24, $1,730 / $1,730).
  - Rush Order: four Lathes and one $220 repair (45 / 36, $3,260 / $3,300).
  - Night Run: four Mills and exactly one $280 repair (50 / 42, $4,600 / $4,800);
    the second repair pushes the shift over budget.

## Automated checks

- `npm run typecheck`: PASS
- `npm run lint`: PASS for this slice (repo-wide lint has two existing warnings in `tiny-machine/GameApp.tsx`)
- `npm run test -- --run`: 649/649 PASS, including 20 new Flow Factory tests
- `npm run build`: PASS; FlowFactory chunk 54.05 kB / 17.14 kB gzip, CSS 11.90 kB / 2.83 kB gzip
- Browser route smoke: `#/arcade/flow-factory`, 0 page errors in the 3-shift Playwright run
- Axe (WCAG 2 A/AA + 2.2 AA): 0 violations at 1440×900 planning and result,
  0 violations at 390×844 planning and running
- No horizontal scroll at 390×844, 768×1024, 1440×900
- Keyboard-only: machine 1–5, slot A–D, buffer ↑/↓, Space run, R result action;
  the repair button is keyboard reachable and F is wired for repair
- Reduced motion: PASS with `prefers-reduced-motion: reduce`; no shake, particles or CSS animation
- Pointer drag: PASS in Chromium; tap-to-place also works

## Screenshots

`01-desktop-planning.png` · `02-desktop-planned.png` · `03-desktop-running.png` ·
`04-desktop-breakdown.png` · `05-desktop-result.png` · `06-desktop-replay.png` ·
`07-desktop-shift2.png` · `08-mobile-planned.png` · `09-mobile-running.png` ·
`10-tablet-planning.png` · `11-desktop-reduced.png`

## Game Feel (0–14)

| Criterion | Score | Why |
| --- | ---: | --- |
| World | 2 | Night factory, conveyor, four distinct machines, output pallet, hazard bands |
| Verb | 2 | Drag a machine into a slot, pay for buffer rows, tap a broken machine to fix it |
| Launch | 2 | “Run shift” starts the belt, parts move, queues build, the clock runs out |
| Goal | 2 | Demand fills a gauge and the output pallet; budget is a second gate |
| Juice | 2 | Moving belt slats, queue crates, smoke, sparks, shake, floating repair cost, synth audio, stars |
| Action before reading | 2 | Empty slots plus machine cards; first placement is a drag or two keypresses |
| Replay | 1 | Best stars and Replay exist, but L2/L3 converge on a uniform fast line + one repair |
| **Total** | **13 / 14** | |

## Gaps

1. Three levels only, no map hub, chapters, boss, mascot, JSON export/import or registry entry.
2. L2/L3 optimal plans are narrow; buffers are mostly an L1 lesson. A deeper level set would
   force mixed-speed lines or make buffer rows cheaper.
3. No human playtests, screen-reader session or performance trace yet.
4. Best stars persist in localStorage under `skillforge.flow-factory.arcade.v1`; no JSON
   export/import validation or schema migration in this prototype.
5. Sound is Web Audio synthesis; no CC0 sound pack or per-machine ambience.
6. No 12-level progression or shared SkillForge progress schema integration.

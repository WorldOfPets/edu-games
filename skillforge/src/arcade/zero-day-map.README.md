# Zero Day: Crisis Map — arcade README

Full campaign build: 12 incidents, 3 chapters × 4, final board.
Static Vite + TypeScript + React + Phaser. No backend, accounts, network calls,
runtime LLM or new dependencies.

## Routes

| Hash | Screen |
| --- | --- |
| `#/arcade/zero-day` | Campaign map → incident → final board (the route is unchanged) |
| `#/games/zero-day` | Previous office simulator, linked from the back arrow |

The arcade route was already wired in `src/App.tsx`; this build does not edit
shared files. If no hub card points at the route yet, open it directly (see
Gaps).

## Files

```text
src/arcade/
  ZeroDayMap.tsx              # campaign shell + Phaser crisis map scene
  zero-day-map.ts             # 12 levels, network rules, twists, scoring
  zero-day-map-progress.ts    # localStorage, BOM import/export, merge/replace
  zero-day-map.css            # map, board, dialogs, 390/768/1440
tests/unit/
  zero-day-map.test.ts        # levels, clock, twists, scoring (31 tests)
  zero-day-map-progress.test.ts # unlock, stars, BOM, validation, merge (17 tests)
qa/evidence/zero-day-map/     # 390/768/1440 screenshots + axe report
```

## Loop

1. **Map.** 12 incident nodes in 3 chapters. Each node shows state (locked /
   current / completed), 0–3 stars and the best score. The first unlocked,
   unfinished incident is marked current; the final board unlocks after all 12.
2. **Brief.** One card with the incident name, the active twist chip and three
   numbers: seeds (⚠), budget (⏱), three-star threshold (★). The brief and hint
   are visually hidden and wired through `aria-describedby`; the visible HUD
   stays icon-first. `▶` starts, the map icon returns.
3. **Run.** The Phaser scene keeps the infection map, the four role tokens and
   the minute clock. Place roles by drag or keys `1–4`, select nodes with arrows,
   then act:
   - `I` isolate (4 min) — cuts links, keeps the node infected
   - `P` patch (6 min) — protects a clean node
   - `R` restore (5 min) — requires isolation, removes infection
   - `E` role action — scan (SOC, 2 min), cascade (engineer, 9 min), seize
     (lawyer, 2 min), calm (comms, 2 min)
   - `N` next pulse — the clock jumps to the next infection tick
   Pulses spread one target (two later), respect shields and isolation, and are
   deterministic. The run ends when no source is active and the chapter's secure
   nodes are closed, or when time / the reserve / the network is lost.
4. **Result.** Score, stars, minutes left and red nodes. Win → next incident,
   retry, or map; loss → retry or map. Level 12 goes to the board.
5. **Board.** 36-star ledger, total best score, per-chapter star rows. No
   dialogue, no report form.

## Twists (one per chapter)

| Chapter | Twist | Rule |
| --- | --- | --- |
| 1. Обнаружение | Hidden backup | `backup` is invisible until a SOC scan. It is a spread target; if infected the run is lost. It must be isolated or patched to count as secure. |
| 2. Реакция | Supply chain | `vendor` exists only in incidents 5–8 and 12. It cannot be patched, restored, calmed or cascaded. It must be isolated or seized. While it is infected and active every pulse gets **+1 quota**. Seizing clears its payload. |
| 3. Последствия | Insider | `insider` exists only in incidents 9–12. On its flip tick it becomes infected and re-opens one node: the last restored node if possible, otherwise the highest-risk clean node. Isolate or patch it before the flip, or seize it with the lawyer (allowed before infection). It is a secure node. |

Incident 12 (`Совет`, boss) combines all three and ends on the final board.

## Scoring

Score is 0–100 and is computed only on a win:

```text
score = 40
      + round(35 * clamp((budget - minutes) / (budget - par), 0, 1))
      + (clean ? 25 : 0)
```

- `par` is the level's minimum clean action cost; finishing at par gives 35/35.
- A contained win can reach 75 at best → 2 stars; **three stars require a clean
  network** and a pace at or near par.
- Stars: `≥ 85` → 3, `≥ 65` → 2, otherwise 1. A loss is 0.
- Best score and best stars are stored per incident; total best score is shown
  in the header and on the board (max 1200).

## Progress

- Key: `skillforge.zero-day-map.v1` (`localStorage`).
- Stored per level: `status`, `stars`, `bestScore`, `attempts`, `completedAt`.
- Unlock is derived: level 1 is always open, level N opens after N−1 is
  completed. A completed level stays playable even if an imported file has a gap
  in the chain.
- Trophies are derived: first incident, each chapter, board cleared, 36 stars.
- **Export**: `skillforge-zero-day-map-progress.json`, UTF-8 with BOM, pretty
  JSON, fresh timestamp.
- **Import**: accepts a file with or without a BOM, rejects files over 1 MB in
  the UI, validates schema/app/slice, level keys 1–12, status, integer stars
  0–3, score 0–100, attempts, dates, then offers **СЛИТЬ** (max stars/score,
  completed wins, attempts max) or **ЗАМЕНИТЬ** (validated file replaces local).
- **Reset** clears the key and writes an empty campaign after confirmation.

## Responsive / accessibility

- Verified at 390×844, 768×1024, 1440×900: no horizontal overflow, map and board
  both fit.
- axe-core (WCAG 2.0/2.1/2.2 A+AA tags) on map, brief, play, seeded map and board
  at all three widths: **0 violations**; the report is in
  `qa/evidence/zero-day-map/axe.json`.
- Reduced motion: `data-motion="reduced"` disables the current-node pulse, modal
  animation and all Phaser tweens/particles/shake; the CSS media query also
  shortens transitions.
- Icon-first HUD: controls use SVG or glyph marks with `aria-label`; no visible
  sentence in the HUD. Briefs, hints and failure explanations stay in hidden
  text for screen readers. The expandable key legend uses key caps only.
- Keyboard: arrows select, `I/P/R/E/N` act, `1–4` assign roles, `Esc` clears the
  canvas selection or closes a dialog. Modals move focus to their first control
  and return it on close.
- Sound is procedural WebAudio (oscillators only) and can be muted; the choice is
  local to the session.

## Verification

```bash
npx vitest run tests/unit/zero-day-map.test.ts tests/unit/zero-day-map-progress.test.ts
npm run build
```

Current result: **48 tests passed**, TypeScript + Vite build passed. Browser
evidence and axe output were produced from the built `dist` with Playwright +
axe-core at the three widths.

## Gaps

- No human playtests yet; difficulty and feel are tuned from rules and tests,
  not from five players. Public evidence is not claimed beyond the screenshots.
  The boss is proven winnable as a contained 2-star run (lawyer rush, 20/50
  minutes); a clean 3-star boss run is still open.
- The final board is a summary ledger, not the GAME-DESIGN "dialogue with the
  board". There is no question/answer scene.
- Achievements are stored and exported but not displayed anywhere.
- No score breakdown or per-action history; only best score and attempts.
- Modals move focus to the first button and restore focus on close, but Tab is
  not fully trapped inside the dialog.
- Mobile canvas labels are still small (7.5 px at 390); the DOM map, board and
  controls are the accessible path.
- The arcade route has no hub card in the shared `App.tsx`; this build avoided
  shared-file edits, so discovery is direct-link only.
- Progress schema is v1 only. Unknown fields are dropped on import; there is no
  migration UI beyond tolerant field defaults.
- iOS Safari audio unlock and screen-reader behavior on a physical device were
  not tested.

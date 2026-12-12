# Crisis Bridge — arcade prototype evidence

- Date: 2026-12-13
- Scope: 3-level Phaser 4 vertical slice, not routed in `App.tsx`
- Source content: `src/games/crisis-bridge/levels.ts` (first three scenarios)
- Files: `src/arcade/CrisisBridgeGame.tsx`, `src/arcade/crisis-bridge-game.ts`, `src/arcade/crisis-bridge-game.css`, `tests/unit/crisis-bridge-game.test.ts`
- This is prototype evidence, not a 12-level quality-gate review. No human playtests yet.

## Automated checks

- Targeted typecheck: PASS (temporary isolated tsconfig containing only this slice; removed after the check)
- Targeted lint: PASS (`npx oxlint src/arcade/CrisisBridgeGame.tsx src/arcade/crisis-bridge-game.ts tests/unit/crisis-bridge-game.test.ts`)
- Unit: 17/17 PASS (`tests/unit/crisis-bridge-game.test.ts`)
- Isolated production build: PASS (temporary preview entry; removed after the check), 1,998 kB / 539 kB gzip (Phaser + React)
- Browser smoke: 0 console errors, 0 page errors (temporary preview harness, removed)
- Axe AA (wcag2a/aa, wcag21aa, wcag22aa): 0 violations on brief, room and result at 1440×900 and 390×844
- Keyboard-only: PASS (role keys, tab to fact, Enter, B, N, R, M)
- Reduced motion: PASS (`prefers-reduced-motion: reduce`, no Phaser effects, no CSS animation)
- No horizontal scroll: 1440/900, 768/1024 and 390/844 all `scrollWidth === clientWidth`
- Touch targets checked: back/sound 44px, fact cards 56px, bridge button 44px, next minute 48–52px

### Repository-wide status (not caused by this slice)

- `npm run build` currently fails in unrelated in-progress files: `BridgeGapGame.tsx` (duplicate `playIntro`), `MLFlowPipe.tsx`, `CivicStackGame.tsx`, `LegacyMaze.tsx`, `FlowFactoryGame.tsx`.
- `npm run test` (full suite) is 610/612; two unrelated timeouts in `domain-detective.test.ts` and `learning-loop-game.test.ts`.
- `npm run lint` (full repo) has one pre-existing error in `BridgeGapGame.tsx`; this slice's files are clean.

## Screenshots

- `desktop-brief.png`, `desktop-room.png`, `desktop-drag.png`, `desktop-minute-two.png`, `desktop-result.png`, `desktop-fail.png`, `desktop-campaign-finish.png`
- `tablet-brief.png`, `tablet-room.png`, `tablet-room-full.png`
- `mobile-brief.png`, `mobile-room.png`, `mobile-room-full.png`
- `desktop-reduced.png`

## Game Feel (0–14)

| Criterion | Score | Why |
| --- | ---: | --- |
| World | 2 | Incident room, service topology, three named roles, physical bridge deck |
| Verb | 2 | Drag a fact from a role dossier into the shared bridge |
| Launch | 2 | “В комнату” starts; “Следующая минута” pulses the map and changes health |
| Goal | 2 | Three spans close the bridge and the map visibly recovers |
| Juice | 2 | Wave rings, scan line, damage numbers, heal packets, confetti, lamps, Web Audio |
| Action before reading | 2 | ~25-word brief, first fact available immediately, direct action |
| Replay | 1 | Stars and best total, but the optimal route is mostly linear |
| **Total** | **12 / 14** | |

## Gaps

1. Not routed in `App.tsx`; no map hub, chapters, boss, JSON export/import or `games.registry.json` entry.
2. Only 3 of 12 levels; each is a 60-second vertical slice.
3. Drag is HTML5 from the React role panel to the HTML bridge, not Phaser pointer drag. Touch uses tap + “В мост”, which can require a short scroll on 390px.
4. The incident “spread” is a deterministic wave over node HP, not a per-service risk graph.
5. Replay value is efficiency-based (minutes, withheld facts, mistakes), not a different solution path.
6. No human playtests, performance trace, or screen-reader session yet.

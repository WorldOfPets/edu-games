# Parallel development board

Updated: 2026-12-12

Eleven games are integrated into the hub. The next three are being built as
game-first modules in `skillforge/src/games/`.

| Game | Folder | Status | Route |
| --- | --- | --- | --- |
| Signal / Noise | `skillforge/src/` | internal SHIP (92/100) | `#/` |
| Prompt Forge | `skillforge/src/prompt-forge/` | MVP, gate BLOCK | `#/prompt-forge` |
| Zero Day: Office | `skillforge/src/games/zero-day/` | MVP, automated green | `#/games/zero-day` |
| Archipelago | `skillforge/src/games/archipelago/` | MVP, automated green | `#/games/archipelago` |
| Product Pulse | `skillforge/src/games/product-pulse/` | MVP, automated green | `#/games/product-pulse` |
| ML Flow | `skillforge/src/games/ml-flow/` | MVP, automated green | `#/games/ml-flow` |
| Legacy Maze | `skillforge/src/games/legacy-maze/` | MVP, automated green | `#/games/legacy-maze` |
| Flow Factory | `skillforge/src/games/flow-factory/` | MVP, automated green | `#/games/flow-factory` |
| Data Detective | `skillforge/src/games/data-detective/` | MVP, automated green | `#/games/data-detective` |
| Bridge the Gap | `skillforge/src/games/bridge-the-gap/` | MVP, automated green | `#/games/bridge-the-gap` |
| Crisis Bridge | `skillforge/src/games/crisis-bridge/` | MVP, automated green | `#/games/crisis-bridge` |
| Comms Relay | `skillforge/src/games/comms-relay/` | in progress | `#/games/comms-relay` |
| Tiny Machine | `skillforge/src/games/tiny-machine/` | in progress | `#/games/tiny-machine` |
| Logic Gate Lab | `skillforge/src/games/logic-gate-lab/` | in progress | `#/games/logic-gate-lab` |

## Module contract

```text
src/games/<slug>/
  GameApp.tsx    # default export, self-contained
  levels.ts      # 12 levels, 3 chapters × 4
  engine.ts      # pure deterministic simulation
  progress.ts    # localStorage + JSON merge/validation
  types.ts
  styles.css     # scoped prefix
  README.md
tests/unit/<slug>.test.ts
```

Rules for parallel agents:

- Do not edit `src/App.tsx`, `src/index.css`, `package.json`, or another game.
- Reuse tokens/classes from `src/index.css`.
- Route prefix `#/games/<slug>`.
- Progress key `skillforge.<slug>.v1`.
- No new dependencies, network calls, API keys, PII, or real LLM calls.
- Run only the module's unit test while other agents work.

## Integration checklist

- [x] Lazy routes in `src/App.tsx`
- [x] Hub cards on Signal / Noise
- [x] `document.title` per route
- [x] Unit tests per module
- [x] E2E smoke for all routes
- [x] Screenshots 390 / 768 / 1440
- [x] axe WCAG 2.2 AA
- [x] Registry statuses
- [x] Root GitHub Actions workflow
- [ ] 5 human playtests per game (public release gate)

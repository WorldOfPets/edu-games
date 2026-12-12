# Flow Factory — QA evidence

Date: 2026-12-12
Route: `#/games/flow-factory`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 23 tests (`tests/unit/flow-factory.test.ts`).
- E2E: hub + level 1 render (`tests/e2e/games.spec.ts`).
- E2E flow: level 1 shift survives the supplier event, 97/100, 3 stars
  (`tests/e2e/wave2.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no horizontal overflow.
- Typecheck, lint, build: PASS (portfolio-wide).

## Game

- 12 missions, 3 chapters × 4: line, failure, scale.
- Fixed factory map with 4 stations; 8 resources, 20 events.
- Decisions: machines, buffers, staffing, energy, event reactions.
- Deterministic 60-minute tick simulation: throughput, WIP, utilization,
  queue, energy cost, scrap.
- Targets: throughput, cost, scrap, event losses, WIP.
- Final boss «Мегафабрика»: 4–5 decisions.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/1440-result.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

`axe.json` has raw axe results and overflow measurements.

## Known gaps

- 12-tick warm-up: the first measured minute starts after the line is warm.
- Scrap is a final yield, not per-operation.
- Event losses use isolated single-event replays; levels keep events apart.
- Materials are modelled through station throughput, not a separate inventory.
- No audio, settings or hint toggle.

## Required before public launch

1. 5 human playtests, including the boss.
2. Production/logistics reviewer for queueing and cost assumptions.
3. Manual screen-reader pass.
4. Deploy and re-test the GitHub Pages URL.

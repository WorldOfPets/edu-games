# Archipelago — QA evidence

Date: 2026-12-12
Route: `#/games/archipelago`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 27 tests (`tests/unit/archipelago.test.ts`).
- E2E: hub + level 1 render, no page errors (`tests/e2e/games.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no horizontal overflow.
- Typecheck, lint, build: PASS (portfolio-wide).

## Simulation

- 12 levels, 3 chapters × 4, “Чёрная пятница” boss.
- Fixed island map, workload, budget, SLA target, 3–5 decisions per level.
- Deterministic model: capacity, cache hit rate, zone loss, queueing, failover,
  consistency, on-call, backups.
- Score: SLA 50 + economy 20 + resilience 18 + simplicity 12.
- SLA failure gives 0 stars and does not unlock the next island.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

`axe.json` contains raw axe results and overflow measurements.

## Known gaps

- RTO/RPO are SLA gates but add no separate score points.
- Incidents are a deterministic worst case, not a minute-by-minute queue.
- No audio, settings or per-level hint toggle.

## Required before public launch

1. 5 human playtests, including levels 1–3 and the boss.
2. Difficulty balance: verify that the first three levels teach the model
   without turning into a checklist.
3. Manual screen-reader pass.
4. Deploy and re-test the GitHub Pages URL.

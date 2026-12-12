# Legacy Maze — QA evidence

Date: 2026-12-12
Route: `#/games/legacy-maze`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 19 tests (`tests/unit/legacy-maze.test.ts`).
- E2E: hub + level 1 render (`tests/e2e/games.spec.ts`).
- E2E flow: audit plan passes, 98/100, 3 stars, next level unlocked
  (`tests/e2e/wave2.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no horizontal overflow.
- Typecheck, lint, build: PASS (portfolio-wide).

## Game

- 12 levels, 3 chapters × 4: audit, migration, compliance.
- 3 legacy systems with dependencies and wave-order conflicts.
- 40 decisions; real RU product archetypes: 1С:ERP, 1С:WMS, 1С:Шина,
  Postgres Pro, Astra Linux SE, Yandex Cloud, GigaChat, КриптоПро CSP.
- Metrics: migration risk, downtime, cost, compliance, team load.
- Final boss «Госкомиссия»: 5 decisions.
- Score includes rationale quality; star caps for unresolved breaches.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/1440-result.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

`axe.json` has raw axe results and overflow measurements.

## Known gaps

- Vendor capabilities and legal statements are educational archetypes, not
  procurement or legal advice.
- The map models system-level dependencies, not a full CMDB/data lineage.
- No audio, settings or hint toggle.

## Required before public launch

1. 5 human playtests, including levels 1–3 and the boss.
2. Architect review of migration waves and vendor assumptions.
3. Legal review of 152-ФЗ / 187-ФЗ statements.
4. Manual screen-reader pass.
5. Deploy and re-test the GitHub Pages URL.

# ML Flow — QA evidence

Date: 2026-12-12
Route: `#/games/ml-flow`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 16 tests (`tests/unit/ml-flow.test.ts`).
- E2E: hub + level 1 render (`tests/e2e/games.spec.ts`).
- E2E flow: level 1 pipeline passes 3/3 tests, 80/100, 3 stars
  (`tests/e2e/wave2.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no horizontal overflow.
- Typecheck, lint, build: PASS (portfolio-wide).

## Game

- 12 levels, 3 chapters × 4: data, model, production.
- 8 synthetic datasets, 36 test cases, 4-slot pipeline builder
  (data → features → model → metric).
- Leakage traps: imputation by target, duplicate rows across train/test,
  ID as a feature.
- Score: quality 40%, robustness 25%, cost 20%, explainability 15%.
- Final boss: 5 slots, launch + monitoring + rollback.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/1440-result.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

`axe.json` has raw axe results and overflow measurements.

## Known gaps

- The simulator evaluates decisions, not real ML training.
- Attempts count every run; only passing runs update best score/stars.
- No audio, settings or hint toggle.

## Required before public launch

1. 5 human playtests, including the boss.
2. ML practitioner review of leakage and metric explanations.
3. Manual screen-reader pass.
4. Deploy and re-test the GitHub Pages URL.

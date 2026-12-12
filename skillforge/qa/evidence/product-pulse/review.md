# Product Pulse — QA evidence

Date: 2026-12-12
Route: `#/games/product-pulse`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 22 tests (`tests/unit/product-pulse.test.ts`).
- E2E: hub + level 1 render, no page errors (`tests/e2e/games.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no horizontal overflow.
- Typecheck, lint, build: PASS (portfolio-wide).

## Content

- 12 levels, 3 chapters × 4, board-room boss.
- 37 decisions, 111 options; deterministic effects on MRR, activation,
  retention, CAC, LTV, capacity, evidence and trust.
- Final level requires a short decision rationale; scoring is a structural
  rubric, not semantic AI grading.
- Concrete Russian copy, fictional “Смена” product and synthetic metrics.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

`axe.json` contains raw axe results and overflow measurements.

## Known gaps

- Exported `attempts` counts successful completions, not failed in-session runs.
- Boss rationale is structural and deterministic.
- No audio or settings panel.

## Required before public launch

1. 5 human playtests, including levels 1–3 and the boss.
2. Sanity-check the unit-economics model with a product/finance reviewer.
3. Manual screen-reader pass.
4. Deploy and re-test the GitHub Pages URL.

# Bridge the Gap — QA evidence

Date: 2026-12-12
Route: `#/games/bridge-the-gap`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 25 tests (`tests/unit/bridge-the-gap.test.ts`).
- E2E: hub + level 1 render, no page errors (`tests/e2e/games.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no page overflow.
- Typecheck, lint, build: PASS.

## Game

- 12 levels, 3 chapters × 4 + council boss.
- Audiences: engineer, product, finance, client.
- Formats: 5 minutes, no jargon, one slide, email.
- 7–9 message blocks per level; pick 3–5 under time/attention budgets.
- Deterministic retelling from selected blocks, unexplained jargon, audience
  fit and explicit ask.
- Score: fidelity 34%, usefulness 26%, trust 24%, clarity 16%.
- Boss requires engineer fidelity, finance usefulness and client trust ≥ 80.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

## Known gaps

- Russian only; the plan's RU/EN requirement is not implemented.
- «5 минут» and «один слайд» are modeled as budgets, not a real timer/slide.
- Export attempts counts successful completions only.
- Game Feel 6/14: the retelling is deterministic and interesting, but the
  screen is still a form + briefing. Needs an audience character and dialogue.

## Required before public launch

1. 5 human playtests.
2. Communication/editorial review of audience assumptions.
3. English mode for at least the first chapter.
4. Game-feel pass: character, spoken retelling, objection as a scene.
5. Manual screen-reader pass.

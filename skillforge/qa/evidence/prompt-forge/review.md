# Prompt Forge — QA evidence

Date: 2026-12-12
Route: `#/prompt-forge`
Mode: **arcade / laboratory** (replaces the dashboard UI)

## Status

**Automated floor green. Quality gate still BLOCK: 0/5 human playtests.**

## What changed

The first version was a form: choose modules, press tests, read a report. It
worked but felt like a trainer. The arcade version makes the same content a
game:

- a lab map with 12 tests and an agent;
- three gates per level, each a real request;
- module blocks assembled into an instruction;
- a visible run: the agent walks, gates open or close;
- failure names the exact gate and reason;
- win = confetti, stars, next level;
- mobile keeps the agent and vertical gates.

Game Feel Index: **12/14** (was ~4/14). Reference: Blockly Games, ~13/14.

## Automated checks

- Unit: 16 prompt tests (`tests/unit/prompt-engine.test.ts`,
  `tests/unit/prompt-progress.test.ts`).
- E2E: 4 arcade scenarios (`tests/e2e/prompt-forge.spec.ts`):
  level 1 pass, failure → fix, export/import, mobile overflow.
- axe WCAG 2.2 A/AA: 0 violations on map and level 1 (`axe-arcade.json`).
- 390×844 and 768×1024: no horizontal overflow.
- Build: lazy `PromptForgeArcade` chunk 49.95 KB / 13.81 KB gzip.

## Screenshots

- `screenshots/arcade-map-1440.png`
- `screenshots/arcade-level-1440.png`
- `screenshots/arcade-result-1440.png`
- `screenshots/arcade-map-390.png`
- `screenshots/arcade-level-390.png`
- `screenshots/arcade-level-768.png`

## Gate blockers

1. 5 human playtests.
2. Review of module wording and perceived realism.
3. Manual screen-reader pass.
4. Decide whether drag-and-drop modules are needed for the full game feel.

The old dashboard screenshots remain in `screenshots/` for history, but new
evidence is the `arcade-*` set.

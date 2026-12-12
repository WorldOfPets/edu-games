# Zero Day: Office — QA evidence

Date: 2026-12-12
Route: `#/games/zero-day`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

The game is playable end to end and integrated into the hub. It is not public-launch
approved until human playtests and specialist reviews are done.

## Automated checks

- Unit: 19 tests (`tests/unit/zero-day.test.ts`).
- E2E: hub + level 1 render, no page errors (`tests/e2e/games.spec.ts`).
- Level 1 smoke: 2 roles + best decisions → 99/100, 3 stars, progress saved.
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no horizontal overflow.
- Typecheck, lint, build: PASS (portfolio-wide).

## Content

- 12 incidents, 3 chapters × 4, five-decision crisis board as the boss.
- 4 roles with hidden facts; 2–3 role slots per incident.
- 3–5 decisions per incident, 3 options each.
- Metrics: severity, data loss, downtime, regulatory risk, reputation.
- Final level synthesizes detection, response and consequences.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

`axe.json` contains the raw axe results and overflow measurements.

## Required before public launch

1. 5 human playtests, including levels 1–3 and the boss.
2. Legal review of 152-ФЗ / 187-ФЗ wording and timing.
3. Incident-response specialist review of the playbook.
4. Manual screen-reader pass on hub, decision flow and result.
5. Deploy and re-test the GitHub Pages URL.

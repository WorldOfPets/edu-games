# Crisis Bridge — QA evidence

Date: 2026-12-12
Route: `#/games/crisis-bridge`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 20 tests (`tests/unit/crisis-bridge.test.ts`).
- E2E: hub + level 1 render, no page errors (`tests/e2e/games.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no page overflow.
- Typecheck, lint, build: PASS.

## Game

- 12 scenarios, 3 chapters × 4 + «3 часа ночи» boss.
- Hotseat on one device: engineer, incident commander, communications/legal.
- Each role sees different metrics, logs, runbook and constraints.
- Facts must be handed to the shared bridge; unshared facts stay hidden.
- Deterministic timeline, 3–5 decisions, service health, data loss,
  regulatory risk, trust and time.
- Final boss combines all roles under 15 minutes.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

## Known gaps

- No real multiplayer; hotseat only (MVP as planned).
- No network/architecture map; the incident is a dashboard.
- No audio or voice.
- Game Feel 5/14: roles and timer are strong, but the screen is a dense dashboard.

## Required before public launch

1. 5 human playtests.
2. Incident-response specialist review of escalation and regulator timing.
3. Game-feel pass: service map, spreading incident, drag facts, role handoff.
4. Manual screen-reader pass.

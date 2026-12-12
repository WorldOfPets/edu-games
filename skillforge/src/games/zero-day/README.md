# Zero Day: Office

Incident-response game: 12 incidents in one shift at the fictional logistics company «Северный Ветер», 3 chapters of 4, 49 decisions, four roles, five-decision crisis board.

## Routes
`#/games/zero-day` · `#/games/zero-day/play/1`…`/12`

## Files
`GameApp.tsx` · `levels.ts` · `engine.ts` · `progress.ts` · `tests/unit/zero-day.test.ts`

## Loop
- 3–5 decisions per incident, three options each. Every option moves severity, data loss, downtime, regulatory risk or reputation, clamped to 0–100.
- 2–3 of four roles (SOC, engineer, lawyer, communications) are active; roles reveal facts and gate strong options.
- Deterministic clock with an overtime penalty of up to 12 points.
- Score = decisions 45 + roles 10 + communication 15 + compliance 15 + outcome 15; stars 85/65/45. Zero stars leaves the next incident locked.

## Progress
Key `skillforge.zero-day.v1` (slice `games['zero-day']`, registry id `zero-day-office`). Import: BOM, 1 MB limit, schema/ids/stars/score/`state`, merge or replace; foreign slices rejected. Export `skillforge-zero-day-progress.json`.

## Tests
19 unit tests. axe WCAG 2.2 A/AA: 0 on hub/level 1; 390×844 and 768×1024 without horizontal overflow.

## Game Feel: 5/14
- 0/5 playtests; gate not opened.
- 152-ФЗ / 187-ФЗ wording and the IR playbook need specialist review.
- Import accepts only the `zero-day` slice.
- No audio.

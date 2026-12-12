# Data Detective — QA evidence

Date: 2026-12-12
Route: `#/games/data-detective`

## Status

**Automated floor green. Quality gate not opened: 0/5 playtests.**

## Automated checks

- Unit: 37 tests (`tests/unit/data-detective.test.ts`).
- E2E: hub + level 1 render, no page errors (`tests/e2e/games.spec.ts`).
- axe WCAG 2.2 A/AA: 0 violations on hub and level 1.
- Mobile 390×844, tablet 768×1024: no page overflow.
- Typecheck, lint, build: PASS.

## Game

- 12 levels, 3 chapters × 4 + court boss.
- 3 fictional databases (41, 33, 40 rows), 4–5 tables each.
- Query builder over a deterministic SQL subset: SELECT, aggregates,
  INNER/LEFT JOIN, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT.
- Dirty data: NULLs, duplicate order keys, mixed dates, outliers, stale logs.
- Scoring: checks 45, evidence 15, dossier 40; false accusation blocks the case.
- localStorage `skillforge.data-detective.v1`, JSON merge/replace, 11 achievements.

## Screenshots

- `screenshots/1440-hub.png`
- `screenshots/1440-level1.png`
- `screenshots/768-level1.png`
- `screenshots/390-level1.png`

## Known gaps

- Teaching SQL subset only: no OR, aliases, CASE, CTEs, unions, nested subqueries.
- In-level query draft and solved checks are not persisted across reload.
- LEFT JOIN and LIKE are available but not required by authored checks.
- Game Feel 6/14: it is a workbench, not yet a detective game.

## Required before public launch

1. 5 human playtests.
2. SQL practitioner review of the subset and errors.
3. Game-feel pass: schema as a map, queries as blocks, evidence as objects.
4. Manual screen-reader pass.

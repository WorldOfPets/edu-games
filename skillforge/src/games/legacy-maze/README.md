# Legacy Maze

Migration game: «Северный контур» moves three legacy systems to Russian products through waves, stack and rollback; level 12 is a five-decision commission.

## Routes
`#/games/legacy-maze` · `#/games/legacy-maze/play/:level` (1–12)

## Files
`GameApp.tsx` · `levels.ts` · `engine.ts` · `progress.ts` · `tests/unit/legacy-maze.test.ts`

## Loop
- 12 levels, 3 chapters of 4, 40 decisions; 3 per level, 4 in pilot and integration, 5 in the boss.
- Dependencies: «Орион» → warehouse and EDI, warehouse → EDI. A consumer moved before its source raises an incident.
- Metrics: risk, downtime, cost, compliance, team load. A check passes only if a chosen option carries its tag; a breach or failed check caps at 2 stars, two breaches at 1.
- Score = risk 25 + downtime 20 + cost 20 + compliance 25 + rationale 10; stars 85/68/48. The test brute-forces a ≥85 path per level.

## Progress
Key `skillforge.legacy-maze.v1`. Import: BOM, schema/game/levels/stars/score/attempts/completion, merge (max result, achievements) or replace.

## Tests
19 unit tests. axe WCAG 2.2 A/AA: 0 on hub/level 1; 390×844 and 768×1024 without horizontal overflow.

## Game Feel: 5/14
- 0/5 playtests; gate not opened.
- Vendors are teaching archetypes, not procurement or legal advice.
- The map shows system dependencies, not a CMDB or data lineage.
- No audio, settings or per-level hints.

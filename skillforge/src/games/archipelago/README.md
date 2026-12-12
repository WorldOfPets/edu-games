# Archipelago

Cloud-architecture game: pick a build for a fixed island map, run a deterministic failure model, and get scored on SLA, cost, resilience and complexity.

## Routes
`#/games/archipelago` · `#/games/archipelago/play/:level` (1–12)

## Files
`GameApp.tsx` · `levels.ts` · `engine.ts` · `progress.ts` · `tests/unit/archipelago.test.ts`

## Loop
- 12 levels, 3 chapters of 4; each fixes a workload, SLA target, budget and 3–5 decisions.
- Capacity is the tighter of app and DB capacity adjusted by cache hit rate; a failure domain is the weakest layer in the chain.
- Incidents: zone loss, stampede, queue loss, failover, consistency, on-call, backup.
- Score = SLA 50 + economy 20 + resilience 18 + simplicity 12. A failed SLA caps the score at 45, gives 0 stars and leaves the next island locked.

## Progress
Key `skillforge.archipelago.v1`. Import: BOM, schema/game/level/stars/score/attempts, merge (max stars/score, completed precedence, achievements) or replace. Eight achievements.

## Tests
27 unit tests. axe WCAG 2.2 A/AA: 0 on hub/level 1; 390×844 and 768×1024 without horizontal overflow.

## Game Feel: 7/14
- 0/5 playtests; gate not opened.
- RTO/RPO are SLA gates only and add no separate score.
- Demand is an illustrative seeded profile; incidents use worst-case multipliers, not a minute-by-minute queue.
- No audio, settings or per-level hints.

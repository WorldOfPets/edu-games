# Flow Factory

Production-line game: configure a fixed line, run a deterministic one-hour shift, answer events; scored on throughput, efficiency, resilience and cost.

## Routes
`#/games/flow-factory` · `#/games/flow-factory/play/:level` (1–12)

## Files
`GameApp.tsx` · `levels.ts` · `engine.ts` · `progress.ts` · `tests/unit/flow-factory.test.ts`

## Loop
- 12 missions, 3 chapters of 4; each fixes a 4–6 station line, budget, target and 3–5 decisions.
- 60 one-minute ticks after a 12-tick warm-up; stations run downstream-first, recording blocking, starvation, queues, WIP.
- The lowest built capacity is the bottleneck; a wrong choice leaves it below target.
- Checks: throughput, cost, scrap, isolated event losses. A failed check gives 0 stars, no next mission.
- Score = throughput 35 + efficiency 20 + resilience 20 + cost 25; stars 88/72.

## Progress
Key `skillforge.flow-factory.v1`. Import: BOM, schema/game/levels/stars/score/attempts, merge (best result) or replace.

## Tests
23 unit tests. axe WCAG 2.2 A/AA: 0 on hub/level 1; 390×844 and 768×1024 without horizontal overflow.

## Game Feel: 10/14
- 0/5 playtests; gate not opened.
- The 12-tick warm-up is a convention, not a visible phase.
- Scrap is a final-station yield; event losses are isolated replays, not overlapping events.
- Materials use station throughput, no separate inventory; no audio, settings, hints.

# Crisis Bridge

Hotseat incident game: one device, three roles, one clock. The engineer sees telemetry, the commander the runbook, communications/legal the status page, SLA and regulator limits.

## Routes
`#/games/crisis-bridge` · `#/games/crisis-bridge/play/1`…`/12`

## Files
`GameApp.tsx` · `levels.ts` · `engine.ts` · `progress.ts` · `tests/unit/crisis-bridge.test.ts`

## Loop
- 12 scenarios, 3 chapters of 4, 3–5 decisions.
- Fact belongs to one role and is not rendered for others; handoffs cost minutes, a useful one opens a stronger action, noise costs time, harmful moves metrics.
- A shift fails on an unaccepted decision, health <50, trust <30, data loss >75, regulatory risk >85 or overtime.
- Score = recovery 30 + time 10 + escalation 15 + communication 20 + bridge 10 + damage 15; stars 82/66/50. Boss «3 часа ночи»: 15 minutes, five decisions.

## Progress
Key `skillforge.crisis-bridge.v1`. Import: BOM, schema/slice/ids/stars/score/attempts/`state`, merge or replace.

## Tests
21 unit tests. axe WCAG 2.2 A/AA: 0 violations at 390 px on the hub, game screen and both dialogs; 390×844 and 768×1024 without horizontal overflow.

## Game Feel: 5/14
- 0/5 playtests; gate not opened.
- 152-ФЗ timing and press wording need legal review.
- Hotseat only; no async codes or WebRTC.
- The screen is a dense dashboard, not a service map.
- Import accepts only the `crisis-bridge` slice.

# Anti-slop review — Signal / Noise

Date: 2026-12-12
Reviewer: implementation pass

## Score: 2/10 (pass)

| Area | Result |
| --- | --- |
| Copy | Concrete cases; no generic AI throat-clearing. Hero is editorial, not a template. |
| UI | Warm paper/dark shell, terracotta action, mono labels; no purple gradient, glass, blobs, emoji icons, or three-card marketing wall. |
| Game | Real decisions with a 3-check budget; checks reveal evidence; wrong diagnosis explains the contradiction. Not a quiz with stars. |
| Code | Strict TS, no `any`, no console logs; tests cover scoring, progress, levels; E2E covers level flow, reload, export/import, mobile overflow. |
| Evidence | Rendered screenshots at 390/768/1440; axe 0 violations; real E2E output. |

## Notes

- The hero line «Данные не врут. Люди — да.» is intentionally sharp. It is
  specific to the game's subject and is backed by the cases; it is not generic
  "unlock your potential" copy.
- Some chart ticks use rounded thousands; the chart title carries the unit.
- The final boss adds a follow-up decision rather than more text.

## Verdict

No structural slop found. Keep the quality gate blocked only for missing
external playtests, not for content/UI slop.

# Prompt Forge — playtests (in progress)

Date: 2026-12-12

## External playtests

**0 / 5 completed.** Gate remains BLOCK.

## Automated checks

- 27 unit tests pass.
- 7 E2E tests pass for both games.
- Prompt Forge level 1 pass, failure→fix, export/import, mobile overflow.
- Level 12 boss: selected role + hierarchy + order_lookup + refund + guardrail;
  result 100/100, 3 stars.
- All 12 Prompt Forge levels render without page errors.
- axe: 0 WCAG 2.2 A/AA violations on level 1.

## What to test with humans

- Does the player reason about the cases or just match module names?
- Is the difference between "role", "hierarchy" and "guardrail" clear?
- Is 3–5 slots a meaningful budget or a checklist?
- Does the failure reason teach the next attempt?
- Is the final boss fair without a hint?

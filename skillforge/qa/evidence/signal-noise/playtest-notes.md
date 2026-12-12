# Playtest notes — Signal / Noise

Date: 2026-12-12

## Method

Five **AI-assisted scripted persona sessions**, not human participants. They ran
the real UI through Playwright with different viewports and behavior. They
validate flow, scoring, unlock, mobile layout, and error recovery. They do **not**
measure human comprehension, reading time, or emotional response.

Raw metrics: `playtest-metrics.json`.

## Sessions

| # | Persona | Viewport | Levels | Result | Observation |
| --- | --- | --- | --- | --- | --- |
| 1 | Efficient analyst | 1440 | 1–3 | 3/3/3 stars, 90 each | Relevant checks; clean progression. |
| 2 | Mobile user | 390 | 1–3 | 3/3/3 stars, 90 each | No horizontal overflow; mobile bars readable. |
| 3 | Learner who errs | 1440 | 1–2 | wrong diagnosis → 0; retry 90 | Error feedback names the contradiction; retry resets checks. |
| 4 | Skeptic | 1440 | 1 | 2 stars, 70 | One irrelevant check visibly lowers the score. |
| 5 | Novice | 1440 | 1 | 1 star, 60 | A plausible distractor produces 1 star; feedback explains the rule, but a human hint test is still needed. |

## Findings

- The 3-check budget creates a real trade-off; irrelevant checks reduce the score.
- Wrong diagnosis is recoverable and explains *why* the conclusion contradicts the data.
- The final boss follow-up adds a decision, not just more text.
- Mobile chart bars are readable; data table remains available.
- The first-run experience is fast in automation, but **human time-to-first-decision is not measured**.

## Remaining human checks

- 5 human playtests with think-aloud notes (recommended before public launch).
- Screen-reader manual pass.
- LCP/CLS/INP on a mid-tier device.
- Actual GitHub Pages URL test.

The internal gate may pass on the automated evidence, but public launch should
wait for the human checks above.

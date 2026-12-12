# Prompt Forge — quality gate (in progress)

Date: 2026-12-12
Preview: http://127.0.0.1:5199/#/prompt-forge (local)

## Verdict

**BLOCK — awaiting playtests.**

The game is playable end to end and the automated floor is green. It is not
public-launch approved: 5 playtests and a human evaluation are still required.

## Scores

| Category | Score |
| --- | ---: |
| Learning and transfer | 17 / 20 |
| Core loop and fun | 16 / 20 |
| Level and content design | 14 / 15 |
| UX, visual, copy | 13 / 15 |
| Accessibility | 15 / 15 |
| Technical and static hosting | 14 / 15 |
| **Total** | **89 / 100** |

Anti-slop: **2/10** (pass).

## Automated evidence

- `typecheck.txt`: PASS
- `lint.txt`: PASS (0 warnings)
- `unit.txt`: 27/27 tests pass (5 files)
- `e2e.txt`: 7/7 Playwright tests pass (both games)
- `build.txt`: PASS; JS 100.7 KB gzip, CSS 6.2 KB gzip
- `axe.json`: 0 WCAG 2.2 A/AA violations on level 1
- `boss-test.txt`: level 12 completed 100/100, 3 stars; all 12 levels render
- `deploy.txt`: `/skillforge/` base simulation for both games
- Screenshots: 1440 hub/config/result; 390/768/1440 game

## What works

- 12 levels, 3 chapters, 3–5 module slots.
- 3 test cases per level; failed tests name the missing/forbidden module.
- Stars based on test runs: 3 stars on first clean run, fewer after retries.
- Progress unlock, best score, achievements, localStorage.
- Separate JSON export/import with merge, BOM handling, schema validation.
- Mobile 390px, keyboard focus, reduced motion, axe 0.
- No backend, accounts, payments, API keys, or real LLM calls.

## Required before public launch

1. 5 playtests, including level 1–3.
2. Human review of prompt-module wording and perceived realism.
3. Manual screen-reader pass.
4. Deploy to GitHub Pages and re-test `/prompt-forge/`.

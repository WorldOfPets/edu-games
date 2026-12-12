# Signal / Noise — quality gate

Date: 2026-12-12
Preview: http://127.0.0.1:5199/#/play/1 (local)
Commit: local working tree

## Verdict

**SHIP WITH CAVEATS — internal gate.**

The automated floor is green and five AI-assisted persona sessions cover
levels 1–3. This is an internal approval, not a claim of human validation.
Public launch should wait for five human playtests, a manual screen-reader pass,
performance measurement, and a real GitHub Pages deployment.

## Scores

| Category | Score |
| --- | ---: |
| Learning and transfer | 18 / 20 |
| Core loop and fun | 17 / 20 |
| Level and content design | 14 / 15 |
| UX, visual, copy | 14 / 15 |
| Accessibility | 15 / 15 |
| Technical and static hosting | 14 / 15 |
| **Total** | **92 / 100** |

Anti-slop: **2/10** (pass; cap not triggered).

## Automated evidence

- `typecheck.txt`: PASS
- `lint.txt`: PASS (0 warnings)
- `unit.txt`: 16/16 tests pass
- `e2e.txt`: 3/3 Playwright tests pass
- `build.txt`: build PASS; JS 86.7 KB gzip, CSS 5.5 KB gzip
- `axe.json`: 0 WCAG 2.2 A/AA violations on level 1 result
- `playtest-metrics.json`: 5 AI-assisted persona sessions
- `progress-export.json`: export fixture; E2E export/import covers round-trip
- `deploy.txt`: GitHub Pages base simulation passed
- Screenshots: 390, 768, 1440 level 1; 1440/390 result; hub

## What works

- 12 levels, 3 chapters, boss follow-up.
- 3-check budget; checks reveal evidence and cost a move.
- Wrong diagnosis gives a specific contradiction and a retry.
- Progress unlock, stars, best score, achievements, localStorage.
- JSON export/import with merge, validation, BOM handling, schema error handling.
- Keyboard focus, reduced motion, mobile layout, chart data table.
- No backend, accounts, payment, API keys, PII, or fake AI.

## Caveats before public launch

1. Five **human** playtests with think-aloud notes.
2. Manual screen-reader pass (axe is necessary, not sufficient).
3. LCP/CLS/INP on a mid-tier device.
4. Actual GitHub Pages deployment and re-test.

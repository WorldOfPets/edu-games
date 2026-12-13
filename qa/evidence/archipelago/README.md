# Archipelago arcade — partial QA evidence

Captured from the real component mounted in a temporary local harness
(the game route is owned by a shared file and was not edited).

## Present

- `screenshots/390-map.png`, `390-level-1.png`, `390-clear.png`,
  `390-boss.png`
- `screenshots/768-map.png`, `768-level-1.png`
- `screenshots/1440-map.png`, `1440-level-1.png`
- `axe.json` — 0 WCAG 2.2 AA violations at 390/768/1440 on map, run and boss
- `build.txt`
- `unit.txt`

## Not present yet

- `review.json` / `review.md` — run `game-quality-gate`.
- `e2e.txt` — component is not routed yet; no Playwright spec added.
- `playtest-notes.md` — needs five human playtests.
- `progress-export.json` — export button and JSON round-trip are unit-tested;
  attach a real exported file during the gate.
- `anti-slop.md` — run `anti-ai-slop` before the gate.

This folder is evidence, not approval.

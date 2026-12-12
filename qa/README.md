# QA evidence

One folder per game:

```text
qa/evidence/<game-id>/
  review.json              # machine-checkable gate summary
  review.md                # human-readable gate report
  screenshots/
    390-level-1.png
    768-level-1.png
    1440-level-1.png
  build.txt
  unit.txt
  e2e.txt
  axe.json
  progress-export.json
  playtest-notes.md
  anti-slop.md
```

Run:

```bash
node .opencode/skills/game-quality-gate/scripts/check-evidence.mjs qa/evidence/<game-id>/review.json
```

Rules:

- Approval needs screenshots, 5 playtests, axe + keyboard pass, and a JSON export/import round-trip.
- Do not edit evidence to pass the script; fix the game.

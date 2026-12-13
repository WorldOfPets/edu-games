# Bridge the Gap Arcade

A 12-level communication game: read the listener, pick 3–5 tiles, and hear the
message come back as a retelling. The canvas owns the characters and the
dialogue; React owns the map, progress and accessible controls.

## Route

- `#/arcade/bridge-gap` — campaign map, then the run. Reload returns to the map.
- `#/` — SkillForge hub.

## Files

- `src/arcade/BridgeGapGame.tsx` — Phaser scene, map, HUD, audio, JSON controls.
- `src/arcade/bridge-gap-arcade.ts` — pure levels, evaluation and scoring.
- `src/arcade/bridge-gap-progress.ts` — storage, validation, merge/replace.
- `src/arcade/bridge-gap.css` — map, run, responsive layout, reduced motion.
- `tests/unit/bridge-gap-arcade.test.ts`, `tests/unit/bridge-gap-progress.test.ts`.
- `tests/e2e/bridge-gap-arcade.spec.ts` — 390/768/1440, axe, boss, JSON, keyboard.

## Loop

1. Pick an unlocked node on the 12-node map.
2. Read the audience and the concern icons.
3. Pick 3–5 tiles: core, support, ask, optional detail.
4. Press `▶` / Space. The listener retells what they heard.
5. A clear retelling pays stars; a miss costs 5 seconds and names one cause.
6. Continue to the next level or return to the map.

### Arc

| Chapter | Levels | Twist |
| --- | --- | --- |
| Ⅰ СЛУШАЙ | 1–4 | The support tile must answer a visible concern icon. |
| Ⅱ ВОЗРАЖЕНИЕ | 5–8 | The listener objects; pick the strong answer, not the comfortable one. |
| Ⅲ СОВЕТ | 9–12 | Two stakeholders with two asks; one message must carry both. |

Level 12 is the boss: two concerns, two asks, a strong answer, five tiles, 75 s.

## Controls

- Click/tap a tile or the numbered DOM dock: select/deselect.
- `1`–`8`: toggle a tile.
- `Space` / `Enter`: explain, then continue.
- `R`: retry the level.
- `M` / `Escape`: back to the map.
- `▶` button: explain / next / retry. `↻`: restart level. Grid icon: map.

Every icon button has an aria label; the DOM dock mirrors the canvas tiles; the
live region announces selections, the retelling, stars and failure.

## Progress

- Storage key: `skillforge.bridge-gap-arcade.v1`.
- Level N unlocks after level N−1 has at least one star; level 1 is always open.
- Per level: `stars` 0–3, `bestScore`, `attempts`, `completedAt`.
- Total stars and the sum of best scores are derived.

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "game": "bridge-gap-arcade",
  "exportedAt": "2026-12-13T10:00:00.000Z",
  "levels": {
    "1": { "stars": 3, "bestScore": 223, "attempts": 1, "completedAt": "2026-12-13T09:00:00.000Z" }
  }
}
```

Import:

- UTF-8 BOM is accepted (export writes one).
- Validates schema, app/game ids, level ids 1–12, star range, integer score and
  attempts, dates, and sequential unlocks. Errors are one phrase.
- **Merge** keeps the best stars/score/attempts and never downgrades.
- **Replace** uses the imported file as-is.
- Export file: `skillforge-bridge-gap-arcade-progress.json`.

Reset is two-step: the first click arms it for 4 seconds.

## Quality notes

- 390×844, 768×1024 and 1440×900 checked; no horizontal overflow.
- axe-core WCAG 2.0/2.1/2.2 A/AA: 0 violations on map, run, clear, failure and
  boss states. Canvas contents are not audited; the DOM dock and live region are
  the accessible path.
- Reduced motion: no Phaser tweens, immediate reveal.
- Keyboard-only path covered by Playwright.
- Procedural graphics and Web Audio; no runtime network calls, no new deps.

## Gaps

- No human playtests; star thresholds and timers are model-derived.
- No manual screen-reader pass.
- No per-level deep links and no persisted mute.
- Russian only.
- No 60 fps measurement on low-end hardware.

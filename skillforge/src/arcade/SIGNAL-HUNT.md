# Signal Hunt

A 12-level arcade hidden-signal game: read a live trace, choose a moving-average
window, fire a scan pulse, and claim the peaks that survive the filter.

## Routes

- `#/arcade/signal` — the game (level map first, then the run). The route is unchanged.
- `#/` — back to the SkillForge hub.

There are no per-level URLs; the map and run live inside the same route, and a
reload always returns to the map.

## Files

- `src/arcade/SignalHunt.tsx` — map, HUD, Phaser scene, audio, JSON controls.
- `src/arcade/signal-hunt.ts` — pure model: levels, trace/filter/claim/scoring helpers.
- `src/arcade/signal-hunt-progress.ts` — `localStorage`, validation, merge/replace.
- `src/arcade/signal-hunt.css` — map, HUD, responsive layout, reduced motion.
- `tests/unit/signal-hunt.test.ts` — 26 model/level tests.
- `tests/unit/signal-hunt-progress.test.ts` — 12 progress/import tests.

## Loop

1. Pick an unlocked node on the 12-node map.
2. Set the moving-average window.
3. Pulse. The chart freezes for 6.6 s (7.4 s on the boss) and rings candidate peaks.
4. Claim the anomaly rings. A wrong peak costs 4 s; the combo grows on correct claims.
5. Collect the evidence target before the timer or pulses run out.
6. Stars depend on time left, pulses left, max combo and clean claims.
7. Retry, continue, or return to the map. The map shows best stars and best score per node.

### Arc

| Chapter | Levels | Twist |
| --- | --- | --- |
| Ⅰ | 1–4 | Moving anomalies (`STATIC` teaches the static case first) |
| Ⅱ | 5–8 | Narrow decoy peaks that survive only at raw/low smoothing |
| Ⅲ | 9–12 | Two trace channels, A and B; evidence is split across them |

Level 12 (`NEXUS`) is the boss: two channels, moving anomalies, two decoys,
four evidence, four pulses, 75 s.

## Controls

- Click/tap the chart or the `◎` pulse button: scan.
- Filter slider or `←`/`→`: moving-average window (raw → smooth).
- Numbered claim buttons or `1`–`9`: claim a marked peak.
- `Space` / `Enter`: scan, then retry/next on a result.
- `R`: retry.
- Map button (`▦`): leave the run.

The canvas is visual; numbered DOM buttons mirror every claim target, so the
game is playable without pointer precision. All controls have aria labels and
the live region announces scan, evidence, result and failure.

## Progress

- Storage key: `skillforge.signal-hunt.v1`.
- Level N unlocks after level N−1 has at least one star; level 1 is always open.
- Per level: `stars` (0–3), `bestScore`, `attempts`, `completedAt`.
- Total stars and the sum of best scores are derived, not stored twice.

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "game": "signal-hunt",
  "exportedAt": "2026-12-13T10:00:00.000Z",
  "levels": {
    "1": { "stars": 3, "bestScore": 920, "attempts": 2, "completedAt": "2026-12-13T09:00:00.000Z" }
  }
}
```

Import:

- UTF-8 BOM is accepted.
- Schema, app/game ids, level ids 1–12, star range 0–3, integer score/attempts,
  `completedAt` type and sequential unlocks are validated. Errors are one phrase.
- **Merge** keeps the best stars/score/attempts and never downgrades.
- **Replace** uses the imported file as-is.
- Export file: `skillforge-signal-hunt-progress.json`.

Reset is two-step: the first click arms the action for 4 s.

## Quality notes

- Layout checked at 390×844, 768×1024 and 1440×900; no horizontal scrolling.
- axe-core (WCAG 2.0/2.1/2.2 A/AA tags): 0 violations on map and run at all
  three widths; 0 on the claim and result states at 390.
- Reduced motion: no tweens/transition animations; the scan reveals markers
  immediately.
- Graphics and audio are procedural (Phaser shapes, Web Audio); no new
  dependencies and no runtime network calls.
- `npm run test -- --run tests/unit/signal-hunt.test.ts tests/unit/signal-hunt-progress.test.ts`:
  38 passed. `npm run build`: passed.

## Gaps

- No human playtests; star thresholds are model-derived, not tuned on players.
- No Playwright/e2e run for this pass and no committed `qa/evidence/signal-hunt/`
  screenshots; the quality gate is not claimed as opened.
- Canvas text and shapes are not audited by axe; the accessible path is the DOM
  controls, numbered claims and live announcements.
- No deep link to a specific level, no per-level hint text and no persisted mute
  preference (sound resets on reload).
- Only schema version 1 exists; there is no migration from older shapes.
- The level map is static (no path animation or chapter intro).

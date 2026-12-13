# Product Tycoon — arcade (12 weeks)

A deterministic, single-screen product tycoon. One week per level, 12 levels,
3 chapters of 4, and a final board boss. No backend, no network, no LLM.

## Route

`#/arcade/product-tycoon` is unchanged. The route is lazy-loaded from
`src/arcade/ProductTycoon.tsx`; the Phaser scene lives in
`src/arcade/product-tycoon-scene.ts`.

## Loop

1. The route opens on the 12-node week map. Weeks unlock sequentially; the
   current node is highlighted and completed nodes keep their stars and best
   score.
2. Pick a node or press `▶` to play the current week.
3. Plan one week: pick 2–3 experiment cards within 3 capacity. Teams, cost,
   capacity, target markers, and the chapter twist are icon-first.
4. Press `▶`. The metrics animate, then conflict, churn, trust, targets, and
   stars resolve. A failed run explains the reason in one short phrase for
   screen readers and immediately offers retry.
5. A win records stars, best score, attempts, and completion time; the next
   week unlocks. The boss needs all four metrics.

Each level is 60 seconds. The 12-week map is the only hub; there is no
dashboard, table, or report screen on the game surface.

## Chapters and twists

| Chapter | Weeks | Twist | Effect |
| --- | --- | --- | --- |
| 1 — Competitor | 1–4 | `⚔` | Activation and revenue drain every week |
| 2 — Price | 5–8 | `₽` | Positive revenue ×1.4, trust −2, churn threshold 44 |
| 3 — Platform | 9–11 | `⇄` | Positive activation ×0.7, positive retention ×1.2 |
| Boss — Board | 12 | `♛` | All three twists at once; all four metrics targeted |

Weekly mechanics stay: capacity 3, 2–3 cards, one copy of each card, conflicts
(shared team) reduce positive effects and trust, churn below 40 (or the chapter
threshold) applies the churn penalty, trust floor ends the run.

Scoring: 3 stars need all targets, no conflict, no churn, trust ≥ the level's
three-star threshold. 2 stars = clean win without the trust bonus. 1 star =
win after churn. 0 = fail. Score is 0–100 with target margin and clean-run
bonuses.

## Progress

Storage key: `skillforge.product-tycoon.arcade.v1`.

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "game": "product-tycoon-arcade",
  "exportedAt": "2026-12-13T10:00:00.000Z",
  "levels": {
    "1": {
      "stars": 3,
      "bestScore": 91,
      "attempts": 2,
      "completedAt": "2026-12-13T10:00:00.000Z"
    }
  }
}
```

- Only known week ids `1..12` are kept.
- The old prototype shape `{ "1": 3, "2": 2, "3": 1 }` is migrated on load and
  accepted on import.
- Export: `skillforge-product-tycoon-progress.json`.
- Import: UTF-8 BOM tolerated, 1 MB limit, JSON/schema/app/game/level
  validation. Unknown week keys are ignored; malformed records reject the file.
- Merge keeps the maximum stars, best score, and attempts per week. Replace
  uses only the imported levels. Both modes are explicit icon buttons with
  accessible names.
- Storage failures are non-fatal: the game stays playable in memory.

## Accessibility and layout

- Icon-first HUD: `▶`, `↻`, `◎`, `♪`, `⇩`, `⇧`, `⊕`, `⇉`, `✕`, `⌨`, stars and
  metric symbols. No visible sentences in the HUD; descriptive text lives in
  `aria-label`, `aria-describedby`, hidden headings, and live regions.
- Focus-visible outlines, 40–44 px icon targets, keyboard card/placement panel,
  `aria-current` on the map, and selected/pressed states.
- Targets 390 × 844, 768 × 1024, and 1440 × 900. The Phaser stage is 420 × 840
  in portrait and 960 × 640 in landscape, fitted to its container; no horizontal
  scroll.
- `prefers-reduced-motion` disables card/entrance/confetti tweens in Phaser and
  CSS transitions/animations. Sound is procedural WebAudio and can be muted.
- All graphics are procedural Phaser shapes; all audio is procedural oscillator
  cues. No new dependencies.

## Tests

```bash
npx vitest run tests/unit/product-tycoon-arcade.test.ts
npm run build
```

The test file covers 12 levels, chapter mapping, deck/capacity rules,
brute-force solvability and 3-star cleanness for every week, all three twists,
conflict/churn/trust scoring, legacy migration, the progress key, save/load,
BOM import, validation failures, merge, replace, and immutability.

## Gaps

- No browser/axe run and no screenshots were produced in this task; the
  responsive and contrast work is static CSS review only.
- `anti-ai-slop` and `game-quality-gate` were not run in this task.
- No human playtests yet. Difficulty is validated by brute-force solvability,
  not by players.
- Procedural placeholders only; no CC0 Kenney/Freesound assets.
- Phaser remains the shared ~1.55 MB chunk (413 KB gzip); this game adds a
  ~63 KB game chunk.
- Export downloads use a temporary object URL; Safari-specific fallback not
  exercised.

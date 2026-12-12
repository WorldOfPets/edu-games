# Flow Factory

Production-line simulation for SkillForge. The player configures a fixed factory
line, runs a deterministic one-hour shift, answers incidents, and is scored on
throughput, efficiency, resilience and cost.

## Route

- Hub: `#/games/flow-factory`
- Level: `#/games/flow-factory/play/:level` (`1`–`12`)

The module owns both routes. It reads `window.location.hash` itself, listens for
`hashchange`, and does not modify the shared router.

## Files

```text
src/games/flow-factory/
  GameApp.tsx   # hub, floor plan, inspector, decisions, event cards, report, import/export
  levels.ts     # 12 levels, 3 × 4 chapters, decisions, targets, events, Russian copy
  engine.ts     # deterministic tick simulation, bottleneck detection and scoring
  progress.ts   # localStorage, JSON export/import, merge, validation, achievements
  types.ts      # shared types
  styles.css    # scoped .ff-* styles, imported by GameApp
  README.md
tests/unit/flow-factory.test.ts
```

## Model

Each level fixes a 4–6 station line, a one-hour shift, a target and 3–5
decisions. The engine is pure and deterministic: the same level, build and event
responses always return the same `Simulation`.

The shift runs 60 one-minute ticks after a 12-tick warm-up. Each tick:

1. Event modifiers change station capacity, energy price, raw supply or scrap.
2. Stations are processed from the last to the first so downstream operations
   free buffer space before upstream stations produce.
3. Each station can process at most its capacity, available input and free
   downstream buffer. Blocking, starvation, queues and WIP are recorded.
4. Good output is finished units minus scrap. Energy cost uses total connected
   load and the current tariff multiplier.

Visible bottlenecks:

- The station with the lowest built capacity is marked as the bottleneck.
- Every station shows utilization and average queue after the run.
- The report shows blocked ticks, starved ticks, WIP and event losses.
- A wrong capacity choice leaves the real bottleneck below the target.

Events pause the shift at the start of the relevant minute. The player chooses
one of 2–3 responses; the response applies from that minute and changes
duration, capacity, energy cost, supply or scrap. At the end, each event is
replayed in isolation to report its output loss.

Key model choices:

- Buffers buy time for a downstream stoppage; they cannot recover production
  lost by the bottleneck itself.
- Staffing shortens repairs and affects scrap and cost; it does not replace
  machine capacity.
- Energy contracts protect both the tariff and voltage drop; a generator is
  expensive every hour, not only during the spike.
- Routing / automation adds line capacity, disruption protection, yield or
  repair trade-offs.

## Scoring

Four checks gate the shift:

| Check | Pass condition |
| --- | --- |
| Пропускная способность | good units/hour ≥ target |
| Себестоимость | total shift cost ≤ budget |
| Брак | scrap ≤ target |
| Потери от событий | isolated event losses ≤ target |

A failed check gives 0 stars and no unlock. A passed shift gives 1–3 stars:

- 3 stars: score ≥ 88
- 2 stars: score ≥ 72
- 1 star: score < 72

Score (100 points):

- throughput — 35
- efficiency (scrap + WIP) — 20
- resilience (event losses) — 20
- cost — 25

The intended build reaches 3 stars on every level; wrong capacity choices,
undersized buffers, slow crews and unprotected energy fail specific levels.

## Progress

- Storage key: `skillforge.flow-factory.v1`
- Export is compatible with `progress.schema.json`:

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "…",
  "player": { "alias": "player", "createdAt": "…" },
  "games": {
    "flow-factory": {
      "version": "1.0.0",
      "levels": {
        "1": {
          "status": "completed",
          "stars": 3,
          "bestScore": 97,
          "attempts": 2,
          "timeMs": 240000,
          "completedAt": "…"
        }
      },
      "achievements": ["first-shift"]
    }
  }
}
```

- Import strips a UTF-8 BOM, validates schema/app/game/level keys, stars, score
  and attempts, then offers merge or replace. Merge keeps max stars/best score,
  completed precedence and the union of achievements.
- Achievements: `first-shift`, `line-runner`, `bottleneck-hunter`,
  `factory-master`, `three-star-line`, `perfect-factory`, `lean-line`,
  `no-stops`, `mega-shift`.
- Unlock rule: level 1 is open; each next level opens after the previous one is
  completed. Attempts and time accumulate; best score and stars never go down.

## Accessibility and responsive behavior

- Station cards and decision options are real buttons with `aria-pressed`.
- Utilization meters use `role="meter"` with `aria-valuenow`.
- Result and shift status are announced through `aria-live`.
- Event cards move focus to the event, and results move focus to the result
  panel; Escape closes the import dialog and focus is trapped inside it.
- Desktop: floor plan in the main column, station inspector in the sticky aside.
- Tablet/mobile: one column, cards stack, no horizontal page scroll at 390px.
- Shared `:focus-visible` outlines are used; all transitions are disabled under
  `prefers-reduced-motion`.

## Integration

1. Import the default export and render it for the Flow Factory hash prefix.
2. Keep the shared `src/App.tsx` router behavior for other games; this module
   reads and updates its own hash.
3. No new dependencies, backend, API keys, network calls or PII were added.
4. The module is intentionally not wired into `src/App.tsx` (shared file left
   untouched for the portal owner).

Suggested mounting (outside this module):

```tsx
if (hash.startsWith('#/games/flow-factory')) return <GameApp />
```

## Tests

```bash
npx vitest run tests/unit/flow-factory.test.ts
```

Covers level structure, 12 levels / 3 chapters / 4 each, intended 3-star runs
for every level, determinism, incomplete builds, event pauses, bottleneck
detection, wrong capacity choices, buffer effects, event response costs, boss
decision sensitivity, star thresholds, unlock/attempts/best score, BOM import,
schema validation, merge and achievements.

## Known gaps

- Not wired into `src/App.tsx` (shared file intentionally untouched).
- No browser QA evidence/screenshots yet (`qa/evidence/flow-factory/`): the
  quality gate still needs 390×844, 768×1024 and 1440×900 runs, axe, keyboard
  and reduced-motion checks.
- The 12-tick warm-up is a modelling convention, not a visible pre-shift phase.
- Material flow is modelled as station throughput and scrap; there is no separate
  8-resource inventory subsystem.
- Scrap is applied at the final station as a yield; it is not tracked per
  operation.
- Event losses are isolated single-event replays, not a full minute-by-minute
  counterfactual with overlapping events. Level events are spaced so overlaps
  do not occur.
- No audio, settings panel or per-level hint toggle.

# Archipelago

Systems / cloud architecture simulation for SkillForge. Players choose a build
for a fixed island map, run a deterministic failure simulation, and are scored
on SLA, cost, resilience and complexity.

## Route

- Hub: `#/games/archipelago`
- Level: `#/games/archipelago/play/:level` (`1`–`12`)

The module owns both routes. It does not touch the shared router; mount the
default export `GameApp` when the hash starts with `#/games/archipelago`.

## Files

```text
src/games/archipelago/
  GameApp.tsx   # hub, play screen, topology, builder, report, import/export
  levels.ts     # 12 levels, 3 × 4 chapters, 49 decisions, incidents, copy
  engine.ts     # deterministic capacity / SLA / cost simulation and scoring
  progress.ts   # localStorage, JSON export/import, merge, validation
  types.ts      # shared types
  styles.css    # scoped .arch-* styles, imported by GameApp
  README.md
tests/unit/archipelago.test.ts
```

## Model

Each level fixes:

- a workload (average rps, seeded demand profile, base latency/availability);
- a target (success rate, p95, availability, budget, max complexity, optional
  RTO/RPO);
- 3–5 decisions, each with 2–3 options;
- incident events (spike, zone loss, cache stampede, queue loss, failover,
  consistency, on-call, backup).

The engine is pure and deterministic: the same `Level` + `Build` always returns
the same `Simulation`. There are no random outcomes. The level seed only shapes
the displayed demand profile.

Key mechanics:

- Capacity is the tighter of application capacity and DB capacity adjusted by
  cache hit rate.
- Failure domains are the minimum across the active chain: losing a zone hurts
  the weakest layer.
- Queue buffer adds a small success cushion but costs latency.
- A missed failover, missing consistency or missing on-call adds an
  availability penalty; a missing backup fails the RPO check and the relevant
  incident.
- Score = SLA (50) + economy (20) + resilience (18) + simplicity (12).
  Passing all SLA checks gives 1–3 stars; a failed SLA gives 0 stars, score
  capped at 45, and no unlock.

## Progress

- Storage key: `skillforge.archipelago.v1`
- Export is compatible with `progress.schema.json`:

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "…",
  "player": { "alias": "player", "createdAt": "…" },
  "games": {
    "archipelago": {
      "version": "1.0.0",
      "levels": {
        "1": {
          "status": "completed",
          "stars": 3,
          "bestScore": 89,
          "attempts": 2,
          "timeMs": 240000,
          "completedAt": "…"
        }
      },
      "achievements": ["first-landing"]
    }
  }
}
```

- Import strips a UTF-8 BOM, validates schema/app/game/level keys, stars, score
  and attempts, then offers merge or replace. Merge keeps max stars/best score,
  completed precedence and the union of achievements.
- Achievements: `first-landing`, `island-hopper`, `storm-tested`,
  `archipelago-master`, `three-star-fleet`, `perfect-archipelago`,
  `budget-keeper`, `boss-solver`.

## Integration

The default export is mounted lazily in `src/App.tsx` for the
`#/games/archipelago` prefix. The module reads `window.location.hash` itself and
listens for `hashchange`, so no props are required.

```tsx
const ArchipelagoApp = lazy(() => import('./games/archipelago/GameApp'))

if (hash.startsWith('#/games/archipelago')) return <ArchipelagoApp />
```

No new dependencies, backend, API keys or network calls were added. Data is
fictional and used only for simulation.

## Tests

```bash
npx vitest run tests/unit/archipelago.test.ts
```

Covers level structure and content, deterministic simulation, a 3-star
solution for every level, failure cases (single zone, missing queue, missing
stampede protection, overbuild), cost estimation, demand seed, progress
unlock/attempts/best score, BOM handling, validation and merge.

## Known gaps

- **Playtests:** 0/5 human sessions. Automated checks, axe and screenshots are
  in `qa/evidence/archipelago/`; the quality gate is not opened yet.
- No audio, settings panel or per-level hint toggle.
- RTO/RPO are shown as SLA checks but do not add separate score points beyond
  the SLA gate.
- The demand profile is illustrative; incidents use worst-case multipliers
  rather than a minute-by-minute event queue.

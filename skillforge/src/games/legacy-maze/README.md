# Legacy Maze

Migration and compliance simulation for SkillForge. The player moves a fictional
logistics company from a foreign legacy stack to Russian products, choosing
migration waves, target-stack components, data and integration tactics, and a
rollback path. Every choice changes risk, downtime, cost, compliance and team
load. The final level is a five-decision state commission.

All company names and scenarios are fictional. Product names are real: 1С:ERP,
1С:WMS, 1С:Шина, Postgres Pro Enterprise, Astra Linux SE, Yandex Cloud,
GigaChat and КриптоПро CSP are used as real-world reference points, not as
endorsements or vendor documentation.

## Route

- Hub: `#/games/legacy-maze`
- Level: `#/games/legacy-maze/play/:level` (`1`–`12`)

The module owns both routes and listens for `hashchange`. It does not touch the
shared router; mount the default export `GameApp` when the hash starts with
`#/games/legacy-maze`.

## Files

```text
src/games/legacy-maze/
  GameApp.tsx   # hub, play screen, migration map, decisions, result, import/export
  levels.ts     # 12 levels, 3 chapters, 40 decisions, dependencies and checks
  engine.ts     # deterministic scoring, dependency breaches and incident checks
  progress.ts   # localStorage, JSON export/import, merge, validation
  types.ts      # shared types
  styles.css    # scoped .lm-* styles, imported by GameApp
  README.md
tests/unit/legacy-maze.test.ts
```

## Model

The company `АО «Северный контур»` has three legacy systems:

- `«Орион»` — ERP and master data (SAP ECC, Oracle, Windows Server).
- `«Склад-84»` — WMS for 14 warehouses (Delphi, Oracle 11g, RFID).
- `«Компас»` — EDI and B2B API (NET Framework, MSMQ, certificates).

Dependencies flow from `«Орион»` to the warehouse and EDI, and from the
warehouse to EDI. A wave that moves a consumer before its data source triggers
a dependency incident immediately: the map highlights the broken edge and the
side panel explains what will break at cutover. Incidents add risk, downtime,
cost or compliance penalties.

Each level has:

- a brief, constraints, a budget (`млн ₽`) and a downtime window;
- three decisions, four in the pilot and integration levels, five in the boss;
- 2–3 options per decision, each changing at least two metrics;
- one or more checks. A check passes only if a selected option carries the
  required tag; otherwise it adds a concrete failure incident and a penalty.

The engine is pure and deterministic. The same level and choices always produce
the same metrics and score. There is no randomness.

### Score

| Dimension | Max | Rule |
| --- | ---: | --- |
| Migration risk | 25 | Full at or below the level target; degrades to 0 at risk 100. Team load above 65 adds 0.4 effective risk per point. |
| Downtime | 20 | Full inside the window; degrades linearly to 0 at twice the window. |
| Cost | 20 | Full inside the budget; degrades linearly to 0 at twice the budget. |
| Compliance | 25 | Full at or above the target; proportional below it. |
| Rationale | 10 | Mean quality of selected options: strong 1.0, viable 0.55, risky 0.15. |

Stars: 85+ = 3, 68+ = 2, 48+ = 1, below 48 = 0. A zero-star run does not
unlock the next level. A dependency breach or a failed check caps the run at
two stars; two or more dependency breaches cap it at one star. Every level has a
strong path that scores at least 85 and passes all checks; the unit test
brute-forces all option combinations to prove it.

## Progress

- Storage key: `skillforge.legacy-maze.v1`
- Export/import follows `progress.schema.json`:

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "…",
  "player": { "alias": "player", "createdAt": "…" },
  "games": {
    "legacy-maze": {
      "version": "1.0.0",
      "levels": {
        "1": {
          "status": "completed",
          "stars": 3,
          "bestScore": 98,
          "attempts": 2,
          "completedAt": "…",
          "state": { "compliance": 61, "outcome": "stable" }
        }
      },
      "achievements": ["first-cutover"]
    }
  }
}
```

- Import strips a UTF-8 BOM, validates schema/app/game/level keys, stars, score,
  attempts and completed status, then offers merge or replace.
- Merge keeps the best stars and score, completed precedence, the larger attempt
  count and the union of achievements, then recomputes achievements.
- Achievements: `first-cutover`, `audit-closed`, `migration-closed`,
  `compliance-closed`, `full-maze`, `clean-cutover`, `data-guard`,
  `commission-ready`, `perfect-maze`.

## Integration

1. Import the default export into the shared router and render it for the
   Legacy Maze hash prefix.
2. Keep the existing `src/App.tsx` behavior for other games; this module reads
   `window.location.hash` itself.
3. No new dependencies, backend, API keys, network calls or PII were added.
4. Suggested mounting (outside this module, by the portal owner):

```tsx
if (hash.startsWith('#/games/legacy-maze')) return <GameApp />
```

## Tests

```bash
npx vitest run tests/unit/legacy-maze.test.ts
```

Covers the 12-level structure, chapters, option effects, check-tag coverage,
brute-force solvability with three stars, deterministic scoring, dependency
breaches, incomplete plans, progress unlock/attempts/best score, achievements,
JSON round-trip, BOM handling, merge precedence and rejection of broken files.

## Known gaps

- Not wired into `src/App.tsx` (shared file intentionally untouched).
- No browser QA evidence or screenshots yet; the quality gate still needs the
  390×844, 768×1024 and 1440×900 runs, axe, keyboard and reduced-motion checks.
- No audio, settings panel or per-level hint toggle.
- Vendor statements are archetypes for teaching; they are not procurement,
  legal or certification advice. Product capabilities should be checked against
  current vendor documentation before a real migration.
- The map shows system-level dependencies, not a full CMDB or data-lineage
  graph.

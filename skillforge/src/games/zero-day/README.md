# Zero Day: Office

Narrative incident-response game for SkillForge. The player runs a 12-incident
shift at the fictional logistics company «Северный Ветер»: detect a phishing
foothold, contain a ransomware campaign, restore the warehouse, and answer to
the board and regulators.

## Files

```text
src/games/zero-day/
  GameApp.tsx      # default export; hub, incident screen, import/export modal
  levels.ts        # 12 incidents, 3 chapters, 4 roles, 49 decisions
  engine.ts        # deterministic scoring, risk metrics, time budget
  progress.ts      # localStorage, JSON validation/merge, achievements
  styles.css       # scoped zd-* styles; imports no external assets
  types.ts         # strict game types
  README.md
tests/unit/zero-day.test.ts
```

No shared files were changed. No new npm dependencies were added.

## Routes

The component owns its routes and reads `window.location.hash`:

- `#/games/zero-day` — incident map, progress, import/export.
- `#/games/zero-day/play/1` … `#/games/zero-day/play/12` — active incident.

## Integration

`GameApp` is mounted lazily in `src/App.tsx` for the `#/games/zero-day`
prefix. It handles its own `hashchange` listener, document title, file input,
and modal state, so no props are required.

```tsx
const ZeroDayApp = lazy(() => import('./games/zero-day/GameApp'))

if (hash.startsWith('#/games/zero-day')) return <ZeroDayApp />
```

The registry id is `zero-day-office`; the progress slice and hash slug are
`zero-day` (`skillforge.zero-day.v1`, `games['zero-day']`) to match the route.

## Gameplay

- 12 incidents, 3 chapters × 4: detection, response, consequences. Level 12 is
  the five-decision crisis board.
- Each incident has 3–5 decisions, three options per decision, a deterministic
  time budget, and 2–3 role slots out of four (SOC, engineer, lawyer,
  communications). Roles reveal hidden facts; some strong options are gated by
  a role.
- Every option changes at least one risk metric: severity, data loss, downtime,
  regulatory risk, or reputation. Effects are clamped to 0–100.
- Result is 1–3 stars, best score, attempts, retry, and next-level unlock.
  A result with 0 stars does not unlock the next incident.
- Score = decisions 45 + roles 10 + communication 15 + compliance 15 + outcome
  15, minus an overtime penalty (max 12). Stars: 85 / 65 / 45.
- Achievements: first incident, each chapter, full shift, clean exit (best score
  ≥ 90), data guard (compliance ≥ 90), perfect shift (36 stars).

The simulation is deterministic: no random rolls, no backend, no LLM, no keys,
no accounts, and no PII. Names, companies, domains, and events are fictional.

## Progress and JSON

- Key: `skillforge.zero-day.v1`.
- Schema: `schemaVersion: 1`, `app: 'skillforge'`, `games['zero-day']`.
- Each level stores `status`, `stars`, `bestScore`, `attempts`, `completedAt`,
  and `state: { compliance, outcome }`. `state` is allowed by the shared
  `progress.schema.json` and keeps the shared level fields intact.
- Export creates `skillforge-zero-day-progress.json`.
- Import strips a UTF-8 BOM, validates JSON/schema/level ids/stars/score/state,
  rejects files over 1 MB, previews the found levels, and supports merge
  (best stars/score, max attempts, union achievements) or replace.
- Unknown/malformed levels and foreign game files are rejected with a specific
  Russian error message.

## Accessibility and layout

- Reuses `src/index.css` tokens and shared classes (`app-shell`, `panel`,
  `chapter`, `level-card`, `result-panel`, `modal`, buttons, footer).
- Responsive at 390 px and up: 5→3→2 metric columns, role grid 2→1, no
  horizontal scroll, wrapping actions.
- Keyboard path: consult roles, choose an option, continue, retry, export,
  import, close the dialog with Escape. Focus moves to the consequence, next
  decision, result, and consulted role card. Modal focus is trapped.
- `aria-live`/focus handoff for consequences; risk is labelled with text, not
  only color; stars have a text label; all controls are native buttons.
- `prefers-reduced-motion` is respected for programmatic scrolling; global CSS
  disables transitions. Focus rings use the project accent.

## Tests

```bash
npx vitest run tests/unit/zero-day.test.ts
```

19 tests cover: 12/3×4 structure, four roles, 3–5 decisions, option validity,
solvable best path with 3 stars inside budget, weak path failure, metric
clamping, deterministic scoring, role coverage, overtime penalty, unlock/best
score/attempts, zero-star attempts, chapter and full-shift achievements, the
`skillforge.zero-day.v1` key, JSON round-trip/BOM, merge, and invalid-file
rejection.

A temporary preview harness (removed after the check) also verified the hub and
a full best path through incident 1: result 99/100, 3 stars, progress saved to
`localStorage`, no console errors. axe-core reported zero WCAG A/AA violations
at the desktop viewport.

## Known gaps

- **Playtests:** 0/5 human sessions. The quality gate is not opened; automated
  checks, axe and screenshots are collected in `qa/evidence/zero-day/`.
- **Legal review:** 152-ФЗ / 187-ФЗ content is a simplified training scenario,
  not legal advice. A lawyer should review deadlines, penalties, and wording
  before release; add a visible disclaimer if the portal requires one.
- **Security review:** the incident playbook is plausible but not reviewed by
  an incident-response specialist. Validate the 152-ФЗ notification timing,
  evidence-handling, and ransomware guidance before shipping.
- **Hotseat/async multiplayer** from the production plan is not implemented;
  this slice is a single-player simulation. No backend is used by design.
- **No audio.** Not required by the current platform.
- **Import scope:** the file must contain the `zero-day` slice. It does not
  ingest a global SkillForge export that only has other games.

# Crisis Bridge

Russian-language hotseat incident-response game for SkillForge. One device, one
incident clock, three roles. The engineer sees telemetry, the incident commander
sees the runbook and change window, communications/legal sees the status page,
SLA and regulatory constraints. Facts do not travel between roles by themselves.

Fictional company: ООО «Меридиан», a payment provider for small businesses.
All incidents, names, domains and regulator details are invented training
material, not legal advice.

## Files

```text
src/games/crisis-bridge/
  GameApp.tsx      # default export; hub, hotseat play screen, import/export
  levels.ts        # 12 scenarios, 3 chapters × 4, 3 roles, facts and decisions
  engine.ts        # deterministic run evaluation, hidden-info gating, scoring
  progress.ts      # localStorage, JSON validation, merge, achievements
  styles.css       # scoped cb-* styles; no external assets
  types.ts         # strict game types
  README.md
tests/unit/crisis-bridge.test.ts
```

No shared files were changed. No new npm dependencies were added. There are no
network calls, accounts, API keys, PII or runtime LLM calls.

## Routes

The component owns both routes and reads `window.location.hash`:

- `#/games/crisis-bridge` — hub, 12 shifts, progress, import/export.
- `#/games/crisis-bridge/play/1` … `/play/12` — active shift.

`GameApp` listens for `hashchange` and sets the document title, so it needs no
props. The registry id is `crisis-bridge`; the progress slice and hash slug are
both `crisis-bridge` (`skillforge.crisis-bridge.v1`, `games['crisis-bridge']`).

## Hotseat model

- `engineer` — metrics, logs, releases, sources of truth.
- `commander` — incident level, change window, runbook, escalation policy.
- `comms` — status page, SLA, merchant messages, regulator and press constraints.

Each fact belongs to exactly one role. Switching the pult opens a confirmation
dialog that explicitly says the previous role's cards will disappear. The
renderer never includes the inactive role's facts, so this is not a cosmetic
hide. The shared timeline also masks the title of a handoff until the active
role holds that fact. There is no fake multiplayer, socket or network sync.

To bridge information, the active role hands a fact to another role. The
handoff costs seconds on the incident clock. A useful handoff unlocks a stronger
decision for the recipient; noise costs time, and a harmful handoff also changes
metrics. A fact can be handed onward only after it reaches that role. Facts stay
with the sender as well.

Each level has 3–5 role-owned decisions with 3–4 actions. Some strong actions
require a specific fact to already be on the deciding role's pult. Decisions
cannot be taken by the wrong role; the UI asks for an explicit pult handoff.

The timer is a deterministic turn-based incident clock: handoffs and committed
actions add minutes. There is no wall-clock race and no random event. The boss,
«3 часа ночи», has a 15-minute budget and five decisions.

## Metrics and score

Four metrics are shared across the bridge:

- `health` — service health, higher is better;
- `dataLoss` — data loss, higher is worse;
- `regulatory` — regulatory risk, higher is worse;
- `trust` — merchant/public trust, higher is better.

Score (0–100):

```text
recovery 30 · time 10 · escalation 15 · communication 20 · bridge 10 · damage 15
```

A shift fails when not all decisions are accepted, a fact is used before it was
handed over, health drops below 50, trust below 30, data loss above 75,
regulatory risk above 85, or the time budget is exceeded. Failed shifts are
capped at 45 points and award 0 stars, so the next level is not unlocked.
Stars: 3 at 82+, 2 at 66+, 1 at 50+.

## Content

- Chapter 1 «Сигнал»: alert, conflicting metrics, missing idempotency key,
  certificate hypothesis.
- Chapter 2 «Мост»: role mandate, stale runbook and hidden session dependency,
  OTP vendor escalation, one external voice.
- Chapter 3 «Огонь»: public export leak, 152-ФЗ notification, press response,
  and the final «3 часа ночи» boss.

The 152-ФЗ / regulator material is simplified for training. The game is not
legal advice; a lawyer must review deadlines, categories and wording before
release.

## Progress and JSON

- Storage key: `skillforge.crisis-bridge.v1`.
- Schema: `schemaVersion: 1`, `app: 'skillforge'`, `games['crisis-bridge']`.
- Each level stores `status`, `stars`, `bestScore`, `attempts`, `completedAt`,
  and optional `state: { health, bridge, outcome }`. The state field is allowed
  by the shared progress schema.
- Export downloads `skillforge-crisis-bridge-progress.json`.
- Import strips a UTF-8 BOM, rejects files over 1 MB, validates JSON, schema,
  game slice, level ids 1–12, stars, score, attempts and state, then offers merge
  or replace.
- Merge keeps the best score and stars, completed precedence, max attempts,
  the latest completed timestamp and the union of achievements. A foreign or
  future-schema file is rejected with a specific Russian message.

Achievements: `first-bridge`, `signal-closed`, `bridge-closed`, `fire-closed`,
`full-night`, `clean-bridge`, `quiet-bridge`, `calm-voice`, `perfect-bridge`,
`boss-cleared`.

## Accessibility and layout

- Reuses shared tokens and classes (`--ink`, `--muted`, `--teal`, `--red`,
  `--line`, `--card`, `--radius-sm`, `--font-serif`, `--font-mono`, `.button`,
  `.eyebrow`, `.mono`, `.panel`, `.level-card`, `.modal`).
- Role tabs use `tablist` / `tab` semantics with `aria-selected`,
  `aria-controls`, arrow-key focus movement and a single visible `tabpanel`.
  Inactive role data is not rendered.
- The switch and import dialogs are `aria-modal`, trap focus, close on Escape and
  restore focus to the previous control.
- The incident header shows severity, remaining time and service health with
  text states, not color alone. A polite live region announces handoffs, timer
  changes and the final report.
- Every control is a native button or link; focus rings use the shared accent.
  Reduced motion is respected for programmatic scrolling and global animations.
- Responsive from 390 px: role tabs sit in three equal columns, facts and
  decisions stack, the aside becomes one column, no horizontal overflow.

## Tests

```bash
npx vitest run tests/unit/crisis-bridge.test.ts
```

21 tests cover the 12/3×4 structure, three roles and hidden facts, handoff
targets and non-useful sharing, 3–5 decisions and 3–4 actions, reachable best
paths with 3 stars inside each budget, all-bad failure paths, hidden-info
gating, role-masked timelines, handoff effects and redundant-sharing
invalidation, deterministic scoring, overtime/failure state, unlock/best
score/attempts, achievements, JSON round-trip with BOM, merge, and invalid
schema/JSON files.

## Integration

Mount the default export lazily in `src/App.tsx` when the hash starts with
`#/games/crisis-bridge`:

```tsx
const CrisisBridgeApp = lazy(() => import('./games/crisis-bridge/GameApp'))

if (hash.startsWith('#/games/crisis-bridge')) return <CrisisBridgeApp />
```

Add the game card to the shelf if the portal needs it. No other host changes are
required; the module owns its hub and play routes.

## Known gaps

- **Playtests:** 0/5 human sessions. The quality gate is not opened and no
  `qa/evidence/crisis-bridge/` pack exists for this slice.
- **Accessibility audit:** axe-core (WCAG 2.2 A/AA tags) reported zero violations
  at 390 px on the hub, game screen, role-switch dialog and import dialog. The
  saved 390/768/1440 screenshots and the formal evidence pack are still needed
  for the gate.
- **Legal review:** 152-ФЗ notification timing, categories and press wording are
  simplified training copy. A lawyer should review the chapter 3 scenarios.
- **Scoring:** the score weights are tuned so every authored best path reaches
  3 stars and every authored all-bad path fails; broader player testing may
  reveal a need for finer star thresholds.
- **Real multiplayer:** intentionally out of scope. The MVP is local hotseat
  only; no async challenge codes or WebRTC.
- **Localization:** Russian only. The `levels.ts` copy is the single source of
  truth if an English pass is added later.
- **Import scope:** the file must contain the `crisis-bridge` slice. It does not
  ingest a global export that only contains other games.

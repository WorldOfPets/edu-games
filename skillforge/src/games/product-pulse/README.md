# Product Pulse — SkillForge

Продуктовая симуляция для 12 навыков SkillForge: 12 спринтов, 3 главы по 4
уровня, финальная защита стратегии перед советом директоров. Игрок ведёт
вымышленный SaaS «Смена» для небольших кофеен: от интервью и JTBD до MVP,
A/B, CAC/LTV, оттока и питча.

## Files

```text
src/games/product-pulse/
  GameApp.tsx    # default export, hub + level screen + JSON import dialog
  levels.ts      # 12 levels, 37 decisions, boss rubric, Russian content
  engine.ts      # deterministic metric model, scoring, rationale rubric
  progress.ts    # localStorage, JSON export/import, merge, validation
  styles.css     # scoped product-pulse styles, imported by GameApp
  types.ts       # shared game types
  README.md
tests/unit/product-pulse.test.ts
```

## Route

The module owns two hash routes:

- `#/games/product-pulse` — hub with chapters, 12 level cards, progress, import/export.
- `#/games/product-pulse/play/:level` — level 1–12. A locked level falls back to the hub.

Deep links work because the component reads `window.location.hash` and listens to
`hashchange`.

## Integration notes

The module is self-contained and mounted lazily in `src/App.tsx` for the
`#/games/product-pulse` prefix:

```tsx
const ProductPulseApp = lazy(() => import('./games/product-pulse/GameApp'))

if (hash.startsWith('#/games/product-pulse')) return <ProductPulseApp />
```

The component can also be mounted directly at the hash path or
opened from a host page that renders `GameApp` for that route. No changes are
needed to `main.tsx`, `index.css`, or `package.json`.

## Simulation rules

- Every level has 3 decisions; the final level has 4. Each decision has 3 options.
- Options apply deterministic `effects` to eight metrics: MRR, activation,
  retention, CAC, LTV, team capacity, stakeholder trust, and evidence.
- LTV/CAC is derived. No randomness, timers, backend, analytics, PII, or API keys.
- Level outcomes are weighted thresholds; critical thresholds cap the result at
  2 stars (one critical failure) or 1 star (two or more).
- Score = 65% decision quality + 35% outcome thresholds. Stars: 0–44 → 0,
  45–64 → 1, 65–85 → 2, 86–100 → 3. A failed level is retryable and is not saved.
- The final level requires a short written rationale. It is scored with a
  deterministic three-part rubric: metric, price/trade-off, and a verification
  threshold. The UI blocks submission below 40 characters. Fewer than two rubric
  criteria cap the result at 2 stars; zero criteria cap it at 1 star.

## Progress

- localStorage key: `skillforge.product-pulse.v1`
- Level 1 is always unlocked; level N unlocks after N−1 is completed.
- Best score and best stars are preserved across retries.
- Export/import uses the SkillForge progress shape:
  `schemaVersion`, `app: "skillforge"`, `exportedAt`, `player`, `games["product-pulse"]`.
- Import handles UTF-8 BOM, validates level ids, statuses, stars, scores, attempts,
  app/schema fields, and supports **merge** (best results + achievements union)
  or **replace**.
- Achievements: `first-decision`, `discovery-loop`, `delivery-shipped`,
  `board-ready`, `perfect-pulse`.

## Accessibility and UX

- Responsive from 390 px; metric grid reflows from 3 to 2 columns.
- Keyboard path through hub, level cards, options, rationale, retry, import.
- Programmatic focus and scroll on every decision/consequence/result transition,
  with reduced-motion support.
- Import dialog: `role="dialog"`, `aria-modal`, Escape close, Tab focus trap,
  focus restoration.
- Status conveyed with text, signs, and labels, not color alone.
- All game data is synthetic and labeled as such in the dashboard.

## Verification

Focused test run:

```bash
npx vitest run tests/unit/product-pulse.test.ts
```

Tests cover level structure, 3-star max-quality paths for all 12 levels,
determinism, metric clamping, ratio edge cases, score/star boundaries, rationale
rubric, progress unlock/best-score behavior, achievements, BOM import, merge,
invalid imports, hub/level render, and a full level-1 play-through with saved
progress.

## Known gaps

- **Playtests:** 0/5 human sessions. Automated checks, axe and screenshots are
  in `qa/evidence/product-pulse/`; the quality gate is not opened yet.
- Attempts in exported progress count successful completions, not every failed
  in-session run (failures never overwrite a better result).
- The boss rationale rubric is structural and deterministic by design; it is not
  a semantic AI grader.
- Registry status is `mvp`; a quality-gate verdict is pending playtests.

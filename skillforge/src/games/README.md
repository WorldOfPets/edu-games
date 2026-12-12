# Game modules — parallel development contract

Each new game lives in its own folder:

```text
src/games/<slug>/
  GameApp.tsx        # default export, self-contained game
  levels.ts          # 12 levels, 3 chapters
  engine.ts          # pure scoring/simulation
  progress.ts        # localStorage + JSON export/import
  styles.css         # scoped styles, imported by GameApp
  README.md          # integration notes
tests/unit/<slug>.test.ts
```

## Rules

- Do **not** edit `src/App.tsx`, `src/index.css`, `src/main.tsx`, `package.json`,
  or another game's files.
- Reuse tokens/classes from `src/index.css` (buttons, panels, topbar, level cards).
- Default export `GameApp` and keep it self-contained.
- Own hash routes: `#/games/<slug>` and `#/games/<slug>/play/:level`.
- 12 levels, 3 chapters of 4, final boss.
- Stars, best score, level unlock, localStorage key `skillforge.<slug>.v1`.
- JSON export/import with merge, BOM handling, schema validation.
- No backend, API keys, PII, accounts, or real LLM calls.
- Deterministic simulation; no random outcomes that cannot be reproduced.
- Responsive 390px+, keyboard focus, reduced motion, WCAG 2.2 AA.
- Run only `npx vitest run tests/unit/<slug>.test.ts`; do not run the full
  suite/build while other agents work.
- Return a summary: files, tests, route, known gaps.

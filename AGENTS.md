# AGENTS.md — SkillForge

19 free static web games for 12 IT skills, GitHub Pages. Read `README.md`,
`it-skills-games-production-plan.html`, `games.registry.json`,
`progress.schema.json` first.

## Rules

1. Static only: Vite + TypeScript + React, HashRouter, GitHub Pages. No backend,
   accounts, payments, API keys, PII.
2. 12 levels: 3 chapters × 4 + boss.
3. localStorage progress; JSON export/import: validation, merge, schema migrations.
4. One game per branch/worktree; vertical slice before 12 levels.
5. Done = `game-quality-gate` SHIP or all SHIP WITH FIXES closed.
6. `anti-ai-slop` before every gate; score ≤ 3/10.
7. No runtime LLM calls; deterministic simulators, seeded data.
8. No fake evidence. Render 390×844, 768×1024, 1440×900.

## Skills

Delivery: `skillforge-workflow`.
UI/UX: `ui-ux-pro-max`, `design-system`, `ui-styling`, `frontend-design-direction`;
tokens in `design-system/skillforge/MASTER.md`.
Levels: `game-level-design`.
Static shell, levels, JSON, Pages: `web-game-platform`.
Tests: `tdd-workflow`, `react-testing`, `e2e-testing`.
React: `react-patterns`, `frontend-patterns`.
Accessibility: `accessibility`, `frontend-a11y`, `browser-qa`.
Security: `security-review`, `production-audit`.
Deploy: `deployment-patterns`, `github-ops`.
Gate: `anti-ai-slop`, `game-quality-gate`.
Writing: `article-writing`, `brand-voice`.
Product: `product-lens`.
Verify: `verification-loop`.

## Gate order

```text
scope → design direction → level design → TDD → build
      → anti-slop → browser QA/axe → quality gate → deploy
```

If a gate fails, fix and repeat that gate. Do not lower the threshold.

## Commands

```bash
npm run typecheck
npm run lint
npm run test -- --run
npm run build
npx playwright test
node .opencode/skills/game-quality-gate/scripts/check-evidence.mjs qa/evidence/<game>/review.json
```

## Evidence

Store `qa/evidence/<game-id>/` per
`.opencode/skills/game-quality-gate/references/evidence-template.md`.
No screenshots, no approval.

# AGENTS.md — SkillForge

This project builds 19 free static web games for 12 IT skills, hosted on GitHub
Pages. Read `README.md`, `it-skills-games-production-plan.html`,
`games.registry.json`, and `progress.schema.json` before implementation.

## Non-negotiables

1. Static only: Vite + TypeScript + React, HashRouter, GitHub Pages. No backend,
   accounts, payments, API keys, or PII.
2. 12 levels per game: 3 chapters × 4 + final boss.
3. Progress in localStorage; JSON export/import with validation, merge, and
   schema migrations.
4. One game per branch/worktree; one vertical slice before 12 levels.
5. A game is not done until `game-quality-gate` returns SHIP or all SHIP WITH
   FIXES items are closed.
6. Run `anti-ai-slop` before every quality gate. Score must be ≤ 3/10.
7. No runtime LLM calls. Use deterministic simulators and seeded data.
8. Do not fake evidence. Render at 390×844, 768×1024, 1440×900.

## Skill Routing

| Task | Skill |
| --- | --- |
| End-to-end game delivery | `skillforge-workflow` |
| UI/UX direction and design system | `ui-ux-pro-max`, `design-system`, `ui-styling`, `frontend-design-direction`; tokens in `design-system/skillforge/MASTER.md` |
| Level structure and difficulty | `game-level-design` |
| Static shell, levels, JSON, Pages | `web-game-platform` |
| TDD, React tests, E2E | `tdd-workflow`, `react-testing`, `e2e-testing` |
| React patterns and frontend | `react-patterns`, `frontend-patterns` |
| Accessibility | `accessibility`, `frontend-a11y`, `browser-qa` |
| Security and production audit | `security-review`, `production-audit` |
| Deploy and GitHub ops | `deployment-patterns`, `github-ops` |
| Anti-slop and approval | `anti-ai-slop`, `game-quality-gate` |
| Writing and voice | `article-writing`, `brand-voice` |
| Product why | `product-lens` |
| Verification | `verification-loop` |

## Required Gate Order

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

Store `qa/evidence/<game-id>/` using
`.opencode/skills/game-quality-gate/references/evidence-template.md`.
No screenshots means no approval.

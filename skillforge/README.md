# SkillForge app

Vite + React + TypeScript: 11 бесплатных статических игр, 132 уровня. Один hash-роутер, общие токены, у каждой игры свой прогресс и JSON.

| Игра | Маршрут | Прогресс |
| --- | --- | --- |
| Signal / Noise | `#/` | `skillforge.progress.v1` |
| Prompt Forge (arcade) | `#/prompt-forge` | `skillforge.prompt-forge.v1` |
| Zero Day: Office | `#/games/zero-day` | `skillforge.zero-day.v1` |
| Archipelago | `#/games/archipelago` | `skillforge.archipelago.v1` |
| Product Pulse | `#/games/product-pulse` | `skillforge.product-pulse.v1` |
| ML Flow | `#/games/ml-flow` | `skillforge.ml-flow.v1` |
| Legacy Maze | `#/games/legacy-maze` | `skillforge.legacy-maze.v1` |
| Flow Factory | `#/games/flow-factory` | `skillforge.flow-factory.v1` |
| Data Detective | `#/games/data-detective` | `skillforge.data-detective.v1` |
| Bridge the Gap | `#/games/bridge-the-gap` | `skillforge.bridge-the-gap.v1` |
| Crisis Bridge | `#/games/crisis-bridge` | `skillforge.crisis-bridge.v1` |

## Запуск

```bash
npm install
npm run dev
```

`http://localhost:5173`. Hash-маршруты не требуют серверного fallback, поэтому приложение работает на GitHub Pages.

## Структура

```text
src/
  App.tsx           # hash → игра + title
  index.css         # токены, общие компоненты, responsive
  levels.ts         # Signal / Noise
  progress.ts
  scoring.ts
  prompt-forge/
  games/
    zero-day/
    archipelago/
    product-pulse/
    ml-flow/
    legacy-maze/
    flow-factory/
    data-detective/
    bridge-the-gap/
    crisis-bridge/
```

Игра — модуль с `GameApp.tsx`, `levels.ts`, `engine.ts`, `progress.ts`, `types.ts`, `styles.css`. Контракт: `src/games/README.md`.

## Проверки

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

**236 unit-тестов** (14 файлов), **27 E2E** на 17 игр.

E2E использует установленный Chrome. На Linux/CI:

```bash
npx playwright install --with-deps chromium
PLAYWRIGHT_BROWSER=chromium npm run test:e2e
```

## Сборка и деплой

```bash
VITE_BASE=/edu-games/ npm run build
```

Workflow `../.github/workflows/deploy.yml` собирает каталог и публикует `dist` через GitHub Pages.

## JSON-прогресс

- Каждая игра пишет срез в `localStorage`.
- Экспорт — на карте уровней.
- Импорт: BOM, проверка схемы, `Слить` или `Заменить`.
- Merge: лучшие звёзды/счёт, unlock не откатывается.
- Схема: `../progress.schema.json`.

## Quality gate

```bash
node ../.opencode/skills/game-quality-gate/scripts/check-evidence.mjs qa/evidence/signal-noise/review.json
node ../.opencode/skills/game-quality-gate/scripts/check-evidence.mjs qa/evidence/prompt-forge/review.json
```

- Signal / Noise: **SHIP WITH CAVEATS** (92/100, anti-slop 2/10), 5 AI-assisted persona-сессий.
- Prompt Forge: **BLOCK** до 5 плейтестов.
- Остальные девять: automated floor green, гейт не открыт.

Подробности: `../docs/QUALITY.md`.

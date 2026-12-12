# SkillForge app

Vite + React + TypeScript приложение с одиннадцатью бесплатными статическими играми.
Один hash-роутер, общие токены, отдельный прогресс и JSON у каждой игры.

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

Открой `http://localhost:5173`. Vite обслуживает hash-маршруты без серверного
fallback, поэтому приложение совместимо с GitHub Pages.

## Структура

```text
src/
  App.tsx           # ленивый выбор игры по hash + title
  index.css         # токены, общие компоненты, responsive
  levels.ts         # Signal / Noise
  progress.ts
  scoring.ts
  prompt-forge/     # Prompt Forge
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

Каждая игра — самостоятельный модуль с `GameApp.tsx`, `levels.ts`, `engine.ts`,
`progress.ts`, `types.ts`, `styles.css`. Контракт: `src/games/README.md`.

## Проверки

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

Сейчас: **235 unit-тестов** (14 файлов) и **21 E2E** на одиннадцать игр.

E2E использует установленный Chrome. На Linux/CI:

```bash
npx playwright install --with-deps chromium
PLAYWRIGHT_BROWSER=chromium npm run test:e2e
```

## Сборка и деплой

```bash
VITE_BASE=/edu-games/ npm run build
```

Основной workflow лежит в корне репозитория: `../.github/workflows/deploy.yml`.
Он собирает этот каталог и публикует `dist` через GitHub Pages.

## JSON-прогресс

- Каждая игра пишет свой срез в `localStorage`.
- Экспорт доступен на карте уровней.
- Импорт: BOM, проверка схемы, `Слить` или `Заменить`.
- Merge сохраняет лучшие звёзды/счёт и не откатывает unlock.
- Общая схема: `../progress.schema.json`.

## Quality gate

```bash
node ../.opencode/skills/game-quality-gate/scripts/check-evidence.mjs qa/evidence/signal-noise/review.json
node ../.opencode/skills/game-quality-gate/scripts/check-evidence.mjs qa/evidence/prompt-forge/review.json
```

- Signal / Noise: **SHIP WITH CAVEATS** (92/100, anti-slop 2/10) на 5 AI-assisted
  persona-сессиях.
- Prompt Forge: **BLOCK** до 5 плейтестов.
- Zero Day, Archipelago, Product Pulse, ML Flow, Legacy Maze, Flow Factory,
  Data Detective, Bridge the Gap, Crisis Bridge: automated floor green, гейт не открыт.

Подробности: `../docs/QUALITY.md`.

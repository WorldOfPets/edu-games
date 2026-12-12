<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner.svg">
  <img src="docs/banner.svg" alt="SkillForge — бесплатные статические игры для IT-навыков" width="100%">
</picture>

# SkillForge

Бесплатные статические веб-игры, которые учат рабочим IT-навыкам через решения, а не
через тесты. Один навык — одна игра: данные, промпты, инциденты, архитектура, продукт,
регуляторика. Без аккаунтов, бэкенда, платежей и API-ключей.

**11 игр играбельны · 12 уровней в каждой · 3 главы · финальный босс**

**Играть:** [worldofpets.github.io/edu-games](https://worldofpets.github.io/edu-games/)

[![Pages](https://img.shields.io/badge/GitHub%20Pages-static-0e6f6b)](https://worldofpets.github.io/edu-games/)
[![Stack](https://img.shields.io/badge/Vite-React%2019%20%2B%20TypeScript-1d2a32)](skillforge/package.json)
[![Accessibility](https://img.shields.io/badge/WCAG-2.2%20AA-3d6b4f)](docs/QUALITY.md)
[![License](https://img.shields.io/badge/license-MIT-b8ab99)](LICENSE)

## Игры

| Игра | Навык | Что делаешь | Маршрут |
| --- | --- | --- | --- |
| **Signal / Noise** | Data literacy | Отделяешь сигнал от шума в метриках, ищешь искажения, защищаешь диагноз перед советом директоров | `#/` |
| **Prompt Forge** | AI / промпты | Собираешь агента из модулей и проводишь его через три ворот: роль, контекст, tools, RAG, guardrails, red team | `#/prompt-forge` |
| **Zero Day: Office** | ИБ / инциденты | Ведёшь 12 инцидентов в ролях SOC, инженера, юриста и коммуникаций: фишинг, шифровальщик, 152-ФЗ | `#/games/zero-day` |
| **Archipelago** | Архитектура / cloud | Проектируешь сервис, переживаешь скачок трафика и отказ зоны, держишь SLA и бюджет | `#/games/archipelago` |
| **Product Pulse** | Продукт / метрики | Ведёшь продукт от интервью до совета директоров: MVP, A/B, retention, CAC/LTV | `#/games/product-pulse` |
| **ML Flow** | ML / данные | Собираешь пайплайн без утечек и переобучения, выбираешь метрику под задачу, запускаешь в прод | `#/games/ml-flow` |
| **Legacy Maze** | Миграция / RU-стек | Переводишь три системы на российский стек: волны, зависимости, бюджет, 152-ФЗ и 187-ФЗ | `#/games/legacy-maze` |
| **Flow Factory** | Производство | Строишь линию, находишь узкое место, переживаешь сбой и считаешь стоимость смены | `#/games/flow-factory` |
| **Data Detective** | SQL / данные | Собираешь запрос, находишь аномалию в грязной базе и защищаешь вывод в суде | `#/games/data-detective` |
| **Bridge the Gap** | Коммуникации | Объясняешь решение инженеру, продакту, финансам и клиенту — и проверяешь, что поняли | `#/games/bridge-the-gap` |
| **Crisis Bridge** | Инциденты / роли | Спасаешь сервис в hotseat: у каждой роли свой дашборд, runbook и таймер | `#/games/crisis-bridge` |

В разработке: **Comms Relay**, **Tiny Machine**, **Logic Gate Lab** — следующая
волна портфеля из 19.

### Скриншоты

| Signal / Noise | Prompt Forge |
| --- | --- |
| ![Signal / Noise](docs/screenshots/signal-noise-hub.png) | ![Prompt Forge](docs/screenshots/prompt-forge.png) |

| Zero Day: Office | Archipelago |
| --- | --- |
| ![Zero Day: Office](docs/screenshots/zero-day.png) | ![Archipelago](docs/screenshots/archipelago.png) |

| ML Flow | Legacy Maze | Flow Factory |
| --- | --- | --- |
| ![ML Flow](docs/screenshots/ml-flow.png) | ![Legacy Maze](docs/screenshots/legacy-maze.png) | ![Flow Factory](docs/screenshots/flow-factory.png) |

| Data Detective | Bridge the Gap | Crisis Bridge |
| --- | --- | --- |
| ![Data Detective](docs/screenshots/data-detective.png) | ![Bridge the Gap](docs/screenshots/bridge-the-gap.png) | ![Crisis Bridge](docs/screenshots/crisis-bridge.png) |

| Product Pulse | Мобильная версия |
| --- | --- |
| ![Product Pulse](docs/screenshots/product-pulse.png) | ![390px](docs/screenshots/mobile.png) |

## Быстрый старт

```bash
git clone https://github.com/WorldOfPets/edu-games.git
cd edu-games/skillforge
npm install
npm run dev
```

Открой `http://localhost:5173/`. Vite подхватит `#/` и остальные hash-маршруты.

```bash
npm run typecheck   # strict TypeScript
npm run lint        # oxlint
npm test            # unit: движки, уровни, прогресс, JSON
npm run test:e2e    # Playwright: прохождение, импорт/экспорт, 390px
npm run build       # production-сборка
```

E2E использует установленный Chrome. На Linux/CI:

```bash
npx playwright install --with-deps chromium
PLAYWRIGHT_BROWSER=chromium npm run test:e2e
```

## Как устроено

```text
edu-games/
├─ skillforge/                 # Vite + React + TypeScript приложение
│  ├─ src/
│  │  ├─ App.tsx               # hash-роутер и ленивая загрузка игр
│  │  ├─ levels.ts             # Signal / Noise: 12 уровней
│  │  ├─ prompt-forge/         # Prompt Forge: уровни, движок, прогресс, UI
│  │  └─ games/
│  │     ├─ zero-day/          # инцидент-респонс
│  │     ├─ archipelago/       # архитектурная симуляция
│  │     └─ product-pulse/     # продуктовая симуляция
│  ├─ tests/                   # unit + Playwright E2E
│  ├─ qa/evidence/             # скриншоты, axe, gate-отчёты по каждой игре
│  └─ .github/workflows/       # локальный workflow (основной — в корне)
├─ design-system/skillforge/   # токены и направление
├─ docs/                       # архитектура, качество, roadmap
├─ games.registry.json         # реестр 19 игр
├─ progress.schema.json        # JSON Schema прогресса
└─ .github/workflows/          # деплой на GitHub Pages
```

Каждая игра — самостоятельный модуль:

```text
src/games/<slug>/
  GameApp.tsx      # default export, hub + игровой экран + import/export
  levels.ts        # 12 уровней, 3 главы × 4, финальный босс
  engine.ts        # детерминированная симуляция и scoring
  progress.ts      # localStorage, JSON, merge, миграции
  types.ts
  styles.css       # scoped-стили
```

Общие правила:

- **Статика.** Vite + React + TypeScript, HashRouter, GitHub Pages. Нет сервера.
- **12 уровней.** 3 главы по 4, двенадцатый — босс, который синтезирует главы.
- **Прогресс локально.** `localStorage`, ключ `skillforge.<game>.v1`.
- **JSON export/import.** BOM, валидация схемы, merge по лучшему результату, замена.
- **Детерминизм.** Никаких реальных LLM-вызовов и случайных исходов.
- **Доступность.** 390px+, клавиатура, reduced motion, контраст WCAG 2.2 AA.
- **Честный гейт.** Игра не считается готовой без плейтестов и evidence.

## Качество

Автоматическая проверка на момент публикации:

| Проверка | Результат |
| --- | --- |
| TypeScript strict | PASS |
| oxlint | PASS, 0 warnings |
| Unit | 235 тестов, 14 файлов |
| Playwright E2E | 21 сценарий |
| axe-core WCAG 2.2 AA | 0 нарушений на 11 играх |
| Production build | main 89.9 KB gzip, игры — отдельными чанками |
| 390 / 768 / 1440 | нет горизонтального скролла |

Подробности и ссылки на evidence: [`docs/QUALITY.md`](docs/QUALITY.md).

### Статус quality gate

| Игра | Балл | Вердикт | Что осталось |
| --- | ---: | --- | --- |
| Signal / Noise | 92/100 | SHIP WITH CAVEATS | 5 человеческих плейтестов, screen reader, LCP/CLS/INP |
| Prompt Forge | 89/100 | BLOCK | 5 плейтестов, ревью формулировок модулей |
| Zero Day: Office | — | automated floor green | плейтесты, ручной screen reader |
| Archipelago | — | automated floor green | плейтесты, баланс сложности |
| Product Pulse | — | automated floor green | плейтесты, проверка экономики |
| Data Detective | — | automated floor green | плейтесты, SQL-ревью, game-feel |
| Bridge the Gap | — | automated floor green | плейтесты, RU/EN, game-feel |
| Crisis Bridge | — | automated floor green | плейтесты, ИБ-ревью, game-feel |
| ML Flow | — | automated floor green | плейтесты, ML-ревью утечек |
| Legacy Maze | — | automated floor green | плейтесты, архитектор и юрист |
| Flow Factory | — | automated floor green | плейтесты, ревью queueing-модели |

Пять сессий Signal / Noise — **AI-assisted persona-прогоны, а не живые люди**. Они
закрывают внутренний гейт, но не заменяют человеческую валидацию. Поэтому публичный
запуск помечен caveat'ами, а Prompt Forge остаётся `BLOCK`.

## Roadmap

- [x] Signal / Noise
- [x] Prompt Forge
- [x] Zero Day: Office
- [x] Archipelago
- [x] Product Pulse
- [x] ML Flow
- [x] Legacy Maze
- [x] Flow Factory
- [x] Data Detective
- [x] Bridge the Gap
- [x] Crisis Bridge
- [ ] Data Detective
- [ ] Bridge the Gap
- [ ] Crisis Bridge
- [ ] Comms Relay
- [ ] Tiny Machine
- [ ] Logic Gate Lab
- [ ] Civic Stack
- [ ] Vim Quest
- [ ] Compliance Quest
- [ ] Domain Detective
- [ ] Learning Loop

Оценка завершённости и приоритеты: [`TODO.md`](TODO.md).
Аудит «тренажёр → игра» и редизайн: [`GAME-DESIGN.md`](GAME-DESIGN.md).

Полный план: [`it-skills-games-production-plan.html`](it-skills-games-production-plan.html).
Реестр: [`games.registry.json`](games.registry.json). Ближайшие задачи:
[`docs/ROADMAP.md`](docs/ROADMAP.md).

## Что сознательно не входит

- Бэкенд, база данных, реальные аккаунты и платежи.
- PII и публичные лидерборды.
- Реальные вызовы LLM/облаков и API-ключи.
- Бесконечный open-world и multiplayer.

## Лицензия

Код — [MIT](LICENSE). Названия продуктов принадлежат их правообладателям; сценарии,
компании и данные вымышлены.

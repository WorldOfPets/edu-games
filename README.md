<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner.svg">
  <img src="docs/banner.svg" alt="SkillForge — бесплатные статические игры для IT-навыков" width="100%">
</picture>

# SkillForge

17 бесплатных статических веб-игр для IT-навыков. Учат через решения, а не тесты.
Без аккаунтов, бэкенда, платежей и API-ключей.

**19 игр в проде · 12 уровней · 3 главы · финальный босс**

**Играть:** [worldofpets.github.io/edu-games](https://worldofpets.github.io/edu-games/)

[![Pages](https://img.shields.io/badge/GitHub%20Pages-static-0e6f6b)](https://worldofpets.github.io/edu-games/)
[![Stack](https://img.shields.io/badge/Vite-React%2019%20%2B%20TypeScript-1d2a32)](skillforge/package.json)
[![Accessibility](https://img.shields.io/badge/WCAG-2.2%20AA-3d6b4f)](docs/QUALITY.md)
[![License](https://img.shields.io/badge/license-MIT-b8ab99)](LICENSE)

## Игры

| Игра | Навык | Что делаешь | Маршрут |
| --- | --- | --- | --- |
| **Signal / Noise** | Data literacy | Сигнал от шума, искажения, защита диагноза перед советом директоров | `#/` |
| **Prompt Forge** | AI / промпты | Агент из модулей, трое ворот: роль, контекст, tools, RAG, guardrails, red team | `#/prompt-forge` |
| **Zero Day: Office** | ИБ / инциденты | 12 инцидентов в ролях SOC, инженера, юриста, коммуникаций: фишинг, шифровальщик, 152-ФЗ | `#/games/zero-day` |
| **Archipelago** | Архитектура / cloud | Сервис, скачок трафика, отказ зоны, SLA и бюджет | `#/games/archipelago` |
| **Product Pulse** | Продукт / метрики | Продукт от интервью до совета директоров: MVP, A/B, retention, CAC/LTV | `#/games/product-pulse` |
| **ML Flow** | ML / данные | Пайплайн без утечек и переобучения, метрика под задачу, прод | `#/games/ml-flow` |
| **Legacy Maze** | Миграция / RU-стек | Три системы на российский стек: волны, зависимости, бюджет, 152-ФЗ, 187-ФЗ | `#/games/legacy-maze` |
| **Flow Factory** | Производство | Линия, узкое место, сбой, стоимость смены | `#/games/flow-factory` |
| **Data Detective** | SQL / данные | Запрос, аномалия в грязной базе, защита вывода в суде | `#/games/data-detective` |
| **Bridge the Gap** | Коммуникации | Решение для инженера, продакта, финансов и клиента; проверка понимания | `#/games/bridge-the-gap` |
| **Crisis Bridge** | Инциденты / роли | Hotseat: у каждой роли свой дашборд, runbook и таймер | `#/games/crisis-bridge` |
| **Comms Relay** | Связь | Факты между станциями, сигнал по линии, ловушки | `#/games/comms-relay` |
| **Tiny Machine** | Алгоритмы | Программа робота из блоков: циклы, условия, память | `#/games/tiny-machine` |
| **Logic Gate Lab** | Логика | Схемы из вентилей до мини-процессора | `#/games/logic-gate-lab` |
| **Civic Stack** | Город | Сервисы по районам, день, SLA и бюджет | `#/games/civic-stack` |
| **Vim Quest** | Vim | Реальные команды в песочнице | `#/games/vim-quest` |
| **Compliance Quest** | Регуляторика | AI-система, улики, аудит | `#/games/compliance-quest` |
| **Domain Detective** | Домен | Сигналы и когорты: fraud, churn, watchlist | `#/games/domain-detective` |
| **Learning Loop** | Обучение | Календарь, энергия, интервальные повторения | `#/games/learning-loop` |

Все 19 игр в проде.

### Скриншоты

| ![Signal / Noise](docs/screenshots/signal-noise-hub.png) | ![Prompt Forge](docs/screenshots/prompt-forge.png) | ![Zero Day: Office](docs/screenshots/zero-day.png) |
| --- | --- | --- |
| ![Archipelago](docs/screenshots/archipelago.png) | ![Product Pulse](docs/screenshots/product-pulse.png) | ![ML Flow](docs/screenshots/ml-flow.png) |
| ![Legacy Maze](docs/screenshots/legacy-maze.png) | ![Flow Factory](docs/screenshots/flow-factory.png) | ![Data Detective](docs/screenshots/data-detective.png) |
| ![Bridge the Gap](docs/screenshots/bridge-the-gap.png) | ![Crisis Bridge](docs/screenshots/crisis-bridge.png) | ![390px](docs/screenshots/mobile.png) |

## Быстрый старт

```bash
git clone https://github.com/WorldOfPets/edu-games.git
cd edu-games/skillforge
npm install
npm run dev
```

Открой `http://localhost:5173/`.

```bash
npm run typecheck   # strict TypeScript
npm run lint        # oxlint
npm test            # unit: движки, уровни, прогресс, JSON
npm run test:e2e    # Playwright: прохождение, импорт/экспорт, 390px
npm run build       # production-сборка
```

E2E идёт в установленном Chrome. Linux/CI:

```bash
npx playwright install --with-deps chromium
PLAYWRIGHT_BROWSER=chromium npm run test:e2e
```

## Структура

```text
edu-games/
├─ skillforge/          # Vite + React + TypeScript: src/, tests/, qa/evidence/
├─ design-system/       # токены и направление
├─ docs/                # архитектура, качество, roadmap
├─ games.registry.json  # реестр 19 игр
├─ progress.schema.json # JSON Schema прогресса
└─ .github/workflows/   # деплой на GitHub Pages
```

Игра — модуль `src/games/<slug>/`: `GameApp.tsx` (hub, экран игры, import/export),
`levels.ts` (12 уровней: 3 × 4 + босс), `engine.ts` (симуляция и scoring),
`progress.ts` (`localStorage`, JSON, merge, миграции), `types.ts`, `styles.css`.

Правила:

- **Статика.** Vite + React + TypeScript, HashRouter, GitHub Pages. Нет сервера.
- **12 уровней.** 3 главы по 4, двенадцатый — босс, синтез глав.
- **Прогресс локально.** `localStorage`, ключ `skillforge.<game>.v1`.
- **JSON.** BOM, схема, merge по лучшему результату, замена.
- **Детерминизм.** Без реальных LLM-вызовов и случайных исходов.
- **Доступность.** 390px+, клавиатура, reduced motion, WCAG 2.2 AA.
- **Гейт.** Без плейтестов и evidence игра не готова.

## Качество

| Проверка | Результат |
| --- | --- |
| TypeScript strict | PASS |
| oxlint | PASS, 0 warnings |
| Unit | 459 тестов, 20 файлов |
| Playwright E2E | 29 сценариев |
| axe-core WCAG 2.2 AA | 0 нарушений на 19 играх |
| Production build | main 91.3 KB gzip, игры отдельными чанками |
| 390 / 768 / 1440 | нет горизонтального скролла |

Evidence и детали: [`docs/QUALITY.md`](docs/QUALITY.md).

### Quality gate

Signal / Noise — SHIP WITH CAVEATS (92/100). Prompt Forge — BLOCK (89/100).
Остальные девять — automated floor green.

Всем играм до публичного запуска: 5 человеческих плейтестов и ручной screen reader.

| Игра | Специфика |
| --- | --- |
| Signal / Noise | LCP/CLS/INP |
| Prompt Forge | ревью модулей |
| Zero Day: Office | — |
| Archipelago | баланс |
| Product Pulse | экономика |
| Data Detective | SQL-ревью, game-feel |
| Bridge the Gap | RU/EN, game-feel |
| Crisis Bridge | ИБ-ревью, game-feel |
| ML Flow | ML-ревью утечек |
| Legacy Maze | архитектор, юрист |
| Flow Factory | queueing-модель |

Пять сессий Signal / Noise — AI-assisted persona-прогоны, не живые люди. Они
закрывают внутренний гейт, но не заменяют человеческую валидацию. Поэтому запуск
с caveat'ами, а Prompt Forge остаётся `BLOCK`.

## Roadmap

В проде 11 игр — в таблице выше.
Волна 4: Comms Relay, Tiny Machine, Logic Gate Lab.
Волна 5: Civic Stack, Vim Quest, Compliance Quest.
Волна 6: Domain Detective, Learning Loop.

Оценка: [`TODO.md`](TODO.md). Аудит: [`GAME-DESIGN.md`](GAME-DESIGN.md).
План: [`it-skills-games-production-plan.html`](it-skills-games-production-plan.html).
Реестр: [`games.registry.json`](games.registry.json). Задачи:
[`docs/ROADMAP.md`](docs/ROADMAP.md).

## Что не входит

Бэкенд, база данных, аккаунты, платежи, PII, публичные лидерборды. Реальные
вызовы LLM и облаков, API-ключи. Бесконечный open-world и multiplayer.

## Лицензия

Код — [MIT](LICENSE). Названия продуктов принадлежат правообладателям; сценарии,
компании и данные вымышлены.

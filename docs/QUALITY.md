# Качество

Принцип: игра не считается готовой, пока это не подтверждено воспроизводимыми
артефактами. Скриншоты, axe и тесты лежат в `skillforge/qa/evidence/<game>/`.

## Автоматическая проверка

| Проверка | Команда | Результат |
| --- | --- | --- |
| Типы | `npm run typecheck` | PASS, strict |
| Линт | `npm run lint` | PASS, 0 warnings |
| Unit | `npm test` | 235 тестов, 14 файлов |
| E2E | `npm run test:e2e` | 21 сценарий |
| Build | `npm run build` | PASS |
| axe | `qa/evidence/*/axe.json` | 0 нарушений WCAG 2.2 A/AA |
| Mobile | 390×844 | нет горизонтального скролла |
| Tablet | 768×1024 | нет горизонтального скролла |
| Desktop | 1440×900 / 1000 | проверено |

Сборка: main 89.9 KB gzip, игры — отдельными lazy-чанками (13.8–58.0 KB gzip),
CSS 1.3–5.8 KB gzip на маршрут.

## Покрытие

Unit-тесты проверяют:

- структуру: 12 уровней, 3 главы × 4, финальный босс;
- решаемость каждого уровня в рамках слотов/бюджета;
- детерминированный движок и границы счёта;
- звёзды, unlock, best score, attempts, достижения;
- JSON: round-trip, BOM, неверная схема, битый JSON, merge;
- конкретные механики: утечки в ML, узкое место линии, роли инцидента и т. д.

E2E проверяет:

- прохождение первого уровня Signal / Noise и Prompt Forge;
- провал теста → понятная причина → исправление;
- export → очистка localStorage → import → merge;
- hub + первый уровень каждой игры;
- полный первый уровень ML Flow: 4 слота → 3/3 теста → 3 звезды;
- полный первый уровень Legacy Maze: волна → метод → реестр → 98/100;
- полный первый уровень Flow Factory: апгрейды → событие → 97/100;
- отсутствие горизонтального скролла на 390px.

## Game feel

Отдельная метрика: [`GAME-DESIGN.md`](../GAME-DESIGN.md). Средний Game Feel
Index по 11 играм — **~6,4/14**, Prompt Forge — **12/14**. Публичный запуск
требует ≥ 10/14 для каждой игры, поэтому у восьми игр ещё впереди игровой
редизайн, даже если автоматика зелёная.

## Статусы

| Игра | Gate | Балл | Что осталось |
| --- | --- | ---: | --- |
| Signal / Noise | SHIP WITH CAVEATS | 92 | 5 человеческих плейтестов, screen reader, performance |
| Prompt Forge | BLOCK | 89 | 5 плейтестов, ревью формулировок |
| Zero Day: Office | automated green | — | плейтесты, юрист, ИБ-ревью |
| Archipelago | automated green | — | плейтесты, баланс сложности |
| Product Pulse | automated green | — | плейтесты, проверка экономики |
| Data Detective | automated green | — | плейтесты, SQL-ревью, game-feel |
| Bridge the Gap | automated green | — | плейтесты, RU/EN, game-feel |
| Crisis Bridge | automated green | — | плейтесты, ИБ-ревью, game-feel |
| ML Flow | automated green | — | плейтесты, ML-ревью утечек |
| Legacy Maze | automated green | — | плейтесты, архитектор и юрист |
| Flow Factory | automated green | — | плейтесты, ревью queueing-модели |

### Про пять плейтестов Signal / Noise

Это **AI-assisted persona-сессии**, проведённые на реальном UI: пять разных
сценариев, включая мобильный, ошибку и retry. Они полезны для поиска багов и
слепых зон, но **не являются человеческой валидацией**. Поэтому:

- внутренний вердикт — SHIP WITH CAVEATS;
- публичный запуск требует 5 живых игроков;
- мы не называем эти сессии «пользователями» и не выдаём их за research.

## Quality gate

```bash
cd skillforge
node ../.opencode/skills/game-quality-gate/scripts/check-evidence.mjs \
  qa/evidence/signal-noise/review.json
```

Скрипт требует:

- score и anti-slop в допустимых границах;
- пустой массив blockers;
- минимум 5 плейтестов;
- screenshots, axe, JSON round-trip, keyboard-only.

Порядок гейтов:

```text
scope → design direction → level design → TDD → build
      → anti-slop → browser QA/axe → quality gate → deploy
```

Если гейт падает, исправляется игра, а не отчёт.

## Evidence

```text
qa/evidence/<game>/
  review.md          # человекочитаемый отчёт
  axe.json           # raw axe + overflow
  screenshots/       # 390 / 768 / 1440
  review.json        # только для игр, где гейт реально открыт
```

Signal / Noise и Prompt Forge имеют `review.json`. Для трёх новых игр гейт ещё не
открыт: нет 5 плейтестов, поэтому `review.json` не создаётся, чтобы не подменять
вердикт.

## Что нельзя фальсифицировать

- Скриншоты должны быть с реального билда.
- axe запускается на текущем UI, а не на макете.
- Плейтесты — реальные сессии; AI-assisted помечаются как AI-assisted.
- Баллы гейта не округляются вверх ради SHIP.

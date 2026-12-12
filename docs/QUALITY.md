# Качество

Готовность подтверждают воспроизводимые артефакты: `skillforge/qa/evidence/<game>/` — скриншоты, axe, тесты.

## Автоматика

| Проверка | Команда | Результат |
| --- | --- | --- |
| Типы | `npm run typecheck` | PASS, strict |
| Линт | `npm run lint` | PASS, 0 warnings |
| Unit | `npm test` | 406 тестов на 17 игр, 14 файлов |
| E2E | `npm run test:e2e` | 27 сценариев |
| Build | `npm run build` | PASS |
| axe | `qa/evidence/*/axe.json` | 0 нарушений WCAG 2.2 A/AA |
| Mobile | 390×844 | нет горизонтального скролла |
| Tablet | 768×1024 | нет горизонтального скролла |
| Desktop | 1440×900 / 1000 | проверено |

Сборка: main 89.9 KB gzip; игры — lazy-чанки 13.8–58.0 KB gzip; CSS 1.3–5.8 KB gzip на маршрут.

## Покрытие

Unit-тесты: 12 уровней, 3 главы × 4, босс; решаемость в рамках слотов/бюджета; детерминизм и границы счёта; звёзды, unlock, best score, attempts, достижения; JSON round-trip, BOM, неверная схема, битый JSON, merge; утечки в ML, узкое место линии, роли инцидента.

E2E: первые уровни Signal / Noise и Prompt Forge; провал → причина → исправление; export → очистка localStorage → import → merge; hub и первый уровень каждой игры; ML Flow 4 слота → 3/3 теста → 3 звезды; Legacy Maze волна → метод → реестр → 98/100; Flow Factory апгрейды → событие → 97/100; 390px без горизонтального скролла.

## Game feel

[`GAME-DESIGN.md`](../GAME-DESIGN.md): средний индекс по 17 играм — **~6,4/14**, Prompt Forge — **12/14**. Публичный запуск требует ≥ 10/14 у каждой игры. Восьми играм нужен редизайн даже при зелёной автоматике. Человеческих плейтестов — 0.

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

Пять плейтестов Signal / Noise — AI-assisted persona-сессии на реальном UI: пять сценариев, в том числе мобильный, ошибка, retry. Они ищут баги и слепые зоны, но не заменяют человеческую валидацию. Вердикт — SHIP WITH CAVEATS. Публичный запуск требует 5 живых игроков. Сессии не называются «пользователями» и не выдаются за research.

## Quality gate

```bash
cd skillforge
node ../.opencode/skills/game-quality-gate/scripts/check-evidence.mjs \
  qa/evidence/signal-noise/review.json
```

Требования: score и anti-slop в границах, пустой blockers, ≥ 5 плейтестов, screenshots, axe, JSON round-trip, keyboard-only.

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

`review.json` есть у Signal / Noise и Prompt Forge. У остальных девяти игр нет 5 плейтестов, гейт не открыт, `review.json` не создаётся — иначе вердикт был бы подменён.

## Без фальсификаций

Скриншоты — с реального билда. axe — на текущем UI, не на макете. Плейтесты — реальные сессии, AI-assisted помечены. Баллы гейта не округляются вверх ради SHIP.

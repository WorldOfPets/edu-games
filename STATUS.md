# Статус SkillForge

Дата: 2026-12-13

## Два трека

| Трек | Игр | Уровней | Состояние |
| --- | ---: | ---: | --- |
| Старые веб-игры | 19 | 228 | в проде, полный прогресс/JSON, но 9 игр ниже Game Feel 10/14 |
| Phaser-аркады | 12 | 90 | 6 полные по 12 уровней, 6 прототипов по 3 |

Всего уровней в коде: **318**. Полных 12-уровневых игр: **25** (19 старых + 6 аркад). Аркадных прототипов: **6**.

## Проверки

- 782 unit-теста, 39 файлов.
- 29 Playwright E2E для старых 19 игр.
- Typecheck и production build проходят.
- Phaser-чанк: ~1.55 MB, 413 KB gzip.
- axe 0 на проверенных экранах, 390/768/1440 без overflow.
- 0 человеческих плейтестов.

## Game Feel

- 12–13/14: Signal Hunt, Product Tycoon, Zero Day Map, Archipelago, Bridge the Gap, Data Detective, ML Flow, Legacy Maze, Crisis Bridge, Flow Factory, Civic Stack, Learning Loop.
- 4–7/14: старые Signal / Noise, Product Pulse, Zero Day: Office, Legacy Maze, Crisis Bridge, ML Flow, Data Detective, Bridge the Gap, Archipelago.
- Prompt Forge и шесть новых веб-игр: 12/14.

## Что осталось

1. Signal Hunt, Product Tycoon, Zero Day Map, Archipelago, Bridge the Gap, Data Detective — готовы.
2. Остальные 6 аркад — довести до 12 уровней, карты и JSON-прогресса.
3. CC0-ассеты Kenney/Freesound и звук.
4. Заменить старые тренажёры аркадными версиями.
5. 5 человеческих плейтестов на игру, screen reader, performance.
6. Профильные ревью: юрист, ИБ, ML, архитектура, экономика.

## Оценка

- Технически: 19 старых игр + 12 аркад, сборка и тесты зелёные.
- Продуктово: аркады пока прототипы; полный 12-уровневый цикл есть только у старых игр.
- Публичная готовность: низкая из-за 0 плейтестов и незавершённого game-feel перехода.

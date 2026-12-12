# Data Detective — QA

Дата: 2026-12-12 · `#/games/data-detective`
Статус: автоматика зелёная, гейт не открыт (0/5).

## Проверки

- Юнит: 37 (`tests/unit/data-detective.test.ts`); E2E хаб и уровень 1 (`tests/e2e/games.spec.ts`).
- axe 0 (WCAG 2.2 A/AA, `axe.json`); 390×844 и 768×1024 без переполнения; typecheck, lint, build PASS.

## Игра

- 12 уровней, 3 главы × 4 + судебный босс; 3 вымышленные базы (41, 33, 40 строк) по 4–5 таблиц.
- Детерминированное SQL-подмножество: SELECT, агрегаты, INNER/LEFT JOIN, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT.
- Грязь: NULL, дубли ключей заказа, смешанные даты, выбросы, устаревшие логи.
- Баллы: проверки 45, доказательства 15, досье 40; ложное обвинение закрывает дело.
- localStorage `skillforge.data-detective.v1`, JSON merge/replace, 11 достижений.

## Скриншоты

`screenshots/1440-hub.png` · `screenshots/1440-level1.png` · `screenshots/768-level1.png` · `screenshots/390-level1.png`

## Пробелы

- Подмножество без OR, алиасов, CASE, CTE, union, подзапросов.
- Черновик запроса и проверки не переживают перезагрузку.
- LEFT JOIN и LIKE есть, но проверки их не требуют; Game Feel 6/14 — верстак, не детективная игра.

## До запуска

1. 5 человеческих плейтестов.
2. Ревью SQL-подмножества и ошибок практиком.
3. Game feel: схема как карта, запросы как блоки, улики как предметы.
4. Ручной скринридер.

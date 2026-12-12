# compliance-quest — QA

Дата: 2026-12-12 · Маршрут: #/games/compliance-quest

Статус: автоматика зелёная, гейт не открыт (0/5 человеческих плейтестов).

## Проверки

- Unit: PASS (в общем прогоне 406 тестов).
- E2E: hub и уровень 1 рендерятся без ошибок (	ests/e2e/games.spec.ts).
- axe WCAG 2.2 A/AA: 0 на hub и уровне 1.
- 390×844 и 768×1024: без горизонтального скролла.
- Typecheck, lint, build: PASS.

## Скриншоты

screenshots/1440-hub.png · screenshots/1440-level1.png · screenshots/768-level1.png · screenshots/390-level1.png

## Game Feel

12/14 (self-score из README/отчёта).

## До запуска

1. 5 человеческих плейтестов.
2. Ручной screen reader.
3. Профильное ревью предметной области.

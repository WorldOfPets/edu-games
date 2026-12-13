# Bridge the Gap Arcade — QA

Дата: 2026-12-13 · `#/arcade/bridge-gap`
Статус: автоматика зелёная, гейт не открыт (0/5 плейтестов).

## Проверки

- `npm run typecheck` — PASS.
- `npm run lint` — PASS; в `BridgeGapGame.tsx` нет предупреждений (два старых warning в `src/games/tiny-machine/GameApp.tsx`).
- `npm run test -- --run` — 782/782. Новые: `tests/unit/bridge-gap-arcade.test.ts` (11) + `tests/unit/bridge-gap-progress.test.ts` (13).
- `npx playwright test tests/e2e/bridge-gap-arcade.spec.ts` — 6/6.
- `npm run build` — PASS. `BridgeGapGame` chunk: 79.56 kB, 24.05 kB gzip.
- axe-core 4.14.1, теги WCAG 2.0/2.1/2.2 A/AA: 0 нарушений на карте и уровне 1 при 390×844, 768×1024, 1440×900; 0 на clear-состоянии, на боссе и на провале при 390×844.
- JSON export/import: BOM, merge без понижения, replace, битые файлы — покрыты юнитами и e2e.
- Keyboard-only: 1–8, Space, R, M — e2e-тест проходит.
- Reduced motion: `emulateMedia({ reducedMotion: 'reduce' })` — уровень проходится без анимаций.
- Переполнение: `scrollWidth <= innerWidth` на всех трёх ширинах.

## Скриншоты

`qa/evidence/bridge-gap-arcade/screenshots/`

- `map-390.png`, `map-768.png`, `map-1440.png`
- `run-390.png`, `run-768.png`, `run-1440.png`
- `clear-390.png`, `clear-768.png`, `clear-1440.png`
- `boss-run-390.png`, `boss-clear-390.png`

## Игра

- 12 уровней, 3 главы × 4 + совет директоров (уровень 12).
- Глава 1 — «ЗАМЕТЬ ВОЗРАЖЕНИЕ»: support-плитка должна отвечать на видимую иконку тревоги.
- Глава 2 — «ОТВЕТЬ ПО СУТИ»: после идеи нужно выбрать сильный ответ, а не удобную отписку.
- Глава 3 — «ДВА ГОЛОСА»: два слушателя, две просьбы; босс соединяет возражение и совет.
- Персонаж, пересказ, 3–5 плиток, 60–75 секунд, штраф 5 секунд, звёзды за попытку.
- Карта: 12 узлов, звёзды, лучший счёт, замки, текущий узел, главы Ⅰ–Ⅲ.
- Прогресс: `skillforge.bridge-gap-arcade.v1`, 36 звёзд, экспорт с BOM, импорт merge/replace.

## Пробелы

- 0/5 человеческих плейтестов; пороги звёзд и таймеры не отлажены на игроках.
- Ручной screen reader не прогонялся; canvas-контент не аудируется axe, доступный путь — DOM-плитки, aria-label, live-region и скрытая инструкция.
- Game Feel и anti-slop не оценены; гейт не открыт.
- Нет 60 fps-замера на слабом устройстве.
- Нет deep link на уровень; reload всегда возвращает на карту.
- Нет сохранения mute между reload.
- Только русский язык.
- Звук не проверялся вручную.

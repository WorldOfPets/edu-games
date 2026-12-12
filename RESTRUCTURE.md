# Реструктуризация: из тренажёров в игры

Дата: 2026-12-12
Причина: текущие игры читаются как дашборды. Текст, карточки и отчёт стоят до действия.
Цель: 19 коротких игр в духе Blockly Games — мир, один глагол, запуск, видимый результат.

## 1. Новый стандарт

Каждая игра:

- 12 уровней по 60–90 секунд, 3 главы × 4, босс.
- Один экран, один глагол, одна цель.
- Игрок действует до чтения. Брифинг ≤ 40 слов, остальное — в подсказке.
- Кнопка «Играть» запускает симуляцию; результат виден в мире, не в отчёте.
- Провал объясняет причину одной фразой и сразу даёт retry.
- 1–3 звезды за эффективность, лучший счёт, разблокировка.
- Карта уровней, маскот, звук, частицы, reduced motion.
- 390 px: touch/Tap, без горизонтального скролла.
- Никаких таблиц, JSON-редакторов и дашбордов на игровом экране.

## 2. Технологии

| Слой | Выбор | Лицензия |
| --- | --- | --- |
| Движок | **Phaser 3** | MIT |
| Альтернатива | Kaplay (MIT), Excalibur (BSD-2) | свободные |
| Сборка | Vite + TypeScript | MIT |
| Спрайты | Kenney packs | CC0 |
| Звук | Kenney / Freesound CC0 | CC0 |
| Шрифты | Google Fonts (OFL) | OFL |

Phaser выбран за стабильность, 2D-физику, тайлы, частицы, звук и работу с Vite/GitHub Pages.
Godot не берём: отдельный экспорт и второй тулчейн.

Ассеты:

- Kenney: `Platformer Pack`, `UI Pack`, `Impact Sounds`, `Interface Sounds` — CC0.
- OpenGameArt: CC0-подборки, проверять лицензию каждого файла.
- Freesound: только CC0.
- Все ассеты складывать в `public/assets/<pack>/` с `CREDITS.md`.

## 3. Архитектура

```text
src/arcade/
  ArcadeHost.tsx      # Phaser game mount, pause, resize, sound
  scenes/             # общие сцены: Boot, Map, Level, Result
  core/               # progress, stars, input, audio, save
  games/<slug>/       # сцены и правила конкретной игры
public/assets/        # CC0 спрайты и звуки
```

Правила:

- Phaser-сцена владеет игровым циклом; React — только оболочка и JSON-прогресс.
- Прогресс: `localStorage`, ключ `skillforge.<slug>.v1`, экспорт/импорт.
- Никаких сетевых вызовов и LLM.
- Каждая игра — отдельный lazy-чанк.

## 4. 19 игр: жанр и глагол

| Игра | Жанр | Глагол | Уровень |
| --- | --- | --- | --- |
| Signal / Noise | hidden-object / detective | найди аномалию лупой | 60 сек |
| Prompt Forge | block-programming | собери программу агента | 90 сек |
| Zero Day | tower-defense / crisis | изолируй узел | 90 сек |
| Archipelago | island builder | поставь сервис | 90 сек |
| Product Pulse | tycoon | выбери ход и запусти неделю | 60 сек |
| ML Flow | pipe puzzle | соедини пайплайн | 90 сек |
| Legacy Maze | maze / path puzzle | проведи миграцию | 90 сек |
| Flow Factory | automation | поставь станок | 90 сек |
| Data Detective | query puzzle | собери запрос из блоков | 90 сек |
| Domain Detective | anomaly hunt | отметь сигнал | 60 сек |
| Bridge the Gap | charades / dialogue | объясни без слов | 60 сек |
| Crisis Bridge | escape-room hotseat | передай факт | 120 сек |
| Comms Relay | Keep Talking | передай пакет | 90 сек |
| Tiny Machine | programming puzzle | запрограммируй робота | 90 сек |
| Logic Gate Lab | circuit puzzle | собери вентиль | 90 сек |
| Civic Stack | city builder | поставь сервис | 90 сек |
| Vim Quest | terminal puzzle | набери команду | 60 сек |
| Compliance Quest | card sorting | классифицируй риск | 60 сек |
| Learning Loop | deckbuilder | разложи неделю | 60 сек |

## 5. Порядок

**Фаза 0 — движок и эталон.**
Phaser-хост, Boot/Map/Level/Result, звук, input, прогресс.
Пилот: **Signal Hunt** — 3 уровня, 60 секунд, лупа, аномалии, звёзды.
Критерий: играбельно без текста, 60 fps, 390 px, axe AA, Game Feel ≥ 12/14.

**Фаза 1 — худшие.**
Signal / Noise, Product Pulse, Zero Day, Legacy Maze, Crisis Bridge.

**Фаза 2 — средние.**
ML Flow, Data Detective, Bridge the Gap, Archipelago, Flow Factory.

**Фаза 3 — хорошие.**
Prompt Forge, Comms Relay, Tiny Machine, Logic Gate Lab, Civic Stack, Vim Quest, Compliance Quest, Learning Loop — перевести на общий Phaser-хост и убрать остатки форм.

**Фаза 4 — валидация.**
5 человеческих плейтестов на игру, screen reader, performance, gate.

## 5.5. Интерфейс без слов

Правило Scratch: управление понятно по форме, а не по абзацу.

- Кнопки — иконки: ↻, 🔊, ◎, ▶, ✕.
- Подписи — одно слово или число. Никаких предложений в HUD.
- Инструкция только в `aria-label` и скрытом тексте для screen reader.
- Цвет и положение показывают состояние; текст не дублирует его.
-Ошибка — одна фраза, не абзац.

## 6. Критерии приёмки

- [ ] 12 уровней, 3 главы, босс.
- [ ] Брифинг ≤ 40 слов, первое действие ≤ 5 секунд.
- [ ] Запуск и видимый результат.
- [ ] Провал объясняет причину одной фразой.
- [ ] 390/768/1440, 60 fps, reduced motion.
- [ ] Звук можно выключить.
- [ ] JSON export/import.
- [ ] Game Feel ≥ 12/14.
- [ ] 5 человеческих плейтестов.
- [ ] axe AA, keyboard-only.

## 7. Что выбрасываем

- Дашборды, таблицы, длинные брифинги, отчёты после уровня.
- Карточки «выбери один из трёх» как основную механику.
- Текстовые JSON-редакторы на игровом экране.
- Прогресс, который нельзя объяснить одной фразой.

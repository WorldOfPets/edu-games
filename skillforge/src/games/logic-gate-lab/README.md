# Logic Gate Lab

Логическая лаборатория SkillForge: игрок собирает схемы на breadboard-стенде,
проверяет их по таблице истинности и старается уложиться в минимум вентилей.

`#/games/logic-gate-lab` — карта опытов, `#/games/logic-gate-lab/play/:level` — стенд.

## Game loop

1. На карте выбрать опыт. Доступен следующий уровень после пройденного.
2. На стенде перетащить вентиль из палитры в свободное гнездо.
3. Соединить выход со входом: клик по порту, затем по другому порту (или Tab + Enter).
4. Переключать входы A/B/Cin и смотреть, как меняются лампы.
5. Нажать «Проверить». Сигнал идёт по проводам, таблица заполняется строка за строкой.
6. Строка с ошибкой краснеет, лампа и провод подсвечиваются. Исправить и проверить снова.
7. Победа — все строки сошлись: конфетти, звёзды, следующий опыт.

Один новый приём на уровень; в главе 3 финальный босс — мини-процессор.

| Глава | Опыты | Новое |
| --- | --- | --- |
| 1. Вентили | НЕ из NAND, И/ИЛИ, XOR, полусумматор | NAND универсален; сумма и перенос |
| 2. Память | полный сумматор, мультиплексор, защёлка, чтение RAM | перенос, выбор по биту, прошлое состояние, адрес |
| 3. Процессор | дешифратор, компаратор, АЛУ, мини-процессор | код операции управляет машиной |

## Controls

- **Мышь / палец:** палитра → гнездо; порт → порт; вентиль — клик меняет тип;
  переключатель входа — клик; «Сброс» очищает стенд.
- **Drag-and-drop:** вентиль из палитры на стенд, вентиль по стенду — перетаскиванием.
  На тач-устройствах используется tap-to-place (те же действия без drag).
- **Клавиатура:** Tab по портам и вентилям, Enter/Space — выбрать порт или сменить тип.
  На выбранном вентиле: стрелки двигают по сетке, Delete/Backspace убирает.
  Escape отменяет начатое соединение. Таблица и результат объявляются через `aria-live`.
- **Проверка:** кнопка «Проверить» в верхней панели стенда.

## Scoring

- Вентилей не больше `par` — 3★.
- `par + 1…2` — 2★.
- Больше — 1★ (если схема сошлась).
- Score: `100 − 8 × (вентилей − par) − 3 × (попыток − 1)`, минимум 30.
- Лучшие звёзды, score и минимум вентилей сохраняются; повторное прохождение
  не ухудшает результат.
- 10 достижений: первый сигнал, три звезды на NAND, полусумматор, полный сумматор,
  память, дешифратор, АЛУ, процессор, 8 экономных схем, 36 звёзд.

## Progress

- localStorage key: `skillforge.logic-gate-lab.v1`.
- Схема: `schemaVersion: 1`, `app: 'skillforge'`, `games['logic-gate-lab']` с
  `levels` и `achievements`.
- Уровень: `status`, `stars`, `bestScore`, `bestGates`, `attempts`, `completedAt`.
- Экспорт — JSON-файл `skillforge-logic-gate-lab-progress.json`.
- Импорт: BOM (`\uFEFF`) снимается, схема валидируется, доступны «Слить» и «Заменить».
  Merge берёт максимум звёзд/score/attempts и минимум вентилей.
- In-progress circuit не сохраняется: после перезагрузки стенд чистый, прогресс — нет.

## Files

```text
src/games/logic-gate-lab/
  GameApp.tsx   # map, bench, SVG wires, drag/wire interactions, run animation
  levels.ts     # 12 levels, truth tables, palettes, reference circuits
  engine.ts     # gate evaluator, topology/cycle detection, table check, scoring
  progress.ts   # localStorage, JSON validation, merge, achievements
  types.ts      # shared types
  styles.css    # scoped lgl-* styles
  README.md
tests/unit/logic-gate-lab.test.ts
```

## Verification

- `npx vitest run tests/unit/logic-gate-lab.test.ts` — 28 passed.
  Tests cover 12 levels / 3 chapters / 4 each, palette validity, every target table
  solved by its reference circuit, gate truth tables, fan-out, cycles, missing lamps,
  gate limits, stars/score, unlock, record, achievements, BOM, invalid schema, merge.
- Temporary browser QA (removed from the repo) at 390×844, 768×1024, 1440×900:
  no page overflow; board scrolls inside its container; keyboard placement and wiring
  work; drag-and-drop places a gate; failure highlights the failing row; solve shows
  3 stars; axe-core WCAG 2.2 AA scan returned 0 violations on map/level/result/failure;
  no console errors. `prefers-reduced-motion` disables animations.
- Not run: full suite/build (parallel agents in the same worktree).

## Game Feel self-score

Scale 0–2, max 14 (per `GAME-DESIGN.md`).

| Criterion | Score | Why |
| --- | ---: | --- |
| Мир | 2 | Breadboard-стенд, входы-переключатели, лампы, провода, лаборант Логик. |
| Глагол | 2 | Тащить вентили, соединять порты, щёлкать входы, менять тип. |
| Запуск | 2 | «Проверить» запускает сигнал: провода пульсируют, таблица идёт по строкам. |
| Цель | 2 | Мир меняется: лампы, зелёная таблица, конфетти, следующий опыт. |
| Сок | 1 | Пульсы, свечение, flip, shake, конфетти; звука нет. |
| Действие до чтения | 2 | Бриф ≤ 60 слов, палитра и «Проверить» над стендом; первый вентиль ставится сразу. |
| Реплей | 2 | Звёзды за par, счёт за вентили, «Пересобрать» после победы. |
| **Итого** | **13/14** | Самооценка, не заменяет `game-quality-gate`. |

## Integration

`GameApp.tsx` сам читает hash-маршруты и не требует props. В общий `src/App.tsx`
(не редактировался по условиям задачи) нужно добавить ленивый импорт и ветку:

```tsx
const LogicGateLabApp = lazy(() => import('./games/logic-gate-lab/GameApp'))

// title
hash.startsWith('#/games/logic-gate-lab')
  ? 'Logic Gate Lab — SkillForge'
  : ...

// render
hash.startsWith('#/games/logic-gate-lab') ? <LogicGateLabApp /> : ...
```

Маршрут должен проверяться **до** fallback `SignalApp`, иначе хаб Signal / Noise
перехватит `#/games/logic-gate-lab`. В `games.registry.json` игру стоит перевести
из `planned` в `in-progress`/`released` после quality gate.

## Known gaps

- Нет звука и настроек громкости.
- Стенд фиксированный 720×470; на 390px он скроллится вбок, порты остаются 24px.
  Это сохраняет touch-target, но обзор схемы уже, чем на десктопе.
- «Защёлка» и «RAM» — комбинационные уровни с `Qprev`/адресом, без тактового
  фронта и последовательной симуляции. Это честное упрощение, не полная модель RAM.
- Нет сохранения собранной схемы между сессиями и нет экспорта схемы (только прогресс).
- Подсказка текстовая; готовое решение не показывается, чтобы не убивать реплей.
- Браузерная проверка выполнялась временным harness и не оставлена в `qa/evidence`
  из-за ограничения «добавлять только перечисленные файлы».
- Полный `npm run build`/e2e не запускались: в worktree параллельно работают другие
  агенты, условие задачи — только один unit-test файл.

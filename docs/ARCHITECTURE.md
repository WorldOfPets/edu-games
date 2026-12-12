# Архитектура

## Стек

- Vite 8, React 19, TypeScript strict.
- Без роутер-библиотеки: hash-маршруты, потому что GitHub Pages не умеет SPA-fallback.
- Без состояния на сервере: `localStorage` + JSON-файл.
- CSS: общие токены в `skillforge/src/index.css`, scoped-стили внутри каждой игры.

## Маршруты

| Маршрут | Компонент | Загрузка |
| --- | --- | --- |
| `#/` | `SignalApp` | сразу |
| `#/prompt-forge` | `PromptForgeApp` | lazy |
| `#/prompt-forge/play/:id` | `PromptForgeApp` | lazy |
| `#/games/zero-day` | `ZeroDayApp` | lazy |
| `#/games/archipelago` | `ArchipelagoApp` | lazy |
| `#/games/product-pulse` | `ProductPulseApp` | lazy |

`RootApp` в `src/App.tsx` слушает `hashchange`, выбирает игру по префиксу и меняет
`document.title`. Каждая игра сама разбирает свой hash на hub/level. Поэтому переход
`play/1 → play/2` не размонтирует игру и не теряет состояние забега.

Lazy-загрузка держит стартовый бандл небольшим: Signal / Noise грузится сразу, остальные
игры — отдельными JS/CSS-чанками при первом переходе.

## Контракт игрового модуля

```text
src/games/<slug>/
  GameApp.tsx   # default export; hub, level screen, import/export
  levels.ts     # 12 уровней, 3 главы × 4
  engine.ts     # чистые функции: simulate/score, без DOM
  progress.ts   # localStorage, JSON-схема, merge, миграции
  types.ts      # строгие типы
  styles.css    # классы с префиксом игры
```

Правила:

1. `GameApp` не принимает обязательных props и не импортирует чужие игры.
2. Движок детерминирован: одинаковый ввод → одинаковый результат.
3. Прогресс — отдельный ключ `skillforge.<slug>.v1`.
4. Экспорт содержит `schemaVersion`, `app`, `exportedAt`, `player`, `games`.
5. Импорт принимает BOM, проверяет схему, умеет merge и replace.
6. Никаких сетевых вызовов, API-ключей и PII.

## Прогресс и JSON

Общая схема: `progress.schema.json`.

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "2026-12-12T10:00:00.000Z",
  "player": { "alias": "player", "createdAt": "..." },
  "games": {
    "prompt-forge": {
      "version": "1.0.0",
      "levels": {
        "1": { "status": "completed", "stars": 3, "bestScore": 100, "attempts": 1 }
      },
      "achievements": ["first-agent"]
    }
  }
}
```

Merge сохраняет лучшие звёзды и лучший счёт, объединяет достижения и не откатывает
разблокированные уровни. Неизвестная `schemaVersion` отклоняется с понятной ошибкой.

## Доступность

- Семантические `main`, `section`, `h1–h3`, `button`.
- Видимый focus ring, `aria-pressed` для выбора, `aria-live` для результатов.
- Контраст проверяется axe-core на каждом релизе.
- `prefers-reduced-motion` отключает transitions/animations.
- Мобильная раскладка проверяется на 390×844; карты и таблицы перестраиваются, а не
  скроллятся по горизонтали.

## Сборка и деплой

```bash
cd skillforge
VITE_BASE=/edu-games/ npm run build
```

Workflow `.github/workflows/deploy.yml` собирает `skillforge/`, гоняет typecheck, lint,
unit, E2E и build, затем публикует `skillforge/dist` через GitHub Pages Actions.
Base path берётся из имени репозитория.

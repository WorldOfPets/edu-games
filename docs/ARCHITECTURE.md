# Архитектура

## Стек

- Vite 8, React 19, TypeScript strict.
- Hash-маршруты: у GitHub Pages нет SPA-fallback.
- Серверного состояния нет: `localStorage` и JSON.
- Токены — в `skillforge/src/index.css`, стили игр scoped.

## Маршруты

| Маршрут | Компонент |
| --- | --- |
| `#/` | `SignalApp` |
| `#/prompt-forge` | `PromptForgeApp` |
| `#/prompt-forge/play/:id` | `PromptForgeApp` |
| `#/games/zero-day` | `ZeroDayApp` |
| `#/games/archipelago` | `ArchipelagoApp` |
| `#/games/product-pulse` | `ProductPulseApp` |
| `#/games/ml-flow` | `MlFlowApp` |
| `#/games/legacy-maze` | `LegacyMazeApp` |
| `#/games/flow-factory` | `FlowFactoryApp` |
| `#/games/data-detective` | `DataDetectiveApp` |
| `#/games/bridge-the-gap` | `BridgeTheGapApp` |
| `#/games/crisis-bridge` | `CrisisBridgeApp` |

`RootApp` в `src/App.tsx` слушает `hashchange`, выбирает игру по префиксу и меняет `document.title`. Игры сами разбирают hash на hub/level: `play/1 → play/2` не размонтирует игру и не теряет забег.

Signal / Noise грузится сразу, остальные — lazy JS/CSS-чанками.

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

1. `GameApp` без обязательных props, чужие игры не импортирует.
2. Движок детерминирован: одинаковый ввод даёт одинаковый результат.
3. Прогресс — ключ `skillforge.<slug>.v1`.
4. Экспорт: `schemaVersion`, `app`, `exportedAt`, `player`, `games`.
5. Импорт: BOM, проверка схемы, merge или replace.
6. Без сетевых вызовов, API-ключей и PII.

## Прогресс и JSON

Схема: `progress.schema.json`.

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

Merge: лучшие звёзды и счёт, достижения вместе, unlock не откатывается. Неизвестная `schemaVersion` — ошибка.

## Доступность

- Семантика: `main`, `section`, `h1–h3`, `button`.
- Видимый focus ring, `aria-pressed` для выбора, `aria-live` для результатов.
- Контраст проверяется axe-core на каждом релизе.
- `prefers-reduced-motion` отключает transitions/animations.
- 390×844: карты и таблицы перестраиваются, без горизонтального скролла.

## Сборка и деплой

```bash
cd skillforge
VITE_BASE=/edu-games/ npm run build
```

`.github/workflows/deploy.yml`: typecheck, lint, unit, E2E, build, затем публикация `skillforge/dist` через GitHub Pages Actions. Base path — из имени репозитория.

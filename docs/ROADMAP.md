# Roadmap

Цель — 19 бесплатных игр, которые покрывают 12 IT-навыков. Каждая игра: 12 уровней,
3 главы по 4, финальный босс, локальный прогресс и JSON export/import.

## Готово

- [x] **Signal / Noise** — data literacy, метрики и искажения.
- [x] **Prompt Forge** — промпты, tools, RAG, guardrails, red team.
- [x] **Zero Day: Office** — инцидент-респонс и регуляторика.
- [x] **Archipelago** — архитектура, SLA, стоимость, отказ зоны.
- [x] **Product Pulse** — продукт, метрики, unit economics.
- [x] **ML Flow** — ML-пайплайн без утечек, переобучения и дрейфа.
- [x] **Legacy Maze** — миграция с иностранного стека на российский без простоя.
- [x] **Flow Factory** — производственная линия, узкое место, сбой, стоимость.

## Следующая волна

- [ ] **Data Detective** — SQL-расследование аномалии и отчёт.
- [ ] **Bridge the Gap** — объяснение решения разным аудиториям.
- [ ] **Crisis Bridge** — hotseat-инцидент с ролями и скрытой информацией.

## Дальше

| Игра | Навык | Механика |
| --- | --- | --- |
| Comms Relay | Коммуникации | Передача контекста без потерь |
| Tiny Machine | Алгоритмы | Конечный автомат и память |
| Logic Gate Lab | Логика | Схемы из вентилей |
| Civic Stack | Госуслуги | Архитектура и доступность сервиса |
| Vim Quest | Инструменты | Редактор как тренажёр |
| Compliance Quest | Регуляторика | 152-ФЗ и проверки |
| Domain Detective | DNS / сети | Диагностика домена |
| Learning Loop | Обучение | Планирование практики |

## Порядок работы

```text
scope → design direction → level design → TDD → build
      → anti-slop → browser QA/axe → quality gate → deploy
```

Если гейт падает, повторяется соответствующий шаг. Порог не снижается.

## Что значит «готово»

1. 12 уровней, 3 главы, босс.
2. Прогресс, JSON export/import, merge, валидация.
3. Typecheck, lint, unit, E2E, build — зелёные.
4. axe 0 на hub и уровне; 390/768/1440 без overflow.
5. Anti-slop ≤ 3/10.
6. 5 плейтестов; для публичного релиза — человеческих.
7. `game-quality-gate` вернул SHIP или закрыты все SHIP WITH FIXES.
8. Evidence лежит в `qa/evidence/<game>/`.

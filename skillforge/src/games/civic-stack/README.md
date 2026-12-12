# Civic Stack

Civic Stack is a direct-manipulation city-platform game for SkillForge. The
player is the IT architect of the fictional city of Рябиновск. Place service
nodes on six districts, connect districts with fibre links, tune capacity and
accessibility, then launch a twelve-hour day and watch requests, queues and
outages play out on the map.

## Routes

- Hub: `#/games/civic-stack`
- Level: `#/games/civic-stack/play/:level` (`1`–`12`)

The module owns both hash routes. It reads `window.location.hash`, listens for
`hashchange`, and does not modify the shared router.

## Files

```text
src/games/civic-stack/
  GameApp.tsx   # hub, city board, palette, link tool, inspector, day playback, import/export
  levels.ts     # 12 levels, 3 chapters × 4, city districts, demand and events
  engine.ts     # deterministic day simulation, queues, reachability, scoring
  progress.ts   # localStorage, JSON export/import, merge, validation, achievements
  types.ts      # shared types
  styles.css    # scoped .cs-* styles, imported by GameApp
  README.md
tests/unit/civic-stack.test.ts
```

## Game loop

1. **Read the short brief** (≤ 70 words) and pick a shift from the city map.
2. **Place a node**: drag a service card from the palette onto a district, or
   select the card and click a district. A keyboard alternative is available in
   the palette (`Клавиатурный режим`): choose a service, choose a district,
   press `Поставить`.
3. **Build the network**: pick `Магистраль` and choose two districts. Nodes
   reach neighbours over active links with one extra hop per district.
4. **Configure nodes**: click a node to toggle `Усилить узел` (+55% capacity),
   `Доступный канал`, `Резервный контур` or `Шифрованный контур`. Every toggle
   has a budget cost and a visible map badge.
5. **Launch the day**: press `Запустить день`. Twelve ticks play in about seven
   seconds. Request dots travel along active links, citizens move inside
   districts, queue bubbles grow, overloaded districts turn pink, and an outage
   cuts links with a red flicker. `Показать итог` skips the playback.
6. **Read the map, not a report**: red districts, queue bubbles and the run bar
   diagnostic show what broke. The result panel repeats the same checks and
   explains the first thing to fix.
7. **Retry or continue**: `Поправить стек` returns to the build without losing
   the map. Passing a level unlocks the next shift and records stars, best score
   and attempts.

## World and content

- City: Рябиновск, six districts — Центр, Северный, Заречье, Вокзал, Промзона,
  Порт. A stray pigeon, Рябик, acts as the mascot and hint voice.
- Services: `Ключ` (identity), `Касса` (payments), `Диспетчер` (transport),
  `Запись` (health), `Класс` (education), `Пульт` (emergency), plus `Кэш`.
- One new element or pressure per shift:

| Level | Shift | New element |
| --- | --- | --- |
| 1 | Первый ключ | place a node |
| 2 | Кассы на связи | fibre link |
| 3 | Час пик | boost capacity |
| 4 | Город для всех | accessible channel |
| 5 | Кэш на площади | cache node |
| 6 | Резервный контур | reserve + brownout |
| 7 | Обрыв на Вокзал | isolated district |
| 8 | Доступность по расписанию | accessibility at scale |
| 9 | Красная кнопка | encrypted perimeter + breach |
| 10 | Секвестр | over-budget inheritance, dismantling |
| 11 | Аудит | all gates + breach + isolation |
| 12 | Город без сервисов | boss: full stack from zero |

Chapter 1 introduces identity, payments and coverage. Chapter 2 adds load,
cache, reserve, outages and accessibility. Chapter 3 adds a security incident,
a budget cut, a full audit and the “city without services” boss.

## Engine model

`engine.ts` is pure and deterministic. A level is a fixed set of district demand,
a palette, a budget and named events. A build is a list of placed nodes and
district-to-district links.

Each of the 12 ticks:

1. Activate events: demand spike, district isolation (all incident links down),
   brownout (non-reserve nodes of one service lose capacity) or breach
   (non-encrypted nodes lose capacity).
2. Compute reachability from every node with BFS over active links. A node can
   serve its own district and any reachable district; each hop adds 26 ms.
3. Drain previous queues first, FIFO, using this tick’s capacity.
4. Let each cache absorb 50% of its own district’s demand, capped by cache
   capacity, at 22 ms.
5. Distribute the remaining demand across reachable nodes in proportion to free
   capacity. If there is not enough capacity, requests go into per-node queues
   (60-request buffer) and overflow is dropped.
6. Accumulate served, accessible, encrypted, queued and latency totals. Served
   requests through a node with `Доступный канал` count toward accessibility;
   served requests through a node with `Шифрованный контур` count toward
   security.

A node’s daily capacity is split evenly across the 12 ticks. Boost, brownout and
breach multiply the per-tick capacity. A reserve protects a node from brownout
only; it does not protect links.

Ops cost is `round(served × 0.01)`. Total cost is build cost plus ops cost and
must stay within `target.budget`. The UI also shows a worst-case forecast from
the level’s full demand.

### Checks and stars

- Coverage: served / total demand.
- Latency: served-weighted average across the day.
- Accessibility and security: served through the relevant channel / total
  demand. These checks appear only when the level defines them.
- Budget: build + ops ≤ target budget.

Any failed check gives 0 stars and score 0. A passed day scores 100 minus
margins: coverage and latency can cost up to 10 and 12 points, budget up to 16,
accessibility and security up to 4 each. Three stars at ≥ 88, two at ≥ 74, one
otherwise. Intended solutions in the unit tests reach 3 stars on all 12 levels.

`validateBuildState` rejects palette limits, duplicate or self links, more than
three nodes per district and toggles or links that are not unlocked yet.

## Progress

- Storage key: `skillforge.civic-stack.v1`
- Export shape is compatible with `progress.schema.json`:

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "2026-12-12T12:00:00.000Z",
  "player": { "alias": "player", "createdAt": "2026-12-01T09:00:00.000Z" },
  "games": {
    "civic-stack": {
      "version": "1.0.0",
      "levels": {
        "1": {
          "status": "completed",
          "stars": 3,
          "bestScore": 95,
          "attempts": 2,
          "timeMs": 240000,
          "completedAt": "2026-12-12T11:55:00.000Z"
        }
      },
      "achievements": ["first-key", "budget-keeper"]
    }
  }
}
```

- Import strips a UTF-8 BOM, validates schema/app/game/level keys, statuses,
  stars (0–3), scores (0–100) and attempts, then offers merge or replace.
- Merge keeps max stars/best score, completed precedence, max attempts/time and
  the union of achievements.
- Achievements: `first-key`, `chapter-one`, `load-tested`, `incident-ready`,
  `city-architect`, `star-grid`, `perfect-city`, `budget-keeper`, `no-queue`,
  `boss-solver`.
- Unlock rule: level 1 is open; each next level unlocks when the previous one is
  completed. Attempts accumulate; stars and best score never go down.

## Controls and accessibility

- Drag a palette card to a district, or select it and click/tap a district.
- Select `Магистраль`, then click/tap two districts. Click a link line or a row
  in the inspector link list to inspect and remove it.
- Click a building chip to open the inspector and toggle capacity, access,
  reserve or encryption.
- `Клавиатурный режим` provides select-based placement and linking with real
  buttons. All controls are native buttons, selects or links and have 44 px
  minimum primary targets.
- The day result is a focused `role="region"` with `aria-live="polite"`; events
  are announced in a live status banner; placement feedback uses a hidden live
  status region.
- The import dialog traps focus, closes on Escape and restores focus.
- Zoom buttons change the map scale; the map viewport is a focusable scroll
  region. Map paths are hidden from assistive technology and mirrored by the
  link list in the inspector.
- `prefers-reduced-motion` is detected in JS (playback at 180 ms per tick, no
  request dots/citizens) and in CSS (animations and confetti disabled).
- Desktop: map + palette/targets/inspector columns. Tablet: palette strip, map,
  two-column side panels. Mobile 390 px: single column, palette strip, map pans
  inside its own viewport, run bar above the map, no page-level horizontal
  overflow.

## Game Feel self-score

Scored against `GAME-DESIGN.md` (0–2 per criterion, max 14).

| Criterion | Score | Evidence |
| --- | ---: | --- |
| Мир | 2 | Рябиновск, six named districts, roads/river, citizens, Рябик |
| Глагол | 2 | drag/tap nodes, district-to-district links, inspect and toggle |
| Запуск | 2 | `Запустить день`, 12 animated ticks, live meters, events |
| Цель | 2 | coverage/latency/access/security/budget; red districts and queues on the map |
| Сок | 1 | request dots, citizen dots, queue bubbles, outage flicker, confetti; no sound |
| Действие до чтения | 1 | short brief and palette; mobile shows the brief before the palette |
| Реплей | 2 | stars for efficiency, budget headroom, retry without rebuilding from zero |
| **Total** | **12/14** | target ≥ 10 achieved |

## Integration

The module is intentionally **not wired into `src/App.tsx`**; shared files are
left untouched for the portal owner. Mount it before the Signal / Noise fallback:

```tsx
const CivicStackApp = lazy(() => import('./games/civic-stack/GameApp'))

if (hash.startsWith('#/games/civic-stack')) {
  return (
    <Suspense fallback={<div className="route-loading" role="status">Загрузка…</div>}>
      <CivicStackApp />
    </Suspense>
  )
}
```

Add `#/games/civic-stack` to the shared document-title switch and to the hub’s
game grid when the portal is updated. The module is static: no backend, API
keys, accounts, PII, network calls or LLM calls. No dependencies were added.
The game shares only the existing SkillForge fonts/tokens from `src/index.css`.

## Tests

```bash
npx vitest run tests/unit/civic-stack.test.ts
```

26 tests cover:

- 12 levels, 3 chapters of 4, boss content, short briefs, valid districts,
  services and events, one new mechanic per chapter.
- Intended solutions for all 12 levels pass with 3 stars.
- Determinism, uncovered requests and red districts, queues and latency,
  capacity boost, accessibility gate, cache requirement, reserve/brownout,
  local node during a fibre cut, security/breach, budget-cut inheritance, boss
  events, cost pricing, validation, star thresholds and score 0 on failure.
- Progress unlock, attempts, best stars/score, JSON round-trip with BOM,
  invalid JSON/schema/levels/stars, merge and the full achievement set.

## Known gaps

- Not wired into `src/App.tsx` (shared file intentionally untouched).
- No committed browser-QA evidence or axe report in `qa/evidence/civic-stack/`.
  Manual Chromium checks were done at 1440×900, 768×1024 and 390×844; a manual
  axe-core run on the hub, level 1, the level 4 inspector and a result panel
  returned 0 violations. The quality gate still needs its own saved
  screenshot/axe evidence run.
- The automated `browse.drag` call timed out in this environment; pointer-drag
  placement was verified with a synthetic pointer sequence, while tap,
  keyboard-select and import/export paths were verified in Chromium.
- No audio and no sound settings.
- Five external playtests are not done.
- On viewports below ~980 px the board is horizontally scrollable. Dragging a
  card to an off-screen district is not possible with touch; tap-to-place and
  the keyboard mode are the fallbacks.
- Request dots travel straight between district centres while the fibre line is
  a shallow curve; the mismatch is cosmetic.
- Queueing is per-node with a fixed 60-request buffer. There is no network-wide
  retry/backoff or per-user queue model.
- Cache behaviour is simplified: 50% of every service’s demand in its district,
  capped by capacity.
- Removing a node refunds its full cost; there is no undo stack or partial
  refund.
- Progress schema v1 only. Unknown schema versions are rejected rather than
  migrated; there is no pre-v1 legacy file in the wild.
- The budget forecast is worst-case (all demand served) and can differ from the
  actual ops cost.
- Import accepts only a `civic-stack` game object; merging other games is left
  to the portal-level progress tooling.

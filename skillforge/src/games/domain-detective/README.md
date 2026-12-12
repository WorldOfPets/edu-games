# Domain Detective

A case-board game about domain analytics. The player works in a small analytics
bureau, gets a domain case (fintech, retail or govtech), pins signals onto a
hypothesis board, runs the rule and sees which records become anomalies, false
positives and misses.

- Registry id: `domain-detective`
- Skill focus: domain analytics, data, critical thinking, regulation
- Engine: deterministic rule matcher; no backend, LLM, network or PII
- 12 cases: 3 chapters × 4, final audit boss

## Routes

- Map: `#/games/domain-detective`
- Case: `#/games/domain-detective/play/:level` (`1`–`12`)

The module owns both hash routes, reads `window.location.hash`, listens for
`hashchange` and does not modify the shared router.

## Loop

1. The map shows three domain districts, 12 case files, stars and the next case.
2. A case opens with a two-sentence brief, one objective and the price of a
   wrong accusation. There is no report form.
3. The player builds a rule: drag cards into 2–3 slots, or click them. Each
   card is a **cohort**, a **feature** or a **threshold**. Threshold cards carry
   2–3 values that can be changed inside the slot.
4. The player picks a mechanism: three plausible explanations of why the
   anomaly exists.
5. **Проверить гипотезу** scans the board. Target records get a stamp, false
   positives get another, missed anomalies get a dashed border. The case meter,
   precision and recall move. A wrong mechanism still fails even with perfect
   matching.
6. Success closes the case, changes the board stamp to **ДЕЛО ЗАКРЫТО**, awards
   1–3 stars and unlocks the next case. Failure names the false positives or
   misses, explains the cause and keeps the attempt.
7. Stars never go down. Best score is kept. A case can be replayed from the map
   or the result panel.

Each rule is an intersection: a record must match **all** signals on the board.
A leaky feature is rejected even when it splits the history perfectly.

## Cases

| # | Chapter / domain | Case | New mechanic |
| --- | --- | --- | --- |
| 1 | Fintech | Три попытки в час | Threshold and tail |
| 2 | Fintech | Кольцо на D-17 | Fraud ring / shared device |
| 3 | Fintech | Девятьсот девяносто | Structuring under the reporting threshold |
| 4 | Fintech | Дропы | Mule cohort |
| 5 | Retail | Тихий отток | Churn cohort |
| 6 | Retail | Сезонность | Seasonal baseline (YoY vs MoM) |
| 7 | Retail | Идеальный прогноз | Leakage |
| 8 | Retail | Дорогой телефон | Proxy variable |
| 9 | Govtech | Однофамильцы | Watchlist false match |
| 10 | Govtech | Бюджет алертов | Alert budget / precision-recall |
| 11 | Govtech | Старый адрес | Registry drift / transliteration |
| 12 | Govtech | Аудит выплат | Boss: ring + threshold + false list match |

All names, accounts, stores and payments are fictional. Numbers are authored to
be plausible, not scraped from real people or companies.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Put a signal on the board | Click a data card, or drag it into a slot | Tab to the card, Enter |
| Remove a signal | Click the card again, or the × on the pinned card | Tab to ×, Enter |
| Change a threshold | Click a value chip inside the slot | Tab to the chip, Enter |
| Replace a slot | Drag another card onto that slot | Remove and add |
| Pick a mechanism | Click one of three options | Tab, Enter |
| Run | “Проверить гипотезу” | Tab, Enter |
| Clear | “Очистить” | Tab, Enter |
| Hint | “Подсказка” reveals the next nudge | Tab, Enter |
| Close import dialog | “Отмена” / “Закрыть” | Escape |

Touch uses click/tap; HTML5 drag is a desktop bonus. The record rail on screens
under 520 px scrolls horizontally and is focusable for keyboard scrolling.

## Scoring

`engine.ts` is pure and deterministic.

- Match set = intersection of every selected signal. A record with any missing
  attribute does not match.
- `precision = true positives / matched`; `recall = true positives / all anomalies`.
- A case passes when precision and recall meet the level thresholds, the
  mechanism is correct and no leaky signal is used.
- Score: precision 45 + recall 35 + evidence 15 + mechanism 5, minus 5 for an
  extra non-evidence signal and 25 for a leak. A failed run is capped at 59.
- 3★: precision 1, recall 1, all required signals at their correct thresholds,
  no extra signals, correct mechanism.
- 2★: precision 1 and recall 1, but evidence is incomplete or an extra signal
  is on the board.
- 1★: passed with one controlled false positive (allowed on the retention-budget
  case; min precision 0.75).
- Empty, unknown or out-of-range selections match nothing; they cannot become a
  universal rule.

## Progress

- Storage key: `skillforge.domain-detective.v1`
- Schema: `schemaVersion: 1`, `app: "skillforge"`, game id `domain-detective`.
- Level record: `status`, `stars`, `bestScore`, `attempts`, `completedAt`.
- Export/import accepts UTF-8 with or without a BOM. Import validates the
  schema, app, game, level keys, status, stars, score, attempts and date type.
- Merge keeps the best stars/score, the greatest attempts, completion, the
  earliest completion date and the union of achievements. Replace swaps the
  whole Domain Detective progress.
- Unlock rule: case 1 is open; each next case opens after the previous one is
  completed. Failed attempts are recorded as `in_progress` and never lower
  stars or best score.
- Achievements: `first-case`, `ring-breaker`, `structuring`, `churn-cohort`,
  `watchlist-guard`, `clean-case`, `sharp-eye`, `audit-ready`,
  `perfect-dossier`.

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "2026-12-12T00:00:00.000Z",
  "player": { "alias": "player", "createdAt": "2026-12-12T00:00:00.000Z" },
  "games": {
    "domain-detective": {
      "version": "1.0.0",
      "levels": {
        "1": {
          "status": "completed",
          "stars": 3,
          "bestScore": 100,
          "attempts": 1,
          "completedAt": "2026-12-12T00:00:00.000Z"
        }
      },
      "achievements": ["first-case", "clean-case"]
    }
  }
}
```

## Tests

```bash
npx vitest run tests/unit/domain-detective.test.ts
```

Current result: **24 tests passed**.

Coverage includes:

- 12 cases, 3 chapters × 4, three domains, one unique mechanic per case, boss.
- Short briefs, 10–14 records, 3–5 visible fields, at least 4 signals, 2 hints.
- Every signal references an existing field and a valid choice.
- Every case is solvable by the gold rule at precision 1 / recall 1 / 3 stars.
- Too-low threshold produces named false positives; mechanism-only and
  leak-only rules fail; empty/unknown selections fail.
- A clean match with incomplete evidence earns 2 stars; a controlled false
  positive on the retention budget earns 1 star.
- Unlock, attempts, best score, achievements, JSON round-trip, BOM, merge and
  invalid schema/value handling.
- Real render: case 1 closes with the gold rule and persists the attempt;
  a failed run is explained and recorded.

A scoped `tsc --noEmit` over the six module files passes with strict mode,
`noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` and
`noFallthroughCasesInSwitch`. `oxlint` on the module and test is clean.

## Accessibility and responsive behavior

- Records are articles with accessible names; result state is appended to the
  name. The board is a named group and a focusable horizontal region on mobile.
- All actions are real buttons with visible focus. Signals are `aria-pressed`;
  threshold groups and mechanism groups have labels.
- Run start and finish are announced in a live region; the result panel takes
  focus. The case meter is a progressbar.
- Import is a modal with Escape, initial focus and a Tab trap.
- 390×844, 768×1024 and 1440×900 were rendered in Chromium. `scrollWidth`
  equals `clientWidth` at 390 and 768; the record rail scrolls inside its own
  container.
- `prefers-reduced-motion` removes CSS animation and shortens the scan to 90 ms.
- Axe 4.14.1 (WCAG 2.2 A/AA tags) on the map and case 1 reports 0 violations.
  Contrast is “incomplete” on elements over CSS gradients; key pairs were
  checked manually, and the slot-index/placeholder findings were fixed.

## Game Feel self-score

Scale from `GAME-DESIGN.md`, 0–2 per criterion.

| Criterion | Score | Why |
| --- | ---: | --- |
| Мир | 2 | Bureau, three districts, case board, data cards, pin board, fox analyst. |
| Глагол | 2 | Direct manipulation: drag/click signals into slots, tune thresholds, pin a mechanism. |
| Запуск | 2 | One button; the board scans, stamps targets, false leads and misses, meter moves. |
| Цель | 2 | Success changes the board to “ДЕЛО ЗАКРЫТО”, opens the next case and awards stars. |
| Сок | 1 | Pin drops, red thread, stamps, scan sweep, fox reactions, confetti, no audio. |
| Действие до чтения | 1 | The card tray is immediately visible, but the brief and hub still come first. |
| Реплей | 2 | Instant retry, precision/evidence stars, best score, attempts kept. |
| **Total** | **12/14** | Above the 10/14 portfolio threshold; same tier as Prompt Forge. |

Anti-slop self-score: **2/10**. Distinctive case-board UI and domain copy; the
weak spots are dense data cards and one repeated three-step instructional strip.

## Integration

The module is self-contained and deliberately does **not** edit shared files.
To mount it in the portal router:

```tsx
const DomainDetectiveApp = lazy(() => import('./games/domain-detective/GameApp'))

if (hash.startsWith('#/games/domain-detective')) {
  return (
    <Suspense fallback={null}>
      <DomainDetectiveApp />
    </Suspense>
  )
}
```

No new dependencies, backend, API keys, PII or runtime LLM calls were added. The
game is static and deployable to GitHub Pages with the existing Vite setup.

## Known gaps

- Not wired into `src/App.tsx`; the shared router owner must add the lazy import
  and hash prefix. Until then, the public route falls through to Signal / Noise.
- No audio or sound settings.
- No 5 external playtests yet.
- No `qa/evidence/domain-detective/` screenshots or formal `game-quality-gate`
  review were produced in this pass. Browser screenshots and the axe run were
  used for this implementation check but are not stored as gate evidence.
- HTML5 drag is desktop-only; touch and keyboard use click/tap and remove/add.
- The record rail is horizontal under 520 px; it is usable by swipe and keyboard
  scroll, but the scan is easier to watch on tablet/desktop.
- Current board state, hints and selected mechanism are not persisted between
  visits; only progress, stars and attempts are stored.
- Import accepts only schema version 1; there is no older-version migration
  chain.
- Export contains only Domain Detective progress; other SkillForge games in an
  imported file are ignored.
- No undo stack. Clearing the board is instant, but rebuilding a rule is fast.
- Level authoring is hand-written, not generated; a domain expert still needs to
  review the metric realism of the 12 cases.

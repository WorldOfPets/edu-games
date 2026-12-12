# Learning Loop

A 12-week learning game for SkillForge. Ника учится SQL для продуктовой
аналитики; the player builds each week from practice cards on a semester board,
presses **«Прожить неделю»**, and watches skill, retention and energy move day by
day. The goal is a skill level by week 12 without burnout, with stars for
retention, consistency and efficiency.

- Registry id: `learning-loop`
- Skill focus: learning, critical thinking
- Engine: deterministic week simulation (no backend, no LLM, no network)
- Mascot: Байт, учебный совёнок

## Routes

- Map: `#/games/learning-loop`
- Week: `#/games/learning-loop/play/:level` (`1`–`12`)
- The module also accepts `#/play/:level` while mounted.

The module owns both hash routes, reads `window.location.hash`, listens for
`hashchange`, and does not modify the shared router.

## Game loop

1. The map is a semester board: 12 pinned week cards in 3 chapters, a skill tree,
   streak, stars and achievements.
2. A week opens with a short brief, a visible goal, the review debt and a rule.
3. The player drags practice cards onto the four (or three) week slots. Cards
   are theory, deliberate practice, spaced review, project, rest and exam.
   Click/tap works too: pick a card, then pick a day.
4. The board shows the consequence before the run: skill, retention, energy and
   consistency against their targets, plus the spaced-repetition loop with its
   return days (`+1`, `+3`) and the overdue review debt.
5. **«Прожить неделю»** advances the calendar day by day. Energy recovers,
   review echoes fire, missed reviews resurface, events hit, and meters move.
   A tired week reduces card effects; zero energy ends the week in burnout.
6. The result explains the week: goal, stars, the three quality criteria, a
   short “what worked” list and the full week diary. Failure gives the exact
   reason and an immediate re-plan.
7. Completed weeks unlock the next one. Stars never go down; every attempt is
   counted.

### Weekly logic

- **Skill** is capped at 100. Every week has an absolute skill target.
- **Retention** rises with recall and review echoes; it falls when overdue
  reviews are ignored or crammed together.
- **Energy** recovers +2 per day. Cards cost energy; rest restores it. Below 30
  energy card effects are multiplied by 0.7. At 0 the week stops.
- **Consistency** comes from actions, rest, filled slots and spaced reviews;
  empty slots, cramming and burnout lower it.
- **Efficiency** = produced skill / energy spent / the week’s par. It rewards
  high-yield practice rather than expensive motion.
- **Review loop**: every review card returns after 1 and 3 days while inside the
  week. Two review points less than 2 days apart are cramming: echoes are cut to
  40% and consistency drops. Earlier points get more returns inside the week.
- **Projects** only work at or above their skill requirement. A too-early project
  gives almost nothing and costs retention.
- **Exam** (boss only) must be placed on the last day. Its skill yield comes from
  current retention; a mid-week exam fails the goal.
- **Goal**: skill target, no burnout, required key action, minimum review
  points, and exam on time where required.
- **Stars**: one criterion per star — retention, consistency, efficiency. A
  passed week with no criteria still gets one completion star.
- **Score**: 35% skill ratio, 25% retention, 15% consistency, 15% efficiency,
  10% leftover energy. Failed weeks cap at 58; burnout caps at 34.

## Levels

| # | Chapter | Title | New pressure |
| --- | --- | --- | --- |
| 1 | Цель и время | Цель, а не желание | First 3-slot week; theory → practice → rest |
| 2 | Цель и время | Час, которого нет | Four actions, 50 energy, a calendar event |
| 3 | Цель и время | База без зубрёжки | Overdue reviews; minimum two review points |
| 4 | Цель и время | Первый проект | Project gate at 62 skill; required project |
| 5 | Практика и петля | Слабое место | Deliberate practice by recall; required build |
| 6 | Практика и петля | Петля на неделю | Two review points, interval of at least 2 days |
| 7 | Практика и петля | Проект в портфолио | Project gate at 90; required portfolio project |
| 8 | Практика и петля | Неделя без сил | 38 starting energy; rest is required |
| 9 | Плато и экзамен | Плато | Skill gain ×0.72; required deliberate practice |
| 10 | Плато и экзамен | Сорванная неделя | Two forced interruptions; preserve the loop |
| 11 | Плато и экзамен | Генеральная репетиция | Project gate at 98; required rehearsal |
| 12 | Плато и экзамен | 12-недельный экзамен | Boss: 5 overdue reviews, exam on Sunday |

Hands contain 6–9 cards. Every week is solvable on three stars; the unit test
brute-forces all full plans and requires a three-star win for all 12.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Pick a card | Click/tap a card | Tab to the card, `Enter` / `Space` |
| Place it | Drag onto a day, or tap a day after picking | Focus jumps to the first free day; `Enter` places |
| Choose another day | Drag to that day, or remove and re-place | `Tab` / `Shift+Tab` through day slots, `Enter` |
| Remove | Click the filled day, or click the placed card | Same on the focused day/card |
| Auto-place | Click the selected card a second time | `Enter` again on the selected card |
| Run the week | **«Прожить неделю»** | Tab + `Enter` |
| Re-plan | **«Прожить иначе»** / **«Очистить»** | Tab + `Enter` |
| Import dialog | Merge / replace / cancel | `Escape` closes; dialog receives focus |

The week strip scrolls inside its own container on narrow screens.

## Progress

- Storage key: `skillforge.learning-loop.v1`
- Schema: `schemaVersion: 1`, `app: "skillforge"`, game id `learning-loop`.
- Week record: `status`, `stars`, `bestScore`, `attempts`, `completedAt`.
- Export/import accepts UTF-8 with or without a BOM. Import validates schema,
  app, game id, week keys, status, stars, score and attempts.
- Merge keeps the best stars/score, the greatest attempt count and the union of
  achievements. Replace swaps the whole Learning Loop progress.
- Achievements: `first-week`, `goal-setter`, `loop-builder`, `calm-finish`,
  `exam-passed`, `semester`, `three-star-exam`, `perfect-loop`.
- Unlock rule: week 1 is open; each next week opens after the previous one is
  completed. Failed attempts are recorded but cannot lower stars or best score.

```json
{
  "schemaVersion": 1,
  "app": "skillforge",
  "exportedAt": "2026-12-12T00:00:00.000Z",
  "player": { "alias": "player", "createdAt": "2026-12-12T00:00:00.000Z" },
  "games": {
    "learning-loop": {
      "version": "1.0.0",
      "levels": {
        "1": {
          "status": "completed",
          "stars": 3,
          "bestScore": 92,
          "attempts": 2,
          "completedAt": "2026-12-12T00:00:00.000Z"
        }
      },
      "achievements": ["first-week"]
    }
  }
}
```

## Accessibility and responsive behavior

- All actions are native buttons; the selected card moves focus to the first
  free day, so keyboard placement does not require tabbing backwards.
- Drag-and-drop is an enhancement; click/tap and keyboard always work.
- Meters are progress bars with labels and values; stars have text labels.
- The run hint, result, criteria and diary are announced through live regions;
  the result receives focus when the week ends.
- Decorative SVGs are hidden; the mascot and calendar state are described in
  text. Status never relies on color alone.
- `prefers-reduced-motion` resolves the week instantly and disables card deals,
  calendar flips, confetti, mascot motion and meter transitions.
- Layout is built for 390 px wide mobile, tablet and 1440 px desktop; the week
  strip scrolls horizontally inside the board, so the page itself does not.
- Focus uses a visible 2 px outline with offset.

## Game Feel self-score

Scale from `GAME-DESIGN.md`, 0–2 per criterion.

| Criterion | Score | Why |
| --- | ---: | --- |
| Мир | 2 | Semester board, pinned calendar, week cards, skill tree, mascot, practice hand. |
| Глагол | 2 | Drag or place practice cards into week days; remove and re-place. |
| Запуск | 2 | One button; the calendar advances day by day, meters move, reviews return, events fire. |
| Цель | 2 | The week passes or fails visibly, the calendar stamps progress, the next week unlocks, stars remain. |
| Сок | 1 | Card deal, day flip, moving meters, review echoes, mascot reactions, confetti. No audio. |
| Действие до чтения | 1 | Cards are one scroll below a short brief; the board is visible before the hand on desktop. |
| Реплей | 2 | Instant re-plan, several viable plans per week, stars by three explicit criteria. |
| **Total** | **12/14** | Above the 10/14 portfolio threshold. |

## Tests

```bash
npx vitest run tests/unit/learning-loop.test.ts
```

Current result: **29 tests passed**. Coverage includes:

- 12 weeks, 3 chapters × 4, one boss, hands, slots, targets and required actions.
- Exhaustive plan search: every week has a deterministic three-star solution.
- Empty weeks, missing key actions, missing exam and invalid cards.
- Determinism, day-by-day progression and plan normalization.
- Spaced repetition: intervals vs cramming, echo days, missed reviews, early vs
  late review points.
- Burnout, zero energy clamp, tired-week effect reduction.
- Star boundaries, score caps and metric ranges.
- Progress: unlock, attempts, best score, chapter/streak helpers, achievements,
  export/import round-trip with BOM, merge, schema/key/status/value rejection.
- Screens: map, week board, a full winning week via keyboard-style placement,
  saved three-star result, locked-week fallback.

## Integration

The module is self-contained and deliberately does **not** edit shared files.
To mount it in the portal router, the shared router owner adds:

```tsx
const LearningLoopApp = lazy(() => import('./games/learning-loop/GameApp'))

if (hash.startsWith('#/games/learning-loop')) {
  return (
    <Suspense fallback={null}>
      <LearningLoopApp />
    </Suspense>
  )
}
```

No new dependencies, backend, API keys, PII or runtime LLM calls were added.
The game is static and deployable to GitHub Pages with the existing Vite setup.

## Known gaps

- Not wired into `src/App.tsx`; the shared router owner must add the lazy import
  and hash prefix. Until then the module is reachable only when mounted by the
  host.
- No audio or sound settings.
- No stored screenshots, axe run or `qa/evidence/learning-loop/` review in this
  implementation pass. Accessibility was designed and unit-smoke-tested, not
  browser-verified here.
- Drag-and-drop is HTML5 desktop drag; touch uses tap-to-pick + tap-to-place.
- The hand does not persist between visits; only week results are saved.
- Each week starts from an authored baseline, so weeks are independent scenarios
  rather than one continuous carried skill state.
- No undo stack; a mistaken placement is removed and re-placed.
- Import accepts only schema version 1; no older-version migration chain exists.
- Progress exports only the `learning-loop` game; other games in an imported file
  are ignored.
- No EN localization yet; content is Russian.
- No 5 external playtests yet.

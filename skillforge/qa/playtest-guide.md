# Playtest guide — Signal / Noise

Use this to collect the 5 external playtests required by the quality gate.

## Setup

- 20 minutes per tester.
- Desktop or laptop; no moderator hints during the first attempt.
- Record screen + audio if the tester consents; otherwise take notes.
- Clear localStorage or use a fresh browser profile.
- Ask the tester to think aloud.

## Tasks

1. Open the hub. What do you think this game is about?
2. Start level 1. What is the first thing you would check?
3. Play levels 1–3. Try to reach at least 2 stars on each.
4. Explain what you learned in one sentence.
5. Try one wrong diagnosis on purpose. What did you learn from the feedback?
6. Export progress. Clear storage. Import the file. Did it work?

## Record

| Field | Tester 1 | Tester 2 | Tester 3 | Tester 4 | Tester 5 |
| --- | --- | --- | --- | --- | --- |
| Time to first decision | | | | | |
| Time to first win | | | | | |
| Hints used | | | | | |
| Level 1 stars | | | | | |
| Level 2 stars | | | | | |
| Level 3 stars | | | | | |
| One confusion | | | | | |
| One quote about learning | | | | | |
| Would play level 4? | | | | | |

## Rules

- Do not explain the level. If the tester is stuck, note where and why.
- If 3/5 fail for the same reason, fix the level; do not blame the tester.
- Do not mark `review.json` as `SHIP` before the table is filled.
- Add the notes to `qa/evidence/signal-noise/playtest-notes.md`.

# SkillForge — Design Direction (MASTER)

This is the source of truth for the game portal and all 19 game shells. It is
informed by `ui-ux-pro-max` searches for technical training and games, but it is
deliberately **not** a kids/claymorphism theme. The audience is IT professionals;
the product should feel like a field notebook for engineers, not a toy.

## Product direction

- Job: help a working IT specialist practice a skill in 10–20 minutes and prove
  progress.
- Tone: technical, editorial, calm, precise. A little warm, never cute.
- Memorable detail: a dark "instrument panel" around warm paper cards, with
  mono labels and a single terracotta action.
- Not: purple gradients, glass everywhere, floating blobs, emoji icons, three
  identical feature cards, "seamless learning journey".

## Tokens

```css
:root {
  /* surfaces */
  --bg: #0c1720;
  --bg-2: #132530;
  --paper: #f4f0e7;
  --paper-2: #eae3d5;
  --card: #fffcf5;

  /* ink */
  --ink: #151a21;
  --muted: #5e665f;
  --line: #d7cfc0;
  --line-dark: rgba(248, 245, 238, 0.14);

  /* accents */
  --accent: #d65a3a;      /* primary CTA, active, error highlight */
  --accent-dark: #b44327;
  --teal: #0e6f6b;        /* data, success, secondary */
  --gold: #a2761c;        /* warning / growth */
  --green: #3d6b4f;       /* success text */
  --blue: #2d5d89;        /* info */

  /* type */
  --font-sans: "IBM Plex Sans", "Segoe UI", Arial, sans-serif;
  --font-serif: Georgia, "Times New Roman", serif;
  --font-mono: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;

  /* shape */
  --radius-sm: 8px;
  --radius-md: 14px;
  --radius-lg: 22px;
  --shadow: 0 22px 60px rgba(0, 0, 0, 0.22);
}
```

Fonts are optional. If they are not self-hosted, the system fallback must be
used; do not block first paint on Google Fonts.

## Layout

- Max width: 1240px.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64, 88.
- Game shell: dark background, paper content card, mono metadata, one primary
  action per screen.
- Level map: 12 nodes, 3 chapter bands, locked/unlocked/completed states.
- Result panel: score, stars, why, next action, retry. No confetti unless the
  player can skip it and reduced motion is respected.

## Components

### Primary button

- Terracotta fill, white text, 44px min height.
- One primary button per viewport.
- Focus ring: 2px `--paper` outer + 2px `--accent` inner.
- No gradient, no glow.

### Game card (hub)

- Title, one-line objective, skills, 12-level progress, best stars.
- Status: not started / in progress / completed / blocked (content issue).
- No fake screenshots or fake metrics.

### Level node

- Number, title, stars, lock state.
- Keyboard focusable; `aria-label` includes level and state.
- Completed levels replayable; no penalty for retry.

### Progress / JSON

- "Экспорт" and "Импорт" are secondary actions, never the primary CTA.
- Import preview shows games, completed levels, stars; default merge.
- Errors are specific: "Неверная версия схемы", "Файл больше 1 МБ".

### Feedback

- Success: what worked, why, next action.
- Failure: what happened, which rule, what to try.
- Max 2 sentences; no "Oops!" or emoji.

## Motion

- 150–220ms for state changes; 0ms if `prefers-reduced-motion`.
- Animate transform/opacity only.
- No parallax, no floating loops, no auto-playing video.

## Accessibility

- WCAG 2.2 AA; body contrast 4.5:1, large text/UI 3:1.
- Keyboard-only path for every core action.
- Visible focus, no focus traps, Escape closes modals.
- Touch targets ≥ 24×24 CSS px, preferably 44×44.
- 200% zoom and 400% reflow; no horizontal scroll except data tables.
- Charts have text alternatives and do not rely on color alone.
- `aria-live` for score/validation; no rapid announcements.

## Anti-slop rules

- No purple/blue gradient identity.
- No emoji as icons; use SVG (Lucide/Heroicons).
- No card-in-card unless it expresses a real hierarchy.
- No generic hero copy; show the game or the decision.
- No fake dashboard numbers; label fictional data.
- No more than 2 decorative elements per screen.
- Every screen has one job and one primary action.

## Page checklist

- [ ] First viewport shows the game, not a marketing wall.
- [ ] One primary action; secondary actions are quieter.
- [ ] 390×844, 768×1024, 1440×900 verified.
- [ ] Keyboard, focus, contrast, reduced motion verified.
- [ ] No horizontal overflow.
- [ ] No external API or secret.
- [ ] Anti-slop score ≤ 3/10.
- [ ] Screenshots stored in `qa/evidence/<game>/`.

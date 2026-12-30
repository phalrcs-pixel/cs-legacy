# 2026 Wrapped

Frozen data: `src/data/wrapped2026.json` (made by `scripts/generate-wrapped-2026.js`). Never recompute stats in the UI.

A story is an array of slides: `{ id, theme, seconds, content }`.
- `theme`: `ink` (near-black), `sand` (T-side yellow, dark text), `blue` (CT blue, light text), `red`, `bone` (off-white, dark text), `green`.
- `seconds`: how long the slide auto-plays (5-9).
- `content`: a React element built from `parts.jsx`. Slides mount when shown, so entry animations replay.
- Interactive elements must be real `<button>`s; the player ignores taps on them.

Builders:
- `leagueSlides.jsx` -> `buildLeagueSlides(data, actions)`
- `personalSlides.jsx` -> `buildPlayerSlides(data, key, actions)`, `buildTeamSlides(data, name, actions)`
`data` is the whole JSON. `actions`: `openPlayer(key)`, `openTeam(name)`, `openMatch(matchId)`, `openPicker()`, `openLeague()`.

A slide must fit without scrolling in a 360x640 box (about 312px of usable width and 500px of height) and also in a 420x780 one.
Extra styles go in `league.css` (classes `wl-`) or `personal.css` (classes `wp-`). Colours: use `currentColor`, `var(--w-bg)`, `var(--w-fg)`, `var(--w-accent)`, `var(--w-line)`. Animation: add class `w-in`, with `style={{"--d": n}}` for stagger; `prefers-reduced-motion` is handled by `w-in`.

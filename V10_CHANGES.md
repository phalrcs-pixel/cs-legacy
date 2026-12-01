# v10 — Backend / Database Foundation

- Added a Node HTTP backend on port 4180.
- Added an SQLite persistence layer using Node's built-in SQLite module.
- Added API v1 health, stats, backup, matches, players, teams, and tournaments endpoints.
- Added `npm run backend`.
- Added `npm run dev:full` to launch backend + companion + website together.
- Added a backend client service to the React application.
- Added Backend Database status and migration controls to the existing Data Center page.
- Browser/localStorage behavior remains intact; no existing stats, profiles, tournament pages, leaderboards, records, comparison features, or match tracking features were duplicated.

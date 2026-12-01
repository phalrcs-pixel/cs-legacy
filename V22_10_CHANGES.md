# V22.10 — Season Lifecycle Safety

- Added Planned, Active, and Completed season states. Exactly one season can be Active; activating another season moves the previous unfinished season to Planned.
- New seasons remain Planned when another season is already Active.
- Enforced exclusive tournament ownership across seasons. Moving a tournament between editable seasons requires confirmation, and tournaments in completed seasons cannot move until that season is reopened.
- Completed seasons are locked against tournament-assignment edits.
- Completing a season now freezes its summary counts, season player table, career-style player leaderboard, standings and end ratings, awards/Top 20, and full tournament archive.
- Public and admin Season pages use the frozen snapshot consistently instead of recalculating portions of completed seasons from live history.
- Added confirmation and safety messages for completing, reopening, switching active seasons, and attempting to complete an empty season.
- Added a preseason readiness panel for season identity, one-active-season enforcement, tournament ownership/references, points configuration, duplicate team/player names, and database-sync status.
- Added `npm run test:all` and a v22.10 lifecycle regression covering active/planned normalization, assignment locking, frozen data, reopening, readiness checks, and backup round trips.
- Refreshed the v18, v20, v21, and v22.2 regression expectations for the current 0–100 rating scale and unrestricted Season Top 20.

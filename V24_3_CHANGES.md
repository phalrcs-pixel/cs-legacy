# V24.3 — Desktop Admin Overhaul

The authenticated admin experience is now designed as a desktop working surface while the public portal remains mobile-first.

- Added a persistent left sidebar grouped into Competition, Analysis, Archive, and Management.
- Added active-page highlighting and quick navigation without returning to the home screen.
- Added a compact session/tournament status panel at the bottom of the sidebar.
- Expanded the admin workspace from the old 700px cap to a fluid layout up to 1600px.
- Uses five-column quick-access cards, three-column management/history actions, and two-column match actions on desktop.
- Gives tables, tournament brackets, leaderboards, and profile pages substantially more horizontal space.
- Below 1050px, the admin safely falls back to the existing compact layout.
- All desktop changes are scoped beneath `.admin-app-v24`; the public portal keeps its existing mobile-first navigation and responsive styling.

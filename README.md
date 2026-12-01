# CS Match Tracker

A CS:GO Legacy match tracker with automatic server-log parsing, advanced player/team stats, tournaments, match history, comparisons, SQLite persistence, live spectator broadcasts, and a hosted admin workflow.

## Version notes

- `V24_7_CHANGES.md` — event-level Round Swing, side splits, and Match Center performance
- `V24_6_CHANGES.md` — interactive match flow, series-based history, historical summary mode, and series WPA
- `V24_5_CHANGES.md` — unified match-flow chart, player WPA, and BO1 Match Center repair
- `V24_4_CHANGES.md` — round-by-round win probability and swing analysis
- `V24_3_CHANGES.md` — desktop-first admin command center with isolated public mobile styling
- `V24_2_CHANGES.md` — confidence-weighted Lineup Edge in Match Intelligence
- `V24_1_CHANGES.md` — live active-season statistics and profile-era calibration windows
- `V24_0_1_FIX.md` — schedule-rating scale migration fix
- `V24_CHANGES.md` — Bot Profile Center, manual draws, schedule strength, and Power Rankings

## Normal hosted workflow

The main tracker no longer needs to run through Vite/localhost during normal hosted use.

On the gaming PC, run the installed **CS Match Tracker Companion**. No Vite or localhost website is required.

Then open the hosted admin in a normal browser:

```text
https://YOUR-SITE.up.railway.app/admin
```

Public viewers use:

```text
https://YOUR-SITE.up.railway.app/
https://YOUR-SITE.up.railway.app/live/<session-id>
```

See `V17_SETUP.md` for the current deployment, desktop-companion, recovery and mobile test steps.

## Local development

The original all-local development stack remains available:

```bat
npm install
npm run dev:full
```

This starts the React dev server, local companion, and local SQLite backend.

## CS:GO logging

See `CSGO_LOG_SETUP.md`. The project includes `public/ai_stats.cfg` and supports automatic Steam log-folder detection plus a snapshot import fallback.

## Version notes

- `V22_13_1_FIX.md` — removes `bot_kick` and adds defuser allocation and grenade settings to the generated console command
- `V22_13_CHANGES.md` — C/B-tier presets, Most Improved season award, and a copy-ready CS bot lineup command on Start Match
- `V22_12_CHANGES.md` — 64-team advanced tournament builder, GSL groups, presets, playoff customization, and reduced BO1 team-rating weight
- `V22_10_CHANGES.md` — season lifecycle safety, exclusive tournament ownership, frozen archives, and preseason readiness checks
- `V21_4_CHANGES.md` — Both/CT/T player-stat splits across summaries, series, Testing Lab, and Player Profiles plus the Round 15/16 halftime fix
- `V21_3_CHANGES.md` — stale tournament-link protection and the rating-safe Testing Lab for bot/profile experiments
- `V17_CHANGES.md` — public dashboard/mobile polish, companion recovery, system health and automatic backups
- `V16_CHANGES.md` — headless desktop stat engine + public read-only portal
- `V15_CHANGES.md` — Windows desktop companion packaging

- `V14_CHANGES.md` — hosted admin authentication and cloud companion relay
- `V13_CHANGES.md` — first public Railway spectator deployment
- `V12_CHANGES.md` — spectator/live-view page
- `V11_CHANGES.md` — automatic backend sync/live relay
- `V10_CHANGES.md` / `V10_ROUND1_FIX.md` — SQLite backend + round-one reconstruction
- `V9_CHANGES.md` — companion architecture foundation
- `V8_CHANGES.md` — Data Center, comparisons, filtering, notes/favorites
- `V7_CHANGES.md` — profile/tournament/leaderboard expansion
- `V6_CHANGES.md` — round analysis, bomb stats, advanced match tooling

The existing player-rating formula is intentionally unchanged. Utility/grenade statistics are intentionally excluded.

## v15 Windows desktop companion

To build the no-Command-Prompt Windows companion, see `DESKTOP_COMPANION_SETUP.md`.

## v17.2 hotfix

See `V17_2_CHANGES.md` and `V17_2_SETUP.md` for the data-correctness and iPhone Match History update. Desktop Companion 1.0.4 does not need to be reinstalled.

## v19.8 raw-log recovery

v19.8 adds **Recover Stats From Log** for completed tournament maps whose bracket result survived but whose detailed Match History record was lost. See `V19_8_SETUP.md`.

## v18 Tournament Overhaul
v18 adds 16/32-team tournaments, custom BO1/BO3/BO5 stage settings, double elimination, round-robin groups with automatic playoff qualification, manual/random/Elo seeding, and responsive tournament views. See `V18_CHANGES.md` and `V18_SETUP.md`.

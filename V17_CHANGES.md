# v17 — Public site polish, mobile layout, recovery and backups

## Public statistics site
The public root is now a dashboard instead of a copy of the admin home screen. It includes:
- live match feature card
- latest results
- top player ratings
- top team Elo rankings
- current tournament shortcut
- recent match/tournament activity
- persistent navigation for Players, Teams, Tournament, Records, Matches, Tournament History, Compare and News

Public profile/history pages now get shareable browser URLs such as:
- `/players/<name>`
- `/teams/<name>`
- `/matches/<match-id>`
- `/tournaments/<tournament-id>`
- `/records`, `/compare`, `/news`

The browser back/forward buttons work across the public portal.

## Mobile responsiveness
The public site is now designed for phone widths:
- horizontally scrollable navigation instead of crushed links
- one-column dashboard cards on phones
- responsive live score treatment
- touch-sized filters and controls
- wide stat tables scroll horizontally instead of overflowing the viewport
- player/team/records/tournament grids collapse to one column where necessary
- spectator pages keep their existing mobile layout

## Desktop companion recovery
Desktop Companion 1.0.4 adds recovery diagnostics and a durable pending-upload checkpoint.

If Railway/internet connectivity drops during a match, the companion:
1. keeps reading the local CS:GO log,
2. retains the latest unsent checkpoint under `%USERPROFILE%\.cs-match-tracker`,
3. backs off instead of hammering the server,
4. parses the full latest log on reconnect,
5. sends the newest complete state so the public match catches up.

The companion window now shows Offline Queue, Log Freshness and Recovery status in addition to the existing cloud/log/parser status.

## Admin System Status
Data Center now shows a compact System Status panel for:
- desktop companion freshness
- CS:GO log freshness
- live broadcast + current spectator SSE connections
- database auto sync
- automatic backups
- cloud API status

## Automatic backups
The backend now creates JSON backups beside the SQLite database in a `backups` directory.
- periodic backup every 6 hours
- immediate backup when a match completes
- change-triggered backups are rate limited to avoid excessive disk writes
- keeps the newest 14 timestamped backups
- maintains `latest.json`

On Railway with the existing `/data` volume, the backup directory is `/data/backups` and survives normal deployments/restarts.

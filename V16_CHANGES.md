# v16 — Headless stat engine + public stats portal

## Desktop companion is now the stat engine
The desktop companion now downloads the current match configuration from the hosted backend, parses the newest CS:GO Legacy log locally, calculates round/player advanced stats, and pushes the already-parsed live match back to the backend.

This means live score/stat broadcasting continues when the hosted `/admin` browser tab is closed. When Admin is open, it consumes the companion-produced snapshot instead of recalculating the same log in the browser. Local development without the desktop companion still keeps the old browser-parser fallback.

The companion uses the match `liveSessionToken` as the spectator session id, so the admin and desktop companion write to the same persistent live URL.

## Public read-only portal
The public site now exposes the existing data-oriented tracker features without admin mutation controls:
- Players leaderboard and profiles
- Teams leaderboard, Elo, records and profiles
- Current tournament bracket and tournament stats (read-only; no creation/play controls)
- Records
- Player/team/match comparisons
- Match History (no delete/favorite/note editing)
- Tournament History and bracket replays (no delete/clear)
- News Feed
- Live broadcast shortcut

A new public `/api/v1/public-data` endpoint supplies only read-only data. Private match notes and favorites are stripped before public delivery. Raw CS:GO logs, backups, writes and admin controls remain protected.

## Companion packaging
Desktop Companion version is now 1.0.3. Its window also shows whether the desktop parser is ready/active and the last parsed update time.

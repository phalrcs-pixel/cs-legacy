# v19.6 - Live roster mismatch hotfix

Fixes a tournament live-match handoff failure where the desktop companion could publish a parsed snapshot for a cached/stale roster while the live session itself already represented the next series.

## Changes
- Backend rejects companion parsed live state unless both session and normalized roster match the active live match.
- Hosted Admin verifies the companion roster before using its parsed snapshot and falls back to reparsing the raw log with the current browser roster.
- If a supposedly-current companion snapshot reports 0 matched players but browser reparsing recognizes players, the browser self-heals automatically.
- Player-name normalization now strips invisible Unicode and normalizes Unicode compatibility characters.
- Prevents a stale parsed roster from overwriting the active live match/current-match singleton.

No Desktop Companion reinstall is required.

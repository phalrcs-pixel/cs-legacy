# v19.2 — Tournament match-history recovery + hosted storage safety

## What was wrong

Hosted Admin restores tracker data from Railway into browser localStorage before the React app starts. Match snapshots are large, so the browser cache can hit its storage quota. The v18 quota fallback correctly kept only the newest records in localStorage, but the backend sync hook then treated that quota-limited browser cache as authoritative and performed a full database replacement.

That could delete older/newly completed `matches` rows from SQLite while leaving the tournament object intact. The visible result was exactly this pattern:

- tournament series score still correct,
- `games[].completedMatchId` still present,
- Match History entry missing,
- Series Details says match statistics are unavailable.

The durable `live_sessions` table was not deleted by that replacement, so the final parsed match snapshots are still available for recovery.

## Fixes

- Hosted Admin now boots directly from the full Railway backup in memory. localStorage is only a cache and may be partial without changing the in-memory tracker state.
- Hosted Admin no longer immediately writes its startup browser cache back over the database.
- On backend startup and Admin backup load, the database scans completed tournament games whose `completedMatchId` is missing from Match History and reconnects them to the matching completed `live_sessions` snapshot.
- Recovered matches use the tournament's original `completedMatchId`, so Series Details works again without changing saved series scores.
- Completed live sessions are now archived to Match History by the backend itself as an additional safety net.
- New browser-completed matches use the live session token as their stable match ID, preventing browser/backend duplicate records.

## Desktop Companion

No Companion rebuild is required. Desktop Companion 1.0.4 remains compatible.

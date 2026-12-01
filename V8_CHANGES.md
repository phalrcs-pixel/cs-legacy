# CS Match Tracker v8

This update adds data portability, comparisons, match organization, and a stronger timeout-round parser fix without duplicating the app's existing tournament stats, leaderboards, records, player rating system, or profile sections.

## Match imports and duplicate protection
- Import the existing Match Results JSON export from the new Data Center.
- Accepts both raw match JSON and saved-match wrapper JSON.
- Rebuilds score/winner/MVP metadata when importing a raw Match Results export.
- Duplicate matches are blocked using both saved IDs and a deterministic match fingerprint.
- Newer unsupported export versions are rejected instead of being silently misread.

## Tournament portability
- Export a tournament plus every saved match linked to it.
- Import tournament packages with duplicate tournament and duplicate match detection.
- If an imported tournament already exists, linked matches are rebound to the existing tournament ID rather than creating orphan references.

## Full backup and restore
- Export the current saved match, match history, team database, player database, active tournament, tournament history, and active tournament-match context.
- Restore a backup with an explicit replacement confirmation.
- Favorites and notes are included automatically because they live on saved match records.

## Comparison page
- Player comparison: Rating, K/D, ADR, KAST, openings, opening conversion, trades, clutches, aces, CT/T ADR, plants and defuses.
- Team comparison: record, win rate, round win rate, team K/D, ADR, KAST, openings, trades, clutches, pistol %, post-plant %, and CT/T round wins.
- Match comparison: rounds, combined kills, average Rating/ADR/KAST, openings, trades, clutches, aces and plants.

## Match History upgrades
The existing Match History search/map filter was expanded instead of adding a second history tool.

New filters include:
- team
- player
- tournament / standalone
- winner
- standalone/BO1 vs tournament/BO3 map
- CS:GO log tracked vs manual/legacy
- date range
- favorites only
- newest, oldest, closest-score, and largest-margin sorting

Search now also finds player names, tournament names, and match notes.

## Favorites and notes
- Star important matches in Match History.
- Add searchable notes directly to saved matches.
- Favorites and notes persist with normal localStorage history and full backups.

## Data integrity checker
The Data Center reports:
- invalid/incomplete matches
- score mismatches
- duplicate match IDs and match fingerprints
- duplicate player/team IDs and names
- duplicate tournament IDs
- tournament matches whose tournament no longer exists
- number of legacy/manual matches without the newer advanced log stats

## Time-expired round fix
The parser now explicitly recognizes `SFUI_Notice_Target_Saved`, the bomb-map result used when the T side runs out of time.

It also parses explicit `switched from team ... to <CT/TERRORIST>` log lines before combat begins, so even a first round with almost no player events can still map the CT timeout win back to the correct tracker team.

The existing player rating formula remains unchanged. Utility/grenade statistics are still intentionally excluded.

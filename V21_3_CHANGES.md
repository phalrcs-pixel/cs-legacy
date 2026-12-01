# v21.3 — Tournament Safety + Rating-Safe Testing Lab

## Tournament-link safety

v21.3 prevents a resumed or edited ordinary match from inheriting a stale tournament link.

- Starting a normal New Match clears any old active tournament reference.
- Resuming a saved match verifies that its teams, expected map, and game number still match the linked tournament series.
- Editing the teams or map of a linked match automatically detaches the tournament reference when it no longer matches.
- End Match performs the same validation again before anything is written to a bracket.
- The tournament engine independently rejects a result when the supplied teams or game number do not match the series.
- The SQLite backend performs the same check before automatically archiving a completed live session, so a stale browser singleton cannot label an unrelated match as a tournament map.
- Tournament recovery no longer trusts a stored series ID when the saved teams do not match the actual series.

This specifically prevents the corruption pattern where an unrelated resumed match could appear as the next map of a tournament series.

## Rating-Safe Testing Lab

A new **Testing Lab** card is available from Home → Quick Access.

Use it for controlled bot/profile experiments without changing competitive statistics.

### Workflow

1. Open **Testing Lab**.
2. Pick two saved teams.
3. Choose a fixed test-series length: 1, 3, 5, 7, or 9 matches.
4. Choose the map for the next game.
5. Start the test match and play it through the normal live tracker.
6. End the match normally.
7. Return to Testing Lab to review the result, full match stats, and running player averages.
8. Change a saved player/bot profile if needed. The lab reloads the current saved roster when the next test match starts.

### What test matches keep

- Normal live tracking and log parsing
- Round history
- Player kills, deaths, assists, ADR and K/D
- KAST and advanced log stats
- Opening kills/deaths
- Weapon kills
- Clutch data
- Bomb stats
- Player rating
- MVP
- Full Match Summary
- CSV / JSON summary exports
- Per-series player averages for rating, ADR, kills/deaths and K/D

### What test matches do NOT change

Testing Lab matches never enter competitive Match History, so they do not affect:

- Team Rating / Elo
- Team map ratings
- Team win/loss records
- Player career statistics
- Records
- News-feed competitive results
- Tournament brackets or tournament stats

The backend also refuses to auto-archive `testMode` / `ratingProtected` live sessions into the competitive `matches` table.

### Test data persistence

Testing Lab data is included in full backups and Railway backup synchronization. Up to 3 archived test series are retained in the lab to keep browser cache usage modest while still preserving recent comparisons.

The newest 12 live-session recovery copies remain protected. Because completed Testing Lab sessions intentionally have no competitive Match History record, old completed test recovery sessions can be safely pruned once they fall outside that 12-session recovery window.

## Regression testing

Run:

```bash
npm run test:v21.3
```

The v21.3 regression covers:

- rejecting a stale team/tournament pairing
- accepting a correctly linked tournament map
- backend stale-link removal before live auto-archive
- preventing Testing Lab matches from entering competitive Match History
- pruning old completed test recovery copies only after the protected recent window
- Testing Lab full-backup round trips
- preventing a test-match JSON export from being imported into competitive Match History

v21.2, v21.1, and v18 regression suites remain compatible.

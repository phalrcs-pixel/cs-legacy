# v19.4 - Match History Backup Recovery

This hotfix addresses tournament maps whose bracket score survived but whose Match History row was lost.

The backend now scans the retained automatic backup files on the Railway volume and restores only tournament map records that are currently referenced by a tournament but missing from Match History. It does not replace the current tournament or roll back newer scores.

Recovery order:
1. Automatic backup files (newest first)
2. Durable completed live sessions
3. Existing v19.3 relinking/fallback logic

Recovered matches preserve their original `completedMatchId`, parsed match payload, players, rounds, ADR/KAST/rating inputs, and tournament linkage.

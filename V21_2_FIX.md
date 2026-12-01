# v21.2 — Storage & Reliability

v21.2 addresses the Railway persistent-volume exhaustion that caused SQLite to return `database or disk is full` once the original 500 MB volume reached 99% usage.

## What changed

- Automatic full-backup retention is reduced from 14 timestamped copies to 5.
- Backup JSON is written compactly instead of pretty-printed.
- `latest.json` points to the newest timestamped backup using a hard link where the filesystem supports it, avoiding a second full copy on Railway.
- Old backup temp files are removed automatically.
- Startup recovery scans every pre-v21.2 backup before the new five-file retention policy prunes redundant snapshots.
- SQLite uses a smaller automatic WAL checkpoint target and a 16 MB journal size limit.
- Every automatic backup checkpoints/truncates the SQLite WAL.
- Old live-session recovery rows are pruned only when a detailed Match History record with the same session token already exists.
- The newest 12 live-session recovery copies are always retained.
- The active live session and any unmatched recovery session are never auto-pruned.
- Data Center now reports volume usage, free space, SQLite database size, WAL size, automatic-backup size, and live-session size/count.
- Data Center adds **Clean Safe Old Data** for an authenticated manual cleanup.
- Storage health levels are shown at 70% / 85% / 95% usage thresholds.

## Permanent data that cleanup never deletes

- Match History
- team database
- player database
- tournaments and brackets
- current match
- current live match
- live sessions that do not yet have a verified detailed Match History record

## Recovery ordering

On startup, missing tournament-match recovery is attempted against all existing old backups first. Only after recovery runs does v21.2 reduce automatic backup retention to five files. This avoids throwing away an old recovery source before the tracker has had a chance to use it.

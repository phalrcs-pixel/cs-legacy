# Backend Architecture (v26.8)

## Current hosted flow

```text
CS2
  ↓
Standalone Companion
  ↓ live match / completed match relay
Hosted Admin React UI
  ↓ incremental state deltas
Backend API
  ↓
SQLite (authoritative durable state)
  ↓
gzip recovery checkpoints + live-session recovery copies
```

In hosted Admin mode, SQLite is the authoritative durable store. The browser keeps React working state and only small recovery/session hints; it no longer mirrors the large match, tournament, team, and player databases into `localStorage`.

Local/non-hosted tracker use remains compatible with browser persistence.

## Database collections

SQLite stores:

- `matches`
- `players`
- `teams`
- `tournaments`
- singleton/app state such as the active tournament link and current saved match
- schema/export metadata, including a monotonically increasing state revision

Records retain the existing JSON payloads so persistence hardening does not discard tracker features.

## Routine writes

Routine hosted edits no longer replace the entire backup. `PUT /api/v1/state-delta` sends only changed records and explicitly deleted records, plus changed singleton state.

Each delta includes the server revision of the snapshot it was based on. If another client has already advanced the database, the server returns `409` instead of allowing an older browser snapshot to overwrite newer state. Reloading Admin obtains the new authoritative snapshot/revision.

The active tournament and live-match paths remain independently durable so creating a tournament or completing a match does not depend on serializing all historical Match History.

## Full backup path

`GET /api/v1/backup` and `PUT /api/v1/backup` remain available for explicit Data Center export/restore and migration operations. They are no longer the routine autosync mechanism.

This distinction is intentional:

- normal edit → small state delta
- live match → live/completed match endpoint
- manual disaster recovery/export → full backup

## Recovery retention

Automatic full recovery checkpoints are gzip-compressed. The default policy keeps up to:

- 5 recent checkpoints
- 7 daily checkpoints
- 8 weekly checkpoints

Live-session recovery copies keep their separate protected retention window. Legacy plain `.json` backups remain readable while new checkpoints use `.json.gz`.

## API v1 highlights

Base URL: `/api/v1`

- `GET /health`
- `GET /stats`
- `GET /backup`
- `PUT /backup`
- `PUT /state-delta`
- active tournament state endpoints
- live-match/live-session endpoints
- collection read endpoints for matches, players, teams, and tournaments

## Remaining scale boundary

Initial hosted Admin hydration and explicit full export/restore still move the complete dataset. Routine writes no longer grow with total historical Match History, but a future very-large-installation phase can add paginated/lazy Admin hydration and streaming backup export if the dataset eventually grows beyond comfortable single-snapshot reads.

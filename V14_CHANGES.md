# v14 Changes — Hosted Admin + Cloud Companion Relay

## Hosted full tracker
- Railway build now uses `build:hosted` instead of spectator-only `build:public`.
- `/` remains the public broadcast landing page.
- `/live/:sessionId` remains the public read-only spectator viewer.
- `/admin` now hosts the complete tracker UI behind authentication.
- Hosted admin restores the latest backend backup before mounting the tracker.
- If a live session is active, its latest live match snapshot is preferred when restoring the current match after a browser refresh.

## Admin authentication
- New `CSMT_ADMIN_PASSWORD` server variable.
- New `CSMT_ADMIN_SESSION_SECRET` server variable.
- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/logout`
- Signed `HttpOnly`, `SameSite=Strict` admin session cookie.
- Basic in-memory failed-login rate limiting.
- Database collections, backups, stats, and raw CS:GO relay data are private.

## Cloud companion relay
- The local companion can now upload the newest CS:GO log to the hosted backend.
- New protected producer endpoint: `PUT /api/v1/companion/snapshot`.
- Hosted backend exposes the relayed log to authenticated admin pages through the existing `/api/csgo/*` client contract.
- Cloud relay sends a heartbeat every 5 seconds and full log text only when the file changes.
- A relay older than 15 seconds is treated as offline.
- New scripts:
  - `npm run configure:cloud -- <url> <sync-token>`
  - `npm run companion:cloud`
  - `npm run generate:admin-secret`

## Security hardening
- Public match/player/team/tournament collection endpoints are no longer anonymous.
- Public spectator live endpoints remain readable.
- Raw log relay endpoints require admin authentication or the sync token.
- Hosted browser builds do not contain `VITE_CSMT_SYNC_TOKEN`.
- Added `X-Frame-Options: DENY`.

## Normal hosted workflow

```text
npm run companion:cloud
```

Then browse to:

```text
https://YOUR-SITE/admin
```

No local Vite server is required.

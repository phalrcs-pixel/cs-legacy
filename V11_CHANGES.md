# V11 — Automatic Backend + Live Sync

V11 moves the local backend from manual backup copies toward a real live data service.

## Automatic database sync

When `npm run dev:full` is running, the React app automatically mirrors durable tracker data to SQLite after changes to:

- match history
- teams
- players
- tournaments
- active tournament state

The existing Browser → Database and Database → Browser buttons remain as recovery tools.

### Empty-browser safety

If the browser has no saved tracker data but SQLite already contains data, automatic sync pauses instead of overwriting the database. Use Database → Browser once to restore the browser copy.

## Live match relay

The current match is now sent to a dedicated backend endpoint while the Live Match page is active.

- `GET /api/v1/live-match` — latest live match snapshot
- `PUT /api/v1/live-match` — update live match snapshot
- `DELETE /api/v1/live-match` — clear live match snapshot
- `GET /api/v1/live-events` — Server-Sent Events stream for future website clients

The live payload contains a session ID, current score, selected round, status, timestamp, and the full current match object.

## UI status

Data Center now shows:

- automatic sync on/off
- live relay active/waiting
- last database sync
- last live update

Live Match → Parser Status / Debug now also shows backend relay state and its most recent update time.

## Still local

The backend still binds to `127.0.0.1`. Nothing is exposed to the public Internet in V11. This stage establishes the sync protocol before authentication and hosted deployment are added.

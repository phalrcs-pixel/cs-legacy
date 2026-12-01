# v17.1 live-match handoff hotfix

This is a backend-only hotfix for a race that could leave a newly-started match at `Players matched: 0/10` while the Desktop Companion still showed `Desktop parser active` from the previous session.

Fixes:

- The desktop companion match-config endpoint now prefers the current live broadcast payload, which already contains the new `liveSessionToken` and roster.
- `PUT /api/v1/live-match` now keeps the durable `currentMatch` singleton synchronized immediately, removing the browser/companion circular dependency.
- Hosted Admin no longer reuses a parsed snapshot from an older live session. If the companion has not parsed the new session yet, Admin falls back to the current raw log until the new parsed snapshot arrives.

No Desktop Companion reinstall is required for this hotfix. Deploy the updated Railway service with `railway up`; the currently-running Companion should bind to the active session on its next heartbeat and catch up from the full current log.

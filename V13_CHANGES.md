# v13 - Public Hosting Foundation

## Added

- Production backend binding through Railway's `PORT` environment variable.
- Static serving of the Vite build from the same Node service.
- SPA fallback so `/live/<session-id>` works on direct loads and refreshes.
- Dockerfile for a single frontend + API deployment.
- Automatic use of Railway persistent volume path for SQLite.
- Sync-token authentication on database/live write routes.
- Full-backup/private-stats protection when a token is configured.
- Public read-only landing page for hosted deployments.
- Remote backend support for the local match-control UI.
- Public spectator URLs generated from the remote backend/site origin.
- `npm run dev:remote:full` for one-command local broadcasting to the cloud.
- `npm run configure:remote` to create the local-only remote configuration.
- `npm run generate:sync-token` for a secure random producer token.

## Production split

```text
Broadcaster PC
CS:GO -> local companion -> private React tracker
                         -> HTTPS sync

Railway
public Node API -> persistent SQLite volume
                -> public spectator React site
                -> SSE live stream
```

The hosted build intentionally displays only the public broadcast landing page and `/live/...` spectator routes. Backend mutations are independently token protected, so hiding the admin UI is not the security boundary.

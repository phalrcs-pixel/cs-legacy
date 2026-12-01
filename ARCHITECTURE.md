# CS Match Tracker Architecture — v14

## Hosted runtime

```text
Gaming PC
CS:GO Legacy log files
      ↓
Desktop Companion (Node today, Windows executable later)
      ↓ HTTPS + CSMT_SYNC_TOKEN

Railway
Hosted Node backend
      ↓
Persistent SQLite volume
      ↓
Hosted React application
      ├─ /                 public broadcast landing
      ├─ /live/:sessionId  public spectator page
      └─ /admin            authenticated full tracker
```

The hosted browser never tries to open Steam files or fetch `http://127.0.0.1` from an HTTPS page. The desktop companion reads the protected Steam folder and makes an outbound authenticated upload to Railway.

## Layers

### `companion/`
Runs on the gaming PC. `CsgoLogService` discovers/reads the newest CS:GO server log. `CloudRelay` sends status heartbeats and changed log snapshots to the hosted backend. The existing loopback API remains available for local development.

### `backend/`
Hosts the SQLite database, public live spectator endpoints, admin authentication, the cloud-companion intake endpoint, the private relayed `/api/csgo/*` interface, and the production React static build.

### `shared/`
Browser/Node-safe contracts such as the CS:GO companion protocol and portable data package definitions.

### `src/`
React UI. In hosted mode, `/admin` uses the same full tracker UI after a server-side login check and database bootstrap. Public routes remain read-only.

### Stat parser
`src/utils/csgoLogParser.js` remains the stat engine. In v14 the authenticated admin browser still performs parsing after reading the log snapshot from the hosted relay.

## Security boundaries

- The Steam log folder is read only by the local companion.
- Companion → cloud writes require `CSMT_SYNC_TOKEN`.
- `/admin` requires `CSMT_ADMIN_PASSWORD` and a signed HttpOnly session cookie.
- Raw log relay and database-management APIs are private.
- Public viewers only receive spectator/live data.
- No sync token or admin password is compiled into the hosted React bundle.

## Local development

The all-local stack still works:

```bat
npm run dev:full
```

## Hosted production workflow

Gaming PC:

```bat
npm run companion:cloud
```

Browser:

```text
https://YOUR-SITE/admin
```

No local Vite server is required.

## Next desktop stage

The remaining local Node companion can later be packaged as a Windows executable/service. Moving parsing into the companion would also allow live spectator updates to continue even when no admin browser tab is open.

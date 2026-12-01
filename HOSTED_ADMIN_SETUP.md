# v14 Hosted Admin Setup

v14 removes the need to run the React/Vite tracker on localhost during normal hosted use.

Final runtime layout:

```text
Gaming PC
  CS:GO Legacy logs
       ↓
  Desktop Companion (Node for now)
       ↓ HTTPS + sync token

Railway
  Hosted backend + persistent SQLite
       ↓
  Hosted React site
       ├─ /                 public broadcast landing
       ├─ /live/:session    public read-only spectator page
       └─ /admin            password-protected full tracker
```

The browser no longer tries to read `127.0.0.1:4177` from an HTTPS page. The companion uploads the newest log snapshot to Railway, and the authenticated admin page reads that relay from the same hosted origin.

## Upgrade an existing v13 Railway deployment

1. Extract v14 and open Command Prompt inside the new `cs-match-tracker` folder.
2. Install packages:

```bat
npm install
```

3. Link this new folder to the Railway project/service you already created for v13:

```bat
railway link
```

Choose the existing CS Match Tracker project and service.

4. Generate an admin session secret:

```bat
npm run generate:admin-secret
```

Copy the output.

5. Pick a strong admin password, then set both Railway variables. Replace the examples with your values:

```bat
railway variable set CSMT_ADMIN_PASSWORD=YOUR_ADMIN_PASSWORD
railway variable set CSMT_ADMIN_SESSION_SECRET=YOUR_GENERATED_SECRET
```

Keep the existing `CSMT_SYNC_TOKEN` from v13. Do not put the admin password or either secret in a `VITE_` variable.

6. Deploy v14:

```bat
railway up
```

Your existing Railway volume remains attached when you deploy to the same service, so the SQLite data remains on `/data`.

7. Open your public site:

```text
https://YOUR-SITE.up.railway.app
```

The public landing page remains read-only.

8. Open the hosted admin:

```text
https://YOUR-SITE.up.railway.app/admin
```

Sign in with `CSMT_ADMIN_PASSWORD`. The admin page restores the latest database state before mounting the tracker.

## Connect the gaming PC companion to Railway

Use the same public site URL and the same `CSMT_SYNC_TOKEN` you already configured on Railway:

```bat
npm run configure:cloud -- https://YOUR-SITE.up.railway.app YOUR_SYNC_TOKEN
```

This saves the private producer configuration under your Windows user profile:

```text
%USERPROFILE%\.cs-match-tracker\cloud.json
```

It is not stored in the website build.

Start the cloud companion:

```bat
npm run companion:cloud
```

Leave that command running while CS:GO is running. You do **not** run `npm run dev`, `npm run dev:full`, or `npm run dev:remote:full` for normal hosted use anymore.

If automatic Steam-folder detection ever fails, configure the log folder directly on the gaming PC:

```bat
npm run configure:log-dir -- "C:\Program Files (x86)\Steam\steamapps\common\csgo legacy\csgo\logs"
```

Then restart `npm run companion:cloud`.

You should see a message similar to:

```text
Cloud relay connected: https://YOUR-SITE.up.railway.app
```

Then open `/admin` in any browser where you want to control the tracker.

## Normal day-to-day use after setup

On the gaming PC:

```bat
npm run companion:cloud
```

In the browser:

```text
https://YOUR-SITE.up.railway.app/admin
```

For spectators:

```text
https://YOUR-SITE.up.railway.app/live/<session-id>
```

## Security model

- Public visitors can read only the public live endpoints and spectator pages.
- Match/team/player/tournament database collection APIs now require either the admin session or the sync token.
- The admin password creates an `HttpOnly`, `SameSite=Strict` session cookie.
- Hosted mutation requests require the authenticated session plus an admin request header, or the private sync token.
- Companion uploads require `CSMT_SYNC_TOKEN`.
- Raw CS:GO log relay endpoints require admin authentication.
- The public browser build contains neither the sync token nor the admin password.

## Important limitation in v14

The companion uploads raw CS:GO log snapshots to the hosted backend. The stat parser still runs in the authenticated admin browser. Keep `/admin` open while a match is being tracked so the parsed live match and spectator data continue updating.

A later desktop-companion packaging step can move more of that processing into the companion and package it as a Windows executable.

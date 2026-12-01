# Standalone Companion Test

You do **not** need this mode for normal use yet. `npm run dev` still works exactly as before.

Use this only when testing the future public-website architecture.

1. Open a terminal in the project folder.
2. Run `npm run companion`.
3. Leave that terminal open. It should print `CS Match Tracker Companion running at http://127.0.0.1:4177`.
4. Open a second terminal in the same folder.
5. Run `npm run dev:external`.
6. Open the Vite URL.
7. On Live Match, Parser Status should show `Standalone companion · protocol v1`.

The companion stores its own folder setting at `%USERPROFILE%\\.cs-match-tracker\\companion.json` on Windows. The normal embedded Vite reader continues using the project's existing local setting.

## v14 hosted/cloud mode

For normal hosted use, configure the Railway URL + sync token once:

```bat
npm run configure:cloud -- https://YOUR-SITE.up.railway.app YOUR_SYNC_TOKEN
```

Then run only:

```bat
npm run companion:cloud
```

The companion continues to bind its optional loopback API to `127.0.0.1`, but the hosted tracker does not depend on that loopback connection. It uploads log changes to Railway over HTTPS and sends a five-second heartbeat so the hosted admin can tell whether the gaming PC is online.

If Steam auto-detection fails:

```bat
npm run configure:log-dir -- "C:\Program Files (x86)\Steam\steamapps\common\csgo legacy\csgo\logs"
```

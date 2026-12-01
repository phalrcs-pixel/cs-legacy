# CS Match Tracker Desktop Companion (v17 / Desktop Companion 1.0.4)

The desktop companion replaces the normal `npm run companion:cloud` workflow with a Windows app.

## Build the Windows app once

From the current `cs-match-tracker` project folder run:

```bat
npm run desktop:install
npm --prefix desktop-companion approve-scripts --allow-scripts-pending
npm --prefix desktop-companion install
npm run desktop:build
```

The generated Windows files will be in:

```text
desktop-companion\dist\
```

The build is configured to create both:

- an installable Windows setup `.exe`
- a portable `.exe`

Use the installer for normal use. The portable build is useful for a quick test.

## First launch

If you already configured v14 with `npm run configure:cloud`, the desktop app automatically reuses:

```text
%USERPROFILE%\.cs-match-tracker\cloud.json
```

So the hosted URL and sync token should already be available. The sync token is never displayed in full in the desktop UI.

The companion also reuses the saved CS:GO log folder from:

```text
%USERPROFILE%\.cs-match-tracker\companion.json
```

If automatic Steam detection works, you do not need to choose a folder manually.

## Normal workflow after installation

1. Start **CS Match Tracker Companion** from Windows/Start Menu.
2. Confirm **Cloud relay: Connected**, **Log tracking: Tracking**, and **Stat engine: Desktop parser ready**.
3. Click **Open Admin** to open your hosted `/admin` tracker.
4. Start CS:GO Legacy and your match.
5. Closing the companion window hides it to the Windows system tray. Use **Quit Companion** or the tray menu to fully stop it.

You no longer need Command Prompt, npm, Vite, or a localhost website for normal use after the `.exe` has been installed.

## Start with Windows

Enable **Start with Windows** inside the installed desktop companion if you want it to launch automatically after signing in. Auto-start launches it hidden in the system tray.

## If port 4177 is already in use

Close any old terminal running `npm run companion`, `npm run companion:cloud`, or an older copy of the desktop companion, then reopen the desktop app.

## Offline recovery

v17 keeps the newest unsent cloud checkpoint in `%USERPROFILE%\.cs-match-tracker\pending-cloud-snapshot.json`. If the internet drops, leave the Companion running. It will reconnect automatically, parse the latest complete log, upload the newest match state, and clear the pending checkpoint after a successful send.

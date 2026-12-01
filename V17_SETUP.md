# v17 upgrade and test

v17 upgrades both the hosted Railway service and the Desktop Companion.

## 1. Deploy the hosted website/backend
From the v17 `cs-match-tracker` folder:

```bat
railway link
railway up
```

Choose the same Railway project and service already used by v16. Do not create another volume and do not replace the existing admin password/session secret/sync token variables.

After deployment:
- public stats site: `https://YOUR-SITE.up.railway.app/`
- private admin: `https://YOUR-SITE.up.railway.app/admin`

## 2. Build Desktop Companion 1.0.4

```bat
npm run desktop:install
npm --prefix desktop-companion approve-scripts --allow-scripts-pending
npm --prefix desktop-companion install
npm run desktop:build
```

If the approve command lists Electron packages, approve them by name as in the previous desktop build.

Uninstall the older Companion, then install:

```text
desktop-companion\dist\CS Match Tracker Companion Setup 1.0.4.exe
```

Saved cloud/log settings under `%USERPROFILE%\.cs-match-tracker` are reused.

## 3. Reliability test
1. Confirm Cloud relay = Connected, Log tracking = Tracking, Stat engine = Desktop parser ready.
2. Start a short match from `/admin`.
3. After at least one round, temporarily disconnect the PC from the internet for 20–30 seconds.
4. Companion should move through Reconnecting/Offline and Offline Queue should show a queued checkpoint.
5. Reconnect the internet.
6. Companion should return to Connected, the queue should clear, and the spectator/admin score should catch up without losing the intervening rounds.

## 4. Mobile test
Open the public root and a `/live/<session-id>` link on a phone. Check:
- no horizontal page overflow
- public navigation is usable by swiping horizontally
- dashboard cards stack into one column
- live score is readable
- tables can be swiped horizontally inside their own card
- player/team profile pages remain readable without zooming

## 5. Backup check
In Admin → Data Center, System Status should show Automatic Backup. Railway's persistent volume will contain `/data/backups/latest.json` plus timestamped backup files. No new Railway volume is required.

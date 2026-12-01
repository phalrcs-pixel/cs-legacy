# v16 setup / upgrade

v16 has two pieces that must both be upgraded: the Railway website/backend and the Windows Desktop Companion.

## 1. Upgrade the existing Railway service
From this v16 `cs-match-tracker` folder:

```bat
railway link
railway up
```

Choose the same existing Railway project/service. Do not create a new database volume and do not replace the existing Railway variables.

After deployment, open your normal public site. The root `/` is now the read-only stats portal. `/admin` remains the private admin tracker.

## 2. Build Desktop Companion 1.0.3

```bat
npm run desktop:install
npm --prefix desktop-companion approve-scripts --allow-scripts-pending
npm --prefix desktop-companion install
npm run desktop:build
```

If the Electron scripts were already approved on this project, the approval command may have nothing pending.

Install `desktop-companion\dist\CS Match Tracker Companion Setup 1.0.3.exe`.
Your existing `%USERPROFILE%\.cs-match-tracker\cloud.json` and log-folder settings are reused.

## 3. Headless parser test
1. Open Desktop Companion and confirm Cloud relay = Connected and Stat engine = Desktop parser ready/active.
2. Open `/admin`, create/start a short match, and run `exec ai_stats` in CS:GO.
3. Confirm the live stats begin updating.
4. Close the entire browser (not just the companion window).
5. Open the public spectator link on a phone or another browser/device.
6. Let another round finish. The spectator score, kill feed and player stats should continue updating even though `/admin` is closed.
7. Reopen `/admin`. The current match should restore to the latest parsed round.

## 4. Public portal test
Open the public root `/` without signing in. It should expose read-only navigation for Players, Teams, Tournament, Records, Compare, Match History, Tournament History and News Feed. Tournament creation/play controls, match delete controls, notes/favorites editing, Data Center, Bulk Add and New Match remain admin-only.

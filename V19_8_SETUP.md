# v19.8 — Raw log tournament map recovery

v19.8 adds a permanent admin-side recovery path for tournament maps whose bracket score survived but whose detailed Match History record was lost.

## What it does

From **Tournament → View Series Details**, any completed map whose statistics are missing now shows **Recover Stats From Log**.

Choose the original CS:GO `.log` file for that map. The tracker will:

- rebuild the series roster from another saved map in the same series (or the player database),
- parse the raw log again with the normal CS:GO stat engine,
- require all 10 players to match,
- verify the map, final score, and winner against the tournament bracket,
- rebuild rounds, K/A/D, ADR, KAST, openings, trades, clutches, multikills, bomb stats, side splits, and the map MVP,
- restore the missing Match History row using the tournament map's original `completedMatchId`, and
- sync the recovered record back to Railway.

The recovery does **not** replay the tournament result, change the series score, or apply a second tournament win. It only restores the missing detailed match record.

## Deploy

No Desktop Companion rebuild is required.

```bat
railway link
railway up
```

Choose the existing Railway project/service and keep the current volume and environment variables.

## Recover a missing map

1. Open `/admin`.
2. Open the active tournament.
3. Open **View Series Details** for the affected series.
4. Find the completed map marked **Stats missing**.
5. Click **Recover Stats From Log**.
6. Select the original `.log` file for that map.
7. Wait for the confirmation message.
8. The map should become clickable and reappear in Match History.

Do not use **Resume Match** or **End Game** for historical recovery.

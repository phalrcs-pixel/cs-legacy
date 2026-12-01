# v21.2 Setup

No Desktop Companion reinstall is required.

Deploy to the existing Railway service:

```bat
railway link
railway up
```

Do not create another Railway service, volume, or token.

After deployment:

1. Reload `/admin`.
2. Open **Data Center**.
3. Confirm **Railway Storage** appears in System Status.
4. Confirm the Persistent Storage panel reports the resized volume and free space.
5. Click **Clean Safe Old Data** once if you want to immediately remove redundant old recovery copies and checkpoint the WAL.

The cleanup button does not delete Match History, players, teams, tournaments, or the current live match.

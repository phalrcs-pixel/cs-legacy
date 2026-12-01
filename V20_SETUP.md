# v20 Setup

No Desktop Companion reinstall, Railway variable change, database reset, or volume change is required.

Deploy to the same Railway service:

```bat
railway link
railway up
```

After Railway finishes:

1. Reload `/admin`.
2. Open Team Rankings. Ratings are recalculated from the full saved Match History using v20 immediately.
3. Open a Team Profile to see current/peak/low rating and recent rating changes.
4. Existing tournaments remain intact. Future tournament finals automatically receive the 1.50x championship multiplier.

Because ratings are derived from Match History, do not manually edit old stored Elo values. v20 ignores old pre-match Elo metadata when calculating the current leaderboard and replays the actual historical results chronologically.

# v19.6 setup

Railway/backend + hosted Admin hotfix only. Desktop Companion 1.0.4 does not need to be rebuilt.

1. `railway link`
2. Select the existing CS Match Tracker service.
3. `railway up`
4. Reload `/admin` while the current match remains running.

The hosted Admin will reparse the entire current raw log with the active roster if the desktop parsed snapshot belongs to a stale roster, so the current match can catch up without restarting CS:GO.

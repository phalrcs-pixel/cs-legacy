# v17.2 deployment

v17.2 does not require a Desktop Companion reinstall. Keep Desktop Companion 1.0.4 installed.

From the v17.2 `cs-match-tracker` folder:

```bash
railway link
railway up
```

Select the same Railway project/service. Do not create another volume and do not change the existing sync token, admin password, session secret, or Companion configuration.

After Railway finishes deploying:

1. Refresh the public Home page and `/players`. The same player should show the same match count and average rating in both places.
2. Check the Spirit vs Virtus.pro team Elo again. Tournament Elo is now calculated from the BO3 series result rather than the size of each individual map win.
3. Open `/matches` on the iPhone. The page itself should stay inside the viewport; long stat tables on other pages can still scroll inside their own table containers.

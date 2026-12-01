# v19.3 Setup

Deploy this ZIP to the same Railway service:

```bat
railway link
railway up
```

Keep the existing Railway volume and environment variables. Desktop Companion 1.0.4 does not need to be rebuilt or reinstalled.

After deployment, reload `/admin`, open the active tournament, and use **View Series Details** on a previously affected series. On the first hosted admin load, the backend automatically repairs legacy v18 tournament map links where the underlying full-stat match or completed live session still exists.

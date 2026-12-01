# v19.2 setup

Deploy this folder to the same Railway service:

```bat
railway link
railway up
```

Keep the existing volume and all existing `CSMT_*` variables.

On backend startup, v19.2 automatically attempts to recover any tournament game whose series score exists but Match History row is missing. Open `/admin` after deployment and check Match History and View Series Details.

# v19.7 — Final-map history durability hotfix

This hotfix addresses tournament maps whose score remains in the bracket but whose full Match History row disappears.

## Changes

- Serializes every browser -> backend full-backup write so an older in-flight snapshot cannot finish after a newly completed map and delete it.
- Expands tournament recovery to inspect all retained live sessions, including rows stuck in `live` after a network interruption.
- Makes live-session recovery rely on durable identity (session id, teams, map, final score, map number) instead of requiring an exact historical stage-title string.
- Keeps existing v19.6 roster identity protections and all v19.5 tournament-resume safeguards.

## Deploy

No Desktop Companion rebuild is required.

```bat
railway link
railway up
```

Choose the existing Railway project/service and keep the current volume and environment variables.

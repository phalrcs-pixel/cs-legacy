# v21.1 Live Session Binding Hotfix

- Gives tournament maps a canonical `liveSessionToken` before the New Match screen opens.
- Canonicalizes browser live payloads so `sessionId` and `match.liveSessionToken` can never diverge in Railway.
- Safely rebinds a desktop companion snapshot carrying a stale session token when its full roster and map match the active live match.
- Continues rejecting stale snapshots from the previous roster or a different map.
- Keeps raw-log fallback/reparse behavior from v19.6+.

No Desktop Companion reinstall is required; the repair is in the hosted web/backend package.

# v19.5 setup

No Desktop Companion rebuild is required.

1. Deploy this folder to the same Railway service with `railway link` and `railway up`.
2. Keep the existing Railway volume and environment variables.
3. Reload `/admin` after deployment. The backend repair runs before the admin backup is returned.
4. Verify the affected series is back to 1-0 and that Map 1 has statistics in Series Details and Match History.
5. Start Map 2 from the tournament bracket. Do not use Home -> Resume Match for an already completed map.

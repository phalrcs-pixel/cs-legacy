# v19.3 Tournament Series Stats Link Hotfix

v19.3 fixes tournament series whose map scores survived but whose Series Details page could not find the saved Match History statistics.

## Root cause

v18 generated a random `completedMatchId` for each completed tournament map while the live relay used a separate live-session id. After later history recovery, a full-stat match could survive under the live-session id even though the tournament game still referenced the older v18 random id. Series Details previously required exact id equality, so it reported that statistics were unavailable even when the full parsed match still existed.

## Fixes

- Backend recovery now detects a surviving full-stat Match History row that belongs to a tournament game but is stored under the live-session id.
- The row is safely relinked to the tournament game's original `completedMatchId` without losing player/round statistics.
- The obsolete live-session alias is removed to prevent duplicate Match History cards.
- Recovery can reuse a matching durable completed live session even when a backend-archived alias already exists.
- Recovery now runs after database replace/merge syncs as well as on startup and backup reads.
- Series Details has a defensive metadata fallback using series id, map number, teams, map and score, so older mismatched records can still display immediately.
- Map Summary buttons use the same resolver.

No Desktop Companion update is required.

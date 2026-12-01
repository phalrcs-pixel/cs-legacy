# v12 - Spectator Live Viewer

This version adds the first read-only spectator experience on top of the v11 live relay.

## New spectator route

Every relayed live match gets a persistent session id and can be opened at:

`/live/<session-id>`

The Live Match page shows **Open Spectator View** and **Copy Live Link** once the backend has received the first relay snapshot.

The route is intentionally separate from the normal tracker UI, so spectator tabs do not initialize or mutate local tracker data.

## Live updates

The viewer:

- loads the current session snapshot from the backend
- subscribes to a session-specific Server-Sent Events stream
- updates score, player stats, round number, kill feed, and round history without refreshing
- falls back to a 5-second snapshot poll if an SSE connection is interrupted
- shows Connected/Reconnecting state
- shows LIVE while the match is active and FINAL after the tracker finishes it

## Backend session history

SQLite now stores live sessions in `live_sessions` rather than only the single current broadcast. This keeps unique spectator URLs stable and allows completed spectator pages to remain available locally after the match ends.

New endpoints:

- `GET /api/v1/live-matches/:sessionId`
- `GET /api/v1/live-events/:sessionId`

The existing latest-live endpoints remain available:

- `GET /api/v1/live-match`
- `GET /api/v1/live-events`

## Session stability

New matches receive a `liveSessionToken` when they are first started. Editing and returning to the same live match preserves that token, so the spectator URL does not change just because the tracker page was refreshed or edited.

## Current limitation

The viewer is now website-shaped and backend-driven, but `npm run dev:full` still binds the backend/companion locally. A link such as `http://localhost:5173/live/...` is therefore a local test link, not yet an internet-accessible public URL.

The next deployment step is to host the frontend/backend and connect the local companion securely to that hosted backend.

# v9 — Companion Architecture Foundation

- Extracted the CS:GO file reader into `companion/`.
- Added a standalone loopback companion server (`npm run companion`).
- Kept `npm run dev` backward-compatible by making Vite an adapter over the same companion service.
- Added a shared versioned local API contract in `shared/csgoProtocol.js`.
- Added a shared portable data contract in `shared/dataContract.js`.
- React can now switch between embedded and standalone companion transports without changing the stat parser/UI.
- Added `npm run dev:external` to test the future website + local companion split.
- Match JSON exports are now versioned packages (`cs-match-tracker-match`) while imports remain backward-compatible with raw/legacy exports.
- Live Match debug details show which reader mode and protocol version are connected.
- No duplicate pages or stats were added; this version is an architecture refactor/foundation.

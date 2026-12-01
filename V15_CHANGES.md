# v15 — Windows Desktop Companion

- Added an Electron desktop companion with a small status/configuration window.
- Added Windows installer + portable `.exe` packaging via electron-builder.
- Reuses the existing cloud and log-folder settings under `%USERPROFILE%\.cs-match-tracker`.
- Added hosted admin launcher, log-folder picker, cloud status, current log status, and Start with Windows toggle.
- Closing the window minimizes the companion to the system tray instead of stopping live tracking.
- Refactored the Node companion startup into a reusable runtime shared by CLI and desktop modes.
- Added cloud relay status fields (`lastSuccessAt`, `lastError`, connection state) for desktop diagnostics.
- Hardened cloud URL validation so malformed `https://https://...` values are rejected.
- No changes to the existing stat formulas, tournament features, or public spectator layout.

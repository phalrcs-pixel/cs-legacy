# v19.1 Player Profile Hotfix

Fixes a runtime crash introduced in v19 when opening any Player Profile.

## Fixes
- Imports `getPlayerMatchups` in `PlayerProfilePage.jsx`. v19 called the helper without importing it, which raised a `ReferenceError` during render and caused React to blank the current app tree until reload.
- Recent Form now actually uses the last 10 matches, matching the v19 UI label and release notes.

No Desktop Companion rebuild is required. Deploy the hosted site/backend only.

# v9 hotfix

Fixed a syntax error in `src/hooks/useCsgoLogTracker.js` that prevented Vite from compiling the app.

The dependency array for the live-log refresh effect accidentally contained an object-property expression (`connectionMode: ...`), which is invalid JavaScript in an array. The hotfix also removes `companionInfo` from that dependency list so status refreshes do not retrigger forced log parsing unnecessarily.

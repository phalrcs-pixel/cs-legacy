# Spectator Viewer Test

1. Start the full stack:

   `npm run dev:full`

2. Open the tracker at `http://localhost:5173`.
3. Start a match and wait for the backend relay to become active.
4. On Live Match, click **Open Spectator View**.
5. Keep the tracker and spectator page open side by side.
6. Let a kill or round complete in CS:GO.
7. Confirm the spectator page changes automatically without refreshing.
8. Press **Copy Live Link** and paste it into another browser tab. Both spectator tabs should receive the same session.
9. Finish the match. The spectator badge should change from **LIVE** to **FINAL** and the final snapshot should remain available at the same URL.

For this local version, the viewer URL works on the same computer. Internet/public-device access comes in the hosted deployment stage.

# V22.9.2 — Tournament rollback recovery

- Adds a **Saved tournament match found** recovery panel to the active tournament Match Center.
- Detects a completed tournament match in Match History for the same teams/round when the bracket series lost its game link after an update/restore.
- **Restore [map]** reattaches the existing saved match without replaying it or requiring the full log.
- Restores map, score, winner, completedMatchId, and recalculates the series score/status.
- Immediately creates and sends a full backup so the repaired tournament and existing Match History are synced together.
- Existing `Repair From Full Log` remains available for maps that are already attached but have incorrect parsed stats/scores.

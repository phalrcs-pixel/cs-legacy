# V22.8 — Tournament Match Repair

- Added **Repair From Full Log** for already-saved active tournament maps.
  - Re-parses the selected full CS:GO log.
  - Replaces the incorrect match-history record in-place, preserving its ID.
  - Updates the tournament map score, winner, MVP, rounds, and all player/team stats.
  - Group standings immediately recalculate from the corrected result.
- Added **Void & Replay** for completed group-stage matches.
  - Removes the incorrect match from competitive history so its stats/Elo no longer count.
  - Removes the saved game result from the group series and returns the matchup to Pending.
  - Keeps the tournament matchup/veto intact so the BO1 can be replayed.
- Repair mode intentionally does not trust the old saved score/winner; the full log becomes the source of truth.
- Winner-changing repairs are restricted to group-stage matches. Bracket winner changes are blocked to avoid silently corrupting downstream bracket routing.

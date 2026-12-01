# V22.7 — Low-Information BO1 Veto Variety

- Automatic vetoes no longer default to the same first map when teams have no map history.
- Low-information map choices use deterministic matchup/series-specific tie-breaking, so previews stay stable but different group matches can land on different maps.
- The uncertainty adjustment fades as both teams accumulate real map samples, preserving rating-driven vetoes for established teams.
- Series ID is now passed into automatic veto generation so repeated group fixtures do not share the same neutral-map ordering.

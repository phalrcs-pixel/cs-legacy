# v21 — Map Pool & Match Intelligence

v21 builds on the v20 Team Rating 2.0 system without changing the v20 overall team-rating formula or the existing player-rating formula.

## Map-specific team ratings

- Every team now develops an independent rating on each CS Legacy map.
- Map ratings start at 5000 and update map-by-map from historical Match History.
- Each map rating receives an easy-to-read grade: S, A, B, C, D, or F.
- Team Profile's existing Map Pool section was expanded instead of adding a duplicate page.
- Map cards now show map rating, grade, win rate, round differential, advanced map stats, and provisional state.

## Veto system

- BO1, BO3, and BO5 tournament series support saved vetoes.
- Automatic veto uses a seven-map active pool derived from the most-used maps in Match History, with sensible fallback maps.
- Automatic veto alternates bans, team picks, and a decider.
- Manual veto lets the admin choose the exact map order.
- Vetoes lock after Map 1 has been played.
- Starting the next tournament map automatically preselects the saved veto map.

## Match Center

Series Details is now Match Center and works before, during, and after a series.

It adds:
- pre-match series win probability
- overall v20 team ratings
- map-by-map win probability after a veto is known
- map-specific rating + S–F grade on each projected map
- most likely series score
- short explanation of why a team is favored
- saved veto sequence
- existing map results, MVP, player series stats, and raw-log recovery
- post-series Upset Score

## Upsets

- Completed series show an Upset Score from 0–10 based on the winner's pre-series probability, with extra recognition for surprising sweeps.
- Records now includes a Biggest Upsets leaderboard using the pre-result rating expectation from the rating-history replay.

## Compatibility

- v20 overall team ratings are unchanged.
- Player rating formula is unchanged.
- Existing tournament structures remain compatible; `veto` is optional on older series.
- Existing Match History is replayed to create map-specific ratings automatically.
- No Desktop Companion rebuild is required.

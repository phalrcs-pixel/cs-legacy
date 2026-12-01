# V24.4 — Match Swing

Completed match summaries now show how every round changed each team’s chance to win the map.

- The chart begins from the existing pre-match prediction, including its confidence-weighted Lineup Edge.
- Each completed round recalculates the map probability from the new score.
- The model accounts for regulation, MR3 overtime side switches, and the team’s side in the next round.
- Saved round results on the same map estimate CT/T round bias. Small samples shrink toward a neutral 52% CT baseline and extreme values are capped.
- Every Round History card displays the winning team’s positive swing percentage.
- The highest-leverage round is highlighted as the match’s Biggest Swing.
- The final winner reaches 100% and the loser reaches 0% when the map ends.
- The same read-only graph is available on public match-summary pages.

This is CS Legacy’s transparent probability model, not a claim to reproduce HLTV’s private calculation.

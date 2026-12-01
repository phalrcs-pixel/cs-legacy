# v21.4 — CT/T Player Splits + Halftime Fix

## CT / T stat filters
- Added `Both / CT / T` player-stat controls to Match Summary, Tournament Series Match Center, Testing Lab series results, and Player Profiles.
- Side-only views recalculate K/A/D, K/D, ADR, KAST, opening duels, multi-kills, objective stats, and player Rating from only the rounds played on that side.
- Testing Lab side splits make bot-profile comparisons easier without changing competitive Team Rating.
- Match and series MVP awards remain based on the complete match/series, not whichever side filter is currently selected.

## Halftime correction
- Fixed the Source-log edge case that could apply halftime team-switch messages to Round 15 after Round 15 had already ended.
- Round 15 now remains the final first-half round and Round 16 is the second-half pistol.
- Existing saved matches from older builds are corrected at display/stat-calculation time, so historical CT/T splits no longer count Round 15 on the wrong side.
- Team-comparison CT/T round wins use the corrected side assignment as well.

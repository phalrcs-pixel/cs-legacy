# CS Match Tracker v7

This update keeps the existing player rating formula unchanged and expands the new log-tracked statistics into the rest of the app.

## Time-expired round fix
- CT wins caused by the T side running out of time are now mapped back to the correct tracker team.
- Side assignments are remembered across rounds and can be inferred from the opposite team when the log only exposes one side before the round result.
- Pre-round player-side lines are also remembered, so a low-action first round can still be scored correctly.
- Time-expired rounds are labeled `TIME / Time expired` in round history.

## Player profiles
- Weighted career ADR/KAST for fully log-tracked match histories
- Opening K-D, opening success %, and team conversion after an opening kill
- Trade kills, traded deaths, and traded-death percentage
- 1v1 through 1v5 clutch breakdown
- 2K / 3K / 4K / ACE totals
- CT and T K/A/D, ADR, and KAST splits
- Bomb plants and defuses
- Weapon-kill totals
- Per-map performance: Rating, ADR, KAST, K/D, openings, trades, clutches, aces, and win rate
- Last-five-match form summary

## Team profiles
- Team ADR/KAST
- Opening-duel and opening-conversion stats
- Trade and clutch totals
- Pistol record
- Post-plant conversion and retake wins
- CT/T round-win rates and side performance
- Team 4K/ACE totals
- Existing map cards now include advanced map performance
- Head-to-head opponent records

## Existing statistics pages expanded
- Tournament Stats: KAST, opening stats, trades, clutches, 4Ks and aces, plus advanced-impact leaders
- Player Leaderboard: sortable KAST, openings, opening %, trades, clutches and aces
- Team Leaderboard: sortable KAST, opening %, trades, clutches, pistol %, post-plant %, CT %, and T %
- Records: career opening/trade/clutch/ace leaders plus single-match ADR, opening, clutch and ace records
- Series Details: opening, trade, clutch, plant/defuse stats and weighted ADR when all maps are log tracked

## Other fix
- Removed an existing duplicate-loss increment in the Team Leaderboard calculation.

Utility/grenade statistics were intentionally not added.

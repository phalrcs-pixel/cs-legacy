# v19 — Player Depth, Live Broadcast & Smart Highlights

v19 builds on the latest v18 storage-quota-safe release supplied by the user. It does not replace the tournament system or desktop parser.

## Player profiles
- Adds round-impact metrics: kills/round, assists/round, deaths/round, 3K+ rounds, multi-kill round rate, and clutch success.
- Adds career player-v-player matchup tables derived from real log kill feeds.
- Matchups show direct K-D, duel win rate, opening-duel record, headshot kills, trade kills, and most successful weapon.
- Recent form expands from 5 to 10 matches.
- Works on both Admin and the public read-only player pages because both reuse the same profile component.

## Live Match page
- Adds a broadcast-style round-state panel with live alive counts, CT/T side labels, bomb state, opening duel, and each team's current frag leader.
- Adds an event timeline combining kills, bomb plants/defuses/explosions, and round results.
- Adds automatically detected match highlights.
- Adds a live key-duels panel showing the most active player-v-player matchups.

## Public spectator page
- Adds the same live round-state information in a read-only broadcast layout.
- Adds event timeline, automatic highlights, and key duels.
- Keeps existing SSE + polling recovery behavior.
- Adds responsive rules for phone layouts.

## Automatic highlights
Highlights are derived from the existing parsed match data, so no additional CS:GO configuration is required.
- Aces
- 4K / 3K rounds in match analysis
- Clutches, including clutch size
- Large comebacks (5+ round deficit)

Completed Match Summary now has an Automatic Highlights section. Clicking a round-based highlight opens that round in Round History.

## News Feed
The News Feed now uses more of the modern stat engine:
- Standard completed-match result stories
- Ace stories
- Large clutch stories
- 4K stories
- Comeback stories
- Richer MVP descriptions with rating, kills, and ADR
- Existing milestones, upsets, streaks, tournament champions, tournament MVPs, and All-Star stories remain intact

## Compatibility
- No database migration.
- No new Railway environment variables.
- No Desktop Companion rebuild required.
- v17.2 correctness regressions and v18 tournament regressions remain passing.

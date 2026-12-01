# v17.2 — data correctness + iPhone Match History fix

v17.2 is a hosted app/frontend correctness release. Desktop Companion 1.0.4 remains compatible and does not need to be reinstalled.

## Elo correctness

- Tournament BO3 Elo is now applied once when the series is decided instead of independently for every map.
- A 2-1 series winner always receives the winner-side Elo result and the series loser receives the loser-side result.
- Map W/L records remain map-based so existing team record displays do not change.
- Standalone matches keep the existing round-margin Elo multiplier.
- Match chronology uses `completedAt`, so importing an older match no longer causes Elo to be replayed as though the import happened today.
- New completed matches now record their pre-match Elo from the canonical calculated leaderboard instead of falling back to the team database's default 5000.

## Home / Player Rankings consistency

- Public Home and Player Rankings now share one career aggregation engine.
- Player identity for career statistics is normalized by player name, preventing an imported match with a foreign `masterPlayerId` from splitting one player into two Home-page entries.
- The same canonical identity is also used for tournament awards, tournament statistics, and News Feed career milestones.
- Public Home latest results and match-result news are sorted by actual completion time rather than import insertion order.

Regression target: an imported NEO map plus three existing NEO maps must show one NEO career row with 4 matches on both Home and Player Rankings.

## iPhone Match History

- Match History cards no longer exceed the phone viewport.
- Filters become a one-column touch layout.
- Match titles and long tournament/team names wrap instead of forcing horizontal page overflow.
- The scoreboard becomes two stacked team rows on narrow phones.
- Metadata and action buttons stack vertically.
- Form controls use a mobile-safe 16px font size to avoid unwanted iPhone zoom.

## Regression test

Run:

```bash
npm run test:v17.2
```

The test covers imported-player aggregation, imported-match chronology, and the BO3 Elo winner/loser direction regression.

# V24.5 — Match Flow and Player WPA

## Clearer match-flow chart

- Momentum and Win Probability now share one chart with a two-button toggle.
- Win Probability uses one line for Team 1 instead of two mirrored lines.
- The chart labels the 50% even line and explains which team is favored above and below it.
- The biggest swing is marked directly on the probability line.

## Player Win Probability Added

- Player tables now include signed WPA totals.
- Each round’s team probability change is divided among recorded actions by the winning team.
- The losing team receives the matching negative WPA, weighted by recorded deaths and opening deaths.
- Openings, trades, assists, clutches, bomb plants, and defuses affect attribution weights.
- Round cards show the leading positive contributor; the round inspector shows the top contributors.
- Player contributions balance to zero within every round, preventing probability from being invented.

WPA is an attribution estimate from available logs. It does not claim that every action caused the exact percentage assigned to it.

## Tournament Match Center repairs

- Completed BO1 player stats can recover through their stable tournament series ID when the game array is stale.
- A narrow teams-and-map fallback handles older BO1 records without stable IDs.
- Match Center ADR is consistently formatted to one decimal place.

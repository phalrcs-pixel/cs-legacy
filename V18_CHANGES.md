# v18 — Tournament Overhaul

v18 expands the existing tournament system instead of adding a second tournament feature.

## New tournament sizes
- 4 teams
- 8 teams
- 16 teams
- 32 teams

## Tournament formats
- Single elimination
- Double elimination with winners bracket, losers bracket, losers final, and grand final
- Round-robin groups feeding a single-elimination playoff bracket

## Tournament customization
- Elo seeding
- Manual seeding with reorder controls
- Random draw
- BO1 / BO3 / BO5 stage settings
- Independent early-round, quarterfinal, semifinal, losers-bracket, final, and grand-final series lengths
- Group size and number of teams advancing from each group

## Group stages
- Round-robin schedule generation
- Live standings
- Series W/L
- Map differential
- Round differential
- Head-to-head tiebreak
- Automatic playoff qualification and bracket population

## Double elimination
The v18 double-elimination format has a winners bracket, losers bracket, and a single grand final. There is no bracket reset. This matches the no-reset format commonly used by esports events.

## Elo
v18 tournament maps store a stable series match ID and the selected best-of value. Elo continues to update once per completed series, including BO1, BO3, and BO5 tournament series.

## Mobile
- Tournament setup collapses to one column on phones
- Group tabs, bracket tabs, and round tabs are horizontally swipeable
- Group standings scroll inside their own card
- Large 16/32-team brackets use one-round-at-a-time navigation rather than forcing the full bracket onto the phone screen
- Tournament series cards wrap long team names

## Backwards compatibility
Pre-v18 tournaments continue to render and use the legacy advancement fallback when resumed.

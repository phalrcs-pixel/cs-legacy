# v20 — Team Rating 2.0

v20 rebuilds the team rating system around the app's real 0–10,000 scale. Player rating/stat formulas are unchanged.

## Rating scale

- Starting rating: 5,000
- Minimum: 0
- Maximum: 10,000
- Expectation spread: 1,600 instead of 400
- A 6,000 team versus a 5,000 team is about an 80.8% favorite rather than being treated as nearly unbeatable.

Every time ratings are displayed, the app replays Match History chronologically through the v20 formula. Existing match/tournament/stat records do not need a database migration.

## Dynamic K factor

A shared K factor keeps every result zero-sum while allowing new teams to establish strength quickly.

- First 5 rating events: K 600
- Events 6–15: K 450
- Event 16+: K 300

A tournament BO1/BO3/BO5 counts as one rating event when the series is decided. The existing map-based W/L records remain map-based.

## Tournament stage bonuses

Tournament rounds carry progressively larger rating stakes:

- Group Stage: 1.00x
- Early Playoff / Round of 16: 1.05x
- Quarterfinal: 1.10x
- Semifinal: 1.20x
- Winners Final / Losers Final: 1.25x
- Championship Final / Grand Final: 1.50x

The championship multiplier is zero-sum. A champion gains materially more rating than it would for an otherwise identical ordinary series, and the runner-up loses the same additional amount. This avoids permanent rating inflation.

## Win-quality bonus

Result quality also matters, without using player performance:

- Standalone maps can receive up to a 1.25x quality multiplier from round margin.
- Tournament series use series score plus aggregate round differential.
- A sweep is worth more than a close 2–1 or 3–2 series.
- A decisive sweep is worth more than a narrow sweep.
- Upset value still comes naturally from the expected-win calculation; it is not double-counted as a separate artificial bonus.

## Team Profile and leaderboard

Team Leaderboard now shows the v20 scale, championship multiplier, rating tier, rating events, and titles.

Team Profile now shows:

- Current rating
- Rating tier
- Provisional status
- Peak rating
- Lowest rating
- Rating events
- Tournament titles recognized by the rating engine
- Five most recent rating changes
- Championship multiplier labels on title-winning finals

## Rating bands

- 9,000+: All-Time
- 8,000–8,999: Legendary
- 7,000–7,999: Championship
- 6,000–6,999: Elite
- 5,250–5,999: Strong
- 4,750–5,249: Average
- 4,000–4,749: Below Average
- 3,000–3,999: Underdog
- 1,500–2,999: Struggling
- Below 1,500: Historic Low

The 0 and 10,000 limits remain theoretical extremes rather than targets teams are expected to reach quickly.

## Regression result

A deterministic 16-team, 55-map synthetic league that previously would have stayed heavily compressed now produces a 2,816-point range (3,521 to 6,337) before adding any championship-final effects.

The v20 regression also verifies:

- 1,000 rating points corresponds to about an 80.8% favorite
- BO series still update exactly once
- Championship final wins move more than equivalent early-playoff wins
- Rating changes remain zero-sum
- K factor transitions 600 → 450 → 300
- Existing v17.2 through v19.8 regressions still pass

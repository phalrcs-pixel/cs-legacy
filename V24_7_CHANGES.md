# V24.7

## Round Swing

- Replaces cumulative map WPA in player tables with average round-win probability impact per round.
- Recalculates probability through ordered kills using alive counts, map-side context, assists, trades, and the recorded round result.
- Keeps the model zero-sum and distributes the remaining round value between the winning and losing lineups.
- CT and T player splits calculate Round Swing from only the rounds played on that side.
- Match and series tables use the clearer Round Swing label.

This is an HLTV-style approximation based on the server-log data available to the tracker. It does not claim to reproduce HLTV's private model or economy dataset.

## Match Center speed

- Each map's Round Swing analysis is cached and reused across every player.
- Aggregated player totals and expanded map rows are calculated once per render instead of repeatedly during sorting and display.
- Opening a BO3/BO5 and expanding player details no longer repeats the expensive probability model for every player row.

## V24.7.1 data-integrity fix

- An unplayed series can no longer attach an older match merely because another tournament reused the same bracket-slot ID.
- Stable series recovery now requires completed game evidence and matching teams.
- Historical series carry their tournament ID, and BO1 fallback requires an exact completed-match ID.
- New 0-0 series correctly show zero maps, no MVP, and no player statistics.

## V24.7.2 series recovery fix

- Completed maps that survived in Match History but lost their series link are reattached when tournament, stage, and both teams agree.
- The repaired map receives its series ID and game number, so BO3/BO5 history groups it with the other maps again.
- The active tournament bracket recomputes the series score, winner, and completion state from the recovered maps.

## V24.7.3 stale tournament-ID recovery

- A deployment-era tournament ID mismatch no longer blocks recovery when the tournament name, exact stage, and both teams agree.
- Match History independently groups an orphaned map into the one uniquely matching series, so the display repairs immediately while bracket state synchronizes.

## V24.7.4 hosted standalone-map repair

- Railway matches archived without tournament metadata can be recovered from the generated tournament, stage, teams, and map label in their match name.
- Hosted startup now notices state repaired during database initialization and writes that repair back instead of incorrectly marking it as already synchronized.

## V24.8 simulation-aware trades

- Trade kills now use a four-second gameplay window instead of five seconds.
- Match Setup stores 1×, 2×, or 3× simulation speed and includes the matching `host_timescale` console command.
- Real-time log windows scale automatically: 4.00 seconds at 1×, 2.00 at 2×, and 1.33 at 3×.

## V24.8.1 history ordering and series-score repair

- Exact duplicate map records are collapsed, and BO3/BO5 history stops counting maps once the series is clinched.
- Active tournament series with duplicated results are sanitized and their score and completion state are recalculated.
- Newest, oldest, closest score, and largest margin now sort the displayed series/match cards rather than the underlying raw map rows.

## V24.8.2 public mobile power rankings

- Removes the admin-only centering transform from V24 pages inside the public portal, preventing the page from shifting left on phones.
- Power Ranking entries become compact full-width mobile cards with rank, team, rating/form, power score, and movement kept inside the viewport.
- Snapshot selection and section spacing now shrink cleanly without clipping.

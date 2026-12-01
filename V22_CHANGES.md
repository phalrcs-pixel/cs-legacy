# V22 — Seasons & Legacy

## New season layer
- Create multiple named seasons without duplicating existing tournaments.
- Assign completed tournaments to a season; active seasons automatically receive newly completed tournaments.
- Season standings with points, titles, series W/L, map W/L, and round differential.
- Season-scoped player leaderboard with Rating, ADR, K/D, KAST, openings, and clutches.
- Season awards race: Player of the Season, Best AWPer, Best Rifler, Best Entry, Best Clutcher.
- All-Season First Team and Second Team.
- Season archive links back to the original tournament bracket.
- Season data is persisted in browser storage, full backups, hosted database extra backup data, and restore flows.

## Tournament legacy fixes
- Tournament History now derives MVP and All-Star Team from saved tournament matches when older/partially archived tournaments are missing award fields.
- Tournament award lookup supports legacy tournament-name matching when tournament IDs are missing.
- Completed tournaments now persist EVPs and recap metadata in addition to MVP and All-Star Team.
- Richer Tournament History cards show EVPs, maps played, highest-rated player, kill leader, and clutch leader.

## Records expansion
- Most career 4K rounds.
- Longest team match win streak.
- Largest single-map victory.

## No duplicate systems
- Season standings and awards are derived from the existing Match History and Tournament History rather than copying those records into a second statistics database.
- Tournament membership is de-duplicated by tournament ID.

## V22.2 — Season Award Model
- Season award qualification now requires at least 50% of the season map leader's maps, with a 5-map minimum.
- Role awards use a 60% performance / 20% volume-consistency / 20% tournament-resume score.
- Best Rifler evaluates rating, ADR, KAST, rifle kills per round, and K/D.
- Best AWPer evaluates rating, ADR, KAST, AWP kills per round, and K/D.
- Best Entry evaluates opening differential, opening success, opening kills per round, and rating.
- Best Clutcher evaluates clutch wins per map, clutch success, weighted clutch difficulty, and rating.
- Player of the Season and All-Season teams use Season Score: 70% performance / 15% longevity / 15% tournament resume.
- Tournament resume credits Tournament MVPs, All-Star selections, EVPs, and championships.
- All-Season First/Second Team requires at least one AWPer when available and permits up to two AWPers.

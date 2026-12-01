# Tournament awards — v26.12.5 / policy v3

Participation: at least max(min(4, largest sample), ceil(40% of largest sample)) maps.
Playoff participation is required when the event has playoff maps. There is no
minimum rating for MVPs, EVPs, or All-Stars.

MVP: compare qualified finalists using 75% overall + 25% playoff rating.
The best champion wins a close race. A losing finalist must lead by more than
0.05 on that weighted performance to win MVP. Exactly 0.05 favors the champion.
Placement bonuses are not added to the MVP comparison.

EVPs and All-Stars: rank eligible players by 75% overall + 25% playoff rating,
plus 0.03 champion / 0.02 finalist / 0.01 semifinal bonus. All-Stars select up to
five. EVPs exclude the MVP and select up to 1 / 2 / 4 / 6 for events with
4 / 8 / 16 / 32+ teams. Intermediate sizes use the next bracket. Slots stay empty
when too few players meet participation requirements. There is no extra rating
or performance-gap cutoff, so enough eligible players will fill the cap.

These are custom tracker rules, not an official HLTV formula.

Bracket game links include legacy maps missing event tags without changing raw
match records. Explicit foreign tournament IDs never qualify by name or link.
Round of 16 counts as playoffs; group Winners Matches do not.

Startup creates a backup before migration. Original awards remain in
previousAwards; subsequent policy snapshots are preserved in awardHistory.
Completed seasons and their frozen snapshots are immutable. Their tournament
awards are taken from the frozen snapshot, including intentionally empty or absent
award lists. Forced recalculations cannot bypass this lock. Reopening a season
explicitly allows its tournament awards to be recalculated again.

Version 26.12.5 restores Season 1 exactly from the pre-migration export (snapshot,
standings, stats, honors, completion metadata) and its four tournaments' original
archived awards. Season 2 keeps policy v3. Restoration reads a checksum-verified snapshot from server backups; no backup
contents are committed to source. Raw matches and current rosters are not restored or rewritten.

## Changes from policy v2

| Tournament | MVP | EVPs after update |
| --- | --- | --- |
| CS Legacy Global Challenge | Ethan_2019 | nilo_2026, Brehze_2019, jks, f0rest, insani, frozen_2026 |
| CS Legacy Masters | device | m0NESY, electronic, sh1ro, donk, rain_2022, boltz_2017 |
| CS Legacy Open | rain_2022 | dupreeh, xertioN, s1mple, Jimpphat, EliGE_2026, b1t |
| Challengers Summit Season 1 | molodoy | Xizt, GeT_RiGhT, Calyx, Maka |
| MLT | device | s1mple, sh1ro, pashaBiceps, TaZ |
| PLG | TaZ | biguzera, Twistzz |
| SCC | stavn | Hobbit |
| CS Legacy Breakthrough | m0NESY | sh1ro, donk, biguzera, Senzu_2026 |
| Legacy Heritage Cup | coldzera | pashaBiceps, byali, Snax, kennyS |

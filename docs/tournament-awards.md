# Tournament award policy (v26.12.3)

EVPs and All-Stars require playoff participation when the event has playoffs,
a 1.15 overall rating, and at least max(min(4, largest sample), ceil(40% of largest sample)) maps.
There are up to four EVPs and five All-Stars; no unqualified filler selections.
The MVP is excluded from EVPs but may also be an All-Star.

Rank candidates by 75% overall + 25% playoff rating, plus a placement bonus:
0.03 champion, 0.02 finalist, 0.01 semifinalist. MVP candidates are qualified
finalists, without the 1.15 floor. This is a custom tracker policy, not an official real-world award formula.
If final-team evidence is unavailable, the champion is the fallback candidate team.
An event with no available match evidence retains its existing archived awards.

Stage classification uses explicit group/bracket metadata. Legacy bracket game IDs
include maps lacking tournament tags, without rewriting those maps or accepting
maps explicitly tagged for another event. Round of 16 is a playoff stage; a group
Winners Match is not. Rating leaderboards remain independent of award eligibility.

Startup backs up the original database, preserves each event's previousAwards,
recalculates completed events once, and refreshes completed-season awards and
snapshots. Closed seasons stay closed. Future event finalization saves the same
policy. Editing archived match history through incremental sync recalculates awards.
An empty eligible award list never falls back to old recipients.

## Initial nine-event migration preview

| Event | Previous MVP | Recalculated MVP | New EVPs |
| --- | --- | --- | --- |
| CS Legacy Global Challenge | sergej (15 maps, 1.19) | Ethan_2019 (14 maps, 1.36) | nilo_2026 (8 maps, 1.32), Brehze_2019 (14 maps, 1.30), jks (7 maps, 1.30), f0rest (10 maps, 1.25) |
| CS Legacy Masters | device (15 maps, 1.24) | device (15 maps, 1.24) | m0NESY (8 maps, 1.41), electronic (12 maps, 1.35), sh1ro (10 maps, 1.29), donk (10 maps, 1.30) |
| CS Legacy Open | rain_2022 (14 maps, 1.27) | rain_2022 (14 maps, 1.27) | dupreeh (9 maps, 1.30), xertioN (6 maps, 1.31), s1mple (11 maps, 1.23), Jimpphat (6 maps, 1.23) |
| Challengers Summit Season 1 | molodoy (12 maps, 1.18) | molodoy (12 maps, 1.18) | Xizt (6 maps, 1.23), GeT_RiGhT (6 maps, 1.25), Calyx (6 maps, 1.21), Maka (8 maps, 1.19) |
| MLT | device (14 maps, 1.34) | device (14 maps, 1.30) | s1mple (14 maps, 1.25), sh1ro (12 maps, 1.25), pashaBiceps (8 maps, 1.25), TaZ (8 maps, 1.20) |
| PLG | TaZ (8 maps, 1.23) | Twistzz (6 maps, 1.21) | biguzera (5 maps, 1.23), TaZ (8 maps, 1.19), saffee (5 maps, 1.20), Snax (8 maps, 1.17) |
| SCC | stavn (4 maps, 1.28) | Hobbit (4 maps, 1.23) | Dosia (4 maps, 1.23), AdreN (4 maps, 1.21), stavn (4 maps, 1.19), sjuush (4 maps, 1.16) |
| CS Legacy Breakthrough | sh1ro (10 maps, 1.34) | m0NESY (11 maps, 1.50) | sh1ro (10 maps, 1.34), donk (10 maps, 1.27), biguzera (7 maps, 1.32), Senzu_2026 (8 maps, 1.25) |
| Legacy Heritage Cup | coldzera (12 maps, 1.42) | coldzera (12 maps, 1.42) | pashaBiceps (8 maps, 1.28), byali (8 maps, 1.28), Snax (8 maps, 1.26), kennyS (6 maps, 1.28) |

# v22.13 — Small Tournament Presets, Most Improved, and Console Setup

## Tournament presets

- **8-Team C-Tier Open Cup**: single elimination, Elo seeding, 7 total series.
- **16-Team B-Tier Challenger**: four GSL groups, two qualifiers per group, and an eight-team single-elimination playoff, for 27 total series.
- The existing larger presets remain available when a longer event makes sense.

## Most Improved award

- Compares a player in the selected season with the immediately previous completed season.
- Players must meet the normal map threshold in both seasons and must improve their overall rating.
- Improvement Score is 60% rating gain, 20% ADR gain, 10% K/D gain, and 10% KAST gain.
- The award and its race are frozen when the season is completed.
- Most Improved is included in both player and team Season Honors.
- Separate era identities remain separate, so one version of a player cannot borrow another version's baseline.

## Start Match console command

- Start Match now builds one copy-ready CS console line from the selected rosters.
- It runs `mp_autoteambalance 0`, `mp_limitteams 0`, `mp_defuser_allocation 2`, and `bot_allow_grenades 0` before adding either lineup.
- It intentionally does not run `bot_kick`.
- Every saved internal profile name is added with `bot_add_ct` or `bot_add_t`.
- Tournament starting sides are used automatically when available, and a **Swap sides** button handles manual matches or side changes.

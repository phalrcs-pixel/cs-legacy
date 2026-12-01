# v21.5 — Veto Starting-Side Selection

## Starting-side rules

- On a picked map, the team that did **not** pick the map receives the starting-side choice.
- The side chooser can select whether it starts **CT** or **T** in Preview / Veto.
- Side selection opens only when that map is the next map to play.
- On the final decider (Map 3 in a BO3, Map 5 in a BO5), neither team owns the map. Preview / Veto uses one **50/50 coin flip** to assign the CT start.
- A decider coin-flip result is locked and cannot be rerolled.

## Historical recommendation

Preview / Veto calculates how often teams in saved Match History won after starting CT:

- Uses map-specific history when at least 5 completed matches on that map have usable Round 1 side data.
- Otherwise falls back to the overall CT-start win rate.
- Shows the sample size and recommends CT or T to the side chooser.
- This is informational only and does not modify bot behavior or simulation logic.

## Match setup safety

- Tournament maps with a saved veto cannot start until the next map has a starting-side assignment.
- New Match shows a CT/T setup card so the user knows which team to place on each CS side.
- Live Match repeats the side plan.
- Once Round 1 side data appears in the CS log, Live Match confirms whether the actual CT team matches the veto plan and warns on a mismatch.
- The planned side assignment is stored inside the tournament match for backup/history durability.

## Existing behavior preserved

- v21.4 CT/T player-stat filters remain unchanged.
- v21.4 Round 16 halftime/pistol fix remains unchanged.
- No bot AI, site distribution, rotation, retake, economy, defuse-kit, aiming, or combat behavior is changed by v21.5.

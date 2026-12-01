# v22.12 — Advanced Tournaments and BO1 Rating Balance

## Tournament builder

- Tournament sizes now support 4, 8, 16, 32, or 64 teams.
- Added presets for a 64-team Season Opening Major, 32-team championship, 16-team classic major, and 32-team knockout cup.
- Added rating-pot seeding for balanced groups.
- Group events can use round robin or four-team GSL double-elimination groups.
- GSL opening, winners, elimination, and decider matches can each use a separate BO1, BO3, or BO5 setting.
- Group qualifiers can advance into single- or double-elimination playoffs.
- The setup preview shows the group path, playoff size, and total number of series before creation.
- The team picker now includes fill/select-all and clear controls for large fields.

## Team rating balance

- BO1 and standalone single-map results now receive 50% team-rating weight.
- BO3, BO5, and BO7 series remain at full team-rating weight.
- Stage importance and result quality still apply, so a BO1 upset matters without producing the same movement as a full series win.
- Team ratings are derived from Match History, so existing ratings automatically recalculate using the balanced BO1 weight.

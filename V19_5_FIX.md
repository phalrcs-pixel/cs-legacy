# v19.5 - Tournament Resume Rollback Hotfix

This hotfix repairs the case where a completed tournament map was accidentally resumed and ended again, causing the same map to count twice in a BO3.

For the current Vitality vs ENCE case, the backend detects the duplicate resumed Map 1, restores the series from 2-0 to 1-0, attaches the full-stat completed match to the original Map 1 record, removes the duplicate Match History alias, and clears any unplayed downstream bracket advancement caused by the false 2-0.

The repair is generic and only runs when there is a strong duplicate signal: the later tournament game or its saved completed match still identifies itself as an earlier map number. It will not collapse a normal Map 2 simply because the teams, map, or score are similar.

Future protection:
- completed matches are removed from `savedCounterStrikeMatch` immediately;
- the Summary page is no longer written back as a resumable match;
- Resume Match refuses to reopen a tournament map that is already recorded in the bracket;
- repaired duplicate resumes clear the stale current-match and active-tournament-match singletons.

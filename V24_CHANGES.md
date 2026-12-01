# v24 — Competitive Operations

v24 adds four connected systems without changing the established player rating, team rating, season, or tournament-history data.

## Bot Profile Center

- Import any `.db` bot profile and validate it against the active website roster.
- The included era-calibrated 64-team profile can be loaded with one button.
- Detect missing, extra, and duplicate internal bot names.
- Compare players against the average of their exact bot tier and weapon role (AWPer or Rifler).
- Apply a continuous opponent-strength adjustment before comparing performance.
- Mark samples under 10 maps as insufficient.
- Performance labels are review recommendations only. The website never changes the bot profile automatically.

Thresholds against the tier-and-role average:

- Strongly overperforming: +0.15 or higher
- Overperforming: +0.07 to +0.14
- Performing as expected: within 0.06
- Underperforming: -0.07 to -0.14
- Strongly underperforming: -0.15 or lower

## Manual Tournament Draw

- Select **Manual Group Draw** when creating a Groups + Playoffs event.
- Drag a team onto another team to swap their group slots.
- Arrow controls provide the same function without drag-and-drop.
- In a GSL group, slot 1 opens against slot 4 and slot 2 opens against slot 3.

## Strength of Schedule

- Opponent difficulty is shown as a continuous average rating rather than S/A/B/C buckets.
- Team tables show schedule rank, expected record, actual record, performance versus expectation, and strongest opponent.
- Player tables add an opponent-adjusted rating alongside the unchanged normal Rating.

## Power Rankings

- Power Score is 60% team rating, 25% last-10-map form, and 15% opponent average.
- A permanent ranking snapshot is created when each tournament reaches Completed status.
- Movement compares each team with the previous completed-tournament snapshot.
- The first appearance is marked NEW; later movement is shown with up/down positions.
- Power Rankings and schedule statistics are available in both Admin and the public site.

## Data Safety

- Bot Profile Center state and Power Ranking snapshots are included in full backups and backend synchronization.
- Public data exposes frozen Power Ranking snapshots but not the imported bot profile file.
- Existing v22 backups remain valid; missing v24 fields receive safe defaults.

## Verification

Run:

```bash
npm run test:v24
npm run build
```

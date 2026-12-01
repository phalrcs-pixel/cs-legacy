# V22.9.1 — Rating Spread + Skill Detail Cleanup

- Increased team-rating movement by 50% at every experience tier so established results separate strong and weak teams more clearly on the 0–100 scale.
  - Provisional K: 9.0
  - Developing K: 6.75
  - Established K: 4.5
- Kept 50 as the neutral starting point and 0/100 as theoretical bounds.
- Player skill dropdowns now render every tracked metric as a compact row with its raw value, a normalized 0–100 meter, and the metric subscore.
- Skill categories with no tracked category activity now score 0 instead of being pulled toward the neutral sample-size baseline.
  - Example: a player with 0 AWP kills now has AWPing 0/100.
- The no-data rule also applies to openings, clutching, and trading when there is no tracked activity for that category.

# V24.2 — Lineup Edge

Match Intelligence now includes a confidence-weighted **Lineup Edge** based on the five selected players' calibrated strength tiers.

- The user-facing prediction calls this signal **Lineup Edge**; it never labels it as a bot profile.
- The edge has a maximum 25% influence when the current lineup has no saved maps.
- Its influence decreases linearly as results accumulate and reaches 0% after 20 current-lineup maps.
- Existing overall rating, map rating, recent form, and live-series score remain in the prediction.
- Roles do not receive an arbitrary bonus; lineup strength is based on tier composition only.
- Public Match Center data receives only sanitized player name, tier, and role fields—not the imported source file or raw profile settings.
- The old 10,000-scale “stronger rating” explanation threshold was updated for the current 0–100 rating scale.

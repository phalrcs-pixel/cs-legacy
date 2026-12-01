# v18 upgrade

v18 is a hosted website/tournament-engine update. Desktop Companion 1.0.4 does not need to be rebuilt or reinstalled.

1. Extract the v18 zip.
2. Open a terminal in the `cs-match-tracker` folder.
3. Link the existing Railway project/service:

   `railway link`

4. Deploy:

   `railway up`

Keep the existing Railway volume and environment variables. Do not create a new database volume and do not regenerate the sync token.

## Regression checks
Run:

`npm run test:v17.2`

`npm run test:v18`

The v18 suite checks 32-team single elimination, double-elimination routing, groups-to-playoffs routing, BO5 finals, and series-based Elo.

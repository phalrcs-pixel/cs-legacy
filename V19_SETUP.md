# v19 Upgrade

v19 is a hosted website/stat-analysis update. Desktop Companion 1.0.4 can remain installed.

1. Extract the v19 archive.
2. Open a terminal in the `cs-match-tracker` folder.
3. Link the existing Railway project if needed:

   `railway link`

4. Deploy to the existing service:

   `railway up`

Do not create a new volume and do not replace the existing sync/admin secrets.

## Suggested checks
- Public Player Profile: verify Head to Head and Round Impact sections.
- Admin Live Match: verify the Round State and Event Timeline update after kills.
- Public spectator link: verify alive count, timeline, key duels, and highlights on phone.
- Completed Match Summary: verify Automatic Highlights appears for a 3K+, clutch, ace, or comeback.
- News Feed: verify new result and performance stories appear for newly completed matches.

## Regression test

`npm run test:v19`

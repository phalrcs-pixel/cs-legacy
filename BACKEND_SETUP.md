# Backend / Database Setup (v10)

v10 adds the first persistent backend layer. The existing browser/localStorage tracker still works, so the migration is intentionally reversible.

## Recommended development command

```bash
npm install
npm run dev:full
```

`dev:full` starts three local processes:

- React/Vite website: `http://localhost:5173`
- CS:GO companion: `http://127.0.0.1:4177`
- Tracker backend API: `http://127.0.0.1:4180/api/v1`

The backend creates its SQLite database at:

```text
data/cs-match-tracker.sqlite
```

The database file is ignored by Git.

## First migration

1. Start `npm run dev:full`.
2. Open the tracker and go to **Data Center**.
3. Confirm **Backend Database** says **Connected**.
4. Click **Browser → Database**.
5. Confirm the migration.

This copies the current match history, players, teams, tournaments, current saved match, and other backup data into SQLite.

## Restoring into the browser

Use **Database → Browser** in Data Center. This intentionally asks for confirmation because it replaces the data currently stored in that browser.

## Existing local-only mode

`npm run dev` still works without the backend. Nothing in v10 forces you to use the database yet.

## Node requirement

The backend uses Node's built-in SQLite module and therefore expects a recent Node 22+ release. If `npm run backend` reports that SQLite is unavailable, update Node before using the backend. The local-only tracker can still run independently.

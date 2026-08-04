const csMaps = [
  "Ancient",
  "Anubis",
  "Cache",
  "Cobblestone",
  "Dust II",
  "Inferno",
  "Mirage",
  "Nuke",
  "Overpass",
  "Train",
  "Vertigo",
];

function NewMatchPage({
  match,
  setMatch,
  setPage,
  updatePlayerName,
  updateTeamName,
  teamDatabase,
  loadTeamIntoMatch,
}) {
return (
  <section className="new-match-page">
    <div className="new-match-top-bar">
      <button
        type="button"
        className="new-match-back"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>
    </div>

    <header className="new-match-hero">
      <span className="new-match-label">
        CS LEGACY
      </span>

      <h1>New Match</h1>

      <p>
        Set up the teams, map, and roster
        before starting the match.
      </p>
    </header>

    <section className="new-match-section">
      <div className="new-match-section-heading">
        <span>MATCH SETUP</span>
        <h2>Match Details</h2>
      </div>

      <div className="new-match-details-card">
        <label className="new-match-field">
          <span>Match Name</span>

          <input
            type="text"
            placeholder="NAVI vs Vitality"
            value={match.matchName}
            onChange={(event) =>
              setMatch({
                ...match,
                matchName:
                  event.target.value,
              })
            }
          />
        </label>

        <label className="new-match-field">
          <span>Map</span>

          <select
            value={match.map}
            onChange={(event) =>
              setMatch({
                ...match,
                map:
                  event.target.value,
              })
            }
          >
            <option value="">
              Select a map
            </option>

            {csMaps.map((mapName) => (
              <option
                key={mapName}
                value={mapName}
              >
                {mapName}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>

    <section className="new-match-section">
      <div className="new-match-section-heading">
        <span>TEAM 1</span>
        <h2>
          {match.teams[0].name ||
            "Team 1"}
        </h2>
      </div>

      <div className="new-match-team-card">
        <label className="new-match-field">
          <span>Load Saved Team</span>

          <select
            value={
              match.teams[0]
                .databaseTeamId || ""
            }
            onChange={(event) => {
              if (
                event.target.value
              ) {
                loadTeamIntoMatch(
                  0,
                  event.target.value
                );
              }
            }}
          >
            <option value="">
              Select saved team
            </option>

            {teamDatabase.map(
              (team) => (
                <option
                  key={team.id}
                  value={team.id}
                >
                  {team.name}
                </option>
              )
            )}
          </select>
        </label>

        <div className="new-match-divider">
          <span>OR EDIT MANUALLY</span>
        </div>

        <label className="new-match-field">
          <span>Team Name</span>

          <input
            type="text"
            value={
              match.teams[0].name
            }
            onChange={(event) =>
              updateTeamName(
                0,
                event.target.value
              )
            }
          />
        </label>

        <div className="new-match-roster">
          <span className="new-match-roster-label">
            ROSTER
          </span>

          {match.players
            .filter(
              (player) =>
                player.teamId ===
                "team-1"
            )
            .map(
              (player, index) => (
                <label
                  className="new-match-player-row"
                  key={player.id}
                >
                  <span>
                    {index + 1}
                  </span>

                  <input
                    type="text"
                    value={
                      player.name
                    }
                    placeholder={`Player ${
                      index + 1
                    }`}
                    onChange={(
                      event
                    ) =>
                      updatePlayerName(
                        player.id,
                        event.target
                          .value
                      )
                    }
                  />
                </label>
              )
            )}
        </div>
      </div>
    </section>

    <div className="new-match-vs-divider">
      <span>VS</span>
    </div>

    <section className="new-match-section">
      <div className="new-match-section-heading">
        <span>TEAM 2</span>
        <h2>
          {match.teams[1].name ||
            "Team 2"}
        </h2>
      </div>

      <div className="new-match-team-card">
        <label className="new-match-field">
          <span>Load Saved Team</span>

          <select
            value={
              match.teams[1]
                .databaseTeamId || ""
            }
            onChange={(event) => {
              if (
                event.target.value
              ) {
                loadTeamIntoMatch(
                  1,
                  event.target.value
                );
              }
            }}
          >
            <option value="">
              Select saved team
            </option>

            {teamDatabase.map(
              (team) => (
                <option
                  key={team.id}
                  value={team.id}
                >
                  {team.name}
                </option>
              )
            )}
          </select>
        </label>

        <div className="new-match-divider">
          <span>OR EDIT MANUALLY</span>
        </div>

        <label className="new-match-field">
          <span>Team Name</span>

          <input
            type="text"
            value={
              match.teams[1].name
            }
            onChange={(event) =>
              updateTeamName(
                1,
                event.target.value
              )
            }
          />
        </label>

        <div className="new-match-roster">
          <span className="new-match-roster-label">
            ROSTER
          </span>

          {match.players
            .filter(
              (player) =>
                player.teamId ===
                "team-2"
            )
            .map(
              (player, index) => (
                <label
                  className="new-match-player-row"
                  key={player.id}
                >
                  <span>
                    {index + 1}
                  </span>

                  <input
                    type="text"
                    value={
                      player.name
                    }
                    placeholder={`Player ${
                      index + 1
                    }`}
                    onChange={(
                      event
                    ) =>
                      updatePlayerName(
                        player.id,
                        event.target
                          .value
                      )
                    }
                  />
                </label>
              )
            )}
        </div>
      </div>
    </section>

    <button
      type="button"
      className="new-match-start"
      onClick={() =>
        setPage("live-match")
      }
      disabled={!match.map}
    >
      <span>Start Match</span>
      <span>›</span>
    </button>

    {!match.map && (
      <p className="new-match-start-hint">
        Select a map before starting.
      </p>
    )}
  </section>
);
}

export default NewMatchPage;
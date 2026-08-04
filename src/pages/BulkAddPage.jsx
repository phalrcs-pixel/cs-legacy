import { useState } from "react";

function BulkAddPage({
  teamDatabase,
  setTeamDatabase,
  playerDatabase,
  setPlayerDatabase,
  setPage,
}) {
  const [bulkInput, setBulkInput] =
    useState("");

  const [message, setMessage] =
    useState("");

  function handleBulkAdd() {
    const lines = bulkInput
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");

    const updatedTeams =
      structuredClone(teamDatabase);

    const updatedPlayers =
      structuredClone(playerDatabase);

    let teamsAdded = 0;
    let playersAdded = 0;

    lines.forEach((line) => {
      const colonIndex =
        line.indexOf(":");

      if (colonIndex === -1) {
        return;
      }

      const teamName = line
        .slice(0, colonIndex)
        .trim();

      const playerNames = line
        .slice(colonIndex + 1)
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "");

      if (!teamName) {
        return;
      }

      let team = updatedTeams.find(
        (savedTeam) =>
          savedTeam.name.toLowerCase() ===
          teamName.toLowerCase()
      );

      if (!team) {
        team = {
          id: crypto.randomUUID(),
          name: teamName,
        };

        updatedTeams.push(team);
        teamsAdded += 1;
      }

      playerNames.forEach(
        (playerName) => {
          let player =
            updatedPlayers.find(
              (savedPlayer) =>
                savedPlayer.name.toLowerCase() ===
                playerName.toLowerCase()
            );

          if (!player) {
            player = {
              id: crypto.randomUUID(),
              name: playerName,
              teamId: team.id,
            };

            updatedPlayers.push(player);
            playersAdded += 1;
          } else {
            player.teamId = team.id;
          }
        }
      );
    });

    setTeamDatabase(updatedTeams);
    setPlayerDatabase(updatedPlayers);

    setMessage(
      `Added ${teamsAdded} teams and ${playersAdded} players.`
    );

    setBulkInput("");
  }

return (
  <section className="bulk-add-page">
    <div className="bulk-add-top-bar">
      <button
        type="button"
        className="bulk-add-back"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>
    </div>

    <header className="bulk-add-hero">
      <span className="bulk-add-page-label">
        CS LEGACY
      </span>

      <h1>Bulk Add</h1>

      <p>
        Quickly add teams and rosters to your
        saved database.
      </p>
    </header>

    <section className="bulk-add-section">
      <div className="bulk-add-section-heading">
        <span>FORMAT</span>
        <h2>How It Works</h2>
      </div>

      <div className="bulk-add-format-card">
        <span>
          Enter one team per line:
        </span>

        <code>
          Team Name: player1, player2, player3
        </code>
      </div>
    </section>

    <section className="bulk-add-section">
      <div className="bulk-add-section-heading">
        <span>IMPORT</span>
        <h2>Teams & Players</h2>
      </div>

      <div className="bulk-add-editor-card">
        <div className="bulk-add-editor-top">
          <span>
            Paste your team list
          </span>

          {bulkInput.trim() && (
            <button
              type="button"
              className="bulk-add-clear-input"
              onClick={() =>
                setBulkInput("")
              }
            >
              Clear
            </button>
          )}
        </div>

        <textarea
          className="bulk-add-textarea"
          value={bulkInput}
          onChange={(event) =>
            setBulkInput(
              event.target.value
            )
          }
          placeholder={`Team Liquid: nitr0, EliGE, Twistzz, NAF, Stewie2K
Astralis: device, dupreeh, Xyp9x, gla1ve, Magisk`}
        />

        <div className="bulk-add-example">
          <span>EXAMPLE</span>

          <p>
            NAVI: s1mple, electronic,
            Perfecto, Boombl4, b1t
          </p>
        </div>
      </div>
    </section>

    <button
      type="button"
      className="bulk-add-submit"
      onClick={handleBulkAdd}
      disabled={!bulkInput.trim()}
    >
      <span>
        Add Teams & Players
      </span>

      <span>›</span>
    </button>

    {message && (
      <div className="bulk-add-success">
        <span>✓</span>

        <div>
          <strong>
            Import complete
          </strong>

          <p>{message}</p>
        </div>
      </div>
    )}

    <section className="bulk-add-database-summary">
      <div>
        <strong>
          {teamDatabase.length}
        </strong>
        <span>Saved Teams</span>
      </div>

      <div>
        <strong>
          {playerDatabase.length}
        </strong>
        <span>Saved Players</span>
      </div>
    </section>
  </section>
);
}

export default BulkAddPage;


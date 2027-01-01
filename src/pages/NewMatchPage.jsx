import { PlayerFace } from "../site/parts.jsx";
import { AdminHead } from "../site/adminParts.jsx";
import { useMemo, useState } from "react";
import TeamOption from "../components/TeamOption.jsx";
import { shortLineups } from "../utils/rosterCompleteness.js";
import BotConsoleCommands from "../components/BotConsoleCommands.jsx";
import { getPlannedTeamOneSide } from "../utils/csConsoleSetup.js";
import { createGameLaunch } from "../utils/automaticMatches.js";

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
  playerDatabase = [],
  loadTeamIntoMatch,
}) {
  const alphabeticalTeams = useMemo(() => [...(teamDatabase || [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })), [teamDatabase]);
const short = shortLineups(match);
const [teamOneSide, setTeamOneSide] = useState(() => getPlannedTeamOneSide(match));

return (
  <section className="new-match-page">
    <AdminHead map={match.map || "Mirage"} title="New Match" teams={match.teams.map((team) => team.name).filter(Boolean)} onBack={() => setPage("home")}>Pick the teams, the map and the players.</AdminHead>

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

        <label className="new-match-field">
          <span>Simulation Speed</span>
          <select
            value={Number(match.hostTimescale) || 1}
            onChange={(event) =>
              setMatch({
                ...match,
                hostTimescale: Number(event.target.value),
              })
            }
          >
            <option value={1}>1× Regular</option>
            <option value={2}>2×</option>
            <option value={3}>3×</option>
          </select>
          <small>
            Trade timing uses four gameplay seconds and scales automatically.
          </small>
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

            {alphabeticalTeams.map(
              (team) => (
                <TeamOption key={team.id} team={team} players={playerDatabase} />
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
                  <PlayerFace player={player.name} team={match.teams[0].name} />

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

            {alphabeticalTeams.map(
              (team) => (
                <TeamOption key={team.id} team={team} players={playerDatabase} />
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
                  <PlayerFace player={player.name} team={match.teams[1].name} />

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

    {match.tournamentStartingSides?.ctStartTeamName && (
      <section className="tournament-starting-sides-v215">
        <div>
          <span>TOURNAMENT STARTING SIDES</span>
          <strong>Set the CS teams to match this plan before starting.</strong>
        </div>
        <div className="tournament-starting-sides-grid-v215">
          <div>
            <span>CT</span>
            <strong>{match.tournamentStartingSides.ctStartTeamName}</strong>
          </div>
          <div>
            <span>T</span>
            <strong>{match.tournamentStartingSides.tStartTeamName}</strong>
          </div>
        </div>
        <small>
          {match.tournamentStartingSides.method === "coin-flip"
            ? "Decider side was assigned by the locked 50/50 coin flip."
            : `${match.tournamentStartingSides.chooserTeamName} received side choice because the opponent picked this map.`}
        </small>
      </section>
    )}

    <section className="new-match-section">
      <div className="new-match-section-heading">
        <span>CS CONSOLE SETUP</span>
        <h2>Bot Lineup Command</h2>
      </div>
      <BotConsoleCommands match={match} teamOneSide={teamOneSide} setTeamOneSide={setTeamOneSide} />
    </section>

    <button
      type="button"
      className="new-match-start"
      onClick={() => {
        setMatch((previousMatch) => ({
          ...previousMatch,
          liveSessionToken: previousMatch.liveSessionToken || crypto.randomUUID(),
        }));
        setPage("live-match");
      }}
      disabled={!match.map || short.length > 0}
    >
      <span>Start Match</span>
      <span>›</span>
    </button>
    <button
      type="button"
      className="auto-match-launch"
      onClick={() => {
        setMatch((previousMatch) => ({
          ...previousMatch,
          liveSessionToken: previousMatch.liveSessionToken || crypto.randomUUID(),
          gameLaunch: createGameLaunch(teamOneSide),
        }));
        setPage("live-match");
      }}
      disabled={!match.map || short.length > 0}
    >
      Start and load it in the game
    </button>

    {short.map((team) => (
      <p className="new-match-start-hint" key={team.id}>
        {team.name || "A team"} has an empty spot. Every team needs five players before the match can start.
      </p>
    ))}

    {!match.map && (
      <p className="new-match-start-hint">
        Select a map before starting.
      </p>
    )}
  </section>
);
}

export default NewMatchPage;

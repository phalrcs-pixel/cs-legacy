import { PlayerFace } from "../site/parts.jsx";
import { AdminHead } from "../site/adminParts.jsx";
import { useMemo, useState } from "react";
import TeamOption from "../components/TeamOption.jsx";
import { shortLineups } from "../utils/rosterCompleteness.js";
import { buildCsBotConsoleCommandGroups, getPlannedTeamOneSide } from "../utils/csConsoleSetup.js";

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
const [copyStatus, setCopyStatus] = useState("");
const consoleCommandGroups = useMemo(
  () => buildCsBotConsoleCommandGroups(match, teamOneSide),
  [match, teamOneSide]
);

async function copyConsoleCommand(group) {
  try {
    await navigator.clipboard.writeText(group.command);
    setCopyStatus(`copied:${group.id}`);
  } catch {
    setCopyStatus(`error:${group.id}`);
  }
}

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
      <div className="new-match-console-card">
        <div className="new-match-console-sides">
          <div>
            <span>CT</span>
            <strong>{teamOneSide === "ct" ? match.teams[0].name : match.teams[1].name}</strong>
          </div>
          <button type="button" onClick={() => { setTeamOneSide((current) => current === "ct" ? "t" : "ct"); setCopyStatus(""); }}>
            Swap sides
          </button>
          <div>
            <span>T</span>
            <strong>{teamOneSide === "t" ? match.teams[0].name : match.teams[1].name}</strong>
          </div>
        </div>
        <p className="new-match-console-instructions">
          Copy and paste each block separately, in order. This keeps every command within the CS console text limit.
        </p>
        <div className="new-match-console-blocks">
          {consoleCommandGroups.map((group, index) => (
            <div className="new-match-console-block" key={group.id}>
              <div className="new-match-console-block-heading">
                <div>
                  <span>STEP {index + 1}</span>
                  <strong>{group.label}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => copyConsoleCommand(group)}
                  disabled={!group.command}
                >
                  {copyStatus === `copied:${group.id}` ? "✓ Copied" : `Copy ${group.label}`}
                </button>
              </div>
              <textarea
                value={group.command}
                readOnly
                rows={group.id === "settings" ? 2 : 5}
                aria-label={`${group.label} console command`}
                onFocus={(event) => event.target.select()}
              />
              {copyStatus === `error:${group.id}` && (
                <p className="new-match-console-status">Select this block and copy it manually.</p>
              )}
            </div>
          ))}
        </div>
        <small className="new-match-console-note">Uses the saved internal bot profile names. Do not paste the next block until the previous one runs.</small>
      </div>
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

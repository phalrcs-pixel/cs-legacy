import { LinkedText, MatchLink, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { teamTone } from "../site/tones.js";
import { MapPhoto, PlayerFace, TeamTag } from "../site/parts.jsx";
import { Empty, PageHead } from "../site/rankings.jsx";
import { sortMatchesChronologically } from "../utils/matchOrdering.js";
import { buildPlayerCareerLeaderboard } from "../utils/playerCareerStats.js";
import { calculateTeamElo } from "../utils/teamElo.js";
import { useContext, useMemo, useState } from "react";
import {
  aggregatePlayerCareer,
  aggregateTeamCareer,
  getUniquePlayerNames,
  getUniqueTeamNames,
  summarizeMatch,
} from "../utils/comparisonStats";
import { findPlayerProfile, getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";

function comparisonPlayerLabel(name, playerDatabase) {
  const profile = findPlayerProfile(playerDatabase, name) || { name };
  const version = getPlayerVersionLabel(profile);
  return `${getPlayerDisplayName(profile)}${version ? ` · ${version}` : ""}`;
}

function MetricRow({ label, left, right, higherIsBetter = true, formatter = (v) => v }) {
  const leftNumber = Number(left) || 0;
  const rightNumber = Number(right) || 0;
  const leftLeads = higherIsBetter ? leftNumber > rightNumber : leftNumber < rightNumber;
  const rightLeads = higherIsBetter ? rightNumber > leftNumber : rightNumber < leftNumber;

  return (
    <div className="comparison-row">
      <strong className={leftLeads ? "leader" : ""}>{formatter(left)}</strong>
      <span>{label}</span>
      <strong className={rightLeads ? "leader" : ""}>{formatter(right)}</strong>
    </div>
  );
}

const oneDecimal = (value) => Number(value || 0).toFixed(1);
const twoDecimal = (value) => Number(value || 0).toFixed(2);
const percent = (value) => `${Number(value || 0).toFixed(1)}%`;

// The public page's rows: label, field, how to write it.
const PLAYER_ROWS = [
  ["Maps", "matches"], ["Rating", "rating", twoDecimal], ["K/D", "kd", twoDecimal], ["ADR", "adr", oneDecimal], ["KAST", "kast", percent], ["Kills", "kills"], ["Opening kills", "openingKills"], ["Opening duels won", "openingSuccess", percent], ["Rounds won after opening kill", "openingConversion", percent], ["Trade kills", "tradeKills"], ["Clutches", "clutches"], ["Clutches won, %", "clutchRate", percent], ["Aces", "aces"], ["4Ks", "fourKs"], ["ADR as CT", "ctAdr", oneDecimal], ["ADR as T", "tAdr", oneDecimal], ["Plants", "plants"], ["Defuses", "defuses"],
];
const TEAM_ROWS = [
  ["Maps", "matches"], ["Wins", "wins"], ["Maps won, %", "winRate", percent], ["Rounds won, %", "roundWinRate", percent], ["K/D", "kd", twoDecimal], ["ADR", "adr", oneDecimal], ["KAST", "kast", percent], ["Opening duels won", "openingSuccess", percent], ["Trade kills", "trades"], ["Clutches", "clutches"], ["Pistol rounds won", "pistolWinRate", percent], ["Rounds won after planting", "postPlantConversion", percent], ["Rounds won as CT", "ctWins"], ["Rounds won as T", "tWins"],
];
const MATCH_ROWS = [
  ["Rounds", "rounds"], ["Kills", "kills"], ["Average rating", "rating", twoDecimal], ["Average ADR", "adr", oneDecimal], ["Average KAST", "kast", percent], ["Opening kills", "openingKills"], ["Trade kills", "trades"], ["Clutches", "clutches"], ["Aces", "aces"], ["Plants", "plants"],
];

// One side of the comparison: a large picture, the name, and the menu that changes it.
function Side({ art, map, team, name, line, label, value, onChange, options }) {
  return (
    <div className="rk-side on-photo" style={teamTone(team) ? { "--team": teamTone(team) } : undefined}>
      {map && <MapPhoto map={map} />}
      <div className="rk-art">{art}</div>
      <h2>{name || "Not chosen"}</h2>{line && <p>{line}</p>}
      <label className="site-field"><span className="rk-sr">{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose</option>{options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
      </select></label>
    </div>
  );
}

function Duel({ left, right, rows }) {
  return <dl className="rk-duel">{rows.map(([label, field, format = (value) => Number(value || 0).toLocaleString()]) => {
    const values = [Number(left[field]) || 0, Number(right[field]) || 0], most = Math.max(...values) || 1;
    return <div key={label}><dt>{label}</dt>{values.map((value, side) => <dd key={side} className={value > values[1 - side] ? "is-better" : undefined}>
      <b>{format([left, right][side][field])}</b><i aria-hidden="true"><i style={{ width: `${(100 * value) / most}%` }} /></i>
    </dd>)}</div>;
  })}</dl>;
}

function SelectorPair({ options, left, right, setLeft, setRight, label }) {
  return (
    <div className="comparison-selectors">
      <label>
        <span>{label} 1</span>
        <select value={left} onChange={(event) => setLeft(event.target.value)}>
          <option value="">Choose...</option>
          {options.map((option) => (
            <option value={option.value} key={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
      <span className="comparison-vs">VS</span>
      <label>
        <span>{label} 2</span>
        <select value={right} onChange={(event) => setRight(event.target.value)}>
          <option value="">Choose...</option>
          {options.map((option) => (
            <option value={option.value} key={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function ComparisonPage({
  setPage,
  matchHistory,
  playerDatabase,
  teamDatabase,
}) {
  const [tab, setTab] = useState("players");
  const publicSite = Boolean(useContext(SiteLinksContext));
  // The public page opens on a real comparison: the two best players and teams on Home, and the two latest maps.
  const [first] = useState(() => (publicSite ? {
    players: buildPlayerCareerLeaderboard(matchHistory).filter((player) => player.matches >= 20).sort((a, b) => b.averageRating - a.averageRating).map((player) => player.name),
    teams: calculateTeamElo(matchHistory || []).map((team) => team.name),
    matches: sortMatchesChronologically(matchHistory).slice(-2).reverse().map((item) => item.id),
  } : { players: [], teams: [], matches: [] }));
  const [player1, setPlayer1] = useState(first.players[0] || "");
  const [player2, setPlayer2] = useState(first.players[1] || "");
  const [team1, setTeam1] = useState(first.teams[0] || "");
  const [team2, setTeam2] = useState(first.teams[1] || "");
  const [match1, setMatch1] = useState(first.matches[0] || "");
  const [match2, setMatch2] = useState(first.matches[1] || "");

  const playerNames = useMemo(
    () => getUniquePlayerNames(matchHistory, playerDatabase),
    [matchHistory, playerDatabase]
  );
  const teamNames = useMemo(
    () => getUniqueTeamNames(matchHistory, teamDatabase),
    [matchHistory, teamDatabase]
  );
  const matchOptions = useMemo(
    () =>
      matchHistory.map((item) => ({
        value: item.id,
        label: `${item.matchName || "Untitled"} · ${item.team1Name} ${item.team1Score}-${item.team2Score} ${item.team2Name}`,
      })),
    [matchHistory]
  );

  const p1 = useMemo(
    () => (player1 ? aggregatePlayerCareer(matchHistory, player1) : null),
    [matchHistory, player1]
  );
  const p2 = useMemo(
    () => (player2 ? aggregatePlayerCareer(matchHistory, player2) : null),
    [matchHistory, player2]
  );
  const t1 = useMemo(
    () => (team1 ? aggregateTeamCareer(matchHistory, team1) : null),
    [matchHistory, team1]
  );
  const t2 = useMemo(
    () => (team2 ? aggregateTeamCareer(matchHistory, team2) : null),
    [matchHistory, team2]
  );
  const m1 = useMemo(
    () => summarizeMatch(matchHistory.find((item) => item.id === match1)),
    [matchHistory, match1]
  );
  const m2 = useMemo(
    () => summarizeMatch(matchHistory.find((item) => item.id === match2)),
    [matchHistory, match2]
  );
  // The team each player had in their latest map.
  const playerTeams = useMemo(
    () => new Map(sortMatchesChronologically(matchHistory).flatMap(({ match }) => (match?.players || []).map((player) => [player.name, match.teams?.find((team) => team.id === player.teamId)?.name]))),
    [matchHistory]
  );

  if (publicSite) {
    const playerSide = (name) => {
      const profile = findPlayerProfile(playerDatabase, name) || { name }, team = playerTeams.get(name);
      return name && { team, art: <PlayerFace player={profile} team={team} size="is-bare" />, name: <PlayerLink name={name}>{getPlayerDisplayName(profile)}</PlayerLink>, line: team ? <TeamLink name={team} /> : getPlayerVersionLabel(profile) };
    };
    const teamSide = (name) => name && { team: name, art: <TeamTag name={name} size="is-bare" />, name: <TeamLink name={name} /> };
    const matchSide = (id) => {
      const saved = matchHistory.find((item) => item.id === id);
      return saved && {
        map: saved.map, art: <><TeamTag name={saved.team1Name} size="is-bare" /><p className="rk-number">{saved.team1Score}-{saved.team2Score}</p><TeamTag name={saved.team2Name} size="is-bare" /></>,
        name: <MatchLink id={id}>{saved.map}</MatchLink>, line: <LinkedText>{saved.matchName || "Untitled"}</LinkedText>,
      };
    };
    const view = {
      players: { label: "Player", options: playerNames.map((name) => ({ value: name, label: comparisonPlayerLabel(name, playerDatabase) })), side: playerSide, picks: [[player1, setPlayer1], [player2, setPlayer2]], data: [p1, p2], rows: PLAYER_ROWS },
      teams: { label: "Team", options: teamNames.map((name) => ({ value: name, label: name })), side: teamSide, picks: [[team1, setTeam1], [team2, setTeam2]], data: [t1, t2], rows: TEAM_ROWS },
      matches: { label: "Match", options: matchOptions, side: matchSide, picks: [[match1, setMatch1], [match2, setMatch2]], data: [m1, m2], rows: MATCH_ROWS },
    }[tab];
    return (
      <div className="site-page rk">
        <PageHead title="Compare" onBack={() => setPage("home")} />
        <div className="site-tabs">{["Players", "Teams", "Matches"].map((label) => <button type="button" key={label} aria-pressed={tab === label.toLowerCase()} onClick={() => setTab(label.toLowerCase())}>{label}</button>)}</div>
        <div className={`rk-versus is-${tab}`}>{view.picks.map(([value, onChange], index) => <Side key={index} {...view.side(value)} label={`${view.label} ${index + 1}`} value={value} onChange={onChange} options={view.options} />)}</div>
        {view.data.every(Boolean) ? <Duel left={view.data[0]} right={view.data[1]} rows={view.rows} /> : <Empty>Choose two {tab} to compare.</Empty>}
      </div>
    );
  }

  return (
    <section className="comparison-page">
      <div className="comparison-top-bar">
        <button type="button" onClick={() => setPage("home")}>← Home</button>
      </div>

      <header className="comparison-hero">
        <span>HEAD TO HEAD</span>
        <h1>Compare</h1>
        <p>Compare careers, team performance, or two saved matches without changing your existing leaderboards.</p>
      </header>

      <div className="comparison-tabs">
        <button className={tab === "players" ? "active" : ""} onClick={() => setTab("players")}>Players</button>
        <button className={tab === "teams" ? "active" : ""} onClick={() => setTab("teams")}>Teams</button>
        <button className={tab === "matches" ? "active" : ""} onClick={() => setTab("matches")}>Matches</button>
      </div>

      {tab === "players" && (
        <>
          <SelectorPair
            options={playerNames.map((name) => ({ value: name, label: comparisonPlayerLabel(name, playerDatabase) }))}
            left={player1}
            right={player2}
            setLeft={setPlayer1}
            setRight={setPlayer2}
            label="Player"
          />
          {p1 && p2 ? (
            <section className="comparison-card">
              <div className="comparison-names"><strong><PlayerLink name={p1.name}>{comparisonPlayerLabel(p1.name, playerDatabase)}</PlayerLink></strong><span>CAREER</span><strong><PlayerLink name={p2.name}>{comparisonPlayerLabel(p2.name, playerDatabase)}</PlayerLink></strong></div>
              <MetricRow label="Matches" left={p1.matches} right={p2.matches} />
              <MetricRow label="Rating" left={p1.rating} right={p2.rating} formatter={twoDecimal} />
              <MetricRow label="K/D" left={p1.kd} right={p2.kd} formatter={twoDecimal} />
              <MetricRow label="ADR" left={p1.adr} right={p2.adr} formatter={oneDecimal} />
              <MetricRow label="KAST" left={p1.kast} right={p2.kast} formatter={percent} />
              <MetricRow label="Kills" left={p1.kills} right={p2.kills} />
              <MetricRow label="Opening Kills" left={p1.openingKills} right={p2.openingKills} />
              <MetricRow label="Opening Success" left={p1.openingSuccess} right={p2.openingSuccess} formatter={percent} />
              <MetricRow label="Win After Opening" left={p1.openingConversion} right={p2.openingConversion} formatter={percent} />
              <MetricRow label="Trade Kills" left={p1.tradeKills} right={p2.tradeKills} />
              <MetricRow label="Clutches" left={p1.clutches} right={p2.clutches} />
              <MetricRow label="Clutch Win %" left={p1.clutchRate} right={p2.clutchRate} formatter={percent} />
              <MetricRow label="Aces" left={p1.aces} right={p2.aces} />
              <MetricRow label="4Ks" left={p1.fourKs} right={p2.fourKs} />
              <MetricRow label="CT ADR" left={p1.ctAdr} right={p2.ctAdr} formatter={oneDecimal} />
              <MetricRow label="T ADR" left={p1.tAdr} right={p2.tAdr} formatter={oneDecimal} />
              <MetricRow label="Plants" left={p1.plants} right={p2.plants} />
              <MetricRow label="Defuses" left={p1.defuses} right={p2.defuses} />
            </section>
          ) : (
            <div className="comparison-empty">Choose two players to compare.</div>
          )}
        </>
      )}

      {tab === "teams" && (
        <>
          <SelectorPair
            options={teamNames.map((name) => ({ value: name, label: name }))}
            left={team1}
            right={team2}
            setLeft={setTeam1}
            setRight={setTeam2}
            label="Team"
          />
          {t1 && t2 ? (
            <section className="comparison-card">
              <div className="comparison-names"><strong><TeamLink name={t1.name} /></strong><span>CAREER</span><strong><TeamLink name={t2.name} /></strong></div>
              <MetricRow label="Matches" left={t1.matches} right={t2.matches} />
              <MetricRow label="Wins" left={t1.wins} right={t2.wins} />
              <MetricRow label="Win Rate" left={t1.winRate} right={t2.winRate} formatter={percent} />
              <MetricRow label="Round Win %" left={t1.roundWinRate} right={t2.roundWinRate} formatter={percent} />
              <MetricRow label="Team K/D" left={t1.kd} right={t2.kd} formatter={twoDecimal} />
              <MetricRow label="Team ADR" left={t1.adr} right={t2.adr} formatter={oneDecimal} />
              <MetricRow label="Team KAST" left={t1.kast} right={t2.kast} formatter={percent} />
              <MetricRow label="Opening Success" left={t1.openingSuccess} right={t2.openingSuccess} formatter={percent} />
              <MetricRow label="Trade Kills" left={t1.trades} right={t2.trades} />
              <MetricRow label="Clutches" left={t1.clutches} right={t2.clutches} />
              <MetricRow label="Pistol Win %" left={t1.pistolWinRate} right={t2.pistolWinRate} formatter={percent} />
              <MetricRow label="Post-Plant %" left={t1.postPlantConversion} right={t2.postPlantConversion} formatter={percent} />
              <MetricRow label="CT Round Wins" left={t1.ctWins} right={t2.ctWins} />
              <MetricRow label="T Round Wins" left={t1.tWins} right={t2.tWins} />
            </section>
          ) : (
            <div className="comparison-empty">Choose two teams to compare.</div>
          )}
        </>
      )}

      {tab === "matches" && (
        <>
          <SelectorPair
            options={matchOptions}
            left={match1}
            right={match2}
            setLeft={setMatch1}
            setRight={setMatch2}
            label="Match"
          />
          {m1 && m2 ? (
            <section className="comparison-card">
              <div className="comparison-names comparison-match-names">
                <div><strong><MatchLink id={match1}>{m1.name}</MatchLink></strong><small><LinkedText>{m1.teams}</LinkedText> · {m1.score}</small></div>
                <span>MATCH</span>
                <div><strong><MatchLink id={match2}>{m2.name}</MatchLink></strong><small><LinkedText>{m2.teams}</LinkedText> · {m2.score}</small></div>
              </div>
              <MetricRow label="Rounds" left={m1.rounds} right={m2.rounds} />
              <MetricRow label="Combined Kills" left={m1.kills} right={m2.kills} />
              <MetricRow label="Avg Rating" left={m1.rating} right={m2.rating} formatter={twoDecimal} />
              <MetricRow label="Avg ADR" left={m1.adr} right={m2.adr} formatter={oneDecimal} />
              <MetricRow label="Avg KAST" left={m1.kast} right={m2.kast} formatter={percent} />
              <MetricRow label="Opening Kills" left={m1.openingKills} right={m2.openingKills} />
              <MetricRow label="Trade Kills" left={m1.trades} right={m2.trades} />
              <MetricRow label="Clutches" left={m1.clutches} right={m2.clutches} />
              <MetricRow label="Aces" left={m1.aces} right={m2.aces} />
              <MetricRow label="Plants" left={m1.plants} right={m2.plants} />
            </section>
          ) : (
            <div className="comparison-empty">Choose two saved matches to compare.</div>
          )}
        </>
      )}
    </section>
  );
}

export default ComparisonPage;

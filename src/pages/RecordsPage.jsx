import RatingScaleNote from "../components/RatingScaleNote.jsx";
import { getSavedMatchMvpName } from "../utils/tournamentProgress.js";
import { rankingTimestamp } from "../utils/rankingTime.js";
import { sortMatchesChronologically } from "../utils/matchOrdering.js";
import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";
import { getBiggestUpsets } from "../utils/v21MatchIntelligence.js";
import { getPlayerDisplayName, getPlayerIdentityFields, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { buildMatchHistoryEntries } from "../utils/seriesHistory.js";
import { LinkedText, LinkRow, MatchLink, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { MapPhoto, PlayerFace, SectionHead, TeamTag } from "../site/parts.jsx";
import { Empty, PageHead } from "../site/rankings.jsx";
import { useContext } from "react";

function playerHolder(player) {
  if (!player) return undefined;
  const version = getPlayerVersionLabel(player, player.teamName);
  return <><PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink>{version ? <> · <TeamLink name={player.teamName}>{version}</TeamLink></> : null}</>;
}

const teamHolder = (team) => (team ? <TeamLink name={team.name} /> : undefined);
const matchDetail = (record) => (record ? <LinkedText>{record.matchName}</LinkedText> : undefined);

// "Most Career Kills" as "Most career kills", leaving ADR, MVPs and 4K alone.
const plainTitle = (title) => title.split(" ").map((word, index) => (index && /^[A-Z][a-z]+$/.test(word) ? word.toLowerCase() : word)).join(" ");

function RecordsPage({
  matchHistory,
  tournamentHistory,
  setPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  setSelectedTeamName,
  setTeamProfileBackPage,
  setSelectedHistoryMatch,
  setSummaryBackPage,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const playerRecords = {};
  const teamRecords = {};

  const singleMatchRecords = {
    kills: null,
    rating: null,
    adr: null,
    openingKills: null,
    clutches: null,
    aces: null,
  };

  const teamNameOf = (match, player) => match.teams?.find((team) => team.id === player.teamId)?.name || "";

  const makeSingleMatchRecord = (player, value, savedMatch) => ({
    player: { ...player, teamName: teamNameOf(savedMatch.match || savedMatch, player) },
    value,
    matchName:
      savedMatch.matchName ||
      savedMatch.match?.matchName ||
      "Unnamed Match",
    savedMatch,
  });

  matchHistory.forEach((savedMatch) => {
    const match = savedMatch.match || savedMatch;

    if (!match?.players || !match?.rounds) {
      return;
    }

    let matchMvpName = getSavedMatchMvpName(savedMatch);
    let highestMatchRating = -Infinity;

    match.players.forEach((player) => {
      const playerKey = (player.name || "").trim().toLowerCase();

      if (!playerKey) {
        return;
      }

      if (!playerRecords[playerKey]) {
        playerRecords[playerKey] = {
          name: player.name,
          ...getPlayerIdentityFields(player),
          teamName: teamNameOf(match, player),
          kills: 0,
          assists: 0,
          deaths: 0,
          mvps: 0,
          openingKills: 0,
          openingDeaths: 0,
          tradeKills: 0,
          clutches: 0,
          aces: 0,
          fourKillRounds: 0,
          bombPlants: 0,
          bombDefuses: 0,
        };
      }

      const rawStats = calculatePlayerStats(match, player);
      const finalStats = finalizePlayerStats(
        rawStats,
        Number(player.adr) || 0,
        1
      );
      const rating =
        finalStats.playerRating === "N/A"
          ? 0
          : Number(finalStats.playerRating);
      const record = playerRecords[playerKey];

      record.kills += rawStats.totalKills;
      record.assists += rawStats.totalAssists;
      record.deaths += rawStats.totalDeaths;
      record.openingKills += finalStats.openingKills || 0;
      record.openingDeaths += finalStats.openingDeaths || 0;
      record.tradeKills += finalStats.tradeKills || 0;
      record.clutches += finalStats.clutchesWon || 0;
      record.aces += finalStats.fiveKillRounds || 0;
      record.fourKillRounds += finalStats.fourKillRounds || 0;
      record.bombPlants += finalStats.bombPlants || 0;
      record.bombDefuses += finalStats.bombDefuses || 0;

      if (rating > highestMatchRating) {
        highestMatchRating = rating;
        matchMvpName = player.name;
      }

      const candidates = [
        ["kills", rawStats.totalKills, true],
        ["rating", rating, true],
        ["adr", Number(player.adr) || 0, true],
        ["openingKills", finalStats.openingKills || 0, false],
        ["clutches", finalStats.clutchesWon || 0, false],
        ["aces", finalStats.fiveKillRounds || 0, false],
      ];

      candidates.forEach(([key, value, allowZero]) => {
        if (!allowZero && value <= 0) {
          return;
        }

        if (!singleMatchRecords[key] || value > singleMatchRecords[key].value) {
          singleMatchRecords[key] = makeSingleMatchRecord(
            player,
            value,
            savedMatch
          );
        }
      });
    });

    const mvpKey = matchMvpName.trim().toLowerCase();
    if (mvpKey && playerRecords[mvpKey]) {
      playerRecords[mvpKey].mvps += 1;
    }

    const teamNames = (match.teams || []).map((team) => team.name);
    teamNames.forEach((teamName) => {
      const teamKey = (teamName || "").trim().toLowerCase();
      if (!teamKey) return;

      if (!teamRecords[teamKey]) {
        teamRecords[teamKey] = {
          name: teamName,
          wins: 0,
          losses: 0,
          tournaments: 0,
        };
      }
    });

    const team1Name = savedMatch.team1Name || match.teams?.[0]?.name || "";
    const team2Name = savedMatch.team2Name || match.teams?.[1]?.name || "";
    const winnerName = savedMatch.winnerName || "";

    if (winnerName && winnerName !== "Tie") {
      const winnerKey = winnerName.trim().toLowerCase();
      const loserName = winnerName === team1Name ? team2Name : team1Name;
      const loserKey = loserName.trim().toLowerCase();

      if (teamRecords[winnerKey]) teamRecords[winnerKey].wins += 1;
      if (teamRecords[loserKey]) teamRecords[loserKey].losses += 1;
    }
  });

  tournamentHistory.forEach((tournament) => {
    const champion = tournament.champion?.name;
    if (!champion) return;

    const championKey = champion.trim().toLowerCase();
    if (!teamRecords[championKey]) {
      teamRecords[championKey] = {
        name: champion,
        wins: 0,
        losses: 0,
        tournaments: 0,
      };
    }

    teamRecords[championKey].tournaments += 1;
  });

  const players = Object.values(playerRecords);
  const teams = Object.values(teamRecords);

  const leader = (key, requirePositive = false) => {
    const sorted = [...players].sort(
      (a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0)
    );
    const top = sorted[0] || null;

    if (requirePositive && (!top || (Number(top[key]) || 0) <= 0)) {
      return null;
    }

    return top;
  };
  const teamLeader = (key) =>
    [...teams].sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0))[0] || null;

  const mostKills = leader("kills");
  const mostAssists = leader("assists");
  const mostMvps = leader("mvps");
  const mostOpenings = leader("openingKills", true);
  const mostTrades = leader("tradeKills", true);
  const mostClutches = leader("clutches", true);
  const mostAces = leader("aces", true);
  const mostFourKs = leader("fourKillRounds", true);
  const mostWins = teamLeader("wins");
  const mostTournamentWins = teamLeader("tournaments");
  const biggestUpsets = getBiggestUpsets(matchHistory).slice(0, 10);
  // An upset carries the finish time of the map that decided it.
  const upsetMatchId = (upset) => matchHistory.find((savedMatch) => {
    const names = (savedMatch.match?.teams || []).map((team) => team.name);
    return upset.date && savedMatch.completedAt === upset.date && names.includes(upset.winner) && names.includes(upset.opponent);
  })?.id;

  const seriesStreaks = {};
  buildMatchHistoryEntries(matchHistory)
    .filter((entry) => entry.kind === "series" && entry.winnerName)
    .sort((a, b) => (rankingTimestamp(a.completedAt) || 0) - (rankingTimestamp(b.completedAt) || 0))
    .forEach((entry) => {
      const teamsInSeries = [entry.team1Name, entry.team2Name].filter(Boolean);
      teamsInSeries.forEach((teamName) => {
        const key = teamName.trim().toLowerCase();
        if (!seriesStreaks[key]) seriesStreaks[key] = { name: teamName, current: 0, best: 0 };
        if (entry.winnerName === teamName) {
          seriesStreaks[key].current += 1;
          seriesStreaks[key].best = Math.max(seriesStreaks[key].best, seriesStreaks[key].current);
        } else {
          seriesStreaks[key].current = 0;
        }
      });
    });
  const longestSeriesWinStreak = Object.values(seriesStreaks).sort((a, b) => b.best - a.best)[0] || null;

  const streaks = {};
  sortMatchesChronologically(matchHistory).forEach((savedMatch) => {
    const match = savedMatch.match || savedMatch;
    const teamsInMatch = [savedMatch.team1Name || match?.teams?.[0]?.name, savedMatch.team2Name || match?.teams?.[1]?.name].filter(Boolean);
    const winner = savedMatch.winnerName || "";
    teamsInMatch.forEach((teamName) => {
      const key = teamName.trim().toLowerCase();
      if (!streaks[key]) streaks[key] = { name: teamName, current: 0, best: 0 };
      if (winner === teamName) { streaks[key].current += 1; streaks[key].best = Math.max(streaks[key].best, streaks[key].current); }
      else if (winner && winner !== "Tie") streaks[key].current = 0;
    });
  });
  const longestWinStreak = Object.values(streaks).sort((a, b) => b.best - a.best)[0] || null;

  function openPlayer(player) {
    if (!player) return;
    setSelectedPlayerName(player.name);
    setPlayerProfileBackPage("records");
    setPage("player-profile");
  }

  function openMatch(record) {
    if (!record?.savedMatch) return;
    setSelectedHistoryMatch(record.savedMatch);
    setSummaryBackPage("records");
    setPage("history-summary");
  }

  function openTeam(team) {
    if (!team) return;
    setSelectedTeamName(team.name);
    setTeamProfileBackPage("records");
    setPage("team-profile");
  }

  // Each record once, for the admin cards and the public page.
  const careerRecords = [
    { icon: "🎯", title: "Most Career Kills", value: mostKills ? `${mostKills.kills.toLocaleString()} kills` : "N/A", holder: playerHolder(mostKills), onClick: () => openPlayer(mostKills), featured: true, player: mostKills, number: mostKills?.kills?.toLocaleString() },
    { icon: "🤝", title: "Most Career Assists", value: mostAssists ? `${mostAssists.assists.toLocaleString()} assists` : "N/A", holder: playerHolder(mostAssists), onClick: () => openPlayer(mostAssists), player: mostAssists, number: mostAssists?.assists?.toLocaleString() },
    { icon: "⭐", title: "Most Match MVPs", value: mostMvps ? `${mostMvps.mvps} MVPs` : "N/A", holder: playerHolder(mostMvps), onClick: () => openPlayer(mostMvps), player: mostMvps, number: mostMvps?.mvps?.toLocaleString() },
    { icon: "⚡", title: "Most Opening Kills", value: mostOpenings ? `${mostOpenings.openingKills} openings` : "N/A", holder: playerHolder(mostOpenings), onClick: () => openPlayer(mostOpenings), player: mostOpenings, number: mostOpenings?.openingKills?.toLocaleString() },
    { icon: "🔁", title: "Most Trade Kills", value: mostTrades ? `${mostTrades.tradeKills} trades` : "N/A", holder: playerHolder(mostTrades), onClick: () => openPlayer(mostTrades), player: mostTrades, number: mostTrades?.tradeKills?.toLocaleString() },
    { icon: "🧊", title: "Most Clutches", value: mostClutches ? `${mostClutches.clutches} clutches` : "N/A", holder: playerHolder(mostClutches), onClick: () => openPlayer(mostClutches), player: mostClutches, number: mostClutches?.clutches?.toLocaleString() },
    { icon: "4", title: "Most Career 4K Rounds", value: mostFourKs ? `${mostFourKs.fourKillRounds} 4Ks` : "N/A", holder: playerHolder(mostFourKs), onClick: () => openPlayer(mostFourKs), player: mostFourKs, number: mostFourKs?.fourKillRounds?.toLocaleString() },
    { icon: "5", title: "Most Career Aces", value: mostAces ? `${mostAces.aces} aces` : "N/A", holder: playerHolder(mostAces), onClick: () => openPlayer(mostAces), player: mostAces, number: mostAces?.aces?.toLocaleString() },
  ];
  const matchRecords = [
    { icon: "🔥", title: "Most Kills in a Match", value: singleMatchRecords.kills ? `${singleMatchRecords.kills.value} kills` : "N/A", holder: playerHolder(singleMatchRecords.kills?.player), detail: matchDetail(singleMatchRecords.kills), onClick: () => openMatch(singleMatchRecords.kills), player: singleMatchRecords.kills?.player, number: singleMatchRecords.kills?.value, saved: singleMatchRecords.kills?.savedMatch },
    { icon: "📈", title: "Highest Match Rating", value: singleMatchRecords.rating ? Number(singleMatchRecords.rating.value).toFixed(2) : "N/A", holder: playerHolder(singleMatchRecords.rating?.player), detail: matchDetail(singleMatchRecords.rating), onClick: () => openMatch(singleMatchRecords.rating), player: singleMatchRecords.rating?.player, number: singleMatchRecords.rating && Number(singleMatchRecords.rating.value).toFixed(2), saved: singleMatchRecords.rating?.savedMatch },
    { icon: "💥", title: "Highest Match ADR", value: singleMatchRecords.adr ? Number(singleMatchRecords.adr.value).toFixed(1) : "N/A", holder: playerHolder(singleMatchRecords.adr?.player), detail: matchDetail(singleMatchRecords.adr), onClick: () => openMatch(singleMatchRecords.adr), player: singleMatchRecords.adr?.player, number: singleMatchRecords.adr && Number(singleMatchRecords.adr.value).toFixed(1), saved: singleMatchRecords.adr?.savedMatch },
    { icon: "⚡", title: "Most Opening Kills in a Match", value: singleMatchRecords.openingKills ? `${singleMatchRecords.openingKills.value} openings` : "N/A", holder: playerHolder(singleMatchRecords.openingKills?.player), detail: matchDetail(singleMatchRecords.openingKills), onClick: () => openMatch(singleMatchRecords.openingKills), player: singleMatchRecords.openingKills?.player, number: singleMatchRecords.openingKills?.value, saved: singleMatchRecords.openingKills?.savedMatch },
    { icon: "🧊", title: "Most Clutches in a Match", value: singleMatchRecords.clutches ? `${singleMatchRecords.clutches.value} clutches` : "N/A", holder: playerHolder(singleMatchRecords.clutches?.player), detail: matchDetail(singleMatchRecords.clutches), onClick: () => openMatch(singleMatchRecords.clutches), player: singleMatchRecords.clutches?.player, number: singleMatchRecords.clutches?.value, saved: singleMatchRecords.clutches?.savedMatch },
    { icon: "5", title: "Most Aces in a Match", value: singleMatchRecords.aces ? `${singleMatchRecords.aces.value} aces` : "N/A", holder: playerHolder(singleMatchRecords.aces?.player), detail: matchDetail(singleMatchRecords.aces), onClick: () => openMatch(singleMatchRecords.aces), player: singleMatchRecords.aces?.player, number: singleMatchRecords.aces?.value, saved: singleMatchRecords.aces?.savedMatch },
  ];
  const teamRecordsList = [
    { icon: "⚔️", title: "Most Match Wins", value: mostWins ? `${mostWins.wins} wins` : "N/A", holder: teamHolder(mostWins), onClick: () => openTeam(mostWins), team: mostWins, number: mostWins?.wins },
    { icon: "🏆", title: "Most Tournament Titles", value: mostTournamentWins ? `${mostTournamentWins.tournaments} titles` : "N/A", holder: teamHolder(mostTournamentWins), onClick: () => openTeam(mostTournamentWins), team: mostTournamentWins, number: mostTournamentWins?.tournaments },
    { icon: "🔥", title: "Longest Win Streak", value: longestWinStreak ? `${longestWinStreak.best} matches` : "N/A", holder: teamHolder(longestWinStreak), onClick: () => openTeam(longestWinStreak), team: longestWinStreak, number: longestWinStreak?.best },
    { icon: "🏆", title: "Longest Series Win Streak", value: longestSeriesWinStreak ? `${longestSeriesWinStreak.best} series` : "N/A", holder: teamHolder(longestSeriesWinStreak), detail: "Consecutive completed tournament series wins", onClick: () => openTeam(longestSeriesWinStreak), team: longestSeriesWinStreak, number: longestSeriesWinStreak?.best },
  ];

  if (publicSite) {
    const [mainRecord, ...otherMatchRecords] = matchRecords.filter((record) => record.saved);
    // Two records from the same map would show the same photo side by side, so the second goes without.
    const photo = (record, index) => (record.saved.map === (index ? otherMatchRecords[index - 1] : mainRecord).saved.map ? null : <MapPhoto map={record.saved.map} />);
    const face = ({ player, team }, size = "") => (player ? <PlayerFace player={player} team={player.teamName} size={size} /> : <TeamTag name={team.name} size={size} />);
    const holder = ({ player, team }) => (player ? <PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink> : <TeamLink name={team.name} />);
    const club = ({ player }) => <TeamLink name={player.teamName} />;
    const line = (record) => <LinkRow key={record.title} className="rk-row rk-record" label={`Open ${plainTitle(record.title)}`} onOpen={record.onClick}>
      {face(record)}<span className="rk-name"><small>{plainTitle(record.title)}</small><strong>{holder(record)}</strong>{record.player && <small>{club(record)}</small>}</span><b>{record.number}</b>
    </LinkRow>;
    const held = (records) => records.filter((record) => record.player || record.team);
    return (
      <div className="site-page rk">
        <PageHead title="Records" onBack={() => setPage("home")} />
        {!players.length && !teams.length ? <Empty>No records yet.</Empty> : <>
          {mainRecord && <LinkRow className="rk-first rk-hero on-photo" label={`Open ${plainTitle(mainRecord.title)}`} onOpen={mainRecord.onClick}>
            <MapPhoto map={mainRecord.saved.map} small={false} /><div className="rk-art">{face(mainRecord, "is-bare")}</div>
            <div className="rk-words"><p>{plainTitle(mainRecord.title)}</p><h2>{holder(mainRecord)}</h2><p>{club(mainRecord)}</p><p>{mainRecord.detail}</p></div><p className="rk-number">{mainRecord.number}</p>
          </LinkRow>}
          {otherMatchRecords.length > 0 && <ol className="rk-tiles">{otherMatchRecords.map((record, index) => <li key={record.title}><LinkRow className="rk-tile on-photo" label={`Open ${plainTitle(record.title)}`} onOpen={record.onClick}>
            {photo(record, index)}<p className="rk-tile-top">{face(record, "is-big")}<b>{record.number}</b></p><p>{plainTitle(record.title)}</p><h3>{holder(record)}</h3><p>{club(record)}</p><small>{record.detail}</small>
          </LinkRow></li>)}</ol>}
          <section><SectionHead title="Careers" /><div className="rk-pairs">{held(careerRecords).map((record) => line(record))}</div></section>
          <section><SectionHead title="Teams" /><div className="rk-pairs">{held(teamRecordsList).map((record) => line(record))}</div></section>
          {biggestUpsets.length > 0 && <section><SectionHead title="Biggest upsets" /><ol className="rk-upsets">{biggestUpsets.map((upset, index) => <li className="rk-row" key={`${upset.seriesKey || upset.date}-${upset.winner}-${index}`}>
            <em>{index + 1}</em><span className="rk-both"><TeamTag name={upset.winner} /><TeamTag name={upset.opponent} /></span>
            <span className="rk-name"><strong><TeamLink name={upset.winner} /> beat <TeamLink name={upset.opponent} /></strong><small><MatchLink id={upsetMatchId(upset)}>{upset.stage || "Match"}</MatchLink>{upset.description ? <>, <LinkedText>{upset.description}</LinkedText></> : null}. Upset score {upset.score} of 10</small></span>
            <b>{upset.winChance.toFixed(1)}%<small>chance to win</small></b>
          </li>)}</ol></section>}
          <RatingScaleNote />
        </>}
      </div>
    );
  }

  return (
    <section className="records-page">
      <div className="records-top-bar">
        <button type="button" className="records-back-button" onClick={() => setPage("home")}>
          ← Home
        </button>
      </div>

      <header className="records-hero">
        <span className="records-label">CS LEGACY</span>
        <h1>🏆 Records</h1>
        <p>All-time achievements, career leaders, and historic performances.</p>
      </header>

      {players.length === 0 && teams.length === 0 ? (
        <div className="records-empty">
          <strong>No records yet</strong>
          <p>Complete matches and tournaments to build the CS Legacy record book.</p>
        </div>
      ) : (
        <>
          <section className="records-section">
            <div className="records-section-heading">
              <span>CAREER LEADERS</span>
              <h2>Player Records</h2>
              <RatingScaleNote />
            </div>

            <div className="records-featured-grid records-expanded-grid">
              {careerRecords.map((record) => <RecordCard key={record.title} {...record} />)}
            </div>
          </section>

          <section className="records-section">
            <div className="records-section-heading">
              <span>PEAK PERFORMANCE</span>
              <h2>Single Match Records</h2>
            </div>

            <div className="records-grid records-expanded-grid">
              {matchRecords.map((record) => <RecordCard key={record.title} {...record} />)}
            </div>
          </section>

          {biggestUpsets.length > 0 && (
            <section className="records-section">
              <div className="records-section-heading">
                <span>V21 MATCH INTELLIGENCE</span>
                <h2>Biggest Upsets</h2>
              </div>

              <div className="records-upsets-v21">
                {biggestUpsets.map((upset, index) => (
                  <div className="record-upset-row-v21" key={`${upset.seriesKey || upset.date}-${upset.winner}-${index}`}>
                    <span className="record-upset-rank-v21">#{index + 1}</span>
                    <div>
                      <strong><TeamLink name={upset.winner} /> over <TeamLink name={upset.opponent} /></strong>
                      <span><MatchLink id={upsetMatchId(upset)}>{upset.stage || "Match"}</MatchLink>{upset.description ? <> · <LinkedText>{upset.description}</LinkedText></> : null}</span>
                    </div>
                    <div className="record-upset-score-v21">
                      <strong>{upset.score}/10</strong>
                      <span>{upset.winChance.toFixed(1)}% pre-match chance</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="records-section">
            <div className="records-section-heading">
              <span>TEAM LEGACY</span>
              <h2>Team Records</h2>
            </div>

            <div className="records-grid">
              {teamRecordsList.map((record) => <RecordCard key={record.title} {...record} />)}
            </div>
          </section>
        </>
      )}
    </section>
  );
}

function RecordCard({
  icon,
  title,
  value,
  holder = "",
  detail = "",
  onClick,
  featured = false,
}) {
  const className = featured ? "record-card featured" : "record-card";
  const content = (
    <>
      <div className="record-card-top">
        {icon && <span className="record-icon">{icon}</span>}
        <span className="record-arrow">›</span>
      </div>
      <span className="record-title">{title}</span>
      <strong className="record-value">{value}</strong>
      {holder && <span className="record-holder">{holder}</span>}
      {detail && <span className="record-detail">{detail}</span>}
    </>
  );
  if (!holder && !detail) return <div className={className}>{content}</div>;
  return <LinkRow className={className} label={`Open ${title}`} onOpen={onClick}>{content}</LinkRow>;
}

export default RecordsPage;

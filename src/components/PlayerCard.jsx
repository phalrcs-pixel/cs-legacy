function PlayerCard({
  player,
  stats,
  updatePlayerRoundStat,
}) {
  return (
    <article className="player-card">
      <h3>{player.name}</h3>

      <label>
        Kills
        <input
          type="number"
          min="0"
          value={stats.kills}
          onChange={(event) =>
            updatePlayerRoundStat(
              player.id,
              "kills",
              Math.max(0, Number(event.target.value))
            )
          }
        />
      </label>

      <label>
        Assists
        <input
          type="number"
          min="0"
          value={stats.assists}
          onChange={(event) =>
            updatePlayerRoundStat(
              player.id,
              "assists",
              Math.max(0, Number(event.target.value))
            )
          }
        />
      </label>

      <label>
        Deaths
        <input
          type="number"
          min="0"
          value={stats.deaths}
          onChange={(event) =>
            updatePlayerRoundStat(
              player.id,
              "deaths",
              Math.max(0, Number(event.target.value))
            )
          }
        />
      </label>
    </article>
  );
}

export default PlayerCard;
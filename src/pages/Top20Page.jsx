import { useEffect, useRef, useState } from "react";
import Top20Card from "../top20/Top20Card.jsx";
import "../top20/page.css";

export default function Top20Page({ place, setPlace, onHome, onOpenPlayer, onOpenTeam, onOpenMatch }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const cardRef = useRef(null);
  useEffect(() => {
    let gone = false;
    import("../data/top20of2026.json").then((file) => { if (!gone) setData(file.default); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);

  const player = data && (data.players.find((item) => item.place === place) || data.players.at(-1));
  const show = (value) => { setPlace(value); cardRef.current?.scrollIntoView({ block: "start", behavior: "instant" }); };

  return (
    <main className="app public-page-v17 t20p">
      <button type="button" className="secondary-button t20p-home" onClick={onHome}>← Home</button>
      <header className="t20p-head">
        <h1>Top 20 players of 2026</h1>
        <p>Pick a player to see their year.</p>
        <button type="button" className="t20p-play" onClick={() => setPlace(null)}>Play the countdown</button>
      </header>

      {failed && <p className="t20p-failed" role="alert">The Top 20 could not load. Check your connection and try again.</p>}
      {player && <div ref={cardRef} className="t20p-card">
        <Top20Card key={player.place} player={player} year={data.year} onOpenPlayer={onOpenPlayer} onOpenTeam={onOpenTeam} onOpenMatch={onOpenMatch} />
        <nav className="t20p-step" aria-label="Next and previous player">
          <button type="button" className="secondary-button" disabled={player.place === 20} onClick={() => show(player.place + 1)}>{player.place === 20 ? "Start of the list" : `← #${player.place + 1} ${data.players[player.place].name}`}</button>
          <button type="button" className="secondary-button" disabled={player.place === 1} onClick={() => show(player.place - 1)}>{player.place === 1 ? "That is number one" : `#${player.place - 1} ${data.players[player.place - 2].name} →`}</button>
        </nav>
      </div>}

      {data && <section className="t20p-list" aria-label="All 20 players">
        <h2>The full list</h2>
        <ol>{[...data.players].reverse().map((item) => <li key={item.place}>
          <button type="button" className={item === player ? "is-open" : ""} aria-current={item === player ? "true" : undefined} onClick={() => show(item.place)}><b>#{item.place}</b><span><strong>{item.name}</strong><small>{item.team}</small></span></button>
        </li>)}</ol>
      </section>}

      {data && <section className="t20p-rules">
        <h2>How the list was made</h2>
        <p>It covers every 2026 match up to the World Championship final. The order is 45% individual performance, 20% individual awards (MVPs, EVPs and all-star picks), 15% rating at the World Championship, Masters and MLT, 10% playoff rating, 5% maps played and 5% strength of opponents. Team trophies are shown on the cards but earn no points. The Season Top 20 uses different weights, so the two can differ.</p>
        <p>Players needed {data.minimumMaps} maps, or {data.mvpMinimumMaps} if they won an event MVP. {data.qualified} qualified, and a number like #3 beside a stat is the player's place among those with enough maps for that stat.</p>
        <p>Season 1 maps use the original rating and Season 2 maps use the 3.0-style rating, as on the rest of the site.</p>
      </section>}
    </main>
  );
}

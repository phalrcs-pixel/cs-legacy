// This file exports slide builders, so its small local components cannot fast refresh.
/* oxlint-disable react/only-export-components */
import { Action, Count, Figure, Figures, Lead, Note, Rows } from "./parts.jsx";
import "./personal.css";

// ---------- words and numbers ----------
const num = (value) => Number(value).toLocaleString("en-US");
const count = (value, one, many = `${one}s`) => `${num(value)} ${value === 1 ? one : many}`;
const ordinal = (value) => {
  const tens = value % 100;
  return `${value}${tens > 10 && tens < 14 ? "th" : ["th", "st", "nd", "rd"][value % 10] || "th"}`;
};
const times = (value) => (value === 1 ? "once" : value === 2 ? "twice" : `${num(value)} times`);
const standing = (rank, pool) => {
  const percent = Math.ceil((100 * rank) / pool);
  return rank > 10 && percent <= 50 ? `Top ${percent}%` : ordinal(rank);
};
// Saved scores put the winner first.
const ownScore = (game) => (game.won ? game.score : game.score.split("-").reverse().join("-"));
const place = (game) => [game.event, game.stage].filter(Boolean).join(", ");
const splitYear = (name) => {
  const found = /^(.*\S)\s+(\d{4})$/.exec(name);
  return found ? { club: found[1], year: found[2] } : { club: name, year: "" };
};

// Rough Arial Black widths, so one long word never leaves the slide.
const letter = (char) => (/[iljtfrI.|' -]/.test(char) ? 0.46 : /[mwMW@]/.test(char) ? 1.02 : /[A-Z]/.test(char) ? 0.82 : 0.69);
const widest = (text) => Math.max(...String(text).split(/\s+/).map((word) => [...word].reduce((sum, char) => sum + letter(char), 0)));
function Fit({ children, max = 80, share = 100, className = "", d = 0, as: Tag = "h2" }) {
  const size = Math.min(40, (share / widest(children)) * 0.98).toFixed(1);
  return <Tag className={`wp-fit w-in ${className}`} style={{ "--fit": `min(${max}px, ${size}cqw)`, "--d": d }}>{children}</Tag>;
}

const slide = (id, theme, seconds, content) => ({ id, theme, seconds, content: <div className={`wp wp-${id}`}>{content}</div> });

// ---------- drawings ----------
const Radar = () => (
  <svg className="wp-radar" viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="100" cy="100" r="98" className="wp-radar-disc" />
    <circle cx="100" cy="100" r="66" /><circle cx="100" cy="100" r="33" />
    <path d="M100 2v196M2 100h196" />
    <path d="M100 100 60 12A98 98 0 0 1 140 12Z" className="wp-radar-view" />
    <circle cx="100" cy="100" r="8" className="wp-radar-me" />
    <circle cx="66" cy="124" r="6" className="wp-radar-mate" /><circle cx="131" cy="136" r="6" className="wp-radar-mate" />
    <circle cx="112" cy="52" r="6" className="wp-radar-foe" />
  </svg>
);
const GUNS = {
  "AK-47": "M4 30 34 22h34l4-6h42l3 5h38v-7h4v7h27v5h-27v3h-42l-6 4h-13c1 10 5 18 12 25l-13 6c-8-9-12-20-12-31h-9l-8 18H54l6-19H40L8 44Z",
  M4A4: "M4 20h34v5h22v-6h12l3-9h28l3 9h38v5h16v-8h5v8h25v5h-25v3h-24v6h-35l2 25H92l-3-25H76l-7 17H55l5-18H38l-4 8H4Z",
  AWP: "M4 27 40 20h26v-5H56V6h62v9H82v5h44v5h68v5h-68v5H97v12H81V35H70l-9 14H46l4-13-22 4-8 11H4Z",
};
const Gun = ({ name }) => <svg className="wp-gun" viewBox="0 0 198 64" aria-hidden="true"><path d={GUNS[name] || GUNS["AK-47"]} /></svg>;
const Crosshair = () => <svg className="wp-crosshair" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><path d="M12 1v7M12 16v7M1 12h7M16 12h7" /></svg>;
const Cup = () => <svg className="wp-cup" viewBox="0 0 48 48" aria-hidden="true"><path d="M12 4h24v5h8v6c0 7-4 11-10 12-2 4-4 6-7 7v5h8v6H13v-6h8v-5c-3-1-5-3-7-7C8 26 4 22 4 15V9h8Zm0 10H9v1c0 3 1 5 3 6Zm24 0v7c2-1 3-3 3-6v-1Z" /></svg>;

// One block for every map, wins first.
const Blocks = ({ wins, total }) => (
  <div className="wp-blocks w-in" style={{ "--d": 2 }} role="img" aria-label={`${count(wins, "win")}, ${count(total - wins, "loss", "losses")}`}>
    {Array.from({ length: total }, (_, index) => <i key={index} className={index < wins ? "is-win" : ""} style={{ "--i": index }} />)}
  </div>
);
const WinLoss = ({ wins, losses }) => <p className="wp-winloss w-in" style={{ "--d": 3 }}><b>{count(wins, "win")}</b><span>{count(losses, "loss", "losses")}</span></p>;

// Types the bomb code, then reveals the title.
const Reveal = ({ name, title, tagline }) => (
  <>
    <p className="wp-code-line w-in">{name}, your title is being armed.</p>
    <div className="wp-bomb w-in" aria-hidden="true">
      <div className="wp-bomb-screen">{[..."7355608"].map((digit, index) => <i key={index} style={{ "--i": index }}>{digit}</i>)}</div>
      <div className="wp-bomb-fuse"><i /></div>
    </div>
    <div className="wp-verdict">
      {title.split(" ").reduce((lines, word) => {
        if (/^the$/i.test(lines.at(-1) || "")) lines[lines.length - 1] += ` ${word}`;
        else lines.push(word);
        return lines;
      }, []).map((line, index) => <strong key={line} style={{ "--fit": `min(66px, ${(98 / Math.max(widest(title), [...line].reduce((sum, char) => sum + letter(char), 0))).toFixed(1)}cqw)`, "--i": index }}><span>{line}</span></strong>)}
    </div>
    <p className="wp-tagline">{tagline}</p>
  </>
);

const Card = ({ name, label, title, stats, children }) => (
  <>
    <article className="wp-card w-in">
      <header><Fit max={46} share={86} as="h2">{name}</Fit>{label && <p>{label}</p>}</header>
      <p className="wp-card-title">{title}</p>
      <dl>{stats.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
      <footer>CS Legacy 2026 Wrapped</footer>
    </article>
    <div className="wp-actions">{children}</div>
  </>
);

// ---------- player ----------
function yearLine({ maps, wins }) {
  if (!wins) return "The wins are saving themselves for next year.";
  if (wins === maps) return "Not a single loss. Suspicious, but legal.";
  if (wins * 2 > maps) return "More good days than bad ones.";
  if (wins * 2 === maps) return "Perfectly balanced.";
  return "Character building, mostly.";
}
function levelLine(player, pool, qualify) {
  if (!player.ratingRank) return `Rating ranks start at ${qualify} maps, so this one stays off the table.`;
  const place = `${ordinal(player.ratingRank)} of ${pool} ranked players by rating.`;
  return player.ratingRank === 1 ? `${place} Nobody did it better.` : place;
}

export function buildPlayerSlides(data, key, actions) {
  const player = Object.hasOwn(data.players, key) ? data.players[key] : null;
  if (!player) return [];
  const pool = data.ranked.players;
  const { name, best, victim, nemesis, map, weapon } = player;
  const losses = player.maps - player.wins;
  const personal = victim && nemesis && victim.key === nemesis.key;
  const [topRank, ...otherRanks] = player.ranks;
  const slides = [];

  slides.push(slide("open", "blue", 6, <>
    <div>
      <Lead>This was 2026 for</Lead>
      <Fit max={92} d={1}>{name}</Fit>
      <p className="wp-label w-in" style={{ "--d": 2 }}>{player.label}</p>
    </div>
    <Radar />
  </>));

  slides.push(slide("year", "sand", 7, <>
    <p className="wp-giant w-in"><strong><Count value={player.maps} /></strong><span>{player.maps === 1 ? "map" : "maps"} played</span></p>
    <Blocks wins={player.wins} total={player.maps} />
    <WinLoss wins={player.wins} losses={losses} />
    <Note>{yearLine(player)}</Note>
  </>));

  slides.push(slide("level", "ink", 7, <>
    <Lead>The number everyone checks first</Lead>
    <p className="wp-giant wp-giant-accent w-in" style={{ "--d": 1 }}><strong><Count value={player.rating} digits={2} /></strong><span>average rating</span></p>
    <Note>{levelLine(player, pool, data.qualify)}</Note>
    <table className="wp-board w-in" style={{ "--d": 3 }}>
      <thead><tr><th>ADR</th><th>K/D</th><th>KAST</th></tr></thead>
      <tbody><tr><td>{player.adr.toFixed(1)}</td><td>{player.kd.toFixed(2)}</td><td>{player.kast.toFixed(1)}%</td></tr></tbody>
    </table>
  </>));

  if (topRank) {
    const pin = (rank) => ({ "--at": `${(100 * (rank - 1)) / Math.max(1, pool - 1)}%` });
    slides.push(slide("ranks", "bone", 8, <>
      <Lead>{topRank.rank <= pool / 2 ? "Where they stood out" : "Their best spot in the table"}</Lead>
      <div className="wp-toprank w-in" style={{ "--d": 1 }}>
        <strong>{standing(topRank.rank, pool)}</strong>
        <span>{standing(topRank.rank, pool).startsWith("Top") ? "" : `of ${pool} `}in {topRank.label === "Rating" ? "rating" : topRank.label}</span>
      </div>
      <ul className="wp-ladder">
        {[topRank, ...otherRanks].map((item, index) => (
          <li key={item.label} className="w-in" style={{ "--d": index + 2 }}>
            <p><span>{item.label === "Rating" ? "rating" : item.label}</span><b>{ordinal(item.rank)}</b></p>
            <div aria-hidden="true"><i style={pin(item.rank)} /></div>
          </li>
        ))}
      </ul>
      <p className="wp-ends w-in" style={{ "--d": 6 }}><span>1st</span><span>{ordinal(pool)}</span></p>
    </>));
  } else {
    const each = (value) => (value / player.maps).toFixed(1);
    slides.push(slide("average", "bone", 7, <>
      <Lead>Ranks need {data.qualify} maps. So here is their average map instead.</Lead>
      <ul className="wp-average">
        {[[player.kills, "kills"], [player.deaths, "deaths"], [player.assists, "assists"]].map(([value, label], index) => (
          <li key={label} className="w-in" style={{ "--d": index + 1 }}><strong>{each(value)}</strong><span>{label}</span></li>
        ))}
      </ul>
      <Note>Small sample. We are not judging.</Note>
    </>));
  }

  slides.push(slide("best", "red", 8, <>
    <Lead>{best.won ? "Their best game" : "Their best game, and it still ended in a loss"}</Lead>
    <div className="wp-match w-in" style={{ "--d": 1 }}>
      <p className="wp-match-rating"><strong>{best.rating.toFixed(2)}</strong><span>rating</span></p>
      <p className="wp-match-score"><b>{ownScore(best)}</b><span>{best.won ? "Won" : "Lost"} on {best.map}</span><span>vs {best.opponent}</span></p>
      <dl>{[["Kills", best.kills], ["Deaths", best.deaths], ["ADR", best.adr.toFixed(1)]].map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
    </div>
    <Note>{place(best)}. {best.date}.</Note>
    {player.matchId && <Action onClick={() => actions.openMatch(player.matchId)}>Open the match</Action>}
  </>));

  const duel = (mine, other, d) => (
    <button type="button" className="wp-feed w-in" style={{ "--d": d }} onClick={() => actions.openPlayer(other.key)} aria-label={`Open ${other.name}, ${other.label}`}>
      <span className="wp-feed-row"><b className={mine ? "is-me" : ""}>{mine ? name : other.name}</b><Crosshair /><b className={mine ? "" : "is-me"}>{mine ? other.name : name}</b></span>
    </button>
  );
  if (personal) {
    slides.push(slide("duels", "ink", 7, <>
      <p className="wp-say w-in">It was personal</p>
      <Lead>Nobody died to them more than {victim.name}. And nobody killed them more than {victim.name}.</Lead>
      <div className="wp-versus w-in" style={{ "--d": 2 }}><div><strong>{num(victim.kills)}</strong><span>kills</span></div><div><strong>{num(nemesis.kills)}</strong><span>deaths</span></div></div>
      {duel(true, victim, 3)}
      <Note>{victim.label}</Note>
    </>));
  } else if (victim || nemesis) {
    slides.push(slide("duels", "ink", 8, <>
      {victim && <section>
        <Lead>Favourite victim</Lead>
        <p className="wp-times w-in"><strong>{num(victim.kills)}</strong><span>{victim.kills === 1 ? "kill" : "kills"} on {victim.name}<small>{victim.label}</small></span></p>
        {duel(true, victim, 1)}
      </section>}
      {nemesis && <section>
        <Lead>Nemesis</Lead>
        <p className="wp-times wp-times-bad w-in" style={{ "--d": 3 }}><strong>{num(nemesis.kills)}</strong><span>{nemesis.kills === 1 ? "death" : "deaths"} to {nemesis.name}<small>{nemesis.label}</small></span></p>
        {duel(false, nemesis, 4)}
      </section>}
    </>));
  }

  const lit = Math.round(weapon.share / 5);
  slides.push(slide("map", "green", 6, <>
    <section>
      <Lead>Happiest on</Lead>
      <Fit max={88} d={1}>{map.map}</Fit>
      <Note>{map.maps === 1 ? `A ${map.rating.toFixed(2)} rating on the one map they played there.` : `A ${map.rating.toFixed(2)} average rating over ${map.maps} maps there.`}</Note>
      <Figures><Figure label="Won there">{map.wins}</Figure><Figure label="Lost there">{map.maps - map.wins}</Figure></Figures>
    </section>
  </>));

  slides.push(slide("loadout", "bone", 7, <>
    <Lead>Weapon of choice</Lead>
    <section className="wp-weapon">
      <Gun name={weapon.name} />
      <p className="wp-weapon-name w-in" style={{ "--d": 3 }}><strong>{weapon.name}</strong><span>{count(weapon.kills, "kill")}</span></p>
      <div className="wp-mag w-in" style={{ "--d": 4 }} aria-hidden="true">{Array.from({ length: 20 }, (_, index) => <i key={index} className={index < lit ? "is-lit" : ""} />)}</div>
      <Note>{weapon.share}% of their {count(player.kills, "kill")}.</Note>
    </section>
  </>));

  const honours = [
    [player.eventMvps, "event MVP", "event MVPs"], [player.mvps, "match MVP", "match MVPs"],
  ].filter(([value]) => value > 0);
  const bigRounds = [
    [player.aces, "ace", "aces"], [player.clutches, "clutch won", "clutches won"],
  ].filter(([value]) => value > 0);
  if (player.trophies.length || honours.length) {
    slides.push(slide("honours", "sand", 8, <>
      <p className="wp-say w-in">{player.trophies.length ? count(player.trophies.length, "trophy", "trophies") : "For the shelf"}</p>
      {player.trophies.length > 0 && <ul className="wp-shelf">{player.trophies.map((event, index) => <li key={event} className="w-in" style={{ "--d": index + 1 }}><Cup /><b>{event}</b></li>)}</ul>}
      {honours.length > 0 && <ul className={`wp-medals wp-medals-${honours.length}`}>{honours.map(([value, one, many], index) => <li key={one} className="w-in" style={{ "--d": index + 3 }}><strong>{num(value)}</strong><span>{value === 1 ? one : many}</span></li>)}</ul>}
    </>));
  }
  if (bigRounds.length) {
    slides.push(slide("rounds", "red", 7, <>
      <p className="wp-say w-in">When it was all on them</p>
      <ul className={`wp-medals wp-medals-${bigRounds.length}`}>{bigRounds.map(([value, one, many], index) => <li key={one} className="w-in" style={{ "--d": index + 1 }}><strong>{num(value)}</strong><span>{value === 1 ? one : many}</span></li>)}</ul>
      {player.clutchBest > 0 && <Note>Hardest clutch won: one against {["", "one", "two", "three", "four", "five"][player.clutchBest]}.{player.clutchBest >= 4 ? " Yes, really." : ""}</Note>}
    </>));
  }

  slides.push(slide("title", "blue", 9, <Reveal name={name} title={player.title} tagline={player.tagline} />));

  slides.push(slide("end", "ink", 9, <Card name={name} label={player.label} title={player.title} stats={[
    ["Rating", player.rating.toFixed(2)], ["Kills", num(player.kills)],
    ["Maps", num(player.maps)], ["Wins", num(player.wins)],
    ["Best map", map.map], ["Weapon", weapon.name],
  ]}>
    <Action onClick={() => actions.openTeam(player.team)}>See {player.team}</Action>
    <Action onClick={() => actions.openPicker()}>Pick someone else</Action>
  </Card>));
  return slides;
}

// ---------- team ----------
function recordLine(team) {
  if (!team.mapWins) return "The first win will feel incredible.";
  if (team.mapWins === team.maps) return "They never lost a map.";
  if (team.streak >= 3) return `Their best run was ${team.streak} series wins in a row.`;
  if (team.comebacks) return `${count(team.comebacks, "win")} came from six or more rounds down.`;
  return team.mapWins * 2 >= team.maps ? "Solid work." : "Learning experiences, every one.";
}
const record = ({ wins, losses }) => `${wins}-${losses}`;
const winRate = ({ wins, losses }) => wins / Math.max(1, wins + losses);

function mapPair(team) {
  const { bestMap, worstMap } = team;
  if (!bestMap) return [];
  if (!team.mapWins) return [["Still waiting for a win on", bestMap]];
  if (!bestMap.wins) return [["Toughest map", worstMap || bestMap]];
  if (!worstMap || winRate(worstMap) === winRate(bestMap)) return [["Go-to map", bestMap]];
  return [["Strongest map", bestMap], ["Weakest map", worstMap]];
}

export function buildTeamSlides(data, name, actions) {
  const team = Object.hasOwn(data.teams, name) ? data.teams[name] : null;
  if (!team) return [];
  const pool = data.ranked.teams;
  const { club, year } = splitYear(team.name);
  const { prey, nemesis, bestWin, trophies, roster } = team;
  const slides = [];

  slides.push(slide("team-open", "red", 6, <>
    <div>
      <Lead>This was 2026 for</Lead>
      <Fit max={76} d={1}>{club}</Fit>
    </div>
    {year && <p className="wp-lineup w-in" style={{ "--d": 3 }}><span>{year === "2026" ? "This year's line-up" : `The ${year} line-up`}</span><strong aria-hidden="true">{year}</strong></p>}
  </>));

  slides.push(slide("team-record", "blue", 7, <>
    <p className="wp-giant wp-giant-accent w-in"><strong>{record({ wins: team.mapWins, losses: team.maps - team.mapWins })}</strong><span>map record</span></p>
    <Blocks wins={team.mapWins} total={team.maps} />
    <Note>{recordLine(team)}</Note>
    <Figures>
      <Figure label="Series won">{team.seriesWins} of {team.series}</Figure>
      <Figure label="Round record">{team.roundsWon}-{team.roundsLost}</Figure>
    </Figures>
  </>));

  if (trophies.length) {
    slides.push(slide("team-trophies", "sand", 7, <>
      <p className="wp-say w-in">{trophies.length === 1 ? "They won the whole thing" : `${trophies.length} trophies in one year`}</p>
      <ul className="wp-podium">{trophies.map((event, index) => <li key={event} className="w-in" style={{ "--d": index + 1 }}><Cup /><b>{event}</b></li>)}</ul>
      <Note>{trophies.length === 1 ? "Champions. Dust the shelf." : "They are going to need a bigger shelf."}</Note>
    </>));
  } else if (bestWin) {
    slides.push(slide("team-win", "sand", 7, <>
      <Lead>Their biggest win</Lead>
      <p className="wp-giant w-in" style={{ "--d": 1 }}><strong>{bestWin.score}</strong><span>on {bestWin.map}</span></p>
      <Fit max={38} d={2} as="p">{`vs ${bestWin.opponent}`}</Fit>
      <Note>{place(bestWin)}. {bestWin.date}.</Note>
      {bestWin.id && <Action onClick={() => actions.openMatch(bestWin.id)}>Open the match</Action>}
    </>));
  }

  slides.push(slide("team-maps", "blue", 8, <>
    <div className="wp-maps">{mapPair(team).map(([label, item], index) => (
      <section key={label} className="w-in" style={{ "--d": index }}><p>{label}</p><div><strong>{item.map}</strong><b>{record(item)}</b></div></section>
    ))}</div>
    <Note>Maps won and lost there.</Note>
  </>));

  slides.push(slide("team-sides", "ink", 7, <>
    <Lead>Rounds won, by side</Lead>
    <ul className="wp-sides">{[["T side", "t"], ["CT side", "ct"], ["Pistols", "pistols"]].map(([label, id], index) => (
      <li key={id} className={`wp-side-${id} w-in`} style={{ "--d": index + 2, "--w": `${team[id]}%` }}>
        <p><b>{label}</b>{team.ranks[id] && <span>{ordinal(team.ranks[id])} of {pool}</span>}<strong>{team[id]}%</strong></p>
        <div aria-hidden="true"><i /></div>
      </li>
    ))}</ul>
  </>));

  slides.push(slide("team-roster", "bone", 8, <>
    <p className="wp-say w-in">{roster.length === 5 ? "The five" : "The line-up"}</p>
    <Rows rows={roster.map((item) => ({ key: item.key, title: item.name, detail: count(item.maps, "map"), value: item.rating.toFixed(2), onClick: () => actions.openPlayer(item.key) }))} />
    <Note>Average rating. Tap a name for more.</Note>
  </>));

  if (prey || nemesis) {
    const rival = (label, item, d) => (
      <button type="button" className="wp-rival w-in" style={{ "--d": d }} onClick={() => actions.openTeam(item.name)}>
        <span>{label}</span><strong>{item.name}</strong>
        <b>{record(item)}</b>
      </button>
    );
    slides.push(slide("team-rivals", "green", 8, <>
      {prey ? rival(prey.wins > 1 && prey.wins > prey.losses ? "Favourite opponent" : prey.wins > prey.losses ? "Got the better of" : "Traded wins with", prey, 0) : <p className="wp-say w-in">Nobody was an easy one</p>}
      {nemesis ? rival(nemesis.losses > 1 && nemesis.losses > nemesis.wins ? "Nemesis" : nemesis.losses > nemesis.wins ? "Came up short against" : "Never quite shook off", nemesis, 2) : <p className="wp-say w-in">No nemesis. Nobody beat them.</p>}
      <Note>{[prey && `Beat ${splitYear(prey.name).club} ${times(prey.wins)}`, nemesis && `${prey ? "lost" : "Lost"} to ${splitYear(nemesis.name).club} ${times(nemesis.losses)}`].filter(Boolean).join(", ")}. Series, not maps.</Note>
    </>));
  }

  slides.push(slide("team-title", "red", 9, <Reveal name={club} title={team.title} tagline={team.tagline} />));

  const top = roster[0];
  slides.push(slide("team-end", "ink", 9, <Card name={club} label={year && `${year} line-up`} title={team.title} stats={[
    ["Maps won", `${team.mapWins} of ${team.maps}`], ["Series won", `${team.seriesWins} of ${team.series}`],
    ["Trophies", num(trophies.length)], ["Rounds won", num(team.roundsWon)],
    ...(top ? [["Top rated", top.name], ["Rating", top.rating.toFixed(2)]] : []),
  ]}>
    {top && <Action onClick={() => actions.openPlayer(top.key)}>See {top.name}</Action>}
    <Action onClick={() => actions.openPicker()}>Pick someone else</Action>
  </Card>));
  return slides;
}

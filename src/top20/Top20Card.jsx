import { EventLink, LinkedText, TeamLink } from "../components/SiteLinks.jsx";
import { playerPicture } from "../site/art.js";
import { PhotoFrom, TeamTag } from "../site/parts.jsx";
import "./card.css";

const show = (item) => `${item.value.toFixed(item.digits)}${item.unit}`;
const versusAverage = (fill) => (fill > 50 ? "above average" : fill < 50 ? "below average" : "average");

function Events({ names }) {
  if (!names?.length) return <p className="t20-none">None this year</p>;
  return <ul className="t20-events">{names.map((name) => <li key={name}><EventLink name={name} /></li>)}</ul>;
}

// The player's own seven stats as a shape, each corner named with its number. The dashed ring is average.
function StatShape({ bars }) {
  const point = (index, reach) => {
    const angle = (index / bars.length) * 2 * Math.PI - Math.PI / 2;
    return [100 + reach * Math.cos(angle), 100 + reach * Math.sin(angle)].map((value) => value.toFixed(1));
  };
  const ordered = [bars.at(-1), ...bars.slice(0, -1)]; // Rating points straight up.
  const points = ordered.map((bar, index) => point(index, 12 + bar.fill * 0.6));
  return (
    <svg className="t20-shape" viewBox="-66 -14 332 230">
      <circle className="t20-shape-rim" cx="100" cy="100" r="72" />
      {ordered.map((bar, index) => { const [x, y] = point(index, 72); return <line key={bar.label} className="t20-shape-spoke" x1="100" y1="100" x2={x} y2={y} />; })}
      <polygon className="t20-shape-fill" points={points.map((pair) => pair.join(",")).join(" ")} />
      <circle className="t20-shape-average" cx="100" cy="100" r="42" />
      {points.map(([x, y], index) => <circle key={ordered[index].label} className={index ? "t20-shape-dot" : "t20-shape-dot is-rating"} cx={x} cy={y} r={index ? 2.5 : 4.5} />)}
      {ordered.map((bar, index) => {
        const [x, y] = point(index, 82).map(Number);
        const side = Math.abs(x - 100) < 12 ? "middle" : x > 100 ? "start" : "end";
        const top = index === 0 ? y - 16 : y > 160 ? y + 6 : y - 4;
        return <text key={bar.label} className={index ? undefined : "is-rating"} x={x} y={top} textAnchor={side}>{bar.label}<tspan x={x} dy="16">{show(bar)}</tspan></text>;
      })}
    </svg>
  );
}

export default function Top20Card({ player, year, onOpenPlayer, onOpenTeam, onOpenMatch }) {
  const { place, name, team, role, maps, kills, reason, bars, notable, bestEvent, bestMap } = player;
  const photo = playerPicture(name, team);
  return (
    <article className="t20-card" aria-labelledby={`t20-name-${place}`}>
      <div className="t20-grid">
        <div className={place > 9 ? "t20-poster is-long" : "t20-poster"} aria-hidden="true">
          <div className={photo ? `t20-photo ${photo.wide ? "is-other-year" : ""}` : "t20-photo is-logo"}>{photo ? <><img src={photo.src} alt="" /><PhotoFrom from={photo.from} /></> : <TeamTag name={team} size="is-bare" />}</div>
          <StatShape bars={bars} />
          <p className="t20-key">Each corner is one stat, and further out is better. The dashed ring is the average qualified player.</p>
          <div className="t20-place"><span>#{place}</span></div>
        </div>

        <header className="t20-head">
          <h2 id={`t20-name-${place}`} className="t20-name" style={{ "--t20-letters": Math.max(5, name.length) }}>
            <span className="t20-sr">Number {place} of {year}: </span>{name}
          </h2>
          <p className="t20-details"><strong><TeamLink name={team} /></strong><span>{role}</span><span>{maps} maps</span><span>{kills.toLocaleString("en-US")} kills</span></p>
          <p className="t20-reason"><LinkedText>{reason}</LinkedText></p>
          <div className="t20-actions">
            <button type="button" className="t20-button is-main" onClick={() => onOpenPlayer?.(player.key)}>{name}&apos;s profile</button>
            <button type="button" className="t20-button" onClick={() => onOpenTeam?.(team)}>{team}</button>
          </div>
        </header>

        <div className="t20-honours">
          <div className="t20-awards">
            <section><h3>MVP awards</h3><Events names={player.mvps} /></section>
            <section><h3>EVP awards</h3><Events names={player.evps} /></section>
          </div>
          <section>
            <h3>Notable team achievements</h3>
            <div className="t20-podium">
              {[["1st", player.first], ["2nd", player.second], ["3rd", player.third]].map(([label, names]) => (
                <div key={label} className={`t20-step is-${label}`}><h4>{label}</h4><Events names={names} /></div>
              ))}
            </div>
          </section>
        </div>

        <section className="t20-stats">
          <h3>Personal stats</h3>
          <div className="t20-bars">
            <div className="t20-average" aria-hidden="true"><span>Average</span></div>
            <ul>{bars.map((bar, index) => (
              <li key={bar.label} className={index === bars.length - 1 ? "is-rating" : undefined}>
                <span>{bar.label}</span>
                <span className="t20-track" aria-hidden="true"><i style={{ width: `${bar.fill}%`, animationDelay: `${index * 50}ms` }} /></span>
                <b>{show(bar)}<span className="t20-sr">, {versusAverage(bar.fill)}</span></b>
              </li>
            ))}</ul>
          </div>
        </section>

        <section className="t20-notable">
          <h3>Notable stats</h3>
          {notable?.length
            ? <ul>{notable.map((item) => <li key={item.label}><span><b>{show(item)}</b> {item.label} <em className={item.rank === 1 ? "is-first" : undefined}>(#{item.tied ? "T" : ""}{item.rank})</em></span></li>)}</ul>
            : <p className="t20-none">None this year</p>}
          <p className="t20-note">Brackets show the rank among qualified players with enough maps for that stat. T means tied.</p>
        </section>

        <div className="t20-best">
          <section>
            <h3>Best event</h3>
            {bestEvent
              ? <><p className="t20-best-title"><EventLink name={bestEvent.name} /></p><p><b>{bestEvent.rating.toFixed(2)}</b> rating over {bestEvent.maps} maps</p></>
              : <p className="t20-none">None this year</p>}
          </section>
          <section>
            <h3>Best map</h3>
            {bestMap
              ? <>
                <p className="t20-best-title">{bestMap.map}, {bestMap.score} against <TeamLink name={bestMap.opponent} /></p>
                <p><b>{bestMap.rating.toFixed(2)}</b> rating, {bestMap.kills} kills and {bestMap.deaths} deaths{bestMap.event && <> at <EventLink name={bestMap.event} /></>}</p>
                {bestMap.matchId && <button type="button" className="t20-button" onClick={() => onOpenMatch?.(bestMap.matchId)}>Open this match</button>}
              </>
              : <p className="t20-none">None this year</p>}
          </section>
        </div>
      </div>
    </article>
  );
}

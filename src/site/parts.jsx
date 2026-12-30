import { teamLook } from "./teamLook.js";
import "./site.css";

// The team's broadcast tag. It only repeats the name beside it, so screen readers skip it.
export function TeamTag({ name, size = "" }) {
  const { tag, background, color } = teamLook(name);
  return <i className={`team-tag ${size}`.trim()} style={{ background, color }} aria-hidden="true">{tag}</i>;
}

// One map as it was played: a block for every round, on the winner's row, with a gap at half-time.
export function RoundStrip({ match }) {
  const [first, second] = match?.teams || [];
  const rounds = (match?.rounds || []).filter((round) => round.winnerTeamId);
  if (!first || !second || !rounds.length) return null;
  const won = (team) => rounds.filter((round) => round.winnerTeamId === team.id).length;
  return (
    <div className="round-strip" role="img" aria-label={`Round by round: ${first.name} won ${won(first)}, ${second.name} won ${won(second)}`} style={{ "--first": teamLook(first.name).background, "--second": teamLook(second.name).background, "--rounds": rounds.length }}>
      {rounds.map((round, index) => <i key={round.number ?? index} className={`${round.winnerTeamId === first.id ? "is-first" : "is-second"} ${index === 15 ? "is-half" : ""}`} style={{ gridColumn: index + 1 }} />)}
    </div>
  );
}

export const SectionHead = ({ title, action, onAction }) => (
  <header className="site-head"><h2>{title}</h2>{action && <button type="button" className="site-more" onClick={onAction}>{action}</button>}</header>
);

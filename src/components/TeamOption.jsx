import { emptySpotLabel } from "../utils/rosterCompleteness.js";

// A saved team in a drop-down. Teams with an empty spot stay visible but can't be chosen.
export default function TeamOption({ team, players }) {
  const label = emptySpotLabel(team, players);
  return <option value={team.id} disabled={Boolean(label)}>{label ? `${team.name} (${label.toLowerCase()})` : team.name}</option>;
}

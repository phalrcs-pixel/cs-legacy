import { useMemo, useState } from "react";
import { buildCsBotConsoleCommandGroups } from "../utils/csConsoleSetup.js";

// The commands that set up a match in the game, ready to copy.
export default function BotConsoleCommands({ match, teamOneSide, setTeamOneSide }) {
  const [copyStatus, setCopyStatus] = useState("");
  const groups = useMemo(() => buildCsBotConsoleCommandGroups(match, teamOneSide), [match, teamOneSide]);
  const [ct, t] = teamOneSide === "t" ? [match.teams[1], match.teams[0]] : match.teams;

  async function copy(group) {
    try {
      await navigator.clipboard.writeText(group.command);
      setCopyStatus(`copied:${group.id}:${group.command}`);
    } catch {
      setCopyStatus(`error:${group.id}:${group.command}`);
    }
  }

  return (
    <div className="new-match-console-card">
      <div className="new-match-console-sides">
        <div>
          <span>CT</span>
          <strong>{ct.name}</strong>
        </div>
        <button type="button" onClick={() => setTeamOneSide(teamOneSide === "ct" ? "t" : "ct")}>
          Swap sides
        </button>
        <div>
          <span>T</span>
          <strong>{t.name}</strong>
        </div>
      </div>
      <p className="new-match-console-instructions">
        Copy and paste each block separately, in order. This keeps every command within the CS console text limit.
      </p>
      <div className="new-match-console-blocks">
        {groups.map((group, index) => (
          <div className="new-match-console-block" key={group.id}>
            <div className="new-match-console-block-heading">
              <div>
                <span>STEP {index + 1}</span>
                <strong>{group.label}</strong>
              </div>
              <button type="button" onClick={() => copy(group)} disabled={!group.command}>
                {copyStatus === `copied:${group.id}:${group.command}` ? "✓ Copied" : `Copy ${group.label}`}
              </button>
            </div>
            <textarea
              value={group.command}
              readOnly
              rows={group.id === "settings" ? 2 : 5}
              aria-label={`${group.label} console command`}
              onFocus={(event) => event.target.select()}
            />
            {copyStatus === `error:${group.id}:${group.command}` && (
              <p className="new-match-console-status">Select this block and copy it manually.</p>
            )}
          </div>
        ))}
      </div>
      <small className="new-match-console-note">Uses the saved internal bot profile names. Do not paste the next block until the previous one runs.</small>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { getCsgoReaderStatus } from "../services/csgoLogClient.js";
import { gameControlProblem } from "../utils/automaticMatches.js";

const COUNTDOWN_SECONDS = 15;

// Shown on every admin page while automatic matches are on and no match is running.
export function NextMatchCountdown({ next, ready, onStart, onPause }) {
  const [seconds, setSeconds] = useState(COUNTDOWN_SECONDS);
  const actions = useRef({});
  useEffect(() => { actions.current = { onStart, onPause }; });

  useEffect(() => {
    if (!ready) return undefined;
    const end = Date.now() + COUNTDOWN_SECONDS * 1000;
    const display = window.setInterval(() => setSeconds(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 500);
    // One single timer starts the match: behind a full-screen game, browsers run repeating timers only once a minute.
    const start = window.setTimeout(async () => {
      let problem;
      try {
        problem = gameControlProblem(await getCsgoReaderStatus());
      } catch {
        problem = "The companion app could not be checked.";
      }
      if (problem) actions.current.onPause(problem);
      else actions.current.onStart();
    }, COUNTDOWN_SECONDS * 1000);
    return () => {
      window.clearInterval(display);
      window.clearTimeout(start);
    };
  }, [ready, next.series.id]);

  return (
    <div className="auto-match-bar" role="status">
      <span>{ready ? `Next match in ${seconds}s` : "Waiting for the last result to save"}</span>
      <strong>{next.series.team1.name} vs {next.series.team2.name}</strong>
      <button type="button" onClick={() => onPause("")}>Pause</button>
    </div>
  );
}

export function AutomaticMatchesControl({ on, message, onChange }) {
  return (
    <section className="auto-match-control">
      <div>
        <strong>Automatic matches</strong>
        <p>{on ? "The next match in the bracket starts by itself after each result is saved." : "Turn this on to play the bracket without starting each match yourself."}</p>
        {message && <p className="auto-match-problem" role="alert">{message}</p>}
      </div>
      <button type="button" aria-pressed={on} onClick={() => onChange(!on)}>{on ? "Pause" : "Turn on"}</button>
    </section>
  );
}

// What the companion is doing with the match on the Live Match page.
export function GameLaunchStatus({ launch, control, started, onLaunch }) {
  const mine = control?.requestId && control.requestId === launch?.id;
  // After the first round only a problem is worth showing.
  const stopped = mine && control.state === "stopped";
  if (!control?.enabled || (started && !stopped)) return null;
  return (
    <section className="auto-match-control">
      <div>
        <strong>CS:GO</strong>
        <p role="status">{mine ? control.message : launch ? "Waiting for the companion app." : "The companion app can load this match in the game for you."}</p>
      </div>
      {!started && (!launch || (mine && control.state !== "starting")) && <button type="button" onClick={onLaunch}>{launch ? "Load again" : "Load in the game"}</button>}
    </section>
  );
}

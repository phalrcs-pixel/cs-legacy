import { useMemo, useRef, useState } from "react";
import FutureTournamentManager from "./FutureTournamentManager.jsx";
import InviteMixes from "./InviteMix.jsx";
import { useFieldInvites } from "../hooks/useFieldInvites.js";
import { MapPhoto, TeamTag } from "../site/parts.jsx";
import { QUALIFICATION_SCOPES, canFinalizeAutomaticInvites, canLockTournamentField, needsEightTeams, normalizeFutureTournament, qualificationFieldProgress } from "../utils/qualificationEngine.js";
import { DEFAULT_SETTINGS, TEAM_COUNTS, TOURNAMENT_PRESETS, buildTournament, freeTournamentName, futureEventsAfterCreating, getTournamentPlan, linkedReward, openFutureEvents } from "../utils/tournamentPlan.js";
import { emptySpotLabel, emptySpotReason, isTeamPlayable } from "../utils/rosterCompleteness.js";
import { defaultTournamentRewards } from "../utils/tournamentRewards.js";
import { TOURNAMENT_TIERS } from "../utils/tournamentTier.js";
import "../site/builder.css";

const FORMATS = [["single-elimination", "Knockout"], ["double-elimination", "Double elimination"], ["groups-playoffs", "Groups, then playoffs"], ["swiss", "Swiss, then playoffs"]];
const POINTS = [["champion", "Champion"], ["runnerUp", "Runner-up"], ["semifinal", "Top 4"], ["quarterfinal", "Top 8"], ["participation", "Everyone else"]];
const smallestField = (tier) => TOURNAMENT_TIERS.find((item) => item.id === tier)?.minimumTeams || 4;
const shuffled = (list) => list.map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);

const Pick = ({ label, value, options, onChange }) => (
  <div className="tb-pick" role="group" aria-label={label}><span>{label}</span><div>
    {options.map(([id, text]) => <button type="button" key={id} aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>)}
  </div></div>
);
const Select = ({ label, value, options, onChange }) => (
  <label className="site-field">{label}<select value={value} onChange={(event) => onChange(event.target.value)}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
);
const BestOf = ({ label, value, onChange }) => <Select label={label} value={value} options={[1, 3, 5].map((count) => [count, `Best of ${count}`])} onChange={(next) => onChange(Number(next))} />;

// The order teams were put in by hand: seeds, or places in each group.
function TeamOrder({ teams, setTeams, groupSize }) {
  const [dragged, setDragged] = useState(-1);
  const swap = (from, to) => {
    if (from < 0 || to < 0 || to >= teams.length || from === to) return;
    const next = [...teams];
    [next[from], next[to]] = [next[to], next[from]];
    setTeams(next);
  };
  const size = groupSize || teams.length;
  return <div className={`tb-order ${groupSize ? "is-groups" : ""}`}>{Array.from({ length: Math.ceil(teams.length / size) }, (_, group) => (
    <div key={group}>
      {groupSize && <h4>Group {String.fromCharCode(65 + group)}</h4>}
      <ol>{teams.slice(group * size, (group + 1) * size).map((team, slot) => {
        const index = group * size + slot;
        return <li key={team.id} draggable className={dragged === index ? "is-dragged" : ""} onDragStart={() => setDragged(index)} onDragEnd={() => setDragged(-1)} onDragOver={(event) => event.preventDefault()} onDrop={() => { swap(dragged, index); setDragged(-1); }}>
          <i>{slot + 1}</i><TeamTag name={team.name} size="is-small" /><strong>{team.name}</strong>
          <button type="button" disabled={!index} aria-label={`Move ${team.name} up`} onClick={() => swap(index, index - 1)}>↑</button>
          <button type="button" disabled={index === teams.length - 1} aria-label={`Move ${team.name} down`} onClick={() => swap(index, index + 1)}>↓</button>
        </li>;
      })}</ol>
    </div>
  ))}</div>;
}

export default function TournamentBuilder({ seasonStore, setSeasonStore, setTournament, teamDatabase = [], playerDatabase = [], matchHistory = [], tournamentHistory = [], powerRankingSnapshots = [] }) {
  const futureTournaments = seasonStore?.futureTournaments || [];
  const { ratingRows, fillField } = useFieldInvites({ seasonStore, teamDatabase, playerDatabase, matchHistory, tournamentHistory, powerRankingSnapshots });
  const [draft, setDraft] = useState(null);
  const [teams, setTeams] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [target, setTarget] = useState({ id: "", scope: "champion", passDown: true });
  const nameRef = useRef(null), teamsRef = useRef(null), optionsRef = useRef(null);

  // Best rated first, so the strongest teams are at hand.
  const ranked = useMemo(() => {
    const place = new Map(ratingRows.map((row) => [row.team.id, row.rank]));
    return teamDatabase.map((team) => ({ team, rank: place.get(team.id) || 0 })).sort((a, b) => (a.rank || 999) - (b.rank || 999) || a.team.name.localeCompare(b.team.name));
  }, [ratingRows, teamDatabase]);

  // A team with an empty spot can be seen here but not chosen.
  const playable = useMemo(() => teamDatabase.filter((team) => isTeamPlayable(team, playerDatabase)), [teamDatabase, playerDatabase]);

  const open = (next, chosen = []) => { setDraft(next); setTeams(chosen); setSearch(""); setError(""); setTarget({ id: "", scope: "champion", passDown: true }); window.scrollTo(0, 0); };
  const startPreset = (preset) => open({ event: null, name: freeTournamentName(preset.name, [...tournamentHistory, ...futureTournaments].map((item) => item.name)), count: preset.teams, tier: preset.tier, format: preset.format, seeding: preset.seeding, settings: { ...preset.settings }, rewards: defaultTournamentRewards(preset.tier) });
  const startPlanned = (planned) => {
    try {
      const event = canLockTournamentField(planned) ? normalizeFutureTournament(planned) : fillField(planned);
      const chosen = event.slots.map((slot) => teamDatabase.find((team) => team.id === slot.team?.id) || teamDatabase.find((team) => team.name === slot.team?.name)).filter(Boolean);
      const format = event.plannedFormat || "single-elimination";
      open({ event, name: event.name, count: event.fieldSize, tier: event.tier, format, seeding: "elo", settings: { ...DEFAULT_SETTINGS }, rewards: defaultTournamentRewards(event.tier), leftOut: chosen.filter((team) => !playable.includes(team)) }, chosen.filter((team) => playable.includes(team)));
    } catch (problem) { setError(problem.message); }
  };

  if (!draft) {
    const planned = openFutureEvents(futureTournaments, tournamentHistory).map((event) => {
      const progress = qualificationFieldProgress(event);
      const waiting = [...new Set((event.slots || []).filter((slot) => !slot.team && slot.sourceFutureEventId).map((slot) => futureTournaments.find((other) => other.id === slot.sourceFutureEventId)?.name))].filter(Boolean);
      return { event, ready: canLockTournamentField(event) || canFinalizeAutomaticInvites(event), note: waiting.length ? `Waiting for ${waiting.join(" and ")}` : `${progress.filled} of ${event.fieldSize} teams are in` };
    });
    return <div className="tb">
      {error && <p className="tb-error" role="alert">{error}</p>}
      {planned.length > 0 && <section>
        <h2>Next in your season</h2>
        <div className="tb-planned">{planned.map(({ event, ready, note }) => <article key={event.id}>
          <div><h3>{event.name}</h3><p>{event.tier}-Tier, {event.fieldSize} teams. {ready ? "The teams are decided." : `${note}.`}</p></div>
          {ready && <button type="button" className="ctl-button is-main" onClick={() => startPlanned(event)}>Set it up</button>}
        </article>)}</div>
      </section>}
      <section>
        <h2>{planned.length ? "Or start something new" : "Choose a tournament"}</h2>
        <div className="tb-presets">{TOURNAMENT_PRESETS.map((preset) => <button type="button" key={preset.id} className="on-photo" onClick={() => startPreset(preset)}>
          <MapPhoto map={preset.map} /><b>{preset.teams}<small> teams</small></b><strong>{preset.label}</strong><span>{preset.about}</span>
        </button>)}</div>
      </section>
      <InviteMixes seasonStore={seasonStore} setSeasonStore={setSeasonStore} tournamentHistory={tournamentHistory} />
      {setSeasonStore && <details className="tb-more"><summary>Plan a tournament for later</summary>
        <FutureTournamentManager seasonStore={seasonStore} setSeasonStore={setSeasonStore} teamDatabase={teamDatabase} playerDatabase={playerDatabase} matchHistory={matchHistory} tournamentHistory={tournamentHistory} powerRankingSnapshots={powerRankingSnapshots} onConfigure={startPlanned} />
      </details>}
    </div>;
  }

  const { event, name, count, tier, format, seeding, settings, rewards } = draft;
  const change = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const set = (key, value) => setDraft((current) => ({ ...current, settings: { ...current.settings, [key]: value } }));
  // A choice that rules another one out moves that one along, so nothing is ever greyed out.
  const changeCount = (next) => {
    const nextTier = next < smallestField(tier) ? "B" : tier;
    change({ count: next, tier: nextTier, rewards: nextTier === tier ? rewards : defaultTournamentRewards(nextTier), format: next < 8 && needsEightTeams(format) ? "single-elimination" : format, seeding: next < 8 && seeding === "manual-groups" ? "manual" : seeding, settings: next < 16 ? { ...settings, groupSize: 4, advancePerGroup: Math.min(2, settings.advancePerGroup) } : settings });
    setTeams((current) => current.slice(0, next));
  };
  const changeTier = (next) => change({ tier: next, rewards: defaultTournamentRewards(next), count: event ? count : Math.max(count, smallestField(next)) });
  const changeFormat = (next) => change({ format: next, count: needsEightTeams(next) && !event ? Math.max(count, 8) : count, seeding: next !== "groups-playoffs" && seeding === "manual-groups" ? "manual" : seeding });

  const plan = getTournamentPlan(count, format, settings);
  const groups = format === "groups-playoffs", isGsl = settings.groupFormat === "gsl";
  const swiss = format === "swiss";
  const double = format === "double-elimination" || ((groups || swiss) && settings.playoffFormat === "double-elimination");
  const isIn = (team) => teams.some((chosen) => chosen.id === team.id);
  const missing = count - teams.length;
  const fill = (list) => setTeams((current) => [...current, ...list.filter((team) => !current.some((chosen) => chosen.id === team.id))].slice(0, count));
  const shown = ranked.filter(({ team }) => team.name.toLowerCase().includes(search.trim().toLowerCase()));
  const targets = openFutureEvents(futureTournaments, tournamentHistory).filter((other) => other.id !== event?.id && other.status !== "Field Locked");
  const linked = linkedReward(event, futureTournaments);

  const problem = !name.trim() ? ["Add a name", nameRef] : missing > 0 ? [`Pick ${missing} more team${missing === 1 ? "" : "s"}`, teamsRef] : !plan.valid ? ["Change the group settings", optionsRef] : null;
  const create = () => {
    if (problem) {
      const place = problem[1].current;
      if (place.tagName === "DETAILS") place.open = true;
      place.scrollIntoView({ block: "center" });
      if (place.tagName === "INPUT") place.focus();
      return;
    }
    const scope = QUALIFICATION_SCOPES.find((item) => item.id === target.scope) || QUALIFICATION_SCOPES[0];
    const goal = targets.find((other) => other.id === target.id);
    const created = buildTournament({
      id: crypto.randomUUID(), name, tier, teams, format, seedingMode: seeding, settings, rewards, event, futureTournaments,
      ratings: Object.fromEntries(ratingRows.map((row) => [row.team.name.trim().toLowerCase(), row.score])),
      reward: goal ? { targetTournamentId: goal.id, targetTournamentName: goal.name, scope: scope.id, placement: scope.label, slotsAwarded: scope.slots, allowPassDown: target.passDown } : null,
      createdAt: new Date().toLocaleString(),
    });
    setTournament(created);
    if (setSeasonStore && (created.futureEventId || created.qualificationReward)) setSeasonStore((current) => ({ ...current, futureTournaments: futureEventsAfterCreating(current.futureTournaments, created) }));
    window.scrollTo(0, 0);
  };

  return <div className="tb is-setup">
    <button type="button" className="site-back" onClick={() => open(null)}>Choose another tournament</button>
    <section className="tb-basics">
      <label className="tb-name">Tournament name<input ref={nameRef} type="text" value={name} placeholder="Name your tournament" onChange={(input) => change({ name: input.target.value })} /></label>
      {!event && <Pick label="Teams" value={count} options={TEAM_COUNTS.map((size) => [size, size])} onChange={changeCount} />}
      <Pick label="Format" value={format} options={FORMATS} onChange={changeFormat} />
      <Pick label="Tier" value={tier} options={TOURNAMENT_TIERS.map((item) => [item.id, item.id])} onChange={changeTier} />
      <p className="tb-note">{TOURNAMENT_TIERS.find((item) => item.id === tier)?.subtitle}. The champion gets {rewards.placementPoints.champion} season points.{linked && ` The ${linked.placement.toLowerCase()} go${linked.slotsAwarded === 1 ? "es" : ""} to ${linked.targetTournamentName}.`}</p>
    </section>

    <section ref={teamsRef}>
      <div className="tb-teams-head"><h2>Teams <span>{teams.length} of {count}</span></h2>
        <div className="ctl-row">
          <button type="button" className="ctl-button" disabled={missing <= 0} onClick={() => fill(ranked.map(({ team }) => team).filter((team) => playable.includes(team)))}>Add the best rated</button>
          <button type="button" className="ctl-button" disabled={missing <= 0} onClick={() => fill(shuffled(playable))}>Add at random</button>
          <button type="button" className="ctl-button" disabled={!teams.length} onClick={() => setTeams([])}>Clear</button>
        </div>
      </div>
      {(draft.leftOut || []).map((team) => <p className="tb-error" key={team.id}>{emptySpotReason(team, playerDatabase)} Pick another team for its place.</p>)}
      {playable.length < count && <p className="tb-error">You have {playable.length} teams with a full roster, so pick a smaller size or add more teams first.</p>}
      <input className="tb-search" type="search" aria-label="Find a team" placeholder="Find a team" value={search} onChange={(input) => setSearch(input.target.value)} />
      <div className="tb-teams">{shown.map(({ team, rank }) => <button type="button" key={team.id} aria-pressed={isIn(team)} disabled={!isIn(team) && (missing <= 0 || !playable.includes(team))} title={emptySpotReason(team, playerDatabase) || undefined} onClick={() => setTeams((current) => isIn(team) ? current.filter((chosen) => chosen.id !== team.id) : [...current, team])}>
        <TeamTag name={team.name} /><strong>{team.name}</strong>{!playable.includes(team) ? <small>{emptySpotLabel(team, playerDatabase)}</small> : rank > 0 && <small>Rated #{rank}</small>}
      </button>)}</div>
      {!shown.length && <p className="tb-note">No team has that name.</p>}
    </section>

    {["manual", "manual-groups"].includes(seeding) && teams.length > 0 && <section>
      <h2>{seeding === "manual" ? "Seeds" : "Groups"}</h2>
      <TeamOrder teams={teams} setTeams={setTeams} groupSize={seeding === "manual-groups" ? plan.groupSize : 0} />
    </section>}

    <details className="tb-more" ref={optionsRef}><summary>More options</summary>
      <div className="tb-grid">
        <Select label="Who plays whom" value={seeding} onChange={(next) => change({ seeding: next })} options={[["elo", "Seeded by rating"], ["rating-pots", "Drawn from rating pots"], ["random", "Random draw"], ["manual", "I set the seeds"], ...(groups ? [["manual-groups", "I set the groups"]] : [])]} />
        {groups && <>
          <Select label="Group games" value={settings.groupFormat} onChange={(next) => change({ settings: { ...settings, groupFormat: next, ...(next === "gsl" ? { groupSize: 4, advancePerGroup: 2 } : {}) } })} options={[["round-robin", "Everyone plays everyone"], ["gsl", "Out after two defeats"]]} />
          {!isGsl && <Select label="Group size" value={settings.groupSize} onChange={(next) => change({ settings: { ...settings, groupSize: Number(next), advancePerGroup: Number(next) === 4 ? Math.min(2, settings.advancePerGroup) : settings.advancePerGroup } })} options={[[4, "4 teams"], ...(count >= 16 ? [[8, "8 teams"]] : [])]} />}
          {!isGsl && <Select label="Teams that go through" value={settings.advancePerGroup} onChange={(next) => set("advancePerGroup", Number(next))} options={[[1, "Top 1"], [2, "Top 2"], ...(Number(settings.groupSize) === 8 ? [[4, "Top 4"]] : [])]} />}
        </>}
        {(groups || swiss) && <Select label="Playoffs" value={settings.playoffFormat} onChange={(next) => set("playoffFormat", next)} options={FORMATS.slice(0, 2)} />}
      </div>
      <h3>Match length</h3>
      <div className="tb-grid">
        {groups && !isGsl && <BestOf label="Group games" value={settings.groupBestOf} onChange={(next) => set("groupBestOf", next)} />}
        {groups && isGsl && [["groupOpeningBestOf", "Group openers"], ["groupWinnersBestOf", "Group winners' match"], ["groupEliminationBestOf", "Group elimination match"], ["groupDeciderBestOf", "Group decider"]].map(([key, label]) => <BestOf key={key} label={label} value={settings[key]} onChange={(next) => set(key, next)} />)}
        {swiss && <BestOf label="Swiss matches" value={settings.swissBestOf} onChange={(next) => set("swissBestOf", next)} />}
        {swiss && <BestOf label="To go through or stay in" value={settings.swissDecidingBestOf} onChange={(next) => set("swissDecidingBestOf", next)} />}
        <BestOf label="Early rounds" value={settings.earlyBestOf} onChange={(next) => set("earlyBestOf", next)} />
        <BestOf label="Quarterfinals" value={settings.quarterfinalBestOf} onChange={(next) => set("quarterfinalBestOf", next)} />
        <BestOf label="Semifinals" value={settings.semifinalBestOf} onChange={(next) => set("semifinalBestOf", next)} />
        {double && <BestOf label="Lower bracket" value={settings.losersBestOf} onChange={(next) => set("losersBestOf", next)} />}
        <BestOf label={double ? "Grand final" : "Final"} value={settings[double ? "grandFinalBestOf" : "finalBestOf"]} onChange={(next) => set(double ? "grandFinalBestOf" : "finalBestOf", next)} />
      </div>
      <p className="tb-note">A best of 1 counts half as much for team ratings.</p>
      <h3>Season points</h3>
      <div className="tb-grid is-numbers">
        {POINTS.map(([key, label]) => <label className="site-field" key={key}>{label}<input type="number" min="0" value={rewards.placementPoints[key]} onChange={(input) => change({ rewards: { ...rewards, placementPoints: { ...rewards.placementPoints, [key]: Number(input.target.value) || 0 } } })} /></label>)}
        {[["seriesWin", "Each series won"], ["mapWin", "Each map won"]].map(([key, label]) => <label className="site-field" key={key}>{label}<input type="number" min="0" value={rewards[key]} onChange={(input) => change({ rewards: { ...rewards, [key]: Number(input.target.value) || 0 } })} /></label>)}
      </div>
      {!linked && targets.length > 0 && <>
        <h3>Places in a later tournament</h3>
        <div className="tb-grid">
          <Select label="Tournament" value={target.id} onChange={(id) => setTarget({ ...target, id })} options={[["", "None"], ...targets.map((other) => [other.id, other.name])]} />
          {target.id && <Select label="Who earns a place" value={target.scope} onChange={(scope) => setTarget({ ...target, scope })} options={QUALIFICATION_SCOPES.map((scope) => [scope.id, scope.label])} />}
        </div>
        {target.id && <label className="ctl-check"><input type="checkbox" checked={target.passDown} onChange={(input) => setTarget({ ...target, passDown: input.target.checked })} />If a team already has a place, give it to the next best team</label>}
      </>}
    </details>

    <div className="tb-bar"><p><strong>{count} teams, {plan.valid ? `${plan.series} series` : "not a full bracket"}</strong><span>{plan.valid ? plan.summary : "Change the group size or who goes through"}</span></p>
      <button type="button" className={`ctl-button ${problem ? "" : "is-main"}`} onClick={create}>{problem ? problem[0] : "Create tournament"}</button>
    </div>
  </div>;
}

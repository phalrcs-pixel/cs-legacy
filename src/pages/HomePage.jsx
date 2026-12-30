import { TeamLink } from "../components/SiteLinks.jsx";
import { AdminTools } from "../site/adminParts.jsx";

// What the admin needs first. The public home page follows underneath it.
function HomePage({ setPage, hasSavedMatch, loadMatch, onStartNewMatch, tournament = null, seasonStore = null, backendSync = null }) {
  const season = (seasonStore?.seasons || []).find((item) => item.id === seasonStore?.activeSeasonId);
  const next = [...(tournament?.groupStage?.groups || []), ...(tournament?.rounds || [])].flatMap((stage) => stage.matches || [])
    .find((series) => series.team1 && series.team2 && series.status !== "Completed");
  return (
    <div className="home-desk"><AdminTools title={tournament?.name || "Ready for the next event"}>
      <dl className="ad-facts">
        <div><dt>Next series</dt><dd>{next ? <><TeamLink name={next.team1.name} /> against <TeamLink name={next.team2.name} /></> : "Nothing left to play"}</dd></div>
        <div><dt>Season</dt><dd>{season?.name || "No active season"}</dd></div>
        <div><dt>Database</dt><dd>{backendSync?.enabled ? backendSync.status?.state || "Checking" : "Only on this device"}</dd></div>
      </dl>
      <div className="ad-row">
        {hasSavedMatch && <button type="button" className="ad-button is-main" onClick={loadMatch}>Resume match</button>}
        <button type="button" className={`ad-button ${hasSavedMatch ? "" : "is-main"}`} onClick={() => (onStartNewMatch ? onStartNewMatch() : setPage("new-match"))}>New match</button>
        <button type="button" className="ad-button" onClick={() => setPage("tournament")}>{tournament ? "Open tournament" : "Create tournament"}</button>
        <button type="button" className="ad-button" onClick={() => setPage("test-lab")}>Testing Lab</button>
        <button type="button" className="ad-button" onClick={() => setPage("bulk-add")}>Teams & Players</button>
        <button type="button" className="ad-button" onClick={() => setPage("data-center")}>Data Center</button>
      </div>
    </AdminTools></div>
  );
}

export default HomePage;

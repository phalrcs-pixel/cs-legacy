import { Component, useEffect, useState } from "react";
import App from "../App.jsx";
import {
  getAdminSession,
  getBackendBootstrap,
  getBackendLiveMatch,
  loginAdmin,
  logoutAdmin,
} from "../services/backendClient.js";

const TRACKER_KEYS = [
  "savedCounterStrikeMatch",
  "counterStrikeMatchHistory",
  "counterStrikeTeams",
  "counterStrikePlayers",
  "counterStrikeTournament",
  "counterStrikeTournamentHistory",
  "counterStrikeActiveTournamentMatch",
  "csmtTestLab",
  "csmtSeasonStore",
  "csmtBotProfileStore",
  "csmtPowerRankingSnapshots",
];

function hydrateBrowser() {
  // Hosted Admin receives the complete database snapshot directly through
  // React bootstrap state. Do not duplicate durable history/rosters into
  // localStorage, whose small quota is not suitable for a growing database.
  TRACKER_KEYS.forEach((key) => localStorage.removeItem(key));
  localStorage.removeItem("csmtCurrentLiveSession");
}

function clearBrowserTrackerData() {
  TRACKER_KEYS.forEach((key) => localStorage.removeItem(key));
  localStorage.removeItem("csmtCurrentLiveSession");
}

function makeHostedBootstrap(backup, liveSnapshot) {
  const data = backup?.data || {};
  const live = liveSnapshot?.liveMatch || null;
  const liveCurrentMatch =
    (live?.status === "live" ||
      (live?.status === "completed" && !live?.match?.testMode && !live?.match?.ratingProtected)) &&
    live?.match
      ? {
          match: live.match,
          currentRoundIndex: Number(live.currentRoundIndex) || 0,
          savedAt: liveSnapshot?.updatedAt || live.updatedAt || "",
        }
      : null;

  return {
    serverRevision: Number(backup?.serverRevision || 0) || 0,
    data: {
      ...data,
      currentMatch: liveCurrentMatch || data.currentMatch || null,
      matchHistory: Array.isArray(data.matchHistory) ? data.matchHistory : [],
      teamDatabase: Array.isArray(data.teamDatabase) ? data.teamDatabase : [],
      playerDatabase: Array.isArray(data.playerDatabase) ? data.playerDatabase : [],
      tournamentHistory: Array.isArray(data.tournamentHistory) ? data.tournamentHistory : [],
    },
    recovery: backup?.recovery || null,
  };
}

function AdminLogin({ onLoggedIn, serverError }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(serverError || "");

  async function submit(event) {
    event.preventDefault();
    if (!password) return;
    setBusy(true);
    setError("");
    try {
      await loginAdmin(password);
      await onLoggedIn();
    } catch (loginError) {
      setError(loginError?.message || "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-auth-page">
      <section className="admin-auth-card">
        <a className="admin-back-link" href="/">← Public site</a>
        <span className="admin-auth-kicker">CS MATCH TRACKER</span>
        <h1>Admin Sign In</h1>
        <p>
          Sign in to manage matches, teams, tournaments, and the live CS:GO tracker.
        </p>
        <form onSubmit={submit}>
          <label htmlFor="admin-password">Admin password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoFocus
          />
          {error && <div className="admin-auth-error">{error}</div>}
          <button type="submit" disabled={busy || !password}>
            {busy ? "Signing in…" : "Sign In"}
          </button>
        </form>
        <small>Your password is sent only to your hosted backend over HTTPS.</small>
      </section>
    </main>
  );
}

class AdminDashboardBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error("Admin dashboard render failed:", error); }
  render() {
    if (this.state.failed) return <main className="admin-auth-page"><section className="admin-auth-card"><h1>Admin could not finish loading</h1><p>Reload the admin dashboard to try again.</p><button type="button" onClick={() => window.location.reload()}>Reload admin</button><a href="/">Return to public site</a></section></main>;
    return this.props.children;
  }
}

export default function AdminPortal() {
  const [state, setState] = useState("checking");
  const [error, setError] = useState("");
  const [bootstrap, setBootstrap] = useState(null);

  async function loadAdmin() {
    setState("loading");
    setError("");
    try {
      const session = await getAdminSession();
      if (!session?.adminEnabled) {
        setState("login");
        setError("Admin login is not configured on the server yet.");
        return;
      }
      if (!session?.authenticated) {
        setState("login");
        return;
      }

      const [backup, liveSnapshot] = await Promise.all([
        getBackendBootstrap(),
        getBackendLiveMatch().catch(() => null),
      ]);
      hydrateBrowser(backup, liveSnapshot);
      setBootstrap(makeHostedBootstrap(backup, liveSnapshot));
      setState("ready");
    } catch (loadError) {
      if (loadError?.status === 401) {
        setState("login");
      } else {
        setError(loadError?.message || "Could not load the hosted admin tracker.");
        setState("error");
      }
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function check() {
      try {
        const session = await getAdminSession();
        if (cancelled) return;
        if (!session?.adminEnabled || !session?.authenticated) {
          setState("login");
          if (!session?.adminEnabled) {
            setError("Admin login is not configured on the server yet.");
          }
          return;
        }
        const [backup, liveSnapshot] = await Promise.all([
          getBackendBootstrap(),
          getBackendLiveMatch().catch(() => null),
        ]);
        if (cancelled) return;
        hydrateBrowser(backup, liveSnapshot);
        setBootstrap(makeHostedBootstrap(backup, liveSnapshot));
        setState("ready");
      } catch (currentError) {
        if (cancelled) return;
        if (currentError?.status === 401) {
          setState("login");
        } else {
          setError(currentError?.message || "Could not connect to the hosted admin backend.");
          setState("error");
        }
      }
    }
    check();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleLogout() {
    try {
      await logoutAdmin();
    } finally {
      clearBrowserTrackerData();
      window.location.assign("/");
    }
  }

  if (state === "login") {
    return <AdminLogin onLoggedIn={loadAdmin} serverError={error} />;
  }

  if (state === "checking" || state === "loading") {
    return (
      <main className="admin-auth-page">
        <section className="admin-auth-card admin-loading-card">
          <span className="admin-auth-kicker">CS MATCH TRACKER</span>
          <h1>Loading Admin</h1>
          <p>Restoring the latest tracker state from the hosted database…</p>
        </section>
      </main>
    );
  }

  if (state === "error") {
    return (
      <main className="admin-auth-page">
        <section className="admin-auth-card">
          <span className="admin-auth-kicker">CS MATCH TRACKER</span>
          <h1>Admin Unavailable</h1>
          <div className="admin-auth-error">{error}</div>
          <button type="button" onClick={loadAdmin}>Try Again</button>
          <a className="admin-back-link" href="/">Return to public site</a>
        </section>
      </main>
    );
  }

  return (
    <div className="hosted-admin-shell">
      <div className="hosted-admin-bar">
        <div>
          <strong>HOSTED ADMIN</strong>
          <span>Database + CS:GO cloud relay</span>
        </div>
        <div className="hosted-admin-actions">
          <a href="/" target="_blank" rel="noreferrer">Public Site</a>
          <button type="button" onClick={handleLogout}>Sign Out</button>
        </div>
      </div>
      <AdminDashboardBoundary><App hostedBootstrap={bootstrap} /></AdminDashboardBoundary>
    </div>
  );
}

// Saving can stop while the rest of Admin still looks normal, so say so on every page.
export default function SyncWarning({ status, enabled }) {
  if (!enabled || !["conflict", "offline"].includes(status?.state)) return null;
  const conflict = status.state === "conflict";
  return (
    <div className={`admin-sync-warning ${conflict ? "conflict" : "offline"}`} role="alert">
      <div>
        <strong>{conflict ? "Your changes are not being saved" : "Admin cannot reach the database"}</strong>
        <span>
          {conflict
            ? "The database was updated somewhere else after this page loaded. Reload to continue; anything changed since the last save must be entered again. Finished maps are stored separately and are safe."
            : "Changes on this page are not saved yet. Admin retries every few seconds, so keep this tab open."}
        </span>
      </div>
      {conflict && <button type="button" onClick={() => window.location.reload()}>Reload Admin</button>}
    </div>
  );
}

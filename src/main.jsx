import "./site/theme.js";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./App.css";
import App from "./App.jsx";
import PublicPortal from "./pages/PublicPortal.jsx";
import SpectatorPage from "./pages/SpectatorPage.jsx";
import AdminPortal from "./pages/AdminPortal.jsx";

function getSpectatorSessionId() {
  const match = window.location.pathname.match(/^\/live(?:\/([^/]+))?\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1] || "");
  } catch {
    return match[1];
  }
}

function isAdminRoute() {
  return /^\/admin(?:\/.*)?$/.test(window.location.pathname);
}

const spectatorSessionId = getSpectatorSessionId();
const isSpectatorRoute = spectatorSessionId !== null;
const hostedMode = import.meta.env.VITE_HOSTED_MODE === "true";
const publicViewerOnly = import.meta.env.VITE_PUBLIC_VIEWER_ONLY === "true";

let content;

if (isSpectatorRoute) {
  content = <SpectatorPage sessionId={spectatorSessionId || null} />;
} else if (hostedMode && isAdminRoute()) {
  content = <AdminPortal />;
} else if (hostedMode || publicViewerOnly) {
  content = <PublicPortal />;
} else {
  content = <App />;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>{content}</StrictMode>,
);

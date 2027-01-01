import {
  CSGO_ENDPOINTS,
  CSGO_STATUS_EVENT,
} from "../../shared/csgoProtocol.js";

import { openSteadyEvents } from "../utils/steadyEvents.js";

const configuredCompanionUrl = String(
  import.meta.env.VITE_CSGO_COMPANION_URL || ""
).trim();
const cloudRelayMode = import.meta.env.VITE_CSGO_RELAY_MODE === "cloud";

const companionOrigin = configuredCompanionUrl
  ? configuredCompanionUrl.replace(/\/$/, "")
  : "";

export const csgoClientConnection = Object.freeze({
  mode: cloudRelayMode
    ? "cloud-relay"
    : companionOrigin
      ? "external-companion"
      : "embedded-local",
  origin: companionOrigin || window.location.origin,
});

function endpoint(pathname) {
  if (!companionOrigin) {
    return pathname;
  }

  return `${companionOrigin}${pathname}`;
}

async function readJsonResponse(response) {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    throw new Error("CS:GO reader is not available in this build.");
  }

  const payload = await response.json();

  if (!response.ok) {
    const error = new Error(payload?.error || "CS:GO log reader request failed.");
    error.status = response.status;
    throw error;
  }

  return payload;
}

function fetchOptions(options = {}) {
  return {
    cache: "no-store",
    credentials: "include",
    ...options,
  };
}

export async function getCsgoReaderStatus() {
  const response = await fetch(endpoint(CSGO_ENDPOINTS.status), fetchOptions());
  return readJsonResponse(response);
}

export async function getCsgoLogSnapshot() {
  const response = await fetch(endpoint(CSGO_ENDPOINTS.log), fetchOptions());
  return readJsonResponse(response);
}

export async function saveCsgoLogDirectory(logDir) {
  if (cloudRelayMode) {
    throw new Error(
      "The hosted admin cannot change a folder on your PC. Configure the desktop companion on the gaming computer instead."
    );
  }

  const response = await fetch(
    endpoint(CSGO_ENDPOINTS.config),
    fetchOptions({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ logDir }),
    })
  );

  return readJsonResponse(response);
}

export async function resetCsgoLogDirectory() {
  if (cloudRelayMode) {
    throw new Error(
      "The hosted admin cannot reset a folder on your PC. Restart or reconfigure the desktop companion on the gaming computer instead."
    );
  }

  const response = await fetch(
    endpoint(CSGO_ENDPOINTS.config),
    fetchOptions({ method: "DELETE" })
  );

  return readJsonResponse(response);
}

export function subscribeToCsgoLogChanges({ onChange, onError }) {
  if (!("EventSource" in window)) {
    return null;
  }

  return openSteadyEvents(endpoint(CSGO_ENDPOINTS.events), {
    withCredentials: true,
    onSource: (source) => source.addEventListener(CSGO_STATUS_EVENT, (event) => {
      try {
        const payload = JSON.parse(event.data);
        onChange?.(payload);
      } catch (error) {
        onError?.(error);
      }
    }),
    onError: () => onError?.(new Error("Lost connection to the CS:GO companion relay.")),
  });
}

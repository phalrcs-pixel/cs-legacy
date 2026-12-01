export const CSGO_COMPANION_PROTOCOL_VERSION = 1;
export const CSGO_API_PREFIX = "/api/csgo";
export const CSGO_STATUS_EVENT = "log-status";

export const CSGO_ENDPOINTS = Object.freeze({
  status: `${CSGO_API_PREFIX}/status`,
  log: `${CSGO_API_PREFIX}/log`,
  config: `${CSGO_API_PREFIX}/config`,
  events: `${CSGO_API_PREFIX}/events`,
});

export const CSGO_SERVICE_MODES = Object.freeze({
  embedded: "embedded-vite",
  standalone: "standalone-companion",
  cloudRelay: "cloud-relay",
});

export function withCompanionMetadata(payload, serviceMode) {
  return {
    ...payload,
    companion: {
      protocolVersion: CSGO_COMPANION_PROTOCOL_VERSION,
      serviceMode,
    },
  };
}

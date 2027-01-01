import {
  CSGO_ENDPOINTS,
  CSGO_STATUS_EVENT,
  withCompanionMetadata,
} from "../shared/csgoProtocol.js";

function sendJson(res, statusCode, payload, serviceMode) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(withCompanionMetadata(payload, serviceMode)));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", (chunk) => {
      body += chunk;

      if (body.length > 1024 * 1024) {
        reject(new Error("Request body is too large."));
        req.destroy();
      }
    });

    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Request body must be valid JSON."));
      }
    });

    req.on("error", reject);
  });
}

function setCorsHeaders(res, allowedOrigin) {
  res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
}

export function createCsgoApiHandler({
  service,
  serviceMode,
  allowedOrigin = "*",
  gameState = null,
}) {
  return async function handleCsgoApi(req, res, next) {
    const requestUrl = new URL(req.url || "/", "http://127.0.0.1");

    if (!requestUrl.pathname.startsWith("/api/csgo/")) {
      if (next) {
        next();
      } else {
        sendJson(res, 404, { error: "Unknown companion endpoint." }, serviceMode);
      }
      return;
    }

    setCorsHeaders(res, allowedOrigin);

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      // The game itself posts here. Web pages on this computer do not know the secret in its settings file.
      if (requestUrl.pathname === "/api/csgo/game-state" && req.method === "POST" && gameState) {
        const accepted = gameState.accept(await readJsonBody(req));
        res.statusCode = accepted ? 200 : 403;
        res.end();
        return;
      }

      if (requestUrl.pathname === CSGO_ENDPOINTS.status && req.method === "GET") {
        sendJson(res, 200, service.getStatus(), serviceMode);
        return;
      }

      if (requestUrl.pathname === CSGO_ENDPOINTS.log && req.method === "GET") {
        sendJson(res, 200, service.getSnapshot(), serviceMode);
        return;
      }

      if (requestUrl.pathname === CSGO_ENDPOINTS.config && req.method === "POST") {
        const body = await readJsonBody(req);
        service.saveLogDir(body.logDir);
        sendJson(res, 200, service.getStatus(), serviceMode);
        return;
      }

      if (requestUrl.pathname === CSGO_ENDPOINTS.config && req.method === "DELETE") {
        service.clearSavedLogDir();
        sendJson(res, 200, service.getStatus(), serviceMode);
        return;
      }

      if (requestUrl.pathname === CSGO_ENDPOINTS.events && req.method === "GET") {
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.flushHeaders?.();

        const sendStatus = (status) => {
          const payload = withCompanionMetadata(status, serviceMode);
          res.write(`event: ${CSGO_STATUS_EVENT}\n`);
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        };

        sendStatus(service.getStatus());
        service.on("change", sendStatus);

        const heartbeat = setInterval(() => {
          res.write(": keep-alive\n\n");
        }, 15000);

        req.on("close", () => {
          clearInterval(heartbeat);
          service.off("change", sendStatus);
        });
        return;
      }

      sendJson(res, 404, { error: "Unknown CS:GO API endpoint." }, serviceMode);
    } catch (error) {
      sendJson(
        res,
        400,
        { error: error?.message || "CS:GO log service error." },
        serviceMode
      );
    }
  };
}

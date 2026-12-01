import { CsgoLogService } from "../companion/CsgoLogService.js";
import { createCsgoApiHandler } from "../companion/httpApi.js";
import { CSGO_SERVICE_MODES } from "../shared/csgoProtocol.js";

// Development adapter: Vite hosts the exact same local API contract used by
// the standalone companion. This keeps today's one-command workflow intact
// while allowing the React app to move to a public website later.
export function csgoLogPlugin() {
  let service;

  return {
    name: "csgo-local-log-reader",
    apply: "serve",

    configureServer(viteServer) {
      service = new CsgoLogService({
        rootDir: viteServer.config.root,
      });
      service.start();

      viteServer.httpServer?.once("close", () => service.stop());

      viteServer.middlewares.use(
        createCsgoApiHandler({
          service,
          serviceMode: CSGO_SERVICE_MODES.embedded,
        })
      );
    },
  };
}

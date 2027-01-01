import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { csgoLogPlugin } from "./server/csgoLogPlugin.js";

// The CS:GO log reader is a development/local-companion data source.
// The React UI and stat parser remain separate so this same front end can
// later connect to a desktop companion or hosted backend without a rewrite.

// Bot settings are only in Admin's code. The server hands out files in a "private" folder after login only.
const holdsBotSettings = (chunk) => Object.keys(chunk.modules || {}).concat(chunk.moduleIds || [])
  .some((id) => /\/src\/(App\.jsx|data\/(botProfile|legacyBotCalibration)|utils\/(botCalibration|botProfile|rosterProfileRelease))/.test(id.replace(/\\/g, "/")));

const keepBotSettingsPrivate = {
  name: "keep-bot-settings-private",
  generateBundle(_, bundle) {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type === "chunk" && holdsBotSettings(chunk) && !chunk.fileName.startsWith("assets/private/")) {
        this.error(`${chunk.fileName} would show bot settings to visitors.`);
      }
    }
  },
};

export default defineConfig({
  plugins: [react(), csgoLogPlugin(), keepBotSettingsPrivate],
  build: {
    rollupOptions: {
      output: {
        chunkFileNames: (chunk) => `assets/${holdsBotSettings(chunk) ? "private/" : ""}[name]-[hash].js`,
      },
    },
  },
});

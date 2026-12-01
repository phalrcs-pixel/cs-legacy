import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { csgoLogPlugin } from "./server/csgoLogPlugin.js";

// The CS:GO log reader is a development/local-companion data source.
// The React UI and stat parser remain separate so this same front end can
// later connect to a desktop companion or hosted backend without a rewrite.
export default defineConfig({
  plugins: [react(), csgoLogPlugin()],
});

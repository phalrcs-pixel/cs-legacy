import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const target = path.join(here, "core");

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
for (const folder of ["companion", "shared"]) {
  fs.cpSync(path.join(root, folder), path.join(target, folder), {
    recursive: true,
  });
}
console.log("Synced companion core for desktop packaging.");

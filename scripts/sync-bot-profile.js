// Copies the released bot file to public/, where the admin's "included profile" button loads it.
import fs from "node:fs";
import { BOT_PROFILE_270102 } from "../src/data/botProfile270102.js";

fs.writeFileSync(new URL("../public/botprofile-v64-era-2026-form.db", import.meta.url), BOT_PROFILE_270102);
console.log("public bot profile updated");

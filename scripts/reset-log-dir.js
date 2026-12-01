import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const target = path.join(os.homedir(), ".cs-match-tracker", "companion.json");
try {
  fs.unlinkSync(target);
  console.log("Cleared the saved CS:GO log folder. Automatic Steam detection will be used next time.");
} catch (error) {
  if (error?.code === "ENOENT") {
    console.log("No saved CS:GO log folder was set. Automatic Steam detection is already active.");
  } else {
    console.error(error?.message || error);
    process.exit(1);
  }
}

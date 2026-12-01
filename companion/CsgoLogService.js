import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { EventEmitter } from "node:events";

const LOG_EXTENSIONS = new Set([".log", ".txt"]);
const DEFAULT_POLL_MS = 500;

function uniqueExistingDirectories(paths) {
  const seen = new Set();

  return paths.filter((candidate) => {
    if (!candidate) {
      return false;
    }

    const resolved = path.resolve(candidate);
    const key = process.platform === "win32"
      ? resolved.toLowerCase()
      : resolved;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    try {
      return fs.statSync(resolved).isDirectory();
    } catch {
      return false;
    }
  });
}

function parseSteamLibraries(steamRoot) {
  const result = [steamRoot];
  const libraryFile = path.join(
    steamRoot,
    "steamapps",
    "libraryfolders.vdf"
  );

  try {
    const text = fs.readFileSync(libraryFile, "utf8");
    const pathPattern = /"path"\s+"([^"]+)"/g;
    let match = pathPattern.exec(text);

    while (match) {
      result.push(match[1].replace(/\\\\/g, "\\"));
      match = pathPattern.exec(text);
    }
  } catch {
    // A missing VDF just means Steam is not installed at this candidate.
  }

  return result;
}

function getSteamRootCandidates() {
  if (process.platform !== "win32") {
    return [
      path.join(os.homedir(), ".steam", "steam"),
      path.join(os.homedir(), ".local", "share", "Steam"),
    ];
  }

  const programFilesX86 =
    process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const programFiles =
    process.env.ProgramFiles || "C:\\Program Files";

  return [
    process.env.STEAM_DIR,
    path.join(programFilesX86, "Steam"),
    path.join(programFiles, "Steam"),
    "C:\\Steam",
    "D:\\Steam",
    "D:\\SteamLibrary",
    "E:\\SteamLibrary",
    "F:\\SteamLibrary",
  ].filter(Boolean);
}

function getAutomaticLogDirectoryCandidates() {
  const steamLibraries = [];

  getSteamRootCandidates().forEach((steamRoot) => {
    parseSteamLibraries(steamRoot).forEach((libraryRoot) => {
      steamLibraries.push(libraryRoot);
    });
  });

  const candidates = [];

  steamLibraries.forEach((libraryRoot) => {
    const common = path.join(libraryRoot, "steamapps", "common");

    candidates.push(
      path.join(common, "csgo legacy", "csgo", "logs"),
      path.join(
        common,
        "Counter-Strike Global Offensive",
        "csgo",
        "logs"
      ),
      path.join(
        common,
        "Counter-Strike Global Offensive",
        "game",
        "csgo",
        "logs"
      )
    );
  });

  return uniqueExistingDirectories(candidates);
}

function isReadableDirectory(directory) {
  try {
    return fs.statSync(directory).isDirectory();
  } catch {
    return false;
  }
}

function getLatestLogFile(logDir) {
  if (!logDir || !isReadableDirectory(logDir)) {
    return null;
  }

  let latest = null;

  try {
    const entries = fs.readdirSync(logDir, { withFileTypes: true });

    entries.forEach((entry) => {
      if (!entry.isFile()) {
        return;
      }

      const extension = path.extname(entry.name).toLowerCase();

      if (!LOG_EXTENSIONS.has(extension)) {
        return;
      }

      const fullPath = path.join(logDir, entry.name);

      try {
        const stats = fs.statSync(fullPath);

        if (!latest || stats.mtimeMs > latest.mtimeMs) {
          latest = {
            fileName: entry.name,
            filePath: fullPath,
            size: stats.size,
            modifiedAt: stats.mtime.toISOString(),
            mtimeMs: stats.mtimeMs,
          };
        }
      } catch {
        // Ignore a file that disappears while the folder is being scanned.
      }
    });
  } catch {
    return null;
  }

  return latest;
}

export class CsgoLogService extends EventEmitter {
  constructor({
    rootDir = process.cwd(),
    pollMs = DEFAULT_POLL_MS,
    configPath = path.join(rootDir, ".csgo-tracker.local.json"),
  } = {}) {
    super();
    this.rootDir = rootDir;
    this.pollMs = pollMs;
    this.configPath = configPath;
    this.timer = null;
    this.lastSignature = "";
    this.cachedStatus = null;
  }

  getSavedLogDir() {
    try {
      const config = JSON.parse(fs.readFileSync(this.configPath, "utf8"));
      return typeof config.logDir === "string" ? config.logDir.trim() : "";
    } catch {
      return "";
    }
  }

  saveLogDir(logDir) {
    const resolved = path.resolve(String(logDir || "").trim());

    if (!isReadableDirectory(resolved)) {
      throw new Error("That log folder does not exist or cannot be read.");
    }

    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });

    fs.writeFileSync(
      this.configPath,
      `${JSON.stringify({ logDir: resolved }, null, 2)}\n`,
      "utf8"
    );

    this.lastSignature = "";
    this.poll(true);
    return resolved;
  }

  clearSavedLogDir() {
    try {
      fs.unlinkSync(this.configPath);
    } catch (error) {
      if (error?.code !== "ENOENT") {
        throw error;
      }
    }

    this.lastSignature = "";
    this.poll(true);
  }

  resolveLogDir() {
    const saved = this.getSavedLogDir();

    if (saved && isReadableDirectory(saved)) {
      return {
        logDir: path.resolve(saved),
        pathSource: "saved",
      };
    }

    const envDir = String(process.env.CSGO_LOG_DIR || "").trim();

    if (envDir && isReadableDirectory(envDir)) {
      return {
        logDir: path.resolve(envDir),
        pathSource: "environment",
      };
    }

    const [automatic] = getAutomaticLogDirectoryCandidates();

    if (automatic) {
      return {
        logDir: path.resolve(automatic),
        pathSource: "automatic",
      };
    }

    return {
      logDir: "",
      pathSource: "missing",
    };
  }

  getStatus() {
    const resolved = this.resolveLogDir();
    const latest = getLatestLogFile(resolved.logDir);

    return {
      serviceAvailable: true,
      logDir: resolved.logDir,
      pathSource: resolved.pathSource,
      fileName: latest?.fileName || "",
      filePath: latest?.filePath || "",
      size: latest?.size || 0,
      modifiedAt: latest?.modifiedAt || "",
      watching: Boolean(resolved.logDir),
      hasLog: Boolean(latest),
      message: !resolved.logDir
        ? "CS:GO log folder was not found automatically."
        : !latest
          ? "Watching the CS:GO log folder. Waiting for a log file."
          : "Watching the newest CS:GO server log.",
    };
  }

  getSnapshot() {
    const status = this.getStatus();

    if (!status.logDir) {
      throw new Error("CS:GO log folder was not found.");
    }

    if (!status.filePath) {
      throw new Error("No CS:GO server log was found in the log folder yet.");
    }

    const text = fs.readFileSync(status.filePath, "utf8");

    return {
      ...status,
      text,
    };
  }

  poll(force = false) {
    const status = this.getStatus();
    const signature = [
      status.logDir,
      status.filePath,
      status.size,
      status.modifiedAt,
    ].join("|");

    this.cachedStatus = status;

    if (force || signature !== this.lastSignature) {
      this.lastSignature = signature;
      this.emit("change", status);
    }

    return status;
  }

  start() {
    if (this.timer) {
      return;
    }

    this.poll(true);
    this.timer = setInterval(() => this.poll(), this.pollMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

/**
 * pnpm android:build — cap sync + Gradle assembleDebug (Windows + Unix).
 * Loads `.env` from the repo root so CAPACITOR_SERVER_URL applies to cap sync.
 */
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const root = path.join(__dirname, "..");
require("dotenv").config({ path: path.join(root, ".env") });

const sync = spawnSync("pnpm", ["exec", "cap", "sync"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
});
if (sync.status !== 0) process.exit(sync.status ?? 1);

const gradle = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
const build = spawnSync(gradle, ["assembleDebug"], {
  cwd: path.join(root, "android"),
  stdio: "inherit",
  shell: true,
});
process.exit(build.status ?? 1);


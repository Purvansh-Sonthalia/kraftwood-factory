/**
 * pnpm android:release — bump version, cap sync, assembleDebug, copy APK to public/.
 * Download URL (after deploy): /kraftwood-factory-android.apk
 * Loads `.env` from the repo root for cap sync.
 */
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
require("dotenv").config({ path: path.join(root, ".env") });

const bump = spawnSync(process.execPath, ["scripts/bump-android-version.cjs"], {
  cwd: root,
  stdio: "inherit",
});
if (bump.status !== 0) process.exit(bump.status ?? 1);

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
if (build.status !== 0) process.exit(build.status ?? 1);

const apk = path.join(
  root,
  "android",
  "app",
  "build",
  "outputs",
  "apk",
  "debug",
  "app-debug.apk",
);
const outDir = path.join(root, "public");
const outFile = path.join(outDir, "kraftwood-factory-android.apk");

if (!fs.existsSync(apk)) {
  console.error("[android:release] APK not found:", apk);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(apk, outFile);
const st = fs.statSync(outFile);
console.log(
  `[android:release] Copied to ${path.relative(root, outFile)} (${Math.round(st.size / 1024)} KB)`,
);
console.log("[android:release] Public URL path: /kraftwood-factory-android.apk");

const vpPath = path.join(root, "android", "app", "version.properties");
const vpRaw = fs.readFileSync(vpPath, "utf8");
const codeM = vpRaw.match(/VERSION_CODE\s*=\s*(\d+)/);
const nameM = vpRaw.match(/VERSION_NAME\s*=\s*(.+)/);
const latestVersionCode = codeM ? parseInt(codeM[1], 10) : 1;
const latestVersionName = nameM ? nameM[1].trim() : `1.0.${latestVersionCode}`;
/** Same as latest: only the current APK release is supported (GET /api/app/version enforces this). */
const versionJson = {
  latestVersionCode,
  latestVersionName,
  minSupportedVersionCode: latestVersionCode,
};
const versionFile = path.join(outDir, "android-app-version.json");
fs.writeFileSync(versionFile, `${JSON.stringify(versionJson, null, 2)}\n`, "utf8");
console.log(
  `[android:release] Wrote ${path.relative(root, versionFile)} (for GET /api/app/version)`,
);

console.log(
  "[android:release] Commit android/app/version.properties (and optionally public/kraftwood-factory-android.apk) so deploys stay in sync.",
);


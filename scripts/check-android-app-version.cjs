/**
 * Compares Gradle version.properties with public/android-app-version.json
 * and env overrides — same merge as GET /api/app/version.
 *
 * pnpm android:check-version
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function readJsonFile() {
  try {
    const p = path.join(root, "public", "android-app-version.json");
    const raw = fs.readFileSync(p, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readVersionProperties() {
  try {
    const p = path.join(root, "android", "app", "version.properties");
    const raw = fs.readFileSync(p, "utf8");
    const codeM = raw.match(/VERSION_CODE\s*=\s*(\d+)/);
    const nameM = raw.match(/VERSION_NAME\s*=\s*(.+)/);
    const code = codeM ? parseInt(codeM[1], 10) : NaN;
    const name = nameM ? nameM[1].trim() : "";
    if (!Number.isFinite(code) || !name) return null;
    return { code, name };
  } catch {
    return null;
  }
}

function main() {
  console.log("Android app version check (repo + env)\n");

  const gradle = readVersionProperties();
  const file = readJsonFile();

  console.log("— android/app/version.properties (Gradle / App.getInfo().build)");
  if (gradle) {
    console.log(`  VERSION_CODE=${gradle.code}  VERSION_NAME=${gradle.name}`);
  } else {
    console.log("  (missing or unreadable)");
  }

  console.log("\n— public/android-app-version.json");
  if (file) {
    console.log(
      `  latestVersionCode=${file.latestVersionCode}  latestVersionName=${file.latestVersionName}  minSupported=${file.minSupportedVersionCode ?? "(unset)"}`,
    );
  } else {
    console.log("  (missing or unreadable)");
  }

  if (gradle && file && gradle.code !== file.latestVersionCode) {
    console.log(
      "\n  ⚠ VERSION_CODE and json latestVersionCode differ — run pnpm android:release or sync files.",
    );
  }

  let latestVersionCode =
    file?.latestVersionCode ??
    (process.env.ANDROID_LATEST_VERSION_CODE?.trim()
      ? parseInt(process.env.ANDROID_LATEST_VERSION_CODE, 10)
      : 0);
  let latestVersionName = file?.latestVersionName ?? "0.0.0";
  let minSupportedVersionCode =
    file?.minSupportedVersionCode ??
    (process.env.ANDROID_MIN_SUPPORTED_VERSION_CODE?.trim()
      ? parseInt(process.env.ANDROID_MIN_SUPPORTED_VERSION_CODE, 10)
      : 0);

  console.log("\n— Resolved (as GET /api/app/version android.*)");
  console.log(
    `  latestVersionCode=${latestVersionCode}  latestVersionName=${latestVersionName}  minSupportedVersionCode=${minSupportedVersionCode}`,
  );
  console.log("");
}

main();


/**
 * Increments VERSION_CODE and sets VERSION_NAME to 1.0.<code> in android/app/version.properties.
 * Run automatically before each android:release.
 */
const fs = require("node:fs");
const path = require("node:path");

const file = path.join(__dirname, "..", "android", "app", "version.properties");

let code = 1;
if (fs.existsSync(file)) {
  const raw = fs.readFileSync(file, "utf8");
  const m = raw.match(/VERSION_CODE\s*=\s*(\d+)/);
  if (m) code = parseInt(m[1], 10) + 1;
}

const name = `1.0.${code}`;
const contents = `# Auto-updated by scripts/bump-android-version.cjs (pnpm android:release).\nVERSION_CODE=${code}\nVERSION_NAME=${name}\n`;

fs.writeFileSync(file, contents, "utf8");
console.log(
  `[android] versionCode=${code} versionName=${name} → android/app/version.properties`,
);


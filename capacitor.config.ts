import type { CapacitorConfig } from "@capacitor/cli";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";

/** Load `.env` from the project root when Capacitor CLI reads this file (`cap sync`, etc.). */
loadEnv({ path: resolve(process.cwd(), ".env") });

const DEFAULT_SERVER_URL = "http://localhost:3001";

/**
 * WebView loads this origin. Precedence: CAPACITOR_SERVER_URL → NEXT_PUBLIC_APP_URL → default.
 * Override in `.env` (e.g. `http://10.0.2.2:3000` for Android emulator → host dev server).
 */
const serverUrl =
  process.env.CAPACITOR_SERVER_URL?.trim() ||
  process.env.NEXT_PUBLIC_APP_URL?.trim() ||
  DEFAULT_SERVER_URL;

const isCleartext = serverUrl.startsWith("http://");

const config: CapacitorConfig = {
  appId: "com.kraftwood.factory",
  appName: "Kraftwood Factory",
  webDir: "www",
  server: {
    url: serverUrl,
    cleartext: isCleartext,
  },
};

export default config;


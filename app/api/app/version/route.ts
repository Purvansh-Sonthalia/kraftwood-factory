import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Written by `pnpm android:release` to `public/android-app-version.json`. */
type PublishedAndroid = {
  latestVersionCode: number;
  latestVersionName: string;
  /** Below this versionCode the app should block until update (0 = no hard block). */
  minSupportedVersionCode?: number;
};

function readPublishedFile(): PublishedAndroid | null {
  try {
    const p = path.join(process.cwd(), "public", "android-app-version.json");
    const raw = fs.readFileSync(p, "utf8");
    return JSON.parse(raw) as PublishedAndroid;
  } catch {
    return null;
  }
}

/**
 * Native app checks this on launch to compare with `App.getInfo().build` (Android versionCode).
 * Precedence: env → `public/android-app-version.json`.
 */
export async function GET() {
  const file = readPublishedFile();

  const latestVersionCode =
    file?.latestVersionCode ??
    (process.env.ANDROID_LATEST_VERSION_CODE?.trim()
      ? parseInt(process.env.ANDROID_LATEST_VERSION_CODE, 10)
      : 0);
  const latestVersionName = file?.latestVersionName ?? "0.0.0";
  const minSupportedVersionCode =
    file?.minSupportedVersionCode ??
    (process.env.ANDROID_MIN_SUPPORTED_VERSION_CODE?.trim()
      ? parseInt(process.env.ANDROID_MIN_SUPPORTED_VERSION_CODE, 10)
      : 0);

  return NextResponse.json({
    android: {
      latestVersionCode,
      latestVersionName,
      minSupportedVersionCode,
      apkPath: "/kraftwood-factory-android.apk",
    },
  });
}


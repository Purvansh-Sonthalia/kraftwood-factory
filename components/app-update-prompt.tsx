"use client";

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useState } from "react";

import { OpenExternalUrl } from "@/lib/open-external-url";

const SESSION_DISMISS_KEY = "wf-android-update-dismissed";

type VersionPayload = {
  android: {
    latestVersionCode: number;
    latestVersionName: string;
    minSupportedVersionCode: number;
    apkPath: string;
  };
};

/**
 * Native Android app: compare `App.getInfo().build` (versionCode) with
 * `GET /api/app/version` (file + optional env override).
 */
export function AppUpdatePrompt() {
  const [mode, setMode] = useState<"block" | "soft" | null>(null);
  const [latestName, setLatestName] = useState("");
  const [latestCode, setLatestCode] = useState(0);
  const [apkPath, setApkPath] = useState("/kraftwood-factory-android.apk");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!Capacitor.isNativePlatform()) return;
    if (Capacitor.getPlatform() !== "android") return;

    let cancelled = false;
    void (async () => {
      try {
        const [info, res] = await Promise.all([
          App.getInfo(),
          fetch("/api/app/version", { credentials: "include" }).then((r) => {
            if (!r.ok) throw new Error("version");
            return r.json() as Promise<VersionPayload>;
          }),
        ]);
        if (cancelled) return;
        const a = res.android;
        if (typeof a?.latestVersionCode !== "number") return;

        const current = parseInt(String(info.build), 10) || 0;
        const min = a.minSupportedVersionCode ?? 0;
        const latest = a.latestVersionCode;

        const dismissed = (() => {
          try {
            return sessionStorage.getItem(SESSION_DISMISS_KEY);
          } catch {
            return null;
          }
        })();
        if (dismissed === String(latest)) {
          return;
        }

        setLatestName(a.latestVersionName);
        setLatestCode(latest);
        setApkPath(
          typeof a.apkPath === "string" && a.apkPath.length > 0
            ? a.apkPath
            : "/kraftwood-factory-android.apk",
        );

        if (min > 0 && current < min) {
          setMode("block");
        } else if (current < latest) {
          setMode("soft");
        }
      } catch {
        /* offline or API error */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const openApkDownload = useCallback(async () => {
    const apkUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${apkPath}`
        : apkPath;
    try {
      if (Capacitor.getPlatform() === "android") {
        await OpenExternalUrl.open({ url: apkUrl });
        return;
      }
    } catch {
      /* fall through */
    }
    window.open(apkUrl, "_blank", "noopener,noreferrer");
  }, [apkPath]);

  if (mode == null) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-overlay p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wf-update-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-lg">
        <h2
          id="wf-update-title"
          className="text-base font-semibold text-foreground"
        >
          {mode === "block" ? "Update required" : "Update available"}
        </h2>
        <p className="mt-2 text-sm text-muted">
          {mode === "block"
            ? "This version of the app is no longer supported. Install the latest APK to continue."
            : `A newer version (${latestName}) is available. Download and install the APK to update.`}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            className="flex w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
            onClick={() => void openApkDownload()}
          >
            Download APK
          </button>
          {mode === "soft" ? (
            <button
              type="button"
              className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm text-foreground transition hover:bg-elevated"
              onClick={() => {
                try {
                  sessionStorage.setItem(
                    SESSION_DISMISS_KEY,
                    String(latestCode),
                  );
                } catch {
                  /* ignore */
                }
                setMode(null);
              }}
            >
              Later
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}


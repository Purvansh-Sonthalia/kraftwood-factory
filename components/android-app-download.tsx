"use client";

import { useEffect, useState } from "react";

type MobileWeb = "android" | "ios" | "other";

function detectMobileWeb(): MobileWeb {
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return "android";
  if (/iPad|iPhone|iPod/i.test(ua)) return "ios";
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return "ios";
  return "other";
}

export function AndroidAppDownload({ className = "" }: { className?: string }) {
  const [native, setNative] = useState(false);
  const [mobileWeb, setMobileWeb] = useState<MobileWeb | null>(null);

  useEffect(() => {
    void import("@capacitor/core").then(({ Capacitor }) => {
      setNative(Capacitor.isNativePlatform());
      if (!Capacitor.isNativePlatform()) {
        const platform = Capacitor.getPlatform();
        if (platform === "android") setMobileWeb("android");
        else if (platform === "ios") setMobileWeb("ios");
        else setMobileWeb(detectMobileWeb());
      }
    });
  }, []);

  if (native || mobileWeb === null) {
    return null;
  }

  if (mobileWeb === "ios") {
    return (
      <p
        className={`text-sm font-medium text-muted ${className}`}
        role="status"
      >
        iOS app coming soon
      </p>
    );
  }

  if (mobileWeb === "android") {
    return (
      <a
        href="/kraftwood-factory-android.apk"
        download
        className={`inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50 ${className}`}
      >
        Download Kraftwood app
      </a>
    );
  }

  return null;
}


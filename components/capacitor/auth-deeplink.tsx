"use client";

import { useEffect } from "react";

import { getSupabaseClient } from "@/lib/supabase/client";

/** Handles OAuth/PKCE callbacks when running inside Capacitor (custom URL scheme). */
export function CapacitorAuthDeepLink() {
  useEffect(() => {
    let remove: (() => void) | undefined;

    void (async () => {
      const { Capacitor } = await import("@capacitor/core");
      if (!Capacitor.isNativePlatform()) {
        return;
      }
      const { App } = await import("@capacitor/app");
      const sub = await App.addListener("appUrlOpen", async ({ url }) => {
        try {
          const supabase = getSupabaseClient();
          const parsed = new URL(
            url.replace(/^com\.kraftwood\.factory:\/\//, "https://auth.local/"),
          );
          const code = parsed.searchParams.get("code");
          if (code) {
            await supabase.auth.exchangeCodeForSession(code);
            return;
          }
          if (parsed.hash.includes("access_token")) {
            await supabase.auth.getSession();
          }
        } catch {
          // Password sign-in does not use deep links; ignore malformed callbacks.
        }
      });
      remove = () => {
        void sub.remove();
      };
    })();

    return () => {
      remove?.();
    };
  }, []);

  return null;
}


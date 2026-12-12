"use client";

import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { setAuthNotice } from "@/lib/auth/session-notice";
import { hasPublicEnv } from "@/lib/env";
import { getSupabaseClient } from "@/lib/supabase/client";

type AuthContextValue = {
  loading: boolean;
  configured: boolean;
  session: Session | null;
  user: User | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = hasPublicEnv();
  const [loading, setLoading] = useState(configured);
  const [session, setSession] = useState<Session | null>(null);
  const hadSessionRef = useRef(false);

  useEffect(() => {
    if (!configured) {
      return;
    }

    const supabase = getSupabaseClient();
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        if (data.session) hadSessionRef.current = true;
        setSession(data.session);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event: AuthChangeEvent, nextSession) => {
        if (hadSessionRef.current && event === "SIGNED_OUT" && !nextSession) {
          setAuthNotice("Your session ended. Sign in again.");
        }

        if (!nextSession) {
          hadSessionRef.current = false;
          setSession(null);
          setLoading(false);
          return;
        }

        hadSessionRef.current = true;
        if (event === "TOKEN_REFRESHED") return;
        setSession(nextSession);
        setLoading(false);
      },
    );

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [configured]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    await getSupabaseClient().auth.signOut();
  }, [configured]);

  const value = useMemo(
    () => ({
      loading,
      configured,
      session,
      user: session?.user ?? null,
      signOut,
    }),
    [configured, loading, session, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

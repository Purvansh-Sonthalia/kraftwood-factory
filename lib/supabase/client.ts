import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getPublicEnv, hasPublicEnv } from "@/lib/env";

let browserClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (browserClient) {
    return browserClient;
  }

  if (!hasPublicEnv()) {
    throw new Error("Sign-in is not available. Contact your administrator.");
  }

  const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
  browserClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return browserClient;
}

import { getSupabaseClient } from "@/lib/supabase/client";

/** User JWT for Edge Functions (`verify_jwt`); not the anon/publishable key. */
export async function getAccessTokenForEdgeFunction(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    throw new Error(sessionError.message);
  }

  let session = sessionData.session;
  if (!session?.access_token) {
    throw new Error("Not signed in.");
  }

  const expiresAt = session.expires_at ?? 0;
  const secondsLeft = expiresAt - Math.floor(Date.now() / 1000);
  if (secondsLeft < 120) {
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError || !refreshed.session?.access_token) {
      throw new Error("Session expired. Sign in again.");
    }
    session = refreshed.session;
  }

  return session.access_token;
}
/** Use static process.env.* access so Next.js can inline values in the client bundle. */

export type PublicEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
};

function readSupabaseUrl() {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || undefined;
}

function readSupabaseAnonKey() {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    undefined
  );
}

export function hasPublicEnv(): boolean {
  return Boolean(readSupabaseUrl() && readSupabaseAnonKey());
}

export function getPublicEnv(): PublicEnv {
  const supabaseUrl = readSupabaseUrl();
  const supabaseAnonKey = readSupabaseAnonKey();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. Restart the dev server after updating .env.",
    );
  }

  return { supabaseUrl, supabaseAnonKey };
}

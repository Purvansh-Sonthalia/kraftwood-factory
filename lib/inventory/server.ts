import { createClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/lib/env";

export function inventoryServerClient(request: Request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const { supabaseUrl,supabaseAnonKey } = getPublicEnv();
  return createClient(supabaseUrl,supabaseAnonKey,{
    auth:{ persistSession:false,autoRefreshToken:false },
    global:{ headers:{ Authorization:authorization } },
  });
}

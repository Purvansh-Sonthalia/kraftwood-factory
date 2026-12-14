import { functionErrorMessage } from "@/lib/supabase/function-error-message";
import { getAccessTokenForEdgeFunction } from "@/lib/supabase/access-token";
import { getSupabaseClient } from "@/lib/supabase/client";

export async function invokeEdgeFunction(
  name: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const supabase = getSupabaseClient();
  const accessToken = await getAccessTokenForEdgeFunction();

  const { data, error } = await supabase.functions.invoke(name, {
    body,
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    throw new Error(await functionErrorMessage(error));
  }
  if (data && typeof data === "object" && "error" in data && data.error) {
    throw new Error(String(data.error));
  }
  return data;
}
import { invokeEdgeFunction } from "@/lib/supabase/invoke-edge-function";

export async function changeOwnPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await invokeEdgeFunction("change-own-password", {
    current_password: input.currentPassword,
    new_password: input.newPassword,
  });
}
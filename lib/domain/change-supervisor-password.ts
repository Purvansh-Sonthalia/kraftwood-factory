import { invokeEdgeFunction } from "@/lib/supabase/invoke-edge-function";

export async function changeSupervisorPassword(input: {
  membershipId: string;
  password: string;
}): Promise<void> {
  await invokeEdgeFunction("change-supervisor-password", {
    membership_id: input.membershipId,
    password: input.password,
  });
}
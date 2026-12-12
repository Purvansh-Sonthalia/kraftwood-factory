"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { loading, configured, session } = useAuth();

  useEffect(() => {
    if (loading || !configured) return;
    if (!session) router.replace("/login");
  }, [configured, loading, router, session]);

  if (!configured) {
    return (
      <Card className="mx-auto mt-16 max-w-lg">
        <CardContent className="space-y-2 text-sm">
          <p className="font-medium">Application unavailable</p>
          <p>
            Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
            in <code>.env</code>, then restart the dev server.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (loading || !session) {
    return <Spinner label="Checking session…" />;
  }

  return children;
}

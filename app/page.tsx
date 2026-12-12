"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usernameFromAuthEmail } from "@/lib/auth/login";

function Home() {
  const { user, signOut } = useAuth();
  const username = usernameFromAuthEmail(user?.email) ?? user?.email ?? "signed in";

  return (
    <div className="flex min-h-full flex-col bg-background">
      <div className="flex shrink-0 items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2">
          <BrandLogo className="h-8 w-8" />
          <span className="text-sm font-medium">Kraftwood Factory</span>
        </div>
        <ThemeToggle />
      </div>
      <div className="flex flex-1 items-center justify-center px-4 pb-12">
        <Card className="w-full max-w-lg">
          <CardHeader>
            <CardTitle>Factory</CardTitle>
            <p className="mt-1 text-sm text-muted">Signed in as {username}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted">Placeholder. Factory tools will go here.</p>
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <RequireAuth>
      <Home />
    </RequireAuth>
  );
}

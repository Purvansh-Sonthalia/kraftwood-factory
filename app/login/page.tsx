"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { AndroidAppDownload } from "@/components/android-app-download";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordField, TextField } from "@/components/ui/form-fields";
import { authEmailFromUsername, isValidUsername, normalizeUsername } from "@/lib/auth/login";
import { consumeAuthNotice } from "@/lib/auth/session-notice";
import { getSupabaseClient } from "@/lib/supabase/client";

const LoginSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(32)
    .refine((v) => isValidUsername(normalizeUsername(v)), "Invalid username"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

type LoginValues = z.infer<typeof LoginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { configured, session, loading } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const notice = consumeAuthNotice();
    if (notice) queueMicrotask(() => setAuthNotice(notice));
  }, []);

  useEffect(() => {
    if (!loading && session) router.replace("/");
  }, [loading, router, session]);

  const form = useForm<LoginValues>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { username: "", password: "" },
  });

  async function onSubmit(values: LoginValues) {
    setError(null);
    if (!configured) {
      setError("Sign-in is unavailable right now. Please try again later or contact your administrator.");
      return;
    }
    try {
      const email = authEmailFromUsername(values.username);
      const supabase = getSupabaseClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password: values.password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <div className="flex shrink-0 justify-end px-4 pt-4 pb-2">
        <ThemeToggle />
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-4 pb-12 pt-2">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <BrandLogo className="mx-auto h-16 w-16" />
            <CardTitle className="mt-3 text-2xl">Kraftwood Factory</CardTitle>
            <p className="text-sm text-muted">Sign in to continue</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {authNotice ? <Alert variant="info">{authNotice}</Alert> : null}
            {!configured ? (
              <Alert variant="warning" title="Unavailable">
                Sign-in is temporarily unavailable. Please contact your administrator.
              </Alert>
            ) : null}
            <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
              <TextField
                label="Username"
                autoComplete="username"
                disabled={!configured}
                {...form.register("username")}
              />
              <PasswordField
                label="Password"
                autoComplete="current-password"
                disabled={!configured}
                {...form.register("password")}
              />
              {error ? <Alert variant="error">{error}</Alert> : null}
              <Button type="submit" className="w-full" disabled={!configured || form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Signing in…" : "Sign in"}
              </Button>
            </form>
            {process.env.NEXT_PUBLIC_ANDROID_RELEASE === "true" && <AndroidAppDownload />}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

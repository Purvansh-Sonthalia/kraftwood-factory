"use client";

import { useEffect, useState } from "react";

import { AndroidAppDownload } from "@/components/android-app-download";
import {
  ChangeOwnPasswordModal,
  ResetSupervisorPasswordModal,
} from "@/components/auth/change-password-modal";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SelectField } from "@/components/ui/form-fields";
import { PageSection } from "@/components/ui/page-section";
import { Badge } from "@/components/ui/badge";
import { changeOwnPassword } from "@/lib/auth/change-own-password";
import { usernameFromAuthEmail } from "@/lib/auth/login";
import { changeSupervisorPassword } from "@/lib/domain/change-supervisor-password";

const PASSWORD_SUCCESS_DISMISS_MS = 8000;

import type { Org, Actor } from "@/lib/factory";
export default function SettingsPage({
  org,
  people,
}: {
  org: Org;
  people: Actor[];
}) {
  const { user } = useAuth();
  const membership = org;
  const isAdmin = org.role !== "supervisor";
  const username = usernameFromAuthEmail(user?.email ?? undefined);

  const [selfPasswordOpen, setSelfPasswordOpen] = useState(false);
  const [supervisorPasswordOpen, setSupervisorPasswordOpen] = useState(false);
  const [selectedSupervisorId, setSelectedSupervisorId] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const supervisors = people.map((p) => ({
    membershipId: p.id,
    label: p.name + " (" + p.username + ")",
  }));

  const selectedSupervisorLabel = supervisors.find(
    (s) => s.membershipId === selectedSupervisorId,
  )?.label;

  useEffect(() => {
    if (!passwordSuccess) {
      return;
    }
    const timer = window.setTimeout(
      () => setPasswordSuccess(null),
      PASSWORD_SUCCESS_DISMISS_MS,
    );
    return () => window.clearTimeout(timer);
  }, [passwordSuccess]);

  function openSelfPasswordModal() {
    setPasswordSuccess(null);
    setSelfPasswordOpen(true);
  }

  function openSupervisorPasswordModal() {
    setPasswordSuccess(null);
    setSupervisorPasswordOpen(true);
  }

  function onSupervisorSelect(value: string) {
    setSelectedSupervisorId(value);
    setPasswordSuccess(null);
  }

  return (
    <PageSection
      title="Settings"
      description="Account and organization context."
    >
      {passwordSuccess ? (
        <Alert variant="success" className="mb-6">
          {passwordSuccess}
        </Alert>
      ) : null}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              <span className="font-medium">Username:</span> {username ?? "—"}
            </p>
            <p>
              <span className="font-medium">User ID:</span>{" "}
              <span className="font-mono text-xs">{user?.id ?? "—"}</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Organization</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {membership ? (
              <>
                <p>
                  <span className="font-medium">Name:</span> {membership.name}
                </p>
                <p className="flex items-center gap-2">
                  <span className="font-medium">Role:</span>
                  <Badge variant="info">{membership.role}</Badge>
                </p>
                <p className="text-muted">
                  This app uses a single active organization per account.
                  Contact an owner to change membership.
                </p>
              </>
            ) : (
              <p className="text-muted">
                No organization membership on this account.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Security</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted">
              Update the password you use to sign in. You will need your current
              password.
            </p>
            <Button type="button" onClick={openSelfPasswordModal}>
              Change password
            </Button>
          </CardContent>
        </Card>
        {isAdmin ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Supervisor password</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted">
                  Set a new password for a supervisor account. They do not need
                  to be signed in.
                </p>

                <SelectField
                  label="Supervisor"
                  value={selectedSupervisorId}
                  onChange={(e) => onSupervisorSelect(e.target.value)}
                  disabled={supervisors.length === 0}
                >
                  <option value="">
                    {supervisors.length === 0
                      ? "No active supervisors"
                      : "Select supervisor"}
                  </option>
                  {supervisors.map((s) => (
                    <option key={s.membershipId} value={s.membershipId}>
                      {s.label}
                    </option>
                  ))}
                </SelectField>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!selectedSupervisorId}
                  onClick={openSupervisorPasswordModal}
                >
                  Set password
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Kraftwood Android app</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted">
                  Distribute the native app to supervisors and staff. After
                  publishing a new build, deploy so this download link stays
                  current.
                </p>
                {process.env.NEXT_PUBLIC_ANDROID_RELEASE === "true" ? (
                  <AndroidAppDownload />
                ) : (
                  <p>Android download pending release.</p>
                )}
                <p className="text-xs text-muted">
                  Developer: run{" "}
                  <code className="text-xs">pnpm android:release</code> locally,
                  then commit{" "}
                  <code className="text-xs">
                    public/kraftwood-factory-android.apk
                  </code>{" "}
                  and redeploy.
                </p>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>

      <ChangeOwnPasswordModal
        open={selfPasswordOpen}
        onClose={() => setSelfPasswordOpen(false)}
        onSubmit={async ({ currentPassword, newPassword }) => {
          await changeOwnPassword({ currentPassword, newPassword });
          setPasswordSuccess("Your password was updated.");
        }}
      />

      {isAdmin ? (
        <ResetSupervisorPasswordModal
          open={supervisorPasswordOpen && Boolean(selectedSupervisorId)}
          onClose={() => setSupervisorPasswordOpen(false)}
          title={`Set password — ${selectedSupervisorLabel ?? "supervisor"}`}
          onSubmit={async ({ newPassword }) => {
            await changeSupervisorPassword({
              membershipId: selectedSupervisorId,
              password: newPassword,
            });
            setPasswordSuccess(
              `Password updated for ${selectedSupervisorLabel ?? "supervisor"}.`,
            );
          }}
        />
      ) : null}
    </PageSection>
  );
}

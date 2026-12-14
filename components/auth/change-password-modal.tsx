"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EditFormModal } from "@/components/ui/edit-form-modal";
import { PasswordField } from "@/components/ui/form-fields";

const passwordMatchRefine = {
  refine: (v: { new_password: string; confirm_password: string }) =>
    v.new_password === v.confirm_password,
  message: "Passwords do not match",
  path: ["confirm_password"] as const,
};

const selfSchema = z
  .object({
    current_password: z.string().min(1, "Enter your current password"),
    new_password: z.string().min(8, "Password must be at least 8 characters"),
    confirm_password: z.string().min(1, "Confirm your new password"),
  })
  .refine(passwordMatchRefine.refine, {
    message: passwordMatchRefine.message,
    path: [...passwordMatchRefine.path],
  })
  .refine((v) => v.current_password !== v.new_password, {
    message: "New password must be different from your current password",
    path: ["new_password"],
  });

const resetSchema = z
  .object({
    new_password: z.string().min(8, "Password must be at least 8 characters"),
    confirm_password: z.string().min(1, "Confirm the new password"),
  })
  .refine(passwordMatchRefine.refine, {
    message: passwordMatchRefine.message,
    path: [...passwordMatchRefine.path],
  });

type SelfValues = z.infer<typeof selfSchema>;
type ResetValues = z.infer<typeof resetSchema>;

type ModalShellProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
};

function ModalShell({ open, title, onClose, children }: ModalShellProps) {
  return (
    <EditFormModal open={open} title={title} onClose={onClose}>
      {children}
    </EditFormModal>
  );
}

export function ChangeOwnPasswordModal({
  open,
  onClose,
  title = "Change password",
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  onSubmit: (values: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<void>;
}) {
  const form = useForm<SelfValues>({
    resolver: zodResolver(selfSchema),
    defaultValues: {
      current_password: "",
      new_password: "",
      confirm_password: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    form.reset({ current_password: "", new_password: "", confirm_password: "" });
    form.clearErrors();
  }, [open, form]);

  async function handleSubmit(values: SelfValues) {
    try {
      await onSubmit({
        currentPassword: values.current_password,
        newPassword: values.new_password,
      });
      onClose();
    } catch (err) {
      form.setError("root", {
        message: err instanceof Error ? err.message : "Could not change password.",
      });
    }
  }

  const rootError = form.formState.errors.root?.message;
  const submitting = form.formState.isSubmitting;

  return (
    <ModalShell open={open} title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={form.handleSubmit(handleSubmit)}>
        {rootError ? <Alert variant="error">{rootError}</Alert> : null}
        <PasswordField
          label="Current password"
          autoComplete="current-password"
          {...form.register("current_password")}
          error={form.formState.errors.current_password?.message}
        />
        <PasswordField
          label="New password"
          autoComplete="new-password"
          {...form.register("new_password")}
          error={form.formState.errors.new_password?.message}
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          {...form.register("confirm_password")}
          error={form.formState.errors.confirm_password?.message}
        />
        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : "Save password"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ResetSupervisorPasswordModal({
  open,
  onClose,
  title = "Set supervisor password",
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  onSubmit: (values: { newPassword: string }) => Promise<void>;
}) {
  const form = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { new_password: "", confirm_password: "" },
  });

  useEffect(() => {
    if (!open) return;
    form.reset({ new_password: "", confirm_password: "" });
    form.clearErrors();
  }, [open, form]);

  async function handleSubmit(values: ResetValues) {
    try {
      await onSubmit({ newPassword: values.new_password });
      onClose();
    } catch (err) {
      form.setError("root", {
        message: err instanceof Error ? err.message : "Could not set password.",
      });
    }
  }

  const rootError = form.formState.errors.root?.message;
  const submitting = form.formState.isSubmitting;

  return (
    <ModalShell open={open} title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={form.handleSubmit(handleSubmit)}>
        {rootError ? <Alert variant="error">{rootError}</Alert> : null}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          {...form.register("new_password")}
          error={form.formState.errors.new_password?.message}
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          {...form.register("confirm_password")}
          error={form.formState.errors.confirm_password?.message}
        />
        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : "Save password"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}
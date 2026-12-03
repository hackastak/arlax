"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import {
  fieldErrors,
  MIN_PASSWORD_LENGTH,
  resetPasswordSchema,
} from "@/lib/validation/auth";
import { FormMessage, SubmitButton, TextField } from "./ui";

export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const linkInvalid = !token || params.get("error") != null;

  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (linkInvalid) {
    return (
      <p role="alert">
        This reset link is invalid or has expired.{" "}
        <Link href="/forgot-password" className="underline">
          Request a new one
        </Link>
        .
      </p>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = resetPasswordSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await authClient.resetPassword({
      newPassword: parsed.data.password,
      token: token as string,
    });
    setPending(false);
    if (error) {
      setFormError(error.message ?? "Could not reset your password. The link may have expired.");
      return;
    }
    router.push("/sign-in?reset=1");
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField
        id="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        value={values.password}
        onChange={(v) => setValues((p) => ({ ...p, password: v }))}
        error={errors.password}
      />
      <TextField id="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" value={values.confirmPassword} onChange={(v) => setValues((p) => ({ ...p, confirmPassword: v }))} error={errors.confirmPassword} />
      <FormMessage error={formError} />
      <SubmitButton pending={pending}>Set new password</SubmitButton>
    </form>
  );
}

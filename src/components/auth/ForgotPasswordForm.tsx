"use client";

import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { fieldErrors, forgotPasswordSchema } from "@/lib/validation/auth";
import { FormMessage, SubmitButton, TextField } from "./ui";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await authClient.requestPasswordReset({
      email: parsed.data.email,
      redirectTo: "/reset-password",
    });
    setPending(false);
    if (error) {
      setFormError(error.message ?? "Something went wrong. Try again.");
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <p role="status">
        If an account exists for that email, we sent a link to reset the password. The link expires in 1 hour.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} />
      <FormMessage error={formError} />
      <SubmitButton pending={pending}>Send reset link</SubmitButton>
    </form>
  );
}

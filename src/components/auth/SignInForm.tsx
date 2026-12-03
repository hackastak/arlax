"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { safeNextPath } from "@/lib/redirect";
import { fieldErrors, signInSchema } from "@/lib/validation/auth";
import { FormMessage, SubmitButton, TextField } from "./ui";

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const [values, setValues] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const info =
    params.get("reset") === "1"
      ? "Your password was updated. Sign in with the new password."
      : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = signInSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { email, password } = parsed.data;
    const { error } = await authClient.signIn.email({
      email,
      password,
      callbackURL: "/verify-email?status=done",
    });
    setPending(false);
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        router.push(`/verify-email?email=${encodeURIComponent(email)}`);
        return;
      }
      setFormError(error.message ?? "Could not sign in. Check your email and password.");
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField id="email" label="Email" type="email" autoComplete="email" value={values.email} onChange={(v) => setValues((p) => ({ ...p, email: v }))} error={errors.email} />
      <TextField id="password" label="Password" type="password" autoComplete="current-password" value={values.password} onChange={(v) => setValues((p) => ({ ...p, password: v }))} error={errors.password} />
      <FormMessage error={formError} info={info} />
      <SubmitButton pending={pending}>Sign in</SubmitButton>
    </form>
  );
}

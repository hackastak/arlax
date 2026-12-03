"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { FormMessage } from "./ui";

export function VerifyEmailNotice() {
  const params = useSearchParams();
  const email = params.get("email");
  const done = params.get("status") === "done" && !params.get("error");
  const failed = params.get("error");

  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function resend() {
    if (!email) return;
    setPending(true);
    setError(null);
    setInfo(null);
    const { error: err } = await authClient.sendVerificationEmail({
      email,
      callbackURL: "/verify-email?status=done",
    });
    setPending(false);
    if (err) setError(err.message ?? "Could not send the email. Try again later.");
    else setInfo("Verification email sent. Check your inbox.");
  }

  if (done) {
    return (
      <div className="flex flex-col gap-3" role="status">
        <p>Your email is verified.</p>
        <Link href="/account" className="underline">
          Continue to your account
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {failed ? (
        <p role="alert" className="text-red-700">
          That verification link is invalid or has expired.
        </p>
      ) : (
        <p>
          We sent a verification link{email ? <> to <strong>{email}</strong></> : null}. Open it to finish setting up your account, then sign in.
        </p>
      )}
      {email ? (
        <button
          type="button"
          onClick={resend}
          disabled={pending}
          className="self-start rounded border border-zinc-900 px-4 py-2 font-medium focus:outline-2 focus:outline-offset-2 focus:outline-blue-700 disabled:opacity-60"
        >
          {pending ? "Sending…" : "Resend verification email"}
        </button>
      ) : (
        <p>
          <Link href="/sign-in" className="underline">
            Back to sign in
          </Link>{" "}
          to request a new link.
        </p>
      )}
      <FormMessage error={error} info={info} />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = { title: "Reset your password | Tiger Lacrosse" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-bold">Reset your password</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <ForgotPasswordForm />
      </Suspense>
      <p className="text-sm"><Link href="/sign-in" className="underline">Back to sign in</Link></p>
    </>
  );
}

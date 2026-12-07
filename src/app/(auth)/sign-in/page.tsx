import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/SignInForm";

export const metadata: Metadata = { title: "Sign in | Tiger Lacrosse" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-bold">Sign in</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <SignInForm />
      </Suspense>
      <p className="text-sm"><Link href="/forgot-password" className="underline">Forgot your password?</Link> · <Link href="/sign-up" className="underline">Create an account</Link></p>
    </>
  );
}

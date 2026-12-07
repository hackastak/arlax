import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata: Metadata = { title: "Create your account | Tiger Lacrosse" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-bold">Create your account</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <SignUpForm />
      </Suspense>
      <p className="text-sm">Already have an account? <Link href="/sign-in" className="underline">Sign in</Link></p>
    </>
  );
}

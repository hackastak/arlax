import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmailNotice } from "@/components/auth/VerifyEmailNotice";

export const metadata: Metadata = { title: "Verify your email | Tiger Lacrosse" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-bold">Verify your email</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <VerifyEmailNotice />
      </Suspense>
    </>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = { title: "Choose a new password | Tiger Lacrosse" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <ResetPasswordForm />
      </Suspense>
    </>
  );
}

import { Suspense, type ReactNode } from "react";
import { requireUser } from "@/lib/session";

// Layout-level check is a convenience, NOT the security boundary: pages and
// data access call requireUser() themselves too (layouts don't re-run on every
// client navigation).
async function Gate({ children }: { children: ReactNode }) {
  await requireUser("/account");
  return <>{children}</>;
}

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

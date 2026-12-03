import { Suspense, type ReactNode } from "react";
import { requireRole } from "@/lib/session";

// Convenience check only; admin pages must call requireRole() themselves.
async function Gate({ children }: { children: ReactNode }) {
  await requireRole("board_admin", "/admin");
  return <>{children}</>;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

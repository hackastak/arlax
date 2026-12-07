import type { Metadata } from "next";
import { requireRole } from "@/lib/session";

export const metadata: Metadata = { title: "Admin | Tiger Lacrosse" };

export default async function AdminPage() {
  const user = await requireRole("board_admin", "/admin");

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <p>Signed in as {user.email}. Seasons, divisions and registrations will be managed here.</p>
    </main>
  );
}

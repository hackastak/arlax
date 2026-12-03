import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your account | TigerLAX" };

export default async function AccountPage() {
  const user = await requireUser("/account");

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold">Your account</h1>
      <p>
        Signed in as <strong>{user.email}</strong>
      </p>
      {hasRole(user.roles, "board_admin") ? (
        <p>
          <Link href="/admin" className="underline">
            Go to admin
          </Link>
        </p>
      ) : null}
      <SignOutButton />
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { emptyPlayer, PlayerForm } from "@/components/profile/PlayerForm";
import { getDb } from "@/lib/db";
import { getGuardianProfile } from "@/lib/profiles";
import { orNotFound } from "@/lib/profiles/page-helpers";
import { requireUser } from "@/lib/session";
import { createPlayerAction } from "../../actions";

export const metadata: Metadata = { title: "Add a player | Tiger Lacrosse" };

export default async function NewPlayerPage() {
  const user = await requireUser("/account/players/new");
  const profile = await orNotFound(getGuardianProfile(getDb(), user));
  // The household address is required before a player can be added.
  if (!profile.household) redirect("/account/profile?needs=household");

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <p>
        <Link href="/account" className="underline">
          Back to your account
        </Link>
      </p>
      <h1 className="text-2xl font-bold">Add a player</h1>
      <PlayerForm action={createPlayerAction} initial={emptyPlayer} submitLabel="Add player" />
      <p className="text-sm text-zinc-600">You can add health information after the player is saved.</p>
    </main>
  );
}

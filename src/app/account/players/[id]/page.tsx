import type { Metadata } from "next";
import Link from "next/link";
import { DeletePlayerForm } from "@/components/profile/DeletePlayerForm";
import { PlayerForm } from "@/components/profile/PlayerForm";
import { getDb } from "@/lib/db";
import { getPlayerForActor } from "@/lib/profiles";
import { orNotFound } from "@/lib/profiles/page-helpers";
import { requireUser } from "@/lib/session";
import { deletePlayerAction, updatePlayerAction } from "../../actions";

export const metadata: Metadata = { title: "Edit player | Tiger Lacrosse" };

export default async function EditPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/account/players/${encodeURIComponent(id)}`);
  // Throws "not found" (-> 404) for a bad id AND for a player that isn't yours.
  const player = await orNotFound(getPlayerForActor(getDb(), user, id));

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
      <p>
        <Link href="/account" className="underline">
          Back to your account
        </Link>
      </p>
      <h1 className="text-2xl font-bold">
        {player.firstName} {player.lastName}
      </h1>
      <PlayerForm
        action={updatePlayerAction.bind(null, player.id)}
        submitLabel="Save player"
        initial={{
          firstName: player.firstName,
          lastName: player.lastName,
          preferredName: player.preferredName ?? "",
          birthDate: player.birthDate,
          gender: player.gender ?? "",
          gradYear: player.gradYear ? String(player.gradYear) : "",
          relationship: player.relationship,
        }}
      />
      <p>
        <Link href={`/account/players/${player.id}/health`} className="underline">
          Edit health information
        </Link>
      </p>
      <DeletePlayerForm
        action={deletePlayerAction.bind(null, player.id)}
        playerName={`${player.firstName} ${player.lastName}`}
      />
    </main>
  );
}

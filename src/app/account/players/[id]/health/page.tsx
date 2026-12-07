import type { Metadata } from "next";
import Link from "next/link";
import { HealthForm } from "@/components/profile/HealthForm";
import { getDb } from "@/lib/db";
import { getHealthInfo, getPlayerForActor } from "@/lib/profiles";
import { orNotFound } from "@/lib/profiles/page-helpers";
import { requireUser } from "@/lib/session";
import { saveHealthAction } from "../../../actions";

export const metadata: Metadata = { title: "Health information | Tiger Lacrosse" };

export default async function HealthPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/account/players/${encodeURIComponent(id)}/health`);
  const db = getDb();
  const player = await orNotFound(getPlayerForActor(db, user, id));
  const h = await orNotFound(getHealthInfo(db, user, id));

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <p>
        <Link href={`/account/players/${player.id}`} className="underline">
          Back to {player.firstName}
        </Link>
      </p>
      <h1 className="text-2xl font-bold">
        Health information for {player.firstName} {player.lastName}
      </h1>
      <p className="text-sm text-zinc-600">
        Only guardians linked to this player can see this. It is never shown in lists or logs. All fields are optional for now.
      </p>
      <HealthForm
        action={saveHealthAction.bind(null, player.id)}
        initial={{
          medicalConditions: h.medicalConditions ?? "",
          allergies: h.allergies ?? "",
          medications: h.medications ?? "",
          physicianName: h.physicianName ?? "",
          physicianPhone: h.physicianPhone ?? "",
          insuranceInfo: h.insuranceInfo ?? "",
          emergencyContactName: h.emergencyContactName ?? "",
          emergencyContactPhone: h.emergencyContactPhone ?? "",
          emergencyContactRelationship: h.emergencyContactRelationship ?? "",
          notes: h.notes ?? "",
        }}
      />
    </main>
  );
}

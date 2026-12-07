import type { Metadata } from "next";
import Link from "next/link";
import { GuardianProfileForm } from "@/components/profile/GuardianProfileForm";
import { getDb } from "@/lib/db";
import { getGuardianProfile } from "@/lib/profiles";
import { orNotFound } from "@/lib/profiles/page-helpers";
import { requireUser } from "@/lib/session";
import { saveProfileAction } from "../actions";

export const metadata: Metadata = { title: "Your profile | Tiger Lacrosse" };

export default async function ProfilePage() {
  const user = await requireUser("/account/profile");
  const profile = await orNotFound(getGuardianProfile(getDb(), user));
  const h = profile.household;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <p>
        <Link href="/account" className="underline">
          Back to your account
        </Link>
      </p>
      <h1 className="text-2xl font-bold">Your profile</h1>
      <p className="text-sm text-zinc-600">
        Parks &amp; Recreation needs player names and addresses, so the club keeps your household address on file.
      </p>
      <GuardianProfileForm
        action={saveProfileAction}
        initial={{
          email: profile.email,
          fullName: profile.fullName,
          phone: profile.phone ?? "",
          addressLine1: h?.addressLine1 ?? "",
          addressLine2: h?.addressLine2 ?? "",
          city: h?.city ?? "",
          state: h?.state ?? "",
          postalCode: h?.postalCode ?? "",
        }}
      />
    </main>
  );
}

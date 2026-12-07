import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { getAccountOverview } from "@/lib/profiles";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your account | Tiger Lacrosse" };

const card = "flex flex-col gap-3 rounded-lg border border-zinc-200 bg-white p-5";
const linkClass = "font-medium underline underline-offset-2 focus:outline-2 focus:outline-offset-2 focus:outline-blue-700";
const buttonClass =
  "inline-flex min-h-11 w-fit items-center justify-center rounded bg-navy px-4 font-semibold text-white hover:bg-navy-light focus:outline-2 focus:outline-offset-2 focus:outline-blue-700";

export default async function AccountPage() {
  const user = await requireUser("/account");
  const overview = await getAccountOverview(getDb(), user);
  const { household, members, players, profile, profileComplete } = overview;
  const greetingName = profile.fullName || user.name;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold">{greetingName ? `Hello, ${greetingName}` : "Your account"}</h1>
        <p className="text-sm text-zinc-600">
          Signed in as <strong>{user.email}</strong>
        </p>
      </header>

      {!profileComplete ? (
        <p role="note" className="rounded-lg border border-amber-500 bg-amber-50 p-4 text-sm">
          Add your phone number and mailing address to finish your profile.{" "}
          <Link href="/account/profile" className={linkClass}>
            Complete profile
          </Link>
        </p>
      ) : null}

      <section aria-labelledby="registration-heading" className={card}>
        <h2 id="registration-heading" className="text-lg font-semibold">
          Registration
        </h2>
        <p className="text-sm text-zinc-700">
          Season registration is not available on this site yet. When it opens, you&apos;ll start it from here. Add
          your players and finish your profile so you&apos;re ready.
        </p>
      </section>

      <section aria-labelledby="household-heading" className={card}>
        <h2 id="household-heading" className="text-lg font-semibold">
          Household
        </h2>
        {household ? (
          <>
            <p className="font-medium">{household.name}</p>
            <address className="not-italic text-sm text-zinc-700">
              {household.addressLine1}
              {household.addressLine2 ? <>, {household.addressLine2}</> : null}
              <br />
              {household.city}, {household.state} {household.postalCode}
            </address>
          </>
        ) : (
          <p className="text-sm text-zinc-700">No household yet. Add your address to create one.</p>
        )}

        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Guardians</h3>
          {members.length === 0 ? (
            <p className="text-sm">{profile.fullName || user.email}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {members.map((m) => (
                <li key={m.userId}>
                  <span className="font-medium">{m.fullName}</span> · {m.email}
                  {m.phone ? <> · {m.phone}</> : null}
                  {m.userId === user.id ? " (you)" : null}
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-zinc-600">Adding a second guardian by invitation is coming later.</p>
        </div>

        <p>
          <Link href="/account/profile" className={linkClass}>
            Edit profile and address
          </Link>
        </p>
      </section>

      <section aria-labelledby="players-heading" className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="players-heading" className="text-lg font-semibold">
            Players
          </h2>
          <Link href="/account/players/new" className={buttonClass}>
            Add a player
          </Link>
        </div>
        {players.length === 0 ? (
          <p className="text-sm text-zinc-700">No players added yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200">
            {players.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
                <span className="font-medium">
                  {p.firstName} {p.lastName}
                </span>
                <span className="text-sm text-zinc-600">Born {p.birthDate}</span>
                <Link href={`/account/players/${p.id}`} className={linkClass}>
                  Edit
                </Link>
                <Link href={`/account/players/${p.id}/health`} className={linkClass}>
                  Health information
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {hasRole(user.roles, "board_admin") ? (
        <section aria-labelledby="admin-heading" className={card}>
          <h2 id="admin-heading" className="text-lg font-semibold">
            Admin
          </h2>
          <p className="text-sm text-zinc-700">You have a board admin role.</p>
          <p>
            <Link href="/admin" className={linkClass}>
              Go to admin
            </Link>
          </p>
        </section>
      ) : null}
    </main>
  );
}

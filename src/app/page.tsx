import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HeroCta, HeroCtaFallback } from "@/components/site/HeroCta";
import { club } from "@/content/club";

export const metadata: Metadata = {
  title: `${club.shortName} | ${club.fullName}`,
  description: `${club.shortName} / ${club.fullName} is a youth lacrosse club in ${club.city}. Create an account to manage your family and players.`,
};

export default function HomePage() {
  return (
    <main className="flex-1">
      <section className="bg-navy text-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-16 sm:px-6 sm:py-24">
          <p className="text-sm font-semibold uppercase tracking-wider text-amber-300">{club.fullName}</p>
          <h1 className="max-w-xl text-4xl font-bold tracking-tight sm:text-5xl">{club.shortName}</h1>
          <p className="max-w-xl text-lg text-white/85">{club.tagline}.</p>
          <p className="max-w-xl text-base text-white/80">
            This is the new home for family accounts and registration. Season registration is not open on this site
            yet. Create an account and add your players so you&apos;re ready when it is.
          </p>
          <Suspense fallback={<HeroCtaFallback />}>
            <HeroCta />
          </Suspense>
        </div>
      </section>

      <section id="programs" className="scroll-mt-8 border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-16 sm:px-6">
          <div className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold">Programs</h2>
            <p className="max-w-2xl text-zinc-700">
              We run youth lacrosse programs in {club.city}, including season play and events such as clinics and
              tryouts.
            </p>
          </div>
          <ul className="grid gap-6 sm:grid-cols-2">
            <li className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-cream p-5">
              <h3 className="text-lg font-semibold">Season play</h3>
              <p className="text-sm text-zinc-700">
                Boys and girls youth lacrosse for the upcoming season. Age groups, divisions, dates, and fees will be
                posted here when they are announced.
              </p>
            </li>
            <li className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-cream p-5">
              <h3 className="text-lg font-semibold">Clinics and tryouts</h3>
              <p className="text-sm text-zinc-700">
                Clinics and tryouts are part of the club calendar. Specific events, dates, and costs will be posted
                here when they are scheduled.
              </p>
            </li>
          </ul>
          <p className="text-sm text-zinc-600">
            Schedule, field locations, and fees have not been published on this site yet.
          </p>
        </div>
      </section>

      <section id="about" className="scroll-mt-8 bg-cream">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-bold">About the club</h2>
          <p className="max-w-2xl text-zinc-700">
            {club.shortName}, also known as {club.fullName} and {club.alsoKnownAs}, is a youth lacrosse club in{" "}
            {club.city}. This site will be where families manage player information and register for the season.
          </p>
          <p className="max-w-2xl text-sm text-zinc-600">
            A fuller about page — mission, history, board, coaches, and how to join — will be added once that copy is
            ready. Team messages stay on {club.messaging}. Merchandise is sold through {club.merchVendor}.
          </p>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-bold">Get ready to register</h2>
          <p className="max-w-2xl text-zinc-700">
            Registration is not open on this site yet. When it is, you&apos;ll start it from your account. You can
            create an account and add players now.
          </p>
          <p className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/sign-up"
              className="inline-flex min-h-11 items-center justify-center rounded bg-navy px-5 font-semibold text-white hover:bg-navy-light focus:outline-2 focus:outline-offset-2 focus:outline-blue-700"
            >
              Create an account
            </Link>
            <Link
              href="/account"
              className="inline-flex min-h-11 items-center justify-center font-medium underline underline-offset-2 focus:outline-2 focus:outline-offset-2 focus:outline-blue-700"
            >
              Go to your account
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}

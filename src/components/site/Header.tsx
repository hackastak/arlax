import Link from "next/link";
import { Suspense } from "react";
import { club, publicNav } from "@/content/club";
import { AuthNav, AuthNavFallback } from "./AuthNav";

export function SiteHeader() {
  return (
    <header className="bg-navy text-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="flex flex-col rounded focus:outline-2 focus:outline-offset-2 focus:outline-amber-300"
        >
          <span className="text-lg font-bold leading-tight tracking-tight">{club.shortName}</span>
          <span className="text-xs font-medium text-white/80">{club.fullName}</span>
        </Link>
        <nav aria-label="Site" className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
          {publicNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 items-center rounded px-2 font-medium underline-offset-4 hover:underline focus:outline-2 focus:outline-offset-2 focus:outline-amber-300"
            >
              {item.label}
            </Link>
          ))}
          {/* Session is request data: must stay inside Suspense (cacheComponents). */}
          <Suspense fallback={<AuthNavFallback />}>
            <AuthNav />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

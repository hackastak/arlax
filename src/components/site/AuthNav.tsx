import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { hasRole } from "@/lib/roles";
import { getCurrentUser } from "@/lib/session";

const navLink =
  "inline-flex min-h-11 items-center rounded px-2 font-medium underline-offset-4 hover:underline focus:outline-2 focus:outline-offset-2 focus:outline-amber-300";

const navButton =
  "inline-flex min-h-11 items-center rounded bg-amber-400 px-3 font-semibold text-navy hover:bg-amber-300 focus:outline-2 focus:outline-offset-2 focus:outline-amber-300";

const signOutClass =
  "inline-flex min-h-11 items-center rounded px-2 font-medium underline-offset-4 hover:underline focus:outline-2 focus:outline-offset-2 focus:outline-amber-300 disabled:opacity-60";

/** Fallback rendered while the session is read (and during prerender). */
export function AuthNavFallback() {
  return (
    <div className="flex flex-wrap items-center gap-1" aria-hidden="true">
      <span className={navLink}>Sign in</span>
      <span className={navButton}>Sign up</span>
    </div>
  );
}

export async function AuthNav() {
  const user = await getCurrentUser();

  if (user) {
    return (
      <div className="flex flex-wrap items-center gap-1">
        <Link href="/account" className={navButton}>
          Account
        </Link>
        {hasRole(user.roles, "board_admin") ? (
          <Link href="/admin" className={navLink}>
            Admin
          </Link>
        ) : null}
        <SignOutButton redirectTo="/" className={signOutClass} />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      <Link href="/sign-in" className={navLink}>
        Sign in
      </Link>
      <Link href="/sign-up" className={navButton}>
        Sign up
      </Link>
    </div>
  );
}

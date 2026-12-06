import Link from "next/link";
import { getCurrentUser } from "@/lib/session";

const primary =
  "inline-flex min-h-11 items-center justify-center rounded bg-amber-400 px-5 font-semibold text-navy hover:bg-amber-300 focus:outline-2 focus:outline-offset-2 focus:outline-amber-400";
const secondary =
  "inline-flex min-h-11 items-center justify-center rounded border border-white px-5 font-semibold text-white hover:bg-white/10 focus:outline-2 focus:outline-offset-2 focus:outline-amber-400";

export function HeroCtaFallback() {
  return (
    <div className="flex flex-col gap-3 sm:flex-row" aria-hidden="true">
      <span className={primary}>Create an account</span>
      <span className={secondary}>Sign in</span>
    </div>
  );
}

export async function HeroCta() {
  const user = await getCurrentUser();
  if (user) {
    return (
      <p>
        <Link href="/account" className={primary}>
          Go to your account
        </Link>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link href="/sign-up" className={primary}>
        Create an account
      </Link>
      <Link href="/sign-in" className={secondary}>
        Sign in
      </Link>
    </div>
  );
}

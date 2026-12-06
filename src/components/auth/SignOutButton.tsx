"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

const defaultClass =
  "rounded border border-zinc-900 px-4 py-2 font-medium focus:outline-2 focus:outline-offset-2 focus:outline-blue-700 disabled:opacity-60";

export function SignOutButton(props: { redirectTo?: string; className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function onClick() {
    setPending(true);
    await authClient.signOut();
    router.push(props.redirectTo ?? "/sign-in");
    router.refresh();
  }

  return (
    <button type="button" onClick={onClick} disabled={pending} className={props.className ?? defaultClass}>
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}

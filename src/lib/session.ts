import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { userRoles, users } from "@/db/schema";
import { getAuth } from "./auth";
import { provisionAppUser } from "./auth-hooks";
import { getDb } from "./db";
import { hasRole, isAppRole, type AppRole } from "./roles";

export type CurrentUser = {
  /** App `users.id` */
  id: string;
  /** Better Auth `user.id` */
  authUserId: string;
  email: string;
  name: string;
  roles: AppRole[];
};

/** Raw Better Auth session (or null). Cached per request. */
export const getSession = cache(async () => {
  // Read request headers FIRST: during prerender this suspends, so env vars and
  // the auth instance are never touched at build time.
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
});

const loadCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getSession();
  if (!session) return null;

  const db = getDb();
  const authUser = session.user;

  const found = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.authUserId, authUser.id))
    .limit(1);

  // Self-heal if the sign-up hook failed after the auth user was created.
  const appUserId =
    found[0]?.id ??
    (await provisionAppUser(db, {
      id: authUser.id,
      email: authUser.email,
      name: authUser.name,
    }));

  const roleRows = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, appUserId));

  return {
    id: appUserId,
    authUserId: authUser.id,
    email: authUser.email,
    name: authUser.name,
    roles: roleRows.map((r) => r.role).filter(isAppRole),
  };
});

function signInUrl(nextPath?: string) {
  return nextPath ? `/sign-in?next=${encodeURIComponent(nextPath)}` : "/sign-in";
}

/** The signed-in user or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  return loadCurrentUser();
}

/** Server-side guard: redirects to /sign-in when there is no session. */
export async function requireUser(nextPath?: string): Promise<CurrentUser> {
  const user = await loadCurrentUser();
  if (!user) redirect(signInUrl(nextPath));
  return user;
}

/**
 * Server-side guard for a role. Signed-out users go to /sign-in; signed-in
 * users without the role get a 404 (so /admin's existence isn't advertised).
 */
export async function requireRole(
  role: AppRole,
  nextPath?: string,
): Promise<CurrentUser> {
  const user = await requireUser(nextPath);
  if (!hasRole(user.roles, role)) notFound();
  return user;
}

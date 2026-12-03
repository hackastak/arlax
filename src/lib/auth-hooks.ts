import { eq } from "drizzle-orm";
import { userRoles, users } from "@/db/schema";
import type { Database } from "./db";
import { DEFAULT_ROLE } from "./roles";

export type NewAuthUser = { id: string; email: string; name: string };

/**
 * Creates the app `users` profile row linked to a Better Auth user and grants
 * the default `parent` role. Idempotent (safe to call twice) and runs in one
 * transaction. It deliberately never grants `board_admin`.
 *
 * Called from Better Auth's `databaseHooks.user.create.after` AND from
 * `requireUser()` as a self-heal if the hook ever failed.
 * Returns the app user id.
 */
export async function provisionAppUser(
  db: Pick<Database, "transaction">,
  authUser: NewAuthUser,
): Promise<string> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(users)
      .values({
        authUserId: authUser.id,
        email: authUser.email.toLowerCase(),
        fullName: authUser.name,
      })
      .onConflictDoNothing({ target: users.authUserId })
      .returning({ id: users.id });

    let appUserId = inserted[0]?.id;
    if (!appUserId) {
      const existing = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.authUserId, authUser.id))
        .limit(1);
      appUserId = existing[0]?.id;
    }
    if (!appUserId) {
      throw new Error("Could not create or find the app user row.");
    }

    await tx
      .insert(userRoles)
      .values({ userId: appUserId, role: DEFAULT_ROLE })
      .onConflictDoNothing({ target: [userRoles.userId, userRoles.role] });

    return appUserId;
  });
}

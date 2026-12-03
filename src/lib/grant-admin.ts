import { eq, sql } from "drizzle-orm";
import { adminAuditLog, userRoles, users } from "@/db/schema";
import { redactAuditPayload } from "./audit";
import type { Database } from "./db";

export type GrantAdminResult =
  | { status: "granted"; userId: string }
  | { status: "already_admin"; userId: string }
  | { status: "not_found" };

/**
 * Grants `board_admin` to the app user with this email and writes an
 * admin_audit_log row. Used only by scripts/grant-admin.ts: there is no
 * self-serve path to this role. The person must have signed up (and verified
 * their email) first.
 */
export async function grantBoardAdmin(
  db: Pick<Database, "transaction">,
  email: string,
): Promise<GrantAdminResult> {
  const normalized = email.trim().toLowerCase();

  return db.transaction(async (tx) => {
    const found = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(sql`lower(${users.email})`, normalized))
      .limit(1);
    const target = found[0];
    if (!target) return { status: "not_found" } as const;

    const before = await tx
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(eq(userRoles.userId, target.id));
    const beforeRoles = before.map((r) => r.role);

    const inserted = await tx
      .insert(userRoles)
      .values({ userId: target.id, role: "board_admin" })
      .onConflictDoNothing({ target: [userRoles.userId, userRoles.role] })
      .returning({ id: userRoles.id });

    if (inserted.length === 0) {
      return { status: "already_admin", userId: target.id } as const;
    }

    await tx.insert(adminAuditLog).values({
      actorUserId: null, // run from the CLI, not by a signed-in user
      action: "role.grant",
      entityType: "user",
      entityId: target.id,
      before: redactAuditPayload({ roles: beforeRoles }),
      after: redactAuditPayload({
        roles: [...beforeRoles, "board_admin"],
        source: "scripts/grant-admin.ts",
      }),
    });

    return { status: "granted", userId: target.id } as const;
  });
}

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { guardianPlayers } from "@/db/schema";
import type { AppDb } from "@/lib/db-types";
import { hasRole } from "@/lib/roles";

/** Who is acting. Always comes from requireUser(); never from request input. */
export type Actor = { id: string; roles: readonly string[] };

export type ProfileErrorCode = "not_found" | "conflict" | "needs_household";

/**
 * Errors carry ONLY a fixed, user-safe message: never input values, and never
 * anything from player_health_info. `not_found` is used both for "does not
 * exist" and "not yours", so an attacker can't probe which ids exist (IDOR).
 */
export class ProfileError extends Error {
  constructor(
    readonly code: ProfileErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ProfileError";
  }
}

export const notFoundError = () => new ProfileError("not_found", "Not found.");

export function isBoardAdmin(actor: Actor): boolean {
  return hasRole(actor.roles, "board_admin");
}

/** Rejects anything that isn't a UUID before it reaches SQL. */
export function parseId(id: string): string {
  if (!z.uuid().safeParse(id).success) throw notFoundError();
  return id;
}

/**
 * The ONLY gate for per-player access by a parent: the actor must have a
 * guardian_players row for this player. Returns that row.
 */
export async function requireGuardianLink(db: AppDb, actor: Actor, playerId: string) {
  const id = parseId(playerId);
  const [link] = await db
    .select()
    .from(guardianPlayers)
    .where(and(eq(guardianPlayers.userId, actor.id), eq(guardianPlayers.playerId, id)));
  if (!link) throw notFoundError();
  return link;
}

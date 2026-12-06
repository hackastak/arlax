import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import {
  guardianPlayers,
  players,
  registrations,
  users,
  waiverSignatures,
} from "@/db/schema";
import type { AppDb } from "@/lib/db-types";
import { type Actor, ProfileError, notFoundError, requireGuardianLink } from "./access";
import { getPrimaryHouseholdId } from "./household";
import type { PlayerInput } from "./validation";

/**
 * Non-sensitive player fields. This explicit column list is the ONLY shape
 * players are read in: there is no `select *` and no join to
 * player_health_info anywhere in this module.
 */
export type PlayerSummary = {
  id: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  birthDate: string;
  birthYear: number | null;
  gradYear: number | null;
  gender: "boys" | "girls" | "coed" | null;
  relationship: string;
  householdId: string | null;
};

const summaryColumns = {
  id: players.id,
  firstName: players.firstName,
  lastName: players.lastName,
  preferredName: players.preferredName,
  birthDate: players.birthDate,
  birthYear: players.birthYear,
  gradYear: players.gradYear,
  gender: players.gender,
  relationship: guardianPlayers.relationship,
  householdId: guardianPlayers.householdId,
};

/** Players the actor is linked to through guardian_players, and nobody else's. */
export async function listPlayersForActor(db: AppDb, actor: Actor): Promise<PlayerSummary[]> {
  return db
    .select(summaryColumns)
    .from(guardianPlayers)
    .innerJoin(players, eq(players.id, guardianPlayers.playerId))
    .where(eq(guardianPlayers.userId, actor.id))
    .orderBy(asc(players.lastName), asc(players.firstName));
}

export async function getPlayerForActor(
  db: AppDb,
  actor: Actor,
  playerId: string,
): Promise<PlayerSummary> {
  const link = await requireGuardianLink(db, actor, playerId);
  const [p] = await db
    .select(summaryColumns)
    .from(guardianPlayers)
    .innerJoin(players, eq(players.id, guardianPlayers.playerId))
    .where(eq(guardianPlayers.id, link.id));
  if (!p) throw notFoundError();
  return p;
}

const duplicateError = () =>
  new ProfileError("conflict", "You've already added a player with that name and birth date.");

/** Same first+last name (case-insensitive) and birth date among the actor's players. */
async function hasDuplicate(
  db: AppDb,
  actor: Actor,
  input: PlayerInput,
  excludePlayerId?: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: players.id })
    .from(guardianPlayers)
    .innerJoin(players, eq(players.id, guardianPlayers.playerId))
    .where(
      and(
        eq(guardianPlayers.userId, actor.id),
        sql`lower(${players.firstName}) = lower(${input.firstName})`,
        sql`lower(${players.lastName}) = lower(${input.lastName})`,
        eq(players.birthDate, input.birthDate),
        excludePlayerId ? ne(players.id, excludePlayerId) : undefined,
      ),
    );
  return rows.length > 0;
}

/**
 * Creates a player and links the actor as a guardian in ONE transaction. The
 * actor needs a household first (the club needs the address). The actor's
 * `users` row is locked so a double-submit can't create the same player twice.
 */
export async function createPlayer(db: AppDb, actor: Actor, input: PlayerInput): Promise<string> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, actor.id)).for("update");

    const householdId = await getPrimaryHouseholdId(tx, actor.id);
    if (!householdId) {
      throw new ProfileError("needs_household", "Complete your household profile first.");
    }
    if (await hasDuplicate(tx, actor, input)) throw duplicateError();

    const [player] = await tx
      .insert(players)
      .values({
        firstName: input.firstName,
        lastName: input.lastName,
        preferredName: input.preferredName,
        birthDate: input.birthDate,
        gender: input.gender,
        gradYear: input.gradYear,
      })
      .returning({ id: players.id });

    await tx.insert(guardianPlayers).values({
      userId: actor.id,
      playerId: player.id,
      householdId,
      relationship: input.relationship,
      isPrimaryContact: true, // brand-new player: no other guardian yet
      canRegister: true,
    });
    return player.id;
  });
}

/**
 * Edits a player's basic fields and the actor's own relationship. Any linked
 * guardian may edit (`can_register` only governs registration/payment later).
 */
export async function updatePlayer(
  db: AppDb,
  actor: Actor,
  playerId: string,
  input: PlayerInput,
): Promise<void> {
  await db.transaction(async (tx) => {
    const link = await requireGuardianLink(tx, actor, playerId);
    if (await hasDuplicate(tx, actor, input, link.playerId)) throw duplicateError();

    await tx
      .update(players)
      .set({
        firstName: input.firstName,
        lastName: input.lastName,
        preferredName: input.preferredName,
        birthDate: input.birthDate,
        gender: input.gender,
        gradYear: input.gradYear,
      })
      .where(eq(players.id, link.playerId));
    await tx
      .update(guardianPlayers)
      .set({ relationship: input.relationship })
      .where(eq(guardianPlayers.id, link.id));
  });
}

/**
 * Hard delete (no soft-delete). Blocked when the player has any registration or
 * waiver signature (that history must be kept) or when another guardian is
 * linked (deleting would remove their child too). Health info goes with the
 * player (ON DELETE CASCADE).
 */
export async function deletePlayer(db: AppDb, actor: Actor, playerId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const link = await requireGuardianLink(tx, actor, playerId);

    const [regs] = await tx
      .select({ c: count() })
      .from(registrations)
      .where(eq(registrations.playerId, link.playerId));
    const [sigs] = await tx
      .select({ c: count() })
      .from(waiverSignatures)
      .where(eq(waiverSignatures.playerId, link.playerId));
    if (regs.c > 0 || sigs.c > 0) {
      throw new ProfileError(
        "conflict",
        "This player has registration history and can't be deleted. Contact the club if it needs to change.",
      );
    }
    const [others] = await tx
      .select({ c: count() })
      .from(guardianPlayers)
      .where(
        and(
          eq(guardianPlayers.playerId, link.playerId),
          ne(guardianPlayers.userId, actor.id),
        ),
      );
    if (others.c > 0) {
      throw new ProfileError(
        "conflict",
        "Another guardian is linked to this player, so it can't be deleted here.",
      );
    }
    await tx.delete(players).where(eq(players.id, link.playerId));
  });
}

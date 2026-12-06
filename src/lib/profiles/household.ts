import { asc, desc, eq } from "drizzle-orm";
import { user as authUser } from "@/db/auth-schema";
import { householdMembers, households, users } from "@/db/schema";
import type { AppDb } from "@/lib/db-types";
import { type Actor, notFoundError } from "./access";
import type { GuardianProfileInput } from "./validation";

export type HouseholdView = {
  id: string;
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
};

export type HouseholdMemberView = {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  isPrimary: boolean;
};

export type GuardianProfile = {
  /** From the sign-in account; read-only here. */
  email: string;
  fullName: string;
  phone: string | null;
  household: HouseholdView | null;
};

const householdColumns = {
  id: households.id,
  name: households.name,
  addressLine1: households.addressLine1,
  addressLine2: households.addressLine2,
  city: households.city,
  state: households.state,
  postalCode: households.postalCode,
};

/** "Maria Smith" -> "Smith household". */
export function deriveHouseholdName(fullName: string): string {
  const last = fullName.trim().split(/\s+/).at(-1);
  return last ? `${last} household` : "Household";
}

/** The actor's primary household id (or their oldest membership), if any. */
export async function getPrimaryHouseholdId(db: AppDb, userId: string): Promise<string | null> {
  const [m] = await db
    .select({ householdId: householdMembers.householdId })
    .from(householdMembers)
    .where(eq(householdMembers.userId, userId))
    .orderBy(desc(householdMembers.isPrimary), asc(householdMembers.createdAt))
    .limit(1);
  return m?.householdId ?? null;
}

export async function getHouseholdView(db: AppDb, householdId: string): Promise<HouseholdView | null> {
  const [h] = await db.select(householdColumns).from(households).where(eq(households.id, householdId));
  return h ?? null;
}

export async function listHouseholdMembers(db: AppDb, householdId: string): Promise<HouseholdMemberView[]> {
  return db
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      isPrimary: householdMembers.isPrimary,
    })
    .from(householdMembers)
    .innerJoin(users, eq(users.id, householdMembers.userId))
    .where(eq(householdMembers.householdId, householdId))
    .orderBy(desc(householdMembers.isPrimary), asc(users.fullName));
}

/** The caller's own guardian profile + household. Only ever about `actor`. */
export async function getGuardianProfile(db: AppDb, actor: Actor): Promise<GuardianProfile> {
  const [me] = await db
    .select({ email: users.email, fullName: users.fullName, phone: users.phone })
    .from(users)
    .where(eq(users.id, actor.id));
  if (!me) throw notFoundError();
  const householdId = await getPrimaryHouseholdId(db, actor.id);
  return { ...me, household: householdId ? await getHouseholdView(db, householdId) : null };
}

/**
 * Saves the actor's own name/phone and their household address, creating the
 * household (and the primary membership) on first save. One transaction; the
 * actor's `users` row is locked so two concurrent first-saves can't create two
 * households. A household is only ever edited through a membership the actor
 * already has. Returns the household id.
 */
export async function saveGuardianProfile(
  db: AppDb,
  actor: Actor,
  input: GuardianProfileInput,
): Promise<string> {
  return db.transaction(async (tx) => {
    const [me] = await tx.select().from(users).where(eq(users.id, actor.id)).for("update");
    if (!me) throw notFoundError();

    await tx
      .update(users)
      .set({ fullName: input.fullName, phone: input.phone })
      .where(eq(users.id, me.id));
    // Keep the Better Auth display name (used in emails) in step.
    await tx.update(authUser).set({ name: input.fullName }).where(eq(authUser.id, me.authUserId));

    const address = {
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2,
      city: input.city,
      state: input.state,
      postalCode: input.postalCode,
    };

    const existing = await getPrimaryHouseholdId(tx, me.id);
    if (existing) {
      await tx.update(households).set(address).where(eq(households.id, existing));
      return existing;
    }

    const [created] = await tx
      .insert(households)
      .values({ name: deriveHouseholdName(input.fullName), ...address })
      .returning({ id: households.id });
    await tx
      .insert(householdMembers)
      .values({ householdId: created.id, userId: me.id, isPrimary: true });
    return created.id;
  });
}

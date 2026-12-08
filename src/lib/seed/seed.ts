import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { AppDb } from "@/lib/db-types";
import { MIN_PASSWORD_LENGTH } from "@/lib/validation/auth";
import {
  SEED_FAMILIES,
  SEED_HEALTH,
  SEED_SEASONS,
  SEED_WAIVER,
  type SeedFamily,
  type SeedSeason,
} from "./seed-data";

export { SEED_FAMILIES, SEED_SEASONS, SEED_WAIVER } from "./seed-data";

export type SeedSummary = {
  seasons: number;
  seasonsCreated: number;
  divisionsCreated: number;
  waiversCreated: number;
  familiesCreated: number;
  familiesSkipped: number;
  parentEmails: string[];
};

type Env = Record<string, string | undefined>;

/** Seed data is synthetic and must never land in production. */
export function assertSeedAllowed(env: Env): void {
  if (env.NODE_ENV === "production" || env.VERCEL_ENV === "production") {
    throw new Error("Refusing to seed: this looks like a production environment.");
  }
}

/**
 * Loads synthetic seasons, divisions, a placeholder waiver and fake families.
 * Idempotent: rows are matched on natural keys (season slug, division name,
 * waiver kind + version, parent email) and existing ones are left alone.
 * Creates no registrations, orders or audit rows.
 */
export async function seedDatabase(
  db: AppDb,
  opts: { password: string },
): Promise<SeedSummary> {
  if (opts.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Seed password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  // Hash outside the transaction: scrypt is slow and needs no DB.
  const passwordHash = await hashPassword(opts.password);

  return db.transaction(async (tx) => {
    const summary: SeedSummary = {
      seasons: SEED_SEASONS.length,
      seasonsCreated: 0,
      divisionsCreated: 0,
      waiversCreated: 0,
      familiesCreated: 0,
      familiesSkipped: 0,
      parentEmails: SEED_FAMILIES.map((f) => f.email),
    };

    for (const season of SEED_SEASONS) {
      const result = await seedSeason(tx, season);
      summary.seasonsCreated += result.created ? 1 : 0;
      summary.divisionsCreated += result.divisionsCreated;
    }

    summary.waiversCreated = await seedWaiver(tx);

    for (const family of SEED_FAMILIES) {
      const created = await seedFamily(tx, family, passwordHash);
      if (created) summary.familiesCreated += 1;
      else summary.familiesSkipped += 1;
    }

    return summary;
  });
}

async function seedSeason(db: AppDb, season: SeedSeason) {
  const { divisions, ...values } = season;
  const inserted = await db
    .insert(schema.seasons)
    .values(values)
    .onConflictDoNothing({ target: schema.seasons.slug })
    .returning({ id: schema.seasons.id });

  const [row] = inserted.length
    ? inserted
    : await db
        .select({ id: schema.seasons.id })
        .from(schema.seasons)
        .where(eq(schema.seasons.slug, season.slug));

  const createdDivisions = await db
    .insert(schema.divisions)
    .values(divisions.map((d) => ({ ...d, seasonId: row.id })))
    .onConflictDoNothing({ target: [schema.divisions.seasonId, schema.divisions.name] })
    .returning({ id: schema.divisions.id });

  return { created: inserted.length > 0, divisionsCreated: createdDivisions.length };
}

async function seedWaiver(db: AppDb): Promise<number> {
  const inserted = await db
    .insert(schema.waivers)
    .values({
      ...SEED_WAIVER,
      contentHash: createHash("sha256").update(SEED_WAIVER.content).digest("hex"),
      publishedAt: new Date(),
    })
    .onConflictDoNothing({ target: [schema.waivers.kind, schema.waivers.version] })
    .returning({ id: schema.waivers.id });
  return inserted.length;
}

/** Returns false (and changes nothing) if a user with this email already exists. */
async function seedFamily(db: AppDb, family: SeedFamily, passwordHash: string): Promise<boolean> {
  const existing = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, family.email));
  if (existing.length) return false;

  // Better Auth rows: a verified user with an email/password credential, so the
  // parent can sign in without receiving a verification email.
  const authUserId = randomUUID();
  await db.insert(schema.user).values({
    id: authUserId,
    name: family.parentName,
    email: family.email,
    emailVerified: true,
  });
  await db.insert(schema.account).values({
    id: randomUUID(),
    accountId: authUserId,
    providerId: "credential",
    userId: authUserId,
    password: passwordHash,
  });

  // App rows, matching what the sign-up hook and profile pages create.
  const [appUser] = await db
    .insert(schema.users)
    .values({
      authUserId,
      email: family.email,
      fullName: family.parentName,
      phone: family.phone,
    })
    .returning({ id: schema.users.id });
  await db.insert(schema.userRoles).values({ userId: appUser.id, role: "parent" });

  const [household] = await db
    .insert(schema.households)
    .values({
      name: family.householdName,
      addressLine1: family.address.line1,
      city: family.address.city,
      state: family.address.state,
      postalCode: family.address.postalCode,
    })
    .returning({ id: schema.households.id });
  await db
    .insert(schema.householdMembers)
    .values({ householdId: household.id, userId: appUser.id, isPrimary: true });

  for (const p of family.players) {
    const [player] = await db
      .insert(schema.players)
      .values({
        firstName: p.firstName,
        lastName: p.lastName,
        birthDate: p.birthDate,
        gradYear: p.gradYear,
        gender: p.gender,
      })
      .returning({ id: schema.players.id });
    await db.insert(schema.guardianPlayers).values({
      userId: appUser.id,
      playerId: player.id,
      householdId: household.id,
      relationship: p.relationship,
      isPrimaryContact: true,
    });
    await db.insert(schema.playerHealthInfo).values({ playerId: player.id, ...SEED_HEALTH });
  }

  return true;
}

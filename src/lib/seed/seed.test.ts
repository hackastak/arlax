import { createHash } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import { count, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb, type TestDb } from "@/lib/test-utils/pg-test-db";
import { assertSeedAllowed, SEED_FAMILIES, SEED_SEASONS, seedDatabase } from "./seed";

const PASSWORD = "seed-test-password";

let db: TestDb;

async function tableCounts() {
  const tables = {
    user: schema.user,
    account: schema.account,
    users: schema.users,
    userRoles: schema.userRoles,
    households: schema.households,
    householdMembers: schema.householdMembers,
    players: schema.players,
    guardianPlayers: schema.guardianPlayers,
    playerHealthInfo: schema.playerHealthInfo,
    seasons: schema.seasons,
    divisions: schema.divisions,
    waivers: schema.waivers,
    registrations: schema.registrations,
  };
  const out: Record<string, number> = {};
  for (const [name, table] of Object.entries(tables)) {
    const [row] = await db.select({ n: count() }).from(table);
    out[name] = row.n;
  }
  return out;
}

beforeAll(async () => {
  db = await createTestDb();
  await seedDatabase(db, { password: PASSWORD });
});

describe("seedDatabase", () => {
  it("creates a season and a clinic, each with divisions", async () => {
    const seasons = await db.select().from(schema.seasons);
    expect(seasons.map((s) => s.kind).sort()).toEqual(["clinic", "season"]);
    for (const season of seasons) {
      const divs = await db
        .select()
        .from(schema.divisions)
        .where(eq(schema.divisions.seasonId, season.id));
      expect(divs.length).toBeGreaterThan(0);
    }
  });

  it("places every seeded player in exactly one spring division, by grad year", async () => {
    const players = await db.select().from(schema.players);
    const seasons = await db.select().from(schema.seasons).where(eq(schema.seasons.kind, "season"));
    for (const season of seasons) {
      const divs = await db
        .select()
        .from(schema.divisions)
        .where(eq(schema.divisions.seasonId, season.id));
      for (const player of players) {
        const fits = divs.filter(
          (d) =>
            d.gender === player.gender &&
            player.gradYear !== null &&
            player.gradYear >= d.minGradYear! &&
            player.gradYear <= d.maxGradYear!,
        );
        expect(fits, `${player.firstName} in ${season.name}`).toHaveLength(1);
      }
    }
  });

  it("ages the 8th grader out of the fall clinic, which uses next school year's grades", async () => {
    const [clinic] = await db.select().from(schema.seasons).where(eq(schema.seasons.kind, "clinic"));
    const [div] = await db
      .select()
      .from(schema.divisions)
      .where(eq(schema.divisions.seasonId, clinic.id));
    const players = await db.select().from(schema.players);
    const inClinic = (gradYear: number | null) =>
      gradYear !== null && gradYear >= div.minGradYear! && gradYear <= div.maxGradYear!;

    // Class of 2031 is in 9th grade by September 2027; everyone else is 4th–8th.
    expect(players.filter((p) => !inClinic(p.gradYear)).map((p) => p.gradYear)).toEqual([2031]);
  });

  it("creates a published placeholder waiver whose hash matches its content", async () => {
    const [waiver] = await db.select().from(schema.waivers);
    expect(waiver.publishedAt).not.toBeNull();
    expect(waiver.content).toMatch(/placeholder/i);
    expect(waiver.contentHash).toBe(createHash("sha256").update(waiver.content).digest("hex"));
  });

  it("creates verified parents who can sign in with the seed password", async () => {
    const accounts = await db
      .select({ password: schema.account.password, verified: schema.user.emailVerified })
      .from(schema.account)
      .innerJoin(schema.user, eq(schema.user.id, schema.account.userId))
      .where(eq(schema.account.providerId, "credential"));
    expect(accounts).toHaveLength(SEED_FAMILIES.length);
    for (const a of accounts) {
      expect(a.verified).toBe(true);
      expect(await verifyPassword({ hash: a.password!, password: PASSWORD })).toBe(true);
    }
  });

  it("gives every parent the parent role only, a complete profile, and linked players", async () => {
    const parents = await db.select().from(schema.users);
    for (const parent of parents) {
      const roles = await db
        .select({ role: schema.userRoles.role })
        .from(schema.userRoles)
        .where(eq(schema.userRoles.userId, parent.id));
      expect(roles.map((r) => r.role)).toEqual(["parent"]);
      expect(parent.phone).toBeTruthy();

      const [membership] = await db
        .select({ household: schema.households })
        .from(schema.householdMembers)
        .innerJoin(schema.households, eq(schema.households.id, schema.householdMembers.householdId))
        .where(eq(schema.householdMembers.userId, parent.id));
      expect(membership.household.addressLine1).toBeTruthy();
      expect(membership.household.postalCode).toBeTruthy();

      const links = await db
        .select()
        .from(schema.guardianPlayers)
        .where(eq(schema.guardianPlayers.userId, parent.id));
      expect(links.length).toBeGreaterThan(0);
    }
  });

  it("includes a family with siblings, for the multi-child flow", async () => {
    expect(SEED_FAMILIES.some((f) => f.players.length >= 2)).toBe(true);
    const counts = await tableCounts();
    expect(counts.players).toBe(SEED_FAMILIES.flatMap((f) => f.players).length);
    expect(counts.playerHealthInfo).toBe(counts.players);
  });

  it("uses only reserved example.test addresses", async () => {
    const users = await db.select({ email: schema.user.email }).from(schema.user);
    for (const u of users) expect(u.email).toMatch(/@example\.test$/);
  });

  it("creates no registrations, orders or audit rows", async () => {
    const counts = await tableCounts();
    expect(counts.registrations).toBe(0);
    const [orders] = await db.select({ n: count() }).from(schema.orders);
    const [audit] = await db.select({ n: count() }).from(schema.adminAuditLog);
    expect(orders.n).toBe(0);
    expect(audit.n).toBe(0);
  });

  it("is idempotent: a second run changes nothing", async () => {
    const before = await tableCounts();
    const summary = await seedDatabase(db, { password: PASSWORD });
    expect(await tableCounts()).toEqual(before);
    expect(summary.familiesCreated).toBe(0);
    expect(summary.seasonsCreated).toBe(0);
    expect(summary.seasons).toBe(SEED_SEASONS.length);
  });

  it("rejects a password shorter than the sign-in minimum", async () => {
    await expect(seedDatabase(db, { password: "short" })).rejects.toThrow(/at least/i);
  });
});

describe("assertSeedAllowed", () => {
  it("refuses to run in production", () => {
    expect(() => assertSeedAllowed({ NODE_ENV: "production" })).toThrow(/production/i);
    expect(() => assertSeedAllowed({ VERCEL_ENV: "production" })).toThrow(/production/i);
  });

  it("allows development and preview", () => {
    expect(() => assertSeedAllowed({ NODE_ENV: "development" })).not.toThrow();
    expect(() => assertSeedAllowed({ VERCEL_ENV: "preview" })).not.toThrow();
  });
});

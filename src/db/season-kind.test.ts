import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb, type TestDb } from "@/lib/test-utils/pg-test-db";

// Clinics and tryouts are modelled as their own season (DECISIONS.md, 2026-12-06),
// so a player can hold active registrations in the spring season and in a
// summer clinic at the same time.

let db: TestDb;
let counter = 0;

beforeAll(async () => {
  db = await createTestDb();
});

async function seedSeason(kind?: (typeof schema.seasonKind.enumValues)[number]) {
  const n = ++counter;
  const [season] = await db
    .insert(schema.seasons)
    .values({ name: `Season ${n}`, slug: `season-kind-${n}`, ...(kind ? { kind } : {}) })
    .returning();
  const [division] = await db
    .insert(schema.divisions)
    .values({ seasonId: season.id, name: "U11 Boys", gender: "boys", priceCents: 10000 })
    .returning();
  return { season, division };
}

describe("seasons.kind", () => {
  it("defaults to 'season'", async () => {
    const { season } = await seedSeason();
    expect(season.kind).toBe("season");
  });

  it("accepts clinic and tryout", async () => {
    const clinic = await seedSeason("clinic");
    const tryout = await seedSeason("tryout");
    expect(clinic.season.kind).toBe("clinic");
    expect(tryout.season.kind).toBe("tryout");
  });

  it("rejects an unknown kind", async () => {
    await expect(
      db.execute(
        sql`INSERT INTO seasons (name, slug, kind) VALUES ('Bad', 'season-kind-bad', 'camp')`,
      ),
    ).rejects.toThrow();
  });

  it("lets one player hold active registrations in a season and a clinic", async () => {
    const spring = await seedSeason("season");
    const clinic = await seedSeason("clinic");
    const [player] = await db
      .insert(schema.players)
      .values({ firstName: "Kid", lastName: "Both", birthDate: "2015-05-05" })
      .returning();

    const rows = await db
      .insert(schema.registrations)
      .values([
        { playerId: player.id, seasonId: spring.season.id, divisionId: spring.division.id },
        { playerId: player.id, seasonId: clinic.season.id, divisionId: clinic.division.id },
      ])
      .returning();

    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === "pending_payment")).toBe(true);
  });
});

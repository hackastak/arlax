import { PGlite } from "@electric-sql/pglite";
import { and, count, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import * as schema from "@/db/schema";
import { SEAT_HOLDING_STATUSES } from "@/lib/checkout-contract";

/**
 * In-memory Postgres (PGlite) with the REAL migrations from ./drizzle applied,
 * so tests exercise real transactions, constraints and ON CONFLICT behaviour.
 * No network, no env vars.
 */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../../../drizzle", import.meta.url)),
  });
  return db;
}
export type TestDb = Awaited<ReturnType<typeof createTestDb>>;

let counter = 0;

export type SeededOrder = {
  n: number;
  userId: string;
  orderId: string;
  sessionId: string;
  paymentIntentId: string;
  divisionId: string;
  total: number;
  registrationIds: string[];
  itemIds: string[];
};

/** One purchaser, one division, one order with an item + registration per price. */
export async function seedOrder(
  db: TestDb,
  opts: { prices?: number[]; orderStatus?: typeof schema.orders.$inferSelect["status"] } = {},
): Promise<SeededOrder> {
  const n = ++counter;
  const prices = opts.prices ?? [10000, 10000];

  await db.insert(schema.user).values({
    id: `auth-${n}`,
    name: "Test Parent",
    email: `parent${n}@example.test`,
  });
  const [appUser] = await db
    .insert(schema.users)
    .values({
      authUserId: `auth-${n}`,
      email: `parent${n}@example.test`,
      fullName: "Test Parent",
    })
    .returning();
  const [season] = await db
    .insert(schema.seasons)
    .values({ name: `Season ${n}`, slug: `season-${n}` })
    .returning();
  const [division] = await db
    .insert(schema.divisions)
    .values({
      seasonId: season.id,
      name: "U11 Boys",
      gender: "boys",
      priceCents: 10000,
      capacity: 20,
    })
    .returning();

  const total = prices.reduce((a, b) => a + b, 0);
  const sessionId = `cs_test_${n}`;
  const [order] = await db
    .insert(schema.orders)
    .values({
      userId: appUser.id,
      status: opts.orderStatus ?? "pending",
      amountTotalCents: total,
      stripeSessionId: sessionId,
    })
    .returning();

  const registrationIds: string[] = [];
  const itemIds: string[] = [];
  for (const [i, price] of prices.entries()) {
    const [player] = await db
      .insert(schema.players)
      .values({ firstName: `Kid${i}`, lastName: `Test${n}`, birthDate: "2015-05-05" })
      .returning();
    const [reg] = await db
      .insert(schema.registrations)
      .values({
        playerId: player.id,
        seasonId: season.id,
        divisionId: division.id,
        status: "pending_payment",
        registeredBy: appUser.id,
      })
      .returning();
    const [item] = await db
      .insert(schema.orderItems)
      .values({
        orderId: order.id,
        registrationId: reg.id,
        description: `U11 Boys registration ${i}`,
        amountCents: price,
      })
      .returning();
    registrationIds.push(reg.id);
    itemIds.push(item.id);
  }

  return {
    n,
    userId: appUser.id,
    orderId: order.id,
    sessionId,
    paymentIntentId: `pi_test_${n}`,
    divisionId: division.id,
    total,
    registrationIds,
    itemIds,
  };
}

/** Seats currently occupied in a division (what a capacity check would count). */
export async function heldSeats(db: TestDb, divisionId: string): Promise<number> {
  const [row] = await db
    .select({ c: count() })
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.divisionId, divisionId),
        inArray(schema.registrations.status, [...SEAT_HOLDING_STATUSES]),
      ),
    );
  return row.c;
}

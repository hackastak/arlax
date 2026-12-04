import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { POST } from "@/app/api/stripe/webhook/route";
import {
  createTestDb,
  heldSeats,
  seedOrder,
  type SeededOrder,
  type TestDb,
} from "./test-utils/pg-test-db";

// The route is exercised for real; only its two factories are swapped for an
// in-memory Postgres (PGlite) and a Stripe client that never touches the network.
const holder = vi.hoisted(() => ({ db: undefined as unknown, stripe: undefined as unknown }));
vi.mock("@/lib/db", () => ({ getDb: () => holder.db }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => holder.stripe }));

const SECRET = "whsec_fake_secret_for_unit_tests_only";

let db: TestDb;
let stripe: Stripe;
let refundList: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
  db = await createTestDb();
  stripe = new Stripe("sk_test_fake_key_for_unit_tests_only");
  holder.db = db;
  holder.stripe = stripe;
}, 60_000);

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  refundList = vi.spyOn(stripe.refunds, "list");
});

afterEach(() => {
  vi.restoreAllMocks();
});

// --------------------------------------------------------------- builders ---
let eventCounter = 0;

function buildEvent(type: string, object: unknown, id = `evt_test_${++eventCounter}`) {
  return {
    id,
    object: "event",
    api_version: "2026-01-01",
    created: 1_700_000_000,
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
    data: { object },
  };
}

function signed(event: unknown, opts: { secret?: string; tamper?: boolean } = {}) {
  const payload = JSON.stringify(event);
  const header = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: opts.secret ?? SECRET,
  });
  return new Request("http://localhost/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": header, "content-type": "application/json" },
    body: opts.tamper ? payload + " " : payload,
  });
}

async function send(event: unknown) {
  const res = await POST(signed(event));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

function session(seed: SeededOrder, over: Record<string, unknown> = {}) {
  return {
    id: seed.sessionId,
    object: "checkout.session",
    payment_status: "paid",
    payment_intent: seed.paymentIntentId,
    amount_total: seed.total,
    currency: "usd",
    metadata: { order_id: seed.orderId },
    ...over,
  };
}

function charge(seed: SeededOrder) {
  return {
    id: `ch_test_${seed.n}`,
    object: "charge",
    payment_intent: seed.paymentIntentId,
    amount: seed.total,
  };
}

function refund(seed: SeededOrder, id: string, amount: number, metadata: Record<string, string> = {}) {
  return {
    id,
    object: "refund",
    amount,
    status: "succeeded",
    reason: null,
    metadata,
    charge: `ch_test_${seed.n}`,
  };
}

function listRefunds(...items: unknown[]) {
  refundList.mockResolvedValue({ data: items } as never);
}

async function pay(seed: SeededOrder) {
  const r = await send(buildEvent("checkout.session.completed", session(seed)));
  expect(r.status).toBe(200);
}

const getOrder = async (id: string) =>
  (await db.select().from(schema.orders).where(eq(schema.orders.id, id)))[0];
const getRegs = async (ids: string[]) => {
  const rows = await db.select().from(schema.registrations);
  return ids.map((id) => rows.find((r) => r.id === id)!.status);
};
const getEventRow = async (id: string) =>
  (await db.select().from(schema.stripeEvents).where(eq(schema.stripeEvents.stripeEventId, id)))[0];
const paymentsOf = (orderId: string) =>
  db.select().from(schema.payments).where(eq(schema.payments.orderId, orderId));
const refundsOf = (orderId: string) =>
  db.select().from(schema.refunds).where(eq(schema.refunds.orderId, orderId));
const auditOf = (orderId: string) =>
  db.select().from(schema.adminAuditLog).where(eq(schema.adminAuditLog.entityId, orderId));

// ------------------------------------------------------------------ tests ---
describe("webhook route: signature and idempotency", () => {
  it("rejects a missing signature header", async () => {
    const res = await POST(new Request("http://localhost/api/stripe/webhook", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });

  it("rejects an invalid signature (wrong secret or tampered body) and records nothing", async () => {
    const seed = await seedOrder(db);
    const event = buildEvent("checkout.session.completed", session(seed));
    expect((await POST(signed(event, { secret: "whsec_wrong" }))).status).toBe(400);
    expect((await POST(signed(event, { tamper: true }))).status).toBe(400);
    expect(await getEventRow(event.id)).toBeUndefined();
    expect((await getOrder(seed.orderId)).status).toBe("pending");
  });

  it("accepts a valid signature and marks the event processed", async () => {
    const seed = await seedOrder(db);
    const event = buildEvent("checkout.session.completed", session(seed));
    const r = await send(event);
    expect(r).toMatchObject({ status: 200, body: { received: true, outcome: "applied" } });
    expect((await getEventRow(event.id)).processedAt).not.toBeNull();
  });

  it("skips a duplicate event id without re-applying", async () => {
    const seed = await seedOrder(db);
    const event = buildEvent("checkout.session.completed", session(seed));
    await send(event);
    const again = await send(event);
    expect(again.body).toMatchObject({ received: true, duplicate: true });
    expect(await paymentsOf(seed.orderId)).toHaveLength(1);
    expect(await auditOf(seed.orderId)).toHaveLength(1);
  });

  it("is idempotent across DIFFERENT event ids for the same session", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    const again = await send(buildEvent("checkout.session.completed", session(seed)));
    expect(again.body.outcome).toBe("noop");
    expect(await paymentsOf(seed.orderId)).toHaveLength(1);
    expect(await auditOf(seed.orderId)).toHaveLength(1);
  });

  it("records unhandled event types as ignored (no-op)", async () => {
    const event = buildEvent("customer.created", { id: "cus_1", object: "customer" });
    const r = await send(event);
    expect(r).toMatchObject({ status: 200, body: { outcome: "ignored" } });
    expect((await getEventRow(event.id)).processedAt).not.toBeNull();
  });

  it("releases the claim and returns 500 when a handler fails, so a retry succeeds", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    const event = buildEvent("charge.refunded", charge(seed));

    refundList.mockRejectedValueOnce(new Error("stripe is down"));
    expect((await POST(signed(event))).status).toBe(500);
    expect(await getEventRow(event.id)).toBeUndefined(); // claim released

    listRefunds(refund(seed, `re_${seed.n}_a`, seed.total));
    const retry = await send(event); // same event id, as Stripe would retry
    expect(retry).toMatchObject({ status: 200, body: { outcome: "applied" } });
  });
});

describe("checkout.session.* events", () => {
  it("marks an order paid ONLY from the webhook, with payment row, confirmed seats and audit", async () => {
    const seed = await seedOrder(db);
    // Before any webhook: nothing is paid, seats are only held.
    expect((await getOrder(seed.orderId)).status).toBe("pending");
    expect(await getRegs(seed.registrationIds)).toEqual(["pending_payment", "pending_payment"]);
    expect(await paymentsOf(seed.orderId)).toHaveLength(0);
    // An unrelated event does not change it.
    await send(buildEvent("customer.created", { id: "cus_2", object: "customer" }));
    expect((await getOrder(seed.orderId)).status).toBe("pending");

    await pay(seed);

    const order = await getOrder(seed.orderId);
    expect(order.status).toBe("paid");
    expect(order.paidAt).not.toBeNull();
    expect(order.stripePaymentIntentId).toBe(seed.paymentIntentId);
    const [payment] = await paymentsOf(seed.orderId);
    expect(payment).toMatchObject({
      stripePaymentIntentId: seed.paymentIntentId,
      amountCents: seed.total,
      status: "succeeded",
    });
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "confirmed"]);
    expect(await heldSeats(db, seed.divisionId)).toBe(2);
    const [audit] = await auditOf(seed.orderId);
    expect(audit).toMatchObject({ action: "stripe.order.paid", actorUserId: null });
  });

  it("async method: completed+unpaid -> processing (seat held), then async success -> paid", async () => {
    const seed = await seedOrder(db);
    await send(buildEvent("checkout.session.completed", session(seed, { payment_status: "unpaid" })));

    expect((await getOrder(seed.orderId)).status).toBe("processing");
    expect(await getRegs(seed.registrationIds)).toEqual(["pending_payment", "pending_payment"]);
    expect(await paymentsOf(seed.orderId)).toHaveLength(0);
    expect(await heldSeats(db, seed.divisionId)).toBe(2);

    await send(buildEvent("checkout.session.async_payment_succeeded", session(seed)));
    expect((await getOrder(seed.orderId)).status).toBe("paid");
    expect(await paymentsOf(seed.orderId)).toHaveLength(1);
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "confirmed"]);
  });

  it("async failure: order failed, registrations cancelled, seats freed", async () => {
    const seed = await seedOrder(db);
    await send(buildEvent("checkout.session.completed", session(seed, { payment_status: "unpaid" })));
    await send(buildEvent("checkout.session.async_payment_failed", session(seed, { payment_status: "unpaid" })));

    expect((await getOrder(seed.orderId)).status).toBe("failed");
    expect(await getRegs(seed.registrationIds)).toEqual(["cancelled", "cancelled"]);
    expect(await heldSeats(db, seed.divisionId)).toBe(0);
    expect(await paymentsOf(seed.orderId)).toHaveLength(0);
  });

  it("expired session: order expired, hold released, seats freed (once)", async () => {
    const seed = await seedOrder(db);
    expect(await heldSeats(db, seed.divisionId)).toBe(2);

    await send(buildEvent("checkout.session.expired", session(seed, { payment_status: "unpaid" })));
    expect((await getOrder(seed.orderId)).status).toBe("expired");
    expect(await getRegs(seed.registrationIds)).toEqual(["cancelled", "cancelled"]);
    expect(await heldSeats(db, seed.divisionId)).toBe(0);

    const again = await send(buildEvent("checkout.session.expired", session(seed)));
    expect(again.body.outcome).toBe("noop");
    expect(await auditOf(seed.orderId)).toHaveLength(1);
  });

  it("never downgrades a paid order when an expired/failed event arrives late", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    await send(buildEvent("checkout.session.expired", session(seed)));
    await send(buildEvent("checkout.session.async_payment_failed", session(seed)));
    expect((await getOrder(seed.orderId)).status).toBe("paid");
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "confirmed"]);
  });

  it("honours money that arrives after the order was expired locally, and flags it", async () => {
    const seed = await seedOrder(db);
    await send(buildEvent("checkout.session.expired", session(seed)));
    await pay(seed);
    expect((await getOrder(seed.orderId)).status).toBe("paid");
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "confirmed"]);
    const paidAudit = (await auditOf(seed.orderId)).find((a) => a.action === "stripe.order.paid");
    expect(paidAudit?.after).toMatchObject({ anomaly: "paid_after_release" });
  });

  it("unknown order: 200, logged, event marked processed, nothing written", async () => {
    const seed = await seedOrder(db);
    const event = buildEvent("checkout.session.completed", session(seed, { id: "cs_not_in_db" }));
    const r = await send(event);
    expect(r).toMatchObject({ status: 200, body: { outcome: "unknown_order" } });
    expect((await getEventRow(event.id)).processedAt).not.toBeNull();
    expect(console.error).toHaveBeenCalled();
    expect(await paymentsOf(seed.orderId)).toHaveLength(0);
    expect((await getOrder(seed.orderId)).status).toBe("pending");
  });
});

describe("charge.refunded", () => {
  it("per-child partial refund via metadata, then the other child; never double-applied", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    const re1 = refund(seed, `re_${seed.n}_1`, 10000, { order_item_id: seed.itemIds[1] });

    listRefunds(re1);
    const first = await send(buildEvent("charge.refunded", charge(seed)));
    expect(first.body.outcome).toBe("applied");

    let order = await getOrder(seed.orderId);
    expect(order).toMatchObject({ status: "partially_refunded", amountRefundedCents: 10000 });
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "refunded"]);
    expect(await heldSeats(db, seed.divisionId)).toBe(1); // only the refunded child's seat is freed
    const [row] = await refundsOf(seed.orderId);
    expect(row).toMatchObject({ orderItemId: seed.itemIds[1], amountCents: 10000, status: "succeeded" });
    const [payment] = await paymentsOf(seed.orderId);
    expect(payment).toMatchObject({ status: "partially_refunded", stripeChargeId: `ch_test_${seed.n}` });

    // Stripe redelivers under a new event id: same refund list -> no-op.
    const redelivered = await send(buildEvent("charge.refunded", charge(seed)));
    expect(redelivered.body.outcome).toBe("noop");
    expect(await refundsOf(seed.orderId)).toHaveLength(1);
    expect((await getOrder(seed.orderId)).amountRefundedCents).toBe(10000);

    // Second child refunded later: only the NEW refund is applied.
    const re2 = refund(seed, `re_${seed.n}_2`, 10000, { order_item_id: seed.itemIds[0] });
    listRefunds(re1, re2);
    await send(buildEvent("charge.refunded", charge(seed)));
    order = await getOrder(seed.orderId);
    expect(order).toMatchObject({ status: "refunded", amountRefundedCents: 20000 });
    expect(await getRegs(seed.registrationIds)).toEqual(["refunded", "refunded"]);
    expect(await heldSeats(db, seed.divisionId)).toBe(0);
    expect(await refundsOf(seed.orderId)).toHaveLength(2);
    expect((await paymentsOf(seed.orderId))[0].status).toBe("refunded");
  });

  it("full refund of the order without metadata marks every child refunded", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    listRefunds(refund(seed, `re_${seed.n}_full`, seed.total));
    await send(buildEvent("charge.refunded", charge(seed)));

    expect(await getOrder(seed.orderId)).toMatchObject({ status: "refunded", amountRefundedCents: seed.total });
    expect(await getRegs(seed.registrationIds)).toEqual(["refunded", "refunded"]);
    expect(await heldSeats(db, seed.divisionId)).toBe(0);
    const [row] = await refundsOf(seed.orderId);
    expect(row.orderItemId).toBeNull(); // whole-order refund
  });

  it("amount-matches a refund to the single item with that price", async () => {
    const seed = await seedOrder(db, { prices: [10000, 5000] });
    await pay(seed);
    listRefunds(refund(seed, `re_${seed.n}_m`, 5000));
    await send(buildEvent("charge.refunded", charge(seed)));
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "refunded"]);
    expect((await refundsOf(seed.orderId))[0].orderItemId).toBe(seed.itemIds[1]);
  });

  it("partial-amount refund of one child's fee keeps that registration confirmed", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    listRefunds(refund(seed, `re_${seed.n}_p`, 2500, { order_item_id: seed.itemIds[0] }));
    await send(buildEvent("charge.refunded", charge(seed)));

    expect(await getOrder(seed.orderId)).toMatchObject({ status: "partially_refunded", amountRefundedCents: 2500 });
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "confirmed"]);
    expect(await heldSeats(db, seed.divisionId)).toBe(2);
    const items = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, seed.orderId));
    expect(items.find((i) => i.id === seed.itemIds[0])?.refundedCents).toBe(2500);
  });

  it("records an ambiguous refund (equal-priced items, no metadata) as unattributed and flags it", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    listRefunds(refund(seed, `re_${seed.n}_amb`, 10000));
    await send(buildEvent("charge.refunded", charge(seed)));

    expect(await getOrder(seed.orderId)).toMatchObject({ status: "partially_refunded", amountRefundedCents: 10000 });
    expect((await refundsOf(seed.orderId))[0].orderItemId).toBeNull();
    expect(await getRegs(seed.registrationIds)).toEqual(["confirmed", "confirmed"]); // no guess
    const audit = (await auditOf(seed.orderId)).find((a) => a.action === "stripe.order.refund_recorded");
    expect(audit?.after).toMatchObject({ unattributedRefunds: [`re_${seed.n}_amb`] });
  });

  it("ignores failed/canceled refunds", async () => {
    const seed = await seedOrder(db);
    await pay(seed);
    listRefunds({ ...refund(seed, `re_${seed.n}_x`, 10000), status: "failed" });
    const r = await send(buildEvent("charge.refunded", charge(seed)));
    expect(r.body.outcome).toBe("noop");
    expect(await refundsOf(seed.orderId)).toHaveLength(0);
    expect((await getOrder(seed.orderId)).status).toBe("paid");
  });

  it("unknown charge/payment: 200, logged, event marked processed", async () => {
    const event = buildEvent("charge.refunded", { id: "ch_unknown", object: "charge", payment_intent: "pi_unknown" });
    listRefunds();
    const r = await send(event);
    expect(r).toMatchObject({ status: 200, body: { outcome: "unknown_payment" } });
    expect((await getEventRow(event.id)).processedAt).not.toBeNull();
  });
});

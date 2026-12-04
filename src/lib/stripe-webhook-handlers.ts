import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type Stripe from "stripe";
import * as schema from "@/db/schema";
import { redactAuditPayload } from "./audit";
import { STRIPE_METADATA } from "./checkout-contract";

const {
  adminAuditLog,
  orderItems,
  orders,
  payments,
  refunds,
  registrations,
  stripeEvents,
  users,
} = schema;

/**
 * Stripe webhook handlers.
 *
 * Contract with the route (src/app/api/stripe/webhook/route.ts):
 *  - The route verifies the signature and CLAIMS the event id in `stripe_events`
 *    (ON CONFLICT DO NOTHING) before calling `processStripeEvent`.
 *  - `processStripeEvent` applies ALL database writes for the event plus
 *    `stripe_events.processed_at` in ONE transaction. If anything throws, the
 *    transaction rolls back, the route deletes the claim and returns 500, and
 *    Stripe retries.
 *  - Every handler is idempotent on its own state (not only on the event id):
 *    the same effect delivered under a different event id is a no-op.
 *
 * Rules (see docs/ARCHITECTURE.md): orders become `paid` ONLY here; expiry and
 * failure release the seat; no PII / medical data in logs or audit entries.
 */

/** Any Drizzle Postgres database or transaction (neon-serverless, pglite...). */
export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export type WebhookContext = {
  db: AppDb;
  stripe: Pick<Stripe, "refunds">;
};

export type HandlerOutcome =
  | "applied" // state changed
  | "noop" // valid event, nothing to do (already applied / not applicable)
  | "unknown_order" // no order for this Checkout Session (logged; NOT retried)
  | "unknown_payment" // charge.refunded for a charge we have no payment for
  | "ignored"; // event type we don't handle (recorded only)

export type HandlerResult = { outcome: HandlerOutcome; detail?: string };

type Order = typeof orders.$inferSelect;
type OrderItem = typeof orderItems.$inferSelect;

const PAID_STATES: Order["status"][] = ["paid", "partially_refunded", "refunded"];
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ----------------------------------------------------------------- helpers --
function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

async function lockOrderBySession(tx: AppDb, sessionId: string) {
  // FOR UPDATE serialises concurrent events for the same order
  // (e.g. completed vs expired arriving together).
  const rows = await tx
    .select()
    .from(orders)
    .where(eq(orders.stripeSessionId, sessionId))
    .for("update");
  return rows[0] ?? null;
}

async function registrationIdsFor(tx: AppDb, orderId: string): Promise<string[]> {
  const rows = await tx
    .select({ registrationId: orderItems.registrationId })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  return rows.map((r) => r.registrationId);
}

async function writeAudit(
  tx: AppDb,
  entry: {
    action: string;
    orderId: string;
    eventId: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  },
) {
  await tx.insert(adminAuditLog).values({
    actorUserId: null, // system: Stripe webhook
    action: entry.action,
    entityType: "order",
    entityId: entry.orderId,
    before: redactAuditPayload(entry.before),
    after: redactAuditPayload({
      ...entry.after,
      source: "stripe_webhook",
      stripeEventId: entry.eventId,
    }),
  });
}

function unknownOrder(kind: string, sessionId: string, money: boolean): HandlerResult {
  // The event is still marked processed (return value, not an exception), so
  // Stripe does not retry forever. A paid-but-unknown session is logged as an
  // ERROR because someone may have paid without an order.
  const msg = `[stripe] ${kind}: no order for session ${sessionId}`;
  if (money) console.error(msg);
  else console.warn(msg);
  return { outcome: "unknown_order", detail: sessionId };
}

// ------------------------------------------------------ checkout.session.* --

/** Shared "payment confirmed" transition. Only ever called from webhook events. */
async function markOrderPaid(
  tx: AppDb,
  session: Stripe.Checkout.Session,
  eventId: string,
  kind: string,
): Promise<HandlerResult> {
  const order = await lockOrderBySession(tx, session.id);
  if (!order) return unknownOrder(kind, session.id, true);
  if (PAID_STATES.includes(order.status)) {
    return { outcome: "noop", detail: "already paid" };
  }

  // Paid after we released the seat (expired/failed locally but Stripe took the
  // money). Never drop money silently: honour the payment, flag it for an admin.
  const paidAfterRelease = order.status === "expired" || order.status === "failed";
  const now = new Date();
  const paymentIntentId = idOf(session.payment_intent);
  const amount = session.amount_total ?? order.amountTotalCents;
  const amountMismatch = amount !== order.amountTotalCents;
  if (paidAfterRelease || amountMismatch) {
    console.error(
      `[stripe] order ${order.id}: anomaly paidAfterRelease=${paidAfterRelease} amountMismatch=${amountMismatch}`,
    );
  }

  await tx
    .update(orders)
    .set({
      status: "paid",
      paidAt: now,
      stripePaymentIntentId: paymentIntentId ?? order.stripePaymentIntentId,
    })
    .where(eq(orders.id, order.id));

  // Free ($0 / fully discounted) sessions have no PaymentIntent, so no payment row.
  if (paymentIntentId) {
    await tx
      .insert(payments)
      .values({
        orderId: order.id,
        stripePaymentIntentId: paymentIntentId,
        amountCents: amount,
        status: "succeeded",
        paidAt: now,
      })
      .onConflictDoNothing({ target: payments.stripePaymentIntentId });
  }

  const registrationIds = await registrationIdsFor(tx, order.id);
  if (registrationIds.length > 0) {
    await tx
      .update(registrations)
      .set({ status: "confirmed" })
      .where(
        and(
          inArray(registrations.id, registrationIds),
          inArray(
            registrations.status,
            paidAfterRelease ? ["pending_payment", "cancelled"] : ["pending_payment"],
          ),
        ),
      );
  }

  await writeAudit(tx, {
    action: "stripe.order.paid",
    orderId: order.id,
    eventId,
    before: { status: order.status },
    after: {
      status: "paid",
      amountCents: amount,
      ...(paidAfterRelease ? { anomaly: "paid_after_release" } : {}),
      ...(amountMismatch ? { anomaly_amount_expected: order.amountTotalCents } : {}),
    },
  });
  return { outcome: "applied", detail: "paid" };
}

export async function handleCheckoutSessionCompleted(
  tx: AppDb,
  session: Stripe.Checkout.Session,
  eventId: string,
): Promise<HandlerResult> {
  // Card payments are "paid" immediately. Async methods (e.g. bank debit) are
  // "unpaid" until async_payment_succeeded/failed arrives.
  if (
    session.payment_status === "paid" ||
    session.payment_status === "no_payment_required"
  ) {
    return markOrderPaid(tx, session, eventId, "checkout.session.completed");
  }

  const order = await lockOrderBySession(tx, session.id);
  if (!order) return unknownOrder("checkout.session.completed", session.id, true);
  if (order.status !== "pending") {
    return { outcome: "noop", detail: `order is ${order.status}` };
  }
  // The session is complete but money hasn't arrived: keep the seat held.
  await tx
    .update(orders)
    .set({ status: "processing", stripePaymentIntentId: idOf(session.payment_intent) })
    .where(eq(orders.id, order.id));
  await writeAudit(tx, {
    action: "stripe.order.processing",
    orderId: order.id,
    eventId,
    before: { status: order.status },
    after: { status: "processing" },
  });
  return { outcome: "applied", detail: "processing" };
}

export async function handleAsyncPaymentSucceeded(
  tx: AppDb,
  session: Stripe.Checkout.Session,
  eventId: string,
): Promise<HandlerResult> {
  return markOrderPaid(tx, session, eventId, "checkout.session.async_payment_succeeded");
}

/** Releases the seat holds of an order that will never be paid. */
async function releaseOrder(
  tx: AppDb,
  session: Stripe.Checkout.Session,
  eventId: string,
  kind: string,
  newStatus: "expired" | "failed",
  fromStatuses: Order["status"][],
): Promise<HandlerResult> {
  const order = await lockOrderBySession(tx, session.id);
  if (!order) return unknownOrder(kind, session.id, false);
  if (!fromStatuses.includes(order.status)) {
    // e.g. already paid: never downgrade a paid order.
    return { outcome: "noop", detail: `order is ${order.status}` };
  }

  await tx.update(orders).set({ status: newStatus }).where(eq(orders.id, order.id));

  const registrationIds = await registrationIdsFor(tx, order.id);
  if (registrationIds.length > 0) {
    // Only release HOLDS; never touch a confirmed registration.
    await tx
      .update(registrations)
      .set({ status: "cancelled" })
      .where(
        and(
          inArray(registrations.id, registrationIds),
          eq(registrations.status, "pending_payment"),
        ),
      );
  }

  await writeAudit(tx, {
    action: `stripe.order.${newStatus}`,
    orderId: order.id,
    eventId,
    before: { status: order.status },
    after: { status: newStatus, seatsReleased: registrationIds.length },
  });
  return { outcome: "applied", detail: newStatus };
}

export async function handleAsyncPaymentFailed(
  tx: AppDb,
  session: Stripe.Checkout.Session,
  eventId: string,
): Promise<HandlerResult> {
  return releaseOrder(
    tx,
    session,
    eventId,
    "checkout.session.async_payment_failed",
    "failed",
    ["pending", "processing"],
  );
}

export async function handleCheckoutSessionExpired(
  tx: AppDb,
  session: Stripe.Checkout.Session,
  eventId: string,
): Promise<HandlerResult> {
  // Only an order that never reached `processing`/`paid` can expire.
  return releaseOrder(
    tx,
    session,
    eventId,
    "checkout.session.expired",
    "expired",
    ["pending"],
  );
}

// ---------------------------------------------------------- charge.refunded --

/**
 * `charge.refunded` does not say WHICH refund is new or what it was for, and in
 * current API versions the charge's `refunds` list is not included in events.
 * So the route fetches the charge's refunds from Stripe before the transaction
 * (see `loadRefunds`) and each refund is applied at most once, keyed by its
 * Stripe refund id (`refunds.stripe_refund_id` UNIQUE).
 */
export async function loadRefunds(
  stripe: WebhookContext["stripe"],
  charge: Stripe.Charge,
): Promise<Stripe.Refund[]> {
  const embedded = (charge as { refunds?: { data?: Stripe.Refund[] } }).refunds?.data;
  if (Array.isArray(embedded)) return embedded;
  const list = await stripe.refunds.list({ charge: charge.id, limit: 100 });
  return list.data;
}

function mapRefundStatus(status: string | null): "pending" | "succeeded" | null {
  if (status === "succeeded") return "succeeded";
  if (status === "pending" || status === "requires_action") return "pending";
  return null; // failed / canceled: not recorded
}

/**
 * Attribution of a refund to an order item, in priority order:
 *  1. `metadata.order_item_id` on the Stripe refund (set at refund time via
 *     `refundMetadataForItem`). Reliable.
 *  2. Amount matching: exactly ONE not-yet-refunded item whose price equals the
 *     refund amount.
 *  3. Refund equals everything still refundable on a multi-item order:
 *     whole-order refund (all items).
 *  4. Otherwise UNATTRIBUTED: the refund and order totals are recorded, but no
 *     item/registration changes; the audit entry flags it for an admin.
 * Limitation: with equal-priced items (two kids, same fee) and no metadata, case
 * 2 is ambiguous, so it falls to 4. Always set the metadata when refunding.
 */
function attribute(
  refund: Stripe.Refund,
  items: OrderItem[],
): { kind: "item"; item: OrderItem } | { kind: "whole" } | { kind: "none" } {
  const metaItemId = refund.metadata?.[STRIPE_METADATA.orderItemId];
  if (metaItemId) {
    const item = items.find((i) => i.id === metaItemId);
    if (item) return { kind: "item", item };
  }
  const exact = items.filter(
    (i) => i.refundedCents === 0 && i.amountCents === refund.amount,
  );
  if (exact.length === 1) return { kind: "item", item: exact[0] };

  const remaining = items.reduce((s, i) => s + (i.amountCents - i.refundedCents), 0);
  if (items.length > 1 && refund.amount === remaining) return { kind: "whole" };
  return { kind: "none" };
}

export async function handleChargeRefunded(
  tx: AppDb,
  charge: Stripe.Charge,
  eventId: string,
  stripeRefunds: Stripe.Refund[],
): Promise<HandlerResult> {
  const paymentIntentId = idOf(charge.payment_intent);

  // Find our payment by PaymentIntent id (preferred) or charge id.
  let payment: typeof payments.$inferSelect | undefined;
  if (paymentIntentId) {
    [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.stripePaymentIntentId, paymentIntentId));
  }
  if (!payment) {
    [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.stripeChargeId, charge.id));
  }
  if (!payment) {
    console.warn(`[stripe] charge.refunded: no payment for charge ${charge.id}`);
    return { outcome: "unknown_payment", detail: charge.id };
  }
  if (!payment.stripeChargeId) {
    await tx
      .update(payments)
      .set({ stripeChargeId: charge.id })
      .where(eq(payments.id, payment.id));
  }

  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.id, payment.orderId))
    .for("update");
  if (!order) return { outcome: "unknown_payment", detail: payment.orderId };

  // Which refunds are new? (already-recorded ids are skipped: never double-apply)
  const candidates = stripeRefunds.filter(
    (r) => r.amount > 0 && mapRefundStatus(r.status) !== null,
  );
  const known =
    candidates.length === 0
      ? []
      : await tx
          .select({ stripeRefundId: refunds.stripeRefundId })
          .from(refunds)
          .where(
            inArray(
              refunds.stripeRefundId,
              candidates.map((r) => r.id),
            ),
          );
  const knownIds = new Set(known.map((k) => k.stripeRefundId));
  const fresh = candidates.filter((r) => !knownIds.has(r.id));
  if (fresh.length === 0) return { outcome: "noop", detail: "refunds already recorded" };

  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const touched = new Set<string>();
  const unattributed: string[] = [];
  const overRefunded: string[] = [];

  for (const refund of fresh) {
    const target = attribute(refund, items);
    let orderItemId: string | null = null;

    if (target.kind === "item") {
      const room = target.item.amountCents - target.item.refundedCents;
      if (refund.amount > room) overRefunded.push(refund.id);
      target.item.refundedCents += Math.min(refund.amount, room);
      orderItemId = target.item.id;
      touched.add(target.item.id);
    } else if (target.kind === "whole") {
      for (const item of items) {
        item.refundedCents = item.amountCents;
        touched.add(item.id);
      }
    } else {
      unattributed.push(refund.id);
    }

    let issuedBy: string | null = null;
    const issuer = refund.metadata?.[STRIPE_METADATA.issuedBy];
    if (issuer && UUID_RE.test(issuer)) {
      const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, issuer));
      issuedBy = u?.id ?? null;
    }

    await tx
      .insert(refunds)
      .values({
        paymentId: payment.id,
        orderId: order.id,
        orderItemId,
        stripeRefundId: refund.id,
        amountCents: refund.amount,
        reason: refund.reason ?? null,
        status: mapRefundStatus(refund.status) ?? "pending",
        issuedBy,
      })
      .onConflictDoNothing({ target: refunds.stripeRefundId });
  }

  // Persist item totals and free the seat of every FULLY refunded child.
  // A partial refund of one child's fee leaves that registration confirmed.
  for (const item of items) {
    if (!touched.has(item.id)) continue;
    await tx
      .update(orderItems)
      .set({ refundedCents: item.refundedCents })
      .where(eq(orderItems.id, item.id));
    if (item.refundedCents >= item.amountCents) {
      await tx
        .update(registrations)
        .set({ status: "refunded" })
        .where(
          and(
            eq(registrations.id, item.registrationId),
            ne(registrations.status, "refunded"),
          ),
        );
    }
  }

  // Order/payment totals are recomputed from the refunds table (idempotent).
  const [sum] = await tx
    .select({ total: sql<number>`coalesce(sum(${refunds.amountCents}), 0)::int` })
    .from(refunds)
    .where(eq(refunds.orderId, order.id));
  const refundedTotal = Math.min(sum?.total ?? 0, order.amountTotalCents);
  const orderStatus =
    refundedTotal >= order.amountTotalCents ? "refunded" : "partially_refunded";
  await tx
    .update(orders)
    .set({ amountRefundedCents: refundedTotal, status: orderStatus })
    .where(eq(orders.id, order.id));
  await tx
    .update(payments)
    .set({
      status: refundedTotal >= payment.amountCents ? "refunded" : "partially_refunded",
    })
    .where(eq(payments.id, payment.id));

  await writeAudit(tx, {
    action: "stripe.order.refund_recorded",
    orderId: order.id,
    eventId,
    before: { status: order.status, amountRefundedCents: order.amountRefundedCents },
    after: {
      status: orderStatus,
      amountRefundedCents: refundedTotal,
      newRefunds: fresh.map((r) => ({ id: r.id, amountCents: r.amount })),
      ...(unattributed.length ? { unattributedRefunds: unattributed } : {}),
      ...(overRefunded.length ? { overRefundedRefunds: overRefunded } : {}),
    },
  });
  if (unattributed.length) {
    console.warn(
      `[stripe] order ${order.id}: refund(s) ${unattributed.join(", ")} not attributable to an item; admin review needed`,
    );
  }
  return { outcome: "applied", detail: orderStatus };
}

// --------------------------------------------------------------- dispatcher --

async function applyEvent(
  tx: AppDb,
  event: Stripe.Event,
  prefetchedRefunds: Stripe.Refund[],
): Promise<HandlerResult> {
  switch (event.type) {
    case "checkout.session.completed":
      return handleCheckoutSessionCompleted(tx, event.data.object, event.id);
    case "checkout.session.async_payment_succeeded":
      return handleAsyncPaymentSucceeded(tx, event.data.object, event.id);
    case "checkout.session.async_payment_failed":
      return handleAsyncPaymentFailed(tx, event.data.object, event.id);
    case "checkout.session.expired":
      return handleCheckoutSessionExpired(tx, event.data.object, event.id);
    case "charge.refunded":
      return handleChargeRefunded(tx, event.data.object, event.id, prefetchedRefunds);
    // payment_intent.succeeded / payment_intent.payment_failed are deliberately
    // NOT handled: for Checkout the checkout.session.* events are the single
    // source of truth (handling both would double-apply), and a failed card
    // attempt inside Checkout lets the customer retry in the same session, so
    // it is not terminal. The charge id is learned from charge.refunded.
    default:
      return { outcome: "ignored", detail: event.type };
  }
}

/**
 * Applies one verified, already-claimed Stripe event. All writes, including
 * `stripe_events.processed_at`, commit together or not at all. Throws on
 * failure so the route can release the claim and return 500.
 */
export async function processStripeEvent(
  ctx: WebhookContext,
  event: Stripe.Event,
  claimId: string,
): Promise<HandlerResult> {
  // Network call stays OUTSIDE the transaction.
  const prefetchedRefunds =
    event.type === "charge.refunded"
      ? await loadRefunds(ctx.stripe, event.data.object)
      : [];

  return ctx.db.transaction(async (tx) => {
    const result = await applyEvent(tx, event, prefetchedRefunds);
    await tx
      .update(stripeEvents)
      .set({ processedAt: new Date() })
      .where(eq(stripeEvents.id, claimId));
    return result;
  });
}

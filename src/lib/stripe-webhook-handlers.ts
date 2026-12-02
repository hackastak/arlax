import type Stripe from "stripe";

/**
 * Stripe webhook event handlers. Called from the webhook route AFTER the event
 * id has been claimed in `stripe_events`, so each runs at most once per event
 * (but must still be idempotent: a failed run is retried by Stripe).
 *
 * RULES (see docs/ARCHITECTURE.md):
 *  - Orders become `paid` ONLY here, never from the success page redirect.
 *  - Expired/failed sessions release the seat (registrations -> cancelled).
 *  - Do not log PII or medical data.
 */

export async function handleCheckoutSessionCompleted(
  session: Stripe.Checkout.Session,
): Promise<void> {
  // TODO: find order by stripe_session_id. If session.payment_status === "paid":
  //   in one transaction -> order.status = paid, paid_at = now, store
  //   payment_intent id, insert `payments` row, registrations -> confirmed,
  //   then send confirmation email (Resend). If "unpaid" (async method such as
  //   ACH), leave the order pending and wait for async_payment_succeeded.
  console.info("[stripe] checkout.session.completed", session.id);
}

export async function handleAsyncPaymentSucceeded(
  session: Stripe.Checkout.Session,
): Promise<void> {
  // TODO: same transition as the paid branch of checkout.session.completed.
  console.info("[stripe] checkout.session.async_payment_succeeded", session.id);
}

export async function handleAsyncPaymentFailed(
  session: Stripe.Checkout.Session,
): Promise<void> {
  // TODO: order -> failed, registrations -> cancelled (frees seats), email the
  //   purchaser so they can retry.
  console.info("[stripe] checkout.session.async_payment_failed", session.id);
}

export async function handleCheckoutSessionExpired(
  session: Stripe.Checkout.Session,
): Promise<void> {
  // TODO: if order is still pending -> expired and its registrations ->
  //   cancelled, freeing the seats. Never touch an order that is already paid.
  console.info("[stripe] checkout.session.expired", session.id);
}

export async function handleChargeRefunded(
  charge: Stripe.Charge,
): Promise<void> {
  // TODO: match payment by stripe_charge_id / payment_intent; upsert `refunds`
  //   rows by stripe_refund_id; update orders.amount_refunded_cents,
  //   order_items.refunded_cents and order/registration status
  //   (partially_refunded / refunded). Webhook is the source of truth, even for
  //   refunds started from the admin UI.
  console.info("[stripe] charge.refunded", charge.id);
}

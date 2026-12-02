import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripeEvents } from "@/db/schema";
import { getDb } from "@/lib/db";
import { requireEnv } from "@/lib/env";
import { getStripe } from "@/lib/stripe";
import {
  handleAsyncPaymentFailed,
  handleAsyncPaymentSucceeded,
  handleChargeRefunded,
  handleCheckoutSessionCompleted,
  handleCheckoutSessionExpired,
} from "@/lib/stripe-webhook-handlers";

// Node.js runtime is the default (needed for Stripe signature verification and the
// Neon Pool). Route segment config (`runtime`/`dynamic`) is not allowed with
// cacheComponents; handlers that read the request are always dynamic.


async function dispatch(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
      return handleCheckoutSessionCompleted(event.data.object);
    case "checkout.session.async_payment_succeeded":
      return handleAsyncPaymentSucceeded(event.data.object);
    case "checkout.session.async_payment_failed":
      return handleAsyncPaymentFailed(event.data.object);
    case "checkout.session.expired":
      return handleCheckoutSessionExpired(event.data.object);
    case "charge.refunded":
      return handleChargeRefunded(event.data.object);
    default:
      // Unhandled types are acknowledged so Stripe doesn't retry them.
      return;
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  // Signature verification needs the RAW body: read text, never parsed JSON.
  const body = await request.text();

  let event: Stripe.Event;
  try {
    event = await getStripe().webhooks.constructEventAsync(
      body,
      signature,
      requireEnv("STRIPE_WEBHOOK_SECRET"),
    );
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const db = getDb();

  // Idempotency: claim the event id. A duplicate delivery inserts nothing.
  const claimed = await db
    .insert(stripeEvents)
    .values({
      stripeEventId: event.id,
      type: event.type,
      livemode: event.livemode,
    })
    .onConflictDoNothing({ target: stripeEvents.stripeEventId })
    .returning({ id: stripeEvents.id });

  if (claimed.length === 0) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    await dispatch(event);
    await db
      .update(stripeEvents)
      .set({ processedAt: new Date() })
      .where(eq(stripeEvents.id, claimed[0].id));
  } catch (err) {
    // Release the claim so Stripe's retry can reprocess this event.
    await db.delete(stripeEvents).where(eq(stripeEvents.id, claimed[0].id));
    console.error("[stripe] webhook handler failed", event.id, event.type, err);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

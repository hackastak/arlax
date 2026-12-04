import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripeEvents } from "@/db/schema";
import { getDb } from "@/lib/db";
import { requireEnv } from "@/lib/env";
import { getStripe } from "@/lib/stripe";
import { processStripeEvent } from "@/lib/stripe-webhook-handlers";

// Node.js runtime is the default (needed for Stripe signature verification and the
// Neon Pool). Route segment config (`runtime`/`dynamic`) is not allowed with
// cacheComponents; handlers that read the request are always dynamic.

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  // Signature verification needs the RAW body: read text, never parsed JSON.
  const body = await request.text();

  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      requireEnv("STRIPE_WEBHOOK_SECRET"),
    );
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const db = getDb();

  // Idempotency, layer 1: claim the event id. A duplicate delivery inserts nothing.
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
  const claimId = claimed[0].id;

  try {
    // Idempotency, layer 2: handlers are idempotent on order/refund state, and
    // all writes + processed_at commit in one transaction.
    const result = await processStripeEvent({ db, stripe }, event, claimId);
    console.info(`[stripe] ${event.type} ${event.id} -> ${result.outcome}`);
    return NextResponse.json({ received: true, outcome: result.outcome });
  } catch (err) {
    // Release the claim so Stripe's retry can reprocess this event.
    await db.delete(stripeEvents).where(eq(stripeEvents.id, claimId));
    console.error("[stripe] webhook handler failed", event.id, event.type, err);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }
}

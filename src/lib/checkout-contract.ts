/**
 * Contract between checkout creation (NOT BUILT YET) and the Stripe webhook
 * handlers (src/lib/stripe-webhook-handlers.ts). The registration UI and the
 * real `createOrderAndCheckout` will be built against this file.
 */
import type { registrationStatus } from "@/db/schema";

type RegistrationStatus = (typeof registrationStatus.enumValues)[number];

/**
 * Registration statuses that occupy a seat in a division. Capacity checks must
 * count exactly these; `cancelled`, `refunded` and `waitlisted` free the seat.
 *   - pending_payment = a HOLD while a Checkout Session is open / processing
 *   - confirmed       = paid (set only by the webhook)
 */
export const SEAT_HOLDING_STATUSES = [
  "pending_payment",
  "confirmed",
] as const satisfies readonly RegistrationStatus[];

/** Metadata keys. Set them on the Checkout Session and on every Stripe refund. */
export const STRIPE_METADATA = {
  /** Checkout Session metadata: our orders.id (informational; lookup is by session id). */
  orderId: "order_id",
  /** Refund metadata: order_items.id this refund is FOR. Required for per-child refunds. */
  orderItemId: "order_item_id",
  /** Refund metadata (optional): app users.id of the admin who issued the refund. */
  issuedBy: "issued_by",
} as const;

/**
 * Metadata to pass to `stripe.refunds.create({ metadata })` so the webhook can
 * attribute a refund to one child. Without it, refunds of equal-priced items
 * cannot be attributed (see docs/ARCHITECTURE.md).
 */
export function refundMetadataForItem(
  orderItemId: string,
  issuedByUserId?: string,
): Record<string, string> {
  return {
    [STRIPE_METADATA.orderItemId]: orderItemId,
    ...(issuedByUserId ? { [STRIPE_METADATA.issuedBy]: issuedByUserId } : {}),
  };
}

export type CreateOrderAndCheckoutInput = {
  /** App users.id of the purchaser. */
  userId: string;
  /** Registrations to pay for (status pending_payment). One order_item each. */
  registrationIds: string[];
};

/**
 * NOT IMPLEMENTED. Documented so the webhook's assumptions are explicit.
 *
 * Required behaviour:
 *  1. In ONE transaction: lock the division row (`SELECT ... FOR UPDATE`),
 *     count seats using SEAT_HOLDING_STATUSES against divisions.capacity, and
 *     create the registrations as `pending_payment` (this is the seat hold).
 *  2. Pre-allocate the order id, create the Stripe Checkout Session with
 *     `expires_at` (30 min-24 h), `metadata[order_id]`, and one line item per
 *     registration.
 *  3. In ONE transaction insert the `orders` row (status `pending`,
 *     `stripe_session_id`, `expires_at`) and one `order_items` row per
 *     registration. This MUST commit before the customer is redirected: the
 *     webhook looks orders up by `stripe_session_id` and treats an unknown
 *     session as "unknown order" (logged, not retried).
 *  4. If step 3 fails, expire the Stripe session so nobody can pay for it.
 *  5. NEVER mark anything paid here or on the success page. Only the webhook
 *     does that.
 */
export async function createOrderAndCheckout(
  input: CreateOrderAndCheckoutInput,
): Promise<{ orderId: string; checkoutUrl: string }> {
  void input;
  throw new Error("createOrderAndCheckout is not implemented yet.");
}

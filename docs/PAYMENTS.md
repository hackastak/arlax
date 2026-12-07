# Payments and Stripe webhooks

How Tiger Lacrosse records Checkout payments and refunds. This document matches the code as of the webhook-handler work (December 2026). The registration UI and `createOrderAndCheckout` are **not built yet**; their required behaviour is the contract in [`src/lib/checkout-contract.ts`](../src/lib/checkout-contract.ts).

**Code:** [`src/app/api/stripe/webhook/route.ts`](../src/app/api/stripe/webhook/route.ts), [`src/lib/stripe-webhook-handlers.ts`](../src/lib/stripe-webhook-handlers.ts), [`src/db/schema.ts`](../src/db/schema.ts). **Tests:** [`src/lib/stripe-webhook.test.ts`](../src/lib/stripe-webhook.test.ts). **Decisions:** [DECISIONS.md](./DECISIONS.md). **Open gaps:** [GAPS.md](./GAPS.md).

---

## Statuses

### Orders (`order_status`)

| Status | Meaning |
| --- | --- |
| `pending` | Checkout Session is open; nothing has been paid. Registrations are on hold. |
| `processing` | The session completed, but an async method (for example bank debit) has not settled. Registrations stay on hold. Distinguishes an in-flight payment from an abandoned session, so expiry does not release it. |
| `paid` | Set **only** by the webhook, never from checkout creation or the success page. |
| `expired` | `checkout.session.expired` while the order was still `pending`. |
| `failed` | `checkout.session.async_payment_failed` while the order was `pending` or `processing`. |
| `partially_refunded` | At least one refund is recorded and the refunded total is less than the order total. |
| `refunded` | Refunded total is greater than or equal to the order total. |

### Registrations (`registration_status`)

| Status | Holds a seat? | Meaning |
| --- | --- | --- |
| `pending_payment` | Yes | Hold while a Checkout Session is open or an async payment is in flight. |
| `confirmed` | Yes | The order is paid. Set only by the webhook. |
| `waitlisted` | No | In the schema; the webhook never writes it. |
| `cancelled` | No | Abandoned, expired, or a failed async payment. Frees the hold. |
| `refunded` | No | That child's item was refunded in full. |

`SEAT_HOLDING_STATUSES` in `checkout-contract.ts` is exactly `pending_payment` and `confirmed`. `cancelled`, `refunded` and `waitlisted` do not occupy a seat.

**Capacity is not a constraint the club enforces** (decision of 2026-12-03; see [DECISIONS.md](./DECISIONS.md)). `divisions.capacity` and the seat-hold statuses remain in the schema and the handlers still update those statuses, but Tiger Lacrosse does not use them to reject registrations or to treat a late payment as an overbooking problem. They may stay unused for now.

### Payments and refunds

`payments.status`: `succeeded`, `failed`, `refunded`, `partially_refunded`. The webhook inserts a `succeeded` row when a PaymentIntent is present, then updates it to `partially_refunded` or `refunded` from `charge.refunded`.

`refunds.status`: `pending`, `succeeded`, `failed`. The webhook records Stripe refunds whose status is `succeeded` (as `succeeded`) or `pending` / `requires_action` (as `pending`). Stripe refunds that are `failed` or `canceled` are ignored.

---

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending: Checkout Session created\n(future createOrderAndCheckout)
  pending --> paid: checkout.session.completed\n(paid or no_payment_required)
  pending --> processing: checkout.session.completed\n(unpaid, async method)
  pending --> expired: checkout.session.expired
  pending --> failed: checkout.session.async_payment_failed
  processing --> paid: checkout.session.async_payment_succeeded
  processing --> failed: checkout.session.async_payment_failed
  paid --> partially_refunded: charge.refunded (partial)
  paid --> refunded: charge.refunded (full)
  partially_refunded --> refunded: remaining amount refunded
  expired --> paid: paid session after release\n(anomaly: paid_after_release)
  failed --> paid: paid session after release\n(anomaly: paid_after_release)
```

`checkout.session.expired` is applied only when the order is still `pending`. An order already in `processing` or `paid` is left alone (`noop`). `async_payment_failed` applies to `pending` or `processing` only. A late `expired` or `failed` event never downgrades a paid order, and expiry or failure only moves registrations that are still `pending_payment` (never a `confirmed` row).

```mermaid
stateDiagram-v2
  [*] --> pending_payment: registration created as a hold
  pending_payment --> confirmed: order marked paid
  pending_payment --> cancelled: session expired or async payment failed
  cancelled --> confirmed: paid session after release
  confirmed --> refunded: that child's item refunded in full
```

---

## Pipeline (claim, process, release)

1. **Verify the signature** on the raw request body (`constructEventAsync`). A missing or invalid signature returns 400 and records nothing.
2. **Claim the event id** in `stripe_events` (`stripe_event_id` UNIQUE, `ON CONFLICT DO NOTHING`). A second delivery of the same id returns 200 `{ received: true, duplicate: true }` and does not run the handler. The event payload is not stored.
3. **Process in one transaction** (`processStripeEvent`): every handler write, the `admin_audit_log` row, and `stripe_events.processed_at` commit together or not at all. The only network call — `stripe.refunds.list` for `charge.refunded` — happens *before* the transaction opens.
4. **On any thrown error** the transaction rolls back, the route deletes the claim row, and it returns 500 so Stripe retries.
5. **Handlers are also idempotent on state**, not only on event id. The same effect arriving under a different event id (a Stripe redelivery, or `completed` plus `async_payment_succeeded`) is a `noop`. The order row is locked `FOR UPDATE` so concurrent events for one order serialise.

Every successful state change writes an `admin_audit_log` row: `actor_user_id` is `NULL` (system), `source` is `stripe_webhook`, and the Stripe event id is stored. Medical fields are stripped by `redactAuditPayload`.

The route's JSON body includes `outcome` (except on a duplicate, which returns `{ received: true, duplicate: true }`):

| Outcome | Meaning |
| --- | --- |
| `applied` | State changed. |
| `noop` | Valid event, nothing to do (already applied, or not applicable to the current status). |
| `unknown_order` | No order row for this Checkout Session. Logged; the event is marked processed so Stripe does not retry. |
| `unknown_payment` | `charge.refunded` for a charge we have no `payments` row for. Same treatment as unknown order. |
| `ignored` | Event type we do not handle. Recorded as processed, no state change. |

---

## Paid state comes only from the webhook

Checkout creation, the success-page redirect, and any client-side code must never set an order to `paid` or a registration to `confirmed`. Only these webhook paths do:

- `checkout.session.completed` when `payment_status` is `paid` or `no_payment_required`
- `checkout.session.async_payment_succeeded`

`markOrderPaid` records `orders.paid_at`, stores the PaymentIntent id, inserts a `payments` row (`succeeded`, unique on `stripe_payment_intent_id`) when a PaymentIntent is present, and moves linked registrations from `pending_payment` to `confirmed`. A free or fully discounted session (`no_payment_required`, no PaymentIntent) becomes `paid` with no `payments` row.

If `session.amount_total` differs from `orders.amount_total_cents`, the payment is still applied and the audit entry is flagged with `anomaly_amount_expected`.

---

## The five events

### `checkout.session.completed`

- **`payment_status` is `paid` or `no_payment_required`:** mark the order paid as above.
- **`payment_status` is `unpaid`** (async methods such as bank debit): if the order is still `pending`, set it to `processing` and store the PaymentIntent id. Registrations stay `pending_payment`. If the order is already in another status, this is a `noop`.

### `checkout.session.async_payment_succeeded`

Same paid transition as a paid `completed` event.

### `checkout.session.async_payment_failed`

If the order is `pending` or `processing`, set it to `failed` and move its `pending_payment` registrations to `cancelled`. A paid order is left alone.

### `checkout.session.expired`

If the order is still `pending`, set it to `expired` and move its `pending_payment` registrations to `cancelled`. Not applied to `processing` or `paid`.

### `charge.refunded`

See [Refunds](#refunds-chargerefunded) below.

---

## Unknown order, unknown payment, unknown events

**Unknown order.** The webhook looks orders up by `orders.stripe_session_id`. If there is no row, the handler logs (`console.error` when the event is a paid path, `console.warn` otherwise), returns `unknown_order`, and still marks the event processed (HTTP 200). Stripe will not retry forever. A paid event for a session we never stored needs manual reconciliation from the Stripe dashboard.

That is why [`createOrderAndCheckout`](#createorderandcheckout-contract-not-built-yet) must **commit the `orders` row before the customer is redirected to Stripe**.

**Unknown payment.** `charge.refunded` with no matching `payments` row (by PaymentIntent id, then by charge id) is logged with `console.warn`, returns `unknown_payment`, and is marked processed.

**Unknown event types.** Any type not in the five above is `ignored`: the claim is kept, `processed_at` is set, and no order state changes. The event is acknowledged so Stripe does not retry it.

---

## Why `payment_intent.*` is not handled

`payment_intent.succeeded` and `payment_intent.payment_failed` are deliberately not handled.

For Checkout, the `checkout.session.*` events are the single source of truth. Handling both would double-apply the same payment. A failed card attempt inside Checkout also lets the customer retry in the same session, so it is not terminal for the order. The charge id is learned later from `charge.refunded`.

---

## Refunds (`charge.refunded`)

The event only tells us that a charge has refunds. It does not say which refund is new, and in current API versions the charge's `refunds` list is not included on the event object. Before opening the transaction, the handler calls `stripe.refunds.list({ charge, limit: 100 })` (or uses an embedded list if one is present). Each refund is applied at most once, keyed by `refunds.stripe_refund_id` (UNIQUE). Only `succeeded` and `pending` / `requires_action` refunds are recorded; `failed` and `canceled` are ignored.

`orders.amount_refunded_cents` and the order and payment statuses are recomputed from the `refunds` table, so a redelivery cannot double-count.

### Attribution

Each new refund is attributed to a child (`order_items` row) in this order:

1. **Refund metadata `order_item_id`.** Reliable. Whoever issues a refund in app code **must** create it with `metadata: refundMetadataForItem(orderItemId, adminUserId)` from `checkout-contract.ts` (`order_item_id`, and optionally `issued_by` as the admin's `users.id`).
2. **Amount match.** Exactly one not-yet-refunded item whose `amount_cents` equals the refund amount.
3. **Whole-order.** The refund equals everything still refundable on a multi-item order: every item is marked fully refunded. `refunds.order_item_id` is left null.
4. **Unattributed.** The refund and the order totals are still recorded, but no item or registration is changed. The audit entry lists `unattributedRefunds` for an admin to reconcile.

**Limitation:** two children with the same fee and no metadata make step 2 ambiguous. The handler does not guess. **Refunds started from the Stripe Dashboard have no `order_item_id` metadata**, so they land in step 2, 3, or 4 (and in the equal-price case, in 4). Always set the metadata when refunding from the app.

If `issued_by` is a UUID that exists in `users`, it is stored on `refunds.issued_by`. A refund larger than the remaining room on its attributed item is applied only up to that room and flagged in the audit entry as `overRefundedRefunds`.

### Partial refunds and seats

A child's registration becomes `refunded` only when that item is refunded in full (`refunded_cents >= amount_cents`). A partial refund of one child's fee keeps the registration `confirmed`.

### Limitations

- **Pending refunds are not reverted.** A refund recorded as `pending` that later fails or is canceled is not moved back. There is no `refund.updated` (or similar) handler yet. Tracked in [GAP-005](./GAPS.md#gap-005-pending-refunds-that-later-fail-are-not-reverted).
- **At most 100 refunds per charge** are fetched (`stripe.refunds.list` `limit: 100`). Refunds beyond that page are not seen. Tracked in [GAP-006](./GAPS.md#gap-006-refundslist-is-capped-at-100-per-charge).

---

## Payment arriving after the order was released

If Stripe later reports a paid session for an order we had already set to `expired` or `failed`, the payment is still honoured: the order becomes `paid`, and registrations in `pending_payment` or `cancelled` are moved to `confirmed`. Money is never silently dropped.

The audit entry is flagged `anomaly: paid_after_release` so an admin can see that a payment arrived after the hold was released. **This is not framed as an overbooking problem to solve.** Tiger Lacrosse does not treat division capacity as a constraint (2026-12-03; [DECISIONS.md](./DECISIONS.md)). The flag is informational.

---

## `createOrderAndCheckout` contract (not built yet)

[`src/lib/checkout-contract.ts`](../src/lib/checkout-contract.ts) exports a stub that throws `"createOrderAndCheckout is not implemented yet."` The comment on that function is the contract the webhook already assumes. Open work for the first implementation is tracked in [GAP-001](./GAPS.md#gap-001-no-checkout-path-yet), [GAP-002](./GAPS.md#gap-002-no-lookup-of-an-existing-active-registration), and [GAP-003](./GAPS.md#gap-003-order_items-allows-two-paid-orders-for-one-registration).

1. Create the registrations as `pending_payment` (the hold). The stub comment also describes locking the division row and counting `SEAT_HOLDING_STATUSES` against `divisions.capacity`. Given the 2026-12-03 decision, that count must not be used to reject a registration when this helper is implemented. The stale comment is tracked in [GAP-004](./GAPS.md#gap-004-stale-capacity-comment-in-checkout-contractts); do not edit the source comment until checkout is built, unless asked.
2. Create the Stripe Checkout Session with `expires_at` (30 minutes–24 hours), `metadata[order_id]`, and one line item per registration.
3. **In one transaction, insert the `orders` row** (`status: pending`, `stripe_session_id`, `expires_at`) **and one `order_items` row per registration, and commit this before redirecting the customer.** The webhook looks orders up by `stripe_session_id`. A session with no row is an unknown order (logged, not retried).
4. If step 3 fails, expire the Stripe session so nobody can pay for a session we did not store.
5. Never mark anything paid here or on the success page.

Also set `metadata` on every app-issued Stripe refund with `refundMetadataForItem` (see above). Session metadata `order_id` is informational; lookup is by session id.

---

## Stripe events to enable

On the Dashboard endpoint (and on `stripe listen` locally):

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`
- `charge.refunded`

Do not enable `payment_intent.succeeded` or `payment_intent.payment_failed` for this handler; they are intentionally unused.

---

## Testing

### Unit tests (no Stripe account, no env vars)

```bash
pnpm test
```

[`src/lib/stripe-webhook.test.ts`](../src/lib/stripe-webhook.test.ts) posts signed payloads to the real `POST` route handler. Signatures are built with `stripe.webhooks.generateTestHeaderString` and a fake webhook secret (`whsec_…` in the test file only). The database is in-memory Postgres (PGlite) with the real `drizzle/` migrations applied. The Stripe client is stubbed and makes no network calls. Coverage includes valid and invalid signatures, duplicate event ids, paid-only-from-webhook, async success and failure, expiry freeing the hold, `paid_after_release`, unknown order, unknown payment, unknown event types, claim release on handler failure, and partial, full, amount-matched, unattributed, and ignored refunds.

### Later: real integration test

`createOrderAndCheckout` is not implemented, so there is no in-app path that creates a session the webhook can find. When that helper and the registration UI exist, a live test looks like this:

1. Apply migrations (`pnpm db:migrate`) against a Neon dev branch.
2. Put a Stripe **test** secret key in `.env.local` (`STRIPE_SECRET_KEY=sk_test_…`).
3. Run `stripe listen --forward-to localhost:3000/api/stripe/webhook` and copy the printed `whsec_…` into `STRIPE_WEBHOOK_SECRET`.
4. Enable the five events above on the listener / Dashboard endpoint.
5. Drive a real Checkout Session for an order that has already been committed, then confirm the order moves to `paid` only after the webhook, not on the success URL.
6. `stripe trigger checkout.session.completed` by itself is not a useful end-to-end test: Stripe's trigger uses its own session ids, so the handler logs `unknown_order`.
7. For a refund, create it with `metadata[order_item_id]=<order_items.id>` (Dashboard refunds will often be unattributed).

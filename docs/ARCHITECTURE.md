# Architecture notes

## Data model rationale (`src/db/schema.ts`)

- **Better Auth owns authentication tables** (`user`, `session`, `account`, `verification`, in `auth-schema.ts`). App data lives in `users` (profile), linked 1:1 via `users.auth_user_id`. This keeps auth upgrades from touching app data.
- **Roles are a separate table** (`user_roles`: `parent`, `board_admin`), not a column on users. One person can be both a parent and an admin.
- **Guardians link to players through `guardian_players`** (many-to-many, with relationship and household). A child with two households simply has guardian rows in each; `households` + `household_members` hold addresses and who lives there. No single `family_id` on users.
- **Medical data is isolated** in `player_health_info` (1:1 with players). It is excluded from audit payloads (`redactAuditPayload`), logs, and Stripe metadata.
- **Players** store `birth_date` and a generated `birth_year`. `grad_year` and division year ranges (both birth-year and grad-year) are nullable until the board confirms the age-division rule.
- **Registrations** are player + season + division with a status. A partial unique index allows one *active* registration per player per season, but cancelled/refunded rows don't block re-registering.
- **Orders = one per Stripe Checkout Session** (`stripe_session_id` UNIQUE). `order_items` link an order to several registrations, so a single checkout for two children can refund one child (`refunds.order_item_id`, `order_items.refunded_cents`) without touching the other. `payments` and `refunds` mirror Stripe objects.
- **Waivers are versioned templates** with a SHA-256 `content_hash`. `waiver_signatures` store the hash and the exact rendered text signed, plus signer, timestamp, IP and user agent. PDFs can be generated later from the snapshot.
- **`admin_audit_log`** records actor, action, entity and before/after JSON (non-sensitive fields only).

## Stripe webhook rules (`src/app/api/stripe/webhook/route.ts`)

1. **Verify the signature** on the raw request body before doing anything. Reject otherwise (400).
2. **Idempotency:** insert the event id into `stripe_events` (`stripe_event_id` UNIQUE) with `ON CONFLICT DO NOTHING`. If nothing was inserted, it is a duplicate: return 200 and do nothing.
3. **Failure handling:** if a handler throws, delete the claim row and return 500 so Stripe retries. Handlers must therefore be idempotent themselves (use unique keys, check current state).
4. **Paid state comes only from the webhook.** Never mark an order paid from the checkout success redirect; that page only reads state. Async payment methods: `checkout.session.completed` with `payment_status = unpaid` leaves the order pending until `async_payment_succeeded`.
5. **Free seats on expiry/failure:** `checkout.session.expired` and `async_payment_failed` move the order to `expired`/`failed` and its registrations to `cancelled`, releasing division capacity. Never downgrade an already-paid order.
6. **Refunds:** `charge.refunded` updates `refunds`, `orders.amount_refunded_cents`, `order_items.refunded_cents` and statuses. The webhook is the source of truth even for refunds started in the admin UI.
7. Unhandled event types are acknowledged with 200.

Handlers are TODO stubs in `src/lib/stripe-webhook-handlers.ts`.

## Operational notes

- Run a nightly database dump to private storage before any real family data is loaded.
- Previews: synthetic data only; protect preview URLs.
- Resend free tier is capped (100 emails/day); magic-link sign-ins count toward it.

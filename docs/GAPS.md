# Gaps and known pitfalls

Living tracker for known gaps, limitations, and pitfalls in the Tiger Lacrosse site. It exists so we can see what is still open and record how each item was resolved. It is not a substitute for [PAYMENTS.md](./PAYMENTS.md) or [DECISIONS.md](./DECISIONS.md); those remain the source for current behaviour and product decisions.

Do not invent items here. Add a row only when we have confirmed the behaviour in the schema or the code (or in a documented limitation). When you close or start an item, update both the summary table and the item section in the same change.

## How to update status

Use exactly these statuses:

| Status | Meaning |
| --- | --- |
| **Open** | Confirmed and not started. |
| **In progress** | Someone is actively working on it. |
| **Resolved** | Fixed in the repo. Write a one-line resolution and the date. |
| **Won't fix** | We chose to leave it. Write a one-line reason and the date. |

Every item has an opened date. While it is Open or In progress, the last line is a **next step**. Once it is Resolved or Won't fix, replace that with a **resolution** and a resolved date. Bump the summary table to match.

## Summary

| ID | Title | Area | Status | Opened | Resolved |
| --- | --- | --- | --- | --- | --- |
| [GAP-001](#gap-001-no-checkout-path-yet) | No checkout path yet | Checkout | Open | 2026-12-04 | — |
| [GAP-002](#gap-002-no-lookup-of-an-existing-active-registration) | No lookup of an existing active registration | Checkout / registrations | Open | 2026-12-04 | — |
| [GAP-003](#gap-003-order_items-allows-two-paid-orders-for-one-registration) | `order_items` allows two paid orders for one registration | Schema / checkout | Open | 2026-12-04 | — |
| [GAP-004](#gap-004-stale-capacity-comment-in-checkout-contractts) | Stale capacity comment in `checkout-contract.ts` | Docs / contract | Open | 2026-12-04 | — |
| [GAP-005](#gap-005-pending-refunds-that-later-fail-are-not-reverted) | Pending refunds that later fail are not reverted | Webhooks / refunds | Open | 2026-12-04 | — |
| [GAP-006](#gap-006-refundslist-is-capped-at-100-per-charge) | `refunds.list` is capped at 100 per charge | Webhooks / refunds | Open | 2026-12-04 | — |
| [GAP-007](#gap-007-no-invite-flow-for-a-second-guardian) | No invite flow for a second guardian | Profiles | Open | 2026-12-04 | — |
| [GAP-008](#gap-008-no-admin-ui-or-editing-for-households-and-players) | No admin UI or editing for households and players | Profiles / admin | Open | 2026-12-04 | — |
| [GAP-009](#gap-009-no-soft-delete-or-unlink-for-players) | No soft-delete or unlink for players | Profiles | Open | 2026-12-04 | — |
| [GAP-010](#gap-010-no-way-to-model-a-clinic-or-tryout) | No way to model a clinic or tryout | Schema / registrations | Resolved | 2026-12-06 | 2026-12-06 |
| [GAP-011](#gap-011-no-medical-snapshot-on-a-registration) | No medical snapshot on a registration | Schema / registrations | Open | 2026-12-06 | — |

The question that prompted GAP-001–003 (2026-12-04): what happens if a parent pays, their browser glitches, and they try to submit another payment for the same kid and season? Today there is no checkout to retry. When checkout is built, the unique index will block a second *registration row*, but nothing will resume the open session or explain the first one, and `order_items` will not by itself stop two paid Checkout Sessions from attaching to the same registration. Details are in the items below.

---

## GAP-001 — No checkout path yet

**Area:** Checkout
**Status:** Open
**Opened:** 2026-12-04

### What happens today

[`createOrderAndCheckout`](../src/lib/checkout-contract.ts) is an unimplemented stub: it throws `"createOrderAndCheckout is not implemented yet."` There is no registration or checkout UI. A parent cannot start a payment, and therefore cannot retry one either. There is no in-app path that creates a Checkout Session, resumes one, or shows an "already registered" or "payment in progress" message.

The webhook handlers and the data model assume that helper will exist and that the `orders` row will be committed before the customer is redirected to Stripe (see the contract in [PAYMENTS.md](./PAYMENTS.md#createorderandcheckout-contract-not-built-yet)). That contract is not implemented.

### Why it matters

Until checkout exists, the "pay, browser glitch, try to pay again" case has no graceful (or ungraceful) product behaviour to test. GAP-002 and GAP-003 have to be designed into that first implementation; they will not appear as runtime bugs until then.

### Proposed resolution

Implement `createOrderAndCheckout` and the registration UI against the contract, folding in the lookup/resume-or-refuse behaviour in GAP-002 and the `order_items` unique constraint in GAP-003. Do not send the customer to Stripe until the order row is committed.

**Next step:** Build checkout. Treat GAP-002 and GAP-003 as required work in that change, not as follow-ups.

---

## GAP-002 — No lookup of an existing active registration

**Area:** Checkout / registrations
**Status:** Open
**Opened:** 2026-12-04

### What happens today

`registrations_player_season_active_uq` in [`src/db/schema.ts`](../src/db/schema.ts) is a partial unique index on `(player_id, season_id)` `WHERE status NOT IN ('cancelled', 'refunded')`. A second row for the same player and season is rejected while the existing row is `pending_payment`, `confirmed`, or `waitlisted`. A `cancelled` or `refunded` row does not block a new registration.

Nothing in the app looks up that existing row. There is no code to resume an open Checkout Session, and no "already registered" or "payment pending" message. Because checkout is not built (GAP-001), this path is not reachable yet; the index is the only protection that exists.

A likely retry case once checkout exists: the parent has already paid, but the webhook has not yet marked the order `paid` or the registration `confirmed`. The row is still `pending_payment`, so the unique index rejects a second insert. Without a lookup, the retry has nothing to resume and no explanation — it looks stuck.

### Why it matters

The index prevents a second *registration row* for an active status, which is useful, but it is not a user-facing flow. A unique-constraint error is not the same as resuming the first session or telling the parent they are already registered. The window between a successful Stripe payment and the webhook is exactly when a glitch-and-retry is most likely.

### Proposed resolution

Before creating a Checkout Session, look up any existing registration for that player and season:

- `confirmed` — refuse a new payment; show that the player is already registered.
- `pending_payment` — resume the existing open Checkout Session if it is still valid; otherwise expire or replace it rather than inserting a second registration.
- `cancelled` or `refunded` — a new registration is allowed (the index already permits this).

Create the registration (as `pending_payment`) before creating the Stripe session, as the contract already requires.

**Next step:** Implement this lookup in `createOrderAndCheckout` when checkout is built (with GAP-001).

---

## GAP-003 — `order_items` allows two paid orders for one registration

**Area:** Schema / checkout
**Status:** Open
**Opened:** 2026-12-04

### What happens today

`order_items` uniqueness is only `(order_id, registration_id)` (`order_items_order_registration_uq`). There is a non-unique index on `registration_id` alone (`order_items_registration_idx`). Two different orders — two Checkout Sessions — can therefore point at the same registration.

The webhook marks an order `paid` by `stripe_session_id` and confirms the linked registrations. It does not check whether that registration is already on another paid order. `paid_after_release` will also move a `cancelled` registration back to `confirmed` if a later paid session arrives (documented in [PAYMENTS.md](./PAYMENTS.md#payment-arriving-after-the-order-was-released)). If two sessions were created for one registration and both were paid, both orders would be recorded as paid and the registration would be confirmed.

This can happen if checkout creates a Stripe session before (or without) inserting the registration, or if it reuses an existing registration on a second order. The unique index in GAP-002 only blocks a second *registration* row; it does not block a second *order item*.

### Why it matters

A parent who retries payment after a browser glitch could be charged twice for the same kid and season, with two paid orders in the database and no schema constraint to stop the second `order_items` row. Refund and seat-hold logic then have two orders to reason about for one registration.

### Proposed resolution

1. Add a unique constraint on `order_items.registration_id` (one order item, therefore one Checkout Session, per registration). Do this in a new Drizzle migration; do not edit existing migrations.
2. In `createOrderAndCheckout`, look up or refuse before creating a session (GAP-002), and create the registration before the Stripe session, as the contract already requires, so the webhook always has an order row to find.

**Next step:** Add the unique constraint and the lookup when checkout is built (with GAP-001 and GAP-002).

---

## GAP-004 — Stale capacity comment in `checkout-contract.ts`

**Area:** Docs / contract
**Status:** Open
**Opened:** 2026-12-04

### What happens today

The comment on the unimplemented `createOrderAndCheckout` in [`src/lib/checkout-contract.ts`](../src/lib/checkout-contract.ts) still says that step 1 should lock the division row (`SELECT ... FOR UPDATE`) and count `SEAT_HOLDING_STATUSES` against `divisions.capacity` before creating registrations. That conflicts with the 2026-12-03 decision in [DECISIONS.md](./DECISIONS.md) that Tiger Lacrosse does not treat capacity as a constraint to enforce. [PAYMENTS.md](./PAYMENTS.md#createorderandcheckout-contract-not-built-yet) already notes the conflict and says the count must not be used to reject a registration when the helper is implemented.

The comment has not been edited in the source file (left unchanged unless we are asked to update it).

### Why it matters

When checkout is built, someone following only the source comment could implement a capacity check the club has decided not to enforce.

### Proposed resolution

Update the comment in `checkout-contract.ts` when checkout is built, so it matches the 2026-12-03 decision: do not use the seat count to reject a registration. Leave the comment as-is until then; do not edit application code for this item unless asked.

**Next step:** Fix the comment as part of implementing `createOrderAndCheckout`. Do not edit it now.

---

## GAP-005 — Pending refunds that later fail are not reverted

**Area:** Webhooks / refunds
**Status:** Open
**Opened:** 2026-12-04

### What happens today

Documented in [PAYMENTS.md](./PAYMENTS.md#limitations). The `charge.refunded` handler records a Stripe refund whose status is `pending` or `requires_action` as `refunds.status = pending`. If that refund later fails or is canceled, the row is not moved back. There is no `refund.updated` (or similar) handler.

### Why it matters

`orders.amount_refunded_cents` and the order and payment statuses are recomputed from the `refunds` table. A refund that was recorded as pending and then failed would keep counting toward those totals, and a fully "refunded" registration might not actually have been refunded.

### Proposed resolution

Handle a later Stripe event that reports the refund's terminal status (for example `refund.updated` or `refund.failed`) and adjust or remove the `refunds` row so totals are recomputed correctly. Until then, treat pending refunds as needing an admin look if they do not become `succeeded`.

**Next step:** Decide whether to add a `refund.updated` / `refund.failed` handler, or accept manual reconciliation for the rare pending-then-failed case.

---

## GAP-006 — `refunds.list` is capped at 100 per charge

**Area:** Webhooks / refunds
**Status:** Open
**Opened:** 2026-12-04

### What happens today

Documented in [PAYMENTS.md](./PAYMENTS.md#limitations). For `charge.refunded`, the handler fetches refunds with `stripe.refunds.list({ charge, limit: 100 })` (or uses an embedded list if the event includes one). It does not page beyond the first 100. Refunds after that page are not seen and are not recorded.

### Why it matters

A charge with more than 100 refunds (many small partial refunds over time) would under-count `orders.amount_refunded_cents` and could leave some children unrefunded in the app while Stripe had refunded them.

### Proposed resolution

Page through `stripe.refunds.list` until all refunds for the charge have been read, or document a hard operational limit if the club will never issue that many refunds on one charge.

**Next step:** Add pagination when refunds are implemented in the admin UI, or record a Won't fix if we are sure a charge will stay well under 100 refunds.

---

## GAP-007 — No invite flow for a second guardian

**Area:** Profiles
**Status:** Open
**Opened:** 2026-12-04

### What happens today

The schema supports more than one guardian per player (`household_members`, and `guardian_players` with `unique(user_id, player_id)`), and the data layer honors those links for read and edit access ([PROFILES.md](./PROFILES.md#second-guardian)). Nothing in the app creates one: there is no invite, accept, or "add a guardian" action, and `/account` only lists existing members.

### Why it matters

Both parents of a child cannot manage the same player. A second parent has to create their own player record, which then duplicates the child.

### Proposed resolution

An invite flow: the primary guardian enters an email, the invitee signs in or signs up and accepts, and accept inserts the `household_members` / `guardian_players` rows. Needs an invitation table or signed token, expiry, and an email (Resend) — a schema and product decision.

**Next step:** Decide how invites are stored (new table vs signed token) before building.

---

## GAP-008 — No admin UI or editing for households and players

**Area:** Profiles / admin
**Status:** Open
**Opened:** 2026-12-04

### What happens today

Board admins have a read-only data function, `getHouseholdForAdmin` (household, guardians, players; no health information). There is no page that uses it, no admin search, and no admin edit path for profiles or players.

### Why it matters

The club cannot fix a typo in a child's birth date or an address for a parent, and Parks & Rec exports have no source yet.

### Proposed resolution

Admin pages for households and players, with edits that write `admin_audit_log` rows through `redactAuditPayload` (health fields excluded from payloads).

**Next step:** Build when the admin area is scoped.

---

## GAP-009 — No soft-delete or unlink for players

**Area:** Profiles
**Status:** Open
**Opened:** 2026-12-04

### What happens today

Players are hard-deleted, and only when they have no registrations, no waiver signatures, and no other linked guardian. Otherwise delete is refused with a message to contact the club. There is no archive state, and a guardian cannot remove their own link to a shared player.

### Why it matters

A player with history, or one shared by two guardians, cannot be removed or hidden from a parent's list by the parent.

### Proposed resolution

Add an archive flag (new migration) and a "remove me from this player" action that deletes only the actor's `guardian_players` row.

**Next step:** Decide whether archiving is wanted once registrations exist.

---

## GAP-010 — No way to model a clinic or tryout

**Area:** Schema / registrations
**Status:** Resolved
**Opened:** 2026-12-06
**Resolved:** 2026-12-06

### What happened

`registrations` in [`src/db/schema.ts`](../src/db/schema.ts) requires a non-null `season_id` and `division_id`, and `registrations_player_season_active_uq` allows one active registration per player per season. There is no event, clinic, or tryout table. The build plan's August 2027 soft launch is one clinic or tryout that reuses the same registration, waiver, and checkout path as season registration.

### Why it matters

A clinic can only be represented as a season or a division today. If a clinic is a division inside the real season, the partial unique index blocks the same player from also registering for that season. If a clinic is its own season, that works but is a convention nobody has agreed on, and rosters, treasurer reports, and the Parks & Rec export would have to know to exclude it. Checkout (GAP-001) writes `registrations` rows, so the shape should be settled before checkout is built.

### Proposed resolution

Choose one, and record it in [DECISIONS.md](./DECISIONS.md):

- **Clinic as its own season** (for example a `seasons.kind` of `season | clinic | tryout`). No change to registrations or the unique index; reports filter by kind.
- **Separate `events` table**, with `registrations` pointing at either a division or an event. More flexible, but every registration, checkout, and report query has to handle both.

Either change goes in a new Drizzle migration; do not edit existing migrations.

**Resolution:** A clinic or tryout is its own season. Added `seasons.kind` (`season | clinic | tryout`, default `season`) in migration `0003_season_kind`; registrations and the unique index are unchanged. See [DECISIONS.md](./DECISIONS.md). Resolved 2026-12-06.

---

## GAP-011 — No medical snapshot on a registration

**Area:** Schema / registrations
**Status:** Open
**Opened:** 2026-12-06

### What happens today

Medical and emergency details live only in `player_health_info`, which holds the player's current values. Registrations store nothing about what the parent submitted at the time. The build plan's data model says medical info should be snapshotted onto the registration at submit time, so later edits do not rewrite what was attested.

### Why it matters

If a parent edits allergies or the emergency contact mid-season, there is no record of what the club had on file when the player was registered and the waiver was signed. Waiver signatures already store the exact text signed (`rendered_snapshot`); medical info has no equivalent.

### Proposed resolution

Add a snapshot of the health fields to each registration at submit time, kept as sensitive as `player_health_info`: excluded from lists, logs, `admin_audit_log` payloads, exports, and Stripe metadata. A separate `registration_health_snapshots` table, keyed by `registration_id`, keeps that isolation easier than a JSON column on `registrations`. Add it in a new Drizzle migration.

**Next step:** Decide whether the snapshot is required for v1, and build it with the registration form if so.

---

## Related docs

- [PAYMENTS.md](./PAYMENTS.md) — current webhook and payment behaviour, including the limitations tracked in GAP-005 and GAP-006
- [DECISIONS.md](./DECISIONS.md) — product decisions, including capacity (GAP-004)
- [ARCHITECTURE.md](./ARCHITECTURE.md) — data model overview
- [PROFILES.md](./PROFILES.md) — family and player profiles, including GAP-007 – GAP-009

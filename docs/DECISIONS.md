# Product and technical decisions

Dated decisions that later work should not casually reopen. Details and consequences live in the linked docs.

## 2026-12-02 — Package manager is pnpm, not bun

The app is scaffolded and locked with pnpm (`packageManager` in `package.json`). Use `pnpm` for install, scripts, and lockfile updates; do not switch the repo to bun.

## 2026-12-02 — Better Auth with email and password, not magic link

Sign-in is Better Auth email and password, with email verification required (minimum password length 10). Magic link was considered and not chosen. The `board_admin` role is never self-serve; it is granted only by `pnpm admin:grant`. See the Authentication section in [README.md](../README.md).

## 2026-12-02 — Paid state comes only from the Stripe webhook

An order becomes `paid` and its registrations `confirmed` only in the webhook handlers. Checkout creation, the success-page redirect, and the client must never mark a payment complete. See [PAYMENTS.md](./PAYMENTS.md).

## 2026-12-03 — Overbooking is not a concern for Tiger Lacrosse

Tiger Lacrosse does not treat division capacity as a constraint to enforce. `divisions.capacity` and the registration seat-hold statuses (`pending_payment` / `confirmed`) stay in the schema, and the webhook still updates those statuses, including the `paid_after_release` audit flag when a payment arrives after an order was expired or failed. That flag is so an admin can see the late payment; it is not an overbooking problem to solve. Capacity checks may go unused for now. See [PAYMENTS.md](./PAYMENTS.md).

## 2026-12-06 — A clinic or tryout is its own season

A typical year is a spring season, a fall/off-season, and a couple of summer clinics. Each is a row in `seasons`, with `seasons.kind` set to `season` (spring and fall/off-season), `clinic`, or `tryout`. A separate `events` table was considered and not chosen: it would make every registration, checkout, and report query handle two shapes. Because the one-active-registration rule is per season, a player can be registered for spring and a summer clinic at the same time. Rosters, treasurer reports, and the Parks & Rec export filter on `kind`. Resolves [GAP-010](./GAPS.md#gap-010-no-way-to-model-a-clinic-or-tryout).

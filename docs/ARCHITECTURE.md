# Architecture notes

Companion docs: [Payments and Stripe webhooks](./PAYMENTS.md), [Product decisions](./DECISIONS.md), [Family and player profiles](./PROFILES.md), [Gaps and known pitfalls](./GAPS.md).

## Data model rationale (`src/db/schema.ts`)

- **Better Auth owns authentication tables** (`user`, `session`, `account`, `verification`, in `auth-schema.ts`). App data lives in `users` (profile), linked 1:1 via `users.auth_user_id`. This keeps auth upgrades from touching app data.
- **Roles are a separate table** (`user_roles`: `parent`, `board_admin`), not a column on users. One person can be both a parent and an admin.
- **Guardians link to players through `guardian_players`** (many-to-many, with relationship and household). A child with two households simply has guardian rows in each; `households` + `household_members` hold addresses and who lives there. No single `family_id` on users.
- **Medical data is isolated** in `player_health_info` (1:1 with players). It is excluded from audit payloads (`redactAuditPayload`), logs, and Stripe metadata.
- **Players** store `birth_date` and a generated `birth_year`. Divisions are by school grade, so placement uses `players.grad_year` against `divisions.min_grad_year` / `max_grad_year` (see [DECISIONS.md](./DECISIONS.md), 2026-12-08). The columns stay nullable: the profile form does not require a grad year yet, so registration must collect it. The birth-year division columns are unused.
- **Seed data** for dev and preview databases comes from `pnpm db:seed` (`src/lib/seed/`); see the README.
- **Seasons** have a `kind`: `season` (spring, fall/off-season), `clinic`, or `tryout`. A clinic or tryout is its own season, so it reuses the same divisions, registration, waiver and checkout path (see [DECISIONS.md](./DECISIONS.md)).
- **Registrations** are player + season + division with a status. A partial unique index allows one *active* registration per player per season, but cancelled/refunded rows don't block re-registering. Status meanings and the payment lifecycle are in [PAYMENTS.md](./PAYMENTS.md).
- **Orders = one per Stripe Checkout Session** (`stripe_session_id` UNIQUE). `order_items` link an order to several registrations, so a single checkout for two children can refund one child (`refunds.order_item_id`, `order_items.refunded_cents`) without touching the other. `payments` and `refunds` mirror Stripe objects. Lifecycle, webhooks and refund attribution: [PAYMENTS.md](./PAYMENTS.md).
- **Waivers are versioned templates** with a SHA-256 `content_hash`. `waiver_signatures` store the hash and the exact rendered text signed, plus signer, timestamp, IP and user agent. PDFs can be generated later from the snapshot.
- **`admin_audit_log`** records actor, action, entity and before/after JSON (non-sensitive fields only).

`divisions.capacity` and the registration hold statuses exist in the schema. Tiger Lacrosse does not treat capacity as a constraint to enforce; see [DECISIONS.md](./DECISIONS.md) (2026-12-03).

## Payments and Stripe webhooks

Order and registration statuses, the five handled events, idempotency (claim / process in one transaction / release-on-failure), the paid-only-from-webhook rule, unknown orders, refund attribution (including `refundMetadataForItem` and Dashboard refunds), limitations, the `createOrderAndCheckout` contract, and how to test, are documented in **[PAYMENTS.md](./PAYMENTS.md)**.

Handlers live in `src/lib/stripe-webhook-handlers.ts`; the route is `src/app/api/stripe/webhook/route.ts`. The checkout UI is not built yet.

## Public site

The site chrome (header, footer, skip link) lives in the root layout and is reused on public, auth, and account pages. Header auth links read the session inside `<Suspense>` so `cacheComponents` prerender stays valid. Public copy and confirmed-vs-placeholder club details are in `src/content/club.ts`. The landing page is `/`; later public pages (about, coaches, fields, sponsors) can reuse the same chrome.

## Family and player profiles

Parents manage their profile, household address, players and (separately) health information under `/account`, through `src/lib/profiles/` with server-enforced ownership checks. Rules, flows and decisions are in **[PROFILES.md](./PROFILES.md)**.

## Operational notes

- Run a nightly database dump to private storage before any real family data is loaded.
- Previews: synthetic data only; protect preview URLs. See also the Data safety section in [README.md](../README.md).
- Resend free tier is capped (100 emails/day); verification, password-reset and resend emails count toward it.

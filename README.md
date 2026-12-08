# arlax: Tiger Lacrosse website

Registration, payments and club administration for **Tiger Lacrosse** (Arlington, TN), replacing SportsEngine. Parents create accounts, register one or more players for a season, sign waivers and pay by card; board admins manage seasons, divisions, rosters and refunds.

> Status: scaffold. Schema, email/password auth, Stripe webhook handlers, family and player profiles, a public landing page, and an account dashboard exist; the registration form, waivers, checkout, and confirmation email are TODO. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PAYMENTS.md](docs/PAYMENTS.md), [docs/DECISIONS.md](docs/DECISIONS.md), and [docs/GAPS.md](docs/GAPS.md).

## Stack

- Next.js (App Router, TypeScript, Tailwind, ESLint, `src/` dir), pnpm
- Neon Postgres + Drizzle ORM (`@neondatabase/serverless`)
- Better Auth (Drizzle adapter)
- Stripe Checkout + webhooks
- Resend for email
- Zod, Vitest

## Setup

1. Requirements: Node 22+, pnpm 10+.
2. `pnpm install`
3. `cp .env.example .env.local` and fill in values (see below). Never commit `.env.local`.
4. Create a Neon project (use a dev branch) and put its connection string in `DATABASE_URL`.
5. `pnpm db:migrate` to apply `drizzle/` migrations.
6. Optional: `pnpm db:seed` to load synthetic test data (see [Seed data](#seed-data)).
7. `pnpm dev` and open http://localhost:3000.
8. Stripe webhooks locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`, then copy the printed `whsec_...` into `STRIPE_WEBHOOK_SECRET`. Full webhook and refund behaviour is in [docs/PAYMENTS.md](docs/PAYMENTS.md).

### Seed data

`pnpm db:seed` loads synthetic data into the database in `DATABASE_URL`, so you can test registration without an admin screen:

- **Spring 2027 (seed)** (`kind = season`) with the club's two teams, **Boys 3rd–5th grade** and **Boys 6th–8th grade**, and **Fall Clinic 2027 (seed)** (`kind = clinic`, Sep 13–17, 2027) with one **Boys 3rd–8th grade** division. Divisions use graduation-year ranges for the school year the event falls in: 2026–27 for spring, 2027–28 for the September clinic, so the seeded 8th grader has aged out of the clinic. Both have registration open. The season fee is $250 per player (the club's fee); the clinic fee is a placeholder.
- A published **placeholder liability waiver** (not the club's waiver).
- Three fake families at `@example.test` addresses (two families with brothers on different teams, one with a single player; the seeded boys cover 3rd through 8th grade, including both edges), with complete profiles and obviously fake health info. Parents are email-verified, so they can sign in straight away.

The parents' password is `SEED_PASSWORD` from `.env.local`; if that is unset, the script generates one and prints it once. The script is idempotent (existing seasons, divisions, waivers and parents are left alone), creates no registrations or orders, and refuses to run when `NODE_ENV` or `VERCEL_ENV` is `production`. Fixtures live in `src/lib/seed/seed-data.ts`; never put real family data there.

## Authentication (Better Auth, email + password)

Sign-in is email + password with **required email verification**. Passwords must be 10-128 characters. Session cookies last 7 days (refreshed at most daily). Sign-in, sign-up, password-reset and verification endpoints are rate limited (stored in the `rate_limit` table).

| Route | Purpose |
| --- | --- |
| `/` | Public landing page (programs, about, contact placeholders) |
| `/sign-up`, `/sign-in` | Create an account / sign in |
| `/verify-email` | "Check your inbox" notice (with resend) and verification result |
| `/forgot-password`, `/reset-password` | Request a reset link / set a new password |
| `/account` | Signed-in parent dashboard (household, players, registration placeholder) |
| `/admin` | `board_admin` only (signed-in non-admins get a 404) |

How it fits together:

- `src/lib/auth.ts` is the Better Auth config (lazy, so builds work without env vars). Its `user.create.after` hook creates the linked app `users` row and grants the default `parent` role (`src/lib/auth-hooks.ts`).
- `src/proxy.ts` (Next 16's replacement for middleware) is only a cheap cookie check for `/account` and `/admin`. The real checks are `requireUser()` / `requireRole()` in `src/lib/session.ts`, called from layouts **and** pages.
- Emails are sent through Resend (`src/lib/email/`).

### First run

1. Fill `.env.local` (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:3000`, `RESEND_API_KEY`, `EMAIL_FROM`).
2. `pnpm db:migrate`, then `pnpm dev`.
3. Sign up at `/sign-up`, open the verification email, click the link, sign in.

### Granting the admin role

`board_admin` is never self-serve. After the person has signed up and verified their email:

```bash
pnpm admin:grant person@example.com
```

This inserts the role and writes an `admin_audit_log` entry (`role.grant`). Run it against the right database (it reads `DATABASE_URL` from `.env.local`).

### Testing verification and reset emails locally

Resend's free tier has no verified domain until you add one. Until then:

- Set `EMAIL_FROM=onboarding@resend.dev` (Resend's test sender). It **only delivers to the email address of your own Resend account**, so sign up with that address to receive verification and reset emails.
- Mail to any other address will fail (the error is logged in the server console; sign-up itself still succeeds).
- The free tier allows 100 emails/day, and verification, reset and resend requests all count.
- If you cannot receive mail, find the email in the Resend dashboard (Emails tab), or temporarily log the URL in `src/lib/auth.ts` while developing (never commit that).
- Once you verify a domain in Resend, set `EMAIL_FROM` to an address on it (e.g. `Tiger Lacrosse <noreply@yourdomain.org>`).

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — data model rationale and operational notes
- [Payments and Stripe webhooks](docs/PAYMENTS.md) — order and registration lifecycle, the five webhook events, refunds, and how to test
- [Family and player profiles](docs/PROFILES.md) — pages, authorization rules, health-data handling, delete rules
- [Product decisions](docs/DECISIONS.md) — dated choices (auth method, pnpm, paid-only-from-webhook, capacity)
- [Gaps and known pitfalls](docs/GAPS.md) — living tracker for open gaps, with status and proposed resolution

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` / `build` / `start` | Next.js dev server, production build, serve build |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest (single run) |
| `pnpm db:generate` | Generate SQL migration from `src/db/schema.ts` (no DB needed) |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL` |
| `pnpm db:studio` | Drizzle Studio |
| `pnpm db:seed` | Load synthetic seasons, a clinic, a placeholder waiver and fake families (dev/preview only) |
| `pnpm admin:grant <email>` | Grant the `board_admin` role (writes an audit log entry) |

## Environment variables

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string |
| `BETTER_AUTH_SECRET` | Auth signing secret (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | Public base URL of the app |
| `STRIPE_SECRET_KEY` | Stripe secret key (test mode until launch) |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret |
| `RESEND_API_KEY` | Resend API key |
| `EMAIL_FROM` | Verified sender, e.g. `Tiger Lacrosse <noreply@example.com>`; use `onboarding@resend.dev` for local testing |
| `SEED_PASSWORD` | Optional, dev/preview only: password for the fake parents `pnpm db:seed` creates (10+ characters) |

Env vars are read lazily at runtime, so `pnpm build` works without them.

## Data safety

**Preview deployments and local dev must use synthetic data only.** Never copy production families, players or medical info into a preview or dev database. Preview databases should be schema-only or seeded with fake data, and preview URLs should be password-protected. Medical fields live only in `player_health_info` and are never written to logs, the audit log or Stripe metadata.

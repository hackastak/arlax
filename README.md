# arlax: TigerLAX club website

Registration, payments and club administration for **TigerLAX / Arlington Lacrosse**, replacing SportsEngine. Parents create accounts, register one or more players for a season, sign waivers and pay by card; board admins manage seasons, divisions, rosters and refunds.

> Status: scaffold. Schema, webhook skeleton and auth wiring exist; features are TODO. See `docs/ARCHITECTURE.md`.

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
6. `pnpm dev` and open http://localhost:3000.
7. Stripe webhooks locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`, then copy the printed `whsec_...` into `STRIPE_WEBHOOK_SECRET`.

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

## Environment variables

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string |
| `BETTER_AUTH_SECRET` | Auth signing secret (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | Public base URL of the app |
| `STRIPE_SECRET_KEY` | Stripe secret key (test mode until launch) |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret |
| `RESEND_API_KEY` | Resend API key |
| `EMAIL_FROM` | Verified sender, e.g. `TigerLAX <noreply@example.com>` |

Env vars are read lazily at runtime, so `pnpm build` works without them.

## Data safety

**Preview deployments and local dev must use synthetic data only.** Never copy production families, players or medical info into a preview or dev database. Preview databases should be schema-only or seeded with fake data, and preview URLs should be password-protected. Medical fields live only in `player_health_info` and are never written to logs, the audit log or Stripe metadata.

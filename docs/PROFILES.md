# Family and player profiles

Step 1 of the registration flow: a parent keeps their own profile and household address, adds their players, and (separately) records each player's health information. Registration, waivers, checkout and confirmation email are **not** part of this step. Open items are tracked in [GAPS.md](./GAPS.md) (GAP-007 – GAP-009).

## Pages (all under `/account`, behind the existing sign-in guard)

| Route | What it does |
| --- | --- |
| `/account` | Parent dashboard: greeting, household and guardians, players (with profile/health links and an add-player CTA), a registration placeholder card, and an admin link when the user is a board admin. |
| `/account/profile` | Edit your name, phone, and household mailing address. Email is shown read-only (it comes from the sign-in account). |
| `/account/players/new` | Add a player. Redirects to the profile page first if there is no household yet. |
| `/account/players/[id]` | Edit a player, link to health information, delete the player. |
| `/account/players/[id]/health` | Edit the player's health information (separate page and separate table). |

Every page calls `requireUser()` itself, and every server action (`src/app/account/actions.ts`) does too. The layout guard is not relied on for authorization.

## Code layout

- `src/lib/profiles/access.ts` — `Actor`, `ProfileError`, and `requireGuardianLink`, the one gate for per-player access.
- `src/lib/profiles/validation.ts` — zod schemas and form helpers (`readForm` reads only whitelisted keys).
- `src/lib/profiles/household.ts` — guardian profile, household, members.
- `src/lib/profiles/players.ts` — list, get, create, update, delete.
- `src/lib/profiles/health.ts` — the only module that touches `player_health_info`.
- `src/lib/profiles/overview.ts` — `/account` data and the board-admin household view.
- `src/lib/profiles/safe-log.ts` — error logging that never includes messages.
- `src/components/profile/`, `src/app/account/**` — forms and pages.

## Authorization rules

Enforced in the data layer, from the signed-in user (never from form fields or URL ids):

- A parent can read and edit **their own** guardian profile and **their own** household (the one they are a `household_members` member of).
- A parent can read, edit, and delete only players linked to them through `guardian_players`, and read/edit health information only for those players.
- Every failure to reach a player — it exists but isn't yours, it doesn't exist, or the id isn't a UUID — throws the same `ProfileError("not_found")` with the same message, so ids can't be probed. Pages turn it into a 404; actions call `notFound()`.
- `board_admin` can read any household via `getHouseholdForAdmin` (household, guardians, players). It is read-only and never includes health information. The admin role does **not** grant access through the parent paths, and there is no admin UI yet ([GAP-008](./GAPS.md#gap-008-no-admin-ui-or-editing-for-households-and-players)).
- A second guardian linked by `guardian_players` gets the same read/edit access to that player and its health information, and keeps their own household (each parent only ever sees their own address).

## Writes

- Every write is parsed with zod first; field errors are returned to the form, and form values are re-shown (never health values in logs).
- Multi-table writes run in one transaction: saving the profile (users row, Better Auth display name, household, primary membership) and creating a player (player row + guardian link). The `users` row is locked `FOR UPDATE` first, so two quick submits can't create two households or two copies of a player.
- A player is a duplicate if the same actor already has a player with the same first name, last name (case-insensitive) and birth date. This is an application check; the schema has no unique constraint for it.
- Birth year is derived by the database (generated column). Birth date must be a real date, not in the future, and 1990 or later.
- Players are boys only: the club has no girls team (see [DECISIONS.md](./DECISIONS.md), 2026-12-08). The form has no gender field; it submits `boys`, and validation rejects anything else. `girls` and `coed` stay in the schema enum; to bring girls back, add `girls` to `PLAYER_GENDERS` in `src/lib/profiles/validation.ts` and restore a select in `PlayerForm`.

## Health information

- Stored only in `player_health_info`, reached only through `src/lib/profiles/health.ts`, on its own page.
- Never selected by list or overview queries (explicit column lists, no join), never written to the audit log, never logged. Drizzle error messages embed SQL parameters, so unexpected errors are logged as **class name + Postgres code only** (`logSafeError`). User-facing errors are fixed strings or zod messages that don't echo input.
- Only linked guardians can read or write it. Admins cannot, even via the admin household view.
- Saving is an upsert; all fields are optional for now (what must be filled before registration is a registration-step decision).

## Audit log

`admin_audit_log` records **admin actions** only (see [PAYMENTS.md](./PAYMENTS.md) and `src/lib/audit.ts`). Parents editing their own profile and players are not admin actions, so they write no audit rows; this also guarantees health data can never reach audit before/after payloads. The admin household view is read-only and is not audited. When admin editing is built, those writes must write audit rows through `redactAuditPayload`.

## Deleting a player (hard delete, with guards)

Simplest safe option: hard delete, allowed only if the player has **no registrations, no waiver signatures, and no other linked guardian**. Otherwise the action is refused with a plain message. Deleting removes the player's `guardian_players` link and health row (cascade). No soft-delete column exists ([GAP-009](./GAPS.md#gap-009-no-soft-delete-or-unlink-for-players)).

## Second guardian

The schema supports it (`household_members`, `guardian_players` with `unique(user_id, player_id)`), and the data layer honors those links. There is no invite flow: no way in the UI to add a second guardian ([GAP-007](./GAPS.md#gap-007-no-invite-flow-for-a-second-guardian)). The tests insert the link directly, as an accept-invite step would.

## Schema changes

None. Migration 0003 was not needed: concurrency is handled by locking the `users` row, and the duplicate-player check is in application code.

## Tests

`src/lib/profiles/*.test.ts` run against PGlite with the real migrations: validation, household and player create/edit, duplicate handling, IDOR attempts across every read/write path, second-guardian access, health isolation (sentinel strings never appear in lists, overviews, admin views, audit rows, or errors), delete rules, and safe logging.

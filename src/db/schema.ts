/**
 * Tiger Lacrosse v1 data model (Drizzle / Postgres).
 *
 * Conventions
 *  - Primary keys are uuid (except Better Auth tables, which use text ids).
 *  - Money is integer cents. Timestamps are timestamptz.
 *  - SENSITIVE data (medical info) lives ONLY in `player_health_info` and must
 *    never be copied into admin_audit_log, logs, emails or Stripe metadata.
 *
 * Better Auth integration point
 *  Better Auth owns user/session/account/verification (see ./auth-schema.ts).
 *  App-level profile data lives in `users`, linked 1:1 by `users.auth_user_id`
 *  -> `user.id`. Create the `users` row in Better Auth's
 *  `databaseHooks.user.create.after` hook (see src/lib/auth.ts) and grant the
 *  default `parent` role at the same time.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user as authUser } from "./auth-schema";

export * from "./auth-schema";

// ---------------------------------------------------------------- helpers ---
const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ------------------------------------------------------------------ enums ---
export const appRole = pgEnum("app_role", ["parent", "board_admin"]);
export const guardianRelationship = pgEnum("guardian_relationship", [
  "mother",
  "father",
  "stepparent",
  "grandparent",
  "legal_guardian",
  "other",
]);
export const divisionGender = pgEnum("division_gender", [
  "boys",
  "girls",
  "coed",
]);
// Clinics and tryouts are their own season (DECISIONS.md, 2026-12-06). Spring
// and fall/off-season are both "season".
export const seasonKind = pgEnum("season_kind", ["season", "clinic", "tryout"]);
export const registrationStatus = pgEnum("registration_status", [
  "pending_payment", // seat held while a Checkout Session is open
  "confirmed", // order paid (set from webhook only)
  "waitlisted",
  "cancelled", // abandoned/expired/withdrawn: frees the seat
  "refunded",
]);
export const orderStatus = pgEnum("order_status", [
  "pending", // Checkout Session open, nothing paid yet (seats are held)
  "processing", // session completed but async payment (e.g. bank debit) not settled; seats still held
  "paid", // set ONLY by the Stripe webhook
  "expired", // checkout.session.expired
  "failed", // async payment failed
  "partially_refunded",
  "refunded",
]);
export const paymentStatus = pgEnum("payment_status", [
  "succeeded",
  "failed",
  "refunded",
  "partially_refunded",
]);
export const refundStatus = pgEnum("refund_status", [
  "pending",
  "succeeded",
  "failed",
]);

// ------------------------------------------------- people / households ------
/** App profile for an authenticated person. One row per Better Auth user. */
export const users = pgTable(
  "users",
  {
    id: id(),
    authUserId: text("auth_user_id")
      .notNull()
      .unique()
      .references(() => authUser.id, { onDelete: "cascade" }),
    email: text("email").notNull(), // denormalised copy for admin lists
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("users_email_idx").on(t.email)],
);

/** Roles are separate from users so one person can be parent AND board admin. */
export const userRoles = pgTable(
  "user_roles",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: appRole("role").notNull(),
    grantedBy: uuid("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique("user_roles_user_role_uq").on(t.userId, t.role)],
);

export const households = pgTable("households", {
  id: id(),
  name: text("name").notNull(), // e.g. "Smith household (Mom)"
  addressLine1: text("address_line1"),
  addressLine2: text("address_line2"),
  city: text("city"),
  state: text("state"),
  postalCode: text("postal_code"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const householdMembers = pgTable(
  "household_members",
  {
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.userId] }),
    index("household_members_user_idx").on(t.userId),
  ],
);

export const players = pgTable(
  "players",
  {
    id: id(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    preferredName: text("preferred_name"),
    birthDate: date("birth_date", { mode: "string" }).notNull(),
    // Derived from birth_date so the two can never disagree.
    birthYear: integer("birth_year").generatedAlwaysAs(
      sql`EXTRACT(YEAR FROM birth_date)::int`,
    ),
    // Divisions are by school grade, matched on grad year (DECISIONS.md,
    // 2026-12-08). Nullable because profiles don't require it; registration must.
    gradYear: integer("grad_year"),
    gender: divisionGender("gender"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("players_name_idx").on(t.lastName, t.firstName),
    index("players_birth_year_idx").on(t.birthYear),
  ],
);

/**
 * SENSITIVE. Medical / emergency info, kept in its own table so it can have
 * stricter access, is easy to exclude from exports, and is never audited.
 */
export const playerHealthInfo = pgTable("player_health_info", {
  playerId: uuid("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  medicalConditions: text("medical_conditions"), // SENSITIVE
  allergies: text("allergies"), // SENSITIVE
  medications: text("medications"), // SENSITIVE
  physicianName: text("physician_name"), // SENSITIVE
  physicianPhone: text("physician_phone"), // SENSITIVE
  insuranceInfo: text("insurance_info"), // SENSITIVE
  emergencyContactName: text("emergency_contact_name"),
  emergencyContactPhone: text("emergency_contact_phone"),
  emergencyContactRelationship: text("emergency_contact_relationship"),
  notes: text("notes"), // SENSITIVE
  updatedAt: updatedAt(),
});

/**
 * Guardian <-> player link (many-to-many). `household_id` records WHICH
 * household this guardian relationship belongs to, so a child with two
 * households has guardian rows in each. An admin who is also a parent is just a
 * user with both roles and a guardian row.
 */
export const guardianPlayers = pgTable(
  "guardian_players",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    relationship: guardianRelationship("relationship").notNull(),
    isPrimaryContact: boolean("is_primary_contact").notNull().default(false),
    canRegister: boolean("can_register").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    unique("guardian_players_user_player_uq").on(t.userId, t.playerId),
    index("guardian_players_player_idx").on(t.playerId),
    index("guardian_players_household_idx").on(t.householdId),
  ],
);

// ------------------------------------------- seasons / divisions / teams ----
export const seasons = pgTable("seasons", {
  id: id(),
  name: text("name").notNull(), // "Spring 2027"
  slug: text("slug").notNull().unique(),
  // Reports, rosters and the Parks & Rec export filter on this.
  kind: seasonKind("kind").notNull().default("season"),
  startsOn: date("starts_on", { mode: "string" }),
  endsOn: date("ends_on", { mode: "string" }),
  registrationOpensAt: timestamp("registration_opens_at", {
    withTimezone: true,
  }),
  registrationClosesAt: timestamp("registration_closes_at", {
    withTimezone: true,
  }),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const divisions = pgTable(
  "divisions",
  {
    id: id(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // "Boys 3rd–5th grade"
    gender: divisionGender("gender").notNull(),
    // Divisions are by school grade: use the grad-year range (DECISIONS.md,
    // 2026-12-08). The birth-year range is unused but kept.
    minBirthYear: integer("min_birth_year"),
    maxBirthYear: integer("max_birth_year"),
    minGradYear: integer("min_grad_year"),
    maxGradYear: integer("max_grad_year"),
    capacity: integer("capacity"), // null = unlimited
    priceCents: integer("price_cents").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("divisions_season_name_uq").on(t.seasonId, t.name),
    check("divisions_price_nonneg", sql`${t.priceCents} >= 0`),
  ],
);

export const teams = pgTable(
  "teams",
  {
    id: id(),
    divisionId: uuid("division_id")
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    coachName: text("coach_name"),
    createdAt: createdAt(),
  },
  (t) => [unique("teams_division_name_uq").on(t.divisionId, t.name)],
);

// ------------------------------------------------------- registrations ------
export const registrations = pgTable(
  "registrations",
  {
    id: id(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "restrict" }),
    divisionId: uuid("division_id")
      .notNull()
      .references(() => divisions.id, { onDelete: "restrict" }),
    teamId: uuid("team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    status: registrationStatus("status").notNull().default("pending_payment"),
    registeredBy: uuid("registered_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // One ACTIVE registration per player per season; cancelled/refunded rows
    // don't block re-registering.
    uniqueIndex("registrations_player_season_active_uq")
      .on(t.playerId, t.seasonId)
      .where(sql`${t.status} NOT IN ('cancelled', 'refunded')`),
    // Seat counting per division.
    index("registrations_division_status_idx").on(t.divisionId, t.status),
    index("registrations_season_idx").on(t.seasonId),
    index("registrations_player_idx").on(t.playerId),
  ],
);

// ------------------------------------------------ orders / payments --------
/** One order per Stripe Checkout Session; may cover several children. */
export const orders = pgTable(
  "orders",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    status: orderStatus("status").notNull().default("pending"),
    currency: text("currency").notNull().default("usd"),
    amountTotalCents: integer("amount_total_cents").notNull(),
    amountRefundedCents: integer("amount_refunded_cents").notNull().default(0),
    stripeSessionId: text("stripe_session_id").notNull().unique(),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("orders_user_idx").on(t.userId),
    index("orders_status_idx").on(t.status),
    index("orders_payment_intent_idx").on(t.stripePaymentIntentId),
    check("orders_amounts_valid", sql`${t.amountTotalCents} >= 0 AND ${t.amountRefundedCents} >= 0 AND ${t.amountRefundedCents} <= ${t.amountTotalCents}`),
  ],
);

/** Links an order to registrations so each child can be refunded separately. */
export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    refundedCents: integer("refunded_cents").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    unique("order_items_order_registration_uq").on(t.orderId, t.registrationId),
    index("order_items_registration_idx").on(t.registrationId),
    check("order_items_refund_valid", sql`${t.refundedCents} >= 0 AND ${t.refundedCents} <= ${t.amountCents}`),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    stripePaymentIntentId: text("stripe_payment_intent_id").notNull().unique(),
    stripeChargeId: text("stripe_charge_id"),
    amountCents: integer("amount_cents").notNull(),
    status: paymentStatus("status").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("payments_order_idx").on(t.orderId),
    index("payments_charge_idx").on(t.stripeChargeId),
  ],
);

export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    // Set for a per-child (partial) refund; null = whole-order refund.
    orderItemId: uuid("order_item_id").references(() => orderItems.id, {
      onDelete: "set null",
    }),
    stripeRefundId: text("stripe_refund_id").unique(),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason"),
    status: refundStatus("status").notNull().default("pending"),
    issuedBy: uuid("issued_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    index("refunds_order_idx").on(t.orderId),
    index("refunds_payment_idx").on(t.paymentId),
    check("refunds_amount_positive", sql`${t.amountCents} > 0`),
  ],
);

// ------------------------------------------------------------ waivers -------
/** Versioned waiver templates. Published versions are immutable. */
export const waivers = pgTable(
  "waivers",
  {
    id: id(),
    kind: text("kind").notNull(), // "liability", "photo_release", "code_of_conduct"
    version: integer("version").notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(), // template text (markdown)
    contentHash: text("content_hash").notNull(), // sha256 hex of `content`
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("waivers_kind_version_uq").on(t.kind, t.version)],
);

/**
 * Evidence of consent. Stores the hash AND the exact rendered text the signer
 * saw (template with player/season filled in), so the record stays valid even
 * if the template changes or a PDF is generated later.
 */
export const waiverSignatures = pgTable(
  "waiver_signatures",
  {
    id: id(),
    waiverId: uuid("waiver_id")
      .notNull()
      .references(() => waivers.id, { onDelete: "restrict" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    registrationId: uuid("registration_id").references(() => registrations.id, {
      onDelete: "set null",
    }),
    signerUserId: uuid("signer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    signerName: text("signer_name").notNull(), // typed legal name
    contentHash: text("content_hash").notNull(), // sha256 hex of renderedSnapshot
    renderedSnapshot: text("rendered_snapshot").notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("waiver_signatures_player_idx").on(t.playerId),
    index("waiver_signatures_registration_idx").on(t.registrationId),
    unique("waiver_signatures_waiver_player_reg_uq").on(
      t.waiverId,
      t.playerId,
      t.registrationId,
    ),
  ],
);

// ------------------------------------------ webhook idempotency / audit -----
/**
 * Claim-before-process table for Stripe webhooks. `stripe_event_id` UNIQUE means
 * a redelivered event is ignored. If processing throws, the claim row is
 * deleted so Stripe's retry can process it again. No payload is stored.
 */
export const stripeEvents = pgTable(
  "stripe_events",
  {
    id: id(),
    stripeEventId: text("stripe_event_id").notNull().unique(),
    type: text("type").notNull(),
    livemode: boolean("livemode").notNull().default(false),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [index("stripe_events_type_idx").on(t.type)],
);

/**
 * Who changed what. `before`/`after` are JSON snapshots of the changed
 * non-sensitive fields. NEVER put player_health_info fields here; use
 * `redactAuditPayload` from src/lib/audit.ts before inserting.
 */
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: id(),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(), // "registration.update", "refund.create"
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    ipAddress: text("ip_address"),
    createdAt: createdAt(),
  },
  (t) => [
    index("admin_audit_entity_idx").on(t.entityType, t.entityId),
    index("admin_audit_actor_idx").on(t.actorUserId),
    index("admin_audit_created_idx").on(t.createdAt),
  ],
);

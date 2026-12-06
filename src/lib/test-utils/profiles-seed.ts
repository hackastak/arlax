import { randomUUID } from "node:crypto";
import * as schema from "@/db/schema";
import type { Actor } from "@/lib/profiles/access";
import type { GuardianProfileInput, HealthInfoInput, PlayerInput } from "@/lib/profiles/validation";
import type { TestDb } from "./pg-test-db";

/** A Better Auth user + app `users` row + role rows, like the sign-up hook makes. */
export async function seedUser(
  db: TestDb,
  opts: { name?: string; roles?: ("parent" | "board_admin")[] } = {},
): Promise<Actor & { authUserId: string; email: string }> {
  const tag = randomUUID().slice(0, 8);
  const authUserId = `auth-${tag}`;
  const email = `user-${tag}@example.test`;
  await db.insert(schema.user).values({ id: authUserId, name: opts.name ?? "Test User", email });
  const [u] = await db
    .insert(schema.users)
    .values({ authUserId, email, fullName: opts.name ?? "Test User" })
    .returning();
  const roles = opts.roles ?? ["parent"];
  for (const role of roles) await db.insert(schema.userRoles).values({ userId: u.id, role });
  return { id: u.id, roles, authUserId, email };
}

export const guardianInput = (over: Partial<GuardianProfileInput> = {}): GuardianProfileInput => ({
  fullName: "Maria Smith",
  phone: "817-555-0100",
  addressLine1: "100 Main St",
  addressLine2: null,
  city: "Arlington",
  state: "TX",
  postalCode: "76010",
  ...over,
});

export const playerInput = (over: Partial<PlayerInput> = {}): PlayerInput => ({
  firstName: "Sam",
  lastName: "Smith",
  preferredName: null,
  birthDate: "2015-05-05",
  gender: "boys",
  gradYear: null,
  relationship: "mother",
  ...over,
});

export const SENTINELS = {
  allergies: "SENTINEL-ALLERGY-peanut",
  medicalConditions: "SENTINEL-CONDITION-asthma",
  medications: "SENTINEL-MEDS-inhaler",
  physicianName: "SENTINEL-DOC-Dr-Strange",
  insuranceInfo: "SENTINEL-INS-123456",
  notes: "SENTINEL-NOTES-private",
} as const;

export const healthInput = (over: Partial<HealthInfoInput> = {}): HealthInfoInput => ({
  medicalConditions: SENTINELS.medicalConditions,
  allergies: SENTINELS.allergies,
  medications: SENTINELS.medications,
  physicianName: SENTINELS.physicianName,
  physicianPhone: "817-555-0199",
  insuranceInfo: SENTINELS.insuranceInfo,
  emergencyContactName: "Emergency Person",
  emergencyContactPhone: "817-555-0188",
  emergencyContactRelationship: "Aunt",
  notes: SENTINELS.notes,
  ...over,
});

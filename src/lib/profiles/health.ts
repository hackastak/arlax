import { eq } from "drizzle-orm";
import { playerHealthInfo } from "@/db/schema";
import type { AppDb } from "@/lib/db-types";
import { type Actor, requireGuardianLink } from "./access";
import type { HealthInfoInput } from "./validation";

/**
 * SENSITIVE. The only module that reads or writes player_health_info.
 * Guardian-only: even board admins have NO access path here (any future admin
 * access must be a deliberate, audited feature). Never log these values, never
 * put them in an error message or in admin_audit_log.
 */
export type HealthInfoView = HealthInfoInput;

const EMPTY: HealthInfoView = {
  medicalConditions: null,
  allergies: null,
  medications: null,
  physicianName: null,
  physicianPhone: null,
  insuranceInfo: null,
  emergencyContactName: null,
  emergencyContactPhone: null,
  emergencyContactRelationship: null,
  notes: null,
};

export async function getHealthInfo(
  db: AppDb,
  actor: Actor,
  playerId: string,
): Promise<HealthInfoView> {
  const link = await requireGuardianLink(db, actor, playerId);
  const [row] = await db
    .select({
      medicalConditions: playerHealthInfo.medicalConditions,
      allergies: playerHealthInfo.allergies,
      medications: playerHealthInfo.medications,
      physicianName: playerHealthInfo.physicianName,
      physicianPhone: playerHealthInfo.physicianPhone,
      insuranceInfo: playerHealthInfo.insuranceInfo,
      emergencyContactName: playerHealthInfo.emergencyContactName,
      emergencyContactPhone: playerHealthInfo.emergencyContactPhone,
      emergencyContactRelationship: playerHealthInfo.emergencyContactRelationship,
      notes: playerHealthInfo.notes,
    })
    .from(playerHealthInfo)
    .where(eq(playerHealthInfo.playerId, link.playerId));
  return row ?? EMPTY;
}

/** Upsert. Writes no audit row by design (health data is never audited). */
export async function saveHealthInfo(
  db: AppDb,
  actor: Actor,
  playerId: string,
  input: HealthInfoInput,
): Promise<void> {
  await db.transaction(async (tx) => {
    const link = await requireGuardianLink(tx, actor, playerId);
    await tx
      .insert(playerHealthInfo)
      .values({ playerId: link.playerId, ...input })
      .onConflictDoUpdate({ target: playerHealthInfo.playerId, set: { ...input } });
  });
}

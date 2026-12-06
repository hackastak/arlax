import { eq } from "drizzle-orm";
import { guardianPlayers, players } from "@/db/schema";
import type { AppDb } from "@/lib/db-types";
import { type Actor, isBoardAdmin, notFoundError, parseId } from "./access";
import {
  type HouseholdMemberView,
  type HouseholdView,
  getGuardianProfile,
  getHouseholdView,
  listHouseholdMembers,
} from "./household";
import { type PlayerSummary, listPlayersForActor } from "./players";

export type AccountOverview = {
  profile: { email: string; fullName: string; phone: string | null };
  household: HouseholdView | null;
  /** Everyone in the actor's household (co-guardians). */
  members: HouseholdMemberView[];
  players: PlayerSummary[];
  /** Phone + full address on file (what Parks & Rec needs). */
  profileComplete: boolean;
};

/** Everything /account shows. Strictly about `actor`'s own family. No health data. */
export async function getAccountOverview(db: AppDb, actor: Actor): Promise<AccountOverview> {
  const profile = await getGuardianProfile(db, actor);
  const members = profile.household ? await listHouseholdMembers(db, profile.household.id) : [];
  const playerList = await listPlayersForActor(db, actor);
  const h = profile.household;
  return {
    profile: { email: profile.email, fullName: profile.fullName, phone: profile.phone },
    household: h,
    members,
    players: playerList,
    profileComplete: Boolean(
      profile.phone && h?.addressLine1 && h.city && h.state && h.postalCode,
    ),
  };
}

export type AdminHouseholdView = {
  household: HouseholdView;
  members: HouseholdMemberView[];
  players: Omit<PlayerSummary, "relationship" | "householdId">[];
};

/**
 * Board admins may VIEW any household (read-only; admin edits are not built).
 * Non-admins get "not found". Health info is deliberately not included, and
 * viewing is not written to admin_audit_log (that log records changes).
 */
export async function getHouseholdForAdmin(
  db: AppDb,
  actor: Actor,
  householdId: string,
): Promise<AdminHouseholdView> {
  if (!isBoardAdmin(actor)) throw notFoundError();
  const id = parseId(householdId);
  const household = await getHouseholdView(db, id);
  if (!household) throw notFoundError();
  const members = await listHouseholdMembers(db, id);
  const linked = await db
    .selectDistinct({
      id: players.id,
      firstName: players.firstName,
      lastName: players.lastName,
      preferredName: players.preferredName,
      birthDate: players.birthDate,
      birthYear: players.birthYear,
      gradYear: players.gradYear,
      gender: players.gender,
    })
    .from(guardianPlayers)
    .innerJoin(players, eq(players.id, guardianPlayers.playerId))
    .where(eq(guardianPlayers.householdId, id));
  return { household, members, players: linked };
}

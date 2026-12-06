import { count, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { createTestDb, type TestDb } from "@/lib/test-utils/pg-test-db";
import {
  SENTINELS,
  guardianInput,
  healthInput,
  playerInput,
  seedUser,
} from "@/lib/test-utils/profiles-seed";
import {
  ProfileError,
  createPlayer,
  deletePlayer,
  getAccountOverview,
  getGuardianProfile,
  getHealthInfo,
  getHouseholdForAdmin,
  getPlayerForActor,
  listPlayersForActor,
  saveGuardianProfile,
  saveHealthInfo,
  updatePlayer,
} from "./index";

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
}, 60_000);

const code = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => (e instanceof ProfileError ? e.code : `other:${String(e)}`),
  );

/** A parent with a household and one player (with health info). */
async function family(name = "Maria Smith") {
  const parent = await seedUser(db, { name });
  const householdId = await saveGuardianProfile(db, parent, guardianInput({ fullName: name }));
  const playerId = await createPlayer(db, parent, playerInput());
  await saveHealthInfo(db, parent, playerId, healthInput());
  return { parent, householdId, playerId };
}

describe("guardian profile and household", () => {
  it("creates a household + primary membership on first save, then edits the same one", async () => {
    const parent = await seedUser(db, { name: "Pat Jones" });
    expect((await getGuardianProfile(db, parent)).household).toBeNull();

    const hid = await saveGuardianProfile(db, parent, guardianInput({ fullName: "Pat Jones" }));
    const again = await saveGuardianProfile(
      db,
      parent,
      guardianInput({ fullName: "Patricia Jones", phone: "214-555-0111", city: "Dallas", addressLine2: "Apt 4" }),
    );
    expect(again).toBe(hid);

    const profile = await getGuardianProfile(db, parent);
    expect(profile).toMatchObject({ email: parent.email, fullName: "Patricia Jones", phone: "214-555-0111" });
    expect(profile.household).toMatchObject({ name: "Jones household", city: "Dallas", addressLine2: "Apt 4" });

    const members = await db.select().from(schema.householdMembers).where(eq(schema.householdMembers.userId, parent.id));
    expect(members).toHaveLength(1);
    expect(members[0].isPrimary).toBe(true);
    // The sign-in display name used in emails follows the profile name.
    const [auth] = await db.select().from(schema.user).where(eq(schema.user.id, parent.authUserId));
    expect(auth.name).toBe("Patricia Jones");
  });

  it("only edits a household the actor belongs to (another user's save never touches it)", async () => {
    const a = await family("Alice Adams");
    const b = await seedUser(db, { name: "Bob Brown" });
    await saveGuardianProfile(db, b, guardianInput({ fullName: "Bob Brown", city: "Plano" }));
    const [h] = await db.select().from(schema.households).where(eq(schema.households.id, a.householdId));
    expect(h.city).toBe("Arlington");
  });
});

describe("players", () => {
  it("needs a household first", async () => {
    const parent = await seedUser(db);
    expect(await code(createPlayer(db, parent, playerInput()))).toBe("needs_household");
  });

  it("creates a player + guardian link in one step, deriving birth year", async () => {
    const { parent, householdId, playerId } = await family();
    const p = await getPlayerForActor(db, parent, playerId);
    expect(p).toMatchObject({ firstName: "Sam", birthDate: "2015-05-05", birthYear: 2015, gender: "boys", relationship: "mother", householdId });
    const [link] = await db.select().from(schema.guardianPlayers).where(eq(schema.guardianPlayers.playerId, playerId));
    expect(link).toMatchObject({ userId: parent.id, householdId, isPrimaryContact: true, canRegister: true });
  });

  it("rejects a duplicate (same name + birth date) but allows a sibling", async () => {
    const { parent } = await family();
    expect(await code(createPlayer(db, parent, playerInput({ firstName: "SAM" })))).toBe("conflict");
    await expect(createPlayer(db, parent, playerInput({ firstName: "Jo", birthDate: "2017-01-01" }))).resolves.toBeTruthy();
    expect((await listPlayersForActor(db, parent)).map((p) => p.firstName).sort()).toEqual(["Jo", "Sam"]);
  });

  it("edits fields and the actor's relationship; rename to a duplicate is rejected", async () => {
    const { parent, playerId } = await family();
    const sibling = await createPlayer(db, parent, playerInput({ firstName: "Jo", birthDate: "2017-01-01" }));
    await updatePlayer(db, parent, playerId, playerInput({ preferredName: "Sammy", gradYear: 2033, relationship: "legal_guardian", birthDate: "2014-03-03" }));
    expect(await getPlayerForActor(db, parent, playerId)).toMatchObject({ preferredName: "Sammy", gradYear: 2033, relationship: "legal_guardian", birthYear: 2014 });
    expect(await code(updatePlayer(db, parent, sibling, playerInput({ firstName: "Sam", birthDate: "2014-03-03" })))).toBe("conflict");
  });
});

describe("authorization: a parent cannot reach another family's player (IDOR)", () => {
  it("get / update / delete / health read / health write all return not_found and change nothing", async () => {
    const victim = await family("Victim Family");
    const attacker = await family("Attacker Family");

    expect(await code(getPlayerForActor(db, attacker.parent, victim.playerId))).toBe("not_found");
    expect(await code(updatePlayer(db, attacker.parent, victim.playerId, playerInput({ firstName: "Hacked" })))).toBe("not_found");
    expect(await code(getHealthInfo(db, attacker.parent, victim.playerId))).toBe("not_found");
    expect(await code(saveHealthInfo(db, attacker.parent, victim.playerId, healthInput({ allergies: "overwritten" })))).toBe("not_found");
    expect(await code(deletePlayer(db, attacker.parent, victim.playerId))).toBe("not_found");

    // Same answer as for an id that doesn't exist, and for malformed ids: no probing.
    expect(await code(getPlayerForActor(db, attacker.parent, "00000000-0000-4000-8000-000000000000"))).toBe("not_found");
    expect(await code(getHealthInfo(db, attacker.parent, "not-a-uuid"))).toBe("not_found");
    expect(await code(getPlayerForActor(db, attacker.parent, "' OR 1=1 --"))).toBe("not_found");

    // Victim data is untouched.
    const p = await getPlayerForActor(db, victim.parent, victim.playerId);
    expect(p.firstName).toBe("Sam");
    expect((await getHealthInfo(db, victim.parent, victim.playerId)).allergies).toBe(SENTINELS.allergies);

    // Lists and overviews are scoped to the actor.
    expect((await listPlayersForActor(db, attacker.parent)).map((x) => x.id)).not.toContain(victim.playerId);
    expect((await getAccountOverview(db, attacker.parent)).players.map((x) => x.id)).not.toContain(victim.playerId);
  });

  it("a board_admin role does NOT grant player or health access through the parent paths", async () => {
    const victim = await family("Admin Target");
    const admin = await seedUser(db, { name: "Ad Min", roles: ["parent", "board_admin"] });
    expect(await code(getPlayerForActor(db, admin, victim.playerId))).toBe("not_found");
    expect(await code(getHealthInfo(db, admin, victim.playerId))).toBe("not_found");
  });

  it("admin household view: admins only, read-only, no health data", async () => {
    const f = await family("Viewable Family");
    const parent = f.parent;
    const admin = await seedUser(db, { name: "Ad Min", roles: ["board_admin"] });

    expect(await code(getHouseholdForAdmin(db, parent, f.householdId))).toBe("not_found");

    const view = await getHouseholdForAdmin(db, admin, f.householdId);
    expect(view.household.id).toBe(f.householdId);
    expect(view.members.map((m) => m.userId)).toEqual([parent.id]);
    expect(view.players.map((p) => p.firstName)).toEqual(["Sam"]);
    expect(JSON.stringify(view)).not.toContain("SENTINEL");
    expect(await code(getHouseholdForAdmin(db, admin, "not-a-uuid"))).toBe("not_found");
    expect(await code(getHouseholdForAdmin(db, admin, "00000000-0000-4000-8000-000000000000"))).toBe("not_found");
  });
});

describe("second guardian link", () => {
  it("a guardian linked in another household can read and edit the player, and sees only their own household", async () => {
    const first = await family("First Parent");
    const second = await seedUser(db, { name: "Second Parent" });
    const secondHousehold = await saveGuardianProfile(db, second, guardianInput({ fullName: "Second Parent", city: "Fort Worth" }));
    // What a future invite-accept step would insert.
    await db.insert(schema.guardianPlayers).values({
      userId: second.id,
      playerId: first.playerId,
      householdId: secondHousehold,
      relationship: "father",
    });

    expect((await getPlayerForActor(db, second, first.playerId)).relationship).toBe("father");
    expect((await getPlayerForActor(db, first.parent, first.playerId)).relationship).toBe("mother");
    await updatePlayer(db, second, first.playerId, playerInput({ preferredName: "S", relationship: "father" }));
    expect((await getHealthInfo(db, second, first.playerId)).allergies).toBe(SENTINELS.allergies);

    // Households stay private: each parent's overview shows only their own address.
    expect((await getAccountOverview(db, second)).household?.city).toBe("Fort Worth");
    expect((await getAccountOverview(db, first.parent)).household?.city).toBe("Arlington");

    // Deleting is blocked while the other guardian is linked.
    expect(await code(deletePlayer(db, first.parent, first.playerId))).toBe("conflict");
  });
});

describe("health information", () => {
  it("is saved separately, upserts, and round-trips for the guardian", async () => {
    const { parent, playerId } = await family();
    await saveHealthInfo(db, parent, playerId, healthInput({ allergies: "updated", notes: null }));
    const h = await getHealthInfo(db, parent, playerId);
    expect(h).toMatchObject({ allergies: "updated", notes: null, medicalConditions: SENTINELS.medicalConditions });
    expect(await db.select().from(schema.playerHealthInfo).where(eq(schema.playerHealthInfo.playerId, playerId))).toHaveLength(1);
  });

  it("returns empty values when nothing is saved yet", async () => {
    const { parent } = await family();
    const pid = await createPlayer(db, parent, playerInput({ firstName: "Blank", birthDate: "2016-02-02" }));
    expect(Object.values(await getHealthInfo(db, parent, pid)).every((v) => v === null)).toBe(true);
  });

  it("never appears in lists, overviews, player reads, admin views, audit rows, or error messages", async () => {
    const f = await family("Leak Check");
    const admin = await seedUser(db, { roles: ["board_admin"] });

    const outputs = [
      await listPlayersForActor(db, f.parent),
      await getPlayerForActor(db, f.parent, f.playerId),
      await getAccountOverview(db, f.parent),
      await getHouseholdForAdmin(db, admin, f.householdId),
      await getGuardianProfile(db, f.parent),
    ];
    for (const o of outputs) expect(JSON.stringify(o)).not.toMatch(/SENTINEL|allergies|medications|medicalConditions|insuranceInfo|physician/i);

    // No audit rows are written by parent actions, so none can contain health data.
    const audit = await db.select().from(schema.adminAuditLog);
    expect(JSON.stringify(audit)).not.toContain("SENTINEL");
    expect(audit.filter((r) => r.entityId === f.playerId)).toHaveLength(0);

    // Errors from the attempted-attack paths carry fixed text only.
    const attacker = await seedUser(db);
    const err = await saveHealthInfo(db, attacker, f.playerId, healthInput({ allergies: "SENTINEL-IN-ERROR" })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProfileError);
    expect(String((err as Error).message)).toBe("Not found.");
  });

  it("is removed with the player on delete", async () => {
    const { parent, playerId } = await family();
    await deletePlayer(db, parent, playerId);
    const [{ c }] = await db.select({ c: count() }).from(schema.playerHealthInfo).where(eq(schema.playerHealthInfo.playerId, playerId));
    expect(c).toBe(0);
    expect(await code(getPlayerForActor(db, parent, playerId))).toBe("not_found");
  });
});

describe("deleting players", () => {
  it("is blocked once the player has a registration, allowed otherwise", async () => {
    const { parent, playerId } = await family();
    const [season] = await db.insert(schema.seasons).values({ name: "S", slug: `s-${playerId}` }).returning();
    const [division] = await db.insert(schema.divisions).values({ seasonId: season.id, name: "U11", gender: "boys", priceCents: 100 }).returning();
    await db.insert(schema.registrations).values({ playerId, seasonId: season.id, divisionId: division.id, status: "cancelled" });

    expect(await code(deletePlayer(db, parent, playerId))).toBe("conflict");
    expect((await getPlayerForActor(db, parent, playerId)).id).toBe(playerId);

    const other = await createPlayer(db, parent, playerInput({ firstName: "Temp", birthDate: "2016-06-06" }));
    await deletePlayer(db, parent, other);
    expect(await code(getPlayerForActor(db, parent, other))).toBe("not_found");
  });
});

describe("account overview", () => {
  it("shows household, guardians and players, and flags an incomplete profile", async () => {
    const fresh = await seedUser(db, { name: "New Parent" });
    const empty = await getAccountOverview(db, fresh);
    expect(empty).toMatchObject({ household: null, members: [], players: [], profileComplete: false });

    const f = await family("Complete Parent");
    const o = await getAccountOverview(db, f.parent);
    expect(o.profileComplete).toBe(true);
    expect(o.household?.name).toBe("Parent household");
    expect(o.members.map((m) => m.userId)).toEqual([f.parent.id]);
    expect(o.players).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { userRoles, users } from "@/db/schema";
import { provisionAppUser } from "./auth-hooks";
import { makeFakeDb } from "./test-utils/fake-db";

const authUser = { id: "auth-1", email: "Parent@Example.com", name: "Pat Parent" };

describe("provisionAppUser", () => {
  it("creates the linked users row and grants only the parent role", async () => {
    const { db, inserts } = makeFakeDb({
      insertReturning: (table) => (table === users ? [{ id: "app-1" }] : []),
    });

    const id = await provisionAppUser(db, authUser);

    expect(id).toBe("app-1");
    const userInsert = inserts.find((i) => i.table === users);
    expect(userInsert?.values).toMatchObject({
      authUserId: "auth-1",
      email: "parent@example.com",
      fullName: "Pat Parent",
    });
    const roleInserts = inserts.filter((i) => i.table === userRoles);
    expect(roleInserts).toHaveLength(1);
    expect(roleInserts[0].values).toEqual({ userId: "app-1", role: "parent" });
    expect(inserts.some((i) => i.values.role === "board_admin")).toBe(false);
  });

  it("is idempotent: reuses the existing users row on conflict", async () => {
    const { db, inserts } = makeFakeDb({
      insertReturning: () => [], // ON CONFLICT DO NOTHING inserted nothing
      selectRows: (table) => (table === users ? [{ id: "app-existing" }] : []),
    });

    const id = await provisionAppUser(db, authUser);

    expect(id).toBe("app-existing");
    expect(inserts.find((i) => i.table === userRoles)?.values).toEqual({
      userId: "app-existing",
      role: "parent",
    });
  });

  it("throws if the app user can be neither created nor found", async () => {
    const { db } = makeFakeDb({ insertReturning: () => [], selectRows: () => [] });
    await expect(provisionAppUser(db, authUser)).rejects.toThrow();
  });
});

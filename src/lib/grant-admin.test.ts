import { describe, expect, it } from "vitest";
import { adminAuditLog, userRoles, users } from "@/db/schema";
import { grantBoardAdmin } from "./grant-admin";
import { makeFakeDb } from "./test-utils/fake-db";

describe("grantBoardAdmin", () => {
  it("reports not_found and writes nothing for an unknown email", async () => {
    const { db, inserts } = makeFakeDb({ selectRows: () => [] });
    expect(await grantBoardAdmin(db, "nobody@example.com")).toEqual({ status: "not_found" });
    expect(inserts).toHaveLength(0);
  });

  it("grants board_admin and writes an audit entry", async () => {
    const { db, inserts } = makeFakeDb({
      selectRows: (t) =>
        t === users ? [{ id: "u1" }] : t === userRoles ? [{ role: "parent" }] : [],
      insertReturning: (t) => (t === userRoles ? [{ id: "r1" }] : []),
    });

    const result = await grantBoardAdmin(db, " Admin@Example.com ");

    expect(result).toEqual({ status: "granted", userId: "u1" });
    expect(inserts.find((i) => i.table === userRoles)?.values).toEqual({
      userId: "u1",
      role: "board_admin",
    });
    const audit = inserts.find((i) => i.table === adminAuditLog)?.values;
    expect(audit).toMatchObject({
      action: "role.grant",
      entityType: "user",
      entityId: "u1",
      before: { roles: ["parent"] },
    });
    expect((audit?.after as { roles: string[] }).roles).toEqual(["parent", "board_admin"]);
  });

  it("does not audit when already admin", async () => {
    const { db, inserts } = makeFakeDb({
      selectRows: (t) => (t === users ? [{ id: "u1" }] : [{ role: "board_admin" }]),
      insertReturning: () => [],
    });
    expect(await grantBoardAdmin(db, "a@b.co")).toEqual({ status: "already_admin", userId: "u1" });
    expect(inserts.some((i) => i.table === adminAuditLog)).toBe(false);
  });
});

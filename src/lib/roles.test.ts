import { describe, expect, it } from "vitest";
import { APP_ROLES, DEFAULT_ROLE, hasRole, isAppRole } from "./roles";

describe("roles", () => {
  it("defaults new users to parent, never board_admin", () => {
    expect(DEFAULT_ROLE).toBe("parent");
    expect(APP_ROLES).toContain("board_admin");
  });

  it("hasRole checks membership", () => {
    expect(hasRole(["parent"], "board_admin")).toBe(false);
    expect(hasRole(["parent", "board_admin"], "board_admin")).toBe(true);
    expect(hasRole([], "parent")).toBe(false);
  });

  it("isAppRole narrows only known roles", () => {
    expect(isAppRole("parent")).toBe(true);
    expect(isAppRole("board_admin")).toBe(true);
    expect(isAppRole("superuser")).toBe(false);
    expect(isAppRole(undefined)).toBe(false);
  });
});

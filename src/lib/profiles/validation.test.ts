import { describe, expect, it } from "vitest";
import {
  guardianProfileSchema,
  healthInfoSchema,
  PLAYER_GENDERS,
  playerSchema,
  readForm,
  toFieldErrors,
} from "./validation";

const guardian = {
  fullName: "Maria Smith",
  phone: "(817) 555-0100",
  addressLine1: "100 Main St",
  addressLine2: "",
  city: "Arlington",
  state: "tx",
  postalCode: "76010",
};

const player = {
  firstName: "Sam",
  lastName: "Smith",
  preferredName: "",
  birthDate: "2015-05-05",
  gender: "boys",
  gradYear: "",
  relationship: "mother",
};

describe("guardian profile validation", () => {
  it("accepts a valid profile, normalising state and empty optionals", () => {
    const r = guardianProfileSchema.safeParse(guardian);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.state).toBe("TX");
      expect(r.data.addressLine2).toBeNull();
    }
  });

  it("requires name, phone and a full address, with specific messages", () => {
    const r = guardianProfileSchema.safeParse({ ...guardian, fullName: "", phone: "12", state: "Texas", postalCode: "abc", city: " " });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = toFieldErrors(r.error);
      expect(Object.keys(e).sort()).toEqual(["city", "fullName", "phone", "postalCode", "state"]);
    }
  });
});

describe("player validation", () => {
  it("accepts a valid player and turns blanks into null", () => {
    const r = playerSchema.safeParse(player);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ preferredName: null, gradYear: null, gender: "boys" });
  });

  it("rejects impossible, future and too-old birth dates", () => {
    for (const birthDate of ["2015-02-30", "not-a-date", "2999-01-01", "1980-01-01", ""]) {
      expect(playerSchema.safeParse({ ...player, birthDate }).success, birthDate).toBe(false);
    }
  });

  it("rejects an unknown gender/relationship and a bad grad year", () => {
    expect(playerSchema.safeParse({ ...player, gender: "coed" }).success).toBe(false);
    // No girls team (DECISIONS.md, 2026-12-08): players are boys only.
    expect(playerSchema.safeParse({ ...player, gender: "girls" }).success).toBe(false);
    expect(PLAYER_GENDERS).toEqual(["boys"]);
    expect(playerSchema.safeParse({ ...player, relationship: "uncle" }).success).toBe(false);
    expect(playerSchema.safeParse({ ...player, gradYear: "27" }).success).toBe(false);
    const ok = playerSchema.safeParse({ ...player, gradYear: "2031" });
    expect(ok.success && ok.data.gradYear).toBe(2031);
  });
});

describe("health validation and form reading", () => {
  it("allows everything blank and validates phones", () => {
    const blank = Object.fromEntries(
      ["medicalConditions", "allergies", "medications", "physicianName", "physicianPhone", "insuranceInfo", "emergencyContactName", "emergencyContactPhone", "emergencyContactRelationship", "notes"].map((k) => [k, ""]),
    );
    expect(healthInfoSchema.safeParse(blank).success).toBe(true);
    expect(healthInfoSchema.safeParse({ ...blank, physicianPhone: "nope" }).success).toBe(false);
  });

  it("error messages never echo what the user typed", () => {
    const secret = "SENTINEL-TYPED-VALUE";
    const r = healthInfoSchema.safeParse({ medicalConditions: "x".repeat(3000), physicianPhone: secret });
    expect(r.success).toBe(false);
    if (!r.success) expect(JSON.stringify(toFieldErrors(r.error))).not.toContain(secret);
  });

  it("readForm reads only whitelisted keys (no mass assignment)", () => {
    const fd = new FormData();
    fd.set("firstName", "Sam");
    fd.set("isAdmin", "true");
    fd.set("userId", "someone-else");
    expect(readForm(fd, ["firstName", "lastName"])).toEqual({ firstName: "Sam", lastName: "" });
  });
});

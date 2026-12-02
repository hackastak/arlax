import { describe, expect, it } from "vitest";
import { redactAuditPayload } from "./audit";

describe("redactAuditPayload", () => {
  it("removes medical fields at any depth and keeps the rest", () => {
    const out = redactAuditPayload({
      firstName: "Sam",
      allergies: "peanuts",
      nested: { medicalConditions: "asthma", status: "confirmed" },
      list: [{ notes: "x", id: 1 }],
    });
    expect(out).toEqual({
      firstName: "Sam",
      nested: { status: "confirmed" },
      list: [{ id: 1 }],
    });
  });
});

import { describe, expect, it } from "vitest";
import { safeErrorSummary } from "./safe-log";

describe("safeErrorSummary", () => {
  it("records the error class and pg code but never the message (which can hold SQL params)", () => {
    const err = Object.assign(
      new Error('Failed query: insert ... params: SENTINEL-ALLERGY-peanut'),
      { cause: { code: "23505" } },
    );
    const line = safeErrorSummary("saveHealth", err);
    expect(line).toBe("[profiles] saveHealth failed: Error (pg 23505)");
    expect(line).not.toContain("SENTINEL");
  });

  it("handles non-errors", () => {
    expect(safeErrorSummary("x", "weird")).toBe("[profiles] x failed: UnknownError");
  });
});

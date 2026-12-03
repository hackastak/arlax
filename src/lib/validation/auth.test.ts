import { describe, expect, it } from "vitest";
import { fieldErrors, signInSchema, signUpSchema } from "./auth";

describe("auth validation", () => {
  it("accepts a valid sign-up and normalises the email", () => {
    const r = signUpSchema.safeParse({
      name: " Pat ",
      email: " Pat@Example.COM ",
      password: "correct-horse-battery",
      confirmPassword: "correct-horse-battery",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.email).toBe("pat@example.com");
      expect(r.data.name).toBe("Pat");
    }
  });

  it("rejects short passwords and mismatches with per-field messages", () => {
    const short = signUpSchema.safeParse({ name: "A", email: "a@b.co", password: "short", confirmPassword: "short" });
    expect(!short.success && fieldErrors(short.error).password).toMatch(/at least 10/i);

    const mismatch = signUpSchema.safeParse({ name: "A", email: "a@b.co", password: "long-enough-pw", confirmPassword: "different-pw!" });
    expect(!mismatch.success && fieldErrors(mismatch.error).confirmPassword).toMatch(/do not match/i);
  });

  it("rejects an invalid email on sign-in", () => {
    const r = signInSchema.safeParse({ email: "nope", password: "x" });
    expect(r.success).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { resetPasswordContent, verifyEmailContent } from "./templates";

describe("email templates", () => {
  it("escapes user-controlled values in HTML but not in plain text", () => {
    const c = verifyEmailContent({ name: "<b>Sam</b>", url: "https://x.test/a?b=1&c=2" });
    expect(c.html).not.toContain("<b>Sam</b>");
    expect(c.html).toContain("&lt;b&gt;Sam&lt;/b&gt;");
    expect(c.html).toContain("b=1&amp;c=2");
    expect(c.text).toContain("https://x.test/a?b=1&c=2");
  });

  it("includes the link and a subject for password reset", () => {
    const c = resetPasswordContent({ name: "Sam", url: "https://x.test/r" });
    expect(c.subject).toMatch(/reset/i);
    expect(c.text).toContain("https://x.test/r");
  });
});

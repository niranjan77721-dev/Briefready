import { describe, expect, it } from "vitest";
import { detectPii } from "../lib/piiCheck";

describe("detectPii", () => {
  it("flags email, phone, password, and API key without returning values", () => {
    const text =
      "Email me at test@example.com or +91 98765 43210. password: secret123 key=AIzaSyDummyKeyValue123456789012345";
    const warnings = detectPii(text);
    const kinds = warnings.map((w) => w.kind);
    expect(kinds).toContain("email");
    expect(kinds).toContain("phone");
    expect(kinds).toContain("password");
    expect(kinds).toContain("api_key");
    const serialized = JSON.stringify(warnings);
    expect(serialized).not.toContain("test@example.com");
    expect(serialized).not.toContain("secret123");
    expect(serialized).not.toContain("AIzaSy");
  });

  it("returns empty list for clean requests", () => {
    expect(detectPii("Need a modern booking website for my salon ASAP.")).toEqual([]);
  });
});

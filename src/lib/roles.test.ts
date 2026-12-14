import { describe, expect, it } from "vitest";
import { isPrimaryAdmin } from "./roles";

describe("platform administrator identity", () => {
  it("recognizes the configured owner email regardless of casing or whitespace", () => {
    expect(isPrimaryAdmin({ email: " Adiary28098@Gmail.com " })).toBe(true);
  });

  it("does not grant platform administrator access to other accounts", () => {
    expect(isPrimaryAdmin({ email: "another@example.com" })).toBe(false);
  });
});

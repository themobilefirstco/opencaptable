import { describe, expect, it } from "vitest";
import { unsubscribeOneClickUrl, unsubscribePageUrl, unsubscribeToken, verifyUnsubscribe } from "./unsubscribe";

const SECRET = Buffer.from("test-only-secret-key-material-32b").toString("base64");
const OTHER = Buffer.from("another-secret-key-material-32bb!").toString("base64");
const U = "11111111-1111-4111-8111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";

describe("unsubscribe signature", () => {
  it("round-trips and is stable", () => {
    const t = unsubscribeToken(U, SECRET);
    expect(t).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(unsubscribeToken(U, SECRET)).toBe(t);
    expect(verifyUnsubscribe(U, t, SECRET)).toBe(true);
    // Case of the id does not matter.
    expect(verifyUnsubscribe(U.toUpperCase(), t, SECRET)).toBe(true);
  });
  it("refuses another person's id, another secret, a tampered token and junk", () => {
    const t = unsubscribeToken(U, SECRET);
    expect(verifyUnsubscribe(V, t, SECRET)).toBe(false);
    expect(verifyUnsubscribe(U, t, OTHER)).toBe(false);
    expect(verifyUnsubscribe(U, (t[0] === "A" ? "B" : "A") + t.slice(1), SECRET)).toBe(false);
    expect(verifyUnsubscribe(U, t.slice(0, 31), SECRET)).toBe(false);
    expect(verifyUnsubscribe("not-a-uuid", t, SECRET)).toBe(false);
    expect(verifyUnsubscribe(U, null, SECRET)).toBe(false);
    expect(verifyUnsubscribe(U, t, "")).toBe(false);
    expect(verifyUnsubscribe(U, t, undefined)).toBe(false);
  });
  it("needs a secret to sign", () => {
    expect(() => unsubscribeToken(U, "")).toThrow();
  });
  it("builds the page and one-click URLs", () => {
    const t = unsubscribeToken(U, SECRET);
    expect(unsubscribePageUrl("https://app.opencaptable.dev/", U, SECRET)).toBe(`https://app.opencaptable.dev/unsubscribe?u=${U}&t=${t}`);
    expect(unsubscribeOneClickUrl("https://app.opencaptable.dev", U, SECRET)).toBe(`https://app.opencaptable.dev/api/email/unsubscribe?u=${U}&t=${t}`);
  });
});

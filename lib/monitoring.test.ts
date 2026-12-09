import { describe, expect, it } from "vitest";
import { alertText, cleanErrorInput, fingerprint, scrub, isRateLimitHit } from "./monitoring";

describe("scrub", () => {
  it("removes emails, agent tokens, keys, JWTs and sign-in tokens in URLs", () => {
    const s = scrub(
      "fail for alice@acme.example with eqa_AbC123_x and sk_live_1234567890abc, jwt eyJhbGci.eyJzdWIi.sigpart, /auth/confirm?token_hash=abcdef&next=/dashboard",
    );
    expect(s).not.toMatch(/alice@acme/);
    expect(s).not.toMatch(/eqa_AbC123/);
    expect(s).not.toMatch(/sk_live_1234567890abc/);
    expect(s).not.toMatch(/eyJhbGci\.eyJzdWIi/);
    expect(s).not.toMatch(/token_hash=abcdef/);
    expect(s).toContain("next=/dashboard");
  });
});

describe("fingerprint", () => {
  it("groups the same bug across ids and numbers", () => {
    const a = fingerprint("server", "Grant 1f0c2a3b-1111-4222-8333-444455556666 not found (row 12)", "/api/admin/allocations?x=1");
    const b = fingerprint("server", "Grant 9a9a9a9a-2222-4333-8444-555566667777 not found (row 99)", "/api/admin/allocations?y=2");
    expect(a).toBe(b);
  });
  it("separates different messages, sources and routes", () => {
    const base = fingerprint("server", "boom", "/a");
    expect(fingerprint("client", "boom", "/a")).not.toBe(base);
    expect(fingerprint("server", "bang", "/a")).not.toBe(base);
    expect(fingerprint("server", "boom", "/b")).not.toBe(base);
  });
});

describe("cleanErrorInput", () => {
  it("refuses junk and empty messages", () => {
    expect(cleanErrorInput(null, "client")).toBeNull();
    expect(cleanErrorInput("x", "client")).toBeNull();
    expect(cleanErrorInput({ message: "" }, "client")).toBeNull();
    expect(cleanErrorInput({ message: 42 }, "client")).toBeNull();
  });
  it("limits sizes and scrubs every field", () => {
    const e = cleanErrorInput({ message: "x".repeat(5000) + " bob@x.io", stack: "s".repeat(10000), path: "/p?token=abc" }, "client")!;
    expect(e.message.length).toBeLessThanOrEqual(500);
    expect(e.stack!.length).toBeLessThanOrEqual(4000);
    expect(e.path).toBe("/p?token=[redacted]");
  });
});

describe("alertText", () => {
  it("names the source, message, path and fingerprint", () => {
    const t = alertText({ source: "server", message: "boom", path: "GET /dashboard", digest: "123" }, "abcd1234", "8a28b61");
    expect(t.split("\n")[0]).toBe("New server error on OpenCaptable");
    expect(t).toContain("Path: GET /dashboard");
    expect(t).toContain("Fingerprint: abcd1234");
  });
});

describe("isRateLimitHit", () => {
  it("matches a 429 the app answered, with or without a context", () => {
    expect(isRateLimitHit("[create company] 429 Too many requests. Try again later.")).toBe(true);
    expect(isRateLimitHit("[invitation accept] 429 Too many requests")).toBe(true);
    expect(isRateLimitHit("429 Too many requests")).toBe(true);
  });
  it("leaves real errors alone", () => {
    expect(isRateLimitHit("[create company] 500 Internal error")).toBe(false);
    expect(isRateLimitHit("[onboarding import] Row 429 has no email")).toBe(false);
    expect(isRateLimitHit("TypeError: x is undefined")).toBe(false);
    expect(isRateLimitHit("[mfa totp] 4290 something")).toBe(false);
  });
});

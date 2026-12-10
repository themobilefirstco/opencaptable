import { describe, expect, it } from "vitest";
import { setupChecklist, setupDismissCookie, type SetupFacts } from "./checklist";

const base: SetupFacts = { realDrafts: 0, sampleDrafts: 0, hasGrants: false, mfa: false, invited: false, setupCompletedAt: null };
const statuses = (f: Partial<SetupFacts>) => setupChecklist({ ...base, ...f }).steps.map((s) => `${s.id}:${s.status}`);

describe("setup checklist", () => {
  it("new company: import is next, the rest is later", () => {
    expect(statuses({})).toEqual(["company:done", "import:next", "secure:locked", "apply:locked", "invite:locked"]);
    const c = setupChecklist(base);
    expect(c.next?.href).toBe("/onboarding/import");
    expect(c.done).toBe(1);
  });
  it("sample drafts do not count as an import", () => {
    expect(statuses({ sampleDrafts: 6 })[1]).toBe("import:next");
  });
  it("drafts in, no second factor: secure is next", () => {
    const c = setupChecklist({ ...base, realDrafts: 3 });
    expect(c.next?.id).toBe("secure");
    expect(c.next?.href).toBe("/mfa?next=%2Fadmin&from=onboarding");
    expect(c.steps[1].detail).toBe("3 drafts from your file.");
  });
  it("factor on, drafts waiting: apply is next, with the count of the founder's own drafts", () => {
    const c = setupChecklist({ ...base, realDrafts: 1, mfa: true });
    expect(c.next?.id).toBe("apply");
    expect(c.next?.detail).toBe("1 draft waiting. Check the totals, then apply.");
    expect(c.next?.href).toBe("/admin?tab=changes");
  });
  it("factor first, before any import: secure is done, import is still next", () => {
    expect(statuses({ mfa: true })).toEqual(["company:done", "import:next", "secure:done", "apply:locked", "invite:locked"]);
  });
  it("grants applied: invite is next", () => {
    const c = setupChecklist({ ...base, hasGrants: true, mfa: true });
    expect(c.next?.id).toBe("invite");
    expect(c.next?.href).toBe("/admin?tab=people");
  });
  it("all done: complete, no next step", () => {
    const c = setupChecklist({ ...base, hasGrants: true, mfa: true, invited: true });
    expect(c.complete).toBe(true);
    expect(c.next).toBeNull();
    expect(c.done).toBe(5);
  });
  it("once set up, it stays set up", () => {
    expect(setupChecklist({ ...base, setupCompletedAt: "2026-12-01T00:00:00Z" }).complete).toBe(true);
  });
  it("details never carry a figure other than the draft count", () => {
    for (const f of [base, { ...base, realDrafts: 12 }, { ...base, hasGrants: true, mfa: true }])
      for (const s of setupChecklist(f).steps) expect(s.detail.replace(/^\d+ drafts?/, "")).not.toMatch(/\d/);
  });
  it("dismiss cookie name holds the company id only", () => {
    expect(setupDismissCookie("aaaa0000-0000-4000-8000-00000000000a")).toBe("oct_setup_done_aaaa000000004000800000000000000a");
  });
});

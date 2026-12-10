import { describe, expect, it } from "vitest";
import { maxPerRun, remindersEnabled, selectReminders, stepFor, type CandidateRow, type SentReminder } from "./select";

const NOW = new Date("2026-12-10T15:00:00Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3600 * 1000).toISOString();
const U1 = "11111111-0000-4000-8000-000000000001";
const U2 = "11111111-0000-4000-8000-000000000002";
const CA = "aaaaaaaa-0000-4000-8000-00000000000a";
const CB = "bbbbbbbb-0000-4000-8000-00000000000b";

function row(over: Partial<CandidateRow> = {}): CandidateRow {
  return {
    userId: U1,
    companyId: CA,
    role: "owner",
    email: "founder@nimbus.test",
    fullName: "Maya Fontaine",
    companyShortName: "Nimbus",
    companyCreatedAt: ago(48),
    mfaVerifiedAt: null,
    realDrafts: 0,
    firstDraftAt: null,
    firstGrantAt: null,
    invited: false,
    optedOut: false,
    ...over,
  };
}
const sent = (kind: SentReminder["kind"], hoursAgo: number, over: Partial<SentReminder> = {}): SentReminder => ({ userId: U1, companyId: CA, kind, sentAt: ago(hoursAgo), ...over });
const pick = (rows: CandidateRow[], history: SentReminder[] = [], opts = {}) => selectReminders(rows, history, NOW, opts);

describe("stepFor: each stuck state", () => {
  it("(a) company created, nothing imported -> import, since the company was created", () => {
    expect(stepFor(row())).toEqual({ kind: "import", since: Date.parse(ago(48)) });
  });
  it("(b) drafts waiting, no second factor -> secure, since the first draft", () => {
    expect(stepFor(row({ realDrafts: 4, firstDraftAt: ago(30) }))).toEqual({ kind: "secure", since: Date.parse(ago(30)) });
  });
  it("(c) second factor on, drafts not applied -> apply, since the later of the two", () => {
    expect(stepFor(row({ realDrafts: 4, firstDraftAt: ago(40), mfaVerifiedAt: ago(26) }))).toEqual({ kind: "apply", since: Date.parse(ago(26)) });
  });
  it("(d) grants applied, nobody invited -> invite, since the first grant", () => {
    expect(stepFor(row({ mfaVerifiedAt: ago(100), firstGrantAt: ago(80) }))).toEqual({ kind: "invite", since: Date.parse(ago(80)) });
  });
  it("grants applied and someone invited: nothing", () => {
    expect(stepFor(row({ mfaVerifiedAt: ago(100), firstGrantAt: ago(80), invited: true }))).toBeNull();
  });
  it("grants applied but this admin has no second factor: not the one to nudge", () => {
    expect(stepFor(row({ role: "admin", firstGrantAt: ago(80) }))).toBeNull();
  });
});

describe("selectReminders", () => {
  it("emails each stuck state once it has lasted long enough", () => {
    expect(pick([row()]).map((p) => p.kind)).toEqual(["import"]);
    expect(pick([row({ realDrafts: 2, firstDraftAt: ago(25) })]).map((p) => p.kind)).toEqual(["secure"]);
    expect(pick([row({ realDrafts: 2, firstDraftAt: ago(50), mfaVerifiedAt: ago(25) })]).map((p) => p.kind)).toEqual(["apply"]);
    expect(pick([row({ mfaVerifiedAt: ago(100), firstGrantAt: ago(73) })]).map((p) => p.kind)).toEqual(["invite"]);
  });

  it("waits 24h at a step (72h for invite)", () => {
    expect(pick([row({ companyCreatedAt: ago(23) })])).toEqual([]);
    expect(pick([row({ realDrafts: 2, firstDraftAt: ago(23) })])).toEqual([]);
    expect(pick([row({ realDrafts: 2, firstDraftAt: ago(50), mfaVerifiedAt: ago(2) })])).toEqual([]);
    expect(pick([row({ mfaVerifiedAt: ago(100), firstGrantAt: ago(71) })])).toEqual([]);
  });

  it("spacing: at least 3 days between two reminders", () => {
    expect(pick([row()], [sent("import", 71)])).toEqual([]);
    expect(pick([row()], [sent("import", 73)]).map((p) => p.kind)).toEqual(["import"]);
  });

  it("at most 3 in total, at most 2 for the same step", () => {
    expect(pick([row()], [sent("import", 200), sent("import", 100)])).toEqual([]);
    const later = row({ realDrafts: 2, firstDraftAt: ago(80), mfaVerifiedAt: ago(79) });
    expect(pick([later], [sent("import", 300), sent("secure", 200)]).map((p) => p.kind)).toEqual(["apply"]);
    expect(pick([later], [sent("import", 400), sent("secure", 300), sent("secure", 200)])).toEqual([]);
    // Three already: none more, whatever the step.
    expect(pick([row({ mfaVerifiedAt: ago(500), firstGrantAt: ago(400) })], [sent("import", 900), sent("secure", 600), sent("apply", 300)])).toEqual([]);
  });

  it("never a step already passed (drafts expired after the apply reminder)", () => {
    expect(pick([row()], [sent("apply", 100)])).toEqual([]);
    // The same step in another company is fine.
    expect(pick([row()], [sent("apply", 100, { companyId: CB })]).map((p) => p.kind)).toEqual(["import"]);
  });

  it("opt-out: never", () => {
    expect(pick([row({ optedOut: true })])).toEqual([]);
  });

  it("holders and anything that is not an owner or admin: never", () => {
    expect(pick([row({ role: "member" }), row({ role: "holder" }), row({ role: "" })])).toEqual([]);
  });

  it("multi-company founder: one email per run, about the company stuck the longest", () => {
    const r = pick([
      row({ companyId: CA, companyShortName: "Nimbus", companyCreatedAt: ago(30) }),
      row({ companyId: CB, companyShortName: "Orbit", realDrafts: 1, firstDraftAt: ago(90) }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ companyId: CB, kind: "secure", companyShortName: "Orbit" });
  });

  it("two founders: one each; the per-run cap keeps the longest stuck", () => {
    const rows = [row({ companyCreatedAt: ago(30) }), row({ userId: U2, email: "b@orbit.test", companyId: CB, companyCreatedAt: ago(60) })];
    expect(pick(rows).map((p) => p.userId)).toEqual([U2, U1]);
    expect(pick(rows, [], { maxPerRun: 1 }).map((p) => p.userId)).toEqual([U2]);
  });

  it("a row without an email is skipped", () => {
    expect(pick([row({ email: "" })])).toEqual([]);
  });
});

describe("switches", () => {
  it("sends only when REMINDERS_ENABLED is exactly true", () => {
    expect(remindersEnabled({})).toBe(false);
    expect(remindersEnabled({ REMINDERS_ENABLED: "1" })).toBe(false);
    expect(remindersEnabled({ REMINDERS_ENABLED: "TRUE" })).toBe(false);
    expect(remindersEnabled({ REMINDERS_ENABLED: "true" })).toBe(true);
  });
  it("per-run cap: 50 by default, 1 to 200", () => {
    expect(maxPerRun({})).toBe(50);
    expect(maxPerRun({ REMINDERS_MAX_PER_RUN: "10" })).toBe(10);
    expect(maxPerRun({ REMINDERS_MAX_PER_RUN: "0" })).toBe(50);
    expect(maxPerRun({ REMINDERS_MAX_PER_RUN: "5000" })).toBe(50);
  });
});

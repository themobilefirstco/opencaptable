import { describe, expect, it } from "vitest";
import { REMINDER_KINDS } from "./select";
import { REMINDER_COPY, reminderActionUrl, renderReminder } from "./email";
import { companyNameForEmail, firstNameOf } from "./names";
import { SAMPLE_CSV } from "@/lib/import/sample";

const APP = "https://app.opencaptable.dev";
const UNSUB = `${APP}/unsubscribe?u=11111111-1111-4111-8111-111111111111&t=abcdefghijklmnopqrstuvwxyz012345`;

// Cap-table values of the fixtures (the sample file every test company can import): share counts,
// strikes, subscription prices. None may ever appear in a reminder.
const FIXTURE_VALUES = SAMPLE_CSV.split("\n")
  .slice(1)
  .filter(Boolean)
  .flatMap((line) => {
    const c = line.split(",");
    return [c[2], c[5], c[11]].filter((v) => v && /\d/.test(v));
  });
const FIXTURE_NAMES = SAMPLE_CSV.split("\n")
  .slice(1)
  .filter(Boolean)
  .map((l) => l.split(",")[1]);

const BANNED = [
  "Firstly", "Moreover", "Furthermore", "However", "Therefore", "Additionally", "Specifically", "Generally",
  "Consequently", "Importantly", "Similarly", "Nonetheless", "Indeed", "Thus", "Alternatively", "Notably",
  "Dive into", "Delve", "Enhance", "Enable", "Foster", "Game changer", "Ultimately", "In summary",
];

const render = (kind: (typeof REMINDER_KINDS)[number], replyTo: string | null = null) =>
  renderReminder({ kind, firstName: "Maya", companyName: "Nimbus", actionUrl: reminderActionUrl(APP, kind), unsubscribeUrl: UNSUB, replyTo });

const withoutUrls = (s: string) => s.replace(/https?:\/\/\S+/g, "");
const visibleText = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ");

describe("reminder emails", () => {
  it("fixtures hold real-looking values (the check below is not vacuous)", () => {
    expect(FIXTURE_VALUES.length).toBeGreaterThan(8);
  });

  for (const kind of REMINDER_KINDS) {
    describe(kind, () => {
      const e = render(kind);
      it("never carries a cap-table value, a holder name or any figure", () => {
        for (const v of FIXTURE_VALUES) {
          expect(e.html).not.toContain(v);
          expect(e.text).not.toContain(v);
          expect(e.subject).not.toContain(v);
        }
        for (const n of FIXTURE_NAMES) expect(e.html + e.text).not.toContain(n);
        // No digit at all in what a person reads (URLs aside).
        expect(withoutUrls(e.text)).not.toMatch(/\d/);
        expect(withoutUrls(visibleText(e.html))).not.toMatch(/\d/);
        expect(e.subject + e.preheader).not.toMatch(/\d/);
      });
      it("follows the copy rules: no dashes as punctuation, no banned words, the right credit", () => {
        const all = [e.subject, e.preheader, e.text, visibleText(e.html)].join("\n");
        expect(all).not.toMatch(/[–—]/);
        expect(all).not.toMatch(/ - | -- /);
        for (const w of BANNED) expect(all.toLowerCase()).not.toMatch(new RegExp(`\\b${w.toLowerCase()}\\b`));
        expect(e.text).toContain("Built by Jeremy Goillot");
        expect(e.html).toContain("Built by Jeremy Goillot");
        expect(all).not.toMatch(/mobile first/i);
        expect(all).not.toMatch(/\bhalo\b/i);
      });
      it("has one button to the exact next step, behind /login?next= (never a token)", () => {
        const url = reminderActionUrl(APP, kind);
        expect(url.startsWith(`${APP}/login?next=`)).toBe(true);
        expect(e.text).toContain(url);
        expect(e.html).toContain(url.replace(/&/g, "&amp;"));
        expect(e.html).toContain(REMINDER_COPY[kind].button);
        expect(e.html + e.text).not.toMatch(/token_hash|access_token|type=magiclink/);
      });
      it("has the unsubscribe link and greets by first name", () => {
        expect(e.text).toContain(UNSUB);
        expect(e.html).toContain(UNSUB.replace(/&/g, "&amp;"));
        expect(e.text.startsWith("Hi Maya,")).toBe(true);
        expect(e.subject).toContain("Nimbus");
      });
      it("adds the reply line only when REMINDER_REPLY_TO is set", () => {
        expect(e.text).not.toMatch(/reply to this email/i);
        expect(render(kind, "hello@opencaptable.dev").text).toMatch(/Reply to this email/);
      });
    });
  }

  it("escapes what it prints", () => {
    const e = renderReminder({ kind: "import", firstName: "<b>", companyName: `A&B "<script>"`, actionUrl: `${APP}/login?next=%2F`, unsubscribeUrl: UNSUB });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("A&amp;B &quot;&lt;script&gt;&quot;");
  });
});

describe("names in emails", () => {
  it("first name: first word, letters only, never a link or an email", () => {
    expect(firstNameOf("Maya Fontaine")).toBe("Maya");
    expect(firstNameOf("  Élodie-Anne  Martin")).toBe("Élodie-Anne");
    expect(firstNameOf("maya@nimbus.io")).toBeNull();
    expect(firstNameOf("visit evil.com now")).toBeNull();
    expect(firstNameOf("R2D2")).toBeNull();
    expect(firstNameOf(null)).toBeNull();
    expect(firstNameOf("")).toBeNull();
  });
  it("company name: kept unless it reads as a link", () => {
    expect(companyNameForEmail("Nimbus")).toBe("Nimbus");
    expect(companyNameForEmail("nimbus.io")).toBe("your company");
    expect(companyNameForEmail("https://x.y")).toBe("your company");
    expect(companyNameForEmail("")).toBe("your company");
  });
});

#!/usr/bin/env node
// Render the four setup reminder emails (lib/reminders/email.ts) to HTML and text files with
// fictional data, to look at them in a browser. Sends nothing, reads no database.
//
//   node bin/preview-reminders.mjs [out-dir]        (default: ./reminder-previews)
//   REMINDER_REPLY_TO=hello@example.com node bin/preview-reminders.mjs   adds the "reply" line
//
// Needs Node 22.18+ (runs the TypeScript module directly, types stripped).
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderReminder, reminderActionUrl } from "../lib/reminders/email.ts";

const out = resolve(process.argv[2] ?? "reminder-previews");
mkdirSync(out, { recursive: true });
const appUrl = "https://app.opencaptable.dev";
const fake = { firstName: "Maya", companyName: "Nimbus", userId: "00000000-0000-4000-8000-000000000000" };
const index = [];
for (const kind of ["import", "secure", "apply", "invite"]) {
  const e = renderReminder({
    kind,
    firstName: fake.firstName,
    companyName: fake.companyName,
    actionUrl: reminderActionUrl(appUrl, kind),
    unsubscribeUrl: `${appUrl}/unsubscribe?u=${fake.userId}&t=preview-token-not-valid`,
    replyTo: process.env.REMINDER_REPLY_TO?.trim() || null,
  });
  writeFileSync(join(out, `${kind}.html`), e.html);
  writeFileSync(join(out, `${kind}.txt`), `Subject: ${e.subject}\nPreheader: ${e.preheader}\n\n${e.text}`);
  index.push(`<li><a href="${kind}.html">${kind}</a>: ${e.subject.replace(/</g, "&lt;")} (<a href="${kind}.txt">text</a>)</li>`);
}
writeFileSync(join(out, "index.html"), `<!DOCTYPE html><meta charset="utf-8"><title>Reminder previews</title><ul>${index.join("")}</ul>`);
console.log(`Wrote 4 emails to ${out} (open index.html)`);

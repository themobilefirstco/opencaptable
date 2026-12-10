// Setup reminder emails: one template, four variants (import, secure, apply, invite), HTML and plain
// text. Pure and dependency-free (bin/preview-reminders.mjs imports it directly), tested.
//
// What an email may say: the founder's first name, the company's short name and which step is next.
// Never a cap-table value, a holder, a count or a figure: the operator never reads the cap table and
// neither do these emails. Copy rules: short, direct, no dashes used as punctuation.
//
// Email-safe: tables and inline styles, Inter first then system and web-safe fonts, a bulletproof
// button (VML for Outlook), light by default with a prefers-color-scheme dark block for clients that
// honour it (Apple Mail, Outlook.com, some Gmail apps); the rest invert the light version cleanly.
import type { ReminderKind } from "./select";

export interface ReminderEmailInput {
  kind: ReminderKind;
  /** Already checked (no link, no email). Null: "Hi,". */
  firstName: string | null;
  /** Already checked. */
  companyName: string;
  /** Sign-in link to the next step: /login?next=... (never a magic-link token). */
  actionUrl: string;
  /** The confirm page behind the footer link. */
  unsubscribeUrl: string;
  /** REMINDER_REPLY_TO, when set: adds the "reply if you're stuck" line. */
  replyTo?: string | null;
}

export interface ReminderEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

/** Where each reminder's button goes (behind /login?next=). */
export const REMINDER_NEXT_PATH: Record<ReminderKind, string> = {
  import: "/onboarding/import",
  secure: "/mfa?next=%2Fadmin&from=onboarding",
  apply: "/admin?tab=changes",
  invite: "/admin?tab=people",
};

/** /login?next=<path>: the founder signs in (or is already signed in) and lands on the step. */
export function reminderActionUrl(appUrl: string, kind: ReminderKind): string {
  return `${appUrl.replace(/\/$/, "")}/login?next=${encodeURIComponent(REMINDER_NEXT_PATH[kind])}`;
}

interface Copy {
  subject: (c: string) => string;
  preheader: string;
  headline: (c: string) => string;
  lead: (c: string) => string;
  why: string;
  button: string;
}

export const REMINDER_COPY: Record<ReminderKind, Copy> = {
  import: {
    subject: (c) => `${c}'s cap table is one upload away`,
    preheader: "Drop in the spreadsheet you already keep. Nothing goes live until you check it.",
    headline: (c) => `${c}'s cap table is still empty`,
    lead: (c) => `You created ${c} on OpenCaptable. The cap table is the only thing missing.`,
    why: "Upload the spreadsheet you already keep and every row becomes a draft you check first. No file at hand? Try the sample data and see it work in a minute.",
    button: "Import your cap table",
  },
  secure: {
    subject: (c) => `Your ${c} drafts are waiting on one thing`,
    preheader: "Add a second factor and your drafts are ready to apply.",
    headline: () => "Your drafts are in. Lock the door.",
    lead: (c) => `Your ${c} cap table is drafted. It is waiting for a second factor on your account.`,
    why: "It takes a minute with Face ID, Touch ID or an authenticator app, and it keeps your cap table yours even if someone gets into your inbox. Drafts expire a week after the import.",
    button: "Secure your account",
  },
  apply: {
    subject: (c) => `${c}'s drafts are ready to apply`,
    preheader: "One review, one click, and the cap table is live.",
    headline: () => "One review away from live",
    lead: (c) => `Your account is secured and your ${c} drafts are waiting for you.`,
    why: "Check the totals and apply: until then your team sees nothing. Drafts expire a week after the import.",
    button: "Review and apply",
  },
  invite: {
    subject: (c) => `${c}'s cap table is live. Your team can't see it yet`,
    preheader: "Invite your team: each person sees only their own grant.",
    headline: () => "Your cap table is live. Now share it.",
    lead: (c) => `${c}'s cap table is live on OpenCaptable, and nobody on your team has been invited yet.`,
    why: "Invite them and each person sees their own grant, vesting and documents, and nothing else. That is one equity conversation you stop repeating.",
    button: "Invite your team",
  },
};

const STEPS = ["Company", "Import", "Secure", "Apply", "Invite"] as const;
/** Index in STEPS of the step this reminder is about. */
const CURRENT: Record<ReminderKind, number> = { import: 1, secure: 2, apply: 3, invite: 4 };

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'SF Mono', Menlo, Consolas, 'Courier New', monospace";
const C = {
  page: "#f3f7f6",
  card: "#ffffff",
  line: "#eaf1ee",
  ink: "#0d261e",
  muted: "#516862",
  faint: "#9aaba6",
  action: "#006647",
  accent: "#008f63",
  tint: "#f0faf6",
};

function stepStrip(kind: ReminderKind): string {
  const cur = CURRENT[kind];
  const cells = STEPS.map((label, i) => {
    const done = i < cur;
    const now = i === cur;
    const bar = done ? C.accent : now ? C.action : C.line;
    const color = now ? C.ink : done ? C.muted : C.faint;
    const mark = done ? "&#10003;&nbsp;" : now ? "&#9679;&nbsp;" : "";
    const cls = done ? "oc-done" : now ? "oc-now" : "oc-later";
    return `<td class="${cls}" width="20%" valign="top" style="padding:0 3px;">
          <div class="oc-bar" style="height:3px;line-height:3px;font-size:0;background:${bar};border-radius:2px;">&nbsp;</div>
          <div class="oc-step" style="padding-top:8px;font-family:${MONO};font-size:10px;letter-spacing:0.08em;text-transform:uppercase;color:${color};${now ? "font-weight:700;" : ""}white-space:nowrap;">${mark}${label}</div>
        </td>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>${cells}</tr></table>`;
}

function button(url: string, label: string): string {
  const u = escapeHtml(url);
  const l = escapeHtml(label);
  return `<!--[if mso]>
<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${u}" style="height:44px;v-text-anchor:middle;width:240px;" arcsize="23%" stroke="f" fillcolor="${C.action}">
<w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${l}</center>
</v:roundrect>
<![endif]--><!--[if !mso]><!-->
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td class="oc-btn" bgcolor="${C.action}" style="border-radius:10px;background:${C.action};">
<a class="oc-btn-a" href="${u}" target="_blank" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:15px;font-weight:600;line-height:18px;color:#ffffff;text-decoration:none;border-radius:10px;">${l}&nbsp;&rarr;</a>
</td></tr></table>
<!--<![endif]-->`;
}

export function renderReminder(input: ReminderEmailInput): ReminderEmail {
  const copy = REMINDER_COPY[input.kind];
  const company = input.companyName.trim() || "your company";
  const subject = copy.subject(company);
  const greeting = input.firstName ? `Hi ${input.firstName},` : "Hi,";
  const reply = input.replyTo ? "Stuck on something? Reply to this email and a human reads it." : null;
  const footer = `You get this because you started setting up ${company} on OpenCaptable. We send three reminders at most.`;
  const e = escapeHtml;

  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${e(subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  body { margin:0; padding:0; -webkit-text-size-adjust:100%; }
  a { color:${C.accent}; }
  @media (max-width:600px) {
    .oc-pad { padding-left:24px !important; padding-right:24px !important; }
    .oc-h1 { font-size:22px !important; line-height:28px !important; }
    .oc-step { font-size:9px !important; letter-spacing:0.04em !important; }
  }
  @media (prefers-color-scheme: dark) {
    .oc-page, body { background:#0d0f0e !important; }
    .oc-card { background:#161a18 !important; border-color:#262c29 !important; }
    .oc-ink { color:#eaefed !important; }
    .oc-muted, .oc-done .oc-step { color:#adb2b0 !important; }
    .oc-later .oc-step { color:#5f6663 !important; }
    .oc-now .oc-step { color:#eaefed !important; }
    .oc-later .oc-bar { background:#262c29 !important; }
    .oc-reply { background:#18261f !important; color:#eaefed !important; }
    .oc-btn { background:#188e64 !important; }
    .oc-link { color:#62ae8d !important; }
  }
  [data-ogsc] .oc-ink { color:#eaefed !important; }
  [data-ogsc] .oc-muted { color:#adb2b0 !important; }
  [data-ogsb] .oc-card { background:#161a18 !important; }
  [data-ogsb] .oc-reply { background:#18261f !important; }
</style>
</head>
<body class="oc-page" style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${C.page};opacity:0;">${e(copy.preheader)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>
<table role="presentation" class="oc-page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page};">
<tr><td align="center" style="padding:32px 12px;">
  <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">
    <tr>
      <td style="padding:0 4px 12px 4px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td class="oc-ink" style="font-family:${FONT};font-size:13px;font-weight:700;letter-spacing:-0.01em;color:${C.ink};">OpenCaptable</td>
          <td class="oc-muted" align="right" style="font-family:${MONO};font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:${C.muted};">Setup register &middot; ${e(company)}</td>
        </tr></table>
      </td>
    </tr>
    <tr>
      <td class="oc-card" bgcolor="${C.card}" style="background:${C.card};border:1px solid ${C.line};border-radius:16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr><td class="oc-pad" style="padding:24px 32px 0 32px;">${stepStrip(input.kind)}</td></tr>
          <tr><td class="oc-pad" style="padding:28px 32px 8px 32px;">
            <h1 class="oc-h1 oc-ink" style="margin:0 0 18px 0;font-family:${FONT};font-size:24px;line-height:30px;font-weight:600;letter-spacing:-0.02em;color:${C.ink};">${e(copy.headline(company))}</h1>
            <p class="oc-ink" style="margin:0 0 12px 0;font-family:${FONT};font-size:15px;line-height:24px;color:${C.ink};">${e(greeting)}</p>
            <p class="oc-ink" style="margin:0 0 12px 0;font-family:${FONT};font-size:15px;line-height:24px;color:${C.ink};">${e(copy.lead(company))}</p>
            <p class="oc-muted" style="margin:0 0 24px 0;font-family:${FONT};font-size:15px;line-height:24px;color:${C.muted};">${e(copy.why)}</p>
            ${button(input.actionUrl, copy.button)}
            <p class="oc-muted" style="margin:16px 0 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted};">You sign in with your usual email link, then land right on this step.</p>
          </td></tr>
          ${
            reply
              ? `<tr><td class="oc-pad" style="padding:8px 32px 0 32px;"><p class="oc-ink oc-reply" style="margin:0;padding:12px 14px;border-left:3px solid ${C.accent};background:${C.tint};font-family:${FONT};font-size:14px;line-height:20px;color:${C.ink};border-radius:0 8px 8px 0;">${e(reply)}</p></td></tr>`
              : ""
          }
          <tr><td style="padding:0 0 28px 0;font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 8px 0 8px;">
        <p class="oc-muted" style="margin:0 0 8px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted};">${e(footer)} <a class="oc-link" href="${e(input.unsubscribeUrl)}" style="color:${C.muted};text-decoration:underline;">Unsubscribe from reminders</a>.</p>
        <p class="oc-muted" style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted};">Built by Jeremy Goillot &middot; <a class="oc-link" href="https://opencaptable.dev" style="color:${C.muted};text-decoration:underline;">opencaptable.dev</a></p>
      </td>
    </tr>
  </table>
  <!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;

  const text = [
    greeting,
    "",
    copy.lead(company),
    "",
    copy.why,
    "",
    `${copy.button}: ${input.actionUrl}`,
    "You sign in with your usual email link, then land right on this step.",
    ...(reply ? ["", reply] : []),
    "",
    footer,
    `Unsubscribe from reminders: ${input.unsubscribeUrl}`,
    "Built by Jeremy Goillot. https://opencaptable.dev",
    "",
  ].join("\n");

  return { subject, preheader: copy.preheader, html, text };
}

import "server-only";
// The daily reminder run (GET /api/cron/reminders). Reads the step facts of every owner / admin of a
// company not set up yet (reminder_candidates(), no cap-table value), picks who to nudge
// (lib/reminders/select.ts), then either returns who WOULD be emailed (dry run: user ids and step only)
// or sends at most one email per founder through Resend and logs it in email_reminders.
// Global by design (it spans companies), so it uses the service-role client; it never reads company
// data beyond the facts listed in the migration (20261210120000_activation_reminders.sql).
// Logs counts and codes only.
import { createAdminClient } from "@/lib/supabase/admin";
import { appConfig } from "@/lib/app-config";
import { REMINDER_KINDS, maxPerRun, remindersEnabled, selectReminders, type CandidateRow, type ReminderKind, type SentReminder } from "./select";
import { reminderActionUrl, renderReminder } from "./email";
import { companyNameForEmail, firstNameOf } from "./names";
import { unsubscribeOneClickUrl, unsubscribePageUrl } from "./unsubscribe";
import { sendEmail } from "./send.server";
import { isDisposableEmail } from "@/lib/disposable-email.server";

export const REMINDER_FROM = "OpenCaptable <hello@mail.opencaptable.dev>";

export interface ReminderRunResult {
  mode: "dry_run" | "enabled";
  candidates: number;
  selected: number;
  /** Dry run only: who would be emailed, and about which step. */
  wouldEmail?: { userId: string; kind: ReminderKind }[];
  sent: number;
  failed: number;
  codes: Record<string, number>;
}

export async function runReminders(opts: { dryRun?: boolean; now?: Date } = {}): Promise<ReminderRunResult> {
  const now = opts.now ?? new Date();
  const dryRun = opts.dryRun || !remindersEnabled(process.env);
  const db = createAdminClient();

  const { data: rows, error } = await db.rpc("reminder_candidates");
  if (error) throw new Error(`reminder_candidates: ${error.code ?? "error"}`);
  // Temporary-inbox addresses (abuse) never get email, even if an old account slipped through.
  const candidates: CandidateRow[] = (rows ?? []).filter((r) => !isDisposableEmail(String(r.email ?? ""))).map((r) => ({
    userId: r.user_id,
    companyId: r.company_id,
    role: r.role,
    email: r.email,
    fullName: r.full_name,
    companyShortName: r.company_short_name,
    companyCreatedAt: r.company_created_at,
    mfaVerifiedAt: r.mfa_verified_at,
    realDrafts: r.real_drafts,
    firstDraftAt: r.first_draft_at,
    firstGrantAt: r.first_grant_at,
    invited: r.invited,
    optedOut: r.opted_out,
  }));

  const userIds = [...new Set(candidates.map((c) => c.userId))];
  const sent: SentReminder[] = [];
  for (let i = 0; i < userIds.length; i += 200) {
    const { data, error: e } = await db
      .from("email_reminders")
      .select("user_id, company_id, kind, sent_at")
      .in("user_id", userIds.slice(i, i + 200));
    if (e) throw new Error(`email_reminders: ${e.code ?? "error"}`);
    for (const s of data ?? [])
      if ((REMINDER_KINDS as readonly string[]).includes(s.kind)) sent.push({ userId: s.user_id, companyId: s.company_id, kind: s.kind, sentAt: s.sent_at });
  }

  const picks = selectReminders(candidates, sent, now, { maxPerRun: maxPerRun(process.env) });
  const result: ReminderRunResult = { mode: dryRun ? "dry_run" : "enabled", candidates: candidates.length, selected: picks.length, sent: 0, failed: 0, codes: {} };
  if (dryRun) {
    result.wouldEmail = picks.map((p) => ({ userId: p.userId, kind: p.kind }));
    return result;
  }

  const appUrl = appConfig().appUrl.replace(/\/$/, "");
  const replyTo = process.env.REMINDER_REPLY_TO?.trim() || null;
  const count = (code: string) => (result.codes[code] = (result.codes[code] ?? 0) + 1);

  for (const p of picks) {
    // Reserve first (a crash after sending must not send twice), release when the send fails.
    const { data: row, error: insErr } = await db
      .from("email_reminders")
      .insert({ user_id: p.userId, company_id: p.companyId, kind: p.kind, sent_at: now.toISOString() })
      .select("id")
      .single();
    if (insErr || !row) {
      result.failed += 1;
      count("log_failed");
      continue;
    }
    let mail;
    try {
      const email = renderReminder({
        kind: p.kind,
        firstName: firstNameOf(p.fullName),
        companyName: companyNameForEmail(p.companyShortName),
        actionUrl: reminderActionUrl(appUrl, p.kind),
        unsubscribeUrl: unsubscribePageUrl(appUrl, p.userId),
        replyTo,
      });
      const oneClick = unsubscribeOneClickUrl(appUrl, p.userId);
      mail = await sendEmail({
        from: REMINDER_FROM,
        to: p.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        replyTo,
        headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      });
    } catch {
      mail = { ok: false as const, code: "render_failed" };
    }
    if (mail.ok) {
      result.sent += 1;
      count("sent");
      if (mail.id) await db.from("email_reminders").update({ resend_id: mail.id }).eq("id", row.id);
    } else {
      result.failed += 1;
      count(mail.code);
      await db.from("email_reminders").delete().eq("id", row.id);
    }
  }
  return result;
}

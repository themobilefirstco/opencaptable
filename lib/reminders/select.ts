// Who gets a setup reminder today, and which one (pure, tested). The cron (lib/reminders/run.server.ts)
// feeds it the rows of reminder_candidates(): owners / admins (active members) of companies not set up
// yet, with step facts only. No cap-table value ever reaches this file.
//
// Rules:
//   - one step per (founder, company), from real state:
//       import  company created, nothing imported (no real draft waiting, no grant)       >= 24h since the company was created
//       secure  real drafts waiting, this founder has no verified second factor            >= 24h since the first draft
//       apply   real drafts waiting, second factor on, nothing applied                    >= 24h since drafts and factor
//       invite  grants applied, nobody invited                                             >= 72h since the first grant
//   - at most 3 reminders per founder in total, at least 3 days apart, at most 2 for the same step;
//   - never a step the founder already passed (a step earlier than one already emailed for that company);
//   - never after an opt-out; never for a company that is set up (those rows are not candidates);
//   - one email per founder per run, even with several companies (the one stuck the longest);
//   - at most `maxPerRun` emails per run, the longest stuck first.

export const REMINDER_KINDS = ["import", "secure", "apply", "invite"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const REMINDER_RULES = {
  maxTotal: 3,
  minGapMs: 3 * 24 * 3600 * 1000,
  maxPerKind: 2,
  stuckMs: { import: 24 * 3600 * 1000, secure: 24 * 3600 * 1000, apply: 24 * 3600 * 1000, invite: 72 * 3600 * 1000 } as Record<ReminderKind, number>,
  maxPerRun: 50,
} as const;

export interface CandidateRow {
  userId: string;
  companyId: string;
  role: string;
  email: string;
  fullName: string | null;
  companyShortName: string;
  companyCreatedAt: string;
  mfaVerifiedAt: string | null;
  realDrafts: number;
  firstDraftAt: string | null;
  firstGrantAt: string | null;
  invited: boolean;
  optedOut: boolean;
}

export interface SentReminder {
  userId: string;
  companyId: string | null;
  kind: ReminderKind;
  sentAt: string;
}

export interface SelectedReminder {
  userId: string;
  companyId: string;
  kind: ReminderKind;
  email: string;
  fullName: string | null;
  companyShortName: string;
  /** When the founder reached this step (the reminder fires `stuckMs` later). */
  since: string;
}

const t = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
const rank = (k: ReminderKind) => REMINDER_KINDS.indexOf(k);

/** The step this founder is stuck at in this company, and since when. Null: nothing to remind. */
export function stepFor(r: CandidateRow): { kind: ReminderKind; since: number } | null {
  const hasGrants = Number.isFinite(t(r.firstGrantAt));
  const hasDrafts = r.realDrafts > 0 && Number.isFinite(t(r.firstDraftAt));
  const mfa = Number.isFinite(t(r.mfaVerifiedAt));
  if (hasGrants) {
    if (r.invited) return null;
    // Inviting needs the second factor: an admin without one is not the one to nudge.
    if (!mfa) return null;
    return { kind: "invite", since: t(r.firstGrantAt) };
  }
  if (!hasDrafts) return { kind: "import", since: t(r.companyCreatedAt) };
  if (!mfa) return { kind: "secure", since: t(r.firstDraftAt) };
  return { kind: "apply", since: Math.max(t(r.firstDraftAt), t(r.mfaVerifiedAt)) };
}

export function selectReminders(
  rows: readonly CandidateRow[],
  sent: readonly SentReminder[],
  now: Date,
  opts: { maxPerRun?: number } = {}
): SelectedReminder[] {
  const nowMs = now.getTime();
  const sentBy = new Map<string, SentReminder[]>();
  for (const s of sent) sentBy.set(s.userId, [...(sentBy.get(s.userId) ?? []), s]);

  const best = new Map<string, SelectedReminder & { sinceMs: number }>();
  for (const r of rows) {
    // Owners and admins only: holders and invitees are never emailed, whatever the query returned.
    if (r.role !== "owner" && r.role !== "admin") continue;
    if (r.optedOut || !r.email) continue;
    const history = sentBy.get(r.userId) ?? [];
    if (history.length >= REMINDER_RULES.maxTotal) continue;
    const last = Math.max(-Infinity, ...history.map((h) => t(h.sentAt)).filter(Number.isFinite));
    if (nowMs - last < REMINDER_RULES.minGapMs) continue;

    const step = stepFor(r);
    if (!step || !Number.isFinite(step.since)) continue;
    if (nowMs - step.since < REMINDER_RULES.stuckMs[step.kind]) continue;
    const forCompany = history.filter((h) => h.companyId === r.companyId);
    // Never a step already passed: a later step was emailed for this company.
    if (forCompany.some((h) => rank(h.kind) > rank(step.kind))) continue;
    if (forCompany.filter((h) => h.kind === step.kind).length >= REMINDER_RULES.maxPerKind) continue;

    const pick = { userId: r.userId, companyId: r.companyId, kind: step.kind, email: r.email, fullName: r.fullName, companyShortName: r.companyShortName, since: new Date(step.since).toISOString(), sinceMs: step.since };
    const prev = best.get(r.userId);
    // One per founder per run: the company stuck the longest (then the lowest id, for a stable choice).
    if (!prev || pick.sinceMs < prev.sinceMs || (pick.sinceMs === prev.sinceMs && pick.companyId < prev.companyId)) best.set(r.userId, pick);
  }
  const max = Math.max(0, opts.maxPerRun ?? REMINDER_RULES.maxPerRun);
  return [...best.values()]
    .sort((a, b) => a.sinceMs - b.sinceMs || a.userId.localeCompare(b.userId))
    .slice(0, max)
    .map(({ sinceMs: _s, ...rest }) => (void _s, rest));
}

/** Dry run unless REMINDERS_ENABLED is exactly "true". */
export function remindersEnabled(env: Record<string, string | undefined>): boolean {
  return env.REMINDERS_ENABLED?.trim() === "true";
}

/** Per-run cap from REMINDERS_MAX_PER_RUN (1 to 200), default 50. */
export function maxPerRun(env: Record<string, string | undefined>): number {
  const n = Number(env.REMINDERS_MAX_PER_RUN);
  return Number.isInteger(n) && n >= 1 && n <= 200 ? n : REMINDER_RULES.maxPerRun;
}

// Activation (local stack only): the setup checklist, the sample data path, and the reminder cron in
// dry run and enabled mode (emails land in the local Mailpit), plus the signed unsubscribe end to end.
//
// Needs, in the shell that runs the suite: DB_URL (the local stack's Postgres, from env.txt) and
// CRON_SECRET (the app's). The enabled-mode tests also need the app started with
// REMINDERS_ENABLED=true and MAILPIT_API_URL=<the stack's Mailpit>, and OCT_TEST_REMINDERS=1 here.
// Stuck time is simulated by moving this run's own rows back in time; nothing else is touched.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { APP_URL, serviceClient } from "./helpers";
import { Jar, call, enrollTotp, signInByEmail } from "./flow";
import { SAMPLE_CSV } from "@/lib/import/sample";

const RUN = randomBytes(3).toString("hex");
const DOMAIN = "acttest.test";
const MAILPIT = process.env.OCT_TEST_MAIL_URL?.trim() || process.env.MAILPIT_URL?.trim() || "http://127.0.0.1:56324";
const DB_URL = process.env.DB_URL?.trim() || "postgresql://postgres:postgres@127.0.0.1:56322/postgres";
const CRON = process.env.CRON_SECRET?.trim() ?? "";
const ENABLED = process.env.OCT_TEST_REMINDERS === "1";
if (!["127.0.0.1", "localhost"].includes(new URL(DB_URL).hostname)) throw new Error("activation tests only run against a local database");

const email = (who: string) => `act-${who}-${RUN}@${DOMAIN}`;
// Real (non-sample) file: its figures must never show up in a reminder.
const REAL_SHARES = ["7341", "2917"];
const CSV = (tag: string) =>
  [
    "Name,Email,Number of BSPCE,Grant date,Strike price,Plan",
    `Ana Ferreira,ana+${tag}@${DOMAIN},${REAL_SHARES[0]},2025-03-01,0.73,BSPCE 2025`,
    `Bruno Lenoir,bruno+${tag}@${DOMAIN},${REAL_SHARES[1]},2025-04-01,0.73,BSPCE 2025`,
  ].join("\n");

const db = new pg.Client({ connectionString: DB_URL });
type Founder = { jar: Jar; userId: string; companyId: string; email: string };
const F: Record<string, Founder> = {};

async function upload(jar: Jar, text: string, name: string) {
  const form = new FormData();
  form.append("file", new Blob([text], { type: "text/csv" }), name);
  return call(jar, "/api/onboarding/upload", { method: "POST", body: form });
}

async function importCsv(jar: Jar, text: string, name: string) {
  const up = await upload(jar, text, name);
  expect(up.status).toBe(200);
  const u = await up.json();
  const body = { staging: u.staging, fileName: u.fileName, mapping: u.sheets[0].guess, defaultType: "BSPCE", vestingTemplate: "standard_4y_1y_cliff" };
  const r = await call(jar, "/api/onboarding/import", { method: "POST", body: JSON.stringify({ action: "draft", ...body }) });
  expect(r.status).toBe(200);
  return { upload: u, draft: await r.json() };
}

async function founder(who: string, company: string): Promise<Founder> {
  const { jar } = await signInByEmail(email(who), "/onboarding");
  const r = await call(jar, "/api/companies", { method: "POST", body: JSON.stringify({ name: `${company} ${RUN}`, shortName: company, country: "FR", currency: "EUR" }) });
  expect(r.status).toBe(200);
  const companyId = (await r.json()).company.id as string;
  const { rows } = await db.query("select id from auth.users where email = $1", [email(who)]);
  return { jar, userId: rows[0].id, companyId, email: email(who) };
}

const cron = (query = "") => fetch(`${APP_URL}/api/cron/reminders${query}`, { headers: { authorization: `Bearer ${CRON}` } });

/** Reminder emails (from our sender) Mailpit holds for an address. */
async function remindersTo(addr: string): Promise<{ ID: string; Subject: string }[]> {
  const q = encodeURIComponent(`to:${addr} from:hello@mail.opencaptable.dev`);
  const d = (await (await fetch(`${MAILPIT}/api/v1/search?query=${q}`)).json()) as { messages?: { ID: string; Subject: string }[] };
  return d.messages ?? [];
}

beforeAll(async () => {
  await db.connect();
});
afterAll(async () => {
  await db.end();
});

describe("Setup checklist and sample data", () => {
  it("a new owner sees the checklist on /onboarding and /dashboard, import next", async () => {
    F.a = await founder("a", "Actaa");
    const page = await (await call(F.a.jar, "/onboarding")).text();
    expect(page).toContain('data-testid="setup-checklist"');
    expect(page).toContain("Finish setting up Actaa");
    expect(page).toMatch(/data-step="import" data-status="next"/);
    expect(page).toMatch(/data-step="secure" data-status="locked"/);
    expect(page).toContain("Try with sample data");
    // The dashboard renders on the client: the checklist travels in the server payload.
    const dash = await (await call(F.a.jar, "/dashboard")).text();
    expect(dash).toContain("SetupChecklistCard");
    expect(dash).toMatch(/\\"id\\":\\"import\\",\\"status\\":\\"next\\"/);
  });

  it("the template is public, has every column, and is the sample", async () => {
    const r = await fetch(`${APP_URL}/api/onboarding/template`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(await r.text()).toBe(SAMPLE_CSV);
  });

  it("the sample imports as SAMPLE drafts that never count as an import, and are discarded in one click", async () => {
    const { upload: u, draft } = await importCsv(F.a.jar, SAMPLE_CSV, "opencaptable-sample.csv");
    expect(u.sample).toBe(true);
    expect(draft.sample).toBe(true);
    expect(draft.drafted).toHaveLength(6);
    const { rows } = await db.query("select proposed_via, status, document_id from public.pending_changes where company_id = $1", [F.a.companyId]);
    expect(rows).toHaveLength(6);
    for (const r of rows) expect(r).toEqual({ proposed_via: "onboarding:sample", status: "pending", document_id: null });
    // No document stored for the sample.
    const docs = await db.query("select count(*)::int n from public.documents where company_id = $1", [F.a.companyId]);
    expect(docs.rows[0].n).toBe(0);
    const page = await (await call(F.a.jar, "/onboarding")).text();
    expect(page).toMatch(/data-step="import" data-status="next"/);
    expect(page).toContain("sample draft");

    const d = await call(F.a.jar, "/api/onboarding/sample", { method: "POST", body: JSON.stringify({ action: "discard" }) });
    expect(d.status).toBe(200);
    expect((await d.json()).discarded).toBe(6);
    const after = await db.query("select status from public.pending_changes where company_id = $1 and status = 'pending'", [F.a.companyId]);
    expect(after.rows).toHaveLength(0);
  });

  it("a real file moves the checklist on: secure is next", async () => {
    const { upload: u, draft } = await importCsv(F.a.jar, CSV(`a${RUN}`), "team.csv");
    expect(u.sample).toBe(false);
    expect(draft.sample).toBe(false);
    expect(draft.drafted).toHaveLength(2);
    const page = await (await call(F.a.jar, "/onboarding")).text();
    expect(page).toMatch(/data-step="import" data-status="done"/);
    expect(page).toMatch(/data-step="secure" data-status="next"/);
    expect(page).toContain("Step 3 of 5: secure your account");
  });

  it("a sample draft is refused at apply, even at aal2, and only sample drafts are discarded", async () => {
    F.c = await founder("c", "Actcc");
    await importCsv(F.c.jar, CSV(`c${RUN}`), "team.csv");
    const s = await importCsv(F.c.jar, SAMPLE_CSV, "opencaptable-sample.csv");
    const aal2 = await enrollTotp(F.c.jar, `c${RUN}`);
    F.c.jar = aal2;
    const r = await call(aal2, "/api/admin/changes", { method: "POST", body: JSON.stringify({ action: "apply_batch", batchId: s.draft.batchId }) });
    expect(r.status).toBe(200);
    expect((await r.json()).applied).toBe(0);
    const pending = await db.query("select count(*)::int n from public.pending_changes where company_id = $1 and proposed_via = 'onboarding:sample' and status = 'pending'", [F.c.companyId]);
    expect(pending.rows[0].n).toBe(6);
    const grants = await db.query("select count(*)::int n from public.allocations where company_id = $1", [F.c.companyId]);
    expect(grants.rows[0].n).toBe(0);
    const d = await call(aal2, "/api/onboarding/sample", { method: "POST", body: JSON.stringify({ action: "discard" }) });
    expect((await d.json()).discarded).toBe(6);
    const real = await db.query("select count(*)::int n from public.pending_changes where company_id = $1 and status = 'pending'", [F.c.companyId]);
    expect(real.rows[0].n).toBe(2);
    const page = await (await call(aal2, "/onboarding")).text();
    expect(page).toMatch(/data-step="apply" data-status="next"/);
  });

  it("another company cannot discard someone else's sample", async () => {
    await importCsv(F.a.jar, SAMPLE_CSV, "opencaptable-sample.csv");
    const other = await founder("x", "Actxx");
    const d = await call(other.jar, "/api/onboarding/sample", { method: "POST", body: JSON.stringify({ action: "discard" }) });
    expect((await d.json()).discarded).toBe(0);
    const still = await db.query("select count(*)::int n from public.pending_changes where company_id = $1 and proposed_via = 'onboarding:sample' and status = 'pending'", [F.a.companyId]);
    expect(still.rows[0].n).toBe(6);
    await call(F.a.jar, "/api/onboarding/sample", { method: "POST", body: JSON.stringify({ action: "discard" }) });
  });
});

describe("Reminder cron", () => {
  const holderEmails = [`ana+d${RUN}@${DOMAIN}`, `bruno+d${RUN}@${DOMAIN}`];

  it("set up the four stuck states, a multi-company founder and an opted-out founder", async () => {
    // a: drafts, no factor (secure). c: factor + drafts (apply).
    // b: two companies, nothing imported (import), one email only.
    F.b = await founder("b", "Actbb");
    const second = await call(F.b.jar, "/api/companies", { method: "POST", body: JSON.stringify({ name: `Actbb Two ${RUN}`, shortName: "Actbb2", country: "FR", currency: "EUR" }) });
    expect(second.status).toBe(200);
    // d: grants applied, nobody invited (invite).
    F.d = await founder("d", "Actdd");
    const imp = await importCsv(F.d.jar, CSV(`d${RUN}`), "team.csv");
    const aal2 = await enrollTotp(F.d.jar, `d${RUN}`);
    F.d.jar = aal2;
    const ap = await call(aal2, "/api/admin/changes", { method: "POST", body: JSON.stringify({ action: "apply_batch", batchId: imp.draft.batchId }) });
    expect((await ap.json()).applied).toBe(2);
    // f: stuck at import but opted out.
    F.f = await founder("f", "Actff");
    await serviceClient().from("email_preferences").upsert({ user_id: F.f.userId, reminders_opt_out: true });

    // Move this run's own rows back in time.
    const ids = Object.values(F).map((f) => f.userId);
    await db.query(
      "update public.companies set created_at = now() - interval '5 days' where id in (select company_id from public.company_members where user_id = any($1::uuid[]) and role = 'owner')",
      [ids]
    );
    await db.query("update public.pending_changes set created_at = now() - interval '2 days' where company_id in (select company_id from public.company_members where user_id = any($1::uuid[]))", [ids]);
    await db.query("update public.allocations set created_at = now() - interval '4 days' where company_id = $1", [F.d.companyId]);
    await db.query("update auth.mfa_factors set created_at = now() - interval '2 days', updated_at = now() - interval '2 days' where user_id = any($1::uuid[])", [ids]);
  });

  it("refuses a call without the cron secret", async () => {
    expect((await fetch(`${APP_URL}/api/cron/reminders`)).status).toBe(401);
    expect((await fetch(`${APP_URL}/api/cron/reminders`, { headers: { authorization: "Bearer nope" } })).status).toBe(401);
  });

  it("dry run: returns who would be emailed (ids and step only), sends nothing", async () => {
    const r = await cron("?dryRun=1");
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.mode).toBe("dry_run");
    expect(d.sent).toBe(0);
    const mine = Object.fromEntries((d.wouldEmail as { userId: string; kind: string }[]).map((w) => [w.userId, w.kind]));
    expect(mine[F.a.userId]).toBe("secure");
    expect(mine[F.b.userId]).toBe("import");
    expect(mine[F.c.userId]).toBe("apply");
    expect(mine[F.d.userId]).toBe("invite");
    expect(mine[F.f.userId]).toBeUndefined();
    // One entry per founder, even with two companies; entries carry nothing but an id and a step.
    expect((d.wouldEmail as { userId: string }[]).filter((w) => w.userId === F.b.userId)).toHaveLength(1);
    for (const w of d.wouldEmail) expect(Object.keys(w).sort()).toEqual(["kind", "userId"]);
    // The imported holders are never candidates.
    const holders = await db.query("select id from auth.users where email = any($1)", [holderEmails]);
    for (const h of holders.rows) expect(mine[h.id]).toBeUndefined();
    for (const f of Object.values(F)) expect(await remindersTo(f.email)).toHaveLength(0);
    const logged = await db.query("select count(*)::int n from public.email_reminders where user_id = any($1::uuid[])", [Object.values(F).map((f) => f.userId)]);
    expect(logged.rows[0].n).toBe(0);
  });

  it.runIf(ENABLED)("enabled: one email per founder, the right step, unsubscribe headers, no figure", async () => {
    const r = await cron();
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.mode).toBe("enabled");
    expect(d.wouldEmail).toBeUndefined();
    const expected: Record<string, RegExp> = {
      a: /^Your Actaa drafts are waiting on one thing$/,
      b: /^Actbb2?'s cap table is one upload away$/,
      c: /^Actcc's drafts are ready to apply$/,
      d: /^Actdd's cap table is live\. Your team can't see it yet$/,
    };
    for (const [who, subject] of Object.entries(expected)) {
      const msgs = await remindersTo(F[who].email);
      expect(msgs, who).toHaveLength(1);
      expect(msgs[0].Subject, who).toMatch(subject);
      const full = (await (await fetch(`${MAILPIT}/api/v1/message/${msgs[0].ID}`)).json()) as { HTML: string; Text: string; From: { Address: string; Name: string } };
      expect(full.From).toMatchObject({ Address: "hello@mail.opencaptable.dev", Name: "OpenCaptable" });
      for (const v of [...REAL_SHARES, "0.73", "Ana Ferreira", "Bruno Lenoir"]) {
        expect(full.HTML).not.toContain(v);
        expect(full.Text).not.toContain(v);
      }
      expect(full.Text).toContain(`${APP_URL}/login?next=`);
      expect(full.Text).toContain("Built by Jeremy Goillot");
      const headers = (await (await fetch(`${MAILPIT}/api/v1/message/${msgs[0].ID}/headers`)).json()) as Record<string, string[]>;
      expect(headers["List-Unsubscribe"]?.[0]).toMatch(new RegExp(`^<${APP_URL}/api/email/unsubscribe\\?u=${F[who].userId}&t=[A-Za-z0-9_-]{32}>$`));
      expect(headers["List-Unsubscribe-Post"]?.[0]).toBe("List-Unsubscribe=One-Click");
    }
    expect(await remindersTo(F.f.email)).toHaveLength(0);
    for (const h of holderEmails) expect(await remindersTo(h)).toHaveLength(0);
    const logged = await db.query("select user_id, kind, resend_id from public.email_reminders where user_id = any($1::uuid[])", [Object.values(F).map((f) => f.userId)]);
    expect(logged.rows).toHaveLength(4);
    for (const row of logged.rows) expect(row.resend_id).toMatch(/^mailpit:/);

    // Run again the same day: spacing holds, nothing new.
    const again = await (await cron()).json();
    expect(again.mode).toBe("enabled");
    for (const who of ["a", "b", "c", "d"]) expect(await remindersTo(F[who].email), who).toHaveLength(1);
  });

  it.runIf(ENABLED)("unsubscribe end to end: page, one-click, then never again; a tampered link is refused", async () => {
    const msg = (await remindersTo(F.a.email))[0];
    const full = (await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json()) as { HTML: string };
    const pageUrl = /href="([^"]*\/unsubscribe\?[^"]+)"/.exec(full.HTML)![1].replace(/&amp;/g, "&");
    const page = new URL(pageUrl);
    // Opening the page changes nothing.
    const view = await fetch(pageUrl);
    expect(view.status).toBe(200);
    expect(await view.text()).toContain("Stop setup reminders?");
    let pref = await db.query("select reminders_opt_out from public.email_preferences where user_id = $1", [F.a.userId]);
    expect(pref.rows).toHaveLength(0);
    // Tampered.
    const bad = await fetch(`${APP_URL}/api/email/unsubscribe?u=${F.b.userId}&t=${page.searchParams.get("t")}`, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(bad.status).toBe(400);
    // The confirm button (form post from the page).
    const form = new URLSearchParams({ from: "page", u: page.searchParams.get("u")!, t: page.searchParams.get("t")! });
    const post = await fetch(`${APP_URL}/api/email/unsubscribe`, { method: "POST", body: form, headers: { "content-type": "application/x-www-form-urlencoded", origin: APP_URL }, redirect: "manual" });
    expect(post.status).toBe(303);
    const done = await fetch(new URL(post.headers.get("location")!, APP_URL));
    expect(await done.text()).toContain("You are unsubscribed");
    pref = await db.query("select reminders_opt_out from public.email_preferences where user_id = $1", [F.a.userId]);
    expect(pref.rows[0].reminders_opt_out).toBe(true);

    // One-click (RFC 8058) for b, the way a mail provider posts it: no Origin, no cookie.
    const bMsg = (await remindersTo(F.b.email))[0];
    const bHeaders = (await (await fetch(`${MAILPIT}/api/v1/message/${bMsg.ID}/headers`)).json()) as Record<string, string[]>;
    const oneClick = bHeaders["List-Unsubscribe"][0].slice(1, -1);
    const oc = await fetch(oneClick, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(oc.status).toBe(200);
    pref = await db.query("select reminders_opt_out from public.email_preferences where user_id = $1", [F.b.userId]);
    expect(pref.rows[0].reminders_opt_out).toBe(true);

    // Four days later: a and b opted out, c and d get their second reminder.
    await db.query("update public.email_reminders set sent_at = sent_at - interval '4 days' where user_id = any($1::uuid[])", [Object.values(F).map((f) => f.userId)]);
    const d = await (await cron("?dryRun=1")).json();
    const mine = Object.fromEntries((d.wouldEmail as { userId: string; kind: string }[]).map((w) => [w.userId, w.kind]));
    expect(mine[F.a.userId]).toBeUndefined();
    expect(mine[F.b.userId]).toBeUndefined();
    expect(mine[F.c.userId]).toBe("apply");
    expect(mine[F.d.userId]).toBe("invite");
  });

  it("once set up, a company is never a candidate again", async () => {
    // d invites someone: the invite step is done, the company is marked set up by the checklist.
    await db.query("insert into public.invite_emails (company_id, recipient_domain, status) values ($1, $2, 'sent')", [F.d.companyId, DOMAIN]);
    const page = await (await call(F.d.jar, "/dashboard")).text();
    expect(page).toContain("SetupChecklistCard");
    expect(page).toMatch(/\\"complete\\":true/);
    const { rows } = await db.query("select setup_completed_at from public.companies where id = $1", [F.d.companyId]);
    expect(rows[0].setup_completed_at).not.toBeNull();
    const d = await (await cron("?dryRun=1")).json();
    expect((d.wouldEmail as { userId: string }[]).some((w) => w.userId === F.d.userId)).toBe(false);
  });
});

// Daily setup reminders (vercel.json cron). Needs CRON_SECRET (Vercel Cron sends it as a bearer token).
// Hosted mode only. Sends only when REMINDERS_ENABLED is exactly "true"; otherwise, or with ?dryRun=1,
// it sends nothing and returns who WOULD be emailed (login ids and step only). Rules:
// lib/reminders/select.ts. Logs counts and codes only.
import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { isHostedMode } from "@/lib/tenant";
import { runReminders } from "@/lib/reminders/run.server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isHostedMode()) return NextResponse.json({ skipped: "not_hosted" });
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  try {
    const r = await runReminders({ dryRun });
    console.info("[cron reminders]", JSON.stringify({ mode: r.mode, candidates: r.candidates, selected: r.selected, sent: r.sent, failed: r.failed, codes: r.codes }));
    return NextResponse.json(r, { status: r.failed && !r.sent ? 500 : 200 });
  } catch (e) {
    console.error("[cron reminders]", e instanceof Error ? e.message.slice(0, 80) : "error");
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

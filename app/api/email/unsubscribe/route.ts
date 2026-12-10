// Stop setup reminders, no login needed: the link is signed (lib/reminders/unsubscribe.ts).
//   POST ?u=<login id>&t=<token>                      one-click (List-Unsubscribe-Post, RFC 8058): 200
//   POST form { u, t } from /unsubscribe              the confirm button: 303 back to /unsubscribe?done=1
// Exempt from the CSRF origin check (lib/supabase/middleware.ts): mail providers post without an
// Origin, and the signature is the authorisation. GET never unsubscribes (link scanners open links).
import { NextResponse } from "next/server";
import { verifyUnsubscribe } from "@/lib/reminders/unsubscribe";
import { optOutOfReminders } from "@/lib/reminders/preferences.server";
import { limitOr429 } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const url = new URL(request.url);
  let u: unknown = url.searchParams.get("u");
  let t: unknown = url.searchParams.get("t");
  let fromPage = false;
  if (request.headers.get("content-type")?.includes("application/x-www-form-urlencoded")) {
    const form = await request.formData().catch(() => null);
    if (form?.get("from") === "page") {
      fromPage = true;
      u = form.get("u");
      t = form.get("t");
    }
  }
  if (!verifyUnsubscribe(u, t)) return NextResponse.json({ error: "This link is not valid." }, { status: 400 });
  const limited = await limitOr429(`unsubscribe:${u}`, 20, 3600);
  if (limited) return limited;
  const ok = await optOutOfReminders(u as string);
  if (!ok) return NextResponse.json({ error: "Could not save. Try again." }, { status: 500 });
  if (fromPage) {
    const back = new URL("/unsubscribe", url.origin);
    back.searchParams.set("u", u as string);
    back.searchParams.set("t", t as string);
    back.searchParams.set("done", "1");
    return NextResponse.redirect(back, 303);
  }
  return new NextResponse("Unsubscribed from OpenCaptable setup reminders.", { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

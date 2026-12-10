import "server-only";
// Send one transactional email. Production: Resend (RESEND_API_KEY, a sending-only key). Local tests:
// MAILPIT_API_URL (Mailpit's HTTP send API, the local Supabase stack's inbox), refused when
// VERCEL_ENV is production. Returns a short code, never the address or the content, for the logs.

export interface OutgoingEmail {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string | null;
  headers?: Record<string, string>;
}

export type SendResult = { ok: true; id: string | null } | { ok: false; code: string };

export async function sendEmail(m: OutgoingEmail): Promise<SendResult> {
  const mailpit = process.env.MAILPIT_API_URL?.trim();
  if (mailpit && process.env.VERCEL_ENV !== "production") return viaMailpit(mailpit, m);
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, code: "no_transport" };
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: m.from,
        to: [m.to],
        subject: m.subject,
        html: m.html,
        text: m.text,
        ...(m.replyTo ? { reply_to: m.replyTo } : {}),
        ...(m.headers ? { headers: m.headers } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return { ok: false, code: `resend_${r.status}` };
    const d = (await r.json().catch(() => ({}))) as { id?: unknown };
    return { ok: true, id: typeof d.id === "string" ? d.id.slice(0, 200) : null };
  } catch (e) {
    return { ok: false, code: e instanceof Error && e.name === "TimeoutError" ? "resend_timeout" : "resend_network" };
  }
}

/** "OpenCaptable <hello@mail.opencaptable.dev>" -> { Name, Email }. */
function parseAddress(a: string): { Name?: string; Email: string } {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(a);
  return m ? { Name: m[1] || undefined, Email: m[2] } : { Email: a.trim() };
}

async function viaMailpit(base: string, m: OutgoingEmail): Promise<SendResult> {
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: parseAddress(m.from),
        To: [{ Email: m.to }],
        Subject: m.subject,
        HTML: m.html,
        Text: m.text,
        ...(m.replyTo ? { ReplyTo: [{ Email: m.replyTo }] } : {}),
        ...(m.headers ? { Headers: m.headers } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return { ok: false, code: `mailpit_${r.status}` };
    const d = (await r.json().catch(() => ({}))) as { ID?: unknown };
    return { ok: true, id: typeof d.ID === "string" ? `mailpit:${d.ID}`.slice(0, 200) : null };
  } catch {
    return { ok: false, code: "mailpit_network" };
  }
}

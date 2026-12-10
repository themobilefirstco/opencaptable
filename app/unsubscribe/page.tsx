// Stop setup reminder emails from a signed link (lib/reminders/unsubscribe.ts), no login needed.
// Opening the page changes nothing (link scanners open links): the button posts to
// /api/email/unsubscribe, which comes back here with done=1.
import type { Metadata } from "next";
import Link from "next/link";
import { verifyUnsubscribe } from "@/lib/reminders/unsubscribe";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Email reminders", robots: { index: false, follow: false } };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ u?: string; t?: string; done?: string }> }) {
  const { u, t, done } = await searchParams;
  const valid = verifyUnsubscribe(u, t);
  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">OpenCaptable / Email reminders</p>
        <section className="rounded-2xl border border-line bg-card p-6 shadow-xs" data-testid="unsubscribe">
          {!valid ? (
            <>
              <h1 className="font-display text-xl font-semibold tracking-tight">This link is not valid</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                It may be incomplete. Open the link from the most recent reminder email again.
              </p>
            </>
          ) : done === "1" ? (
            <>
              <h1 className="font-display text-xl font-semibold tracking-tight">You are unsubscribed</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                No more setup reminders. Sign-in links and invitations you ask for still arrive.
              </p>
              <Link href="/login" className="mt-5 inline-flex text-sm font-medium text-primary-text hover:underline">
                Sign in to OpenCaptable
              </Link>
            </>
          ) : (
            <>
              <h1 className="font-display text-xl font-semibold tracking-tight">Stop setup reminders?</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                We send a few short emails when a company setup stops part way. One click and they stop for good.
              </p>
              <form method="post" action="/api/email/unsubscribe" className="mt-5">
                <input type="hidden" name="from" value="page" />
                <input type="hidden" name="u" value={u} />
                <input type="hidden" name="t" value={t} />
                <button
                  type="submit"
                  className="inline-flex h-9 items-center rounded-xl bg-action px-4 text-sm font-medium text-white shadow-xs ring-1 ring-inset ring-fill-edge hover:bg-primary-darkest dark:hover:bg-primary-default"
                >
                  Stop reminder emails
                </button>
              </form>
            </>
          )}
        </section>
        <p className="mt-4 text-center text-xs text-muted-foreground">Built by Jeremy Goillot</p>
      </div>
    </main>
  );
}

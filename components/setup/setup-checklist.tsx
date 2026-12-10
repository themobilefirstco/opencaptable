"use client";

// "Finish setting up": the five setup steps as a ledger, one entry per line, numbered like a share
// register. The state comes from the server (lib/setup/checklist.ts); this component only links to
// the next step, discards the fictional sample and hides the finished list.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check, Loader2, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { setupDismissCookie, type SetupChecklist, type SetupStep } from "@/lib/setup/checklist";

export function SetupChecklistCard({
  companyId,
  companyName,
  checklist,
  sampleDrafts = 0,
  className,
}: {
  companyId: string;
  companyName: string;
  checklist: SetupChecklist;
  sampleDrafts?: number;
  className?: string;
}) {
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);
  if (hidden) return null;

  const dismiss = () => {
    document.cookie = `${setupDismissCookie(companyId)}=1; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    setHidden(true);
  };

  const discardSample = async () => {
    setDiscarding(true);
    setDiscardError(null);
    try {
      const r = await fetch("/api/onboarding/sample", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "discard" }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Could not discard the sample.");
      router.refresh();
    } catch (e) {
      setDiscardError(e instanceof Error ? e.message : "Could not discard the sample.");
    } finally {
      setDiscarding(false);
    }
  };

  const { steps, done, total, complete, next } = checklist;

  return (
    <section
      aria-labelledby="setup-title"
      data-testid="setup-checklist"
      className={cn("overflow-hidden rounded-2xl border border-line bg-card text-card-foreground shadow-xs", className)}
    >
      {/* Folio: what this ledger is, and how far it is filled. */}
      <header className="px-5 pt-5 pb-4 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Setup register <span aria-hidden className="mx-1 text-control-edge-strong">/</span> {companyName}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-muted-foreground" aria-label={`${done} of ${total} steps done`}>
            {String(done).padStart(2, "0")}/{String(total).padStart(2, "0")}
          </p>
        </div>
        <div className="mt-3 flex items-end justify-between gap-4">
          <div>
            <h2 id="setup-title" className="font-display text-xl font-semibold tracking-tight text-foreground">
              {complete ? `${companyName} is set up` : `Finish setting up ${companyName}`}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {complete
                ? "Every step is recorded. Your team sees their own equity."
                : "One line at a time. Nothing reaches your team before you apply it."}
            </p>
          </div>
          {complete && (
            <Button variant="ghost" size="sm" onClick={dismiss} aria-label="Hide the setup checklist">
              <X className="h-3.5 w-3.5" /> Hide
            </Button>
          )}
        </div>
        <Progress done={done} total={total} />
      </header>

      <ol className="border-t border-line">
        {steps.map((s, i) => (
          <StepRow key={s.id} step={s} index={i + 1} />
        ))}
      </ol>

      {sampleDrafts > 0 && (
        <div className="flex flex-col gap-2 border-t border-dashed border-control-edge bg-fill-subtle px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <SampleTag className="mt-px shrink-0" />
            <span>
              {sampleDrafts} sample draft{sampleDrafts === 1 ? "" : "s"} in your inbox. Fictional people, never applied.
            </span>
          </p>
          <div className="flex items-center gap-2">
            {discardError && <span className="text-xs text-destructive">{discardError}</span>}
            <Button variant="outline" size="sm" onClick={discardSample} disabled={discarding}>
              {discarding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Discard sample"}
            </Button>
          </div>
        </div>
      )}

      {next && (
        <footer className="flex flex-col gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-muted-foreground">
            Next: <span className="font-medium text-foreground">{next.title}</span>
          </p>
          <Link href={next.href} className="inline-flex">
            <Button size="lg" className="w-full gap-1.5 sm:w-auto" data-testid="setup-next">
              {next.action} <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </footer>
      )}
    </section>
  );
}

/** Five ruled segments, filled in register green. */
function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="mt-4 grid gap-1" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }} aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("h-1 rounded-full", i < done ? "bg-action" : "bg-neutral-10")} />
      ))}
    </div>
  );
}

function StepRow({ step, index }: { step: SetupStep; index: number }) {
  const isNext = step.status === "next";
  const body = (
    <div
      className={cn(
        "group relative grid grid-cols-[2rem_1fr_auto] items-start gap-x-3 px-5 py-3.5 sm:px-6",
        isNext && "bg-primary-light",
        step.status === "locked" && "text-muted-foreground"
      )}
    >
      {isNext && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-action" />}
      <span className={cn("pt-px font-mono text-xs tabular-nums", step.status === "done" ? "text-muted-foreground" : isNext ? "text-primary-text" : "text-control-edge-strong")}>
        {String(index).padStart(2, "0")}
      </span>
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span className={cn("text-sm", step.status === "done" ? "text-muted-foreground" : "font-medium text-foreground", step.status === "locked" && "font-normal text-muted-foreground")}>
            {step.title}
          </span>
          {/* Dotted leader, like a ledger line between the entry and its status. */}
          <span aria-hidden className="hidden flex-1 translate-y-[-3px] border-b border-dotted border-control-edge sm:block" />
        </div>
        {(isNext || step.status === "done") && <p className="mt-0.5 text-xs text-muted-foreground">{step.detail}</p>}
      </div>
      <Status status={step.status} />
    </div>
  );
  return (
    <li className="border-b border-line-subtle last:border-b-0" data-step={step.id} data-status={step.status}>
      {isNext ? (
        <Link href={step.href} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus/50">
          {body}
        </Link>
      ) : (
        body
      )}
    </li>
  );
}

function Status({ status }: { status: SetupStep["status"] }) {
  if (status === "done")
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.1em] text-success">
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> Done
      </span>
    );
  if (status === "next")
    return (
      <span className="inline-flex items-center rounded-full bg-action px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.1em] text-white">
        Next
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.1em] text-control-edge-strong">
      <Lock className="h-3 w-3" /> Later
    </span>
  );
}

/** The label every sample draft carries. */
export function SampleTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] border border-dashed border-status-warning bg-status-warning-light px-1.5 py-px font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-status-warning-dark dark:text-status-warning",
        className
      )}
    >
      Sample
    </span>
  );
}

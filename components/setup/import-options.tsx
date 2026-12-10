// Three ways into the import, and what the importer reads. Server-safe (no state, no figures).
import Link from "next/link";
import { ArrowRight, Download, FileSpreadsheet, FlaskConical } from "lucide-react";
import { WHAT_WE_READ } from "@/lib/import/sample";

export function ImportOptions({ compact = false }: { compact?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Option
          href="/onboarding/import"
          icon={<FileSpreadsheet className="h-4 w-4" />}
          title="Upload your file"
          body="Excel, CSV, PDF grant letters or an OCF export."
          primary
        />
        <Option
          href="/onboarding/import?sample=1"
          icon={<FlaskConical className="h-4 w-4" />}
          title="Try with sample data"
          body="Six fictional people, labelled SAMPLE. Discard in one click."
        />
      </div>
      {!compact && <WhatWeRead />}
    </div>
  );
}

function Option({ href, icon, title, body, primary = false }: { href: string; icon: React.ReactNode; title: string; body: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={
        "group flex items-start gap-3 rounded-xl border p-3.5 transition-colors " +
        (primary ? "border-action/40 bg-primary-light hover:border-action" : "border-line hover:bg-fill-subtle")
      }
    >
      <span className={"mt-0.5 " + (primary ? "text-primary-text" : "text-muted-foreground")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm font-medium text-foreground">
          {title} <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{body}</span>
      </span>
    </Link>
  );
}

/** The columns the spreadsheet importer reads, and the template that has all of them. */
export function WhatWeRead() {
  return (
    <div className="rounded-xl border border-dashed border-control-edge px-3.5 py-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em]">What we read</p>
        <a href="/api/onboarding/template" download className="inline-flex items-center gap-1 font-medium text-primary-text hover:underline">
          <Download className="h-3.5 w-3.5" /> Download the template (.csv)
        </a>
      </div>
      <p className="mt-2">
        One row per grant. Needed: <span className="text-foreground">{WHAT_WE_READ.required.join(", ")}</span>. Read when present:{" "}
        {WHAT_WE_READ.optional.join(", ")}. Column names in English or French are matched for you, and you can fix any guess before anything is
        drafted.
      </p>
    </div>
  );
}

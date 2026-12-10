// An empty list that says what to do next: a short title, one line, one link. Used by the admin tabs.
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";

export function EmptyState({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body: string;
  action?: { href: string; label: string } | null;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-dashed border-control-edge px-5 py-7 text-center", className)} data-testid="empty-state">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">{body}</p>
      {action && (
        <Link href={action.href} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary-text hover:underline">
          {action.label} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

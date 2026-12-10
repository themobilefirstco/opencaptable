// POST { action: "discard" } -> reject every pending sample draft of the active company in one go
// (proposed_via "onboarding:sample", lib/import/sample.ts). Same caller rule as the import itself
// (requireOnboardingOwner): an owner who has not enrolled a second factor yet may discard the sample
// they just drafted. Real drafts are never touched here.
import { NextResponse } from "next/server";
import { limitOr429, requireOnboardingOwner } from "@/lib/admin-guard";
import { SAMPLE_VIA } from "@/lib/import/sample";
import { rejectChange } from "@/lib/agent/approvals";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireOnboardingOwner();
  if ("response" in auth) return auth.response;
  const limited = await limitOr429(`sample-discard:${auth.ctx.companyId}`, 30, 3600);
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  if (body?.action !== "discard") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  // Ids first (proposed_via is a plain column), then one row at a time: decision_note is encrypted
  // with the row id, so it is never written in bulk.
  const { data, error } = await auth.ctx.db
    .from("pending_changes")
    .select("id")
    .eq("status", "pending")
    .eq("proposed_via", SAMPLE_VIA)
    .limit(500);
  if (error) {
    console.error("[onboarding sample] list", error.code ?? "error");
    return NextResponse.json({ error: "Could not discard the sample. Try again." }, { status: 500 });
  }
  let discarded = 0;
  for (const { id } of (data ?? []) as { id: string }[]) {
    try {
      await rejectChange(auth.ctx.companyId, id, auth.actor, "Sample discarded");
      discarded += 1;
    } catch {
      // Already decided in another tab: nothing to do.
    }
  }
  return NextResponse.json({ discarded });
}

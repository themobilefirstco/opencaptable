import "server-only";
// The setup checklist's facts for the signed-in owner / admin of the active company: one database
// function (company_setup_state) that returns existence flags and the number of import drafts waiting.
// No cap-table value is read, so it is safe for an owner at aal1 who has not enrolled a second factor.
import { cookies } from "next/headers";
import type { CompanyContext } from "@/lib/tenant";
import { isHostedMode } from "@/lib/tenant";
import { setupChecklist, setupDismissCookie, type SetupChecklist, type SetupFacts } from "./checklist";

export async function loadSetupFacts(ctx: CompanyContext): Promise<SetupFacts | null> {
  try {
    const { data, error } = await ctx.db.rpc<Record<string, unknown>>("company_setup_state", { p_user: ctx.user.id });
    if (error || !data) {
      if (error) console.error("[setup] state", error.code ?? "error");
      return null;
    }
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return {
      realDrafts: n(data.real_drafts),
      sampleDrafts: n(data.sample_drafts),
      hasGrants: data.has_grants === true,
      invited: data.invited === true,
      // The session's own view of the factor wins (same source as every MFA gate).
      mfa: ctx.mfaEnrolled || data.mfa === true,
      setupCompletedAt: typeof data.setup_completed_at === "string" ? data.setup_completed_at : null,
    };
  } catch (e) {
    console.error("[setup] state", e instanceof Error ? e.name : "error");
    return null;
  }
}

/**
 * The checklist to show, or null: hosted mode, owners / admins only, hidden once the owner dismissed
 * the finished list for this company.
 */
export async function setupChecklistFor(ctx: CompanyContext): Promise<{ checklist: SetupChecklist; sampleDrafts: number } | null> {
  if (!isHostedMode() || !ctx.adminRole) return null;
  const facts = await loadSetupFacts(ctx);
  if (!facts) return null;
  const checklist = setupChecklist(facts);
  if (checklist.complete) {
    const jar = await cookies();
    if (jar.get(setupDismissCookie(ctx.companyId))) return null;
  }
  return { checklist, sampleDrafts: facts.sampleDrafts };
}

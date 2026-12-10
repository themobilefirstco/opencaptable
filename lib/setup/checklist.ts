// The "Finish setting up" checklist: five steps derived from real state (pure, tested). The facts
// come from company_setup_state (lib/setup/state.server.ts): booleans and the number of the
// founder's own drafts, never a cap-table value.

export const SETUP_STEP_IDS = ["company", "import", "secure", "apply", "invite"] as const;
export type SetupStepId = (typeof SETUP_STEP_IDS)[number];
export type SetupStepStatus = "done" | "next" | "locked";

export interface SetupFacts {
  /** Import drafts (import_grant / create_grant) waiting in the inbox, sample excluded. */
  realDrafts: number;
  /** Fictional sample drafts waiting in the inbox. */
  sampleDrafts: number;
  /** At least one applied grant (or posted register operation). */
  hasGrants: boolean;
  /** This login has a verified second factor. */
  mfa: boolean;
  /** Someone was invited (an invite email went out or was held back) or another member accepted. */
  invited: boolean;
  /** Set the first time every step was done; the checklist stays done after that. */
  setupCompletedAt: string | null;
}

export interface SetupStep {
  id: SetupStepId;
  title: string;
  status: SetupStepStatus;
  /** One line under the title: what this step is, or what is waiting. */
  detail: string;
  /** Where the step is done. */
  href: string;
  /** The primary button's label when this is the next step. */
  action: string;
}

export interface SetupChecklist {
  steps: SetupStep[];
  done: number;
  total: number;
  complete: boolean;
  next: SetupStep | null;
}

const MFA_HREF = "/mfa?next=%2Fadmin&from=onboarding";
export const SETUP_HREFS: Record<SetupStepId, string> = {
  company: "/onboarding",
  import: "/onboarding/import",
  secure: MFA_HREF,
  apply: "/admin?tab=changes",
  invite: "/admin?tab=people",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The five steps with their state. The first step not done is "next"; the ones after it are "locked". */
export function setupChecklist(f: SetupFacts): SetupChecklist {
  const sealed = !!f.setupCompletedAt;
  const doneBy: Record<SetupStepId, boolean> = {
    company: true,
    import: sealed || f.hasGrants || f.realDrafts > 0,
    secure: sealed || f.mfa,
    apply: sealed || f.hasGrants,
    invite: sealed || f.invited,
  };
  const content: Record<SetupStepId, { title: string; detail: string; action: string }> = {
    company: { title: "Company", detail: "Created. You are its owner.", action: "Open" },
    import: {
      title: "Import your cap table",
      detail: doneBy.import
        ? f.hasGrants
          ? "Grants recorded."
          : `${plural(f.realDrafts, "draft", "drafts")} from your file.`
        : "A spreadsheet, PDF grant letters or an OCF export. Every row becomes a draft.",
      action: "Import your cap table",
    },
    secure: {
      title: "Secure your account",
      detail: doneBy.secure ? "Second factor on." : "Face ID, Touch ID or an authenticator app. Needed before anything goes live.",
      action: "Add a second factor",
    },
    apply: {
      title: "Apply your drafts",
      detail: doneBy.apply
        ? "Your cap table is live."
        : f.realDrafts > 0
          ? `${plural(f.realDrafts, "draft", "drafts")} waiting. Check the totals, then apply.`
          : "Check the totals, then apply. Nothing is live before that.",
      action: "Review and apply",
    },
    invite: {
      title: "Invite your team",
      detail: doneBy.invite ? "Team invited." : "Each person sees only their own grant.",
      action: "Invite your team",
    },
  };
  let nextSeen = false;
  const steps = SETUP_STEP_IDS.map((id): SetupStep => {
    let status: SetupStepStatus;
    if (doneBy[id]) status = "done";
    else if (!nextSeen) {
      status = "next";
      nextSeen = true;
    } else status = "locked";
    return { id, status, href: SETUP_HREFS[id], ...content[id] };
  });
  const done = steps.filter((s) => s.status === "done").length;
  return { steps, done, total: steps.length, complete: done === steps.length, next: steps.find((s) => s.status === "next") ?? null };
}

/** Cookie set when an owner dismisses the finished checklist of a company (name holds the company id). */
export const setupDismissCookie = (companyId: string) => `oct_setup_done_${companyId.replace(/[^0-9a-f]/gi, "").slice(0, 32)}`;

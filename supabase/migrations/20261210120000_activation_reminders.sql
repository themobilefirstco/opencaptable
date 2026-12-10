-- Activation: the setup checklist (company_setup_state) and the reminder emails sent to founders who
-- stopped part way (email_reminders, email_preferences, reminder_candidates). Step facts only: booleans,
-- timestamps and the number of the founder's own drafts. Never a cap-table value, never a holder.
-- Service role only (RLS on, no policies). Idempotent.

-- 1. A company that reached every step once is "set up" for good: the checklist and the reminders
--    stop even if a later change (an expired invite row, a cancelled grant) would undo a step.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS setup_completed_at timestamptz;
COMMENT ON COLUMN public.companies.setup_completed_at IS
  'First time every setup step was done (company, import, second factor, applied grants, team invited). Set once by company_setup_state.';

-- 2. Reminder emails sent (one row per email). No address, no content: who, which company, which step.
CREATE TABLE IF NOT EXISTS public.email_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies (id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('import', 'secure', 'apply', 'invite')),
  sent_at timestamptz NOT NULL DEFAULT now(),
  resend_id text CHECK (resend_id IS NULL OR char_length(resend_id) <= 200)
);
CREATE INDEX IF NOT EXISTS email_reminders_user ON public.email_reminders (user_id, sent_at DESC);
ALTER TABLE public.email_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_reminders FROM anon, authenticated;

-- 3. Opt-out, per login. Written by the signed unsubscribe link (no session needed).
CREATE TABLE IF NOT EXISTS public.email_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  reminders_opt_out boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.email_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_preferences FROM anon, authenticated;

-- Drafts that count as an import: import_grant / create_grant still pending and not expired, and not
-- the fictional sample (proposed_via 'onboarding:sample', which can never be applied).

-- 4. One company's setup state for one of its owners / admins (the checklist). Reads existence and
--    counts only. Marks the company set up the first time every step is done.
CREATE OR REPLACE FUNCTION public.company_setup_state(p_company uuid, p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  real_drafts integer;
  sample_drafts integer;
  grants boolean;
  register boolean;
  invited boolean;
  mfa boolean;
  completed timestamptz;
BEGIN
  SELECT count(*) FILTER (WHERE coalesce(pc.proposed_via, '') <> 'onboarding:sample'),
         count(*) FILTER (WHERE pc.proposed_via = 'onboarding:sample')
    INTO real_drafts, sample_drafts
    FROM public.pending_changes pc
   WHERE pc.company_id = p_company AND pc.status = 'pending'
     AND pc.tool IN ('import_grant', 'create_grant')
     AND (pc.expires_at IS NULL OR pc.expires_at > now());
  grants := EXISTS (SELECT 1 FROM public.allocations a WHERE a.company_id = p_company AND a.cancelled_at IS NULL);
  register := EXISTS (SELECT 1 FROM public.register_operations o WHERE o.company_id = p_company AND o.status = 'posted');
  invited := EXISTS (SELECT 1 FROM public.invite_emails e WHERE e.company_id = p_company)
          OR EXISTS (SELECT 1 FROM public.company_members m
                      WHERE m.company_id = p_company AND m.user_id <> p_user AND m.status = 'active');
  mfa := EXISTS (SELECT 1 FROM auth.mfa_factors f
                  WHERE f.user_id = p_user AND f.status = 'verified' AND f.factor_type::text IN ('totp', 'webauthn'));

  SELECT c.setup_completed_at INTO completed FROM public.companies c WHERE c.id = p_company;
  IF completed IS NULL AND (grants OR register) AND mfa AND invited THEN
    UPDATE public.companies SET setup_completed_at = now() WHERE id = p_company AND setup_completed_at IS NULL
      RETURNING setup_completed_at INTO completed;
  END IF;

  RETURN jsonb_build_object(
    'real_drafts', real_drafts,
    'sample_drafts', sample_drafts,
    'has_grants', grants OR register,
    'invited', invited,
    'mfa', mfa,
    'setup_completed_at', completed
  );
END;
$$;

-- 5. Every owner / admin (active member) of a company not set up yet, with the facts the reminder
--    rules need (lib/reminders/select.ts decides). One row per (person, company). Holders and people
--    who have not accepted an invitation are never returned.
CREATE OR REPLACE FUNCTION public.reminder_candidates()
RETURNS TABLE (
  user_id uuid,
  company_id uuid,
  role text,
  email text,
  full_name text,
  company_short_name text,
  company_created_at timestamptz,
  mfa_verified_at timestamptz,
  real_drafts integer,
  first_draft_at timestamptz,
  first_grant_at timestamptz,
  invited boolean,
  opted_out boolean
) LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT m.user_id, m.company_id, m.role::text, u.email::text, m.full_name, c.short_name, c.created_at,
         (SELECT min(f.updated_at) FROM auth.mfa_factors f
           WHERE f.user_id = m.user_id AND f.status = 'verified' AND f.factor_type::text IN ('totp', 'webauthn')),
         (SELECT count(*)::integer FROM public.pending_changes pc
           WHERE pc.company_id = m.company_id AND pc.status = 'pending' AND pc.tool IN ('import_grant', 'create_grant')
             AND coalesce(pc.proposed_via, '') <> 'onboarding:sample' AND (pc.expires_at IS NULL OR pc.expires_at > now())),
         (SELECT min(pc.created_at) FROM public.pending_changes pc
           WHERE pc.company_id = m.company_id AND pc.status = 'pending' AND pc.tool IN ('import_grant', 'create_grant')
             AND coalesce(pc.proposed_via, '') <> 'onboarding:sample' AND (pc.expires_at IS NULL OR pc.expires_at > now())),
         least(
           (SELECT min(a.created_at) FROM public.allocations a WHERE a.company_id = m.company_id AND a.cancelled_at IS NULL),
           (SELECT min(o.recorded_at) FROM public.register_operations o WHERE o.company_id = m.company_id AND o.status = 'posted')
         ),
         EXISTS (SELECT 1 FROM public.invite_emails e WHERE e.company_id = m.company_id)
           OR EXISTS (SELECT 1 FROM public.company_members o
                       WHERE o.company_id = m.company_id AND o.user_id <> m.user_id AND o.status = 'active'),
         coalesce((SELECT p.reminders_opt_out FROM public.email_preferences p WHERE p.user_id = m.user_id), false)
    FROM public.company_members m
    JOIN public.companies c ON c.id = m.company_id
    JOIN auth.users u ON u.id = m.user_id
   WHERE m.status = 'active' AND m.role IN ('owner', 'admin')
     AND c.setup_completed_at IS NULL
     AND u.email IS NOT NULL AND u.deleted_at IS NULL;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['company_setup_state(uuid, uuid)', 'reminder_candidates()']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

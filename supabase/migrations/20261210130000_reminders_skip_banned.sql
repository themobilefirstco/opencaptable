-- Reminders: never select banned logins (abuse accounts are banned, not deleted).
-- Same function as 20261210120000 with one more condition; grants are kept by CREATE OR REPLACE.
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
     AND u.email IS NOT NULL AND u.deleted_at IS NULL
     -- Banned logins (abuse) never get email.
     AND (u.banned_until IS NULL OR u.banned_until <= now());
$$;

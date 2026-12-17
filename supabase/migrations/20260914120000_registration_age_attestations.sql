CREATE TABLE IF NOT EXISTS public.registration_age_attestations (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  attested_at timestamptz NOT NULL DEFAULT now(),
  attested_ip inet,
  user_agent text
);

ALTER TABLE public.registration_age_attestations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.registration_age_attestations FROM anon, authenticated;

DROP POLICY IF EXISTS "Admins can read registration age attestations" ON public.registration_age_attestations;
CREATE POLICY "Admins can read registration age attestations"
  ON public.registration_age_attestations
  FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

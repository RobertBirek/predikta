CREATE TABLE IF NOT EXISTS public.legal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_key text NOT NULL CHECK (document_key IN ('terms', 'security_policy', 'privacy_policy')),
  title text NOT NULL,
  content_markdown text NOT NULL DEFAULT '',
  version text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  is_required boolean NOT NULL DEFAULT true,
  show_on_auth boolean NOT NULL DEFAULT true,
  show_on_frontpage boolean NOT NULL DEFAULT true,
  published_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT legal_documents_published_at_chk
    CHECK ((status = 'published' AND published_at IS NOT NULL) OR status = 'draft')
);

CREATE UNIQUE INDEX IF NOT EXISTS legal_documents_key_version_published_idx
  ON public.legal_documents (document_key, version)
  WHERE status = 'published';

CREATE UNIQUE INDEX IF NOT EXISTS legal_documents_key_draft_idx
  ON public.legal_documents (document_key)
  WHERE status = 'draft';

CREATE INDEX IF NOT EXISTS legal_documents_public_lookup_idx
  ON public.legal_documents (document_key, status, published_at DESC);

CREATE TABLE IF NOT EXISTS public.legal_document_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.legal_documents(id) ON DELETE RESTRICT,
  document_key text NOT NULL CHECK (document_key IN ('terms', 'security_policy', 'privacy_policy')),
  version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  accepted_ip inet,
  user_agent text,
  CONSTRAINT legal_document_acceptances_user_version_uniq
    UNIQUE (user_id, document_key, version)
);

CREATE INDEX IF NOT EXISTS legal_document_acceptances_user_key_idx
  ON public.legal_document_acceptances (user_id, document_key, accepted_at DESC);

ALTER TABLE public.legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_document_acceptances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published legal documents" ON public.legal_documents;
CREATE POLICY "Public can read published legal documents"
  ON public.legal_documents
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

DROP POLICY IF EXISTS "Admins can read all legal documents" ON public.legal_documents;
CREATE POLICY "Admins can read all legal documents"
  ON public.legal_documents
  FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admins can manage legal documents" ON public.legal_documents;
CREATE POLICY "Super admins can manage legal documents"
  ON public.legal_documents
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::public.app_role));

DROP POLICY IF EXISTS "Users can read own legal acceptances" ON public.legal_document_acceptances;
CREATE POLICY "Users can read own legal acceptances"
  ON public.legal_document_acceptances
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can insert own legal acceptances" ON public.legal_document_acceptances;
CREATE POLICY "Users can insert own legal acceptances"
  ON public.legal_document_acceptances
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP TRIGGER IF EXISTS update_legal_documents_updated_at ON public.legal_documents;
CREATE TRIGGER update_legal_documents_updated_at
  BEFORE UPDATE ON public.legal_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.legal_documents (document_key, title, content_markdown, version, status, is_required, show_on_auth, show_on_frontpage, published_at)
VALUES
  ('terms', 'Regulamin', '# Regulamin' || E'\n\nTreść regulaminu nie została jeszcze skonfigurowana.', '1.0.0', 'published', true, true, true, now()),
  ('security_policy', 'Polityka bezpieczeństwa', '# Polityka bezpieczeństwa' || E'\n\nTreść polityki bezpieczeństwa nie została jeszcze skonfigurowana.', '1.0.0', 'published', true, true, true, now()),
  ('privacy_policy', 'Polityka prywatności / RODO', '# Polityka prywatności / RODO' || E'\n\nTreść dokumentu RODO nie została jeszcze skonfigurowana.', '1.0.0', 'published', true, true, true, now())
ON CONFLICT DO NOTHING;

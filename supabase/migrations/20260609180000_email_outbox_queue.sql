-- Kolejka e-mail (outbox) dla masowej wysyłki (ogłoszenia broadcast).
-- module-notify ENQUEUE'uje wiadomości, a worker process-email-outbox przetwarza je
-- wsadami. Worker jest wyzwalany cyklicznie przez pg_cron (co minutę) przez pg_net
-- (HTTP POST do edge function z kluczem service_role z Vault).
--
-- PROWIZJONOWANIE: cron czyta klucz service_role z vault.decrypted_secrets o nazwie
-- 'service_role_key'. Sekret jest wstawiany na serwerze (poza gitem) po migracji.

-- 1. Tabela kolejki ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email text NOT NULL,
  subject text NOT NULL,
  body_text text NOT NULL,
  body_html text,
  context text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_pending ON public.email_outbox(status, created_at)
  WHERE status IN ('pending', 'sending');

DROP TRIGGER IF EXISTS trg_email_outbox_updated_at ON public.email_outbox;
CREATE TRIGGER trg_email_outbox_updated_at
  BEFORE UPDATE ON public.email_outbox
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RLS: brak polityk → niedostępne dla authenticated/anon; service_role (worker) omija RLS.
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;

-- 2. RPC: atomowe pobranie wsadu (SKIP LOCKED + reaper na utknięte 'sending') --
CREATE OR REPLACE FUNCTION public.claim_email_batch(_limit integer DEFAULT 25)
RETURNS SETOF public.email_outbox
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.email_outbox o
  SET status = 'sending', attempts = o.attempts + 1, updated_at = now()
  WHERE o.id IN (
    SELECT id FROM public.email_outbox
    WHERE attempts < max_attempts
      AND (status = 'pending' OR (status = 'sending' AND updated_at < now() - interval '10 minutes'))
    ORDER BY created_at
    LIMIT LEAST(GREATEST(_limit, 1), 200)
    FOR UPDATE SKIP LOCKED
  )
  RETURNING *;
$$;

REVOKE ALL ON FUNCTION public.claim_email_batch(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_email_batch(integer) TO service_role;

-- 3. RPC: adresy odbiorców ogłoszenia (bulk, bez per-user API) -----------------
-- SECURITY DEFINER czyta auth.users; dostęp tylko dla service_role (worker/enqueue),
-- więc adresy nie są wystawiane klientom.
CREATE OR REPLACE FUNCTION public.list_announcement_recipient_emails(_id uuid)
RETURNS TABLE (email text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ann public.announcements;
BEGIN
  SELECT * INTO _ann FROM public.announcements WHERE id = _id;
  IF NOT FOUND THEN RETURN; END IF;

  IF _ann.audience = 'all' THEN
    RETURN QUERY SELECT u.email::text FROM auth.users u WHERE u.email IS NOT NULL;
  ELSIF _ann.audience = 'role' THEN
    RETURN QUERY
      SELECT DISTINCT u.email::text
      FROM auth.users u JOIN public.user_roles ur ON ur.user_id = u.id
      WHERE ur.role = ANY (_ann.target_roles) AND u.email IS NOT NULL;
  ELSIF _ann.audience = 'group' THEN
    RETURN QUERY
      SELECT DISTINCT u.email::text
      FROM auth.users u JOIN public.user_groups ug ON ug.user_id = u.id
      WHERE ug.group_id = ANY (_ann.target_group_ids) AND u.email IS NOT NULL;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.list_announcement_recipient_emails(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_announcement_recipient_emails(uuid) TO service_role;

-- 4. Cron: co minutę wyzwól worker przez pg_net (klucz service_role z Vault) ----
DO $$
BEGIN
  PERFORM cron.unschedule('process-email-outbox');
EXCEPTION WHEN OTHERS THEN
  NULL; -- zadanie jeszcze nie istnieje
END $$;

SELECT cron.schedule('process-email-outbox', '* * * * *', $cron$
  SELECT net.http_post(
    url := 'http://kong:8000/functions/v1/process-email-outbox',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || COALESCE((SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1), '')
    ),
    body := '{}'::jsonb
  );
$cron$);

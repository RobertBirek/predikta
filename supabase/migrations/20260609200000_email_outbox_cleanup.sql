-- Automatyczne czyszczenie kolejki e-mail: usuwa wysłane wpisy starsze niż 30 dni.
-- Czysty pg_cron po stronie DB (bez edge function) — codziennie o 03:15.
-- Czyścimy tylko status 'sent'; 'failed'/'pending' zostają do wglądu i ponowienia.

CREATE OR REPLACE FUNCTION public.cleanup_sent_email_outbox(_older_than_days integer DEFAULT 30)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _count integer;
BEGIN
  DELETE FROM public.email_outbox
  WHERE status = 'sent'
    AND sent_at IS NOT NULL
    AND sent_at < now() - make_interval(days => GREATEST(_older_than_days, 1));
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_sent_email_outbox(integer) FROM PUBLIC;

-- Cron: codzienne czyszczenie o 03:15
DO $$
BEGIN
  PERFORM cron.unschedule('email-outbox-cleanup');
EXCEPTION WHEN OTHERS THEN
  NULL; -- zadanie jeszcze nie istnieje
END $$;

SELECT cron.schedule('email-outbox-cleanup', '15 3 * * *', $cron$
  SELECT public.cleanup_sent_email_outbox(30);
$cron$);

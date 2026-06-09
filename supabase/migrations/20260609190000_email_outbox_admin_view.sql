-- Podgląd kolejki e-mail (email_outbox) w panelu admina.
-- email_outbox ma RLS bez polityk (dostęp tylko service_role), więc odczyt dla admina
-- udostępniamy przez RPC SECURITY DEFINER z guardem uprawnienia — RLS pozostaje zamknięte.

-- 1. Lista wpisów kolejki (z opcjonalnym filtrem statusu) ----------------------
CREATE OR REPLACE FUNCTION public.list_email_outbox(_limit integer DEFAULT 100, _status text DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  to_email text,
  subject text,
  context text,
  status text,
  attempts integer,
  max_attempts integer,
  last_error text,
  created_at timestamptz,
  sent_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_permission(auth.uid(), 'settings.read') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane settings.read';
  END IF;

  RETURN QUERY
    SELECT o.id, o.to_email, o.subject, o.context, o.status, o.attempts, o.max_attempts,
           o.last_error, o.created_at, o.sent_at
    FROM public.email_outbox o
    WHERE _status IS NULL OR o.status = _status
    ORDER BY o.created_at DESC
    LIMIT LEAST(GREATEST(_limit, 1), 500);
END;
$$;

-- 2. Statystyki kolejki (liczba wg statusu) -----------------------------------
CREATE OR REPLACE FUNCTION public.email_outbox_stats()
RETURNS TABLE (status text, count bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_permission(auth.uid(), 'settings.read') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane settings.read';
  END IF;

  RETURN QUERY
    SELECT o.status, count(*) FROM public.email_outbox o GROUP BY o.status;
END;
$$;

-- 3. Ponów nieudane wiadomości (pojedynczą lub wszystkie) ----------------------
-- _id = NULL → ponawia wszystkie 'failed'; w przeciwnym razie wskazaną wiadomość.
CREATE OR REPLACE FUNCTION public.retry_failed_emails(_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _count integer;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin')) THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagana rola admin';
  END IF;

  UPDATE public.email_outbox
  SET status = 'pending', attempts = 0, last_error = NULL, updated_at = now()
  WHERE status = 'failed' AND (_id IS NULL OR id = _id);
  GET DIAGNOSTICS _count = ROW_COUNT;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'email.outbox_retried', 'email_outbox', COALESCE(_id::text, 'all'),
    jsonb_build_object('retried', _count));

  RETURN _count;
END;
$$;

REVOKE ALL ON FUNCTION public.list_email_outbox(integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_outbox_stats() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.retry_failed_emails(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.list_email_outbox(integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.email_outbox_stats() TO authenticated;
GRANT EXECUTE ON FUNCTION public.retry_failed_emails(uuid) TO authenticated;

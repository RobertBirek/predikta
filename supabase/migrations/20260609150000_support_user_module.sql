-- Moduł Helpdesk — KROK 2: strona użytkownika /support.
-- Rejestruje user-owy moduł `support` (plugin, wyłączalny razem z support_admin)
-- oraz atomowy RPC zakładania zgłoszenia (temat + pierwsza wiadomość).
-- Tabele, RLS i uprawnienia powstały w 20260609140000_support_module.sql.

-- 1. Moduł user-owy (panel użytkownika) --------------------------------------
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('support', 'Pomoc', 'Zgłoszenia do obsługi: zakładanie i śledzenie własnych zgłoszeń.', 'user', '/support', true, false, 48)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 2. RPC: atomowe założenie zgłoszenia (zgłoszenie + pierwsza wiadomość) -------
CREATE OR REPLACE FUNCTION public.create_support_ticket(_subject text, _body text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Brak uwierzytelnienia';
  END IF;
  IF btrim(COALESCE(_subject, '')) = '' OR btrim(COALESCE(_body, '')) = '' THEN
    RAISE EXCEPTION 'Temat i treść zgłoszenia są wymagane';
  END IF;

  INSERT INTO public.support_tickets (user_id, subject, status, priority)
  VALUES (_uid, btrim(_subject), 'open', 'normal')
  RETURNING id INTO _id;

  INSERT INTO public.support_messages (ticket_id, author_id, body, is_internal)
  VALUES (_id, _uid, btrim(_body), false);

  RETURN _id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_support_ticket(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_support_ticket(text, text) TO authenticated;

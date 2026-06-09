-- Moduł Helpdesk / Zgłoszenia (plugin: support_admin)
-- KROK 1: backend + panel admina. Tabele zgłoszeń (support_tickets) i wątku
-- wiadomości (support_messages, z notatkami wewnętrznymi). Strona użytkownika
-- /support i moduł user-owy zostaną dodane w kroku 2 (osobna migracja).
-- Wzorzec RLS owner-based jak announcements/compliance.

-- 0. Enumy --------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'support_ticket_status') THEN
    CREATE TYPE public.support_ticket_status AS ENUM ('open', 'pending', 'resolved', 'closed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'support_ticket_priority') THEN
    CREATE TYPE public.support_ticket_priority AS ENUM ('low', 'normal', 'high', 'urgent');
  END IF;
END $$;

-- 1. Zgłoszenia ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  status public.support_ticket_status NOT NULL DEFAULT 'open',
  priority public.support_ticket_priority NOT NULL DEFAULT 'normal',
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_tickets_subject_not_blank CHECK (btrim(subject) <> '')
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets(status, updated_at DESC);

-- 2. Wiadomości w wątku (is_internal = notatka widoczna tylko dla obsługi) -----
CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  body text NOT NULL,
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_messages_body_not_blank CHECK (btrim(body) <> '')
);

CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON public.support_messages(ticket_id, created_at);

DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Uprawnienia --------------------------------------------------------------
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('support.read', 'Odczyt zgłoszeń', 'Podgląd wszystkich zgłoszeń helpdesku i wątków wiadomości.', 'Helpdesk'),
  ('support.manage', 'Obsługa zgłoszeń', 'Zmiana statusu, priorytetu, przypisania i odpowiadanie na zgłoszenia.', 'Helpdesk')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id FROM public.permissions WHERE code IN ('support.read', 'support.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id FROM public.permissions WHERE code IN ('support.read', 'support.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- 4. Rejestracja modułu (panel admina; moduł user-owy w kroku 2) --------------
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('support_admin', 'Helpdesk', 'Zgłoszenia użytkowników: statusy, priorytety, przypisania i odpowiedzi.', 'admin', '/admin/settings/support', true, false, 182)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 5. RLS: support_tickets -----------------------------------------------------
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_tickets_read" ON public.support_tickets;
CREATE POLICY "support_tickets_read" ON public.support_tickets
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'support.read')
    OR public.has_permission(auth.uid(), 'support.manage')
  );

-- użytkownik zakłada własne zgłoszenie (zawsze jako otwarte)
DROP POLICY IF EXISTS "support_tickets_insert_own" ON public.support_tickets;
CREATE POLICY "support_tickets_insert_own" ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'open' AND assigned_to IS NULL);

-- zmiany statusu/priorytetu/przypisania: tylko obsługa
DROP POLICY IF EXISTS "support_tickets_manage_update" ON public.support_tickets;
CREATE POLICY "support_tickets_manage_update" ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(), 'support.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'support.manage'));

-- 6. RLS: support_messages ----------------------------------------------------
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

-- odczyt: obsługa widzi wszystko; właściciel zgłoszenia widzi tylko wiadomości
-- nie-wewnętrzne ze swojego wątku
DROP POLICY IF EXISTS "support_messages_read" ON public.support_messages;
CREATE POLICY "support_messages_read" ON public.support_messages
  FOR SELECT TO authenticated
  USING (
    public.has_permission(auth.uid(), 'support.read')
    OR public.has_permission(auth.uid(), 'support.manage')
    OR (
      is_internal = false
      AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid())
    )
  );

-- zapis: autorem jest zalogowany; notatkę wewnętrzną może dodać tylko obsługa;
-- właściciel może pisać tylko w swoim wątku
DROP POLICY IF EXISTS "support_messages_insert" ON public.support_messages;
CREATE POLICY "support_messages_insert" ON public.support_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND (is_internal = false OR public.has_permission(auth.uid(), 'support.manage'))
    AND (
      public.has_permission(auth.uid(), 'support.manage')
      OR EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid())
    )
  );

-- 7. RPC: lista zgłoszeń z danymi zgłaszającego i metrykami wątku --------------
CREATE OR REPLACE FUNCTION public.list_support_tickets(_limit integer DEFAULT 200)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  requester_email text,
  requester_name text,
  subject text,
  status public.support_ticket_status,
  priority public.support_ticket_priority,
  assigned_to uuid,
  assignee_email text,
  message_count bigint,
  last_message_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.has_permission(auth.uid(), 'support.read') OR public.has_permission(auth.uid(), 'support.manage')) THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane support.read';
  END IF;

  RETURN QUERY
    SELECT t.id, t.user_id, ru.email::text,
           btrim(COALESCE(rp.first_name, '') || ' ' || COALESCE(rp.last_name, '')),
           t.subject, t.status, t.priority, t.assigned_to, au.email::text,
           (SELECT count(*) FROM public.support_messages m WHERE m.ticket_id = t.id),
           (SELECT max(m.created_at) FROM public.support_messages m WHERE m.ticket_id = t.id),
           t.created_at, t.updated_at
    FROM public.support_tickets t
    LEFT JOIN auth.users ru ON ru.id = t.user_id
    LEFT JOIN public.profiles rp ON rp.user_id = t.user_id
    LEFT JOIN auth.users au ON au.id = t.assigned_to
    ORDER BY t.updated_at DESC
    LIMIT LEAST(GREATEST(_limit, 1), 1000);
END;
$$;

REVOKE ALL ON FUNCTION public.list_support_tickets(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_support_tickets(integer) TO authenticated;

-- 8. Audyt zmian zgłoszeń -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_support_ticket_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _action text;
  _row public.support_tickets;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _action := 'support.ticket_created'; _row := NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    _action := 'support.ticket_updated'; _row := NEW;
  ELSE
    _action := 'support.ticket_deleted'; _row := OLD;
  END IF;

  IF _actor IS NOT NULL THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (_actor, _action, 'support_ticket', _row.id::text,
      jsonb_build_object('subject', _row.subject, 'status', _row.status, 'priority', _row.priority, 'assigned_to', _row.assigned_to));
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_support_ticket_change ON public.support_tickets;
CREATE TRIGGER trg_audit_support_ticket_change
  AFTER INSERT OR UPDATE OR DELETE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.audit_support_ticket_change();

-- Moduł Cron / Zadania (plugin: jobs_admin)
-- Nadbudowa nad pg_cron: rejestr zadań + RPC owijające cron.schedule/alter_job/unschedule.
-- BEZPIECZEŃSTWO: schemat `cron` NIE jest wystawiony przez PostgREST (PGRST_DB_SCHEMAS),
-- więc klient nie ma do niego dostępu. Cała logika idzie przez RPC SECURITY DEFINER
-- z twardym guardem roli super_admin (planowanie dowolnego polecenia = operacja krytyczna).

-- 0. Rozszerzenie pg_cron (preloadowane w shared_preload_libraries; cron.database_name=postgres)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- 1. Rejestr zadań (źródło prawdy dla UI; powiązany z cron.job przez jobid)
CREATE TABLE IF NOT EXISTS public.scheduled_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  schedule text NOT NULL,
  command text NOT NULL,
  jobid bigint,
  is_enabled boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scheduled_jobs_key_format CHECK (key ~ '^[a-z0-9_.-]+$'),
  CONSTRAINT scheduled_jobs_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT scheduled_jobs_schedule_not_blank CHECK (btrim(schedule) <> ''),
  CONSTRAINT scheduled_jobs_command_not_blank CHECK (btrim(command) <> '')
);

DROP TRIGGER IF EXISTS trg_scheduled_jobs_updated_at ON public.scheduled_jobs;
CREATE TRIGGER trg_scheduled_jobs_updated_at
  BEFORE UPDATE ON public.scheduled_jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. Uprawnienia
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('jobs.read', 'Odczyt zadań', 'Podgląd zaplanowanych zadań cron i historii uruchomień.', 'Zadania'),
  ('jobs.manage', 'Zarządzanie zadaniami', 'Tworzenie, włączanie i usuwanie zadań cron (operacja krytyczna).', 'Zadania')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

-- read: admin + super_admin; manage: tylko super_admin (planowanie poleceń SQL)
INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id FROM public.permissions WHERE code = 'jobs.read'
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id FROM public.permissions WHERE code IN ('jobs.read', 'jobs.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- 3. Rejestracja modułu (plugin, domyślnie włączony, wyłączalny)
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('jobs_admin', 'Cron / Zadania', 'Zaplanowane zadania cykliczne (pg_cron) i historia uruchomień.', 'admin', '/admin/settings/jobs', true, false, 175)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 4. RLS: odczyt dla uprawnionych; zapis WYŁĄCZNIE przez RPC SECURITY DEFINER (brak polityk write)
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scheduled_jobs_read" ON public.scheduled_jobs;
CREATE POLICY "scheduled_jobs_read" ON public.scheduled_jobs
  FOR SELECT TO authenticated
  USING (
    public.has_permission(auth.uid(), 'jobs.read')
    OR public.has_permission(auth.uid(), 'jobs.manage')
  );

-- 5. RPC: zaplanuj/zaktualizuj zadanie (upsert po kluczu) -------------------------
CREATE OR REPLACE FUNCTION public.cron_schedule_job(
  _key text,
  _name text,
  _description text,
  _schedule text,
  _command text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _jid bigint;
  _id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagana rola super_admin';
  END IF;

  -- cron.schedule z nazwą jest idempotentne (aktualizuje istniejące zadanie o tej nazwie)
  _jid := cron.schedule(_key, _schedule, _command);

  INSERT INTO public.scheduled_jobs (key, name, description, schedule, command, jobid, is_enabled, created_by)
  VALUES (_key, _name, COALESCE(_description, ''), _schedule, _command, _jid, true, auth.uid())
  ON CONFLICT (key) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    schedule = EXCLUDED.schedule,
    command = EXCLUDED.command,
    jobid = EXCLUDED.jobid,
    is_enabled = true,
    updated_at = now()
  RETURNING id INTO _id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'job.scheduled', 'scheduled_job', _id::text,
    jsonb_build_object('key', _key, 'schedule', _schedule, 'jobid', _jid));

  RETURN _id;
END;
$$;

-- 6. RPC: włącz/wyłącz zadanie ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.cron_set_job_enabled(_id uuid, _enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _jid bigint;
  _key text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagana rola super_admin';
  END IF;

  SELECT jobid, key INTO _jid, _key FROM public.scheduled_jobs WHERE id = _id;
  IF _jid IS NULL THEN
    RAISE EXCEPTION 'Zadanie nie istnieje lub nie ma powiązanego cron.job';
  END IF;

  PERFORM cron.alter_job(job_id := _jid, active := _enabled);
  UPDATE public.scheduled_jobs SET is_enabled = _enabled, updated_at = now() WHERE id = _id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), CASE WHEN _enabled THEN 'job.enabled' ELSE 'job.disabled' END,
    'scheduled_job', _id::text, jsonb_build_object('key', _key));
END;
$$;

-- 7. RPC: usuń zadanie -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cron_delete_job(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _jid bigint;
  _key text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagana rola super_admin';
  END IF;

  SELECT jobid, key INTO _jid, _key FROM public.scheduled_jobs WHERE id = _id;
  IF _jid IS NOT NULL THEN
    BEGIN
      PERFORM cron.unschedule(_jid);
    EXCEPTION WHEN OTHERS THEN
      -- zadanie mogło już zniknąć z cron.job — usuwamy rejestr mimo to
      NULL;
    END;
  END IF;

  DELETE FROM public.scheduled_jobs WHERE id = _id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'job.deleted', 'scheduled_job', _id::text, jsonb_build_object('key', _key));
END;
$$;

-- 8. RPC: historia uruchomień zadania -------------------------------------------
CREATE OR REPLACE FUNCTION public.list_job_runs(_id uuid, _limit integer DEFAULT 20)
RETURNS TABLE (
  runid bigint,
  status text,
  return_message text,
  start_time timestamptz,
  end_time timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _jid bigint;
BEGIN
  IF NOT (public.has_permission(auth.uid(), 'jobs.read') OR public.has_permission(auth.uid(), 'jobs.manage')) THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane jobs.read';
  END IF;

  SELECT jobid INTO _jid FROM public.scheduled_jobs WHERE id = _id;
  IF _jid IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT d.runid, d.status, d.return_message, d.start_time, d.end_time
    FROM cron.job_run_details d
    WHERE d.jobid = _jid
    ORDER BY d.start_time DESC NULLS LAST
    LIMIT LEAST(GREATEST(_limit, 1), 200);
END;
$$;

REVOKE ALL ON FUNCTION public.cron_schedule_job(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cron_set_job_enabled(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cron_delete_job(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_job_runs(uuid, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.cron_schedule_job(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cron_set_job_enabled(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cron_delete_job(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_job_runs(uuid, integer) TO authenticated;

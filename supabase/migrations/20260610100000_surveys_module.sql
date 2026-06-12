-- Moduł Ankiety (plugin: surveys_admin) — tworzenie i zarządzanie ankietami.
-- Admin: CRUD ankiet + pytania + przegląd odpowiedzi.
-- User: wypełnianie ankiet (jedna odpowiedź na użytkownika na ankietę).
-- 
-- KROK 1: tabele, uprawnienia, RLS, RPC admina.
-- KROK 2: moduł user-owy + RPC do składania odpowiedzi (osobna migracja).

-- 0. Enumy --------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'survey_question_type') THEN
    CREATE TYPE public.survey_question_type AS ENUM ('text', 'single_choice', 'multiple_choice', 'rating');
  END IF;
END $$;

-- 1. Ankiety ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT surveys_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT surveys_dates_check CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_surveys_active ON public.surveys(is_active, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_surveys_created_by ON public.surveys(created_by);

-- 2. Pytania ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.survey_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES public.surveys(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  question_type public.survey_question_type NOT NULL DEFAULT 'text',
  options jsonb DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  required boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT survey_questions_text_not_blank CHECK (btrim(question_text) <> ''),
  CONSTRAINT survey_questions_options_check CHECK (
    (question_type IN ('single_choice', 'multiple_choice') AND jsonb_array_length(COALESCE(options, '[]'::jsonb)) > 0)
    OR (question_type NOT IN ('single_choice', 'multiple_choice'))
  )
);

CREATE INDEX IF NOT EXISTS idx_survey_questions_survey ON public.survey_questions(survey_id, sort_order);

-- 3. Odpowiedzi (jeden zestaw na użytkownika na ankietę) ----------------------
CREATE TABLE IF NOT EXISTS public.survey_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES public.surveys(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT survey_responses_unique_per_user UNIQUE (survey_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_survey_responses_survey ON public.survey_responses(survey_id);
CREATE INDEX IF NOT EXISTS idx_survey_responses_user ON public.survey_responses(user_id);

-- 4. Poszczególne odpowiedzi na pytania ---------------------------------------
CREATE TABLE IF NOT EXISTS public.survey_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES public.survey_responses(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.survey_questions(id) ON DELETE CASCADE,
  answer_text text,
  answer_options jsonb,
  rating_value integer CHECK (rating_value IS NULL OR (rating_value >= 1 AND rating_value <= 5)),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT survey_answers_unique_per_question UNIQUE (response_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_survey_answers_response ON public.survey_answers(response_id);
CREATE INDEX IF NOT EXISTS idx_survey_answers_question ON public.survey_answers(question_id);

-- 5. Trigger updated_at na surveys --------------------------------------------
DROP TRIGGER IF EXISTS trg_surveys_updated_at ON public.surveys;
CREATE TRIGGER trg_surveys_updated_at
  BEFORE UPDATE ON public.surveys
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 6. Uprawnienia --------------------------------------------------------------
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('surveys.read', 'Odczyt ankiet', 'Podgląd wszystkich ankiet i odpowiedzi.', 'Ankiety'),
  ('surveys.manage', 'Zarządzanie ankietami', 'Tworzenie, edycja, publikacja i usuwanie ankiet oraz przegląd odpowiedzi.', 'Ankiety')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id FROM public.permissions WHERE code IN ('surveys.read', 'surveys.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id FROM public.permissions WHERE code IN ('surveys.read', 'surveys.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- 7. Rejestracja modułu admin -------------------------------------------------
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('surveys_admin', 'Ankiety', 'Tworzenie i zarządzanie ankietami: pytania, odpowiedzi, statystyki i eksport CSV.', 'admin', '/admin/settings/surveys', true, false, 185)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 8. RLS: surveys -------------------------------------------------------------
ALTER TABLE public.surveys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "surveys_read" ON public.surveys;
CREATE POLICY "surveys_read" ON public.surveys
  FOR SELECT TO authenticated
  USING (
    is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at > now())
    OR public.has_permission(auth.uid(), 'surveys.read')
    OR public.has_permission(auth.uid(), 'surveys.manage')
  );

DROP POLICY IF EXISTS "surveys_manage" ON public.surveys;
CREATE POLICY "surveys_manage" ON public.surveys
  FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'surveys.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'surveys.manage'));

-- 9. RLS: survey_questions ----------------------------------------------------
ALTER TABLE public.survey_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "survey_questions_read" ON public.survey_questions;
CREATE POLICY "survey_questions_read" ON public.survey_questions
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.surveys s WHERE s.id = survey_id AND (s.is_active = true OR public.has_permission(auth.uid(), 'surveys.read')))
  );

DROP POLICY IF EXISTS "survey_questions_manage" ON public.survey_questions;
CREATE POLICY "survey_questions_manage" ON public.survey_questions
  FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'surveys.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'surveys.manage'));

-- 10. RLS: survey_responses ---------------------------------------------------
ALTER TABLE public.survey_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "survey_responses_read_own" ON public.survey_responses;
CREATE POLICY "survey_responses_read_own" ON public.survey_responses
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'surveys.read')
    OR public.has_permission(auth.uid(), 'surveys.manage')
  );

DROP POLICY IF EXISTS "survey_responses_insert_own" ON public.survey_responses;
CREATE POLICY "survey_responses_insert_own" ON public.survey_responses
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.surveys s WHERE s.id = survey_id AND s.is_active = true)
    AND NOT EXISTS (SELECT 1 FROM public.survey_responses sr WHERE sr.survey_id = survey_id AND sr.user_id = auth.uid())
  );

-- 11. RLS: survey_answers -----------------------------------------------------
ALTER TABLE public.survey_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "survey_answers_read" ON public.survey_answers;
CREATE POLICY "survey_answers_read" ON public.survey_answers
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.survey_responses r WHERE r.id = response_id AND (r.user_id = auth.uid() OR public.has_permission(auth.uid(), 'surveys.read') OR public.has_permission(auth.uid(), 'surveys.manage')))
  );

DROP POLICY IF EXISTS "survey_answers_insert_own" ON public.survey_answers;
CREATE POLICY "survey_answers_insert_own" ON public.survey_answers
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.survey_responses r WHERE r.id = response_id AND r.user_id = auth.uid())
  );

-- 12. RPC: lista ankiet z metrykami dla admina --------------------------------
CREATE OR REPLACE FUNCTION public.list_surveys_with_stats(_limit integer DEFAULT 200)
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  is_active boolean,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid,
  question_count bigint,
  response_count bigint,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.has_permission(auth.uid(), 'surveys.read') OR public.has_permission(auth.uid(), 'surveys.manage')) THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane surveys.read';
  END IF;

  RETURN QUERY
    SELECT
      s.id, s.title, s.description, s.is_active, s.starts_at, s.ends_at,
      s.created_by,
      (SELECT count(*) FROM public.survey_questions q WHERE q.survey_id = s.id),
      (SELECT count(*) FROM public.survey_responses r WHERE r.survey_id = s.id),
      s.created_at, s.updated_at
    FROM public.surveys s
    ORDER BY s.created_at DESC
    LIMIT LEAST(GREATEST(_limit, 1), 1000);
END;
$$;

REVOKE ALL ON FUNCTION public.list_surveys_with_stats(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_surveys_with_stats(integer) TO authenticated;

-- 13. RPC: wyniki ankiety do podglądu -----------------------------------------
CREATE OR REPLACE FUNCTION public.get_survey_results(_survey_id uuid)
RETURNS TABLE (
  question_id uuid,
  question_text text,
  question_type public.survey_question_type,
  sort_order integer,
  total_answers bigint,
  text_answers text,
  choice_counts jsonb,
  rating_avg numeric,
  rating_distribution jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.has_permission(auth.uid(), 'surveys.read') OR public.has_permission(auth.uid(), 'surveys.manage')) THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane surveys.read';
  END IF;

  RETURN QUERY
    WITH stats AS (
      SELECT
        a.question_id,
        count(*)::bigint AS total_answers,
        string_agg(a.answer_text, E'\n---\n' ORDER BY r.submitted_at) FILTER (WHERE a.question_type = 'text') AS text_answers,
        jsonb_object_agg(coalesce(opt.key::text, 'unknown'), opt.cnt) FILTER (WHERE a.question_type IN ('single_choice', 'multiple_choice')) AS choice_counts,
        (avg(a.rating_value) FILTER (WHERE a.question_type = 'rating'))::numeric(3,2) AS rating_avg
      FROM (
        SELECT
          sa.question_id,
          sa.answer_text,
          CASE WHEN sa.answer_options IS NOT NULL THEN jsonb_each(sa.answer_options) END AS opt,
          sa.rating_value,
          sq.question_type,
          r.submitted_at
        FROM public.survey_answers sa
        JOIN public.survey_questions sq ON sq.id = sa.question_id
        JOIN public.survey_responses r ON r.id = sa.response_id
        WHERE sa.question_id IN (SELECT id FROM public.survey_questions WHERE survey_id = _survey_id)
      ) a
      GROUP BY a.question_id
    )
    SELECT
      sq.id, sq.question_text, sq.question_type, sq.sort_order,
      COALESCE(st.total_answers, 0)::bigint,
      st.text_answers,
      COALESCE(st.choice_counts, '{}'::jsonb),
      st.rating_avg,
      COALESCE(rating_dist.dist, '{}'::jsonb)
    FROM public.survey_questions sq
    LEFT JOIN stats st ON st.question_id = sq.id
    LEFT JOIN LATERAL (
      SELECT jsonb_object_agg(rating_val::text, rating_cnt) AS dist
      FROM (
        SELECT sa.rating_value AS rating_val, count(*)::bigint AS rating_cnt
        FROM public.survey_answers sa
        WHERE sa.question_id = sq.id AND sa.rating_value IS NOT NULL
        GROUP BY sa.rating_value
      ) rd
    ) rating_dist ON true
    WHERE sq.survey_id = _survey_id
    ORDER BY sq.sort_order;
END;
$$;

REVOKE ALL ON FUNCTION public.get_survey_results(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_survey_results(uuid) TO authenticated;

-- 14. RPC: eksport CSV odpowiedzi ---------------------------------------------
CREATE OR REPLACE FUNCTION public.export_survey_csv(_survey_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _header text;
  _rows text;
  _q record;
  _cols text[];
BEGIN
  IF NOT (public.has_permission(auth.uid(), 'surveys.read') OR public.has_permission(auth.uid(), 'surveys.manage')) THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane surveys.read';
  END IF;

  -- Budowa nagłówka: user_email + pytania
  _header := 'user_email,submitted_at';

  FOR _q IN SELECT id, question_text FROM public.survey_questions WHERE survey_id = _survey_id ORDER BY sort_order LOOP
    _header := _header || ',' || quote_ident(replace(_q.question_text, ',', ' '));
  END LOOP;

  -- Budowa wierszy
  WITH responses AS (
    SELECT
      r.id AS response_id,
      COALESCE(u.email::text, '') AS user_email,
      r.submitted_at
    FROM public.survey_responses r
    LEFT JOIN auth.users u ON u.id = r.user_id
    WHERE r.survey_id = _survey_id
    ORDER BY r.submitted_at
  ),
  pivoted AS (
    SELECT
      r.response_id,
      r.user_email,
      r.submitted_at,
      jsonb_object_agg(sq.id::text,
        CASE
          WHEN sq.question_type = 'text' THEN to_jsonb(sa.answer_text)
          WHEN sq.question_type = 'rating' THEN to_jsonb(sa.rating_value::text)
          WHEN sq.question_type = 'single_choice' THEN to_jsonb(sa.answer_options->>0)
          WHEN sq.question_type = 'multiple_choice' THEN to_jsonb(
            (SELECT string_agg(val, '; ') FROM jsonb_array_elements_text(sa.answer_options) AS val)
          )
          ELSE '{}'::jsonb
        END
      ) AS answers
    FROM responses r
    CROSS JOIN public.survey_questions sq
    LEFT JOIN public.survey_answers sa ON sa.response_id = r.response_id AND sa.question_id = sq.id
    WHERE sq.survey_id = _survey_id
    GROUP BY r.response_id, r.user_email, r.submitted_at
  )
  SELECT string_agg(
    format('%s,%s,%s',
      quote_literal(user_email),
      quote_literal(submitted_at::text),
      (SELECT string_agg(COALESCE(quote_literal(answers->>(sq.id::text)), ''), ',' ORDER BY sq.sort_order)
       FROM public.survey_questions sq WHERE sq.survey_id = _survey_id)
    ),
    E'\n' ORDER BY submitted_at
  ) INTO _rows
  FROM pivoted;

  RETURN _header || E'\n' || COALESCE(_rows, '');
END;
$$;

REVOKE ALL ON FUNCTION public.export_survey_csv(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.export_survey_csv(uuid) TO authenticated;

-- 15. RPC: odpowiedzi użytkownika na ankietę (do sprawdzenia czy już wypełnił) -
CREATE OR REPLACE FUNCTION public.get_user_survey_response(_survey_id uuid)
RETURNS TABLE (
  response_id uuid,
  answers jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Brak uwierzytelnienia';
  END IF;

  RETURN QUERY
    SELECT r.id AS response_id,
      jsonb_object_agg(sa.question_id::text,
        CASE
          WHEN sq.question_type = 'text' THEN to_jsonb(sa.answer_text)
          WHEN sq.question_type = 'rating' THEN to_jsonb(sa.rating_value)
          WHEN sq.question_type = 'single_choice' THEN sa.answer_options
          WHEN sq.question_type = 'multiple_choice' THEN sa.answer_options
          ELSE '{}'::jsonb
        END
      ) AS answers
    FROM public.survey_responses r
    JOIN public.survey_answers sa ON sa.response_id = r.id
    JOIN public.survey_questions sq ON sq.id = sa.question_id
    WHERE r.survey_id = _survey_id AND r.user_id = _uid
    GROUP BY r.id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_survey_response(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_survey_response(uuid) TO authenticated;

-- 16. Audyt zmian ankiet ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_survey_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _action text;
  _row public.surveys;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _action := 'survey.created'; _row := NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    _action := 'survey.updated'; _row := NEW;
  ELSE
    _action := 'survey.deleted'; _row := OLD;
  END IF;

  IF _actor IS NOT NULL THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (_actor, _action, 'survey', _row.id::text,
      jsonb_build_object('title', _row.title, 'is_active', _row.is_active));
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_survey_change ON public.surveys;
CREATE TRIGGER trg_audit_survey_change
  AFTER INSERT OR UPDATE OR DELETE ON public.surveys
  FOR EACH ROW EXECUTE FUNCTION public.audit_survey_change();

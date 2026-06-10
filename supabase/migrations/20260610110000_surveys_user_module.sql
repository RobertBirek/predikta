-- Moduł Ankiety — KROK 2: strona użytkownika /surveys.
-- Rejestruje user-owy moduł `surveys` (plugin, wyłączalny razem z surveys_admin)
-- oraz atomowy RPC składania odpowiedzi.
-- Tabele, RLS i uprawnienia powstały w 20260610100000_surveys_module.sql.

-- 1. Moduł user-owy (panel użytkownika) --------------------------------------
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('surveys', 'Ankiety', 'Dostępne ankiety do wypełnienia i historia odpowiedzi.', 'user', '/surveys', true, false, 50)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 2. RPC: atomowe złożenie ankiety (odpowiedzi + odpowiedzi na pytania) -------
CREATE OR REPLACE FUNCTION public.submit_survey(
  _survey_id uuid,
  _answers jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _response_id uuid;
  _q record;
  _answer jsonb;
  _answer_text text;
  _answer_options jsonb;
  _rating_value integer;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Brak uwierzytelnienia';
  END IF;

  -- Ankieta musi istnieć i być aktywna
  IF NOT EXISTS (SELECT 1 FROM public.surveys s WHERE s.id = _survey_id AND s.is_active = true) THEN
    RAISE EXCEPTION 'Ankieta nie istnieje lub nie jest aktywna';
  END IF;

  -- Sprawdź czy user już odpowiedział
  IF EXISTS (SELECT 1 FROM public.survey_responses r WHERE r.survey_id = _survey_id AND r.user_id = _uid) THEN
    RAISE EXCEPTION 'Już odpowiedziałeś na tę ankietę';
  END IF;

  -- Walidacja: wszystkie wymagane pytania muszą mieć odpowiedź
  FOR _q IN SELECT id, question_type, required FROM public.survey_questions WHERE survey_id = _survey_id LOOP
    _answer := _answers->(_q.id::text);

    IF _q.required AND (_answer IS NULL OR _answer = 'null'::jsonb) THEN
      RAISE EXCEPTION 'Brak odpowiedzi na wymagane pytanie (id: %)', _q.id;
    END IF;

    IF _answer IS NOT NULL AND _answer != 'null'::jsonb THEN
      CASE _q.question_type
        WHEN 'text' THEN
          IF jsonb_typeof(_answer) <> 'string' OR btrim(_answer#>>'{}') = '' THEN
            RAISE EXCEPTION 'Odpowiedź tekstowa dla pytania % jest nieprawidłowa', _q.id;
          END IF;
        WHEN 'single_choice' THEN
          IF jsonb_typeof(_answer) <> 'string' THEN
            RAISE EXCEPTION 'Odpowiedź wyboru dla pytania % musi być pojedynczym tekstem', _q.id;
          END IF;
        WHEN 'multiple_choice' THEN
          IF jsonb_typeof(_answer) <> 'array' OR jsonb_array_length(_answer) = 0 THEN
            RAISE EXCEPTION 'Odpowiedź wielokrotnego wyboru dla pytania % musi być niepustą tablicą', _q.id;
          END IF;
        WHEN 'rating' THEN
          IF jsonb_typeof(_answer) <> 'number' OR (_answer#>>'{}')::int < 1 OR (_answer#>>'{}')::int > 5 THEN
            RAISE EXCEPTION 'Ocena dla pytania % musi być liczbą 1-5', _q.id;
          END IF;
        ELSE
          RAISE EXCEPTION 'Nieznany typ pytania: %', _q.question_type;
      END CASE;
    END IF;
  END LOOP;

  -- Utwórz response
  INSERT INTO public.survey_responses (survey_id, user_id)
  VALUES (_survey_id, _uid)
  RETURNING id INTO _response_id;

  -- Zapisz odpowiedzi na pytania
  FOR _q IN SELECT id, question_type FROM public.survey_questions WHERE survey_id = _survey_id LOOP
    _answer := _answers->(_q.id::text);

    CONTINUE WHEN _answer IS NULL OR _answer = 'null'::jsonb;

    _answer_text := NULL;
    _answer_options := NULL;
    _rating_value := NULL;

    CASE _q.question_type
      WHEN 'text' THEN
        _answer_text := _answer#>>'{}';
      WHEN 'single_choice' THEN
        _answer_options := jsonb_build_array(_answer#>>'{}');
      WHEN 'multiple_choice' THEN
        _answer_options := _answer;
      WHEN 'rating' THEN
        _rating_value := (_answer#>>'{}')::int;
    END CASE;

    INSERT INTO public.survey_answers (response_id, question_id, answer_text, answer_options, rating_value)
    VALUES (_response_id, _q.id, _answer_text, _answer_options, _rating_value);
  END LOOP;

  RETURN _response_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_survey(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_survey(uuid, jsonb) TO authenticated;

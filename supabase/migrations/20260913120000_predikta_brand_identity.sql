-- Identyfikacja wizualna Predikta: seed domyślnego motywu i palety brandowej.
--
-- Bezpieczeństwo:
-- - legacy seed aktualizujemy wyłącznie, gdy WSZYSTKIE mutowane pola nadal
--   mają historyczne wartości foundation; pojedyncza ręczna zmiana blokuje update;
-- - anon otrzymuje tylko fontFamily aktywnego motywu przez whitelist RPC,
--   nigdy bezpośredni SELECT z branding_themes;
-- - każda faktyczna mutacja seeda jest audytowana jako akcja systemowa,
--   z user_id = NULL (kontrakt od 20260819213000_audit_logs_system_actor.sql).

ALTER TABLE public.branding_settings
  ALTER COLUMN app_name SET DEFAULT 'Predikta';

-- Publiczny kontrakt typografii dla loginu/landingu. Motywy, metadata importu,
-- created_by, kolory i overrides pozostają niedostępne dla anon.
CREATE OR REPLACE FUNCTION public.get_public_branding_theme_typography()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_build_object(
        'fontFamily', COALESCE(typography_json->'fontFamily', '{}'::jsonb)
      )
      FROM public.branding_themes
      WHERE is_default = true
      ORDER BY created_at ASC
      LIMIT 1
    ),
    '{}'::jsonb
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_branding_theme_typography() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_branding_theme_typography() TO anon, authenticated;

DO $$
DECLARE
  _branding_id uuid;
  _theme_id uuid;
  _theme_is_default boolean;
BEGIN
  -- Pełny guard: nie nadpisujemy seeda po nawet częściowej ręcznej personalizacji.
  FOR _branding_id IN
    UPDATE public.branding_settings SET
    app_name = 'Predikta',
    app_description = 'Neutralna platforma analityczno-statystyczna do historii losowań gier liczbowych.',
    primary_color = '#0E7490',
    secondary_color = '#E4EDF5',
    background_color = '#F6F8FB',
    foreground_color = '#0D1526',
    border_color = '#D5DFEA',
    sidebar_color = '#0C1424',
    sidebar_hover_color = '#16203A',
    sidebar_active_color = '#1C2A47',
    sidebar_foreground_color = '#B7C3D6',
    sidebar_foreground_hover_color = '#F2F6FB',
    sidebar_foreground_active_color = '#F2F6FB',
    sidebar_muted_foreground_color = '#7C8BA3',
    destructive_color = '#D93654',
    muted_color = '#E9EEF5',
    chart_1_color = '#0E7490',
    chart_2_color = '#B45309',
    chart_3_color = '#6D5BD0',
    chart_4_color = '#0F8A6A',
    chart_5_color = '#D93654',
    dark_primary_color = '#22D3EE',
    dark_secondary_color = '#1A2438',
    dark_background_color = '#0B1020',
    dark_foreground_color = '#E7ECF5',
    dark_border_color = '#223049',
    dark_sidebar_color = '#070B15',
    dark_sidebar_hover_color = '#101A2E',
    dark_sidebar_active_color = '#16233C',
    dark_sidebar_foreground_color = '#A9B6CB',
    dark_sidebar_foreground_hover_color = '#EDF2F9',
    dark_sidebar_foreground_active_color = '#EDF2F9',
    dark_sidebar_muted_foreground_color = '#6E7D96',
    dark_destructive_color = '#F0506E',
    dark_muted_color = '#182236',
    dark_chart_1_color = '#22D3EE',
    dark_chart_2_color = '#F5A524',
    dark_chart_3_color = '#9D8CFF',
    dark_chart_4_color = '#34D399',
    dark_chart_5_color = '#F0506E',
    default_theme = 'dark'
  WHERE app_name = 'SaaS Starter'
    AND app_description = 'Platforma startowa dla aplikacji SaaS'
    AND primary_color = '#1e293b'
    AND secondary_color = '#64748b'
    AND background_color = '#ffffff'
    AND foreground_color = '#0a0a0a'
    AND border_color = '#e2e8f0'
    AND sidebar_color = '#f8fafc'
    AND sidebar_hover_color = '#f1f5f9'
    AND sidebar_active_color = '#e2e8f0'
    AND sidebar_foreground_color = '#3f3f46'
    AND sidebar_foreground_hover_color = '#0f172a'
    AND sidebar_foreground_active_color = '#0f172a'
    AND sidebar_muted_foreground_color = '#71717a'
    AND destructive_color = '#ef4444'
    AND muted_color = '#f1f5f9'
    AND chart_1_color = '#2563eb'
    AND chart_2_color = '#16a34a'
    AND chart_3_color = '#eab308'
    AND chart_4_color = '#ec4899'
    AND chart_5_color = '#8b5cf6'
    AND dark_primary_color = '#e2e8f0'
    AND dark_secondary_color = '#1e293b'
    AND dark_background_color = '#0a0a0a'
    AND dark_foreground_color = '#f8fafc'
    AND dark_border_color = '#1e293b'
    AND dark_sidebar_color = '#0f172a'
    AND dark_sidebar_hover_color = '#1e293b'
    AND dark_sidebar_active_color = '#334155'
    AND dark_sidebar_foreground_color = '#e4e4e7'
    AND dark_sidebar_foreground_hover_color = '#f8fafc'
    AND dark_sidebar_foreground_active_color = '#f8fafc'
    AND dark_sidebar_muted_foreground_color = '#a1a1aa'
    AND dark_destructive_color = '#7f1d1d'
    AND dark_muted_color = '#1e293b'
    AND dark_chart_1_color = '#3b82f6'
    AND dark_chart_2_color = '#22c55e'
    AND dark_chart_3_color = '#facc15'
    AND dark_chart_4_color = '#f472b6'
    AND dark_chart_5_color = '#a78bfa'
    AND default_theme = 'system'
    RETURNING id
  LOOP
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (
      NULL,
      'branding.system_seeded',
      'branding_settings',
      _branding_id::text,
      jsonb_build_object(
        'system_actor', 'migration',
        'migration_id', '20260913120000_predikta_brand_identity',
        'seed', 'predikta_core',
        'fields', jsonb_build_array('app_name', 'app_description', 'palette', 'default_theme')
      )
    );
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM public.branding_themes WHERE source = 'system' AND name = 'Predikta Core'
  ) THEN
    INSERT INTO public.branding_themes (
      name, description, tokens_json, typography_json, spacing_json,
      overrides_json, source, source_meta, border_radius, box_shadow, is_default
    )
    VALUES (
      'Predikta Core',
      'Domyślna identyfikacja Predikty: atrament, cyjanowy sygnał danych, bursztynowy kontra-akcent.',
      jsonb_build_object(
        'primary_color', '#0E7490',
        'secondary_color', '#E4EDF5',
        'background_color', '#F6F8FB',
        'foreground_color', '#0D1526',
        'border_color', '#D5DFEA',
        'sidebar_color', '#0C1424',
        'sidebar_hover_color', '#16203A',
        'sidebar_active_color', '#1C2A47',
        'sidebar_foreground_color', '#B7C3D6',
        'sidebar_foreground_hover_color', '#F2F6FB',
        'sidebar_foreground_active_color', '#F2F6FB',
        'sidebar_muted_foreground_color', '#7C8BA3',
        'destructive_color', '#D93654',
        'muted_color', '#E9EEF5',
        'chart_1_color', '#0E7490',
        'chart_2_color', '#B45309',
        'chart_3_color', '#6D5BD0',
        'chart_4_color', '#0F8A6A',
        'chart_5_color', '#D93654',
        'dark_primary_color', '#22D3EE',
        'dark_secondary_color', '#1A2438',
        'dark_background_color', '#0B1020',
        'dark_foreground_color', '#E7ECF5',
        'dark_border_color', '#223049',
        'dark_sidebar_color', '#070B15',
        'dark_sidebar_hover_color', '#101A2E',
        'dark_sidebar_active_color', '#16233C',
        'dark_sidebar_foreground_color', '#A9B6CB',
        'dark_sidebar_foreground_hover_color', '#EDF2F9',
        'dark_sidebar_foreground_active_color', '#EDF2F9',
        'dark_sidebar_muted_foreground_color', '#6E7D96',
        'dark_destructive_color', '#F0506E',
        'dark_muted_color', '#182236',
        'dark_chart_1_color', '#22D3EE',
        'dark_chart_2_color', '#F5A524',
        'dark_chart_3_color', '#9D8CFF',
        'dark_chart_4_color', '#34D399',
        'dark_chart_5_color', '#F0506E'
      ),
      jsonb_build_object(
        'fontFamily', jsonb_build_object(
          'sans', 'Inter',
          'heading', 'Space Grotesk',
          'mono', 'JetBrains Mono'
        )
      ),
      '{}'::jsonb,
      '{}'::jsonb,
      'system',
      jsonb_build_object(
        'schema_version', '1.1',
        'original_slug', 'predikta-core',
        'original_name', 'Predikta Core',
        'theme_type', 'paired',
        'target_mode', 'paired-auto',
        'imported_at', now()::text
      ),
      '0.5rem',
      'none',
      NOT EXISTS (SELECT 1 FROM public.branding_themes WHERE is_default)
    )
    RETURNING id, is_default INTO _theme_id, _theme_is_default;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (
      NULL,
      CASE WHEN _theme_is_default THEN 'branding_theme.default_set' ELSE 'branding_theme.system_seeded' END,
      'branding_themes',
      _theme_id::text,
      jsonb_build_object(
        'system_actor', 'migration',
        'migration_id', '20260913120000_predikta_brand_identity',
        'seed', 'predikta_core',
        'is_default', _theme_is_default
      )
    );
  END IF;
END;
$$;

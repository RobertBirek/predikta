INSERT INTO public.app_settings (key, value, description)
VALUES
  ('analytics.gtm_enabled', 'false'::jsonb, 'Google Tag Manager integration enabled'),
  ('analytics.gtm_container_id', '""'::jsonb, 'Google Tag Manager container ID')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_public_analytics_config()
RETURNS TABLE (
  enabled boolean,
  gtm_container_id text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(
      (SELECT (value #>> '{}')::boolean FROM public.app_settings WHERE key = 'analytics.gtm_enabled'),
      false
    ) AS enabled,
    NULLIF(
      COALESCE(
        (SELECT value #>> '{}' FROM public.app_settings WHERE key = 'analytics.gtm_container_id'),
        ''
      ),
      ''
    ) AS gtm_container_id;
$$;

REVOKE ALL ON FUNCTION public.get_public_analytics_config() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_analytics_config() TO anon, authenticated;

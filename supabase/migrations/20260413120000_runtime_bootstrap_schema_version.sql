-- Runtime bootstrap schema version baseline
INSERT INTO public.app_settings (key, value, description)
VALUES (
  'platform.db_schema_version',
  '"2026.04.13"'::jsonb,
  'Minimalna wersja schematu wykorzystywana przez runtime bootstrap'
)
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  description = EXCLUDED.description,
  updated_at = now();

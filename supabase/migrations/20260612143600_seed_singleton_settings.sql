-- Backfill singleton settings rows for already-migrated instances.

INSERT INTO public.analytics_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cookie_consent_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

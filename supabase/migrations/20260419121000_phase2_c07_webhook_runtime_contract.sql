-- Phase 2 C-07: Webhook runtime retry/timeout contract alignment

ALTER TABLE public.webhooks
  ADD COLUMN IF NOT EXISTS timeout_seconds integer NOT NULL DEFAULT 10;

ALTER TABLE public.webhooks
  ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 3;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'webhooks'
      AND column_name = 'timeout_seconds'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'webhooks_timeout_seconds_check'
        AND conrelid = 'public.webhooks'::regclass
    ) THEN
      ALTER TABLE public.webhooks
        ADD CONSTRAINT webhooks_timeout_seconds_check CHECK (timeout_seconds BETWEEN 1 AND 30);
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'webhooks'
      AND column_name = 'retry_count'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'webhooks_retry_count_check'
        AND conrelid = 'public.webhooks'::regclass
    ) THEN
      ALTER TABLE public.webhooks
        ADD CONSTRAINT webhooks_retry_count_check CHECK (retry_count BETWEEN 0 AND 10);
    END IF;
  END IF;
END $$;

ALTER TABLE public.webhook_logs
  ADD COLUMN IF NOT EXISTS attempt_number integer;

ALTER TABLE public.webhook_logs
  ADD COLUMN IF NOT EXISTS is_success boolean;

UPDATE public.webhook_logs
SET attempt_number = 1
WHERE attempt_number IS NULL;

ALTER TABLE public.webhook_logs
  ALTER COLUMN attempt_number SET NOT NULL;

UPDATE public.webhook_logs
SET is_success = success
WHERE is_success IS NULL;

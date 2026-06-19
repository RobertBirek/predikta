ALTER TABLE public.system_modules
  ADD COLUMN IF NOT EXISTS assigned_by uuid,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz;

UPDATE public.system_modules
SET assigned_at = COALESCE(assigned_at, updated_at)
WHERE assigned_at IS NULL;

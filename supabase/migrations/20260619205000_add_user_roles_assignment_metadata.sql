ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS assigned_by uuid,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz;

UPDATE public.user_roles
SET assigned_at = COALESCE(assigned_at, created_at)
WHERE assigned_at IS NULL;

ALTER TABLE public.user_roles
  ALTER COLUMN assigned_at SET DEFAULT now(),
  ALTER COLUMN assigned_at SET NOT NULL;

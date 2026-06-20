ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.user_groups
  ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz;

UPDATE public.user_groups
SET assigned_at = COALESCE(created_at, now())
WHERE assigned_at IS NULL;

ALTER TABLE public.user_groups
  ALTER COLUMN assigned_at SET DEFAULT now(),
  ALTER COLUMN assigned_at SET NOT NULL;

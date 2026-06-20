ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS assigned_by uuid,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz;

ALTER TABLE public.user_roles
  DISABLE TRIGGER trg_prevent_super_admin_role_mutation_by_non_super_admin;

UPDATE public.user_roles
SET assigned_at = COALESCE(assigned_at, created_at)
WHERE assigned_at IS NULL;

ALTER TABLE public.user_roles
  ENABLE TRIGGER trg_prevent_super_admin_role_mutation_by_non_super_admin;

ALTER TABLE public.user_roles
  ALTER COLUMN assigned_at SET DEFAULT now(),
  ALTER COLUMN assigned_at SET NOT NULL;

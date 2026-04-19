-- P0 C-02: profiles model decision and contract hardening
-- Decision (Option B): keep profiles.id as technical UUID PK and keep separate profiles.user_id FK -> auth.users(id).
-- Rationale: existing codebase and RLS policies consistently use user_id as identity bridge to Supabase Auth.
-- Audited usage: src/hooks/useProfile.ts, src/lib/adminUsersApi.ts, supabase/functions/admin-users/index.ts,
-- and profiles RLS policies in 20260402114733_aa95e5c8-fd45-4324-8a4a-88c35435245f.sql.

ALTER TABLE public.profiles
  ALTER COLUMN user_id SET NOT NULL;

DO $$
DECLARE
  _user_id_attnum smallint;
BEGIN
  SELECT attnum
  INTO _user_id_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.profiles'::regclass
    AND attname = 'user_id'
    AND NOT attisdropped
  LIMIT 1;

  IF _user_id_attnum IS NULL THEN
    RAISE EXCEPTION 'profiles.user_id column not found';
  END IF;

  -- Ensure UNIQUE contract on profiles.user_id.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.profiles'::regclass
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1
      AND c.conkey[1] = _user_id_attnum
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);
  END IF;

  -- Ensure FK contract profiles.user_id -> auth.users(id).
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.profiles'::regclass
      AND c.contype = 'f'
      AND c.confrelid = 'auth.users'::regclass
      AND array_length(c.conkey, 1) = 1
      AND c.conkey[1] = _user_id_attnum
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES auth.users(id)
      ON DELETE CASCADE;
  END IF;
END $$;

COMMENT ON TABLE public.profiles IS
  'Option B: technical profile PK (id) + auth bridge (user_id -> auth.users.id).';

COMMENT ON COLUMN public.profiles.id IS
  'Technical profile identifier used across domain relations and internal references.';

COMMENT ON COLUMN public.profiles.user_id IS
  'Supabase Auth user identifier. This column is the canonical bridge to auth.users.';
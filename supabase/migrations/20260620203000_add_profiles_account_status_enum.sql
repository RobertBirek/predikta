DO $$
BEGIN
  CREATE TYPE public.profile_account_status AS ENUM ('active', 'inactive', 'suspended', 'invited');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.profiles
  ALTER COLUMN account_status DROP DEFAULT;

ALTER TABLE public.profiles
  ALTER COLUMN account_status TYPE public.profile_account_status
  USING account_status::text::public.profile_account_status;

ALTER TABLE public.profiles
  ALTER COLUMN account_status SET DEFAULT 'active'::public.profile_account_status;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_account_status_check;

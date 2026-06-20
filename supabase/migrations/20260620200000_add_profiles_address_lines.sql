ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS address_line_1 text DEFAULT '',
  ADD COLUMN IF NOT EXISTS address_line_2 text DEFAULT '';

UPDATE public.profiles
SET address_line_1 = COALESCE(address, '')
WHERE COALESCE(address_line_1, '') = ''
  AND COALESCE(address, '') <> '';

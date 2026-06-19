ALTER TABLE public.audit_logs
  ALTER COLUMN ip_address TYPE inet
  USING NULLIF(ip_address, '')::inet;

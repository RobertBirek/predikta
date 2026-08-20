-- System workers do not impersonate human users in audit_logs.
ALTER TABLE public.audit_logs
  ALTER COLUMN user_id DROP NOT NULL;

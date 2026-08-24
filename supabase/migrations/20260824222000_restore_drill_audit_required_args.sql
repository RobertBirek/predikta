CREATE OR REPLACE FUNCTION public.record_restore_drill_audit(
  _status text, _run_id text, _backup_id_hash text, _stage text, _duration_ms integer, _cleanup_result text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE prior_events integer; prior_started integer; prior_terminal integer; audit_action text;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'record_restore_drill_audit requires service_role'; END IF;
  IF _status IS NULL OR _run_id IS NULL OR _stage IS NULL OR _duration_ms IS NULL OR _cleanup_result IS NULL
    OR _status NOT IN ('started','succeeded','failed') OR _run_id !~ '^[a-f0-9]{32}$'
    OR _stage NOT IN ('preflight','fetch','restore','verify','cleanup')
    OR _cleanup_result NOT IN ('pending','success','failed')
    OR _duration_ms < 0 OR _duration_ms > 14400000
    OR (_backup_id_hash IS NOT NULL AND _backup_id_hash !~ '^[a-f0-9]{64}$')
    OR (_status = 'started' AND NOT (_stage = 'preflight' AND _cleanup_result = 'pending' AND _backup_id_hash IS NULL))
    OR (_status = 'succeeded' AND NOT (_stage = 'cleanup' AND _cleanup_result = 'success' AND _backup_id_hash IS NOT NULL))
    OR (_status = 'failed' AND _cleanup_result = 'pending') THEN
    RAISE EXCEPTION 'restore_drill_invalid_transition';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_run_id, 842021));
  SELECT count(*), count(*) FILTER (WHERE action = 'backup.restore_drill_started'), count(*) FILTER (WHERE action IN ('backup.restore_drill_succeeded','backup.restore_drill_failed'))
    INTO prior_events, prior_started, prior_terminal FROM public.audit_logs WHERE entity_type = 'backup_restore_drill' AND entity_id = _run_id;
  IF (_status = 'started' AND prior_events <> 0)
    OR (_status <> 'started' AND (prior_started <> 1 OR prior_terminal <> 0 OR prior_events <> 1)) THEN RAISE EXCEPTION 'restore_drill_invalid_transition'; END IF;
  audit_action := CASE _status
    WHEN 'started' THEN 'backup.restore_drill_started'
    WHEN 'succeeded' THEN 'backup.restore_drill_succeeded'
    ELSE 'backup.restore_drill_failed'
  END;
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
  VALUES (NULL, audit_action, 'backup_restore_drill', _run_id,
    jsonb_build_object('system_actor','restore_drill_worker','run_id',_run_id,'backup_id_hash',_backup_id_hash,'stage',_stage,'duration_ms',_duration_ms,'cleanup_result',_cleanup_result,'services_tested',false,'storage_files_restored',false,'vault_decryption_tested',false), NULL);
END; $$;
REVOKE ALL ON FUNCTION public.record_restore_drill_audit(text,text,text,text,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_restore_drill_audit(text,text,text,text,integer,text) TO service_role;

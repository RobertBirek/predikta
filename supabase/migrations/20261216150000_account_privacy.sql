begin;
set local lock_timeout = '3s';

-- draw_results is shared. Keep CSV ownership and file names in draw_imports only.
update public.draw_results set raw_payload=raw_payload-'imported_by'-'file'
 where raw_payload ? 'imported_by' and jsonb_typeof(raw_payload)='object';

-- One JSON value: the REST row cap must not silently truncate any collection.
create or replace function public.export_my_data() returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
declare
  uid uuid := auth.uid();
  payload jsonb;
begin
  if uid is null or not exists (
    select from public.profiles p where p.user_id=uid and p.account_status='active' and p.deleted_at is null
  ) then raise insufficient_privilege; end if;

  select jsonb_build_object(
    'version', 2, 'exported_at', now(), 'user_id', uid,
    'user', (select jsonb_build_object('id',id,'email',email,'created_at',created_at) from auth.users where id=uid),
    'profile', (select to_jsonb(p) from public.profiles p where user_id=uid),
    'avatars', array(select name from storage.objects where bucket_id='avatars'
                      and split_part(name,'/',1)=uid::text order by name),
    'roles', array(select role from public.user_roles where user_id=uid),
    'groups', array(select jsonb_build_object('id',g.id,'name',g.name) from public.user_groups ug
                    join public.groups g on g.id=ug.group_id where ug.user_id=uid),
    'workspace_memberships', array(select to_jsonb(w) from public.workspace_memberships w where user_id=uid),
    'notification_preferences', (select value from public.app_settings where key='notif_prefs_'||uid::text),
    'notifications', array(select to_jsonb(n) from public.notifications n where user_id=uid),
    'consents', array(select to_jsonb(c)||jsonb_build_object('type',t.key,'name',t.name)
                      from public.user_consents c join public.consent_types t on c.consent_type_id=t.id where user_id=uid),
    'legal_document_acceptances', array(select to_jsonb(a) from public.legal_document_acceptances a where user_id=uid),
    'registration_age_attestations', array(select to_jsonb(a) from public.registration_age_attestations a where user_id=uid),
    'data_requests', array(select to_jsonb(d)-'handled_by'-'notes' from public.data_requests d where user_id=uid),
    'audit_logs', array(select jsonb_build_object('action',action,'entity_type',entity_type,'created_at',created_at)
                        from public.audit_logs where user_id=uid order by created_at desc),
    'api_keys', array(select to_jsonb(k)-'key_hash'-'created_by' from public.api_keys k where owner_user_id=uid),
    'generated_sets', array(select to_jsonb(s) from public.generated_sets s where user_id=uid),
    'user_draw_journal', array(select to_jsonb(j) from public.user_draw_journal j where user_id=uid),
    'user_draw_favorites', array(select to_jsonb(f) from public.user_draw_favorites f where user_id=uid),
    'user_draw_transactions', array(select to_jsonb(t) from public.user_draw_transactions t where user_id=uid),
    'draw_user_subscriptions', array(select to_jsonb(s) from public.draw_user_subscriptions s where user_id=uid),
    'draw_imports', array(select to_jsonb(i)-'storage_path' from public.draw_imports i where user_id=uid),
    'draw_ai_explanations', array(select to_jsonb(e)-'prompt' from public.draw_ai_explanations e where user_id=uid),
    'announcement_dismissals', array(select to_jsonb(d) from public.announcement_dismissals d where user_id=uid),
    'reviews', array(select to_jsonb(r) from public.reviews r where user_id=uid),
    'support_tickets', array(select to_jsonb(t)-'assigned_to' from public.support_tickets t where user_id=uid),
    'support_messages', array(select to_jsonb(m)-'author_id' from public.support_messages m
                              join public.support_tickets t on m.ticket_id=t.id where t.user_id=uid and not m.is_internal),
    'survey_responses', array(select to_jsonb(r) from public.survey_responses r where user_id=uid),
    'survey_answers', array(select to_jsonb(a) from public.survey_answers a
                            join public.survey_responses r on a.response_id=r.id where r.user_id=uid),
    'payment_transactions', array(select to_jsonb(t)-'raw_payload' from public.payment_transactions t where user_id=uid),
    'payment_subscriptions', array(select to_jsonb(s)-'raw_payload' from public.payment_subscriptions s where user_id=uid),
    'payment_checkout_sessions', array(select to_jsonb(s)-'metadata'-'external_url'-'external_session_id'
                                       from public.payment_checkout_sessions s where user_id=uid),
    'user_plan_entitlements', array(select to_jsonb(e) from public.user_plan_entitlements e where user_id=uid)
  ) into payload;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
    values(uid,'compliance.data_exported','user',uid::text,'{"version":2}');
  return payload;
end $$;

-- Serialize requests for a user, including retries after a lost response.
create or replace function public.request_account_erasure() returns uuid
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  uid uuid := auth.uid();
  rid uuid;
begin
  perform 1 from public.profiles where user_id=uid and account_status='active' and deleted_at is null for update;
  if not found then raise insufficient_privilege; end if;
  select id into rid from public.data_requests where user_id=uid and type='erasure'
    and status in ('pending','processing') order by requested_at limit 1;
  if found then return rid; end if;
  insert into public.data_requests(user_id,type) values(uid,'erasure') returning id into rid;
  -- trg_audit_data_request_insert records the request.
  return rid;
end $$;

-- Only an explicit request through the audited RPC can authorize new erasures.
alter policy data_requests_insert_own on public.data_requests
  with check (user_id=auth.uid() and status='pending' and handled_by is null and type='export');
revoke execute on function public.anonymize_user(uuid) from public, anon, authenticated, service_role;

create or replace function public.guard_erasure_status() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.user_id is distinct from old.user_id or new.type is distinct from old.type or
     (old.type='erasure' and (new.status='completed' or old.status in ('completed','rejected')
      or (old.status='processing' and new.status<>'processing'))) then
    raise check_violation using message='Nie można ręcznie zamknąć ani ponownie otworzyć wniosku o usunięcie.';
  end if;
  return new;
end $$;
drop trigger if exists guard_erasure_status on public.data_requests;
create trigger guard_erasure_status before update of status, user_id, type on public.data_requests
  for each row execute function public.guard_erasure_status();

-- Called by the API twice. Storage is external, so a failed removal leaves a
-- processing request. Recheck the actor, request and remaining files at commit.
create or replace function public.process_account_erasure(actor uuid, rid uuid, finalize boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  req public.data_requests%rowtype;
  files text[];
begin
  if actor is null or not exists(select from public.profiles where user_id=actor
    and account_status='active' and deleted_at is null)
    or public.has_role(actor,'super_admin') is not true
    or public.has_permission(actor,'compliance.manage') is not true
  then raise insufficient_privilege; end if;
  select * into req from public.data_requests where id=rid and type='erasure'
    and status in ('pending','processing') for update;
  if not found or req.user_id=actor or public.has_role(req.user_id,'super_admin') is true then
    raise insufficient_privilege;
  end if;
  perform 1 from auth.users where id=req.user_id for update;
  if not found then raise insufficient_privilege; end if;
  select array(select name from storage.objects where bucket_id='avatars'
    and split_part(name,'/',1)=req.user_id::text order by name) into files;
  -- Branding and backups are shared resources. Resolve ownership before removing any files.
  if exists(select from storage.objects o where
    (to_jsonb(o)->>'owner_id'=req.user_id::text or to_jsonb(o)->>'owner'=req.user_id::text)
    and (bucket_id<>'avatars' or split_part(name,'/',1)<>req.user_id::text)) then
    raise check_violation using message='Wymagany przegląd własności plików.';
  end if;
  if not finalize then
    update public.data_requests set status='processing',handled_by=actor where id=rid;
    insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
      values(actor,'compliance.erasure_started','data_request',rid::text,'{}');
    return jsonb_build_object('user_id',req.user_id,'avatars',files);
  end if;
  if req.status<>'processing' or req.handled_by is distinct from actor or cardinality(files)>0
  then raise check_violation using message='Usuwanie danych nie zostało zakończone.'; end if;

  -- The remaining owner tables, including the request and Auth sessions,
  -- reference auth.users ON DELETE CASCADE. Audit and payment records are retained.
  delete from public.notifications where user_id=req.user_id;
  delete from public.workspace_memberships where user_id=req.user_id;
  delete from public.app_settings where key='notif_prefs_'||req.user_id::text;
  -- Older Auth schemas store a textual user_id without a foreign key.
  delete from auth.refresh_tokens where user_id::text=req.user_id::text;
  delete from auth.users where id=req.user_id;
  if not found or exists(select from public.data_requests where id=rid) then
    raise check_violation using message='Nie usunięto konta.';
  end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
    values(actor,'compliance.account_erased','data_request',rid::text,'{}');
  return '{"erased":true}'::jsonb;
end $$;
revoke all on function public.export_my_data(), public.request_account_erasure(),
  public.process_account_erasure(uuid,uuid,boolean), public.guard_erasure_status() from public, anon, authenticated, service_role;
grant execute on function public.export_my_data(), public.request_account_erasure() to authenticated;
grant execute on function public.process_account_erasure(uuid,uuid,boolean) to service_role;
commit;

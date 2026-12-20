begin;
set local plpgsql.check_asserts = on;
insert into public.contact_submissions(name,email,message) values ('T','t@example.org','test');
insert into public.custom_forms(name,slug) values ('T','private-test');
insert into public.landing_sections(section_type,is_published) values ('draft-test',false);
set local role anon;
do $$
declare t text;
begin
  foreach t in array array['contact_submissions','newsletter_subscribers','custom_form_submissions','page_analytics','section_analytics'] loop
    assert not has_table_privilege('anon','public.'||t,'select'), t;
  end loop;
  assert not exists(select from public.landing_sections where section_type='draft-test');
  assert not has_table_privilege('anon','public.newsletter_subscribers','insert');
  assert not has_table_privilege('anon','public.contact_submissions','insert');
  insert into public.page_analytics(page,event_type,session_id) values ('/','view',gen_random_uuid()::text);
end $$;
set local role authenticated;
do $$
begin
  assert not exists(select from public.contact_submissions);
  assert not exists(select from public.page_analytics);
  assert not exists(select from public.custom_forms);
  assert not has_column_privilege('authenticated','public.newsletter_subscribers','confirmation_token','select');
  assert not has_column_privilege('authenticated','public.newsletter_subscribers','is_confirmed','update');
end $$;
set local role service_role;
do $$
declare token text := gen_random_uuid()::text;
begin
  insert into public.page_analytics(page,event_type,session_id) select '/p'||i,'view','test-session' from generate_series(1,4) i;
  assert (select sessions=2 and views=5 from public.page_counts() where page is null);
  perform public.request_newsletter('n@example.org',token,'https://example.org');
  perform public.request_newsletter('n@example.org',gen_random_uuid()::text,'https://example.org');
  assert (select count(*)=1 from public.email_outbox where to_email='n@example.org' and body_text like '%'||token||'%');
  assert (select not is_confirmed and confirmation_token<>token from public.newsletter_subscribers where email='n@example.org');
  assert not public.confirm_newsletter(gen_random_uuid()::text);
  assert public.confirm_newsletter(token);
  assert not public.confirm_newsletter(token);
end $$;
rollback;

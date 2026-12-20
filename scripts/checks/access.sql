begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000101','admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000102','user@example.invalid'),
 ('00000000-0000-4000-8000-000000000103','reader@example.invalid');
set local request.jwt.claim.role='service_role';
insert into public.user_roles(user_id,role) values
 ('00000000-0000-4000-8000-000000000101','super_admin'),
 ('00000000-0000-4000-8000-000000000103','admin') on conflict do nothing;
insert into public.landing_sections(id,section_type,is_published) values
 ('00000000-0000-4000-8000-000000000123','private-draft',false);
insert into public.contact_submissions(name,email,message) values ('T','t@example.invalid','private');
insert into public.newsletter_subscribers(email) values ('sub@example.invalid');
insert into public.custom_forms(id,name,slug,is_active) values ('00000000-0000-4000-8000-000000000124','T','private-access-test',false);
insert into public.custom_form_submissions(form_id,data) select id,'{}' from public.custom_forms where slug='private-access-test';
insert into public.page_analytics(page,event_type,session_id) values ('/access','view',gen_random_uuid()::text);
insert into public.section_analytics(section_id,event_type) values ('00000000-0000-4000-8000-000000000123','view');
insert into public.draw_sync_jobs(job_type) values ('access');
set local request.jwt.claim.role='authenticated';
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000102';
set local role authenticated;
do $$
begin
  assert not exists(select from public.draw_sync_jobs where job_type='access'),'user sees sync jobs';
  assert not has_function_privilege('authenticated','public.compute_all_draw_statistics()','execute');
  assert not has_function_privilege('anon','public.compute_all_draw_statistics()','execute');
  assert has_function_privilege('service_role','public.compute_all_draw_statistics()','execute');
  assert not exists(select from public.page_counts() where views>0);
  assert not exists(select from public.section_counts());
  assert not exists(select from public.custom_form_submissions);
  assert not exists(select from public.contact_submissions);
  assert not exists(select id from public.newsletter_subscribers);
  assert not exists(select from public.custom_forms);
  assert not exists(select from public.public_forms where slug='private-access-test');
  begin
    insert into public.reviews(user_id,rating,content,is_published) values(auth.uid(),5,'Published',true);
    raise exception 'user published directly';
  exception when insufficient_privilege then null;
  end;
  insert into public.reviews(user_id,rating,content) values(auth.uid(),4,'Pending');
  assert (select count(*)=1 from public.reviews where content='Pending');
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000101';
do $$ begin
  assert exists(select from public.page_counts() where page='/access' and views=1),'super_admin aggregate';
  assert exists(select from public.section_counts() where views=1);
  assert exists(select from public.custom_form_submissions);
  assert exists(select from public.contact_submissions);
  assert exists(select id from public.newsletter_subscribers);
  update public.custom_forms set name='Saved' where slug='private-access-test';
  assert found,'super_admin write';
end $$;
reset role;
set local request.jwt.claim.role='service_role';
insert into public.role_permissions(role,permission_id) select 'admin',id from public.permissions where code='settings.read'
  on conflict do nothing;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000103';
set local request.jwt.claim.role='authenticated';
set local role authenticated;
do $$ begin
  assert exists(select from public.draw_sync_jobs where job_type='access');
  assert public.has_permission(auth.uid(),'settings.read');
  assert not public.has_permission(auth.uid(),'settings.manage');
  assert exists(select from public.landing_sections where section_type='private-draft');
  assert exists(select from public.custom_forms where name='Saved');
  assert exists(select from public.custom_form_submissions);
  assert exists(select from public.contact_submissions);
  assert exists(select id from public.newsletter_subscribers);
  assert exists(select from public.page_counts() where page='/access' and views=1);
  assert exists(select from public.section_counts() where views=1);
  assert exists(select from public.reviews where content='Pending');
  begin
    insert into public.custom_form_submissions(form_id,data) values ('00000000-0000-4000-8000-000000000124','{}');
    raise exception 'reader submitted to an inactive form';
  exception when insufficient_privilege then null;
  end;
  update public.reviews set is_published=true where content='Pending';
  assert not found,'reader moderated';
  update public.landing_sections set is_published=true where section_type='private-draft';
  assert not found,'reader published';
  delete from public.custom_forms where slug='private-access-test';
  assert not found,'reader deleted form';
  delete from public.custom_form_submissions;
  assert not found,'reader deleted submissions';
  update public.contact_submissions set is_read=true;
  assert not found,'reader changed contact';
  update public.newsletter_subscribers set is_active=false;
  assert not found,'reader changed newsletter';
  begin
    insert into public.blog_categories(name,slug) values ('T','reader');
    raise exception 'reader inserted category';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local request.jwt.claim.role='service_role';
insert into public.role_permissions(role,permission_id) select 'admin',id from public.permissions where code='settings.manage';
delete from public.role_permissions where role='admin' and permission_id=(select id from public.permissions where code='draws.sync');
set local request.jwt.claim.role='authenticated';
set local role authenticated;
do $$ begin
  assert not exists(select from public.draw_sync_jobs where job_type='access'),'revoked sync';
  update public.reviews set is_published=true where content='Pending';
  assert found,'manager moderation';
  update public.landing_sections set is_published=true where section_type='private-draft';
  assert found,'manager publishing';
  update public.contact_submissions set is_read=true;
  assert found;
  update public.newsletter_subscribers set is_active=false;
  assert found;
  delete from public.custom_form_submissions;
  assert found;
end $$;
rollback;

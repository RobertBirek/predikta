-- Publiczne formularze nie udostępniają historii ani pól administracyjnych.
revoke all on public.contact_submissions, public.newsletter_subscribers, public.custom_form_submissions,
  public.page_analytics, public.section_analytics from anon, public;
revoke all on public.newsletter_subscribers, public.page_analytics, public.section_analytics from authenticated;
revoke insert, truncate on public.contact_submissions, public.custom_form_submissions from authenticated;
grant select(id,email,is_active,is_confirmed,created_at),update(is_active) on public.newsletter_subscribers to authenticated;
grant select on public.page_analytics, public.section_analytics to authenticated;
grant insert(page,event_type,session_id) on public.page_analytics to anon,authenticated;
grant insert(section_id,event_type) on public.section_analytics to anon,authenticated;
grant insert(form_id,data) on public.custom_form_submissions to anon,authenticated;
drop policy if exists contact_submissions_select on public.contact_submissions;
drop policy if exists contact_submissions_insert_public on public.contact_submissions;
drop policy if exists newsletter_subscribers_select on public.newsletter_subscribers;
drop policy if exists newsletter_subscribers_insert_public on public.newsletter_subscribers;
drop policy if exists custom_form_submissions_select on public.custom_form_submissions;
drop policy if exists custom_forms_select on public.custom_forms;
drop policy if exists auto_reply_templates_select on public.auto_reply_templates;
drop policy if exists section_versions_select on public.section_versions;
drop policy if exists ab_tests_select on public.landing_ab_tests;
drop policy if exists reviews_select_admin on public.reviews;
alter policy reviews_insert_own on public.reviews with check (auth.uid()=user_id and not is_published);
alter policy page_analytics_select on public.page_analytics to authenticated using (public.has_permission(auth.uid(),'settings.read'));
alter policy section_analytics_select on public.section_analytics to authenticated using (public.has_permission(auth.uid(),'settings.read'));
alter policy page_analytics_insert on public.page_analytics with check (
  event_type in ('view','click') and length(page) between 1 and 150 and page like '/%'
  and page !~ '[?#@]' and page not like '/newsletter/confirm/%'
  and session_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$');
alter policy section_analytics_insert on public.section_analytics with check (
  event_type in ('view','click') and exists(select from public.landing_sections s where s.id=section_id and s.is_published));
alter policy landing_sections_select_public on public.landing_sections using (
  is_published and (publish_at is null or publish_at<=now()) and coalesce(password_hash,'')=''
  and (coalesce(auth_visibility,'all')='all' or (auth_visibility='logged_in' and auth.uid() is not null)
       or (auth_visibility='logged_out' and auth.uid() is null)));

-- Polityki ALL z czerwca obejmowały także odczyt szkiców i nadpisywanie konfiguracji.
do $$
declare p record;
begin
  for p in select tablename,policyname from pg_policies
    where schemaname='public' and cmd='ALL' and policyname like '%\_all\_admin' and tablename in (
      'landing_sections','landing_section_types','landing_section_templates','landing_menu','section_versions',
      'blog_posts','blog_categories','blog_tags','blog_post_tags','seo_settings','analytics_settings',
      'reviews','cookie_consent_settings','landing_ab_tests','redirect_rules','error_pages','announcement_bar',
      'custom_forms','live_chat_settings','auto_reply_templates','reusable_blocks')
  loop
    execute format('alter policy %I on public.%I to authenticated using (public.has_permission(auth.uid(),''settings.read''))
       with check (public.has_permission(auth.uid(),''settings.read''))',p.policyname,p.tablename);
    execute format('revoke truncate on public.%I from anon,authenticated',p.tablename);
  end loop;
end $$;

-- Widok udostępnia tylko treść aktywnego formularza, bez adresów i webhooków.
create or replace view public.public_forms with (security_barrier=true) as
  select id,slug,name,fields,submit_button_text,success_message,is_active from public.custom_forms where is_active;
revoke all on public.public_forms from public,anon,authenticated;
grant select on public.public_forms to anon,authenticated;
alter policy custom_form_submissions_insert on public.custom_form_submissions with check (
  jsonb_typeof(data)='object' and octet_length(data::text)<=32768
  and exists(select from public.public_forms f where f.id=form_id));

alter table public.newsletter_subscribers add column if not exists confirmation_expires_at timestamptz;
alter table public.newsletter_subscribers alter column is_confirmed set default false;
-- Stare tokeny były dostępne publicznie. Nie mogą potwierdzać zapisu.
update public.newsletter_subscribers set confirmation_token=null where confirmation_expires_at is null;
create or replace function public.request_newsletter(_email text,_token text,_origin text)
returns void language plpgsql set search_path='' as $$
begin
  insert into public.newsletter_subscribers(email,is_confirmed,confirmation_token,confirmation_expires_at)
  values(_email,false,encode(sha256(convert_to(_token,'UTF8')),'hex'),now()+interval '24 hours')
  on conflict(email) do update set confirmation_token=excluded.confirmation_token,
    confirmation_expires_at=excluded.confirmation_expires_at
  where not newsletter_subscribers.is_confirmed and newsletter_subscribers.is_active
    and coalesce(newsletter_subscribers.confirmation_expires_at, '-infinity') <= now();
  if found then
    insert into public.email_outbox(to_email,subject,body_text,context)
      values(_email,'Potwierdź zapis do newslettera Predikty',
        'Link jest ważny 24 godziny. Jeśli nie prosisz o zapis, zignoruj wiadomość.'||E'\n'||_origin||'/newsletter/confirm#'||_token,'newsletter');
  end if;
end $$;
create or replace function public.confirm_newsletter(_token text)
returns boolean language plpgsql set search_path='' as $$
begin
  update public.newsletter_subscribers set is_confirmed=true,confirmation_token=null,confirmation_expires_at=null
    where confirmation_token=encode(sha256(convert_to(_token,'UTF8')),'hex')
      and confirmation_expires_at>now() and is_active and not is_confirmed;
  if not found then return false; end if;
  insert into public.admin_notifications(type,title,link) values('info','Potwierdzono zapis do newslettera','/admin/newsletter');
  return true;
end $$;
revoke all on function public.request_newsletter(text,text,text),public.confirm_newsletter(text) from public,anon,authenticated;
grant execute on function public.request_newsletter(text,text,text),public.confirm_newsletter(text) to service_role;

create or replace function public.queue_contact_reply() returns trigger language plpgsql set search_path='' as $$
begin
  insert into public.admin_notifications(type,title,link) values('info','Nowe zgłoszenie kontaktowe','/admin/contact-submissions');
  if new.email<>'' then
    insert into public.email_outbox(to_email,subject,body_text,context)
      select new.email,subject,body,'contact:'||new.id from public.auto_reply_templates where id and is_active;
  end if;
  return new;
end $$;
drop trigger if exists queue_contact_reply on public.contact_submissions;
create trigger queue_contact_reply after insert on public.contact_submissions for each row execute function public.queue_contact_reply();
create or replace function public.mark_contact_reply() returns trigger language plpgsql set search_path='' as $$
begin
  update public.contact_submissions set auto_reply_sent=true where 'contact:'||id=new.context;
  return new;
end $$;
drop trigger if exists mark_contact_reply on public.email_outbox;
create trigger mark_contact_reply after update of status on public.email_outbox for each row
  when (new.status='sent' and new.context like 'contact:%') execute function public.mark_contact_reply();

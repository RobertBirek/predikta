-- Świeża baza nie ma ustawień z kreatora. Samo settings.branding nie
-- upoważnia do zarządzania treścią ani danymi z formularzy.
insert into public.permissions(code,name,category,description) values
  ('settings.read','Odczyt ustawień','Ustawienia','Podgląd ustawień i danych administracyjnych.'),
  ('settings.manage','Zarządzanie treścią i formularzami','Ustawienia',
   'Edycja treści, moderacja opinii, obsługa formularzy i automatyzacji. Wymaga settings.read.')
on conflict(code) do nothing;
insert into public.role_permissions(role,permission_id)
select 'super_admin',id from public.permissions where code in ('settings.read','settings.manage')
on conflict(role,permission_id) do nothing;

-- SELECT z własnej opinii obejmuje także RETURNING po dodaniu. Publikacja
-- pozostaje odrębną operacją moderatora.
create policy reviews_select_own on public.reviews for select to authenticated using (user_id=auth.uid());

do $$
declare
  p record;
  t text;
  can_write constant text := 'public.has_permission(auth.uid(),''settings.read'')
                              and public.has_permission(auth.uid(),''settings.manage'')';
begin
  for p in select tablename,policyname from pg_policies
    where schemaname='public' and cmd='ALL' and policyname like '%\_all\_admin' and tablename in (
      'landing_sections','landing_section_types','landing_section_templates','landing_menu','section_versions',
      'blog_posts','blog_categories','blog_tags','blog_post_tags','seo_settings','analytics_settings',
      'reviews','cookie_consent_settings','landing_ab_tests','redirect_rules','error_pages','announcement_bar',
      'custom_forms','live_chat_settings','auto_reply_templates','reusable_blocks')
  loop
    execute format('create policy settings_admin_read on public.%I for select to authenticated
      using (public.has_permission(auth.uid(),''settings.read''))',p.tablename);
    execute format('alter policy %I on public.%I to authenticated using (%s) with check (%s)',
      p.policyname,p.tablename,can_write,can_write);
  end loop;

  -- Polityki permissive łączą się przez OR. Dla zgłoszeń pozostaje jedynie
  -- zwalidowany INSERT do aktywnego formularza; kontakt i zapisy obsługuje API.
  foreach t in array array['contact_submissions','newsletter_subscribers','custom_form_submissions',
                            'admin_notifications','webhook_automations','webhook_automation_logs']
  loop
    execute format('revoke truncate on public.%I from public,anon,authenticated',t);
    if t in ('contact_submissions','newsletter_subscribers','custom_form_submissions') then
      execute format('drop policy %I on public.%I',t||'_admin_write',t);
    else
      execute format('alter policy %I on public.%I with check (%s)',t||'_admin_write',t,can_write);
    end if;
    execute format('alter policy %I on public.%I using (%s) with check (%s)',t||'_admin_update',t,can_write,can_write);
    execute format('alter policy %I on public.%I using (%s)',t||'_admin_delete',t,can_write);
  end loop;
end $$;

-- ============================================================================
-- Harden public RLS policies for landing and automation tables
-- Replaces unsafe FOR ALL USING (true) WITH CHECK (true) with minimum-privilege
-- policies gated by permission checks.
-- ============================================================================

-- 1. contact_submissions — keep public SELECT + INSERT; gate admin to settings.read
-- ---------------------------------------------------------------------------
drop policy if exists "contact_submissions_all_admin" on contact_submissions;

create policy "contact_submissions_select"
  on contact_submissions for select
  using (true);

create policy "contact_submissions_admin_read"
  on contact_submissions for select
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

create policy "contact_submissions_admin_write"
  on contact_submissions for insert
  to authenticated
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "contact_submissions_admin_update"
  on contact_submissions for update
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "contact_submissions_admin_delete"
  on contact_submissions for delete
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

-- 2. newsletter_subscribers — keep public SELECT + INSERT; gate admin to settings.read
-- ---------------------------------------------------------------------------
drop policy if exists "newsletter_subscribers_all_admin" on newsletter_subscribers;

create policy "newsletter_subscribers_select"
  on newsletter_subscribers for select
  using (true);

create policy "newsletter_subscribers_admin_read"
  on newsletter_subscribers for select
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

create policy "newsletter_subscribers_admin_write"
  on newsletter_subscribers for insert
  to authenticated
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "newsletter_subscribers_admin_update"
  on newsletter_subscribers for update
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "newsletter_subscribers_admin_delete"
  on newsletter_subscribers for delete
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

-- 3. admin_notifications — no public access; gate to settings.read
-- ---------------------------------------------------------------------------
drop policy if exists "admin_notifications_all" on admin_notifications;

create policy "admin_notifications_admin_read"
  on admin_notifications for select
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

create policy "admin_notifications_admin_write"
  on admin_notifications for insert
  to authenticated
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "admin_notifications_admin_update"
  on admin_notifications for update
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "admin_notifications_admin_delete"
  on admin_notifications for delete
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

-- 4. custom_form_submissions — keep public SELECT + INSERT for form submissions;
--    gate admin read/write to settings.read
-- ---------------------------------------------------------------------------
drop policy if exists "custom_form_submissions_all_admin" on custom_form_submissions;

create policy "custom_form_submissions_insert"
  on custom_form_submissions for insert
  with check (true);

create policy "custom_form_submissions_admin_read"
  on custom_form_submissions for select
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

create policy "custom_form_submissions_admin_write"
  on custom_form_submissions for insert
  to authenticated
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "custom_form_submissions_admin_update"
  on custom_form_submissions for update
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "custom_form_submissions_admin_delete"
  on custom_form_submissions for delete
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

-- 5. webhook_automations — no public access; gate admin to settings.read
--    Webhook targets/headers/secrets are sensitive; drop public select.
-- ---------------------------------------------------------------------------
drop policy if exists "webhook_automations_select" on webhook_automations;
drop policy if exists "webhook_automations_all_admin" on webhook_automations;

create policy "webhook_automations_admin_read"
  on webhook_automations for select
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automations_admin_write"
  on webhook_automations for insert
  to authenticated
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automations_admin_update"
  on webhook_automations for update
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automations_admin_delete"
  on webhook_automations for delete
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

-- 6. webhook_automation_logs — no public access; gate admin to settings.read
--    Logs may contain payloads; drop public select.
-- ---------------------------------------------------------------------------
drop policy if exists "webhook_automation_logs_select" on webhook_automation_logs;
drop policy if exists "webhook_automation_logs_all_admin" on webhook_automation_logs;

create policy "webhook_automation_logs_admin_read"
  on webhook_automation_logs for select
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automation_logs_admin_write"
  on webhook_automation_logs for insert
  to authenticated
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automation_logs_admin_update"
  on webhook_automation_logs for update
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automation_logs_admin_delete"
  on webhook_automation_logs for delete
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'));

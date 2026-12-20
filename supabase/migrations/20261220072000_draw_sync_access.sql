alter policy "Authenticated users can read draw_sync_jobs" on public.draw_sync_jobs
  to authenticated using (public.has_permission(auth.uid(),'draws.sync'));
-- Zadanie i jego wynik zapisuje serwer po sprawdzeniu uprawnień.
drop policy "Admin and service_role can manage draw_sync_jobs" on public.draw_sync_jobs;
revoke insert,update,delete,truncate on public.draw_sync_jobs from public,anon,authenticated;
revoke all on function public.compute_all_draw_statistics() from public,anon,authenticated;
grant execute on function public.compute_all_draw_statistics() to service_role;

begin;
set local plpgsql.check_asserts=on;
do $$
begin
  assert (select count(*)=1 and not bool_or(is_enabled) from public.ad_settings);
  begin
    insert into public.ad_settings default values;
    raise exception 'multiple configurations';
  exception when unique_violation then null;
  end;
end $$;
rollback;

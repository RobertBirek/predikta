begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000022','journal@example.invalid');
set local request.jwt.claim.role='authenticated';
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000022';
set local role authenticated;
do $$
declare game uuid:=(select id from public.draw_games where key='lotto');
  ticket uuid;
begin
  begin
    insert into public.user_draw_journal(user_id,game_id,title,main_numbers) values (auth.uid(),game,'Test','{1,1,3,4,5,6}');
    raise exception 'powtórzenie liczby';
  exception when check_violation then null; end;
  begin
    insert into public.user_draw_journal(user_id,game_id,title,main_numbers,cost) values (auth.uid(),game,'Test','{1,2,3,4,5,6}',-1);
    raise exception 'ujemny koszt';
  exception when check_violation then null; end;
  insert into public.generated_sets(user_id,game_id,generation_mode,main_numbers) values(auth.uid(),game,'manual','{1,2,3,4,5,6}') returning id into ticket;
  assert not has_column_privilege('authenticated','public.generated_sets','created_at','insert');
  assert not has_column_privilege('authenticated','public.generated_sets','generation_mode','update');
  update public.generated_sets set notify_min_hits=3,notify_from=now() where id=ticket;
  begin
    insert into public.user_draw_journal(user_id,game_id,title,main_numbers,tags)
    values(auth.uid(),game,'Test','{1,2,3,4,5,7}',jsonb_build_array('ticket:'||ticket));
    raise exception 'niezgodne liczby';
  exception when check_violation then null; end;
  insert into public.user_draw_journal(user_id,game_id,title,main_numbers,tags)
    values(auth.uid(),game,'Test','{1,2,3,4,5,6}',jsonb_build_array('ticket:'||ticket));
  begin
    insert into public.user_draw_transactions(user_id,category,type,amount) values(auth.uid(),'deposit','deposit',0);
    raise exception 'zerowa wpłata';
  exception when check_violation then null; end;
end $$;
rollback;

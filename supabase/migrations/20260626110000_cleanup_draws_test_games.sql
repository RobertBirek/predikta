-- Cleanup stale test games left over from earlier seed experiments.
-- Keep only the supported production draw set.

begin;

delete from public.draw_results
where game_id in (
  select id
  from public.draw_games
  where key in ('game-a', 'game-b', 'game-c')
);

delete from public.draw_games
where key in ('game-a', 'game-b', 'game-c');

commit;

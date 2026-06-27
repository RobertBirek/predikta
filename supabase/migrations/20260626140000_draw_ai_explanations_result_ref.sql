-- Link draw AI explanations to historical draw results as well as generated sets.

alter table public.draw_ai_explanations
  add column if not exists draw_result_id uuid references public.draw_results(id) on delete set null;

create index if not exists idx_draw_ai_explanations_result on public.draw_ai_explanations (draw_result_id, created_at desc);
create index if not exists idx_draw_ai_explanations_set on public.draw_ai_explanations (generated_set_id, created_at desc);

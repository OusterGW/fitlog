-- FitLog: 03_progress_logs.sql
-- Замеры прогресса (вес, максимум подтягиваний, выполненные подходы, тоннаж, фото)

create table if not exists public.progress_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null default current_date,
  weight_kg numeric(5,2),
  pullups_max integer,
  completed_sets integer not null default 0,
  volume_kg numeric(8,1) not null default 0,
  photo_url text,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.progress_logs add column if not exists completed_sets integer not null default 0;
alter table public.progress_logs add column if not exists volume_kg numeric(8,1) not null default 0;

create index if not exists progress_logs_user_date_idx
  on public.progress_logs (user_id, log_date desc, created_at desc);

alter table public.progress_logs enable row level security;

drop policy if exists "Users manage own progress_logs" on public.progress_logs;
create policy "Users manage own progress_logs" on public.progress_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.progress_logs to authenticated;

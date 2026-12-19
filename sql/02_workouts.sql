-- FitLog: 02_workouts.sql
-- Таблицы тренировочных дней (workout_days) и упражнений (exercises) с индексами и RLS

create table if not exists public.workout_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  focus text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists workout_days_user_sort_idx
  on public.workout_days (user_id, sort_order, created_at);

alter table public.workout_days enable row level security;

drop policy if exists "Users manage own workout_days" on public.workout_days;
create policy "Users manage own workout_days" on public.workout_days
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day_id uuid not null references public.workout_days(id) on delete cascade,
  name text not null,
  muscle_group text not null default 'Спина',
  target_sets integer not null default 3,
  target_reps text not null default '8-12',
  rest_sec integer not null default 90,
  sort_order integer not null default 0,
  sets_data jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists exercises_user_day_sort_idx
  on public.exercises (user_id, day_id, sort_order, created_at);

alter table public.exercises enable row level security;

drop policy if exists "Users manage own exercises" on public.exercises;
drop policy if exists "Users select own exercises" on public.exercises;
drop policy if exists "Users insert own exercises" on public.exercises;
drop policy if exists "Users update own exercises" on public.exercises;
drop policy if exists "Users delete own exercises" on public.exercises;

create policy "Users select own exercises" on public.exercises
  for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own exercises" on public.exercises
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.workout_days d
      where d.id = day_id and d.user_id = auth.uid()
    )
  );

create policy "Users update own exercises" on public.exercises
  for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.workout_days d
      where d.id = day_id and d.user_id = auth.uid()
    )
  );

create policy "Users delete own exercises" on public.exercises
  for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.workout_days to authenticated;
grant select, insert, update, delete on public.exercises to authenticated;

-- Схема базы данных FitLog для Supabase (PostgreSQL + RLS + Storage)
-- Безопасна для повторного запуска

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Атлет',
  role_badge text not null default 'Атлет',
  avatar_url text,
  height_cm integer default 183,
  updated_at timestamptz default now()
);

alter table public.profiles enable row level security;
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);
drop policy if exists "Users can upsert own profile" on public.profiles;
create policy "Users can upsert own profile" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);

create table if not exists public.workout_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  focus text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz default now()
);

alter table public.workout_days enable row level security;
drop policy if exists "Users manage own workout_days" on public.workout_days;
create policy "Users manage own workout_days" on public.workout_days for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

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
  created_at timestamptz default now()
);

alter table public.exercises enable row level security;
drop policy if exists "Users manage own exercises" on public.exercises;
create policy "Users manage own exercises" on public.exercises for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.progress_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null default current_date,
  weight_kg numeric(5,2),
  pullups_max integer,
  completed_sets integer not null default 0,
  volume_kg numeric(8,1) not null default 0,
  photo_url text,
  note text default '',
  created_at timestamptz default now()
);

alter table public.progress_logs add column if not exists completed_sets integer not null default 0;
alter table public.progress_logs add column if not exists volume_kg numeric(8,1) not null default 0;

alter table public.progress_logs enable row level security;
drop policy if exists "Users manage own progress_logs" on public.progress_logs;
create policy "Users manage own progress_logs" on public.progress_logs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  description text not null,
  app_version text default '1.0.0',
  created_at timestamptz default now()
);

alter table public.bug_reports enable row level security;
drop policy if exists "Users can insert bug_reports" on public.bug_reports;
create policy "Users can insert bug_reports" on public.bug_reports for insert with check (auth.uid() = user_id);

-- Storage bucket для аватаров и фото прогресса
insert into storage.buckets (id, name, public) values ('fitlog-media', 'fitlog-media', true)
on conflict (id) do nothing;

drop policy if exists "Authenticated users upload media" on storage.objects;
create policy "Authenticated users upload media" on storage.objects for insert
  to authenticated with check (bucket_id = 'fitlog-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Public read fitlog media" on storage.objects;
create policy "Public read fitlog media" on storage.objects for select
  to public using (bucket_id = 'fitlog-media');


-- Права доступа для роли authenticated (обязательно для работы RLS)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.workout_days to authenticated;
grant select, insert, update, delete on public.exercises to authenticated;
grant select, insert, update, delete on public.progress_logs to authenticated;
grant insert on public.bug_reports to authenticated;

-- FitLog: 06_notifications.sql
-- Таблицы push_subscriptions и workout_reminders для напоминаний о тренировках (идемпотентно)

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_id text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_updated_idx
  on public.push_subscriptions (user_id, updated_at desc);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users select own push_subscriptions" on public.push_subscriptions;
drop policy if exists "Users insert own push_subscriptions" on public.push_subscriptions;
drop policy if exists "Users update own push_subscriptions" on public.push_subscriptions;
drop policy if exists "Users delete own push_subscriptions" on public.push_subscriptions;

create policy "Users select own push_subscriptions" on public.push_subscriptions
  for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own push_subscriptions" on public.push_subscriptions
  for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own push_subscriptions" on public.push_subscriptions
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own push_subscriptions" on public.push_subscriptions
  for delete to authenticated
  using (auth.uid() = user_id);

create table if not exists public.workout_reminders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  days_of_week smallint[] not null default '{1,3,5}',
  reminder_time text not null default '19:00' check (reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text not null default 'UTC',
  message text not null default 'Время тренировки! Открой FitLog и отметь подходы.',
  last_sent_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists workout_reminders_enabled_idx
  on public.workout_reminders (enabled)
  where enabled = true;

alter table public.workout_reminders enable row level security;

drop policy if exists "Users select own workout_reminders" on public.workout_reminders;
drop policy if exists "Users insert own workout_reminders" on public.workout_reminders;
drop policy if exists "Users update own workout_reminders" on public.workout_reminders;
drop policy if exists "Users delete own workout_reminders" on public.workout_reminders;

create policy "Users select own workout_reminders" on public.workout_reminders
  for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own workout_reminders" on public.workout_reminders
  for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own workout_reminders" on public.workout_reminders
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own workout_reminders" on public.workout_reminders
  for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.workout_reminders to authenticated;

-- ---------------------------------------------------------------------------
-- Опционально: расписание pg_cron + pg_net для фоновой отправки напоминаний
-- Предварительно:
--   1. Задеплойте Edge Function `send-workout-reminders`
--   2. Задайте секреты в Supabase: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET
--   3. Включите расширения pg_cron и pg_net (Database -> Extensions)
--
-- select cron.schedule(
--   'fitlog-workout-reminders',
--   '*/5 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-workout-reminders',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', '<CRON_SECRET>'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );

-- FitLog: 01_profiles.sql
-- Таблица профилей, триггер регистрации и безопасные RLS-политики (идемпотентно)

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default 'Атлет',
  display_name text not null default 'Атлет',
  avatar_url text,
  avatar_color text,
  role text not null default 'user' check (role in ('user', 'admin', 'super_admin')),
  height_cm integer default 183,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists full_name text not null default 'Атлет';
alter table public.profiles add column if not exists display_name text not null default 'Атлет';
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists avatar_color text;
alter table public.profiles add column if not exists role text not null default 'user';
alter table public.profiles add column if not exists height_cm integer default 183;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('user', 'admin', 'super_admin'));
  end if;
end $$;

-- Заполняем full_name / display_name при обновлении старых записей
update public.profiles
set
  full_name = coalesce(nullif(trim(full_name), ''), nullif(trim(display_name), ''), 'Атлет'),
  display_name = coalesce(nullif(trim(display_name), ''), nullif(trim(full_name), ''), 'Атлет')
where nullif(trim(full_name), '') is null or nullif(trim(display_name), '') is null;

-- Вспомогательная функция без рекурсии RLS для проверки роли текущего пользователя
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

revoke all on function public.current_user_role() from public;
grant execute on function public.current_user_role() to authenticated;

-- Автоматическое создание профиля при регистрации пользователя в auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  initial_name text;
begin
  initial_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Атлет'
  );

  insert into public.profiles (id, email, full_name, display_name)
  values (new.id, new.email, initial_name, initial_name)
  on conflict (id) do update
    set email = coalesce(excluded.email, public.profiles.email),
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can upsert own profile" on public.profiles;
drop policy if exists "Profiles select own or admin" on public.profiles;
drop policy if exists "Profiles insert own" on public.profiles;
drop policy if exists "Profiles update own" on public.profiles;

create policy "Profiles select own or admin" on public.profiles
  for select to authenticated
  using (auth.uid() = id or public.current_user_role() in ('admin', 'super_admin'));

create policy "Profiles insert own" on public.profiles
  for insert to authenticated
  with check (auth.uid() = id and role = 'user');

create policy "Profiles update own" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = coalesce(public.current_user_role(), 'user')
  );

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;

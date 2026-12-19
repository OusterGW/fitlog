-- FitLog: 05_storage.sql
-- Раздельные бакеты Storage (avatars, progress-photos, bug-media + совместимость с fitlog-media) и RLS

insert into storage.buckets (id, name, public)
values
  ('avatars', 'avatars', true),
  ('progress-photos', 'progress-photos', true),
  ('bug-media', 'bug-media', true),
  ('fitlog-media', 'fitlog-media', true)
on conflict (id) do nothing;

drop policy if exists "Authenticated users upload media" on storage.objects;
drop policy if exists "Public read fitlog media" on storage.objects;
drop policy if exists "FitLog public read storage" on storage.objects;
drop policy if exists "FitLog users upload own folder" on storage.objects;
drop policy if exists "FitLog users update own folder" on storage.objects;
drop policy if exists "FitLog users delete own folder" on storage.objects;

create policy "FitLog public read storage" on storage.objects
  for select to public
  using (bucket_id in ('avatars', 'progress-photos', 'bug-media', 'fitlog-media'));

create policy "FitLog users upload own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('avatars', 'progress-photos', 'bug-media', 'fitlog-media')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "FitLog users update own folder" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('avatars', 'progress-photos', 'bug-media', 'fitlog-media')
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('avatars', 'progress-photos', 'bug-media', 'fitlog-media')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "FitLog users delete own folder" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('avatars', 'progress-photos', 'bug-media', 'fitlog-media')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

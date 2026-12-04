-- ROAD BUSINESS — Administration sécurisée de la bibliothèque média
-- 1) Créez d'abord un utilisateur dans Supabase > Authentication > Users.
-- 2) Remplacez l'adresse ci-dessous par l'adresse exacte de cet utilisateur.
-- 3) Exécutez tout ce script dans Supabase > SQL Editor.
-- Le rôle admin est placé dans app_metadata (non modifiable par l'utilisateur).

create extension if not exists pgcrypto;

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where lower(email) = lower('REMPLACER_PAR_VOTRE_EMAIL_ADMIN');

do $$
begin
  if not exists (
    select 1 from auth.users
    where lower(email) = lower('REMPLACER_PAR_VOTRE_EMAIL_ADMIN')
  ) then
    raise notice 'Utilisateur admin introuvable : créez-le dans Authentication > Users puis relancez ce script.';
  end if;
end $$;

create table if not exists public.site_media (
  id uuid primary key default gen_random_uuid(),
  slot text unique,
  storage_path text not null unique,
  public_url text not null,
  file_name text not null,
  mime_type text not null,
  file_size bigint not null default 0,
  created_at timestamptz not null default now(),
  constraint site_media_slot_valid check (
    slot is null or slot in (
      'hero','about','material_sand','material_gravel','material_stone',
      'vehicle_1','vehicle_2','vehicle_3'
    )
  )
);

alter table public.site_media enable row level security;

drop policy if exists "Public can read assigned site media" on public.site_media;
create policy "Public can read assigned site media"
on public.site_media for select to anon, authenticated
using (slot is not null);

drop policy if exists "Admins manage site media" on public.site_media;
create policy "Admins manage site media"
on public.site_media for all to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'road-business-media',
  'road-business-media',
  true,
  15728640,
  array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','video/mp4','video/webm']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 15728640,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view ROAD BUSINESS media" on storage.objects;
create policy "Public can view ROAD BUSINESS media"
on storage.objects for select to anon, authenticated
using (bucket_id = 'road-business-media');

drop policy if exists "Admins upload ROAD BUSINESS media" on storage.objects;
create policy "Admins upload ROAD BUSINESS media"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'road-business-media'
  and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

drop policy if exists "Admins update ROAD BUSINESS media" on storage.objects;
create policy "Admins update ROAD BUSINESS media"
on storage.objects for update to authenticated
using (
  bucket_id = 'road-business-media'
  and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
)
with check (
  bucket_id = 'road-business-media'
  and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

drop policy if exists "Admins delete ROAD BUSINESS media" on storage.objects;
create policy "Admins delete ROAD BUSINESS media"
on storage.objects for delete to authenticated
using (
  bucket_id = 'road-business-media'
  and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

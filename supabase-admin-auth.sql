-- ROAD BUSINESS — Authentification personnalisée + bibliothèque média
-- L'authentification est gérée par les fonctions Vercel. Supabase Auth/Google n'est pas utilisé.
create extension if not exists pgcrypto;

create table if not exists public.rb_admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  password_salt text not null,
  role text not null default 'admin' check (role in ('super_admin','admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.rb_admin_sessions (
  token_hash text primary key,
  admin_id uuid not null references public.rb_admins(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists rb_admin_sessions_admin_id_idx on public.rb_admin_sessions(admin_id);
create index if not exists rb_admin_sessions_expires_idx on public.rb_admin_sessions(expires_at);
create unique index if not exists rb_single_super_admin_idx on public.rb_admins(role) where role = 'super_admin';

create table if not exists public.rb_auth_attempts (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  created_at timestamptz not null default now()
);
create index if not exists rb_auth_attempts_lookup_idx on public.rb_auth_attempts(identifier, created_at);
alter table public.rb_auth_attempts enable row level security;
revoke all on public.rb_auth_attempts from anon, authenticated;
alter table public.rb_admins enable row level security;
alter table public.rb_admin_sessions enable row level security;
revoke all on public.rb_admins from anon, authenticated;
revoke all on public.rb_admin_sessions from anon, authenticated;

create table if not exists public.site_media (
  id uuid primary key default gen_random_uuid(),
  slot text unique,
  storage_path text not null unique,
  public_url text not null,
  file_name text not null,
  mime_type text not null,
  file_size bigint not null default 0,
  created_at timestamptz not null default now(),
  constraint site_media_slot_valid check (slot is null or slot in ('hero','about','material_sand','material_gravel','material_stone','vehicle_1','vehicle_2','vehicle_3'))
);
alter table public.site_media enable row level security;
drop policy if exists "Public can read assigned site media" on public.site_media;
create policy "Public can read assigned site media" on public.site_media for select to anon, authenticated using (slot is not null);
drop policy if exists "Admins manage site media" on public.site_media;
drop policy if exists "Custom API manages site media" on public.site_media;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('road-business-media','road-business-media',true,15728640,array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','video/mp4','video/webm'])
on conflict (id) do update set public=true,file_size_limit=15728640,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Public can view ROAD BUSINESS media" on storage.objects;
create policy "Public can view ROAD BUSINESS media" on storage.objects for select to anon, authenticated using (bucket_id='road-business-media');
drop policy if exists "Admins upload ROAD BUSINESS media" on storage.objects;
drop policy if exists "Admins update ROAD BUSINESS media" on storage.objects;
drop policy if exists "Admins delete ROAD BUSINESS media" on storage.objects;

-- ROAD BUSINESS — Authentification personnalisée (Vercel API + Supabase DB/Storage)
-- À exécuter une seule fois dans Supabase SQL Editor après la reprise du projet.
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

alter table public.rb_admins enable row level security;
alter table public.rb_admin_sessions enable row level security;
revoke all on public.rb_admins from anon, authenticated;
revoke all on public.rb_admin_sessions from anon, authenticated;

-- API server-side uses the Supabase service-role key only in Vercel environment variables.
-- The key is never sent to the browser. No Supabase Auth users or Google login are used.

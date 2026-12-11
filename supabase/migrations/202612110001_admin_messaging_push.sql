-- Road Business Admin: messagerie interne et notifications push
create table if not exists public.rb_admin_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.rb_admins(id) on delete cascade,
  recipient_id uuid not null references public.rb_admins(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint rb_admin_messages_no_self check (sender_id <> recipient_id)
);
create index if not exists rb_admin_messages_recipient_created_idx on public.rb_admin_messages(recipient_id, created_at desc);
create index if not exists rb_admin_messages_sender_created_idx on public.rb_admin_messages(sender_id, created_at desc);
alter table public.rb_admin_messages enable row level security;
revoke all on public.rb_admin_messages from anon, authenticated;
grant all on public.rb_admin_messages to service_role;

create table if not exists public.rb_admin_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.rb_admins(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rb_admin_push_subscriptions_admin_idx on public.rb_admin_push_subscriptions(admin_id);
alter table public.rb_admin_push_subscriptions enable row level security;
revoke all on public.rb_admin_push_subscriptions from anon, authenticated;
grant all on public.rb_admin_push_subscriptions to service_role;

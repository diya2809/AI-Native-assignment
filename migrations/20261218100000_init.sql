-- Core schema: users, documents, per-user shares.
-- The same file runs on Amplify's managed Postgres (applied on deploy) and on
-- local PGlite (applied by src/lib/db/migrate.ts), so it sticks to plain Postgres.

create table if not exists public.users (
  id            uuid primary key,
  email         text not null unique check (email = lower(email)),
  name          text not null,
  password_hash text not null,
  created_at    timestamptz not null default now()
);

create table if not exists public.documents (
  id         uuid primary key,
  owner_id   uuid not null references public.users(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 200),
  -- Tiptap/ProseMirror JSON. Stored as structure, not HTML, so formatting
  -- round-trips exactly and nothing executable is ever persisted.
  content    jsonb not null,
  -- Bumped on every content save; used for optimistic concurrency (409 on stale writes).
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists documents_owner_idx on public.documents (owner_id, updated_at desc);

create table if not exists public.document_shares (
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  role        text not null check (role in ('viewer', 'editor')),
  created_at  timestamptz not null default now(),
  primary key (document_id, user_id)
);
create index if not exists document_shares_user_idx on public.document_shares (user_id);

-- All access goes through server code, which enforces permissions itself.
-- Row level security with no policies means the platform's public Data API
-- can read nothing from these tables, even with the publishable key.
alter table public.users enable row level security;
alter table public.documents enable row level security;
alter table public.document_shares enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.users, public.documents, public.document_shares from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.users, public.documents, public.document_shares from authenticated;
  end if;
end $$;

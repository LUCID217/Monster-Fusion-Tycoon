-- ============================================================================
-- Monster Fusion Tycoon: cloud saves (brief 094, ADR 0017).
-- One row per keeper. Row-level security: a signed-in keeper can read, create and change only their own row, and
-- nobody can delete one through the API (a row goes only when its account is deleted). The game sends only the
-- project's public anon key plus the keeper's own sign-in token; no server secret is ever in the page.
--
-- Run once in the Supabase project: SQL Editor -> paste this file -> Run (or `supabase db push` with the CLI).
-- Nothing here was run by the brief 094 agent: the project doesn't exist yet.
-- ============================================================================

create table if not exists public.cloud_saves (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  save        jsonb       not null,                 -- the whole save, exactly as the game stores it
  version     integer     not null check (version >= 1),  -- the save's schema version (CONFIG.save.schemaVersion)
  rev         integer     not null default 0,       -- the save's own counter (one more each save, schema v12)
  creatures   integer     not null default 0,       -- for the "which save do you want to keep?" summary
  coins       bigint      not null default 0,
  last_played timestamptz,
  device_id   text        not null default '',
  stamp       text        not null,                 -- changes on every write; a device writes only over the stamp it saw
  updated_at  timestamptz not null default now(),
  constraint cloud_saves_size check (octet_length(save::text) < 4000000)
);

alter table public.cloud_saves enable row level security;

-- Signed-out visitors (the anon role) get nothing at all. Supabase's default privileges give both roles everything on a
-- new public table, so everything is taken away first and only what the game needs is given back (brief 101, report
-- 115 F4): signed-in keepers can't delete, truncate or add triggers, whatever a later policy or function says.
revoke all on public.cloud_saves from anon, authenticated;
grant select, insert, update on public.cloud_saves to authenticated;

drop policy if exists "cloud_saves: read own" on public.cloud_saves;
create policy "cloud_saves: read own" on public.cloud_saves
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "cloud_saves: create own" on public.cloud_saves;
create policy "cloud_saves: create own" on public.cloud_saves
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "cloud_saves: change own" on public.cloud_saves;
create policy "cloud_saves: change own" on public.cloud_saves
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- No delete policy: deleting through the API is refused.

-- A save from a newer schema is never overwritten by an older game (ADR 0004), even if a page skips its own check;
-- the owner can't move a row to another account; updated_at is the server's clock.
-- A fixed, empty search_path (brief 101, report 115 F4; Supabase's linter): the function names nothing outside
-- pg_catalog, so no schema on a caller's path can stand in for what it uses.
create or replace function public.cloud_saves_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.version < old.version then
      raise exception 'cloud save is from a newer version (v%); refusing to write v% over it', old.version, new.version
        using errcode = 'P0001';
    end if;
    if new.user_id <> old.user_id then
      raise exception 'a cloud save can''t move to another account' using errcode = 'P0001';
    end if;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists cloud_saves_guard on public.cloud_saves;
create trigger cloud_saves_guard before insert or update on public.cloud_saves
  for each row execute function public.cloud_saves_guard();

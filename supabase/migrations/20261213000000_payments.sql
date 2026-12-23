-- Brief 096: the record of every purchase (design 6c). NOT RUN anywhere yet: the switch-on brief runs it on Eugene's
-- project. Written only by the Netlify Functions with the service-role key (netlify/lib/live_deps.mjs): row-level
-- security is on with no policy, so the anon and signed-in roles can neither read nor write these tables.

create table if not exists public.purchases (
  session_id     text primary key,                 -- Stripe Checkout Session id (cs_test_…)
  user_id        uuid not null references auth.users (id) on delete restrict,
  item           text not null,                    -- netlify/lib/catalogue.mjs item id
  cents          integer not null check (cents > 0),
  currency       text not null check (currency = 'aud'),
  status         text not null check (status in ('open', 'paid', 'expired', 'refunded', 'disputed', 'duplicate', 'mismatch')),
  payment_intent text unique,
  event_id       text,                             -- the event that made it paid (or refused it)
  created_at     timestamptz not null default pg_catalog.now(),
  expires_at     timestamptz not null,
  paid_at        timestamptz
);
create index if not exists purchases_user on public.purchases (user_id, created_at);

create table if not exists public.grants (
  id         uuid primary key,
  session_id text not null unique references public.purchases (session_id), -- one grant per paid session
  user_id    uuid not null references auth.users (id) on delete restrict,
  item       text not null,
  contents   jsonb not null,
  status     text not null check (status in ('granted', 'cancelled')),
  claim_id   text,                                 -- the game's claim (a retry sends the same id)
  claimed_at timestamptz
);
create index if not exists grants_user on public.grants (user_id) where claim_id is null;

create table if not exists public.stripe_events (
  event_id text primary key,
  type     text not null,
  at       timestamptz not null
);

alter table public.purchases enable row level security;
alter table public.grants enable row level security;
alter table public.stripe_events enable row level security;
revoke all on public.purchases, public.grants, public.stripe_events from anon, authenticated;

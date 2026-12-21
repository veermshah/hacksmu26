-- prod-v2 migration: Supabase becomes a read cache of the hack_odds program.
--
--   1. Moves the pre-v2 off-chain trade-engine tables out of the way (renamed legacy_*,
--      RLS on, anon access revoked; nothing is dropped so data can still be exported).
--   2. Creates events, the new markets table (with event_id), cache tables, server-only
--      tables (nonces, rate limits, Gemini usage, sponsored registrations, indexer
--      cursor) and real RLS: public select on cache tables, writes only by service_role.
--
-- Run once in the Supabase SQL editor (or `supabase db push`). Not run automatically.

begin;

create extension if not exists "pgcrypto";

do $$
declare
  t text;
begin
  foreach t in array array['activity_events', 'market_resolutions', 'positions', 'trades', 'market_outcomes', 'user_balances', 'markets', 'users'] loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = t)
       and not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'legacy_' || t)
       -- only rename the pre-v2 shapes, never a table this migration created
       and not exists (
         select 1 from information_schema.columns
         where table_schema = 'public' and table_name = t and column_name in ('slug_hash', 'market_address', 'signature', 'wallet')
       )
    then
      execute format('alter table %I rename to %I', t, 'legacy_' || t);
      execute format('alter table %I enable row level security', 'legacy_' || t);
      execute format('revoke all on %I from anon, authenticated', 'legacy_' || t);
    end if;
  end loop;
end $$;

drop index if exists idx_markets_status;
drop index if exists idx_markets_close_time;
drop index if exists idx_markets_resolver_status;
drop index if exists idx_markets_creator_status;
drop index if exists idx_trades_market_id;
drop index if exists idx_trades_user_id;
drop index if exists idx_activity_created_at;

-- ---------------------------------------------------------------------------
-- Off-chain grouping: events (hackathons). Markets belong to at most one event.
-- ---------------------------------------------------------------------------
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  name text not null check (char_length(name) between 1 and 120),
  description text,
  organizer_wallet text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  -- Secret join code; never exposed through the anon role (see column grants below).
  invite_code text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_time_order check (ends_at is null or starts_at is null or ends_at > starts_at)
);

-- ---------------------------------------------------------------------------
-- Markets: organizer metadata (slug, event, rules) + cached chain state.
-- status 'pending' = metadata saved, create_market not yet seen on chain.
-- Amounts are micro-units (6 decimals) stored as numeric(20,0) to hold any u64.
-- ---------------------------------------------------------------------------
create table if not exists markets (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  slug_hash text not null unique check (slug_hash ~ '^[0-9a-f]{64}$'),
  address text unique,
  event_id uuid references events(id) on delete set null,
  creator_wallet text,
  question text not null,
  description text,
  rules text,
  resolution_source text,
  outcome_labels text[] not null default '{}',
  liquidity_b numeric(20, 0),
  q numeric(20, 0)[] not null default '{}',
  -- Prices in micro (1000000 = 1.0), computed by the indexer with the program's LMSR.
  prices bigint[] not null default '{}',
  pool numeric(20, 0) not null default 0,
  subsidy numeric(20, 0) not null default 0,
  total_volume numeric(20, 0) not null default 0,
  traders integer not null default 0,
  close_time timestamptz,
  status text not null default 'pending' check (status in ('pending', 'open', 'closed', 'resolved')),
  winning_outcome smallint,
  onchain_created_at timestamptz,
  resolved_at timestamptz,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists user_accounts (
  wallet text primary key,
  display_name text check (display_name is null or char_length(display_name) between 1 and 32),
  balance numeric(20, 0) not null default 0,
  total_volume numeric(20, 0) not null default 0,
  realized_pnl numeric(20, 0) not null default 0,
  registered_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists positions (
  market_address text not null,
  owner_wallet text not null,
  address text not null unique,
  shares numeric(20, 0)[] not null default '{}',
  cost_basis numeric(20, 0) not null default 0,
  claimed boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (market_address, owner_wallet)
);

-- Activity from program events: Traded (buy/sell) and Claimed (claim).
-- (signature, event_index) is unique per emitted event.
create table if not exists trades (
  signature text not null,
  event_index integer not null,
  slot bigint,
  block_time timestamptz,
  market_address text not null,
  wallet text not null,
  outcome smallint not null,
  side text not null check (side in ('buy', 'sell', 'claim')),
  shares numeric(20, 0) not null,
  amount numeric(20, 0) not null,
  q_after numeric(20, 0)[],
  pool_after numeric(20, 0),
  primary key (signature, event_index)
);

create table if not exists organizers (
  wallet text primary key,
  active boolean not null,
  approved_by text,
  synced_at timestamptz not null default now()
);

create table if not exists program_config (
  id boolean primary key default true check (id),
  admin text not null,
  signup_grant numeric(20, 0) not null,
  max_liquidity_b numeric(20, 0) not null,
  total_subsidy numeric(20, 0) not null,
  total_users numeric(20, 0) not null,
  synced_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Server-only tables (no anon access at all).
-- ---------------------------------------------------------------------------
create table if not exists indexer_state (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists auth_nonces (
  nonce_hash text primary key,
  expires_at timestamptz not null
);

create table if not exists rate_limits (
  key text primary key,
  tokens double precision not null,
  updated_at timestamptz not null default now()
);

create table if not exists gemini_usage (
  day date primary key,
  count integer not null default 0
);

create table if not exists sponsored_registrations (
  wallet text primary key,
  created_at timestamptz not null default now()
);

create index if not exists cache_markets_event_idx on markets(event_id);
create index if not exists cache_markets_status_close_idx on markets(status, close_time);
create index if not exists cache_markets_volume_idx on markets(total_volume desc);
create index if not exists cache_positions_owner_idx on positions(owner_wallet);
create index if not exists cache_trades_market_time_idx on trades(market_address, block_time desc);
create index if not exists cache_trades_wallet_time_idx on trades(wallet, block_time desc);
create index if not exists cache_trades_time_idx on trades(block_time desc);
create index if not exists cache_user_accounts_balance_idx on user_accounts(balance desc);
create index if not exists auth_nonces_expires_idx on auth_nonces(expires_at);

create or replace function set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists events_set_updated_at on events;
create trigger events_set_updated_at before update on events
for each row execute function set_updated_at();

drop trigger if exists markets_set_updated_at on markets;
create trigger markets_set_updated_at before update on markets
for each row execute function set_updated_at();

-- Token bucket (mirrors takeFromBucket in src/lib/server/rate-limit.ts). Row-locked.
create or replace function take_rate_limit_token(
  p_key text,
  p_capacity double precision,
  p_refill_per_sec double precision,
  p_cost double precision default 1
)
returns table (allowed boolean, tokens double precision)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tokens double precision;
  v_updated timestamptz;
  v_now timestamptz := clock_timestamp();
begin
  insert into public.rate_limits as r (key, tokens, updated_at)
  values (p_key, p_capacity, v_now)
  on conflict (key) do nothing;

  select r.tokens, r.updated_at into v_tokens, v_updated
  from public.rate_limits r where r.key = p_key for update;

  v_tokens := least(p_capacity, v_tokens + greatest(0, extract(epoch from (v_now - v_updated))) * p_refill_per_sec);

  if v_tokens >= p_cost then
    v_tokens := v_tokens - p_cost;
    allowed := true;
  else
    allowed := false;
  end if;

  update public.rate_limits r set tokens = v_tokens, updated_at = v_now where r.key = p_key;
  tokens := v_tokens;
  return next;
end;
$$;

-- Daily Gemini draft cap. Returns whether this draft is allowed and today's count.
create or replace function increment_gemini_usage(p_day date, p_limit integer)
returns table (allowed boolean, used integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.gemini_usage as g (day, count) values (p_day, 0)
  on conflict (day) do nothing;

  select g.count into v_count from public.gemini_usage g where g.day = p_day for update;

  if v_count < p_limit then
    update public.gemini_usage g set count = v_count + 1 where g.day = p_day;
    allowed := true;
    used := v_count + 1;
  else
    allowed := false;
    used := v_count;
  end if;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security.
-- Cache tables: anyone may read; only the service role may write.
-- Server-only tables: RLS on with no anon/authenticated policy, privileges revoked.
-- ---------------------------------------------------------------------------
alter table events enable row level security;
alter table markets enable row level security;
alter table user_accounts enable row level security;
alter table positions enable row level security;
alter table trades enable row level security;
alter table organizers enable row level security;
alter table program_config enable row level security;
alter table indexer_state enable row level security;
alter table auth_nonces enable row level security;
alter table rate_limits enable row level security;
alter table gemini_usage enable row level security;
alter table sponsored_registrations enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['events', 'markets', 'user_accounts', 'positions', 'trades', 'organizers', 'program_config'] loop
    execute format('drop policy if exists %I on %I', t || '_public_read', t);
    execute format('create policy %I on %I for select to anon, authenticated using (true)', t || '_public_read', t);
    execute format('drop policy if exists %I on %I', t || '_service_write', t);
    execute format('create policy %I on %I for all to service_role using (true) with check (true)', t || '_service_write', t);
    execute format('revoke insert, update, delete, truncate on %I from anon, authenticated', t);
    execute format('grant select on %I to anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;

  foreach t in array array['indexer_state', 'auth_nonces', 'rate_limits', 'gemini_usage', 'sponsored_registrations'] loop
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop policy if exists %I on %I', t || '_service_all', t);
    execute format('create policy %I on %I for all to service_role using (true) with check (true)', t || '_service_all', t);
  end loop;
end $$;

-- events.invite_code is secret: anon/authenticated may read every column except it.
revoke select on events from anon, authenticated;
grant select (id, slug, name, description, organizer_wallet, starts_at, ends_at, created_at, updated_at)
  on events to anon, authenticated;

-- Markets that only exist as unsaved metadata are hidden from the public.
drop policy if exists markets_public_read on markets;
create policy markets_public_read on markets for select to anon, authenticated using (status <> 'pending');

revoke execute on function take_rate_limit_token(text, double precision, double precision, double precision) from public, anon, authenticated;
revoke execute on function increment_gemini_usage(date, integer) from public, anon, authenticated;
grant execute on function take_rate_limit_token(text, double precision, double precision, double precision) to service_role;
grant execute on function increment_gemini_usage(date, integer) to service_role;

commit;

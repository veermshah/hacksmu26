create extension if not exists "pgcrypto";

create type user_role as enum ('user', 'admin');
create type market_status as enum ('draft', 'pending_attestation', 'upcoming', 'active', 'closed', 'resolved', 'cancelled');
create type market_type as enum ('binary', 'multi');
create type trade_side as enum ('buy');

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  wallet_address text unique not null,
  username text not null,
  avatar_url text,
  role user_role not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists user_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,
  balance numeric(14, 2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists markets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text unique not null,
  description text not null,
  market_type market_type not null,
  resolution_source text not null,
  resolution_rules text not null,
  status market_status not null default 'draft',
  close_time timestamptz not null,
  resolved_at timestamptz,
  created_by uuid not null references users(id),
  resolver_user_id uuid references users(id),
  creator_attestation_accepted boolean not null default false,
  resolver_attestation_accepted boolean not null default false,
  creator_attested_at timestamptz,
  resolver_attested_at timestamptz,
  resolved_by uuid references users(id),
  dispute_window_minutes integer not null default 30,
  onchain_market_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint markets_creator_resolver_distinct
    check (resolver_user_id is null or resolver_user_id <> created_by)
);

create table if not exists market_outcomes (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references markets(id) on delete cascade,
  label text not null,
  symbol text not null,
  current_price numeric(8, 4) not null default 0.50,
  volume numeric(14, 2) not null default 0,
  is_winner boolean,
  created_at timestamptz not null default now(),
  unique (market_id, symbol),
  unique (market_id, id)
);

create table if not exists trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  market_id uuid not null references markets(id),
  outcome_id uuid not null references market_outcomes(id),
  side trade_side not null default 'buy',
  quantity numeric(14, 4) not null,
  price numeric(8, 4) not null,
  total_cost numeric(14, 2) not null,
  tx_signature text,
  created_at timestamptz not null default now()
);

create table if not exists positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  market_id uuid not null references markets(id),
  outcome_id uuid not null references market_outcomes(id),
  quantity numeric(14, 4) not null default 0,
  avg_cost numeric(8, 4) not null default 0,
  unrealized_pnl numeric(14, 2) not null default 0,
  realized_pnl numeric(14, 2) not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, market_id, outcome_id)
);

create table if not exists market_resolutions (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null unique references markets(id) on delete cascade,
  resolved_by uuid not null references users(id),
  winning_outcome_id uuid references market_outcomes(id),
  resolution_notes text not null,
  resolution_source_url text not null,
  created_at timestamptz not null default now(),
  constraint market_resolutions_outcome_belongs_to_market
    foreign key (market_id, winning_outcome_id)
    references market_outcomes(market_id, id)
);

create table if not exists activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  market_id uuid references markets(id),
  event_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_markets_status on markets(status);
create index if not exists idx_markets_close_time on markets(close_time);
create index if not exists idx_markets_resolver_status on markets(resolver_user_id, status);
create index if not exists idx_markets_creator_status on markets(created_by, status);
create index if not exists idx_trades_market_id on trades(market_id);
create index if not exists idx_trades_user_id on trades(user_id);
create index if not exists idx_activity_created_at on activity_events(created_at desc);

-- Basic trigger for audit timestamps.
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists users_set_updated_at on users;
create trigger users_set_updated_at before update on users
for each row execute function set_updated_at();

drop trigger if exists markets_set_updated_at on markets;
create trigger markets_set_updated_at before update on markets
for each row execute function set_updated_at();

drop trigger if exists user_balances_set_updated_at on user_balances;
create trigger user_balances_set_updated_at before update on user_balances
for each row execute function set_updated_at();

drop trigger if exists positions_set_updated_at on positions;
create trigger positions_set_updated_at before update on positions
for each row execute function set_updated_at();

-- Core policy placeholders for future hardened RLS configuration.
alter table users enable row level security;
alter table user_balances enable row level security;
alter table markets enable row level security;
alter table market_outcomes enable row level security;
alter table trades enable row level security;
alter table positions enable row level security;
alter table market_resolutions enable row level security;
alter table activity_events enable row level security;

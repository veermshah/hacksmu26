alter type market_status add value if not exists 'draft';
alter type market_status add value if not exists 'pending_attestation';
alter type market_status add value if not exists 'cancelled';

alter table markets
  add column if not exists resolver_user_id uuid references users(id),
  add column if not exists creator_attestation_accepted boolean not null default false,
  add column if not exists resolver_attestation_accepted boolean not null default false,
  add column if not exists creator_attested_at timestamptz,
  add column if not exists resolver_attested_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'markets_creator_resolver_distinct'
  ) then
    alter table markets
      add constraint markets_creator_resolver_distinct
      check (resolver_user_id is null or resolver_user_id <> created_by);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'market_outcomes_market_id_id_key'
  ) then
    alter table market_outcomes
      add constraint market_outcomes_market_id_id_key unique (market_id, id);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'market_resolutions_outcome_belongs_to_market'
  ) then
    alter table market_resolutions
      add constraint market_resolutions_outcome_belongs_to_market
      foreign key (market_id, winning_outcome_id)
      references market_outcomes(market_id, id);
  end if;
end $$;

create index if not exists idx_markets_resolver_status
  on markets(resolver_user_id, status);

create index if not exists idx_markets_creator_status
  on markets(created_by, status);

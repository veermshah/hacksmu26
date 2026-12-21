//! Pure state transitions. Every instruction handler in `lib.rs` loads its
//! accounts and calls one of these, so the rules (who may do what, balances,
//! pricing and the pool invariant) are testable on the host without a
//! validator. Nothing here reads the clock or the runtime: `now` and signer
//! keys are passed in.

use anchor_lang::prelude::*;

use crate::errors::HackOddsError;
use crate::lmsr;
use crate::state::*;

fn add(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b)
        .ok_or_else(|| error!(HackOddsError::MathOverflow))
}

fn pnl_add(pnl: i64, amount: u64, sign: i64) -> Result<i64> {
    let amount = i64::try_from(amount).map_err(|_| error!(HackOddsError::MathOverflow))?;
    pnl.checked_add(sign * amount)
        .ok_or_else(|| error!(HackOddsError::MathOverflow))
}

/// The pool must cover the worst case: before resolution, every share of the
/// largest outcome; after resolution, every unclaimed winning share.
pub fn check_pool_invariant(market: &Market) -> Result<()> {
    let required = match (market.status, market.winning_outcome) {
        (MarketStatus::Resolved, Some(w)) => *market
            .q
            .get(w as usize)
            .ok_or(HackOddsError::InvalidOutcome)?,
        _ => market.q.iter().copied().max().unwrap_or(0),
    };
    require!(market.pool >= required, HackOddsError::PoolInvariant);
    Ok(())
}

/// `initialize_config` may only be run by the program's upgrade authority, as
/// recorded in the program's ProgramData account. `programdata_address` is
/// what the program account points to; the rest comes from the account passed in.
pub fn assert_upgrade_authority(
    programdata_address: Option<Pubkey>,
    program_data_key: Pubkey,
    upgrade_authority: Option<Pubkey>,
    signer: Pubkey,
) -> Result<()> {
    require!(
        programdata_address == Some(program_data_key),
        HackOddsError::Unauthorized
    );
    require!(
        upgrade_authority == Some(signer),
        HackOddsError::Unauthorized
    );
    Ok(())
}

pub fn initialize_config(
    config: &mut Config,
    admin: Pubkey,
    signup_grant: u64,
    max_liquidity_b: u64,
    bump: u8,
) -> Result<()> {
    require!(max_liquidity_b > 0, HackOddsError::ZeroAmount);
    config.admin = admin;
    config.signup_grant = signup_grant;
    config.max_liquidity_b = max_liquidity_b;
    config.total_subsidy = 0;
    config.total_users = 0;
    config.bump = bump;
    Ok(())
}

pub fn set_organizer(
    config: &Config,
    signer: Pubkey,
    organizer: &mut Organizer,
    organizer_authority: Pubkey,
    active: bool,
    bump: u8,
) -> Result<()> {
    require_keys_eq!(signer, config.admin, HackOddsError::Unauthorized);
    organizer.authority = organizer_authority;
    organizer.approved_by = signer;
    organizer.active = active;
    organizer.bump = bump;
    Ok(())
}

/// Credits the signup grant. The account is created with plain `init`, so a
/// second call for the same user fails before reaching this function.
pub fn register_user(
    config: &mut Config,
    user: &mut UserAccount,
    authority: Pubkey,
    now: i64,
    bump: u8,
) -> Result<()> {
    // `init` already refuses an existing account; this is a second lock.
    require_keys_eq!(
        user.authority,
        Pubkey::default(),
        HackOddsError::Unauthorized
    );
    user.authority = authority;
    user.balance = config.signup_grant;
    user.total_volume = 0;
    user.realized_pnl = 0;
    user.created_at = now;
    user.bump = bump;
    config.total_users = add(config.total_users, 1)?;
    Ok(())
}

pub struct CreateMarketArgs {
    pub slug_hash: [u8; 32],
    pub question: String,
    pub outcome_labels: Vec<String>,
    pub liquidity_b: u64,
    pub close_time: i64,
}

/// `organizer` is the creator's Organizer account if one was passed.
pub fn create_market(
    config: &mut Config,
    creator: Pubkey,
    organizer: Option<&Organizer>,
    market: &mut Market,
    args: CreateMarketArgs,
    now: i64,
    bump: u8,
) -> Result<u64> {
    let is_admin = creator == config.admin;
    let is_organizer = organizer.is_some_and(|o| o.active && o.authority == creator);
    require!(is_admin || is_organizer, HackOddsError::Unauthorized);

    let n = args.outcome_labels.len();
    require!(
        (MIN_OUTCOMES..=MAX_OUTCOMES).contains(&n),
        HackOddsError::InvalidOutcomeCount
    );
    require!(
        args.question.len() <= QUESTION_MAX_LEN,
        HackOddsError::QuestionTooLong
    );
    require!(
        args.outcome_labels.iter().all(|l| l.len() <= LABEL_MAX_LEN),
        HackOddsError::LabelTooLong
    );
    require!(args.liquidity_b > 0, HackOddsError::ZeroAmount);
    require!(
        args.liquidity_b <= config.max_liquidity_b,
        HackOddsError::LiquidityTooHigh
    );
    require!(args.close_time > now, HackOddsError::InvalidCloseTime);

    let subsidy = lmsr::subsidy(args.liquidity_b, n)?;

    market.creator = creator;
    market.slug_hash = args.slug_hash;
    market.question = args.question;
    market.outcome_labels = args.outcome_labels;
    market.liquidity_b = args.liquidity_b;
    market.q = vec![0; n];
    market.pool = subsidy;
    market.subsidy = subsidy;
    market.total_volume = 0;
    market.close_time = args.close_time;
    market.status = MarketStatus::Open;
    market.winning_outcome = None;
    market.created_at = now;
    market.resolved_at = None;
    market.bump = bump;

    config.total_subsidy = add(config.total_subsidy, subsidy)?;
    check_pool_invariant(market)?;
    Ok(subsidy)
}

fn assert_tradable(market: &Market, outcome: u8, shares: u64, now: i64) -> Result<usize> {
    require!(shares > 0, HackOddsError::ZeroAmount);
    require!(
        market.status == MarketStatus::Open,
        HackOddsError::MarketNotOpen
    );
    require!(
        now < market.close_time,
        HackOddsError::MarketClosedForTrading
    );
    let i = outcome as usize;
    require!(i < market.q.len(), HackOddsError::InvalidOutcome);
    Ok(i)
}

/// Sets up a Position created by `init_if_needed` on its first use and checks
/// that an existing one belongs to this market and owner.
pub fn ensure_position(
    position: &mut Position,
    market_key: Pubkey,
    owner: Pubkey,
    outcomes: usize,
    bump: u8,
) -> Result<()> {
    if position.owner == Pubkey::default() {
        position.market = market_key;
        position.owner = owner;
        position.shares = vec![0; outcomes];
        position.cost_basis = 0;
        position.claimed = false;
        position.bump = bump;
    }
    require_keys_eq!(position.market, market_key, HackOddsError::Unauthorized);
    require_keys_eq!(position.owner, owner, HackOddsError::Unauthorized);
    require!(
        position.shares.len() == outcomes,
        HackOddsError::InvalidOutcomeCount
    );
    Ok(())
}

/// Returns the cost in micro-credits.
pub fn buy(
    market: &mut Market,
    position: &mut Position,
    user: &mut UserAccount,
    outcome: u8,
    shares: u64,
    max_cost: u64,
    now: i64,
) -> Result<u64> {
    let i = assert_tradable(market, outcome, shares, now)?;
    let cost = lmsr::buy_cost(market.liquidity_b, &market.q, i, shares)?;
    require!(cost <= max_cost, HackOddsError::SlippageExceeded);
    require!(user.balance >= cost, HackOddsError::InsufficientBalance);

    user.balance -= cost;
    user.total_volume = add(user.total_volume, cost)?;
    user.realized_pnl = pnl_add(user.realized_pnl, cost, -1)?;

    market.q[i] = add(market.q[i], shares)?;
    market.pool = add(market.pool, cost)?;
    market.total_volume = add(market.total_volume, cost)?;

    position.shares[i] = add(position.shares[i], shares)?;
    position.cost_basis = add(position.cost_basis, cost)?;

    check_pool_invariant(market)?;
    Ok(cost)
}

/// Returns the proceeds in micro-credits.
pub fn sell(
    market: &mut Market,
    position: &mut Position,
    user: &mut UserAccount,
    outcome: u8,
    shares: u64,
    min_proceeds: u64,
    now: i64,
) -> Result<u64> {
    let i = assert_tradable(market, outcome, shares, now)?;
    require!(
        position.shares[i] >= shares,
        HackOddsError::InsufficientShares
    );
    let proceeds = lmsr::sell_proceeds(market.liquidity_b, &market.q, i, shares)?;
    require!(proceeds >= min_proceeds, HackOddsError::SlippageExceeded);

    market.pool = market
        .pool
        .checked_sub(proceeds)
        .ok_or(HackOddsError::PoolInvariant)?;
    market.q[i] -= shares;
    market.total_volume = add(market.total_volume, proceeds)?;

    position.shares[i] -= shares;
    position.cost_basis = position.cost_basis.saturating_sub(proceeds);

    user.balance = add(user.balance, proceeds)?;
    user.total_volume = add(user.total_volume, proceeds)?;
    user.realized_pnl = pnl_add(user.realized_pnl, proceeds, 1)?;

    check_pool_invariant(market)?;
    Ok(proceeds)
}

/// Creator or admin may close at any time; anyone may close after close_time.
pub fn close_market(market: &mut Market, admin: Pubkey, signer: Pubkey, now: i64) -> Result<()> {
    require!(
        market.status == MarketStatus::Open,
        HackOddsError::MarketNotOpen
    );
    let privileged = signer == market.creator || signer == admin;
    require!(
        privileged || now >= market.close_time,
        HackOddsError::Unauthorized
    );
    market.status = MarketStatus::Closed;
    Ok(())
}

pub fn resolve_market(
    market: &mut Market,
    admin: Pubkey,
    signer: Pubkey,
    winning_outcome: u8,
    now: i64,
) -> Result<()> {
    require!(
        signer == market.creator || signer == admin,
        HackOddsError::Unauthorized
    );
    require!(
        market.status == MarketStatus::Closed,
        HackOddsError::MarketNotClosed
    );
    require!(
        (winning_outcome as usize) < market.q.len(),
        HackOddsError::InvalidOutcome
    );
    market.status = MarketStatus::Resolved;
    market.winning_outcome = Some(winning_outcome);
    market.resolved_at = Some(now);
    check_pool_invariant(market)?;
    Ok(())
}

/// Pays one micro-credit per winning micro-share. Returns (outcome, payout).
pub fn claim(
    market: &mut Market,
    position: &mut Position,
    user: &mut UserAccount,
) -> Result<(u8, u64)> {
    require!(
        market.status == MarketStatus::Resolved,
        HackOddsError::MarketNotResolved
    );
    let w = market
        .winning_outcome
        .ok_or(HackOddsError::MarketNotResolved)?;
    require!(!position.claimed, HackOddsError::AlreadyClaimed);
    let wi = w as usize;
    let payout = *position
        .shares
        .get(wi)
        .ok_or(HackOddsError::InvalidOutcome)?;
    require!(payout > 0, HackOddsError::NothingToClaim);

    market.pool = market
        .pool
        .checked_sub(payout)
        .ok_or(HackOddsError::PoolInvariant)?;
    market.q[wi] = market.q[wi]
        .checked_sub(payout)
        .ok_or(HackOddsError::PoolInvariant)?;
    position.claimed = true;

    user.balance = add(user.balance, payout)?;
    user.realized_pnl = pnl_add(user.realized_pnl, payout, 1)?;

    check_pool_invariant(market)?;
    Ok((w, payout))
}

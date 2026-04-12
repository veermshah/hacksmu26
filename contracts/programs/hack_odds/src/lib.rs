use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("Fg6PaFpoGXkYsidMpWxTWqkZQ4K8QnV8Nf3Xx4YfH6e");

const MARKET_SEED: &[u8] = b"market";
const OUTCOME_SEED: &[u8] = b"outcome";
const POSITION_SEED: &[u8] = b"position";
const VAULT_AUTH_SEED: &[u8] = b"vault_auth";
const CONFIG_SEED: &[u8] = b"config";

const BPS_DENOMINATOR: u64 = 10_000;
const BASE_PRICE_BPS: u64 = 5_000;
const PRICE_STEP_BPS: u64 = 25;

#[program]
pub mod hack_odds {
    use super::*;

    pub fn initialize_market(
        ctx: Context<InitializeMarket>,
        params: InitializeMarketParams,
    ) -> Result<()> {
        let clock = Clock::get()?;
        require!(params.close_time > clock.unix_timestamp, HackOddsError::InvalidCloseTime);
        require!(params.outcome_count > 1, HackOddsError::InvalidOutcomeCount);

        let market = &mut ctx.accounts.market;
        market.authority = ctx.accounts.authority.key();
        market.market_slug_hash = params.market_slug_hash;
        market.question = params.question;
        market.market_type = params.market_type;
        market.close_time = params.close_time;
        market.status = MarketStatus::Open;
        market.outcome_count = params.outcome_count;
        market.winning_outcome_index = None;
        market.total_volume = 0;
        market.mint = ctx.accounts.mint.key();
        market.bump = ctx.bumps.market;
        market.created_at = clock.unix_timestamp;

        Ok(())
    }

    pub fn initialize_outcomes(
        ctx: Context<InitializeOutcomes>,
        params: InitializeOutcomeParams,
    ) -> Result<()> {
        let market = &ctx.accounts.market;
        require!(matches!(market.status, MarketStatus::Open), HackOddsError::MarketNotOpen);
        require!(params.outcome_index < market.outcome_count, HackOddsError::InvalidOutcomeIndex);

        let outcome = &mut ctx.accounts.outcome;
        outcome.market = market.key();
        outcome.outcome_index = params.outcome_index;
        outcome.label = params.label;
        outcome.total_shares = 0;
        outcome.total_volume = 0;
        outcome.bump = ctx.bumps.outcome;

        Ok(())
    }

    pub fn buy_shares(ctx: Context<BuyShares>, outcome_index: u8, amount_in: u64) -> Result<()> {
        require!(amount_in > 0, HackOddsError::InvalidAmount);

        let clock = Clock::get()?;
        let market = &mut ctx.accounts.market;
        require!(matches!(market.status, MarketStatus::Open), HackOddsError::MarketNotOpen);
        require!(clock.unix_timestamp <= market.close_time, HackOddsError::MarketClosed);
        require!(outcome_index == ctx.accounts.outcome.outcome_index, HackOddsError::InvalidOutcomeIndex);

        let price_bps = current_price_bps(ctx.accounts.outcome.total_shares)?;
        let minted_shares = amount_in
            .checked_mul(BPS_DENOMINATOR)
            .ok_or(HackOddsError::MathOverflow)?
            .checked_div(price_bps)
            .ok_or(HackOddsError::MathOverflow)?;
        require!(minted_shares > 0, HackOddsError::InvalidAmount);

        token::transfer(ctx.accounts.transfer_to_vault_ctx(), amount_in)?;

        let position = &mut ctx.accounts.position;
        if position.shares == 0 {
            position.user = ctx.accounts.user.key();
            position.market = market.key();
            position.outcome_index = outcome_index;
            position.average_cost = price_bps;
            position.claimed = false;
            position.bump = ctx.bumps.position;
        }

        let new_shares = position
            .shares
            .checked_add(minted_shares)
            .ok_or(HackOddsError::MathOverflow)?;
        let weighted_cost = position
            .average_cost
            .checked_mul(position.shares)
            .ok_or(HackOddsError::MathOverflow)?
            .checked_add(
                price_bps
                    .checked_mul(minted_shares)
                    .ok_or(HackOddsError::MathOverflow)?,
            )
            .ok_or(HackOddsError::MathOverflow)?;

        position.shares = new_shares;
        position.average_cost = weighted_cost
            .checked_div(new_shares)
            .ok_or(HackOddsError::MathOverflow)?;

        let outcome = &mut ctx.accounts.outcome;
        outcome.total_shares = outcome
            .total_shares
            .checked_add(minted_shares)
            .ok_or(HackOddsError::MathOverflow)?;
        outcome.total_volume = outcome
            .total_volume
            .checked_add(amount_in)
            .ok_or(HackOddsError::MathOverflow)?;
        market.total_volume = market
            .total_volume
            .checked_add(amount_in)
            .ok_or(HackOddsError::MathOverflow)?;

        Ok(())
    }

    pub fn sell_shares(ctx: Context<SellShares>, amount_shares: u64) -> Result<()> {
        require!(amount_shares > 0, HackOddsError::InvalidAmount);

        let clock = Clock::get()?;
        let market = &mut ctx.accounts.market;
        require!(matches!(market.status, MarketStatus::Open), HackOddsError::MarketNotOpen);
        require!(clock.unix_timestamp <= market.close_time, HackOddsError::MarketClosed);

        let position = &mut ctx.accounts.position;
        require!(position.shares >= amount_shares, HackOddsError::InsufficientShares);

        let outcome = &mut ctx.accounts.outcome;
        let price_bps = current_price_bps(outcome.total_shares)?;
        let amount_out = amount_shares
            .checked_mul(price_bps)
            .ok_or(HackOddsError::MathOverflow)?
            .checked_div(BPS_DENOMINATOR)
            .ok_or(HackOddsError::MathOverflow)?;

        position.shares = position
            .shares
            .checked_sub(amount_shares)
            .ok_or(HackOddsError::MathOverflow)?;
        outcome.total_shares = outcome
            .total_shares
            .checked_sub(amount_shares)
            .ok_or(HackOddsError::MathOverflow)?;

        token::transfer(ctx.accounts.transfer_from_vault_ctx(), amount_out)?;

        Ok(())
    }

    pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.authority == ctx.accounts.authority.key(), HackOddsError::Unauthorized);
        require!(matches!(market.status, MarketStatus::Open), HackOddsError::InvalidMarketState);
        market.status = MarketStatus::Closed;
        Ok(())
    }

    pub fn resolve_market(ctx: Context<ResolveMarket>, winning_outcome_index: u8) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(market.authority == ctx.accounts.authority.key(), HackOddsError::Unauthorized);
        require!(matches!(market.status, MarketStatus::Closed), HackOddsError::InvalidMarketState);
        require!(winning_outcome_index < market.outcome_count, HackOddsError::InvalidOutcomeIndex);

        market.winning_outcome_index = Some(winning_outcome_index);
        market.status = MarketStatus::Resolved;

        Ok(())
    }

    pub fn claim_payout(ctx: Context<ClaimPayout>) -> Result<()> {
        let market = &ctx.accounts.market;
        require!(matches!(market.status, MarketStatus::Resolved), HackOddsError::MarketNotResolved);

        let position = &mut ctx.accounts.position;
        require!(!position.claimed, HackOddsError::AlreadyClaimed);

        let winner = market
            .winning_outcome_index
            .ok_or(HackOddsError::MarketNotResolved)?;
        require!(position.outcome_index == winner, HackOddsError::NotWinningPosition);

        // Hackathon-friendly settlement: 1 share redeems for 1 SHC token unit.
        let payout = position.shares;
        position.claimed = true;
        position.shares = 0;

        token::transfer(ctx.accounts.transfer_from_vault_ctx(), payout)?;

        Ok(())
    }
}

fn current_price_bps(total_shares: u64) -> Result<u64> {
    let bump = total_shares
        .checked_mul(PRICE_STEP_BPS)
        .ok_or(HackOddsError::MathOverflow)?
        .checked_div(1_000)
        .ok_or(HackOddsError::MathOverflow)?;
    BASE_PRICE_BPS
        .checked_add(bump)
        .ok_or(HackOddsError::MathOverflow)
        .map_err(Into::into)
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitializeMarketParams {
    pub market_slug_hash: [u8; 32],
    pub question: String,
    pub market_type: String,
    pub close_time: i64,
    pub outcome_count: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitializeOutcomeParams {
    pub outcome_index: u8,
    pub label: String,
}

#[derive(Accounts)]
#[instruction(params: InitializeMarketParams)]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        space = 8 + Market::MAX_SIZE,
        seeds = [MARKET_SEED, params.market_slug_hash.as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump
    )]
    /// CHECK: PDA authority only used as token signer.
    pub vault_authority: UncheckedAccount<'info>,

    #[account(
        init,
        payer = authority,
        associated_token::mint = mint,
        associated_token::authority = vault_authority
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = authority,
        space = 8 + Config::MAX_SIZE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
#[instruction(params: InitializeOutcomeParams)]
pub struct InitializeOutcomes<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        has_one = authority,
        seeds = [MARKET_SEED, market.market_slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,

    #[account(
        init,
        payer = authority,
        space = 8 + Outcome::MAX_SIZE,
        seeds = [OUTCOME_SEED, market.key().as_ref(), &[params.outcome_index]],
        bump
    )]
    pub outcome: Account<'info, Outcome>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyShares<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.market_slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,

    #[account(
        mut,
        seeds = [OUTCOME_SEED, market.key().as_ref(), &[outcome.outcome_index]],
        bump = outcome.bump
    )]
    pub outcome: Account<'info, Outcome>,

    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Position::MAX_SIZE,
        seeds = [POSITION_SEED, user.key().as_ref(), market.key().as_ref(), &[outcome.outcome_index]],
        bump
    )]
    pub position: Account<'info, Position>,

    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault_authority
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump
    )]
    /// CHECK: PDA authority only used as token signer.
    pub vault_authority: UncheckedAccount<'info>,

    pub mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

impl<'info> BuyShares<'info> {
    fn transfer_to_vault_ctx(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(
            self.token_program.to_account_info(),
            Transfer {
                from: self.user_token_account.to_account_info(),
                to: self.vault_token_account.to_account_info(),
                authority: self.user.to_account_info(),
            },
        )
    }
}

#[derive(Accounts)]
pub struct SellShares<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.market_slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,

    #[account(
        mut,
        seeds = [OUTCOME_SEED, market.key().as_ref(), &[outcome.outcome_index]],
        bump = outcome.bump
    )]
    pub outcome: Account<'info, Outcome>,

    #[account(
        mut,
        seeds = [POSITION_SEED, user.key().as_ref(), market.key().as_ref(), &[outcome.outcome_index]],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,

    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault_authority
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump
    )]
    /// CHECK: PDA authority only used as token signer.
    pub vault_authority: UncheckedAccount<'info>,

    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

impl<'info> SellShares<'info> {
    fn transfer_from_vault_ctx(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        let signer_seeds: &[&[&[u8]]] = &[&[
            VAULT_AUTH_SEED,
            self.market.to_account_info().key.as_ref(),
            &[self.bumps.vault_authority],
        ]];

        CpiContext::new_with_signer(
            self.token_program.to_account_info(),
            Transfer {
                from: self.vault_token_account.to_account_info(),
                to: self.user_token_account.to_account_info(),
                authority: self.vault_authority.to_account_info(),
            },
            signer_seeds,
        )
    }
}

#[derive(Accounts)]
pub struct CloseMarket<'info> {
    pub authority: Signer<'info>,

    #[account(
        mut,
        has_one = authority,
        seeds = [MARKET_SEED, market.market_slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct ResolveMarket<'info> {
    pub authority: Signer<'info>,

    #[account(
        mut,
        has_one = authority,
        seeds = [MARKET_SEED, market.market_slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct ClaimPayout<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        seeds = [MARKET_SEED, market.market_slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,

    #[account(
        mut,
        seeds = [POSITION_SEED, user.key().as_ref(), market.key().as_ref(), &[position.outcome_index]],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,

    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault_authority
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump
    )]
    /// CHECK: PDA authority only used as token signer.
    pub vault_authority: UncheckedAccount<'info>,

    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

impl<'info> ClaimPayout<'info> {
    fn transfer_from_vault_ctx(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        let signer_seeds: &[&[&[u8]]] = &[&[
            VAULT_AUTH_SEED,
            self.market.to_account_info().key.as_ref(),
            &[self.bumps.vault_authority],
        ]];

        CpiContext::new_with_signer(
            self.token_program.to_account_info(),
            Transfer {
                from: self.vault_token_account.to_account_info(),
                to: self.user_token_account.to_account_info(),
                authority: self.vault_authority.to_account_info(),
            },
            signer_seeds,
        )
    }
}

#[account]
pub struct Market {
    pub authority: Pubkey,
    pub market_slug_hash: [u8; 32],
    pub question: String,
    pub market_type: String,
    pub close_time: i64,
    pub status: MarketStatus,
    pub outcome_count: u8,
    pub winning_outcome_index: Option<u8>,
    pub total_volume: u64,
    pub mint: Pubkey,
    pub bump: u8,
    pub created_at: i64,
}

impl Market {
    pub const MAX_SIZE: usize =
        32 + 32 + (4 + 280) + (4 + 32) + 8 + 1 + 1 + (1 + 1) + 8 + 32 + 1 + 8;
}

#[account]
pub struct Outcome {
    pub market: Pubkey,
    pub outcome_index: u8,
    pub label: String,
    pub total_shares: u64,
    pub total_volume: u64,
    pub bump: u8,
}

impl Outcome {
    pub const MAX_SIZE: usize = 32 + 1 + (4 + 64) + 8 + 8 + 1;
}

#[account]
pub struct Position {
    pub user: Pubkey,
    pub market: Pubkey,
    pub outcome_index: u8,
    pub shares: u64,
    pub average_cost: u64,
    pub claimed: bool,
    pub bump: u8,
}

impl Position {
    pub const MAX_SIZE: usize = 32 + 32 + 1 + 8 + 8 + 1 + 1;
}

#[account]
pub struct Config {
    pub admin: Pubkey,
    pub bump: u8,
}

impl Config {
    pub const MAX_SIZE: usize = 32 + 1;
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq)]
pub enum MarketStatus {
    Open,
    Closed,
    Resolved,
}

#[error_code]
pub enum HackOddsError {
    #[msg("Invalid close time")]
    InvalidCloseTime,
    #[msg("Invalid outcome count")]
    InvalidOutcomeCount,
    #[msg("Market is not open")]
    MarketNotOpen,
    #[msg("Market is already closed")]
    MarketClosed,
    #[msg("Invalid amount")]
    InvalidAmount,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Invalid outcome index")]
    InvalidOutcomeIndex,
    #[msg("Insufficient shares")]
    InsufficientShares,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Invalid market state")]
    InvalidMarketState,
    #[msg("Market not resolved")]
    MarketNotResolved,
    #[msg("Position already claimed")]
    AlreadyClaimed,
    #[msg("Not a winning position")]
    NotWinningPosition,
}

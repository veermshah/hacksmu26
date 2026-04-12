use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("5L1zpnbgDyqcWeqKXp3cBmxhZ3kkX9GmsuZuajSxwme5");

const MARKET_SEED: &[u8] = b"market";
const OUTCOME_SEED: &[u8] = b"outcome";
const POSITION_SEED: &[u8] = b"position";
const VAULT_AUTH_SEED: &[u8] = b"vault_auth";
const VAULT_STATE_SEED: &[u8] = b"vault_state";
const CONFIG_SEED: &[u8] = b"config";

const BPS_DENOMINATOR: u64 = 10_000;
const BASE_PRICE_BPS: u64 = 5_000; // 0.50 SHC per share when shares are low
const PRICE_STEP_BPS: u64 = 15; // +0.0015 SHC/share per outstanding share bucket
const PRICE_SHARE_BUCKET: u64 = 100;

#[program]
pub mod hack_odds {
    use super::*;

    pub fn initialize_config(ctx: Context<InitializeConfig>) -> Result<()> {
        let config = &mut ctx.accounts.config;
        if config.admin == Pubkey::default() {
            config.admin = ctx.accounts.authority.key();
            config.bump = ctx.bumps.config;
            return Ok(());
        }

        require_keys_eq!(
            config.admin,
            ctx.accounts.authority.key(),
            HackOddsError::Unauthorized
        );

        Ok(())
    }

    pub fn initialize_market(
        ctx: Context<InitializeMarket>,
        params: InitializeMarketParams,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(params.close_time > now, HackOddsError::InvalidCloseTime);
        require!(params.outcome_count >= 2, HackOddsError::InvalidOutcomeCount);
        require!(!params.question.is_empty(), HackOddsError::InvalidQuestion);
        require!(
            params.question.len() <= Market::QUESTION_MAX_LEN,
            HackOddsError::QuestionTooLong
        );
        require!(
            params.market_type.len() <= Market::TYPE_MAX_LEN,
            HackOddsError::MarketTypeTooLong
        );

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
        market.created_at = now;

        let vault_state = &mut ctx.accounts.vault_state;
        vault_state.market = market.key();
        vault_state.mint = ctx.accounts.mint.key();
        vault_state.vault_authority = ctx.accounts.vault_authority.key();
        vault_state.vault_token_account = ctx.accounts.vault_token_account.key();
        vault_state.vault_authority_bump = ctx.bumps.vault_authority;
        vault_state.bump = ctx.bumps.vault_state;

        emit!(MarketInitialized {
            market: market.key(),
            authority: market.authority,
            mint: market.mint,
            close_time: market.close_time,
            outcome_count: market.outcome_count,
        });

        Ok(())
    }

    pub fn initialize_outcomes(
        ctx: Context<InitializeOutcomes>,
        params: InitializeOutcomeParams,
    ) -> Result<()> {
        let market = &ctx.accounts.market;
        market.assert_admin(ctx.accounts.authority.key())?;
        market.assert_open_with_time(Clock::get()?.unix_timestamp)?;

        require!(
            params.outcome_index < market.outcome_count,
            HackOddsError::InvalidOutcomeIndex
        );
        require!(!params.label.is_empty(), HackOddsError::InvalidOutcomeLabel);
        require!(
            params.label.len() <= Outcome::LABEL_MAX_LEN,
            HackOddsError::OutcomeLabelTooLong
        );

        let outcome = &mut ctx.accounts.outcome;
        outcome.market = market.key();
        outcome.outcome_index = params.outcome_index;
        outcome.label = params.label;
        outcome.total_shares = 0;
        outcome.total_volume = 0;
        outcome.bump = ctx.bumps.outcome;

        emit!(OutcomeInitialized {
            market: market.key(),
            outcome: outcome.key(),
            outcome_index: outcome.outcome_index,
            label: outcome.label.clone(),
        });

        Ok(())
    }

    pub fn buy_shares(ctx: Context<BuyShares>, amount_in: u64) -> Result<()> {
        require!(amount_in > 0, HackOddsError::InvalidAmount);

        let now = Clock::get()?.unix_timestamp;
        ctx.accounts.market.assert_open_with_time(now)?;

        let price_bps = pricing::price_bps_for_shares(ctx.accounts.outcome.total_shares)?;
        let market_key = ctx.accounts.market.key();
        let outcome_index = ctx.accounts.outcome.outcome_index;

        // shares_out = amount_in / price_per_share, represented in basis points math.
        let shares_out = amount_in
            .checked_mul(BPS_DENOMINATOR)
            .ok_or(HackOddsError::MathOverflow)?
            .checked_div(price_bps)
            .ok_or(HackOddsError::MathOverflow)?;
        require!(shares_out > 0, HackOddsError::TradeTooSmall);

        token::transfer(ctx.accounts.transfer_to_vault_ctx(), amount_in)?;

        let position = &mut ctx.accounts.position;
        if position.user == Pubkey::default() {
            position.user = ctx.accounts.user.key();
            position.market = market_key;
            position.outcome_index = outcome_index;
            position.shares = 0;
            position.average_cost = 0;
            position.claimed = false;
            position.bump = ctx.bumps.position;
        }

        let prev_shares = position.shares;
        let new_shares = prev_shares
            .checked_add(shares_out)
            .ok_or(HackOddsError::MathOverflow)?;

        let weighted_prev_cost = position
            .average_cost
            .checked_mul(prev_shares)
            .ok_or(HackOddsError::MathOverflow)?;
        let weighted_new_cost = price_bps
            .checked_mul(shares_out)
            .ok_or(HackOddsError::MathOverflow)?;
        let blended_cost = weighted_prev_cost
            .checked_add(weighted_new_cost)
            .ok_or(HackOddsError::MathOverflow)?
            .checked_div(new_shares)
            .ok_or(HackOddsError::MathOverflow)?;

        position.shares = new_shares;
        position.average_cost = blended_cost;
        position.claimed = false;

        let outcome = &mut ctx.accounts.outcome;
        outcome.total_shares = outcome
            .total_shares
            .checked_add(shares_out)
            .ok_or(HackOddsError::MathOverflow)?;
        outcome.total_volume = outcome
            .total_volume
            .checked_add(amount_in)
            .ok_or(HackOddsError::MathOverflow)?;

        let market = &mut ctx.accounts.market;
        market.total_volume = market
            .total_volume
            .checked_add(amount_in)
            .ok_or(HackOddsError::MathOverflow)?;

        emit!(SharesBought {
            market: market.key(),
            outcome: outcome.key(),
            user: ctx.accounts.user.key(),
            amount_in,
            shares_out,
            price_bps,
        });

        Ok(())
    }

    pub fn sell_shares(ctx: Context<SellShares>, shares_in: u64) -> Result<()> {
        require!(shares_in > 0, HackOddsError::InvalidAmount);

        let now = Clock::get()?.unix_timestamp;
        ctx.accounts.market.assert_open_with_time(now)?;

        let price_bps = pricing::price_bps_for_shares(ctx.accounts.outcome.total_shares)?;
        let amount_out = shares_in
            .checked_mul(price_bps)
            .ok_or(HackOddsError::MathOverflow)?
            .checked_div(BPS_DENOMINATOR)
            .ok_or(HackOddsError::MathOverflow)?;
        require!(amount_out > 0, HackOddsError::TradeTooSmall);

        {
            let position = &mut ctx.accounts.position;
            require!(position.shares >= shares_in, HackOddsError::InsufficientShares);
            position.shares = position
                .shares
                .checked_sub(shares_in)
                .ok_or(HackOddsError::MathOverflow)?;
        }

        {
            let outcome = &mut ctx.accounts.outcome;
            outcome.total_shares = outcome
                .total_shares
                .checked_sub(shares_in)
                .ok_or(HackOddsError::MathOverflow)?;
            outcome.total_volume = outcome
                .total_volume
                .checked_add(amount_out)
                .ok_or(HackOddsError::MathOverflow)?;
        }

        let market_key = ctx.accounts.market.key();
        let vault_authority_bump = ctx.accounts.vault_state.vault_authority_bump;
        let vault_auth_bump_seed = [vault_authority_bump];
        let signer_seeds: &[&[u8]] = &[
            VAULT_AUTH_SEED,
            market_key.as_ref(),
            &vault_auth_bump_seed,
        ];
        let signer: &[&[&[u8]]] = &[signer_seeds];

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault_token_account.to_account_info(),
                    to: ctx.accounts.user_token_account.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                signer,
            ),
            amount_out,
        )?;

        emit!(SharesSold {
            market: ctx.accounts.market.key(),
            outcome: ctx.accounts.outcome.key(),
            user: ctx.accounts.user.key(),
            shares_in,
            amount_out,
            price_bps,
        });

        Ok(())
    }

    pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        market.assert_admin(ctx.accounts.authority.key())?;
        require!(market.status == MarketStatus::Open, HackOddsError::InvalidMarketState);

        market.status = MarketStatus::Closed;

        emit!(MarketClosed {
            market: market.key(),
            authority: ctx.accounts.authority.key(),
            closed_at: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    pub fn resolve_market(ctx: Context<ResolveMarket>, winning_outcome_index: u8) -> Result<()> {
        let market = &mut ctx.accounts.market;
        market.assert_admin(ctx.accounts.authority.key())?;
        require!(
            market.status == MarketStatus::Closed,
            HackOddsError::InvalidMarketState
        );
        require!(
            winning_outcome_index < market.outcome_count,
            HackOddsError::InvalidOutcomeIndex
        );

        market.winning_outcome_index = Some(winning_outcome_index);
        market.status = MarketStatus::Resolved;

        emit!(MarketResolved {
            market: market.key(),
            authority: ctx.accounts.authority.key(),
            winning_outcome_index,
            resolved_at: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    pub fn claim_payout(ctx: Context<ClaimPayout>) -> Result<()> {
        let market = &ctx.accounts.market;
        require!(
            market.status == MarketStatus::Resolved,
            HackOddsError::MarketNotResolved
        );

        let winner = market
            .winning_outcome_index
            .ok_or(HackOddsError::MarketNotResolved)?;

        let position = &mut ctx.accounts.position;
        require!(!position.claimed, HackOddsError::AlreadyClaimed);
        require!(position.outcome_index == winner, HackOddsError::NotWinningPosition);
        require!(position.shares > 0, HackOddsError::NoClaimableShares);

        // Hackathon-simple settlement: 1 share => 1 SHC token unit.
        // TODO: Upgrade to richer payout curves after hackathon demo.
        let payout_amount = {
            let position = &mut ctx.accounts.position;
            let payout_amount = position.shares;
            position.claimed = true;
            position.shares = 0;
            payout_amount
        };

        let market_key = ctx.accounts.market.key();
        let vault_authority_bump = ctx.accounts.vault_state.vault_authority_bump;
        let vault_auth_bump_seed = [vault_authority_bump];
        let signer_seeds: &[&[u8]] = &[
            VAULT_AUTH_SEED,
            market_key.as_ref(),
            &vault_auth_bump_seed,
        ];
        let signer: &[&[&[u8]]] = &[signer_seeds];

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault_token_account.to_account_info(),
                    to: ctx.accounts.user_token_account.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                signer,
            ),
            payout_amount,
        )?;

        emit!(PayoutClaimed {
            market: market.key(),
            user: ctx.accounts.user.key(),
            outcome_index: winner,
            payout_amount,
        });

        Ok(())
    }
}

mod pricing {
    use super::*;

    pub fn price_bps_for_shares(total_shares: u64) -> Result<u64> {
        // Deterministic linear model for hackathon demos.
        // price_bps = base + step * (total_shares / bucket)
        // TODO: Consider bounded LMSR-style approximation for better market dynamics.
        let bucketed = total_shares
            .checked_div(PRICE_SHARE_BUCKET)
            .ok_or(HackOddsError::MathOverflow)?;
        let dynamic_component = bucketed
            .checked_mul(PRICE_STEP_BPS)
            .ok_or(HackOddsError::MathOverflow)?;
        BASE_PRICE_BPS
            .checked_add(dynamic_component)
            .ok_or(HackOddsError::MathOverflow)
            .map_err(Into::into)
    }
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
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init_if_needed,
        payer = authority,
        space = 8 + Config::MAX_SIZE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(params: InitializeMarketParams)]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    pub mint: Box<Account<'info, Mint>>,

    #[account(
        init,
        payer = authority,
        space = 8 + Market::MAX_SIZE,
        seeds = [MARKET_SEED, params.market_slug_hash.as_ref()],
        bump
    )]
    pub market: Box<Account<'info, Market>>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump
    )]
    /// CHECK: PDA authority only signs SPL transfers from vault.
    pub vault_authority: UncheckedAccount<'info>,

    #[account(
        init,
        payer = authority,
        associated_token::mint = mint,
        associated_token::authority = vault_authority
    )]
    pub vault_token_account: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = authority,
        space = 8 + VaultState::MAX_SIZE,
        seeds = [VAULT_STATE_SEED, market.key().as_ref()],
        bump
    )]
    pub vault_state: Box<Account<'info, VaultState>>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

#[derive(Accounts)]
#[instruction(params: InitializeOutcomeParams)]
pub struct InitializeOutcomes<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        constraint = config.admin == authority.key() @ HackOddsError::Unauthorized
    )]
    pub config: Account<'info, Config>,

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
    pub market: Box<Account<'info, Market>>,

    #[account(
        mut,
        seeds = [OUTCOME_SEED, market.key().as_ref(), &[outcome.outcome_index]],
        bump = outcome.bump
    )]
    pub outcome: Box<Account<'info, Outcome>>,

    #[account(
        mut,
        seeds = [VAULT_STATE_SEED, market.key().as_ref()],
        bump = vault_state.bump,
        constraint = vault_state.market == market.key() @ HackOddsError::InvalidVaultState,
        constraint = vault_state.mint == market.mint @ HackOddsError::InvalidMint,
        constraint = vault_state.vault_token_account == vault_token_account.key() @ HackOddsError::InvalidVaultState,
        constraint = vault_state.vault_authority == vault_authority.key() @ HackOddsError::InvalidVaultState
    )]
    pub vault_state: Box<Account<'info, VaultState>>,

    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Position::MAX_SIZE,
        seeds = [
            POSITION_SEED,
            user.key().as_ref(),
            market.key().as_ref(),
            &[outcome.outcome_index]
        ],
        bump
    )]
    pub position: Box<Account<'info, Position>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = user
    )]
    pub user_token_account: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = vault_authority
    )]
    pub vault_token_account: Box<Account<'info, TokenAccount>>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump = vault_state.vault_authority_bump
    )]
    /// CHECK: PDA authority only signs SPL transfers from vault.
    pub vault_authority: UncheckedAccount<'info>,

    #[account(address = market.mint)]
    pub mint: Box<Account<'info, Mint>>,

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
        seeds = [VAULT_STATE_SEED, market.key().as_ref()],
        bump = vault_state.bump,
        constraint = vault_state.market == market.key() @ HackOddsError::InvalidVaultState,
        constraint = vault_state.mint == market.mint @ HackOddsError::InvalidMint,
        constraint = vault_state.vault_token_account == vault_token_account.key() @ HackOddsError::InvalidVaultState,
        constraint = vault_state.vault_authority == vault_authority.key() @ HackOddsError::InvalidVaultState
    )]
    pub vault_state: Account<'info, VaultState>,

    #[account(
        mut,
        seeds = [
            POSITION_SEED,
            user.key().as_ref(),
            market.key().as_ref(),
            &[outcome.outcome_index]
        ],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = user
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = vault_authority
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump = vault_state.vault_authority_bump
    )]
    /// CHECK: PDA authority only signs SPL transfers from vault.
    pub vault_authority: UncheckedAccount<'info>,

    #[account(address = market.mint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CloseMarket<'info> {
    pub authority: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        constraint = config.admin == authority.key() @ HackOddsError::Unauthorized
    )]
    pub config: Account<'info, Config>,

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
        seeds = [CONFIG_SEED],
        bump = config.bump,
        constraint = config.admin == authority.key() @ HackOddsError::Unauthorized
    )]
    pub config: Account<'info, Config>,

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
        seeds = [VAULT_STATE_SEED, market.key().as_ref()],
        bump = vault_state.bump,
        constraint = vault_state.market == market.key() @ HackOddsError::InvalidVaultState,
        constraint = vault_state.mint == market.mint @ HackOddsError::InvalidMint,
        constraint = vault_state.vault_token_account == vault_token_account.key() @ HackOddsError::InvalidVaultState,
        constraint = vault_state.vault_authority == vault_authority.key() @ HackOddsError::InvalidVaultState
    )]
    pub vault_state: Account<'info, VaultState>,

    #[account(
        mut,
        seeds = [
            POSITION_SEED,
            user.key().as_ref(),
            market.key().as_ref(),
            &[position.outcome_index]
        ],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = user
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = vault_authority
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(
        seeds = [VAULT_AUTH_SEED, market.key().as_ref()],
        bump = vault_state.vault_authority_bump
    )]
    /// CHECK: PDA authority only signs SPL transfers from vault.
    pub vault_authority: UncheckedAccount<'info>,

    #[account(address = market.mint)]
    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

#[account]
pub struct Config {
    pub admin: Pubkey,
    pub bump: u8,
}

impl Config {
    pub const MAX_SIZE: usize = 32 + 1;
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
    // NOTE: Question and market_type are capped for explicit account sizing.
    pub const QUESTION_MAX_LEN: usize = 280;
    pub const TYPE_MAX_LEN: usize = 32;
    pub const MAX_SIZE: usize =
        32 + 32 + (4 + Self::QUESTION_MAX_LEN) + (4 + Self::TYPE_MAX_LEN) + 8 + 1 + 1
            + (1 + 1)
            + 8
            + 32
            + 1
            + 8;

    fn assert_open_with_time(&self, now: i64) -> Result<()> {
        require!(self.status == MarketStatus::Open, HackOddsError::MarketNotOpen);
        require!(now <= self.close_time, HackOddsError::MarketClosed);
        Ok(())
    }

    fn assert_admin(&self, authority: Pubkey) -> Result<()> {
        require_keys_eq!(self.authority, authority, HackOddsError::Unauthorized);
        Ok(())
    }
}

#[account]
pub struct VaultState {
    pub market: Pubkey,
    pub mint: Pubkey,
    pub vault_authority: Pubkey,
    pub vault_token_account: Pubkey,
    pub vault_authority_bump: u8,
    pub bump: u8,
}

impl VaultState {
    pub const MAX_SIZE: usize = 32 + 32 + 32 + 32 + 1 + 1;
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
    pub const LABEL_MAX_LEN: usize = 64;
    pub const MAX_SIZE: usize = 32 + 1 + (4 + Self::LABEL_MAX_LEN) + 8 + 8 + 1;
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

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum MarketStatus {
    Open,
    Closed,
    Resolved,
}

#[event]
pub struct MarketInitialized {
    pub market: Pubkey,
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub close_time: i64,
    pub outcome_count: u8,
}

#[event]
pub struct OutcomeInitialized {
    pub market: Pubkey,
    pub outcome: Pubkey,
    pub outcome_index: u8,
    pub label: String,
}

#[event]
pub struct SharesBought {
    pub market: Pubkey,
    pub outcome: Pubkey,
    pub user: Pubkey,
    pub amount_in: u64,
    pub shares_out: u64,
    pub price_bps: u64,
}

#[event]
pub struct SharesSold {
    pub market: Pubkey,
    pub outcome: Pubkey,
    pub user: Pubkey,
    pub shares_in: u64,
    pub amount_out: u64,
    pub price_bps: u64,
}

#[event]
pub struct MarketClosed {
    pub market: Pubkey,
    pub authority: Pubkey,
    pub closed_at: i64,
}

#[event]
pub struct MarketResolved {
    pub market: Pubkey,
    pub authority: Pubkey,
    pub winning_outcome_index: u8,
    pub resolved_at: i64,
}

#[event]
pub struct PayoutClaimed {
    pub market: Pubkey,
    pub user: Pubkey,
    pub outcome_index: u8,
    pub payout_amount: u64,
}

#[error_code]
pub enum HackOddsError {
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Invalid close time")]
    InvalidCloseTime,
    #[msg("Invalid question")]
    InvalidQuestion,
    #[msg("Question exceeds max length")]
    QuestionTooLong,
    #[msg("Market type exceeds max length")]
    MarketTypeTooLong,
    #[msg("Invalid outcome count")]
    InvalidOutcomeCount,
    #[msg("Invalid outcome index")]
    InvalidOutcomeIndex,
    #[msg("Invalid outcome label")]
    InvalidOutcomeLabel,
    #[msg("Outcome label exceeds max length")]
    OutcomeLabelTooLong,
    #[msg("Market is not open")]
    MarketNotOpen,
    #[msg("Market is closed for trading")]
    MarketClosed,
    #[msg("Market is not resolved")]
    MarketNotResolved,
    #[msg("Invalid market state")]
    InvalidMarketState,
    #[msg("Invalid trade amount")]
    InvalidAmount,
    #[msg("Trade too small for current price")]
    TradeTooSmall,
    #[msg("Insufficient shares")]
    InsufficientShares,
    #[msg("Position already claimed")]
    AlreadyClaimed,
    #[msg("Position is not for the winning outcome")]
    NotWinningPosition,
    #[msg("No claimable shares")]
    NoClaimableShares,
    #[msg("Invalid vault state")]
    InvalidVaultState,
    #[msg("Invalid mint")]
    InvalidMint,
    #[msg("Math overflow")]
    MathOverflow,
}

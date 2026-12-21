//! HackOdds: free-to-play prediction markets on Solana.
//!
//! Credits are play money held as `UserAccount.balance` inside this program.
//! There is no token, no mint and no transfer instruction. Markets price
//! shares with a fixed-point LMSR (`lmsr.rs`); every rule lives in
//! `logic.rs` so it can be tested on the host. See `docs/prod-v2-spec.md`.

use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod lmsr;
pub mod logic;
pub mod state;

#[cfg(test)]
mod tests;

use errors::HackOddsError;
use events::*;
use state::*;

declare_id!("5L1zpnbgDyqcWeqKXp3cBmxhZ3kkX9GmsuZuajSxwme5");

#[program]
pub mod hack_odds {
    use super::*;

    /// One-time setup. The signer must be this program's upgrade authority.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        signup_grant: u64,
        max_liquidity_b: u64,
    ) -> Result<()> {
        logic::assert_upgrade_authority(
            ctx.accounts.program.programdata_address()?,
            ctx.accounts.program_data.key(),
            ctx.accounts.program_data.upgrade_authority_address,
            ctx.accounts.authority.key(),
        )?;
        logic::initialize_config(
            &mut ctx.accounts.config,
            ctx.accounts.authority.key(),
            signup_grant,
            max_liquidity_b,
            ctx.bumps.config,
        )
    }

    /// Admin only. Approves (active = true) or suspends an organizer wallet.
    pub fn set_organizer(ctx: Context<SetOrganizer>, active: bool) -> Result<()> {
        logic::set_organizer(
            &ctx.accounts.config,
            ctx.accounts.admin.key(),
            &mut ctx.accounts.organizer,
            ctx.accounts.organizer_authority.key(),
            active,
            ctx.bumps.organizer,
        )
    }

    /// Creates the signer's UserAccount and credits the signup grant, once.
    pub fn register_user(ctx: Context<RegisterUser>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let accounts = ctx.accounts;
        logic::register_user(
            &mut accounts.config,
            &mut accounts.user_account,
            accounts.user.key(),
            now,
            ctx.bumps.user_account,
        )?;
        emit!(UserRegistered {
            user: accounts.user.key(),
            grant: accounts.user_account.balance,
            total_users: accounts.config.total_users,
        });
        Ok(())
    }

    pub fn create_market(
        ctx: Context<CreateMarket>,
        slug_hash: [u8; 32],
        question: String,
        outcome_labels: Vec<String>,
        liquidity_b: u64,
        close_time: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let accounts = ctx.accounts;
        let subsidy = logic::create_market(
            &mut accounts.config,
            accounts.creator.key(),
            accounts.organizer.as_deref().map(|o| &**o),
            &mut accounts.market,
            logic::CreateMarketArgs {
                slug_hash,
                question,
                outcome_labels,
                liquidity_b,
                close_time,
            },
            now,
            ctx.bumps.market,
        )?;
        let market = &accounts.market;
        emit!(MarketCreated {
            market: market.key(),
            creator: market.creator,
            slug_hash,
            question: market.question.clone(),
            outcome_labels: market.outcome_labels.clone(),
            liquidity_b,
            subsidy,
            close_time,
        });
        Ok(())
    }

    /// Buys `shares` micro-shares of `outcome`, paying at most `max_cost` micro-credits.
    pub fn buy(ctx: Context<Buy>, outcome: u8, shares: u64, max_cost: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let accounts = ctx.accounts;
        let market_key = accounts.market.key();
        let user_key = accounts.user.key();
        logic::ensure_position(
            &mut accounts.position,
            market_key,
            user_key,
            accounts.market.q.len(),
            ctx.bumps.position,
        )?;
        let cost = logic::buy(
            &mut accounts.market,
            &mut accounts.position,
            &mut accounts.user_account,
            outcome,
            shares,
            max_cost,
            now,
        )?;
        emit!(Traded {
            market: market_key,
            user: user_key,
            outcome,
            side: TradeSide::Buy,
            shares,
            amount: cost,
            q_after: accounts.market.q.clone(),
            pool_after: accounts.market.pool,
        });
        Ok(())
    }

    /// Sells `shares` micro-shares of `outcome`, receiving at least `min_proceeds` micro-credits.
    pub fn sell(ctx: Context<Sell>, outcome: u8, shares: u64, min_proceeds: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let accounts = ctx.accounts;
        let proceeds = logic::sell(
            &mut accounts.market,
            &mut accounts.position,
            &mut accounts.user_account,
            outcome,
            shares,
            min_proceeds,
            now,
        )?;
        emit!(Traded {
            market: accounts.market.key(),
            user: accounts.user.key(),
            outcome,
            side: TradeSide::Sell,
            shares,
            amount: proceeds,
            q_after: accounts.market.q.clone(),
            pool_after: accounts.market.pool,
        });
        Ok(())
    }

    /// Creator or admin any time; anyone once close_time has passed.
    pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let accounts = ctx.accounts;
        logic::close_market(
            &mut accounts.market,
            accounts.config.admin,
            accounts.authority.key(),
            now,
        )?;
        emit!(MarketClosed {
            market: accounts.market.key(),
            closed_by: accounts.authority.key(),
            closed_at: now,
        });
        Ok(())
    }

    /// Creator or admin, once the market is Closed.
    pub fn resolve_market(ctx: Context<ResolveMarket>, winning_outcome: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let accounts = ctx.accounts;
        logic::resolve_market(
            &mut accounts.market,
            accounts.config.admin,
            accounts.authority.key(),
            winning_outcome,
            now,
        )?;
        emit!(MarketResolved {
            market: accounts.market.key(),
            resolved_by: accounts.authority.key(),
            winning_outcome,
            resolved_at: now,
        });
        Ok(())
    }

    /// Pays one credit per winning share into the user's balance.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let accounts = ctx.accounts;
        let (outcome, payout) = logic::claim(
            &mut accounts.market,
            &mut accounts.position,
            &mut accounts.user_account,
        )?;
        emit!(Claimed {
            market: accounts.market.key(),
            user: accounts.user.key(),
            outcome,
            payout,
        });
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    /// Must be the program's upgrade authority.
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = payer,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,

    /// This program. Its ProgramData address is checked in the handler.
    pub program: Program<'info, crate::program::HackOdds>,

    /// This program's ProgramData; its upgrade authority must be `authority`.
    pub program_data: Account<'info, ProgramData>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetOrganizer<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    pub admin: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ HackOddsError::Unauthorized
    )]
    pub config: Account<'info, Config>,

    /// CHECK: only its address is used, as the organizer's wallet.
    pub organizer_authority: UncheckedAccount<'info>,

    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + Organizer::INIT_SPACE,
        seeds = [ORGANIZER_SEED, organizer_authority.key().as_ref()],
        bump
    )]
    pub organizer: Account<'info, Organizer>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterUser<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    pub user: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = payer,
        space = 8 + UserAccount::INIT_SPACE,
        seeds = [USER_SEED, user.key().as_ref()],
        bump
    )]
    pub user_account: Account<'info, UserAccount>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(slug_hash: [u8; 32])]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    /// Admin, or a wallet with an active Organizer account.
    pub creator: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,

    /// The creator's Organizer PDA, or null when the creator is the admin.
    #[account(
        seeds = [ORGANIZER_SEED, creator.key().as_ref()],
        bump = organizer.bump
    )]
    pub organizer: Option<Box<Account<'info, Organizer>>>,

    #[account(
        init,
        payer = payer,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, slug_hash.as_ref()],
        bump
    )]
    pub market: Box<Account<'info, Market>>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Buy<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [USER_SEED, user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.authority == user.key() @ HackOddsError::Unauthorized
    )]
    pub user_account: Box<Account<'info, UserAccount>>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,

    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump
    )]
    pub position: Box<Account<'info, Position>>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Sell<'info> {
    pub payer: Signer<'info>,

    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [USER_SEED, user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.authority == user.key() @ HackOddsError::Unauthorized
    )]
    pub user_account: Box<Account<'info, UserAccount>>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,

    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump = position.bump,
        constraint = position.owner == user.key() @ HackOddsError::Unauthorized,
        constraint = position.market == market.key() @ HackOddsError::Unauthorized
    )]
    pub position: Box<Account<'info, Position>>,
}

#[derive(Accounts)]
pub struct CloseMarket<'info> {
    pub payer: Signer<'info>,

    /// Creator or admin, or anyone after close_time.
    pub authority: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
pub struct ResolveMarket<'info> {
    pub payer: Signer<'info>,

    /// Creator or admin.
    pub authority: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    pub payer: Signer<'info>,

    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [USER_SEED, user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.authority == user.key() @ HackOddsError::Unauthorized
    )]
    pub user_account: Box<Account<'info, UserAccount>>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.slug_hash.as_ref()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,

    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump = position.bump,
        constraint = position.owner == user.key() @ HackOddsError::Unauthorized,
        constraint = position.market == market.key() @ HackOddsError::Unauthorized
    )]
    pub position: Box<Account<'info, Position>>,
}

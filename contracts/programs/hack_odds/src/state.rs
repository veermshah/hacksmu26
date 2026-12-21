use anchor_lang::prelude::*;

pub const CONFIG_SEED: &[u8] = b"config";
pub const USER_SEED: &[u8] = b"user";
pub const ORGANIZER_SEED: &[u8] = b"organizer";
pub const MARKET_SEED: &[u8] = b"market";
pub const POSITION_SEED: &[u8] = b"position";

/// Bytes, not characters.
pub const QUESTION_MAX_LEN: usize = 160;
/// Bytes, not characters.
pub const LABEL_MAX_LEN: usize = 32;
pub const MIN_OUTCOMES: usize = crate::lmsr::MIN_OUTCOMES;
pub const MAX_OUTCOMES: usize = crate::lmsr::MAX_OUTCOMES;

/// 1 credit in micro-credits.
pub const ONE_CREDIT: u64 = 1_000_000;
pub const DEFAULT_SIGNUP_GRANT: u64 = 1_000 * ONE_CREDIT;

#[account]
#[derive(InitSpace, Debug)]
pub struct Config {
    pub admin: Pubkey,
    /// Micro-credits given once to each new user.
    pub signup_grant: u64,
    /// Largest liquidity parameter b (micro-credits) a market may use.
    pub max_liquidity_b: u64,
    /// Sum of all market subsidies (play money created by the program).
    pub total_subsidy: u64,
    pub total_users: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct UserAccount {
    pub authority: Pubkey,
    /// Micro-credits. Only this program moves them; there is no transfer.
    pub balance: u64,
    /// Micro-credits paid and received across all trades.
    pub total_volume: u64,
    /// Net credit flow from trading: -cost on buy, +proceeds on sell, +payout on claim.
    pub realized_pnl: i64,
    pub created_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct Organizer {
    pub authority: Pubkey,
    pub approved_by: Pubkey,
    pub active: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MarketStatus {
    Open,
    Closed,
    Resolved,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum TradeSide {
    Buy,
    Sell,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct Market {
    pub creator: Pubkey,
    pub slug_hash: [u8; 32],
    #[max_len(160)]
    pub question: String,
    #[max_len(8, 32)]
    pub outcome_labels: Vec<String>,
    /// LMSR liquidity parameter, micro-credits.
    pub liquidity_b: u64,
    /// Outstanding micro-shares per outcome. After resolution, `q[winning]`
    /// counts winning shares not yet claimed (claims subtract from it).
    #[max_len(8)]
    pub q: Vec<u64>,
    /// Micro-credits held for payouts.
    pub pool: u64,
    /// Micro-credits the house put in at creation: ceil(b * ln n).
    pub subsidy: u64,
    pub total_volume: u64,
    pub close_time: i64,
    pub status: MarketStatus,
    pub winning_outcome: Option<u8>,
    pub created_at: i64,
    pub resolved_at: Option<i64>,
    pub bump: u8,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    /// Micro-shares held per outcome.
    #[max_len(8)]
    pub shares: Vec<u64>,
    /// Net micro-credits put into this market (buys minus sells, floored at 0).
    pub cost_basis: u64,
    pub claimed: bool,
    pub bump: u8,
}

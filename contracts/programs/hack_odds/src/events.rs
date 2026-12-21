use anchor_lang::prelude::*;

use crate::state::TradeSide;

#[event]
pub struct UserRegistered {
    pub user: Pubkey,
    pub grant: u64,
    pub total_users: u64,
}

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub slug_hash: [u8; 32],
    pub question: String,
    pub outcome_labels: Vec<String>,
    pub liquidity_b: u64,
    pub subsidy: u64,
    pub close_time: i64,
}

#[event]
pub struct Traded {
    pub market: Pubkey,
    pub user: Pubkey,
    pub outcome: u8,
    pub side: TradeSide,
    /// Micro-shares bought or sold.
    pub shares: u64,
    /// Micro-credits paid (buy) or received (sell).
    pub amount: u64,
    pub q_after: Vec<u64>,
    pub pool_after: u64,
}

#[event]
pub struct MarketClosed {
    pub market: Pubkey,
    pub closed_by: Pubkey,
    pub closed_at: i64,
}

#[event]
pub struct MarketResolved {
    pub market: Pubkey,
    pub resolved_by: Pubkey,
    pub winning_outcome: u8,
    pub resolved_at: i64,
}

#[event]
pub struct Claimed {
    pub market: Pubkey,
    pub user: Pubkey,
    pub outcome: u8,
    /// Micro-credits paid out (one per winning micro-share).
    pub payout: u64,
}

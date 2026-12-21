use anchor_lang::prelude::*;

#[error_code]
pub enum HackOddsError {
    #[msg("Signer is not allowed to do this")]
    Unauthorized,
    #[msg("Outcome index is out of range")]
    InvalidOutcome,
    #[msg("A market needs between 2 and 8 outcomes")]
    InvalidOutcomeCount,
    #[msg("Question is longer than 160 bytes")]
    QuestionTooLong,
    #[msg("Outcome label is longer than 32 bytes")]
    LabelTooLong,
    #[msg("Liquidity parameter b is above the configured maximum")]
    LiquidityTooHigh,
    #[msg("Close time must be in the future")]
    InvalidCloseTime,
    #[msg("Market is not open")]
    MarketNotOpen,
    #[msg("Market is past its close time")]
    MarketClosedForTrading,
    #[msg("Market is not closed")]
    MarketNotClosed,
    #[msg("Market is not resolved")]
    MarketNotResolved,
    #[msg("Position already claimed")]
    AlreadyClaimed,
    #[msg("Position holds no winning shares")]
    NothingToClaim,
    #[msg("Not enough credits")]
    InsufficientBalance,
    #[msg("Not enough shares")]
    InsufficientShares,
    #[msg("Price moved past the slippage limit")]
    SlippageExceeded,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Trade would leave the pool unable to pay every winning share")]
    PoolInvariant,
}

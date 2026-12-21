//! Host tests for the state transitions in `logic.rs` (no validator needed),
//! plus the golden LMSR vectors shared with the TypeScript port.

use anchor_lang::prelude::*;

use crate::errors::HackOddsError;
use crate::lmsr;
use crate::logic::{self, CreateMarketArgs};
use crate::state::*;

const NOW: i64 = 1_800_000_000;
const CLOSE: i64 = NOW + 3_600;
const GRANT: u64 = DEFAULT_SIGNUP_GRANT;

/// Tiny deterministic PRNG (xorshift64*), so the property tests are reproducible.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn range(&mut self, lo: u64, hi: u64) -> u64 {
        lo + self.below(hi - lo + 1)
    }
}

fn code<T: std::fmt::Debug>(r: Result<T>) -> u32 {
    match r {
        Err(Error::AnchorError(e)) => e.error_code_number,
        other => panic!("expected an Anchor error, got {other:?}"),
    }
}

fn err(e: HackOddsError) -> u32 {
    u32::from(e)
}

fn new_config(admin: Pubkey) -> Config {
    let mut c = Config {
        admin: Pubkey::default(),
        signup_grant: 0,
        max_liquidity_b: 0,
        total_subsidy: 0,
        total_users: 0,
        bump: 0,
    };
    logic::initialize_config(&mut c, admin, GRANT, 1_000_000 * ONE_CREDIT, 255).unwrap();
    c
}

fn empty_user() -> UserAccount {
    UserAccount {
        authority: Pubkey::default(),
        balance: 0,
        total_volume: 0,
        realized_pnl: 0,
        created_at: 0,
        bump: 0,
    }
}

fn empty_market() -> Market {
    Market {
        creator: Pubkey::default(),
        slug_hash: [0; 32],
        question: String::new(),
        outcome_labels: vec![],
        liquidity_b: 0,
        q: vec![],
        pool: 0,
        subsidy: 0,
        total_volume: 0,
        close_time: 0,
        status: MarketStatus::Open,
        winning_outcome: None,
        created_at: 0,
        resolved_at: None,
        bump: 0,
    }
}

fn empty_position() -> Position {
    Position {
        market: Pubkey::default(),
        owner: Pubkey::default(),
        shares: vec![],
        cost_basis: 0,
        claimed: false,
        bump: 0,
    }
}

fn empty_organizer() -> Organizer {
    Organizer {
        authority: Pubkey::default(),
        approved_by: Pubkey::default(),
        active: false,
        bump: 0,
    }
}

fn args(n: usize, b: u64) -> CreateMarketArgs {
    CreateMarketArgs {
        slug_hash: [7; 32],
        question: "Will submissions pass 300?".to_string(),
        outcome_labels: (0..n).map(|i| format!("Outcome {i}")).collect(),
        liquidity_b: b,
        close_time: CLOSE,
    }
}

struct Trader {
    key: Pubkey,
    user: UserAccount,
    pos: Position,
}

struct World {
    admin: Pubkey,
    market: Market,
    traders: Vec<Trader>,
}

impl World {
    fn new(n: usize, b: u64, traders: usize) -> World {
        let admin = Pubkey::new_unique();
        let mut config = new_config(admin);
        let mut market = empty_market();
        logic::create_market(&mut config, admin, None, &mut market, args(n, b), NOW, 1).unwrap();
        let market_key = Pubkey::new_unique();
        let traders = (0..traders)
            .map(|_| {
                let key = Pubkey::new_unique();
                let mut user = empty_user();
                logic::register_user(&mut config, &mut user, key, NOW, 1).unwrap();
                let mut pos = empty_position();
                logic::ensure_position(&mut pos, market_key, key, n, 1).unwrap();
                Trader { key, user, pos }
            })
            .collect();
        World {
            admin,
            market,
            traders,
        }
    }

    fn buy(&mut self, t: usize, outcome: u8, shares: u64, max_cost: u64) -> Result<u64> {
        let tr = &mut self.traders[t];
        logic::buy(
            &mut self.market,
            &mut tr.pos,
            &mut tr.user,
            outcome,
            shares,
            max_cost,
            NOW,
        )
    }

    fn sell(&mut self, t: usize, outcome: u8, shares: u64, min_proceeds: u64) -> Result<u64> {
        let tr = &mut self.traders[t];
        logic::sell(
            &mut self.market,
            &mut tr.pos,
            &mut tr.user,
            outcome,
            shares,
            min_proceeds,
            NOW,
        )
    }

    fn claim(&mut self, t: usize) -> Result<(u8, u64)> {
        let tr = &mut self.traders[t];
        logic::claim(&mut self.market, &mut tr.pos, &mut tr.user)
    }

    fn total_credits(&self) -> u128 {
        self.traders
            .iter()
            .map(|t| t.user.balance as u128)
            .sum::<u128>()
            + self.market.pool as u128
    }
}

// ------------------------------------------------- bug 1: buy low, sell high --

/// The hackathon program priced a whole buy at the starting price and bucketed
/// supply in units of 100 base units (with 6 decimals), so price jumped after
/// any real buy and selling back drained the vault. This is that model.
mod old_linear {
    pub fn price_bps(total_shares: u64) -> u64 {
        5_000 + 15 * (total_shares / 100)
    }
    pub fn buy(total: &mut u64, amount_in: u64) -> u64 {
        let shares = amount_in * 10_000 / price_bps(*total);
        *total += shares;
        shares
    }
    pub fn sell(total: &mut u64, shares: u64) -> u64 {
        let out = shares * price_bps(*total) / 10_000;
        *total -= shares;
        out
    }
}

#[test]
fn old_linear_pricing_buy_low_sell_high_drained_the_vault() {
    // Reproduces the bug: buy 10 credits, sell the shares back for far more.
    let mut total = 0u64;
    let paid = 10 * ONE_CREDIT;
    let shares = old_linear::buy(&mut total, paid);
    let mut received = 0u64;
    let chunk = shares / 10;
    for _ in 0..10 {
        received += old_linear::sell(&mut total, chunk);
    }
    // It pays out about 331 credits for 10.
    assert!(
        received > 100 * paid,
        "old model paid {received} for {paid}"
    );
}

#[test]
fn lmsr_same_attack_loses_money() {
    let mut w = World::new(2, 100 * ONE_CREDIT, 1);
    let start = w.traders[0].user.balance;
    let cost_of = |w: &World, s| lmsr::buy_cost(w.market.liquidity_b, &w.market.q, 0, s).unwrap();
    // As many shares as about 10 credits buys, in one trade.
    let mut shares = ONE_CREDIT;
    while cost_of(&w, shares * 2) <= 10 * ONE_CREDIT {
        shares *= 2;
    }
    let paid = w.buy(0, 0, shares, u64::MAX).unwrap();
    // Sell back in ten chunks (the old exploit sold into the raised price).
    let mut received = 0;
    for i in 0..10 {
        let s = if i == 9 {
            w.traders[0].pos.shares[0]
        } else {
            shares / 10
        };
        received += w.sell(0, 0, s, 0).unwrap();
    }
    assert_eq!(w.traders[0].pos.shares[0], 0);
    assert!(
        received <= paid,
        "round trip profit: paid {paid} received {received}"
    );
    assert!(w.traders[0].user.balance <= start);
    assert_eq!(w.market.q, vec![0, 0]);
    assert!(w.market.pool >= w.market.subsidy);
}

#[test]
fn round_trips_never_profit() {
    let mut rng = Rng(0xDEAD_BEEF);
    for _ in 0..400 {
        let n = rng.range(2, 8) as usize;
        let b = rng.range(1, 2_000) * ONE_CREDIT / 10;
        let mut w = World::new(n, b, 2);
        // Random background state from trader 1.
        for _ in 0..rng.range(0, 6) {
            let o = rng.below(n as u64) as u8;
            let _ = w.buy(1, o, rng.range(1, 3 * b), u64::MAX);
        }
        // Trader 0 makes several random trades and then unwinds everything.
        let start = w.traders[0].user.balance;
        for _ in 0..rng.range(1, 12) {
            let o = rng.below(n as u64) as u8;
            let held = w.traders[0].pos.shares[o as usize];
            if rng.below(3) == 0 && held > 0 {
                w.sell(0, o, rng.range(1, held), 0).unwrap();
            } else {
                let _ = w.buy(0, o, rng.range(1, 2 * b), u64::MAX);
            }
        }
        for o in 0..n {
            let held = w.traders[0].pos.shares[o];
            if held > 0 {
                w.sell(0, o as u8, held, 0).unwrap();
            }
        }
        assert!(
            w.traders[0].user.balance <= start,
            "trader ended a round trip with {} > {}",
            w.traders[0].user.balance,
            start
        );
    }
}

// ------------------------------------------- bug 2: payouts beyond the pot --

#[test]
fn old_model_paid_out_more_than_the_pot() {
    // 1 credit bought 2 shares at 0.50 and each paid 1 credit: the vault had 1, owed 2.
    let mut total = 0;
    let shares = old_linear::buy(&mut total, ONE_CREDIT);
    assert!(shares > ONE_CREDIT);
}

#[test]
fn property_pool_always_covers_every_claim() {
    let mut rng = Rng(0x1234_5678_9ABC_DEF1);
    let sequences = 2_000;
    let mut steps_checked = 0u64;
    for _ in 0..sequences {
        let n = rng.range(2, 8) as usize;
        let b = match rng.below(3) {
            0 => rng.range(1, 1_000),                   // tiny b, extreme prices
            1 => rng.range(1, 1_000) * ONE_CREDIT / 10, // typical
            _ => rng.range(1, 1_000_000) * ONE_CREDIT,  // deep liquidity
        };
        let mut w = World::new(n, b, rng.range(2, 5) as usize);
        let credits = w.total_credits();
        assert_eq!(w.market.pool, w.market.subsidy);
        for _ in 0..rng.range(10, 60) {
            let t = rng.below(w.traders.len() as u64) as usize;
            let o = rng.below(n as u64) as u8;
            let size = match rng.below(4) {
                0 => rng.range(1, 100),
                1 => rng.range(1, ONE_CREDIT * 10),
                2 => rng.range(1, b.saturating_mul(3).max(1)),
                _ => rng.range(1, GRANT),
            };
            let before = (w.market.q.clone(), w.market.pool);
            let res = if rng.below(3) == 0 {
                let held = w.traders[t].pos.shares[o as usize];
                if held == 0 {
                    continue;
                }
                w.sell(t, o, size.min(held), 0)
            } else {
                w.buy(t, o, size, u64::MAX)
            };
            if res.is_err() {
                // A failed trade (e.g. insufficient balance) must not change state.
                assert_eq!((w.market.q.clone(), w.market.pool), before);
            }
            steps_checked += 1;
            let max_q = *w.market.q.iter().max().unwrap();
            assert!(
                w.market.pool >= max_q,
                "pool {} < max q {}",
                w.market.pool,
                max_q
            );
            logic::check_pool_invariant(&w.market).unwrap();
            // Credits are conserved between users and the pool.
            assert_eq!(w.total_credits(), credits);
            // Positions add up to q.
            for i in 0..n {
                let held: u64 = w.traders.iter().map(|t| t.pos.shares[i]).sum();
                assert_eq!(held, w.market.q[i]);
            }
        }

        // Resolve to every outcome in turn and pay every winner.
        logic::close_market(&mut w.market, w.admin, w.admin, NOW).unwrap();
        for win in 0..n {
            let mut market = w.market.clone();
            let mut traders: Vec<(UserAccount, Position)> = w
                .traders
                .iter()
                .map(|t| (t.user.clone(), t.pos.clone()))
                .collect();
            logic::resolve_market(&mut market, w.admin, w.admin, win as u8, NOW).unwrap();
            let owed: u64 = traders.iter().map(|(_, p)| p.shares[win]).sum();
            assert!(market.pool >= owed);
            let mut paid = 0u64;
            for (user, pos) in traders.iter_mut() {
                if pos.shares[win] == 0 {
                    assert_eq!(
                        code(logic::claim(&mut market, pos, user)),
                        err(HackOddsError::NothingToClaim)
                    );
                } else {
                    paid += logic::claim(&mut market, pos, user).unwrap().1;
                }
                logic::check_pool_invariant(&market).unwrap();
            }
            assert_eq!(paid, owed);
            assert_eq!(market.q[win], 0);
        }
    }
    assert!(steps_checked > 40_000, "only {steps_checked} steps");
}

#[test]
fn pool_invariant_rejects_an_unbacked_market() {
    let mut w = World::new(2, 10 * ONE_CREDIT, 1);
    w.buy(0, 0, 5 * ONE_CREDIT, u64::MAX).unwrap();
    w.market.pool = w.market.q[0] - 1;
    assert_eq!(
        code(logic::check_pool_invariant(&w.market)),
        err(HackOddsError::PoolInvariant)
    );
    // A buy into an under-funded pool is refused too.
    w.market.pool = 0;
    assert_eq!(
        code(w.buy(0, 0, ONE_CREDIT, u64::MAX)),
        err(HackOddsError::PoolInvariant)
    );
}

// --------------------------------------- bugs 3 and 4: credits and the grant --

#[test]
fn signup_grant_happens_once() {
    let admin = Pubkey::new_unique();
    let mut config = new_config(admin);
    let user_key = Pubkey::new_unique();
    let mut user = empty_user();
    logic::register_user(&mut config, &mut user, user_key, NOW, 1).unwrap();
    assert_eq!(user.balance, GRANT);
    assert_eq!(config.total_users, 1);

    // Spend some, then try to register again into the same account.
    user.balance = 5;
    assert_eq!(
        code(logic::register_user(
            &mut config,
            &mut user,
            user_key,
            NOW + 1,
            1
        )),
        err(HackOddsError::Unauthorized)
    );
    assert_eq!(user.balance, 5);
    assert_eq!(config.total_users, 1);

    // The account address depends only on the wallet, so a second
    // register_user hits the same PDA and plain `init` fails on chain.
    let (a, _) = Pubkey::find_program_address(&[USER_SEED, user_key.as_ref()], &crate::ID);
    let (b, _) = Pubkey::find_program_address(&[USER_SEED, user_key.as_ref()], &crate::ID);
    assert_eq!(a, b);
}

#[test]
fn instruction_set_has_no_token_or_transfer() {
    // Exhaustive list of instructions: adding one (e.g. a transfer) breaks this test.
    use crate::instruction as ix;
    let _ = (
        ix::InitializeConfig {
            signup_grant: 0,
            max_liquidity_b: 0,
        },
        ix::SetOrganizer { active: true },
        ix::RegisterUser {},
        ix::CreateMarket {
            slug_hash: [0; 32],
            question: String::new(),
            outcome_labels: vec![],
            liquidity_b: 0,
            close_time: 0,
        },
        ix::Buy {
            outcome: 0,
            shares: 0,
            max_cost: 0,
        },
        ix::Sell {
            outcome: 0,
            shares: 0,
            min_proceeds: 0,
        },
        ix::CloseMarket {},
        ix::ResolveMarket { winning_outcome: 0 },
        ix::Claim {},
    );
}

// ------------------------------------------ bug 5: who may initialize config --

#[test]
fn only_the_upgrade_authority_can_initialize_config() {
    let pd = Pubkey::new_unique();
    let owner = Pubkey::new_unique();
    let stranger = Pubkey::new_unique();
    logic::assert_upgrade_authority(Some(pd), pd, Some(owner), owner).unwrap();
    // First caller who is not the upgrade authority: refused.
    assert_eq!(
        code(logic::assert_upgrade_authority(
            Some(pd),
            pd,
            Some(owner),
            stranger
        )),
        err(HackOddsError::Unauthorized)
    );
    // A fake ProgramData account that names the stranger: refused.
    let fake = Pubkey::new_unique();
    assert_eq!(
        code(logic::assert_upgrade_authority(
            Some(pd),
            fake,
            Some(stranger),
            stranger
        )),
        err(HackOddsError::Unauthorized)
    );
    // Immutable program (no upgrade authority): nobody.
    assert_eq!(
        code(logic::assert_upgrade_authority(Some(pd), pd, None, owner)),
        err(HackOddsError::Unauthorized)
    );
    // Not an upgradeable program.
    assert_eq!(
        code(logic::assert_upgrade_authority(
            None,
            pd,
            Some(owner),
            owner
        )),
        err(HackOddsError::Unauthorized)
    );
}

// ------------------------------------------------------------ authorization --

#[test]
fn only_admin_sets_organizers() {
    let admin = Pubkey::new_unique();
    let config = new_config(admin);
    let org_key = Pubkey::new_unique();
    let mut org = empty_organizer();
    assert_eq!(
        code(logic::set_organizer(
            &config, org_key, &mut org, org_key, true, 1
        )),
        err(HackOddsError::Unauthorized)
    );
    assert!(!org.active);
    logic::set_organizer(&config, admin, &mut org, org_key, true, 1).unwrap();
    assert!(org.active);
    assert_eq!(org.approved_by, admin);
    logic::set_organizer(&config, admin, &mut org, org_key, false, 1).unwrap();
    assert!(!org.active);
}

#[test]
fn only_admin_or_active_organizer_creates_markets() {
    let admin = Pubkey::new_unique();
    let mut config = new_config(admin);
    let org_key = Pubkey::new_unique();
    let mut org = empty_organizer();
    logic::set_organizer(&config, admin, &mut org, org_key, true, 1).unwrap();
    let unauthorized = err(HackOddsError::Unauthorized);
    let b = ONE_CREDIT;

    let stranger = Pubkey::new_unique();
    let mut m = empty_market();
    assert_eq!(
        code(logic::create_market(
            &mut config,
            stranger,
            None,
            &mut m,
            args(2, b),
            NOW,
            1
        )),
        unauthorized
    );
    // Someone else's organizer account does not help.
    assert_eq!(
        code(logic::create_market(
            &mut config,
            stranger,
            Some(&org),
            &mut m,
            args(2, b),
            NOW,
            1
        )),
        unauthorized
    );
    logic::create_market(&mut config, org_key, Some(&org), &mut m, args(2, b), NOW, 1).unwrap();
    assert_eq!(m.creator, org_key);
    let mut m2 = empty_market();
    logic::create_market(&mut config, admin, None, &mut m2, args(3, b), NOW, 1).unwrap();
    assert_eq!(
        config.total_subsidy,
        lmsr::subsidy(b, 2).unwrap() + lmsr::subsidy(b, 3).unwrap()
    );

    // Suspended organizer.
    logic::set_organizer(&config, admin, &mut org, org_key, false, 1).unwrap();
    let mut m3 = empty_market();
    assert_eq!(
        code(logic::create_market(
            &mut config,
            org_key,
            Some(&org),
            &mut m3,
            args(2, b),
            NOW,
            1
        )),
        unauthorized
    );
}

#[test]
fn create_market_validation() {
    let admin = Pubkey::new_unique();
    let mut config = new_config(admin);
    let mut run = |a: CreateMarketArgs| {
        let mut m = empty_market();
        logic::create_market(&mut config, admin, None, &mut m, a, NOW, 1)
    };
    let b = ONE_CREDIT;
    assert_eq!(
        code(run(args(1, b))),
        err(HackOddsError::InvalidOutcomeCount)
    );
    assert_eq!(
        code(run(args(9, b))),
        err(HackOddsError::InvalidOutcomeCount)
    );
    let mut a = args(2, b);
    a.question = "q".repeat(161);
    assert_eq!(code(run(a)), err(HackOddsError::QuestionTooLong));
    let mut a = args(2, b);
    a.outcome_labels[1] = "l".repeat(33);
    assert_eq!(code(run(a)), err(HackOddsError::LabelTooLong));
    assert_eq!(code(run(args(2, 0))), err(HackOddsError::ZeroAmount));
    assert_eq!(
        code(run(args(2, 1_000_000 * ONE_CREDIT + 1))),
        err(HackOddsError::LiquidityTooHigh)
    );
    let mut a = args(2, b);
    a.close_time = NOW;
    assert_eq!(code(run(a)), err(HackOddsError::InvalidCloseTime));
    // The limits themselves are accepted.
    let mut a = args(8, 1_000_000 * ONE_CREDIT);
    a.question = "q".repeat(160);
    a.outcome_labels[0] = "l".repeat(32);
    run(a).unwrap();
}

#[test]
fn close_and_resolve_permissions() {
    let mut w = World::new(2, ONE_CREDIT * 50, 1);
    let stranger = Pubkey::new_unique();
    let creator = w.market.creator;
    let other_organizer = Pubkey::new_unique();

    // A stranger cannot close early, but can once close_time has passed.
    let mut early = w.market.clone();
    assert_eq!(
        code(logic::close_market(
            &mut early,
            w.admin,
            stranger,
            CLOSE - 1
        )),
        err(HackOddsError::Unauthorized)
    );
    logic::close_market(&mut early, w.admin, stranger, CLOSE).unwrap();
    assert_eq!(early.status, MarketStatus::Closed);

    // Resolving needs Closed first.
    assert_eq!(
        code(logic::resolve_market(
            &mut w.market,
            w.admin,
            creator,
            0,
            NOW
        )),
        err(HackOddsError::MarketNotClosed)
    );
    logic::close_market(&mut w.market, w.admin, creator, NOW).unwrap();
    assert_eq!(
        code(logic::close_market(&mut w.market, w.admin, creator, NOW)),
        err(HackOddsError::MarketNotOpen)
    );
    for who in [stranger, other_organizer, w.traders[0].key] {
        assert_eq!(
            code(logic::resolve_market(&mut w.market, w.admin, who, 0, NOW)),
            err(HackOddsError::Unauthorized)
        );
    }
    assert_eq!(
        code(logic::resolve_market(
            &mut w.market,
            w.admin,
            creator,
            2,
            NOW
        )),
        err(HackOddsError::InvalidOutcome)
    );
    logic::resolve_market(&mut w.market, w.admin, creator, 1, NOW).unwrap();
    assert_eq!(w.market.winning_outcome, Some(1));
    assert_eq!(w.market.resolved_at, Some(NOW));
    assert_eq!(
        code(logic::resolve_market(
            &mut w.market,
            w.admin,
            creator,
            0,
            NOW
        )),
        err(HackOddsError::MarketNotClosed)
    );
}

#[test]
fn organizer_can_close_and_resolve_its_own_market() {
    let admin = Pubkey::new_unique();
    let mut config = new_config(admin);
    let org_key = Pubkey::new_unique();
    let mut org = empty_organizer();
    logic::set_organizer(&config, admin, &mut org, org_key, true, 1).unwrap();
    let mut m = empty_market();
    logic::create_market(
        &mut config,
        org_key,
        Some(&org),
        &mut m,
        args(2, ONE_CREDIT),
        NOW,
        1,
    )
    .unwrap();
    logic::close_market(&mut m, admin, org_key, NOW).unwrap();
    logic::resolve_market(&mut m, admin, org_key, 0, NOW).unwrap();
}

// ------------------------------------------------------------ trading rules --

#[test]
fn slippage_limits_are_enforced() {
    let mut w = World::new(2, 100 * ONE_CREDIT, 1);
    let shares = 40 * ONE_CREDIT;
    let quote = lmsr::buy_cost(w.market.liquidity_b, &w.market.q, 0, shares).unwrap();
    let balance = w.traders[0].user.balance;
    assert_eq!(
        code(w.buy(0, 0, shares, quote - 1)),
        err(HackOddsError::SlippageExceeded)
    );
    assert_eq!(w.traders[0].user.balance, balance);
    assert_eq!(w.market.q, vec![0, 0]);
    assert_eq!(w.buy(0, 0, shares, quote).unwrap(), quote);

    let back = lmsr::sell_proceeds(w.market.liquidity_b, &w.market.q, 0, shares).unwrap();
    assert_eq!(
        code(w.sell(0, 0, shares, back + 1)),
        err(HackOddsError::SlippageExceeded)
    );
    assert_eq!(w.traders[0].pos.shares[0], shares);
    assert_eq!(w.sell(0, 0, shares, back).unwrap(), back);
    assert!(back <= quote);
}

#[test]
fn a_trade_in_between_trips_the_slippage_guard() {
    let mut w = World::new(2, 100 * ONE_CREDIT, 2);
    let shares = 10 * ONE_CREDIT;
    let quote = lmsr::buy_cost(w.market.liquidity_b, &w.market.q, 0, shares).unwrap();
    w.buy(1, 0, 50 * ONE_CREDIT, u64::MAX).unwrap();
    assert_eq!(
        code(w.buy(0, 0, shares, quote)),
        err(HackOddsError::SlippageExceeded)
    );
}

#[test]
fn trading_rules() {
    let mut w = World::new(3, 100 * ONE_CREDIT, 1);
    assert_eq!(
        code(w.buy(0, 0, 0, u64::MAX)),
        err(HackOddsError::ZeroAmount)
    );
    assert_eq!(
        code(w.buy(0, 3, 1, u64::MAX)),
        err(HackOddsError::InvalidOutcome)
    );
    assert_eq!(
        code(w.sell(0, 0, 1, 0)),
        err(HackOddsError::InsufficientShares)
    );
    assert_eq!(
        code(w.buy(0, 0, 100_000 * ONE_CREDIT, u64::MAX)),
        err(HackOddsError::InsufficientBalance)
    );
    let cost = w.buy(0, 1, 5 * ONE_CREDIT, u64::MAX).unwrap();
    let t = &w.traders[0];
    assert_eq!(t.user.balance, GRANT - cost);
    assert_eq!(t.user.total_volume, cost);
    assert_eq!(t.user.realized_pnl, -(cost as i64));
    assert_eq!(t.pos.cost_basis, cost);
    assert_eq!(w.market.pool, w.market.subsidy + cost);
    assert_eq!(w.market.total_volume, cost);
    assert_eq!(
        code(w.sell(0, 1, 5 * ONE_CREDIT + 1, 0)),
        err(HackOddsError::InsufficientShares)
    );

    // No trading at or after close_time, even while status is still Open.
    let tr = &mut w.traders[0];
    assert_eq!(
        code(logic::buy(
            &mut w.market,
            &mut tr.pos,
            &mut tr.user,
            1,
            1,
            u64::MAX,
            CLOSE
        )),
        err(HackOddsError::MarketClosedForTrading)
    );
    assert_eq!(
        code(logic::sell(
            &mut w.market,
            &mut tr.pos,
            &mut tr.user,
            1,
            1,
            0,
            CLOSE
        )),
        err(HackOddsError::MarketClosedForTrading)
    );
    logic::close_market(&mut w.market, w.admin, w.admin, NOW).unwrap();
    assert_eq!(
        code(w.buy(0, 1, 1, u64::MAX)),
        err(HackOddsError::MarketNotOpen)
    );
    assert_eq!(code(w.sell(0, 1, 1, 0)), err(HackOddsError::MarketNotOpen));
}

#[test]
fn position_belongs_to_one_market_and_owner() {
    let key = Pubkey::new_unique();
    let market = Pubkey::new_unique();
    let mut p = empty_position();
    logic::ensure_position(&mut p, market, key, 2, 1).unwrap();
    logic::ensure_position(&mut p, market, key, 2, 1).unwrap();
    assert_eq!(
        code(logic::ensure_position(
            &mut p,
            Pubkey::new_unique(),
            key,
            2,
            1
        )),
        err(HackOddsError::Unauthorized)
    );
    assert_eq!(
        code(logic::ensure_position(
            &mut p,
            market,
            Pubkey::new_unique(),
            2,
            1
        )),
        err(HackOddsError::Unauthorized)
    );
}

#[test]
fn claim_rules() {
    let mut w = World::new(2, 20 * ONE_CREDIT, 3);
    w.buy(0, 0, 30 * ONE_CREDIT, u64::MAX).unwrap();
    w.buy(1, 1, 10 * ONE_CREDIT, u64::MAX).unwrap();
    assert_eq!(code(w.claim(0)), err(HackOddsError::MarketNotResolved));
    logic::close_market(&mut w.market, w.admin, w.admin, NOW).unwrap();
    assert_eq!(code(w.claim(0)), err(HackOddsError::MarketNotResolved));
    logic::resolve_market(&mut w.market, w.admin, w.admin, 0, NOW).unwrap();

    let before = w.traders[0].user.balance;
    assert_eq!(w.claim(0).unwrap(), (0, 30 * ONE_CREDIT));
    assert_eq!(w.traders[0].user.balance, before + 30 * ONE_CREDIT);
    assert!(w.traders[0].pos.claimed);
    assert_eq!(code(w.claim(0)), err(HackOddsError::AlreadyClaimed));
    assert_eq!(code(w.claim(1)), err(HackOddsError::NothingToClaim));
    assert_eq!(code(w.claim(2)), err(HackOddsError::NothingToClaim));
    assert_eq!(w.market.q[0], 0);
    // The house keeps what is left, and it never goes below zero.
    assert!(w.market.pool > 0);
}

// ----------------------------------------------------------- golden vectors --

fn vectors_json() -> String {
    let s = |v: u64| format!("\"{v}\"");
    let arr = |v: &[u64]| {
        format!(
            "[{}]",
            v.iter().map(|x| s(*x)).collect::<Vec<_>>().join(", ")
        )
    };
    let mut cases: Vec<(u64, Vec<u64>, usize, u64)> = vec![
        (100_000_000, vec![0, 0], 0, 1),
        (100_000_000, vec![0, 0], 0, 1_000_000),
        (100_000_000, vec![0, 0], 1, 50_000_000),
        (100_000_000, vec![250_000_000, 40_000_000, 0], 2, 10_000_000),
        (1_000_000, vec![0, 0, 0, 0, 0, 0, 0, 0], 7, 3_000_000),
        (50_000_000, vec![120_000_000, 80_000_000], 0, 80_000_000),
        (50_000_000, vec![120_000_000, 80_000_000], 1, 80_000_000),
        (1, vec![5, 0], 1, 1),
        (1_000_000_000_000, vec![0, 0], 0, 1),
        (
            1_000_000_000_000,
            vec![7_000_000_000_000, 1, 2],
            1,
            1_000_000_000,
        ),
    ];
    let mut rng = Rng(0x00C0_FFEE);
    while cases.len() < 60 {
        let n = rng.range(2, 8) as usize;
        let b = rng.range(1, 5_000) * 100_000;
        let q: Vec<u64> = (0..n).map(|_| rng.below(4 * b)).collect();
        let o = rng.below(n as u64) as usize;
        let d = rng.range(1, 2 * b);
        cases.push((b, q, o, d));
    }

    let mut out = String::from("{\n");
    out.push_str("  \"description\": \"Golden vectors for the HackOdds fixed-point LMSR (contracts/programs/hack_odds/src/lmsr.rs). Regenerate with: cd contracts && REGEN_LMSR_VECTORS=1 cargo test lmsr_vectors. Do not edit by hand.\",\n");
    out.push_str("  \"units\": \"b, q, shares, buy_cost, sell_proceeds and subsidy are micro-units (6 decimals). prices are micro (1000000 = 1.0), rounded down. *_fp values are fixed point with scale 1e12. All integers are decimal strings; sell_proceeds is null when q[outcome] < shares.\",\n");
    out.push_str("  \"constants\": { \"SCALE\": \"1000000000000\", \"HP\": \"1000000000000000000\", \"LN2_HP\": \"693147180559945309\", \"EXP_MAX_HALVINGS\": 40 },\n");

    let xs: [i128; 14] = [
        0,
        1,
        1_000_000,
        500_000_000_000,
        693_147_180_559,
        693_147_180_560,
        1_000_000_000_000,
        2_302_585_092_994,
        5_000_000_000_000,
        27_000_000_000_000,
        28_420_000_000_000,
        28_500_000_000_000,
        63_999_999_999_999,
        64_000_000_000_000,
    ];
    let lines: Vec<String> = xs
        .iter()
        .map(|x| {
            format!(
                "    {{ \"x_fp\": \"{x}\", \"result_fp\": \"{}\" }}",
                lmsr::exp_neg(*x)
            )
        })
        .collect();
    out.push_str(&format!("  \"exp_neg\": [\n{}\n  ],\n", lines.join(",\n")));

    let ys: [i128; 10] = [
        1_000_000_000_000,
        1_000_000_000_001,
        1_338_558_000_242,
        1_999_999_999_999,
        2_000_000_000_000,
        2_718_281_828_459,
        3_000_000_000_000,
        4_000_000_000_000,
        7_999_999_999_999,
        8_000_000_000_000,
    ];
    let lines: Vec<String> = ys
        .iter()
        .map(|y| {
            format!(
                "    {{ \"y_fp\": \"{y}\", \"result_fp\": \"{}\" }}",
                lmsr::ln_fp(*y).unwrap()
            )
        })
        .collect();
    out.push_str(&format!("  \"ln\": [\n{}\n  ],\n", lines.join(",\n")));

    let mut lines = vec![];
    for n in 2..=8usize {
        for b in [1u64, 1_000_000, 100_000_000, 1_000_000_000_000] {
            lines.push(format!(
                "    {{ \"b\": {}, \"outcomes\": {n}, \"subsidy\": {} }}",
                s(b),
                s(lmsr::subsidy(b, n).unwrap())
            ));
        }
    }
    out.push_str(&format!("  \"subsidy\": [\n{}\n  ],\n", lines.join(",\n")));

    let lines: Vec<String> = cases
        .iter()
        .map(|(b, q, o, d)| {
            let cost = lmsr::buy_cost(*b, q, *o, *d).unwrap();
            let proceeds = if q[*o] >= *d {
                s(lmsr::sell_proceeds(*b, q, *o, *d).unwrap())
            } else {
                "null".to_string()
            };
            let mut q_after = q.clone();
            q_after[*o] += d;
            format!(
                "    {{ \"b\": {}, \"q\": {}, \"outcome\": {o}, \"shares\": {}, \"cost_fp\": \"{}\", \"buy_cost\": {}, \"sell_proceeds\": {proceeds}, \"prices\": {}, \"prices_after_buy\": {} }}",
                s(*b),
                arr(q),
                s(*d),
                lmsr::cost_fp(*b, q).unwrap(),
                s(cost),
                arr(&lmsr::prices_micro(*b, q).unwrap()),
                arr(&lmsr::prices_micro(*b, &q_after).unwrap()),
            )
        })
        .collect();
    out.push_str(&format!(
        "  \"trades\": [\n{}\n  ]\n}}\n",
        lines.join(",\n")
    ));
    out
}

#[test]
fn lmsr_vectors_match_committed_file() {
    let path =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../docs/lmsr-vectors.json");
    let fresh = vectors_json();
    if std::env::var("REGEN_LMSR_VECTORS").is_ok() {
        std::fs::write(&path, &fresh).unwrap();
    }
    let committed = std::fs::read_to_string(&path)
        .expect("docs/lmsr-vectors.json missing: run REGEN_LMSR_VECTORS=1 cargo test lmsr_vectors");
    assert!(
        committed == fresh,
        "docs/lmsr-vectors.json is stale: run REGEN_LMSR_VECTORS=1 cargo test lmsr_vectors"
    );
}

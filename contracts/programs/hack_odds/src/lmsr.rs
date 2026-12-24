//! Fixed-point LMSR (logarithmic market scoring rule).
//!
//! Everything here is integer math (i128 with scale `SCALE = 1e12`), so the
//! result is identical on every machine and in the TypeScript port
//! (`frontend/src/lib/lmsr.ts`), which must follow these steps exactly.
//!
//! Units: `b`, `q[i]` and shares are micro-units (6 decimals). Credits are
//! micro-credits. A winning micro-share pays one micro-credit.
//!
//! Cost function (log-sum-exp with the max factored out):
//!
//! ```text
//! m      = max_i q[i]
//! x_i    = floor((m - q[i]) * SCALE / b)            (fixed point, >= 0)
//! S      = sum_i exp_neg(x_i)                       (fixed point, >= SCALE)
//! C_fp   = m * SCALE + b * ln_fp(S)                 (micro-credits * SCALE)
//! ```
//!
//! * buy cost      = max(1, ceil((C_fp(q + d e_i) - C_fp(q)) / SCALE))
//! * sell proceeds = max(0, floor((C_fp(q) - C_fp(q - d e_i)) / SCALE))
//! * subsidy       = ceil(C_fp(0) / SCALE) = ceil(b * ln(n))
//!
//! Safety argument: `exp_neg(0) == SCALE` exactly and `ln_fp(y) >= 0` for
//! `y >= SCALE`, so `C_fp(q) >= max(q) * SCALE` for every q. Because every
//! cost is rounded up and every proceeds rounded down from the *same*
//! potential `C_fp`, the pool telescopes to `pool * SCALE >= C_fp(q)`, which
//! gives `pool >= max(q)`: every winning share is payable. The same telescoping
//! means a trader can never end a round trip (any sequence that returns q to
//! where it started) with more credits than they put in.

use crate::errors::HackOddsError;
use anchor_lang::prelude::*;

/// Fixed-point scale of every value this module returns (1.0 = 1e12).
pub const SCALE: i128 = 1_000_000_000_000;
/// Internal scale for the exp/ln series (1.0 = 1e18), floored to SCALE at the end.
pub const HP: i128 = 1_000_000_000_000_000_000;
/// HP / SCALE.
const HP_PER_SCALE: i128 = 1_000_000;
/// ln(2) * HP, rounded down (ln 2 = 0.693147180559945309417...).
pub const LN2_HP: i128 = 693_147_180_559_945_309;
/// Above this many halvings, exp(-x) * SCALE is below 1 and rounds to 0.
pub const EXP_MAX_HALVINGS: i128 = 40;
/// Micro-units per whole credit/share (6 decimals). Prices are reported in these.
pub const MICRO: i128 = 1_000_000;

pub const MIN_OUTCOMES: usize = 2;
pub const MAX_OUTCOMES: usize = 8;

/// exp(-x) for fixed-point x >= 0 (scale SCALE), returned at scale SCALE.
///
/// ```text
/// xh = x * 1e6                        (scale HP)
/// if x >= 64 * SCALE return 0       (same result as k > 40; avoids overflow)
/// k  = floor(xh / LN2_HP); if k > 40 return 0
/// r  = xh - k * LN2_HP                (0 <= r < ln2)
/// term_0 = HP; term_n = floor(term_{n-1} * r / (n * HP)), stop when 0
/// e  = HP - term_1 + term_2 - term_3 + ...
/// return floor((e >> k) / 1e6)
/// ```
pub fn exp_neg(x: i128) -> i128 {
    if x <= 0 {
        return SCALE;
    }
    // Shortcut that gives the same answer as k > 40 below, but avoids overflow.
    if x >= 64 * SCALE {
        return 0;
    }
    let xh = x * HP_PER_SCALE;
    let k = xh / LN2_HP;
    if k > EXP_MAX_HALVINGS {
        return 0;
    }
    let r = xh - k * LN2_HP;
    let mut sum: i128 = HP;
    let mut term: i128 = HP;
    let mut n: i128 = 1;
    loop {
        term = term * r / (n * HP);
        if term == 0 {
            break;
        }
        if n % 2 == 1 {
            sum -= term;
        } else {
            sum += term;
        }
        n += 1;
    }
    (sum >> (k as u32)) / HP_PER_SCALE
}

/// ln(y) for fixed-point y >= SCALE (that is, y >= 1.0), returned at scale SCALE.
///
/// ```text
/// k  = largest integer with 2^k * SCALE <= y
/// mh = floor(y * 1e6 / 2^k)           (scale HP, 1 <= m < 2)
/// z  = floor((mh - HP) * HP / (mh + HP))       (0 <= z < 1/3)
/// z2 = floor(z * z / HP)
/// p_0 = z; p_{j+1} = floor(p_j * z2 / HP)
/// series = sum_j floor(p_j / (2j + 1)), stop when a term is 0
/// return floor((k * LN2_HP + 2 * series) / 1e6)
/// ```
///
/// Every term is >= 0, so ln_fp(y) >= 0 for y >= SCALE and ln_fp(SCALE) == 0.
pub fn ln_fp(y: i128) -> Result<i128> {
    require!(y >= SCALE, HackOddsError::MathOverflow);
    let mut k: u32 = 0;
    while (y >> (k + 1)) >= SCALE {
        k += 1;
    }
    let mh = (y * HP_PER_SCALE) >> k;
    let z = (mh - HP) * HP / (mh + HP);
    let z2 = z * z / HP;
    let mut power = z;
    let mut series: i128 = 0;
    let mut j: i128 = 0;
    loop {
        let term = power / (2 * j + 1);
        if term == 0 {
            break;
        }
        series += term;
        power = power * z2 / HP;
        j += 1;
    }
    Ok((k as i128 * LN2_HP + 2 * series) / HP_PER_SCALE)
}

fn validate(b: u64, q: &[u64]) -> Result<()> {
    require!(b > 0, HackOddsError::ZeroAmount);
    require!(
        (MIN_OUTCOMES..=MAX_OUTCOMES).contains(&q.len()),
        HackOddsError::InvalidOutcomeCount
    );
    Ok(())
}

/// Returns (m, S): the max share count and sum_i exp_neg((m - q_i) / b).
fn sum_exp(b: u64, q: &[u64]) -> (u64, i128) {
    let m = q.iter().copied().max().unwrap_or(0);
    let b = b as i128;
    let s = q
        .iter()
        .map(|&qi| exp_neg(((m - qi) as i128) * SCALE / b))
        .sum();
    (m, s)
}

/// LMSR cost C(q) in micro-credits * SCALE.
pub fn cost_fp(b: u64, q: &[u64]) -> Result<i128> {
    validate(b, q)?;
    let (m, s) = sum_exp(b, q);
    let ln_s = ln_fp(s)?;
    (m as i128)
        .checked_mul(SCALE)
        .and_then(|a| (b as i128).checked_mul(ln_s).and_then(|c| a.checked_add(c)))
        .ok_or_else(|| error!(HackOddsError::MathOverflow))
}

fn ceil_div_scale(x: i128) -> i128 {
    if x <= 0 {
        // floor toward zero is fine here: callers clamp the result.
        -((-x) / SCALE)
    } else {
        (x + SCALE - 1) / SCALE
    }
}

fn to_u64(x: i128) -> Result<u64> {
    u64::try_from(x).map_err(|_| error!(HackOddsError::MathOverflow))
}

/// Pool funding the house puts in at creation: ceil(b * ln(n)).
pub fn subsidy(b: u64, outcomes: usize) -> Result<u64> {
    let q = vec![0u64; outcomes];
    to_u64(ceil_div_scale(cost_fp(b, &q)?).max(0))
}

/// Cost in micro-credits to buy `shares` micro-shares of `outcome`. Rounded up, at least 1.
pub fn buy_cost(b: u64, q: &[u64], outcome: usize, shares: u64) -> Result<u64> {
    validate(b, q)?;
    require!(outcome < q.len(), HackOddsError::InvalidOutcome);
    require!(shares > 0, HackOddsError::ZeroAmount);
    let before = cost_fp(b, q)?;
    let mut after_q = q.to_vec();
    after_q[outcome] = after_q[outcome]
        .checked_add(shares)
        .ok_or(HackOddsError::MathOverflow)?;
    let after = cost_fp(b, &after_q)?;
    to_u64(ceil_div_scale(after - before).max(1))
}

/// Proceeds in micro-credits from selling `shares` micro-shares of `outcome`. Rounded down.
pub fn sell_proceeds(b: u64, q: &[u64], outcome: usize, shares: u64) -> Result<u64> {
    validate(b, q)?;
    require!(outcome < q.len(), HackOddsError::InvalidOutcome);
    require!(shares > 0, HackOddsError::ZeroAmount);
    require!(q[outcome] >= shares, HackOddsError::InsufficientShares);
    let before = cost_fp(b, q)?;
    let mut after_q = q.to_vec();
    after_q[outcome] -= shares;
    let after = cost_fp(b, &after_q)?;
    let diff = before - after;
    to_u64(if diff <= 0 { 0 } else { diff / SCALE })
}

/// Price of `outcome` in fixed point (SCALE = 1.0).
pub fn price_fp(b: u64, q: &[u64], outcome: usize) -> Result<i128> {
    validate(b, q)?;
    require!(outcome < q.len(), HackOddsError::InvalidOutcome);
    let (m, s) = sum_exp(b, q);
    let e = exp_neg(((m - q[outcome]) as i128) * SCALE / (b as i128));
    Ok(e * SCALE / s)
}

/// Prices of every outcome in micro units (1_000_000 = 1.0), rounded down.
pub fn prices_micro(b: u64, q: &[u64]) -> Result<Vec<u64>> {
    (0..q.len())
        .map(|i| price_fp(b, q, i).and_then(|p| to_u64(p * MICRO / SCALE)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn f(x: i128) -> f64 {
        x as f64 / SCALE as f64
    }

    #[test]
    fn exp_neg_matches_f64() {
        assert_eq!(exp_neg(0), SCALE);
        for i in 0..4000 {
            let x = i as i128 * 7_919_000_000; // 0 .. ~31.7
            let got = f(exp_neg(x));
            let want = (-f(x)).exp();
            assert!(
                (got - want).abs() < 1.5e-12,
                "x={} got={} want={}",
                f(x),
                got,
                want
            );
        }
        assert_eq!(exp_neg(100 * SCALE), 0);
        assert_eq!(exp_neg(i128::MAX / 4), 0);
    }

    #[test]
    fn exp_neg_is_monotone_non_increasing() {
        let mut prev = exp_neg(0);
        let mut x = 0i128;
        while x < 30 * SCALE {
            x += 3_333_333_337;
            let v = exp_neg(x);
            assert!(v <= prev, "exp_neg not monotone at {}", f(x));
            prev = v;
        }
    }

    #[test]
    fn ln_matches_f64_and_is_non_negative() {
        assert_eq!(ln_fp(SCALE).unwrap(), 0);
        for i in 0..5000 {
            let y = SCALE + i as i128 * 1_399_000_001; // 1.0 .. ~8
            let got = ln_fp(y).unwrap();
            assert!(got >= 0);
            let want = f(y).ln();
            assert!(
                (f(got) - want).abs() < 2e-12,
                "y={} got={} want={}",
                f(y),
                f(got),
                want
            );
        }
        assert!(ln_fp(SCALE - 1).is_err());
    }

    #[test]
    fn subsidy_is_ceil_b_ln_n() {
        for n in 2..=8usize {
            for b in [
                1u64,
                7,
                1_000_000,
                50_000_000,
                123_456_789,
                1_000_000_000_000,
            ] {
                let s = subsidy(b, n).unwrap();
                let want = (b as f64) * (n as f64).ln();
                assert!(
                    (s as f64 - want).abs() <= 1.0 + want * 1e-10,
                    "b={} n={} s={} want={}",
                    b,
                    n,
                    s,
                    want
                );
                assert!(s as f64 >= want - want * 1e-11);
            }
        }
    }

    #[test]
    fn prices_sum_to_one_and_follow_softmax() {
        let b = 100_000_000u64; // 100 credits
        let q = [250_000_000u64, 40_000_000, 0];
        let p = prices_micro(b, &q).unwrap();
        let total: u64 = p.iter().sum();
        assert!((999_997..=1_000_000).contains(&total), "{total}");
        let zs: Vec<f64> = q.iter().map(|&x| (x as f64 / b as f64).exp()).collect();
        let z: f64 = zs.iter().sum();
        for (i, pi) in p.iter().enumerate() {
            let want = zs[i] / z * 1e6;
            assert!((*pi as f64 - want).abs() <= 1.0, "{} vs {}", pi, want);
        }
        // Equal q gives equal prices.
        assert_eq!(prices_micro(b, &[5, 5]).unwrap(), vec![500_000, 500_000]);
    }

    #[test]
    fn buy_cost_matches_closed_form() {
        let b = 100_000_000u64;
        let q = [0u64, 0];
        let d = 50_000_000u64;
        let cost = buy_cost(b, &q, 0, d).unwrap();
        // b * ln((e^(d/b) + 1) / 2)
        let want = b as f64 * (((d as f64 / b as f64).exp() + 1.0) / 2.0).ln();
        assert!((cost as f64 - want).abs() <= 2.0, "{} vs {}", cost, want);
    }

    #[test]
    fn cost_rounds_up_and_proceeds_round_down() {
        let b = 10_000_000u64;
        let mut q = vec![3_000_000u64, 1_000_000, 7_000_000];
        for d in [1u64, 2, 999, 1_234_567, 25_000_000] {
            let c = buy_cost(b, &q, 1, d).unwrap();
            q[1] += d;
            let p = sell_proceeds(b, &q, 1, d).unwrap();
            q[1] -= d;
            assert!(p <= c, "round trip profit d={d} cost={c} proceeds={p}");
            assert!(c >= 1);
        }
    }

    #[test]
    fn errors() {
        assert!(buy_cost(0, &[0, 0], 0, 1).is_err());
        assert!(buy_cost(1, &[0], 0, 1).is_err());
        assert!(buy_cost(1, &[0; 9], 0, 1).is_err());
        assert!(buy_cost(1, &[0, 0], 2, 1).is_err());
        assert!(buy_cost(1, &[0, 0], 0, 0).is_err());
        assert!(buy_cost(1, &[u64::MAX, 0], 0, 1).is_err());
        assert!(sell_proceeds(1, &[5, 0], 0, 6).is_err());
    }

    #[test]
    fn extreme_values_do_not_overflow() {
        let b = 1u64;
        let q = [u64::MAX / 2, 0, 17];
        assert!(cost_fp(b, &q).unwrap() >= (u64::MAX / 2) as i128 * SCALE);
        let b = u64::MAX;
        let q = [u64::MAX - 1, 0];
        assert!(cost_fp(b, &q).is_ok());
        assert!(buy_cost(b, &q, 1, u64::MAX / 2).is_ok());
    }
}

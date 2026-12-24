# HackOdds contracts (Anchor 0.32.1)

The `hack_odds` Solana program: free-to-play prediction markets priced with an
LMSR market maker. The full contract shared with the server and UI is
[`docs/prod-v2-spec.md`](../docs/prod-v2-spec.md).

- **Credits are play money inside the program.** Each wallet has a
  `UserAccount` with a `balance` in micro-credits (6 decimals). There is no SPL
  token, no mint and no transfer instruction, so credits cannot be moved between
  users or cashed out.
- **Signup grant once.** `register_user` creates the `UserAccount` with plain
  `init` and credits `config.signup_grant` (1,000 credits by default). A second
  call fails because the account already exists.
- **Admin is the upgrade authority.** `initialize_config` checks the
  ProgramData account: only the program's upgrade authority can create Config,
  once.
- **Gasless-ready.** Every user instruction takes a separate `payer` signer for
  fees and rent, so the server's sponsor wallet can pay and players need no SOL.
- **Every claim is payable.** After each buy, sell and claim the program checks
  `pool >= max(q)` (before resolution) or `pool >= q[winning]` (after) and
  fails with `PoolInvariant` otherwise.

Program ID: `5L1zpnbgDyqcWeqKXp3cBmxhZ3kkX9GmsuZuajSxwme5` (devnet).

## Layout

| Path | What |
| --- | --- |
| `programs/hack_odds/src/lib.rs` | Instructions and account constraints (thin: load accounts, call `logic`, emit events) |
| `programs/hack_odds/src/logic.rs` | All rules as pure functions on `&mut Market / Position / UserAccount` |
| `programs/hack_odds/src/lmsr.rs` | Fixed-point LMSR (i128, scale 1e12) |
| `programs/hack_odds/src/state.rs` | Accounts, seeds, limits |
| `programs/hack_odds/src/events.rs`, `errors.rs` | Events and error codes from the spec |
| `programs/hack_odds/src/tests.rs` | Host tests (no validator) |
| `tests/hack_odds.ts` | Anchor integration tests (local validator) |
| `tools/idl-gen` | Builds the IDL on the host without the anchor CLI |
| `scripts/` | `init_market.ts`, `validate_env.ts` |

## Accounts and instructions

| Account | Seeds |
| --- | --- |
| Config | `["config"]` |
| UserAccount | `["user", authority]` |
| Organizer | `["organizer", authority]` |
| Market | `["market", sha256(slug)]` |
| Position | `["position", market, user]` |

| Instruction | Who | Notes |
| --- | --- | --- |
| `initialize_config(signup_grant, max_liquidity_b)` | upgrade authority | needs `program` and `program_data` accounts |
| `set_organizer(active)` | admin | creates or updates Organizer |
| `register_user()` | anyone, once | credits the signup grant |
| `create_market(slug_hash, question, outcome_labels, liquidity_b, close_time)` | admin, or active organizer | pass `organizer: null` for the admin; funds pool with `ceil(b ln n)` |
| `buy(outcome, shares, max_cost)` | registered user | market Open and before close_time; creates Position on first buy |
| `sell(outcome, shares, min_proceeds)` | position owner | same conditions |
| `close_market()` | creator or admin; anyone after close_time | |
| `resolve_market(winning_outcome)` | creator or admin | market must be Closed |
| `claim()` | position owner | 1 credit per winning share; subtracts from pool and `q[winning]` |

`UserAccount.realized_pnl` is net credit flow from trading (minus cost on buy,
plus proceeds on sell, plus payout on claim). `Position.cost_basis` is net
credits put into that market (buys minus sells, floored at 0).

## Pricing (LMSR)

`C(q) = b * ln(sum_i exp(q_i / b))`, computed as log-sum-exp with the max
factored out, in i128 fixed point (scale 1e12, series at 1e18):

- buy cost = `ceil(C(q + d e_i) - C(q))`, at least 1 micro-credit
- sell proceeds = `floor(C(q) - C(q - d e_i))`
- price_i = `exp(q_i/b) / sum_j exp(q_j/b)`
- `exp(-x)`: range reduction by ln 2, then a Taylor series
- `ln(y)`: `y = 2^k m`, `ln m = 2 atanh((m-1)/(m+1))` series

Because all trades are priced from one potential function, rounded against the
trader, the pool always holds at least `C(q) >= max(q)`, and no sequence of
trades that returns q to where it started can make money.

The TypeScript port (`frontend/src/lib/lmsr.ts`) must match bit for bit. Golden
vectors live in [`docs/lmsr-vectors.json`](../docs/lmsr-vectors.json). They are
generated from the Rust code; regenerate after any change to `lmsr.rs`:

```bash
cd contracts
REGEN_LMSR_VECTORS=1 cargo test lmsr_vectors
```

`cargo test` fails if the committed file is stale.

## Bugs fixed from the hackathon version

1. Linear pricing priced a whole buy at the start price and bucketed supply by
   100 base units, so buying then selling drained the vault
   (`old_linear_pricing_buy_low_sell_high_drained_the_vault`; LMSR version:
   `lmsr_same_attack_loses_money`, `round_trips_never_profit`).
2. Payouts could exceed the pot (1 credit per share while shares cost 0.50).
   Now checked on chain; `property_pool_always_covers_every_claim` runs 2,000
   random multi-user sequences and pays every winner for every outcome.
3. Credits were a transferable SPL token. Now an in-program balance.
4. The signup grant could be refilled. Now plain `init`, once per user.
5. `initialize_config` used `init_if_needed`, so the first caller became admin.
   Now only the upgrade authority, plain `init`.

## Commands

```bash
cd contracts

# Host tests: LMSR math, every rule, property tests, golden vectors. No validator needed.
cargo test
cargo fmt --check && cargo clippy --all-targets

# IDL without the anchor CLI (writes target/idl, target/types and
# ../frontend/lib/solana/idl/hack-odds.json). The IDL builder needs nightly
# features; RUSTC_BOOTSTRAP lets the stable toolchain build it.
npm run idl

# Type-check the TypeScript tests and scripts (needs target/types from anchor build or npm run idl)
npm run typecheck

# With the Solana and Anchor 0.32.1 CLIs installed:
anchor build
anchor test          # local validator; Anchor.toml loads the program as upgradeable
npm run validate:env
npm run init:market  # see .env.example; INIT_CONFIG=true for the first run
anchor deploy --provider.cluster devnet
```

`anchor test` deploys to the declared program ID, so it needs
`target/deploy/hack_odds-keypair.json` for `5L1zpnbg…`. Without that key, run
`anchor keys sync` in a scratch checkout to test under a throwaway ID, and do not
commit the changed `declare_id!`.

Never commit keypairs. `.env` and `target/` are git-ignored.

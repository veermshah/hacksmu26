# HackOdds Contracts (Anchor)

Solana-first prediction market contract workspace for HackOdds.

## Scope for this scaffold

- On-chain source of truth for: market creation, trading, close, resolve, payout.
- Off-chain (frontend/Supabase/indexer) for: charts, search, activity feed, leaderboard, analytics.
- Cluster: devnet-only by default.
- Trading token: SolHackCoin (SHC) SPL mint.

## Workspace layout

- `programs/hack_odds`: Anchor program
- `tests`: Anchor test scaffold
- `scripts`: devnet token setup scripts (create/mint SHC)
- `migrations`: deploy hook

## Program instructions

- `initialize_market`
- `initialize_outcomes`
- `buy_shares`
- `sell_shares`
- `close_market`
- `resolve_market`
- `claim_payout`

## PDA seed plan

- Market PDA: `['market', market_slug_hash]`
- Outcome PDA: `['outcome', market_pubkey, outcome_index]`
- Position PDA: `['position', user_pubkey, market_pubkey, outcome_index]`
- Vault authority PDA: `['vault_auth', market_pubkey]`
- Config/admin PDA (optional): `['config']`

## Account model

### Market

- `authority`
- `market_slug_hash`
- `question`
- `market_type`
- `close_time`
- `status`
- `outcome_count`
- `winning_outcome_index` (optional)
- `total_volume`
- `mint`
- `bump`
- `created_at`

### Outcome

- `market`
- `outcome_index`
- `label`
- `total_shares`
- `total_volume`
- `bump`

### Position

- `user`
- `market`
- `outcome_index`
- `shares`
- `average_cost`
- `claimed`
- `bump`

### Config (optional)

- `admin`
- `bump`

## Pricing model (hackathon-simple)

Uses deterministic linear pricing in basis points:

`price_bps = BASE_PRICE_BPS + (total_shares * PRICE_STEP_BPS / 1000)`

This gives:

- simple on-chain buy/sell path
- easy explanation to judges
- low account complexity

## SHC token scripts

- `scripts/create_shc.ts`: create a devnet SPL mint + payer ATA
- `scripts/mint_shc.ts`: mint SHC to any recipient ATA

Use `.env.example` as template and keep real secrets in `.env` only.

## First-run commands

```bash
cd contracts
npm install
anchor build
anchor test
npm run create:shc
# set SHC_MINT in .env from previous output
npm run mint:shc
```

## Notes

- Program ID in this scaffold is placeholder and should be replaced by `anchor keys list` + `anchor keys sync` before deployment.
- Keep private keys out of git and never use mainnet keys for hackathon testing.

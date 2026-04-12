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
- Vault state PDA: `['vault_state', market_pubkey]`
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

`price_bps = BASE_PRICE_BPS + ((total_shares / PRICE_SHARE_BUCKET) * PRICE_STEP_BPS)`

This gives:

- simple on-chain buy/sell path
- easy explanation to judges
- low account complexity

## SHC token scripts

- `scripts/create_shc.ts`: create SHC mint on devnet, create recipient ATA, optionally mint initial supply
- `scripts/mint_shc.ts`: mint additional SHC to any recipient ATA
- `scripts/setup_shc.ts`: one-shot setup wrapper
- `scripts/faucet_local.ts`: optional local development minting helper
- `scripts/shc-cli-commands.md`: optional Solana CLI + SPL CLI command set

Use `.env.example` as template and keep real secrets in `.env` only.

## SolHackCoin setup (devnet)

### Option A: Modern JS tooling (recommended)

1. Copy `.env.example` to `.env` and set values:
	- `SOLANA_KEYPAIR_PATH` (recommended) or `SOLANA_PAYER_SECRET`
	- `SOLANA_CLUSTER=devnet`
	- `SOLANA_RPC_URL=https://api.devnet.solana.com`
	- `SHC_DECIMALS=6`
	- optional `SHC_RECIPIENT` and `SHC_INITIAL_SUPPLY_BASE_UNITS`
2. Run:

```bash
cd contracts
npm install
npm run create:shc
```

This command will:
- create SHC mint on devnet
- create the associated token account for the recipient wallet
- optionally mint initial supply if `SHC_INITIAL_SUPPLY_BASE_UNITS > 0`
- print mint address and token account address

Mint more SHC later:

```bash
npm run mint:shc
```

### Option B: Solana CLI + SPL CLI (optional)

See `scripts/shc-cli-commands.md` for exact command sequence.

## Metadata note

SPL mint creation does not enforce token name/symbol by default.

- Keep metadata optional for hackathon scope.
- Frontend should display this mint as `SolHackCoin (SHC)`.
- Add Metaplex metadata later if needed.

## Local faucet/test helper (optional)

For local validator or throwaway test wallets:

```bash
npm run faucet:local
```

This creates a temporary mint and mints test balances to generated wallets for local testing.

## First-run commands

```bash
npm install
cd contracts
anchor build
anchor test
npm run create:shc
npm run mint:shc
```

From the monorepo root, the matching frontend build command is:

```bash
npm run build:frontend
```

## Notes

- Program ID in this scaffold is placeholder and should be replaced by `anchor keys list` + `anchor keys sync` before deployment.
- Keep private keys out of git and never use mainnet keys for hackathon testing.

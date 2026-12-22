# Hack Odds

[![Hack Odds demo](media/demo.gif)](media/demo.mp4)

[Watch the 24-second demo](media/demo.mp4) or the [hackathon video](https://youtu.be/gmKYY40Durk)

A free-to-play prediction market for hackathons, built on Solana. Players bet in-app credits on questions like "Will total submissions exceed 120?" or "Which track gets the most submissions?". Trades, positions and payouts settle on-chain on devnet.

Built solo at HackSMU 2026.

**Live:** https://hackodds.vercel.app
**Program (devnet):** [`5L1zpnbgDyqcWeqKXp3cBmxhZ3kkX9GmsuZuajSxwme5`](https://explorer.solana.com/address/5L1zpnbgDyqcWeqKXp3cBmxhZ3kkX9GmsuZuajSxwme5?cluster=devnet)

![Hack Odds home page](docs/screenshots/home.png)

![Markets list with binary and multi-outcome markets](docs/screenshots/markets.png)

## What it does

- **Markets.** Binary and multi-outcome markets. Each one has a close time, a resolution source and written rules.
- **Trading.** Connect a Solana wallet (there's a demo wallet for quick tries) and buy or sell outcome shares with SolHackCoin (SHC), a devnet SPL token. New wallets get a signup grant from a server-side faucet.
- **Resolution and payouts.** The market authority closes and resolves a market on-chain. Winning positions claim their payout from the market vault. Resolvers can be assigned in the app to look into a market's outcome first.
- **Portfolio and leaderboard.** Balances, open positions, trade history and program transactions, all linked to Solana Explorer.
- **AI market drafting.** Describe a market in a sentence. Gemini drafts the title, outcomes, close time and resolution rules against a JSON schema, and the draft is validated before it can be published.
- **Share by phone call.** An ElevenLabs voice agent can call someone over Twilio to pitch a market, and the call status and transcript are shown in the app.
- **NFTs.** Mint joke-photo NFTs on devnet, with metadata pinned to IPFS through Pinata.

No real money is involved. Credits can't be bought, transferred between users, or cashed out.

## How it works

```
Next.js app ──wallet adapter──▶ hack_odds program (Anchor, devnet)
     │                              │  market / outcome / position PDAs
     │                              │  SHC vault per market
     ▼                              ▼
 Supabase (cache, search,      SPL token: SolHackCoin
 activity, leaderboard)
```

The program is the source of truth for markets, trades and settlement. Supabase only caches and indexes for search, the activity feed and the leaderboard.

**Instructions:** `initialize_config`, `initialize_market`, `initialize_outcomes`, `buy_shares`, `sell_shares`, `close_market`, `resolve_market`, `claim_payout`.

**Accounts (PDAs):**

| Account | Seeds |
| --- | --- |
| Market | `["market", slug_hash]` |
| Outcome | `["outcome", market, index]` |
| Position | `["position", user, market, index]` |
| Vault authority / state | `["vault_auth", market]`, `["vault_state", market]` |

**Pricing.** A deterministic linear curve: a share starts at 0.50 SHC and rises 0.0015 SHC for every 100 outstanding shares of that outcome. Positions track a blended average cost. All arithmetic is checked. The program emits an event for every market action.

## Stack

- **On-chain:** Rust, Anchor 0.30, SPL Token
- **App:** Next.js 16 (App Router), TypeScript, Tailwind, Solana wallet adapter
- **Data:** Supabase (Postgres). Schema and seed data are in `database/`
- **Services:** Gemini (market drafting), ElevenLabs + Twilio (outbound calls), Pinata (IPFS)
- **Hosting:** Vercel

## Repository layout

| Path | Contents |
| --- | --- |
| `contracts/programs/hack_odds/` | Anchor program |
| `contracts/tests/` | Anchor integration tests |
| `contracts/scripts/` | SHC mint setup, faucet, market initialization |
| `frontend/src/` | Next.js app: pages, components, server actions, services |
| `frontend/lib/solana/` | Program client, PDA helpers, IDL, token and NFT helpers |
| `database/` | Supabase schema, migrations and seed data |

## Running it

Prerequisites: Node.js 20+, Rust, the Solana CLI and Anchor 0.30.1.

```bash
npm install

# Program (the default cluster is devnet; use localnet with solana-test-validator)
cd contracts
anchor build
anchor deploy
npm run create:shc && npm run mint:shc   # create and mint the SHC token

# App
cd ../frontend
cp .env.local.example .env.local         # fill in Supabase, Solana and API keys
npm run dev
```

To set up Supabase, run `database/schema.sql` and then `database/seed.sql` in the SQL editor. The Gemini, ElevenLabs and Pinata keys are optional. Only the features that use them need them.

Tests:

```bash
npm run test --workspace contracts   # anchor test
npm run test --workspace frontend    # vitest: odds, market drafts, market status
```

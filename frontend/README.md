# HackOdds MVP

HackOdds is a free-to-play hackathon prediction market web app.

- No real money
- No token purchases
- No user-to-user transfers
- No cash-out
- Solana devnet powers the trading source of truth

## Tech Stack

- Next.js 16 (App Router) with TypeScript
- Tailwind CSS
- Supabase (indexing/cache/auth/analytics)
- shadcn-style reusable UI primitives in `src/components/ui`
- Solana wallet adapter (devnet)

## What Is Implemented

- Landing page with free-to-play messaging and CTA
- Wallet adapter integration with mock fallback identity
- Supabase schema and seed scripts
- Markets dashboard with filtering and sorting
- Market detail with outcome pricing, trade form, and activity
- On-chain trade panel backed by Solana devnet
- Portfolio page (balance, positions, history)
- Leaderboard page
- Admin pages (create/edit/close/resolve controls)
- Activity page
- Service layer for Solana reads/writes plus Supabase-backed cached views

## Project Structure

```text
src/
	app/
		page.tsx
		markets/
		portfolio/
		leaderboard/
		activity/
		admin/
		api/
	components/
		admin/
		layout/
		leaderboard/
		market/
		portfolio/
		ui/
		wallet/
	actions/
	hooks/
	lib/
	services/
	supabase/
	types/
database/
	schema.sql
	seed.sql
```

## Exact Install Commands

Run these in `C:\Users\veermickey\cs\hacksmu26`:

```bash
npm install
```

## Environment Variables

Create `.env.local` from `.env.example`:

```bash
cp .env.example .env.local
```

Required:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SOLANA_NETWORK=devnet`

## Supabase Setup Steps

1. Create a Supabase project.
2. Open SQL Editor.
3. Run `database/schema.sql` from the repo root.
4. Run `database/seed.sql` from the repo root.
5. Copy project URL + anon key + service role key into `.env.local`.
6. (Optional hardening) Add RLS policies per role after MVP demo.

## Run Locally

```bash
npm run dev:frontend
```

Open `http://localhost:3000`.

Production validation:

```bash
npm run build:frontend
```

## Files To Create First (If Rebuilding)

1. `src/types/domain.ts`
2. `database/schema.sql`
3. `database/seed.sql`
4. `src/lib/mock-data.ts`
5. `src/services/markets.service.ts`
6. `src/services/trade-engine.service.ts`
7. `src/actions/trade-actions.ts`
8. `src/components/market/trade-form.tsx`
9. `src/app/markets/page.tsx`
10. `src/app/markets/[slug]/page.tsx`

## Solana Integration Hooks

See `src/services/solana.service.ts` for the current Solana integration boundary:

- `createOnchainMarket()`
- `syncMarketFromChain()`
- `recordTransactionSignature()`
- `settleResolvedMarketOnchain()`
- `mintUserCreditsIfNeeded()`

Supabase remains the cache/index layer around those on-chain flows.

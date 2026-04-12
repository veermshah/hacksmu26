# HackOdds MVP

HackOdds is a free-to-play hackathon prediction market web app.

- No real money
- No token purchases
- No user-to-user transfers
- No cash-out
- Solana devnet wallet connection for identity now, on-chain logic later

## Tech Stack

- Next.js 16 (App Router) with TypeScript
- Tailwind CSS
- Supabase (DB/auth/storage source of truth)
- shadcn-style reusable UI primitives in `src/components/ui`
- Solana wallet adapter (devnet)

## What Is Implemented

- Landing page with free-to-play messaging and CTA
- Wallet adapter integration with mock fallback identity
- Supabase schema and seed scripts
- Markets dashboard with filtering and sorting
- Market detail with outcome pricing, trade form, and activity
- Trade flow with deterministic MVP pricing updates
- Portfolio page (balance, positions, history)
- Leaderboard page
- Admin pages (create/edit/close/resolve controls)
- Activity page
- Service layer placeholders for future Solana program integration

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
supabase/
	schema.sql
	seed.sql
```

## Exact Install Commands

Run these in `c:\cs\hacksmu26`:

```bash
npm install
npm install --legacy-peer-deps @supabase/supabase-js @supabase/ssr @solana/web3.js @solana/wallet-adapter-base @solana/wallet-adapter-react @solana/wallet-adapter-react-ui @solana/wallet-adapter-wallets clsx tailwind-merge class-variance-authority lucide-react recharts date-fns zod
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
3. Run `supabase/schema.sql`.
4. Run `supabase/seed.sql`.
5. Copy project URL + anon key + service role key into `.env.local`.
6. (Optional hardening) Add RLS policies per role after MVP demo.

## Run Locally

```bash
npm run dev
```

Open `http://localhost:3000`.

Production validation:

```bash
npm run lint
npm run build
```

## Files To Create First (If Rebuilding)

1. `src/types/domain.ts`
2. `supabase/schema.sql`
3. `supabase/seed.sql`
4. `src/lib/mock-data.ts`
5. `src/services/markets.service.ts`
6. `src/services/trade-engine.service.ts`
7. `src/actions/trade-actions.ts`
8. `src/components/market/trade-form.tsx`
9. `src/app/markets/page.tsx`
10. `src/app/markets/[slug]/page.tsx`

## Future Solana Integration Hooks

See `src/services/solana.service.ts` for placeholders:

- `createOnchainMarket()`
- `syncMarketFromChain()`
- `recordTransactionSignature()`
- `settleResolvedMarketOnchain()`
- `mintUserCreditsIfNeeded()`

All are intentionally TODO stubs for post-hackathon integration.

# HackOdds prod-v2 spec

Shared contract for the prod-v2 rebuild. The on-chain program, the server and the UI all build against this file. If something here has to change, change this file in the same commit.

## Product

HackOdds is a free-to-play live prediction game that event organizers (hackathons first) run during their event. Players sign in with email, Google, GitHub or a Solana wallet, get free credits once, and predict things like "Will submissions pass 300?". Markets settle on Solana devnet so results are public. Credits are play money: they can never be bought, sold, transferred between users or cashed out. No real-money mode.

Roles:
- **Admin**: one key, set at deploy (the program's upgrade authority runs `initialize_config`).
- **Organizer**: a wallet the admin approves. Creates events (off-chain grouping) and markets, and resolves its own markets.
- **Player**: anyone signed in.

## Units

- Credits and shares both use 6 decimals. 1 credit = 1_000_000 micro-credits. 1 share = 1_000_000 micro-shares.
- A winning share pays exactly 1 credit.
- Signup grant: 1_000 credits by default (`config.signup_grant`).

## Pricing: LMSR

Cost function `C(q) = b * ln(sum_i exp(q_i / b))`, computed as log-sum-exp with the max factored out. `b` is the market's liquidity parameter (micro-credits).
- Buy `d` shares of outcome i: `cost = C(q + d*e_i) - C(q)`, rounded **up**.
- Sell `d` shares: `proceeds = C(q) - C(q - d*e_i)`, rounded **down**.
- Price of outcome i: `exp(q_i/b) / sum_j exp(q_j/b)`.
- On market creation the house funds the max loss `b * ln(n)` into the market pool (play money, minted by the program and tracked in `config.total_subsidy`).
- Invariant, checked on-chain after every buy, sell and claim: `market.pool >= max_i(market.q[i])` before resolution, and `market.pool >= unclaimed winning shares` after. A trade that would break it fails with `PoolInvariant`. This is what makes every claim payable.
- Fixed point: i128 with scale 1e12 for exp/ln internals. Rust (`programs/hack_odds/src/lmsr.rs`) and TypeScript (`frontend/src/lib/lmsr.ts`) implement the same algorithm and share golden test vectors in `docs/lmsr-vectors.json`.

## Program: `hack_odds` (Anchor 0.32.1 everywhere)

PDAs:

| Account | Seeds |
| --- | --- |
| Config | `["config"]` |
| UserAccount | `["user", authority]` |
| Organizer | `["organizer", authority]` |
| Market | `["market", slug_hash]` (slug_hash = sha256 of the market slug) |
| Position | `["position", market, user_authority]` |

Accounts:
- `Config { admin: Pubkey, signup_grant: u64, max_liquidity_b: u64, total_subsidy: u64, total_users: u64, bump: u8 }`
- `UserAccount { authority: Pubkey, balance: u64, total_volume: u64, realized_pnl: i64, created_at: i64, bump: u8 }`
- `Organizer { authority: Pubkey, approved_by: Pubkey, active: bool, bump: u8 }`
- `Market { creator: Pubkey, slug_hash: [u8;32], question: String (<=160), outcome_labels: Vec<String> (2..=8, each <=32), liquidity_b: u64, q: Vec<u64> (len = outcomes), pool: u64, subsidy: u64, total_volume: u64, close_time: i64, status: MarketStatus, winning_outcome: Option<u8>, created_at: i64, resolved_at: Option<i64>, bump: u8 }`
- `Position { market: Pubkey, owner: Pubkey, shares: Vec<u64> (len = outcomes), cost_basis: u64, claimed: bool, bump: u8 }`
- `enum MarketStatus { Open, Closed, Resolved }`

Instructions (every user instruction takes a separate `payer: Signer` that pays rent, so the server can sponsor fees and rent):
- `initialize_config(signup_grant: u64, max_liquidity_b: u64)`: signer must be the program's upgrade authority (checked via the ProgramData account). Plain `init`, so it can run once.
- `set_organizer(active: bool)`: admin only. Creates or updates `Organizer` for a given authority.
- `register_user()`: creates `UserAccount` for the signer and credits `signup_grant`. Plain `init`, so the grant happens once per user.
- `create_market(slug_hash, question, outcome_labels, liquidity_b, close_time)`: admin or an active organizer. `liquidity_b <= config.max_liquidity_b`. Funds pool with `ceil(b * ln n)`.
- `buy(outcome: u8, shares: u64, max_cost: u64)`: market open and before close_time. Debits user balance, creates Position if needed (`init_if_needed` on Position only).
- `sell(outcome: u8, shares: u64, min_proceeds: u64)`: same conditions.
- `close_market()`: creator or admin any time; anyone after close_time.
- `resolve_market(winning_outcome: u8)`: creator or admin, market Closed.
- `claim()`: market Resolved, not yet claimed. Credits `shares[winning] * 1 credit` to the user balance, subtracts from pool and from `q[winning]` (so after resolution `q[winning]` is the unclaimed winning shares the invariant checks against).

Events: `UserRegistered`, `MarketCreated`, `Traded { market, user, outcome, side, shares, amount, q_after: Vec<u64>, pool_after }`, `MarketClosed`, `MarketResolved`, `Claimed`.

Errors: `Unauthorized, InvalidOutcome, InvalidOutcomeCount, QuestionTooLong, LabelTooLong, LiquidityTooHigh, InvalidCloseTime, MarketNotOpen, MarketClosedForTrading, MarketNotClosed, MarketNotResolved, AlreadyClaimed, NothingToClaim, InsufficientBalance, InsufficientShares, SlippageExceeded, ZeroAmount, MathOverflow, PoolInvariant`.

## Server and auth (frontend/src)

- **Sessions**: Sign In With Solana. `POST /api/auth/nonce` returns a one-time nonce (stored hashed, 5 min TTL). `POST /api/auth/verify` checks the ed25519 signature over the SIWS message (domain, address, nonce, issued-at) and sets an httpOnly, secure, SameSite=Lax session cookie signed with `SESSION_SECRET` (HMAC, 7 days). `POST /api/auth/logout`. `getSession()` in `src/lib/server/session.ts` is the only way server code learns who the user is. No mock users, no unsigned cookies.
- **Privy**: email, Google and GitHub sign-in with an embedded Solana wallet. The embedded wallet signs the same SIWS message, so there is one session path. App ID from `NEXT_PUBLIC_PRIVY_APP_ID`. If unset, the email option is hidden and the app works with external wallets and guest wallets.
- **Guest wallets**: "Play as guest" signs in with a devnet keypair generated in the browser (no extension, no Privy). The 64-byte secret key is kept in `localStorage["hackodds.guestWallet.v1"]` as a JSON array of 64 numbers (the Solana CLI keypair-file format). If a valid key is already there it is reused, so a test harness can pre-seed a known keypair before loading the page; a malformed or inconsistent value is replaced. The guest key signs the same SIWS message and posts to `/api/auth/verify`, so the session is identical to any other wallet's, and it is the `TransactionSigner` for trades, claims, registration and organizer writes when the session wallet matches it. The UI labels it "Guest wallet (this browser only)", warns that clearing browser data loses it, and offers "Export key" (download of the same JSON array) on the profile page. Guest mode is refused when `NEXT_PUBLIC_SOLANA_NETWORK` is `mainnet-beta`. Code: `src/lib/solana/guest-wallet.ts`.
- **RPC proxy**: `POST /api/rpc` forwards browser JSON-RPC to `SOLANA_RPC_URL` (default public devnet) so the server's RPC key stays private. Only these methods pass: `getAccountInfo, getBalance, getBlockHeight, getFeeForMessage, getGenesisHash, getLatestBlockhash, getMinimumBalanceForRentExemption, getMultipleAccounts, getSignatureStatuses, getVersion, isBlockhashValid, sendTransaction, simulateTransaction` (anything else is a 403 JSON-RPC error). Batches of up to 10 calls, bodies up to 32 KB, per-IP token bucket (`LIMITS.rpcIp`, 300 calls a minute, each batched call costs one, same limiter as the sponsor route). The browser uses it when `NEXT_PUBLIC_SOLANA_RPC_URL` is unset or `proxy`; with the proxy there are no websocket subscriptions, so the browser confirms unsponsored transactions by polling `getSignatureStatuses`. Server code always uses `SOLANA_RPC_URL` directly. Code: `src/lib/server/rpc-proxy.ts`, `lib/solana/connection.ts`, `lib/solana/confirm.ts`.
- **Gasless**: `POST /api/tx/sponsor` takes a base64 transaction built by the client and partially signed by the user. The server checks it only calls `hack_odds` instructions from an allowlist, sets `SOLANA_FEE_PAYER_SECRET` as fee payer and rent payer, co-signs and sends. Rate limit per session and per IP (token bucket, in Supabase or in memory when Supabase is absent). `register_user` is sponsored at most once per wallet. Onboarding (and the first signed-in visit of an unregistered wallet elsewhere) sends `register_user` so the grant is in the balance before the first trade; `buildTradeTransaction` still prepends it on a first buy as a fallback. For a confirmed transaction the route writes the read cache before it answers (bounded wait, then `after()`), so the client's immediate refresh shows the result.
- **Data**: the chain is the only ledger. Supabase is a read cache filled from program events (`/api/indexer/sync`, run on a Vercel Schedule) for search, the activity feed and the leaderboard. Delete the off-chain trade engine. New RLS migration in `database/migrations/` (public read on cache tables, writes only by the service role). Don't run it.
- **Events (off-chain)**: `events` table (id, slug, name, organizer_wallet, starts_at, ends_at, invite_code) and `markets.event_id`.
- **AI drafting**: keep Gemini drafting, with a daily cap (`GEMINI_DAILY_LIMIT`, default 200 drafts a day, counted in Supabase or in memory).
- **Removed**: phone-call sharing (ElevenLabs, Twilio), joke NFTs (Pinata, Metaplex), SHC token and faucet, mock data, `/api/trades`, `/api/wallet-session`.

## Data access layer for the UI

UI components import only from `src/data/*` (server) and `src/hooks/*` (client). Signatures:

- `src/data/markets.ts`: `listMarkets({ eventSlug?, status?, q? }): Promise<MarketSummary[]>`, `getMarket(slug): Promise<MarketDetail | null>`
- `src/data/events.ts`: `listEvents(): Promise<EventSummary[]>`, `getEvent(slug): Promise<EventDetail | null>`, `getEventByInvite(code)`
- `src/data/portfolio.ts`: `getPortfolio(wallet): Promise<Portfolio>`
- `src/data/leaderboard.ts`: `getLeaderboard({ eventSlug? }): Promise<LeaderboardRow[]>`
- `src/hooks/use-session.ts`: `useSession(): { wallet, user, status, signIn, signOut }` (`signIn({ method?: "wallet" | "email" | "guest" })`; also `privyEnabled`, `guestEnabled`, `isGuest`, `exportGuestKey()`, `signupGrant`, `claimSignupGrant()`)
- `src/hooks/use-trade.ts`: `useTrade(market): { quoteBuy, quoteSell, buy, sell, claim, pending, error }` (quotes from `lmsr.ts`, transactions through `/api/tx/sponsor`)
- Types in `src/types/app.ts`: `MarketSummary { slug, question, eventSlug, status, closeTime, outcomes: { index, label, price }[], volume, traders }`, `MarketDetail extends MarketSummary { liquidityB, q, pool, winningOutcome, rules, resolutionSource, recentTrades }`, `EventSummary { slug, name, startsAt, endsAt, marketCount }`, `Portfolio { balance, positions[], history[] }` (positions carry `won` and `claimed`; history includes claims with side `claim`), `LeaderboardRow { rank, wallet, displayName, balance, pnl }`.

## UI

Mobile-first, fast, clean. Screens: landing, onboarding (sign in, grant claimed, 3-step how-it-works), event home (markets for one event), market (price chart, outcome buttons, buy/sell sheet with live quote), portfolio (open positions, settled positions, history with claims), leaderboard, organizer dashboard (create event, invite link, create market with AI draft, close and resolve), big-screen view (`/events/[slug]/live`, full-screen live odds for a projector: open markets first, then ones awaiting a result, then resolved ones with the result), terms, privacy.

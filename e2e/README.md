# HackOdds end-to-end demo

One Playwright test (`demo.spec.ts`) that walks the whole product and doubles as the demo video:

1. Landing page
2. Organizer signs in with a guest wallet and opens the dashboard
3. Organizer creates an event and copies the invite link from the UI
4. Organizer creates two markets (a 4-outcome "Which track wins Best Overall?" and a Yes/No market)
5. Attendee opens the invite link, plays as guest, goes through the walkthrough while onboarding
   registers the wallet on chain (1,000-credit grant, shown once it lands)
6. Attendee buys "Fintech" on market 1 (odds move, position shows, balance drops)
7. Attendee buys "Yes" on market 2
8. Attendee sells half of the Yes position
9. Attendee portfolio
10. Event leaderboard
11. Big-screen live view (`/events/[slug]/live`)
12. Organizer closes trading on market 1
13. Organizer resolves market 1 to "Fintech"
14. Attendee claims the winnings (balance goes up by the winning shares)
15. Attendee portfolio after the payout (the claimed market moves to "Settled", the claim shows in the history)

Each step is a `test.step`, and a caption at the top of the screen says what is happening.

## What it needs

- The app running with `next start` (a production build), wired to:
  - a local Supabase (`supabase start`) with the migrations in `database/` applied, and
    `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `_PUBLISHABLE_KEY`) and
    `SUPABASE_SERVICE_ROLE_KEY` set (events and the read cache live there);
  - the devnet staging program: `NEXT_PUBLIC_HACKODDS_PROGRAM_ID`, `SOLANA_RPC_URL`,
    `NEXT_PUBLIC_SOLANA_NETWORK=devnet` (guest wallets are refused on mainnet);
  - `SESSION_SECRET` (sign-in fails without it). Leave `SIWS_DOMAIN` unset or set it to the
    host of `E2E_BASE_URL` (for example `localhost:3000`);
  - `SOLANA_FEE_PAYER_SECRET` so transactions are sponsored (otherwise the guest wallets need devnet SOL).
- Two Solana keypair files (JSON arrays of 64 numbers, the `solana-keygen` format):
  - `E2E_ORGANIZER_KEYPAIR`: a wallet the program admin approved with `set_organizer`;
  - `E2E_TRADER_KEYPAIR`: a brand-new wallet (onboarding registers it and pays the signup grant,
    which happens once per wallet, so use a fresh key for every run).

The test pre-seeds `localStorage["hackodds.guestWallet.v1"]` in each browser context, so
"Play as guest" signs in as that wallet.

## Run it

```bash
cd e2e
npm ci                       # or npm install
npx playwright install --with-deps chromium

# in another shell: the app on http://localhost:3000 (next build && next start in frontend/)

solana-keygen new --no-bip39-passphrase --silent -o /tmp/trader.json
E2E_BASE_URL=http://localhost:3000 \
E2E_ORGANIZER_KEYPAIR=/path/to/organizer.json \
E2E_TRADER_KEYPAIR=/tmp/trader.json \
npx playwright test
```

Add `--headed` to watch it. The run takes a few minutes because every trade waits for devnet
(up to 90 s per transaction, and up to 90 s for the read cache to catch up).

## Output

Under `test-results/<test>/`:

- `organizer.webm` and `attendee.webm`: one recording per browser context (1280x800)
- `timeline.json`: which recording is on camera when, plus the event slug and invite link
- `trace.zip`: open with `npx playwright show-trace`

Make one demo video from the two recordings (needs `ffmpeg`):

```bash
npm run stitch               # writes demo/hackodds-demo.mp4
```

`stitch-demo.mjs` cuts the recordings in story order and plays the waits for chain
confirmations six times faster, so the demo lands around two to three minutes.

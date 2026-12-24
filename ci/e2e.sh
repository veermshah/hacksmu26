#!/usr/bin/env bash
# End-to-end run: local Supabase + local `next start` against the devnet STAGING
# (or local validator) program, then the Playwright demo test (records the video).
# Run by the e2e job in .github/workflows/staging-devnet.yml. Devnet only.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT:-$ROOT/out-e2e}"
KEYS="${KEYS:-$HOME/staging-keys}"
RPC="${SOLANA_RPC_URL:-https://api.devnet.solana.com}"
E2E_KEYS="$HOME/e2e-keys"
mkdir -p "$OUT" "$E2E_KEYS"
case "$RPC" in *mainnet*) echo "refusing mainnet"; exit 1;; esac
status() { echo "$1: $2" | tee -a "$OUT/status.txt"; }
run() { local name="$1"; shift; echo "::group::$name"; ( "$@" ) >"$OUT/$name.log" 2>&1; local rc=$?
  tail -n 80 "$OUT/$name.log"; echo "::endgroup::"
  if [ $rc -eq 0 ]; then status "$name" ok; else status "$name" "FAILED (exit $rc)"; fi; return $rc; }

PROGRAM_ID="$(solana-keygen pubkey "$KEYS/program.json")"
for k in organizer trader feepayer; do solana-keygen new --no-bip39-passphrase --silent --force -o "$E2E_KEYS/$k.json"; done
ORGANIZER="$(solana-keygen pubkey "$E2E_KEYS/organizer.json")"
FEE_PAYER="$(solana-keygen pubkey "$E2E_KEYS/feepayer.json")"
echo "program_id=$PROGRAM_ID organizer=$ORGANIZER fee_payer=$FEE_PAYER" > "$OUT/e2e.env"

# 1. Local Supabase with the prod-v2 schema.
mkdir -p "$HOME/sb" && cd "$HOME/sb"
run supabase-init supabase init --force
run supabase-start supabase start -x studio,imgproxy,inbucket,edge-runtime,logflare,vector,realtime,storage-api,supavisor || exit 1
run schema psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f "$ROOT/database/schema.sql" || exit 1
supabase status -o env > "$HOME/sb.env" 2>/dev/null
getv() { grep -E "^$1=" "$HOME/sb.env" | head -1 | cut -d= -f2- | tr -d '"'; }
SB_URL="$(getv API_URL)"
SB_ANON="$(getv ANON_KEY)"; [ -n "$SB_ANON" ] || SB_ANON="$(getv PUBLISHABLE_KEY)"
SB_SERVICE="$(getv SERVICE_ROLE_KEY)"; [ -n "$SB_SERVICE" ] || SB_SERVICE="$(getv SECRET_KEY)"
[ -n "$SB_URL" ] && [ -n "$SB_SERVICE" ] || { status supabase-keys FAILED; exit 1; }

# 2. Approve the e2e organizer and fund the e2e fee payer on the staging program.
cd "$ROOT/contracts"
run setup bash -c "HACKODDS_PROGRAM_ID=$PROGRAM_ID SOLANA_RPC_URL=$RPC SOLANA_KEYPAIR_PATH=$KEYS/deployer.json \
  STAGING_ORGANIZER=$ORGANIZER STAGING_FEE_PAYER=$FEE_PAYER FEE_PAYER_SOL=0.5 ORGANIZER_SOL=0 npx ts-node scripts/setup_staging.ts" || exit 1

# 3. Build and start the app.
cd "$ROOT/frontend"
CRON="$(openssl rand -hex 24)"
cat > .env.production.local <<ENV
NEXT_PUBLIC_HACKODDS_PROGRAM_ID=$PROGRAM_ID
NEXT_PUBLIC_SOLANA_NETWORK=devnet
NEXT_PUBLIC_SOLANA_RPC_URL=proxy
SOLANA_RPC_URL=$RPC
NEXT_PUBLIC_SUPABASE_URL=$SB_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=$SB_ANON
SUPABASE_SERVICE_ROLE_KEY=$SB_SERVICE
SESSION_SECRET=$(openssl rand -hex 32)
CRON_SECRET=$CRON
SOLANA_FEE_PAYER_SECRET=$(cat "$E2E_KEYS/feepayer.json")
GEMINI_DAILY_LIMIT=0
ENV
run next-build npx next build || exit 1
( npx next start -p 3000 > "$OUT/next-server.log" 2>&1 & )
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:3000/ && break; sleep 2; done
( while true; do curl -s -H "Authorization: Bearer $CRON" http://localhost:3000/api/indexer/sync >> "$OUT/indexer.log" 2>&1; echo >> "$OUT/indexer.log"; sleep 15; done & )

# 4. Playwright demo test (records video), then stitch the demo.
cd "$ROOT/e2e"
run e2e-install bash -c "npm ci && npx playwright install --with-deps chromium" || exit 1
E2E_BASE_URL=http://localhost:3000 E2E_ORGANIZER_KEYPAIR="$E2E_KEYS/organizer.json" E2E_TRADER_KEYPAIR="$E2E_KEYS/trader.json" \
  run e2e npx playwright test --reporter=list
E2E_RC=$?
run stitch npm run stitch
rm -f "$ROOT/frontend/.env.production.local"
[ $E2E_RC -eq 0 ] && status done ok
exit $E2E_RC

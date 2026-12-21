#!/usr/bin/env bash
# Builds, tests and deploys a devnet STAGING copy of hack_odds.
# Run by .github/workflows/staging-devnet.yml. Every step logs to $OUT so the
# workflow can publish results (no secrets) to the staging-info branch.
# Devnet only: refuses any RPC URL containing "mainnet".
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT:-$ROOT/out}"
KEYS="${KEYS:-$HOME/staging-keys}"
RPC="${SOLANA_RPC_URL:-https://api.devnet.solana.com}"
mkdir -p "$OUT" "$KEYS"
case "$RPC" in *mainnet*) echo "refusing mainnet" | tee "$OUT/status.txt"; exit 1;; esac

status() { echo "$1: $2" | tee -a "$OUT/status.txt"; }
run() { # run <name> <cmd...>: log to $OUT/<name>.log, record pass/fail
  local name="$1"; shift
  echo "::group::$name"
  ( "$@" ) >"$OUT/$name.log" 2>&1; local rc=$?
  tail -n 60 "$OUT/$name.log"
  echo "::endgroup::"
  if [ $rc -eq 0 ]; then status "$name" ok; else status "$name" "FAILED (exit $rc)"; fi
  return $rc
}

cd "$ROOT/contracts"

# Keys: deployer (upgrade authority + admin) and program id, reused across runs via the Actions cache.
[ -f "$KEYS/deployer.json" ] || solana-keygen new --no-bip39-passphrase --silent -o "$KEYS/deployer.json"
[ -f "$KEYS/program.json" ] || solana-keygen new --no-bip39-passphrase --silent -o "$KEYS/program.json"
DEPLOYER="$(solana-keygen pubkey "$KEYS/deployer.json")"
PROGRAM_ID="$(solana-keygen pubkey "$KEYS/program.json")"
echo "program_id=$PROGRAM_ID" > "$OUT/staging.env"
echo "deployer=$DEPLOYER" >> "$OUT/staging.env"
mkdir -p target/deploy
cp "$KEYS/program.json" target/deploy/hack_odds-keypair.json
[ -f "$HOME/.config/solana/id.json" ] || solana-keygen new --no-bip39-passphrase --silent -o "$HOME/.config/solana/id.json"

run versions bash -c 'solana --version; anchor --version; rustc --version; cargo --version; node --version'
run keys-sync anchor keys sync || exit 1
run anchor-build anchor build || exit 1
ls -l target/deploy/ > "$OUT/artifacts.txt"
SO=target/deploy/hack_odds.so
SIZE=$(stat -c%s "$SO"); echo "so_bytes=$SIZE" >> "$OUT/staging.env"
cp target/idl/hack_odds.json "$OUT/hack_odds.idl.json"

run cargo-test cargo test --manifest-path programs/hack_odds/Cargo.toml
run npm-ci npm ci
run anchor-test anchor test --skip-build
TESTS_OK=$?

[ "${SKIP_DEPLOY:-false}" = "true" ] && { status deploy skipped; exit 0; }
[ $TESTS_OK -eq 0 ] || { status deploy "skipped (anchor test failed)"; exit 1; }

# Fund the deployer from the devnet faucet. Need ~2x program rent (buffer + data) plus setup.
RENT=$(solana rent "$SIZE" --url "$RPC" --lamports 2>/dev/null | grep -o '[0-9]\+' | head -1)
RENT=${RENT:-3300000000}
EXISTS=$(solana program show "$PROGRAM_ID" --url "$RPC" >/dev/null 2>&1 && echo yes || echo no)
NEED=$(( RENT * 2 + 1300000000 ))
echo "rent_lamports=$RENT need_lamports=$NEED program_exists=$EXISTS" >> "$OUT/staging.env"
bal() { solana balance "$DEPLOYER" --url "$RPC" --lamports 2>/dev/null | awk '{print $1}' | tr -dc 0-9; }
for i in $(seq 1 8); do
  B=$(bal); B=${B:-0}
  [ "$B" -ge "$NEED" ] && break
  solana airdrop 2 "$DEPLOYER" --url "$RPC" >>"$OUT/airdrop.log" 2>&1 || solana airdrop 1 "$DEPLOYER" --url "$RPC" >>"$OUT/airdrop.log" 2>&1 || true
  sleep 12
done
B=$(bal); echo "deployer_lamports=${B:-0}" >> "$OUT/staging.env"
status airdrop "balance ${B:-0} of $NEED lamports needed"

run deploy solana program deploy "$SO" --program-id "$KEYS/program.json" --keypair "$KEYS/deployer.json" \
  --upgrade-authority "$KEYS/deployer.json" --url "$RPC" --use-rpc || exit 1

run setup bash -c "HACKODDS_PROGRAM_ID=$PROGRAM_ID SOLANA_RPC_URL=$RPC SOLANA_KEYPAIR_PATH=$KEYS/deployer.json npx ts-node scripts/setup_staging.ts" || exit 1
solana balance "$DEPLOYER" --url "$RPC" >> "$OUT/staging.env" 2>&1
status done ok

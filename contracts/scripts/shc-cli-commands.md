# SHC setup with Solana CLI (optional)

If Solana CLI and SPL CLI are installed, these commands create and fund SHC on devnet.

```bash
solana config set --url devnet
solana config set --keypair ~/.config/solana/id.json
solana airdrop 2

# create mint with 6 decimals
spl-token create-token --decimals 6
# copy mint address output into SHC_MINT

# create ATA for your wallet
spl-token create-account <SHC_MINT>

# mint initial supply (base units)
spl-token mint <SHC_MINT> 1000000

# inspect balances
spl-token accounts
spl-token supply <SHC_MINT>
```

Notes:
- Name and symbol are not enforced at SPL mint layer by default.
- Display SolHackCoin (SHC) in app/frontend metadata.
- Optional metadata can be added later via Metaplex tooling.

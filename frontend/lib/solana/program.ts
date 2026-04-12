import { BN, type Idl } from "@coral-xyz/anchor/dist/browser/index.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PublicKey, SYSVAR_RENT_PUBKEY, SystemProgram } from "@solana/web3.js";
import { createHackOddsProgram } from "../anchor/client";
import {
  deriveConfigPda,
  deriveMarketPda,
  deriveOutcomePda,
  derivePositionPda,
  deriveVaultAuthorityPda,
  deriveVaultStatePda,
} from "./pdas";
import { createSolanaConnection } from "./connection";
import { getBundledHackOddsIdl } from "./idl";
import { getOrCreateAssociatedTokenAccount, getShcMint } from "./token";
import type {
  BuySharesInput,
  ClaimPayoutInput,
  CloseMarketInput,
  InitializeMarketInput,
  InitializeOutcomesInput,
  MarketDetailsView,
  MarketView,
  OutcomeView,
  PositionView,
  ResolveMarketInput,
  SellSharesInput,
  WalletAddress,
  WalletSigner,
} from "../../types/onchain";

let cachedIdl: Idl | null = null;

function toStatus(raw: unknown): "open" | "closed" | "resolved" {
  const key = Object.keys(raw as Record<string, unknown>)[0];
  if (key === "open" || key === "closed" || key === "resolved") {
    return key;
  }
  return "open";
}

function toBigInt(value: unknown): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(value);
  if (typeof value === "string") return BigInt(value);
  if (value && typeof value === "object" && "toString" in value) {
    return BigInt(String((value as { toString: () => string }).toString()));
  }
  return 0n;
}

function estimatePriceBps(totalShares: bigint): number {
  const base = 5_000n;
  const step = 15n;
  const bucket = 100n;
  return Number(base + (totalShares / bucket) * step);
}

function mapMarketAccount(pubkey: PublicKey, account: any): MarketView {
  return {
    publicKey: pubkey.toBase58(),
    authority: new PublicKey(account.authority).toBase58(),
    marketSlugHashHex: Buffer.from(account.marketSlugHash).toString("hex"),
    question: account.question,
    marketType: account.marketType,
    closeTime: Number(account.closeTime),
    status: toStatus(account.status),
    outcomeCount: Number(account.outcomeCount),
    winningOutcomeIndex:
      account.winningOutcomeIndex === null || account.winningOutcomeIndex === undefined
        ? null
        : Number(account.winningOutcomeIndex),
    totalVolume: toBigInt(account.totalVolume),
    mint: new PublicKey(account.mint).toBase58(),
    createdAt: Number(account.createdAt),
  };
}

function mapOutcomeAccount(pubkey: PublicKey, account: any): OutcomeView {
  const totalShares = toBigInt(account.totalShares);
  return {
    publicKey: pubkey.toBase58(),
    outcomeIndex: Number(account.outcomeIndex),
    label: account.label,
    totalShares,
    totalVolume: toBigInt(account.totalVolume),
    bump: Number(account.bump),
    impliedPriceBps: estimatePriceBps(totalShares),
  };
}

async function resolveIdl(idl?: Idl): Promise<Idl | null> {
  if (idl) {
    cachedIdl = idl;
    return idl;
  }

  if (cachedIdl) {
    return cachedIdl;
  }

  cachedIdl = getBundledHackOddsIdl();
  return cachedIdl;
}

type ConnectedWalletSigner = WalletSigner & { publicKey: PublicKey };

function requireWallet(wallet: WalletSigner): ConnectedWalletSigner {
  if (!wallet.connected || !wallet.publicKey) {
    throw new Error("Connect wallet before calling HackOdds write operations.");
  }
  return wallet as ConnectedWalletSigner;
}

async function getProgram(wallet: WalletSigner, idl?: Idl) {
  const resolvedIdl = await resolveIdl(idl);
  if (!resolvedIdl) {
    return null;
  }

  const connection = createSolanaConnection();
  const program = createHackOddsProgram(wallet, resolvedIdl, connection);
  return { connection, program };
}

async function getProgramForWrite(wallet: WalletSigner, idl?: Idl) {
  const runtime = await getProgram(wallet, idl);
  if (!runtime) {
    throw new Error("HackOdds IDL is unavailable in this frontend build.");
  }
  return runtime;
}

export async function fetchMarketsFromChain(idl?: Idl): Promise<MarketView[]> {
  const readWallet: WalletSigner = {
    publicKey: PublicKey.default,
    connected: true,
    signTransaction: async () => {
      throw new Error("Read-only wallet");
    },
    signAllTransactions: async () => {
      throw new Error("Read-only wallet");
    },
    sendTransaction: async () => {
      throw new Error("Read-only wallet");
    },
  };

  const runtime = await getProgram(readWallet, idl);
  if (!runtime) {
    return [];
  }

  const { program } = runtime;
  // TODO: Replace account any typing once generated Anchor TypeScript types are wired.
  const markets = await (program.account as any).market.all();
  return markets.map((m: any) => mapMarketAccount(m.publicKey, m.account));
}

export async function fetchMarketDetailsFromChain(
  marketSlug: string,
  idl?: Idl,
): Promise<MarketDetailsView | null> {
  const readWallet: WalletSigner = {
    publicKey: PublicKey.default,
    connected: true,
    signTransaction: async () => {
      throw new Error("Read-only wallet");
    },
    signAllTransactions: async () => {
      throw new Error("Read-only wallet");
    },
    sendTransaction: async () => {
      throw new Error("Read-only wallet");
    },
  };

  const runtime = await getProgram(readWallet, idl);
  if (!runtime) {
    return null;
  }

  const { program } = runtime;
  const [marketPda] = await deriveMarketPda(marketSlug);

  try {
    const marketAccount = await (program.account as any).market.fetch(marketPda);
    const market = mapMarketAccount(marketPda, marketAccount);

    const outcomes: OutcomeView[] = [];
    for (let i = 0; i < market.outcomeCount; i += 1) {
      const [outcomePda] = deriveOutcomePda(marketPda, i);
      try {
        const outcomeAccount = await (program.account as any).outcome.fetch(outcomePda);
        outcomes.push(mapOutcomeAccount(outcomePda, outcomeAccount));
      } catch {
        // Outcome may not be initialized yet.
      }
    }

    return { market, outcomes };
  } catch {
    return null;
  }
}

export async function fetchUserPositionsFromChain(
  walletAddress: WalletAddress,
  idl?: Idl,
): Promise<PositionView[]> {
  const readWallet: WalletSigner = {
    publicKey: PublicKey.default,
    connected: true,
    signTransaction: async () => {
      throw new Error("Read-only wallet");
    },
    signAllTransactions: async () => {
      throw new Error("Read-only wallet");
    },
    sendTransaction: async () => {
      throw new Error("Read-only wallet");
    },
  };

  const runtime = await getProgram(readWallet, idl);
  if (!runtime) {
    return [];
  }

  const { program } = runtime;
  const user = new PublicKey(walletAddress);
  const positions = await (program.account as any).position.all([
    {
      memcmp: {
        offset: 8,
        bytes: user.toBase58(),
      },
    },
  ]);

  return positions.map((p: any) => ({
    publicKey: p.publicKey.toBase58(),
    user: new PublicKey(p.account.user).toBase58(),
    market: new PublicKey(p.account.market).toBase58(),
    outcomeIndex: Number(p.account.outcomeIndex),
    shares: toBigInt(p.account.shares),
    averageCostBps: toBigInt(p.account.averageCost),
    claimed: Boolean(p.account.claimed),
  }));
}

export async function initializeMarket(input: InitializeMarketInput, wallet: WalletSigner, idl?: Idl): Promise<string> {
  const signer = requireWallet(wallet);
  const { connection, program } = await getProgramForWrite(signer, idl);

  const [marketPda, , marketSlugHash] = await deriveMarketPda(input.marketSlug);
  const [vaultAuthorityPda] = deriveVaultAuthorityPda(marketPda);
  const [vaultStatePda] = deriveVaultStatePda(marketPda);
  const [configPda] = deriveConfigPda();
  const mint = getShcMint();
  const vaultTokenAccount = getAssociatedTokenAddressSync(mint, vaultAuthorityPda, true);

  const existingConfig = await connection.getAccountInfo(configPda);
  if (!existingConfig) {
    await program.methods
      .initializeConfig()
      .accounts({
        authority: signer.publicKey,
        config: configPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  const signature = await program.methods
    .initializeMarket({
      marketSlugHash: Array.from(marketSlugHash),
      question: input.question,
      marketType: input.marketType,
      closeTime: new BN(input.closeTime),
      outcomeCount: input.outcomeCount,
    })
    .accounts({
      authority: signer.publicKey,
      mint,
      market: marketPda,
      vaultAuthority: vaultAuthorityPda,
      vaultTokenAccount,
      vaultState: vaultStatePda,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();

  return signature;
}

export async function initializeOutcomes(input: InitializeOutcomesInput, wallet: WalletSigner, idl?: Idl): Promise<string> {
  const signer = requireWallet(wallet);
  const { program } = await getProgramForWrite(signer, idl);

  const [marketPda] = await deriveMarketPda(input.marketSlug);
  const [configPda] = deriveConfigPda();
  const [outcomePda] = deriveOutcomePda(marketPda, input.outcomeIndex);

  const signature = await program.methods
    .initializeOutcomes({
      outcomeIndex: input.outcomeIndex,
      label: input.label,
    })
    .accounts({
      authority: signer.publicKey,
      config: configPda,
      market: marketPda,
      outcome: outcomePda,
      systemProgram: SystemProgram.programId,
    })
    .rpc();

  return signature;
}

export async function buyShares(input: BuySharesInput, wallet: WalletSigner, idl?: Idl): Promise<string> {
  const signer = requireWallet(wallet);
  const { program } = await getProgramForWrite(signer, idl);

  const [marketPda] = await deriveMarketPda(input.marketSlug);
  const [outcomePda] = deriveOutcomePda(marketPda, input.outcomeIndex);
  const [positionPda] = derivePositionPda(signer.publicKey, marketPda, input.outcomeIndex);
  const [vaultAuthorityPda] = deriveVaultAuthorityPda(marketPda);
  const [vaultStatePda] = deriveVaultStatePda(marketPda);

  const { tokenAccount: userTokenAccount } = await getOrCreateAssociatedTokenAccount({ wallet: signer });
  const vaultTokenAccount = getAssociatedTokenAddressSync(getShcMint(), vaultAuthorityPda, true);

  const signature = await program.methods
    .buyShares(new BN(input.amountInBaseUnits.toString()))
    .accounts({
      user: signer.publicKey,
      market: marketPda,
      outcome: outcomePda,
      vaultState: vaultStatePda,
      position: positionPda,
      userTokenAccount,
      vaultTokenAccount,
      vaultAuthority: vaultAuthorityPda,
      mint: getShcMint(),
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .rpc();

  return signature;
}

export async function sellShares(input: SellSharesInput, wallet: WalletSigner, idl?: Idl): Promise<string> {
  const signer = requireWallet(wallet);
  const { program } = await getProgramForWrite(signer, idl);

  const [marketPda] = await deriveMarketPda(input.marketSlug);
  const [outcomePda] = deriveOutcomePda(marketPda, input.outcomeIndex);
  const [positionPda] = derivePositionPda(signer.publicKey, marketPda, input.outcomeIndex);
  const [vaultAuthorityPda] = deriveVaultAuthorityPda(marketPda);
  const [vaultStatePda] = deriveVaultStatePda(marketPda);

  const { tokenAccount: userTokenAccount } = await getOrCreateAssociatedTokenAccount({ wallet: signer });
  const vaultTokenAccount = getAssociatedTokenAddressSync(getShcMint(), vaultAuthorityPda, true);

  const signature = await program.methods
    .sellShares(new BN(input.sharesIn.toString()))
    .accounts({
      user: signer.publicKey,
      market: marketPda,
      outcome: outcomePda,
      vaultState: vaultStatePda,
      position: positionPda,
      userTokenAccount,
      vaultTokenAccount,
      vaultAuthority: vaultAuthorityPda,
      mint: getShcMint(),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();

  return signature;
}

export async function closeMarket(input: CloseMarketInput, wallet: WalletSigner, idl?: Idl): Promise<string> {
  const signer = requireWallet(wallet);
  const { program } = await getProgramForWrite(signer, idl);

  const [marketPda] = await deriveMarketPda(input.marketSlug);
  const [configPda] = deriveConfigPda();

  return program.methods
    .closeMarket()
    .accounts({
      authority: signer.publicKey,
      config: configPda,
      market: marketPda,
    })
    .rpc();
}

export async function resolveMarket(input: ResolveMarketInput, wallet: WalletSigner, idl?: Idl): Promise<string> {
  const signer = requireWallet(wallet);
  const { program } = await getProgramForWrite(signer, idl);

  const [marketPda] = await deriveMarketPda(input.marketSlug);
  const [configPda] = deriveConfigPda();

  return program.methods
    .resolveMarket(input.winningOutcomeIndex)
    .accounts({
      authority: signer.publicKey,
      config: configPda,
      market: marketPda,
    })
    .rpc();
}

export async function claimPayout(input: ClaimPayoutInput, wallet: WalletSigner, idl?: Idl): Promise<string> {
  const signer = requireWallet(wallet);
  const { program } = await getProgramForWrite(signer, idl);

  const [marketPda] = await deriveMarketPda(input.marketSlug);
  const [positionPda] = derivePositionPda(signer.publicKey, marketPda, input.outcomeIndex);
  const [vaultAuthorityPda] = deriveVaultAuthorityPda(marketPda);
  const [vaultStatePda] = deriveVaultStatePda(marketPda);

  const { tokenAccount: userTokenAccount } = await getOrCreateAssociatedTokenAccount({ wallet: signer });
  const vaultTokenAccount = getAssociatedTokenAddressSync(getShcMint(), vaultAuthorityPda, true);

  return program.methods
    .claimPayout()
    .accounts({
      user: signer.publicKey,
      market: marketPda,
      vaultState: vaultStatePda,
      position: positionPda,
      userTokenAccount,
      vaultTokenAccount,
      vaultAuthority: vaultAuthorityPda,
      mint: getShcMint(),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();
}

import { BN, type Idl } from "@coral-xyz/anchor/dist/browser/index.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  type Connection,
} from "@solana/web3.js";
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
let initializeOutcomesLayoutHint: "modern" | "legacy" | null = null;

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

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function isConfigDiscriminatorMismatch(error: unknown): boolean {
  const message = toErrorMessage(error);
  const normalized = message.toLowerCase();
  return (
    normalized.includes("account: config") &&
    (normalized.includes("accountdiscriminatormismatch") ||
      normalized.includes("error number: 3002") ||
      normalized.includes("8 byte discriminator did not match"))
  );
}

function isAlreadyProcessedTransactionError(error: unknown): boolean {
  const normalized = toErrorMessage(error).toLowerCase();
  return (
    normalized.includes("already been processed") ||
    normalized.includes("already processed")
  );
}

async function sendWalletSignedTransaction(
  connection: Connection,
  signer: ConnectedWalletSigner,
  tx: Transaction,
): Promise<string> {
  // Always prepare the transaction before any send/sign attempt.
  // Some wallets (Phantom, Solflare) throw generic "Unexpected error" when
  // feePayer or recentBlockhash are missing, even though wallet-adapter is
  // supposed to fill them in.
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = tx.feePayer ?? signer.publicKey;
  tx.recentBlockhash = tx.recentBlockhash ?? blockhash;

  let sendError: unknown = null;

  if (signer.sendTransaction) {
    try {
      const signature = await signer.sendTransaction(tx, connection, {
        preflightCommitment: "confirmed",
        skipPreflight: false,
      });
      await connection.confirmTransaction(signature, "confirmed");
      return signature;
    } catch (error) {
      sendError = error;
    }
  } else {
    sendError = new Error("wallet sendTransaction unavailable");
  }

  // Fallback: signTransaction + sendRawTransaction.
  // Try this for ANY sendTransaction failure — not just "Invalid arguments".
  // Wallets can throw generic errors ("Unexpected error") from sendTransaction
  // but work fine with signTransaction + manual sendRawTransaction, which is
  // the same path Anchor's .rpc() uses successfully.
  if (!signer.signTransaction) {
    throw new Error(`wallet sendTransaction failed: ${toErrorMessage(sendError)}`);
  }

  const fallbackTx = new Transaction().add(...tx.instructions);
  fallbackTx.feePayer = signer.publicKey;
  fallbackTx.recentBlockhash = blockhash;

  try {
    const signedTx = await signer.signTransaction(fallbackTx);
    const signature = await connection.sendRawTransaction(signedTx.serialize(), {
      preflightCommitment: "confirmed",
      skipPreflight: false,
    });
    await connection.confirmTransaction(signature, "confirmed");
    return signature;
  } catch (signFallbackError) {
    throw new Error(
      `wallet sendTransaction failed: ${toErrorMessage(sendError)} | signTransaction fallback failed: ${toErrorMessage(signFallbackError)}`,
    );
  }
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

function resolveInitializeOutcomesLayout(idl: Idl | null): "modern" | "legacy" {
  if (initializeOutcomesLayoutHint) {
    return initializeOutcomesLayoutHint;
  }

  const instruction = idl?.instructions?.find(
    (entry) => entry.name === "initialize_outcomes" || entry.name === "initializeOutcomes",
  );
  const accounts = instruction?.accounts ?? [];
  const hasConfig = accounts.some((account) => account.name === "config");
  initializeOutcomesLayoutHint = hasConfig ? "legacy" : "modern";
  return initializeOutcomesLayoutHint;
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
    try {
      await program.methods
        .initializeConfig()
        .accounts({
          authority: signer.publicKey,
          config: configPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
    } catch (error) {
      // Config is not required for initialize_market. If this PDA already hosts
      // legacy data from an older deployment, continue with market creation.
      if (
        !isConfigDiscriminatorMismatch(error) &&
        !isAlreadyProcessedTransactionError(error)
      ) {
        throw error;
      }
    }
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
  const { connection, program } = await getProgramForWrite(signer, idl);
  const resolvedIdl = await resolveIdl(idl);
  const layout = resolveInitializeOutcomesLayout(resolvedIdl);

  const [marketPda] = await deriveMarketPda(input.marketSlug);
  const [configPda] = deriveConfigPda();
  const [outcomePda] = deriveOutcomePda(marketPda, input.outcomeIndex);

  const baseAccounts = {
    authority: signer.publicKey,
    market: marketPda,
    outcome: outcomePda,
    systemProgram: SystemProgram.programId,
  } as const;

  const instruction = await program.methods
    .initializeOutcomes({
      outcomeIndex: input.outcomeIndex,
      label: input.label,
    })
    .accounts(
      layout === "legacy"
        ? { ...baseAccounts, config: configPda }
        : baseAccounts,
    )
    .instruction();

  const tx = new Transaction().add(instruction);
  return sendWalletSignedTransaction(connection, signer, tx);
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

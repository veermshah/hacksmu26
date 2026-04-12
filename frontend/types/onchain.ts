import type {
  Commitment,
  Connection,
  PublicKey,
  SendOptions,
  Transaction,
} from "@solana/web3.js";

export type HackOddsNetwork = "devnet";

export type WalletAddress = string;

export interface WalletSigner {
  publicKey: PublicKey | null;
  connected: boolean;
  signTransaction?: (tx: Transaction) => Promise<Transaction>;
  signAllTransactions?: (txs: Transaction[]) => Promise<Transaction[]>;
  sendTransaction?: (tx: Transaction, connection: Connection, options?: SendOptions) => Promise<string>;
}

export interface OutcomeView {
  publicKey: string;
  outcomeIndex: number;
  label: string;
  totalShares: bigint;
  totalVolume: bigint;
  bump: number;
  impliedPriceBps: number;
}

export interface MarketView {
  publicKey: string;
  authority: string;
  marketSlugHashHex: string;
  question: string;
  marketType: string;
  closeTime: number;
  status: "open" | "closed" | "resolved";
  outcomeCount: number;
  winningOutcomeIndex: number | null;
  totalVolume: bigint;
  mint: string;
  createdAt: number;
}

export interface MarketDetailsView {
  market: MarketView;
  outcomes: OutcomeView[];
}

export interface PositionView {
  publicKey: string;
  user: string;
  market: string;
  outcomeIndex: number;
  shares: bigint;
  averageCostBps: bigint;
  claimed: boolean;
}

export interface InitializeMarketInput {
  marketSlug: string;
  question: string;
  marketType: string;
  closeTime: number;
  outcomeCount: number;
}

export interface InitializeOutcomesInput {
  marketSlug: string;
  outcomeIndex: number;
  label: string;
}

export interface BuySharesInput {
  marketSlug: string;
  outcomeIndex: number;
  amountInBaseUnits: bigint;
}

export interface SellSharesInput {
  marketSlug: string;
  outcomeIndex: number;
  sharesIn: bigint;
}

export interface CloseMarketInput {
  marketSlug: string;
}

export interface ResolveMarketInput {
  marketSlug: string;
  winningOutcomeIndex: number;
}

export interface ClaimPayoutInput {
  marketSlug: string;
  outcomeIndex: number;
}

export interface ChainReadOptions {
  commitment?: Commitment;
}

export interface TxResult {
  signature: string;
}

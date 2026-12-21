"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { buildClaimTransaction, buildTradeTransaction, refreshAfterTransaction, type TxActionResult } from "@/actions/tx-actions";
import { averagePrice, buyCost, pricesMicro, sellProceeds } from "@/lib/lmsr";
import { useSessionContext } from "@/lib/privy/session-context";
import { signAndSend } from "@/lib/solana/submit";
import type { MarketDetail } from "@/types/app";

/**
 * Quotes and trades for one market (spec: useTrade(market): { quoteBuy, quoteSell, buy,
 * sell, claim, pending, error }). All inputs and outputs are whole credits / whole shares;
 * quotes use the exact on-chain LMSR (src/lib/lmsr.ts) on the market's q and b.
 */

export interface TradeQuote {
  side: "buy" | "sell";
  outcome: number;
  shares: number;
  /** Credits paid (buy). */
  cost?: number;
  /** Credits received (sell). */
  proceeds?: number;
  amount: number;
  avgPrice: number;
  /** Prices of every outcome after the trade, 0..1. */
  newPrices: number[];
  newPrice: number;
  /** Credits paid out if this outcome wins (1 credit per share). */
  maxPayout: number;
}

export interface TradeResult {
  signature: string;
}

/** Default slippage when buy/sell are called without a limit. */
export const DEFAULT_SLIPPAGE = 0.01;

const toMicro = (n: number) => BigInt(Math.round(n * 1_000_000));
const fromMicro = (v: bigint) => Number(v) / 1_000_000;

export function quoteTrade(market: Pick<MarketDetail, "liquidityB" | "q">, side: "buy" | "sell", outcome: number, shares: number): TradeQuote {
  if (!(shares > 0)) throw new Error("Enter an amount.");
  const b = toMicro(market.liquidityB);
  const q = market.q.map(toMicro);
  const d = toMicro(shares);
  const micro = side === "buy" ? buyCost(b, q, outcome, d) : sellProceeds(b, q, outcome, d);
  const after = [...q];
  after[outcome] = side === "buy" ? after[outcome] + d : after[outcome] - d;
  const newPrices = pricesMicro(b, after).map((p) => Number(p) / 1_000_000);
  const amount = fromMicro(micro);
  return {
    side,
    outcome,
    shares: fromMicro(d),
    ...(side === "buy" ? { cost: amount } : { proceeds: amount }),
    amount,
    avgPrice: averagePrice(micro, d),
    newPrices,
    newPrice: newPrices[outcome] ?? 0,
    maxPayout: fromMicro(d),
  };
}

export function useTrade(market: MarketDetail) {
  const session = useSessionContext();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = useCallback(
    async (build: () => Promise<TxActionResult>): Promise<TradeResult> => {
      setPending(true);
      setError(null);
      try {
        if (!session.wallet) throw new Error("Sign in to trade.");
        const signer = session.getSigner();
        if (!signer) throw new Error("Reconnect the wallet you signed in with.");
        const built = await build();
        if (!built.ok) throw new Error(built.error);
        const signature = await signAndSend(built, signer, refreshAfterTransaction);
        router.refresh();
        void session.refresh();
        return { signature };
      } catch (e) {
        setError(e);
        throw e;
      } finally {
        setPending(false);
      }
    },
    [session, router],
  );

  const quoteBuy = useCallback((outcome: number, shares: number) => quoteTrade(market, "buy", outcome, shares), [market]);
  const quoteSell = useCallback((outcome: number, shares: number) => quoteTrade(market, "sell", outcome, shares), [market]);

  const buy = useCallback(
    (outcome: number, shares: number, maxCost?: number) =>
      run(() => {
        const limit = maxCost ?? quoteTrade(market, "buy", outcome, shares).amount * (1 + DEFAULT_SLIPPAGE);
        return buildTradeTransaction({ slug: market.slug, side: "buy", outcome, shares, limit });
      }),
    [run, market],
  );

  const sell = useCallback(
    (outcome: number, shares: number, minProceeds?: number) =>
      run(() => {
        const limit = minProceeds ?? quoteTrade(market, "sell", outcome, shares).amount * (1 - DEFAULT_SLIPPAGE);
        return buildTradeTransaction({ slug: market.slug, side: "sell", outcome, shares, limit: Math.max(0, limit) });
      }),
    [run, market],
  );

  const claim = useCallback(() => run(() => buildClaimTransaction({ slug: market.slug })), [run, market.slug]);

  return useMemo(
    () => ({ quoteBuy, quoteSell, buy, sell, claim, pending, error }),
    [quoteBuy, quoteSell, buy, sell, claim, pending, error],
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { normalizeOnchainBps, toRoundedPercentages } from "@/lib/odds";
import type { BuySharesInput, SellSharesInput } from "../../../types/onchain";
import { useHackOddsIdl } from "../../../hooks/useHackOddsIdl";
import { useMarket } from "../../../hooks/useMarket";
import { usePortfolio } from "../../../hooks/usePortfolio";
import { explorerTxUrl } from "../../../lib/solana/explorer";
import { WalletConnectButton } from "../wallet/wallet-connect-button";
import { Button } from "../ui/button";
import { Card, CardDescription, CardTitle } from "../ui/card";
import { Input } from "../ui/input";

export function OnchainMarketPanel({ slug }: { slug: string }) {
  const [buyAmount, setBuyAmount] = useState("1000000");
  const [sellSharesAmount, setSellSharesAmount] = useState("500000");
  const { idl, loading: idlLoading, error: idlError } = useHackOddsIdl();

  const {
    hasMissingEnv,
    walletAddress,
    walletConnected,
    canWriteToChain,
    writeEnvErrors,
    selectedMarket,
    recentSignatures,
    loading,
    error,
    loadMarketDetails,
    buyShares,
    sellShares,
    claimPayout,
  } = useMarket(idl);

  const { shcBalance, refreshPortfolio, error: portfolioError } = usePortfolio(idl);

  useEffect(() => {
    if (!idl) {
      return;
    }

    loadMarketDetails(slug).catch(() => {
      // Error is surfaced by hook state.
    });
    refreshPortfolio().catch(() => {
      // Error is surfaced by hook state.
    });
  }, [idl, slug, loadMarketDetails, refreshPortfolio]);

  const primaryOutcome = useMemo(() => selectedMarket?.outcomes[0] ?? null, [selectedMarket]);

  // Normalize on-chain BPS values so displayed percentages always sum to 100%.
  const normalizedPcts = useMemo(() => {
    if (!selectedMarket?.outcomes.length) return [];
    const bps = selectedMarket.outcomes.map((o) => o.impliedPriceBps);
    return toRoundedPercentages(normalizeOnchainBps(bps));
  }, [selectedMarket]);
  const idlReady = !!idl && !idlLoading;
  const writeDisabledReason = !walletConnected
    ? "Connect wallet to trade on-chain."
    : !canWriteToChain
      ? writeEnvErrors[0] ?? "On-chain writes are not configured."
      : null;
  const marketMessage = selectedMarket
    ? `${selectedMarket.market.question} (${selectedMarket.market.status})`
    : idlLoading
      ? "Loading HackOdds IDL..."
      : "No on-chain market found for this slug yet. Initialize it first.";

  const onBuy = async () => {
    if (!primaryOutcome) return;
    const input: BuySharesInput = {
      marketSlug: slug,
      outcomeIndex: primaryOutcome.outcomeIndex,
      amountInBaseUnits: BigInt(buyAmount),
    };

    await buyShares(input);
    await Promise.all([loadMarketDetails(slug), refreshPortfolio()]);
  };

  const onSell = async () => {
    if (!primaryOutcome) return;
    const input: SellSharesInput = {
      marketSlug: slug,
      outcomeIndex: primaryOutcome.outcomeIndex,
      sharesIn: BigInt(sellSharesAmount),
    };

    await sellShares(input);
    await Promise.all([loadMarketDetails(slug), refreshPortfolio()]);
  };

  const onClaim = async () => {
    if (!primaryOutcome) return;
    await claimPayout({ marketSlug: slug, outcomeIndex: primaryOutcome.outcomeIndex });
    await Promise.all([loadMarketDetails(slug), refreshPortfolio()]);
  };

  return (
    <Card>
      <CardTitle>On-chain Trading (HackOdds + SHC)</CardTitle>
      <CardDescription className="mt-2">
        Source of truth is Solana devnet. Supabase should only index/cache chain data for fast reads.
      </CardDescription>

      <div className="mt-4 flex items-center justify-between gap-3">
        <WalletConnectButton />
        <p className="text-xs text-slate-400">SHC Balance: {shcBalance.uiAmount.toLocaleString()}</p>
      </div>

      <p className="mt-2 text-xs text-slate-500">
        Connected wallet: {walletAddress ?? "not connected"}
      </p>

      {hasMissingEnv ? (
        <div className="mt-4 rounded-xl border border-amber-700/70 bg-amber-900/20 p-3 text-sm text-amber-200">
          Missing required Solana env vars for trading. Fill `frontend/.env.local` before using on-chain actions.
        </div>
      ) : null}

      {idlError ? (
        <div className="mt-4 rounded-xl border border-red-700/70 bg-red-900/20 p-3 text-sm text-red-200">
          {idlError}
        </div>
      ) : null}

      <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        <p className="text-sm text-slate-300">{marketMessage}</p>

        <div className="grid gap-2 sm:grid-cols-2">
          {selectedMarket?.outcomes.map((outcome, idx) => (
            <div key={outcome.publicKey} className="rounded-lg border border-slate-800 p-2 text-sm">
              <p className="font-medium">{outcome.label}</p>
              <p className="text-slate-400">Shares: {outcome.totalShares.toString()}</p>
              <p className="text-slate-400">Price (bps): {outcome.impliedPriceBps}</p>
              <p className="font-semibold text-cyan-300">
                {normalizedPcts[idx] ?? 0}%
              </p>
            </div>
          ))}
          {normalizedPcts.length > 0 && (
            <p className="col-span-full text-xs text-slate-500">
              Displayed % are normalized from on-chain market state.
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <Input
          value={sellSharesAmount}
          onChange={(e) => setSellSharesAmount(e.target.value)}
          placeholder="Sell shares (base units)"
        />
        <Button
          variant="secondary"
          onClick={onSell}
          disabled={loading || !primaryOutcome || !idlReady || !walletConnected || !canWriteToChain}
        >
          Sell Shares
        </Button>
        <Button
          variant="outline"
          onClick={onClaim}
          disabled={loading || !primaryOutcome || !idlReady || !walletConnected || !canWriteToChain}
        >
          Claim Payout
        </Button>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]">
        <Input value={buyAmount} onChange={(e) => setBuyAmount(e.target.value)} placeholder="Buy amount (base units)" />
        <Button onClick={onBuy} disabled={loading || !primaryOutcome || !idlReady || !walletConnected || !canWriteToChain}>
          Buy Shares
        </Button>
      </div>

      {writeDisabledReason ? <p className="mt-3 text-sm text-slate-400">{writeDisabledReason}</p> : null}
      {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}
      {portfolioError && portfolioError !== error ? <p className="mt-3 text-sm text-amber-300">{portfolioError}</p> : null}

      <div className="mt-4 space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Recent Signatures</p>
        {recentSignatures.length === 0 ? (
          <p className="text-sm text-slate-500">No wallet-signed transactions yet.</p>
        ) : (
          recentSignatures.map((sig) => (
            <a
              key={sig}
              href={explorerTxUrl(sig)}
              target="_blank"
              rel="noreferrer"
              className="block truncate text-sm text-cyan-300 hover:text-cyan-200"
            >
              {sig}
            </a>
          ))
        )}
      </div>
    </Card>
  );
}

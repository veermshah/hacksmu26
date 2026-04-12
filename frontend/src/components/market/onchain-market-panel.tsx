"use client";

import { useEffect, useMemo, useState } from "react";
import { normalizeOnchainBps, toRoundedPercentages } from "@/lib/odds";
import type { BuySharesInput } from "../../../types/onchain";
import { useHackOddsIdl } from "../../../hooks/useHackOddsIdl";
import { useMarket } from "../../../hooks/useMarket";
import { usePortfolio } from "../../../hooks/usePortfolio";
import { explorerTxUrl } from "../../../lib/solana/explorer";
import { WalletConnectButton } from "../wallet/wallet-connect-button";
import { Button } from "../ui/button";
import { Card, CardDescription, CardTitle } from "../ui/card";
import { Input } from "../ui/input";

const SHC_BASE_UNITS = 1_000_000;
const MIN_BUY_SHC = 0.1;
const MIN_BUY_BASE_UNITS = BigInt(MIN_BUY_SHC * SHC_BASE_UNITS);

function parseTokenInput(value: string): bigint {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0n;
  return BigInt(Math.round(numeric * SHC_BASE_UNITS));
}

function formatDisplayAmount(value: bigint): string {
  return (Number(value) / SHC_BASE_UNITS).toLocaleString(undefined, {
    maximumFractionDigits: 3,
  });
}

export function OnchainMarketPanel({ slug }: { slug: string }) {
  const [selectedOutcomeIndex, setSelectedOutcomeIndex] = useState(0);
  const [buyAmount, setBuyAmount] = useState("1");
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
    claimPayout,
  } = useMarket(idl);

  const {
    shcBalance,
    positions,
    refreshPortfolio,
    error: portfolioError,
  } = usePortfolio(idl);

  const yesOutcome = useMemo(() => {
    if (!selectedMarket?.outcomes.length) return null;
    return (
      selectedMarket.outcomes.find(
        (outcome) => outcome.label.trim().toLowerCase() === "yes",
      ) ?? selectedMarket.outcomes[0]
    );
  }, [selectedMarket]);

  const noOutcome = useMemo(() => {
    if (!selectedMarket?.outcomes.length || !yesOutcome) return null;

    return (
      selectedMarket.outcomes.find(
        (outcome) =>
          outcome.label.trim().toLowerCase() === "no" &&
          outcome.outcomeIndex !== yesOutcome.outcomeIndex,
      ) ??
      selectedMarket.outcomes.find(
        (outcome) => outcome.outcomeIndex !== yesOutcome.outcomeIndex,
      ) ??
      null
    );
  }, [selectedMarket, yesOutcome]);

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

  useEffect(() => {
    const defaultOutcomeIndex = yesOutcome?.outcomeIndex ?? selectedMarket?.outcomes[0]?.outcomeIndex ?? 0;
    setSelectedOutcomeIndex(defaultOutcomeIndex);
  }, [selectedMarket?.market.publicKey, selectedMarket?.outcomes, yesOutcome]);

  const selectedOutcome = useMemo(
    () =>
      selectedMarket?.outcomes.find(
        (outcome) => outcome.outcomeIndex === selectedOutcomeIndex,
      ) ?? null,
    [selectedMarket, selectedOutcomeIndex],
  );
  const hasInitializedOutcomes = (selectedMarket?.outcomes.length ?? 0) > 0;

  const selectedPosition = useMemo(() => {
    if (!selectedMarket) return null;
    return (
      positions.find(
        (position) =>
          position.market === selectedMarket.market.publicKey &&
          position.outcomeIndex === selectedOutcomeIndex,
      ) ?? null
    );
  }, [positions, selectedMarket, selectedOutcomeIndex]);

  const claimablePosition = useMemo(() => {
    if (!selectedMarket) return null;
    if (selectedMarket.market.status !== "resolved") return null;

    return (
      positions.find(
        (position) =>
          position.market === selectedMarket.market.publicKey &&
          position.outcomeIndex === selectedMarket.market.winningOutcomeIndex &&
          !position.claimed &&
          position.shares > 0n,
      ) ?? null
    );
  }, [positions, selectedMarket]);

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

  const buyBaseUnits = parseTokenInput(buyAmount);
  const isMarketOpen = selectedMarket?.market.status === "open";
  const insufficientBalance = buyBaseUnits > shcBalance.amount;
  const belowMinimumBuy = buyBaseUnits > 0n && buyBaseUnits < MIN_BUY_BASE_UNITS;
  const buyEstimateShares =
    selectedOutcome && selectedOutcome.impliedPriceBps > 0
      ? Number(buyBaseUnits) / SHC_BASE_UNITS / (selectedOutcome.impliedPriceBps / 10000)
      : 0;
  const canClaim = Boolean(claimablePosition);

  const onBuy = async () => {
    if (!selectedOutcome || buyBaseUnits <= 0n) return;
    const input: BuySharesInput = {
      marketSlug: slug,
      outcomeIndex: selectedOutcome.outcomeIndex,
      amountInBaseUnits: buyBaseUnits,
    };

    await buyShares(input);
    await Promise.all([loadMarketDetails(slug), refreshPortfolio()]);
  };

  const onClaim = async () => {
    if (!claimablePosition || selectedMarket?.market.winningOutcomeIndex == null) return;
    await claimPayout({
      marketSlug: slug,
      outcomeIndex: selectedMarket.market.winningOutcomeIndex,
    });
    await Promise.all([loadMarketDetails(slug), refreshPortfolio()]);
  };

  return (
    <Card>
      <CardTitle>On-chain Order Ticket</CardTitle>
      <CardDescription className="mt-2">
        Pick an outcome, enter your stake, and place a bet. Claim only appears once a winning position is actually claimable.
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
            <button
              key={outcome.publicKey}
              type="button"
              onClick={() => setSelectedOutcomeIndex(outcome.outcomeIndex)}
              className={`rounded-lg border p-3 text-left text-sm transition ${
                selectedOutcomeIndex === outcome.outcomeIndex
                  ? "border-cyan-400/60 bg-cyan-500/10 shadow-[0_0_30px_-18px_rgba(34,211,238,0.8)]"
                  : "border-slate-800 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">{outcome.label}</p>
                <span className="text-lg font-semibold text-cyan-300">
                  {normalizedPcts[idx] ?? 0}%
                </span>
              </div>
              <p className="text-slate-400">Shares: {outcome.totalShares.toString()}</p>
              <p className="mt-1 text-slate-400">
                Price: {(outcome.impliedPriceBps / 100).toFixed(2)}c
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your shares:{" "}
                {selectedMarket &&
                selectedPosition &&
                selectedOutcomeIndex === outcome.outcomeIndex
                  ? formatDisplayAmount(selectedPosition.shares)
                  : selectedMarket
                    ? formatDisplayAmount(
                        positions.find(
                          (position) =>
                            position.market === selectedMarket.market.publicKey &&
                            position.outcomeIndex === outcome.outcomeIndex,
                        )?.shares ?? 0n,
                      )
                    : "0"}
              </p>
            </button>
          ))}
          {normalizedPcts.length > 0 && (
            <p className="col-span-full text-xs text-slate-500">
              Displayed % are normalized from on-chain market state.
            </p>
          )}
          {selectedMarket && !hasInitializedOutcomes ? (
            <p className="col-span-full rounded-lg border border-amber-700/70 bg-amber-900/20 px-3 py-2 text-xs text-amber-200">
              This market exists on-chain but has no initialized outcomes yet. Initialize both Yes (0) and No (1) outcomes before betting.
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        <div>
          <p className="text-sm font-semibold text-slate-100">Choose side</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => yesOutcome && setSelectedOutcomeIndex(yesOutcome.outcomeIndex)}
              disabled={!yesOutcome}
              className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                yesOutcome && selectedOutcomeIndex === yesOutcome.outcomeIndex
                  ? "border-cyan-400/60 bg-cyan-500/10 text-cyan-100"
                  : "border-slate-800 text-slate-300 hover:border-slate-700"
              }`}
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => noOutcome && setSelectedOutcomeIndex(noOutcome.outcomeIndex)}
              disabled={!noOutcome}
              className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                noOutcome && selectedOutcomeIndex === noOutcome.outcomeIndex
                  ? "border-cyan-400/60 bg-cyan-500/10 text-cyan-100"
                  : "border-slate-800 text-slate-300 hover:border-slate-700"
              }`}
            >
              No
            </button>
          </div>
          {!yesOutcome || !noOutcome ? (
            <p className="mt-2 text-xs text-slate-400">
              Yes/No buttons activate once two on-chain outcomes are available for this market.
            </p>
          ) : null}
        </div>

        <div className="mt-4">
          <p className="text-sm font-semibold text-slate-100">
            Bet on {selectedOutcome?.label ?? "an outcome"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {`Enter how many SHC you want to risk on this side. Minimum ${MIN_BUY_SHC} SHC.`}
          </p>
        </div>

        <div className="mt-4 grid gap-3">
          <Input
            value={buyAmount}
            onChange={(e) => setBuyAmount(e.target.value)}
            placeholder="Amount to bet in SHC"
          />
          <div className="rounded-xl border border-slate-800 p-3 text-sm">
            <p className="text-slate-400">Estimated shares</p>
            <p className="mt-1 font-semibold text-slate-100">
              {buyEstimateShares.toLocaleString(undefined, {
                maximumFractionDigits: 3,
              })}
            </p>
          </div>
          <Button
            onClick={onBuy}
            disabled={
              loading ||
              !selectedOutcome ||
              !isMarketOpen ||
              !idlReady ||
              !walletConnected ||
              !canWriteToChain ||
              !hasInitializedOutcomes ||
              buyBaseUnits <= 0n ||
              belowMinimumBuy ||
              insufficientBalance
            }
          >
            Bet {selectedOutcome?.label ?? ""}
          </Button>
          {belowMinimumBuy ? (
            <p className="text-xs text-amber-300">
              Minimum order size is {MIN_BUY_SHC} SHC.
            </p>
          ) : null}
          {insufficientBalance ? (
            <p className="text-xs text-amber-300">
              You only have {shcBalance.uiAmount.toLocaleString()} SHC available.
            </p>
          ) : null}
          {!isMarketOpen && selectedMarket ? (
            <p className="text-xs text-slate-400">
              Betting is only available while the on-chain market status is open.
            </p>
          ) : null}
          {selectedMarket && !hasInitializedOutcomes ? (
            <p className="text-xs text-amber-300">
              This market has no initialized outcomes to buy yet.
            </p>
          ) : null}
        </div>
      </div>

      {canClaim ? (
        <div className="mt-4 rounded-xl border border-violet-500/20 bg-violet-500/10 p-4">
          <p className="text-sm font-semibold text-violet-100">
            Claim winnings
          </p>
          <p className="mt-1 text-sm text-violet-50">
            You hold {formatDisplayAmount(claimablePosition?.shares ?? 0n)} winning shares on{" "}
            {
              selectedMarket?.outcomes.find(
                (outcome) =>
                  outcome.outcomeIndex === selectedMarket.market.winningOutcomeIndex,
              )?.label
            }.
          </p>
          <Button
            className="mt-3"
            variant="outline"
            onClick={onClaim}
            disabled={loading || !idlReady || !walletConnected || !canWriteToChain}
          >
            Claim payout
          </Button>
        </div>
      ) : null}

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

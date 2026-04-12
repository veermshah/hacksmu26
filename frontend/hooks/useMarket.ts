"use client";

import type { Idl } from "@coral-xyz/anchor";
import { useCallback, useMemo, useState } from "react";
import {
  buyShares,
  claimPayout,
  closeMarket,
  fetchMarketDetailsFromChain,
  fetchMarketsFromChain,
  initializeMarket,
  initializeOutcomes,
  resolveMarket,
  sellShares,
} from "../lib/solana/program";
import type {
  BuySharesInput,
  ClaimPayoutInput,
  CloseMarketInput,
  InitializeMarketInput,
  InitializeOutcomesInput,
  MarketDetailsView,
  MarketView,
  ResolveMarketInput,
  SellSharesInput,
} from "../types/onchain";
import { useHackOddsProgram } from "./useHackOddsProgram";

export function useMarket(idl?: Idl) {
  const {
    walletSigner,
    walletAddress,
    walletConnected,
    readEnvErrors,
    writeEnvErrors,
    canReadFromChain,
    canWriteToChain,
    hasMissingEnv,
  } = useHackOddsProgram(idl);

  const [markets, setMarkets] = useState<MarketView[]>([]);
  const [selectedMarket, setSelectedMarket] = useState<MarketDetailsView | null>(null);
  const [recentSignatures, setRecentSignatures] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addSignature = useCallback((signature: string) => {
    setRecentSignatures((prev) => [signature, ...prev].slice(0, 10));
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const readBlockerMessage = useMemo(() => readEnvErrors[0] ?? "On-chain reads are not configured.", [readEnvErrors]);
  const writeBlockerMessage = useMemo(() => {
    if (!walletConnected) {
      return "Connect wallet to submit on-chain transactions.";
    }

    return writeEnvErrors[0] ?? "On-chain writes are not configured.";
  }, [walletConnected, writeEnvErrors]);

  const loadMarkets = useCallback(async () => {
    if (!canReadFromChain) {
      setMarkets([]);
      setError(readBlockerMessage);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const data = await fetchMarketsFromChain(idl);
      setMarkets(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch markets from chain.");
    } finally {
      setLoading(false);
    }
  }, [canReadFromChain, idl, readBlockerMessage]);

  const loadMarketDetails = useCallback(
    async (marketSlug: string) => {
      if (!canReadFromChain) {
        setSelectedMarket(null);
        setError(readBlockerMessage);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        const data = await fetchMarketDetailsFromChain(marketSlug, idl);
        setSelectedMarket(data);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to fetch market details.");
      } finally {
        setLoading(false);
      }
    },
    [canReadFromChain, idl, readBlockerMessage],
  );

  const runWriteAction = useCallback(
    async <T,>(action: () => Promise<T>) => {
      if (!walletConnected || !canWriteToChain) {
        setError(writeBlockerMessage);
        throw new Error(writeBlockerMessage);
      }

      try {
        setError(null);
        return await action();
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "On-chain transaction failed.";
        setError(message);
        throw error;
      }
    },
    [walletConnected, canWriteToChain, writeBlockerMessage],
  );

  const actions = useMemo(
    () => ({
      initializeMarket: async (input: InitializeMarketInput) => {
        const signature = await runWriteAction(() => initializeMarket(input, walletSigner, idl));
        addSignature(signature);
        return signature;
      },
      initializeOutcomes: async (input: InitializeOutcomesInput) => {
        const signature = await runWriteAction(() => initializeOutcomes(input, walletSigner, idl));
        addSignature(signature);
        return signature;
      },
      buyShares: async (input: BuySharesInput) => {
        const signature = await runWriteAction(() => buyShares(input, walletSigner, idl));
        addSignature(signature);
        return signature;
      },
      sellShares: async (input: SellSharesInput) => {
        const signature = await runWriteAction(() => sellShares(input, walletSigner, idl));
        addSignature(signature);
        return signature;
      },
      closeMarket: async (input: CloseMarketInput) => {
        const signature = await runWriteAction(() => closeMarket(input, walletSigner, idl));
        addSignature(signature);
        return signature;
      },
      resolveMarket: async (input: ResolveMarketInput) => {
        const signature = await runWriteAction(() => resolveMarket(input, walletSigner, idl));
        addSignature(signature);
        return signature;
      },
      claimPayout: async (input: ClaimPayoutInput) => {
        const signature = await runWriteAction(() => claimPayout(input, walletSigner, idl));
        addSignature(signature);
        return signature;
      },
    }),
    [walletSigner, idl, addSignature, runWriteAction],
  );

  return {
    hasMissingEnv,
    walletAddress,
    walletConnected,
    canReadFromChain,
    canWriteToChain,
    readEnvErrors,
    writeEnvErrors,
    loading,
    error,
    markets,
    selectedMarket,
    recentSignatures,
    clearError,
    loadMarkets,
    loadMarketDetails,
    ...actions,
  };
}

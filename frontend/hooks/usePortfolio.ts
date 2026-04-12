"use client";

import type { Idl } from "@coral-xyz/anchor";
import { useCallback, useEffect, useState } from "react";
import { fetchUserPositionsFromChain } from "../lib/solana/program";
import { getShcBalance } from "../lib/solana/token";
import type { PositionView } from "../types/onchain";
import { useHackOddsProgram } from "./useHackOddsProgram";

export function usePortfolio(idl?: Idl) {
  const {
    walletSigner,
    walletConnected,
    readEnvErrors,
    writeEnvErrors,
    canReadFromChain,
    canWriteToChain,
    hasMissingEnv,
  } = useHackOddsProgram(idl);
  const walletAddress = walletSigner.publicKey?.toBase58();

  const [positions, setPositions] = useState<PositionView[]>([]);
  const [shcBalance, setShcBalance] = useState<{ amount: bigint; uiAmount: number }>({
    amount: 0n,
    uiAmount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshPortfolio = useCallback(async () => {
    if (!walletSigner.publicKey) {
      setPositions([]);
      setShcBalance({ amount: 0n, uiAmount: 0 });
      setError("Connect wallet to view portfolio.");
      return;
    }

    if (!canReadFromChain) {
      setPositions([]);
      setShcBalance({ amount: 0n, uiAmount: 0 });
      setError(readEnvErrors[0] ?? "On-chain portfolio reads are not configured.");
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const walletAddress = walletSigner.publicKey.toBase58();
      const [chainPositions, balance] = await Promise.all([
        fetchUserPositionsFromChain(walletAddress, idl),
        canWriteToChain
          ? getShcBalance(walletAddress)
          : Promise.resolve({ amount: 0n, uiAmount: 0 }),
      ]);

      setPositions(chainPositions);
      setShcBalance(balance);
      setError(canWriteToChain ? null : writeEnvErrors[0] ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch portfolio from chain.");
    } finally {
      setLoading(false);
    }
  }, [walletSigner.publicKey, canReadFromChain, canWriteToChain, idl, readEnvErrors, writeEnvErrors]);

  useEffect(() => {
    if (!walletAddress) {
      setPositions([]);
      setShcBalance({ amount: 0n, uiAmount: 0 });
      setError(null);
      return;
    }

    refreshPortfolio().catch(() => {
      // Error is surfaced by hook state.
    });
  }, [walletAddress, refreshPortfolio]);

  return {
    hasMissingEnv,
    walletConnected,
    canReadFromChain,
    walletAddress,
    loading,
    error,
    positions,
    shcBalance,
    refreshPortfolio,
  };
}

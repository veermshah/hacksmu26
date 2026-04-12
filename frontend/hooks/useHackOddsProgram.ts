"use client";

import type { Idl } from "@coral-xyz/anchor";
import { useWallet } from "@solana/wallet-adapter-react";
import { useMemo } from "react";
import { getHackOddsProgramId } from "../lib/anchor/client";
import { createSolanaConnection, getSolanaNetwork, getSolanaRpcUrl } from "../lib/solana/connection";
import { getBundledHackOddsIdl } from "../lib/solana/idl";
import type { WalletSigner } from "../types/onchain";

export function useHackOddsProgram(idl?: Idl) {
  const wallet = useWallet();

  const walletSigner = useMemo<WalletSigner>(
    () => ({
      publicKey: wallet.publicKey,
      connected: wallet.connected,
      signTransaction: wallet.signTransaction,
      signAllTransactions: wallet.signAllTransactions,
      sendTransaction: wallet.sendTransaction,
    }),
    [
      wallet.publicKey,
      wallet.connected,
      wallet.signTransaction,
      wallet.signAllTransactions,
      wallet.sendTransaction,
    ],
  );

  const readEnvErrors = useMemo(() => {
    const errors: string[] = [];
    try {
      getSolanaNetwork();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Solana network configuration is invalid.");
    }
    if (!process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID) {
      errors.push("NEXT_PUBLIC_HACKODDS_PROGRAM_ID is missing");
    }
    return errors;
  }, []);

  const writeEnvErrors = useMemo(() => {
    const errors = [...readEnvErrors];
    if (!process.env.NEXT_PUBLIC_SHC_MINT) {
      errors.push("NEXT_PUBLIC_SHC_MINT is missing");
    }
    return errors;
  }, [readEnvErrors]);

  const programId = useMemo(() => {
    try {
      return getHackOddsProgramId();
    } catch {
      return null;
    }
  }, []);

  const connection = useMemo(() => {
    try {
      return createSolanaConnection();
    } catch {
      return null;
    }
  }, []);

  const network = useMemo(() => {
    try {
      return getSolanaNetwork();
    } catch {
      return null;
    }
  }, []);

  const rpcUrl = useMemo(() => {
    try {
      return getSolanaRpcUrl();
    } catch {
      return null;
    }
  }, []);

  return {
    idl: idl ?? getBundledHackOddsIdl(),
    walletSigner,
    walletAddress: wallet.publicKey?.toBase58() ?? null,
    walletConnected: wallet.connected,
    connection,
    network,
    rpcUrl,
    programId,
    readEnvErrors,
    writeEnvErrors,
    envErrors: writeEnvErrors,
    canReadFromChain: readEnvErrors.length === 0,
    canWriteToChain: writeEnvErrors.length === 0,
    hasMissingEnv: writeEnvErrors.length > 0,
  };
}

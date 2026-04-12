"use client";

import type { Idl } from "@coral-xyz/anchor";
import { useMemo } from "react";
import { getBundledHackOddsIdl } from "../lib/solana/idl";

interface UseHackOddsIdlResult {
  idl?: Idl;
  loading: boolean;
  error: string | null;
}

export function useHackOddsIdl(): UseHackOddsIdlResult {
  const idl = useMemo<Idl>(() => getBundledHackOddsIdl(), []);

  return { idl, loading: false, error: null };
}

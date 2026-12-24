"use server";

import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { buyIx, claimIx, registerUserIx, sellIx } from "../../lib/solana/instructions";
import { fetchUserAccount } from "../../lib/solana/program";
import { isProgramConfigured } from "../../lib/solana/program-id";
import { toMicro } from "@/lib/lmsr";
import { ingestSignature } from "@/lib/server/indexer";
import { getRateLimiter, LIMITS } from "@/lib/server/rate-limit";
import { getSession } from "@/lib/server/session";
import { assemble, errorText, payerFor, resolveMarketAddress, type BuiltTransaction } from "@/lib/server/tx-builder";
import type { RegisterBuildResult } from "@/lib/solana/signup-grant";

export type TxActionResult = ({ ok: true } & BuiltTransaction) | { ok: false; error: string };

async function wallet(): Promise<PublicKey | null> {
  const session = await getSession();
  return session ? new PublicKey(session.wallet) : null;
}

const Trade = z.object({
  slug: z.string().min(1).max(128),
  side: z.enum(["buy", "sell"]),
  outcome: z.number().int().min(0).max(7),
  /** Whole shares (6 decimals allowed). */
  shares: z.number().positive().max(1e12),
  /** buy: max cost in credits; sell: min proceeds in credits. */
  limit: z.number().nonnegative().max(1e12),
});

/** Builds a buy or sell for the signed-in wallet (prepends register_user on a first buy). */
export async function buildTradeTransaction(input: z.input<typeof Trade>): Promise<TxActionResult> {
  const user = await wallet();
  if (!user) return { ok: false, error: "Sign in first." };
  if (!isProgramConfigured()) return { ok: false, error: "Trading is not configured." };
  const parsed = Trade.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid trade." };
  const { slug, side, outcome, shares, limit } = parsed.data;
  try {
    const market = await resolveMarketAddress(slug);
    const payer = payerFor(user);
    const microShares = toMicro(shares);
    if (microShares <= 0n) return { ok: false, error: "Amount is too small." };
    const ixs = [];
    if (side === "buy") {
      if (!(await fetchUserAccount(user))) ixs.push(registerUserIx({ payer: payer.payer, authority: user }));
      // Round the cap up so a cost of exactly `limit` still passes.
      const maxCost = BigInt(Math.ceil(limit * 1_000_000));
      ixs.push(buyIx({ payer: payer.payer, authority: user, market, outcome, shares: microShares, maxCost }));
    } else {
      const minProceeds = BigInt(Math.floor(limit * 1_000_000));
      ixs.push(sellIx({ payer: payer.payer, authority: user, market, outcome, shares: microShares, minProceeds }));
    }
    return { ok: true, ...(await assemble(ixs, payer)) };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

export async function buildClaimTransaction(input: { slug: string }): Promise<TxActionResult> {
  const user = await wallet();
  if (!user) return { ok: false, error: "Sign in first." };
  if (!isProgramConfigured()) return { ok: false, error: "Trading is not configured." };
  try {
    const market = await resolveMarketAddress(String(input?.slug ?? ""));
    const payer = payerFor(user);
    return { ok: true, ...(await assemble([claimIx({ payer: payer.payer, authority: user, market })], payer)) };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

/**
 * Claims the free signup grant (register_user) for the signed-in wallet. Onboarding and the
 * first signed-in visit call this; buildTradeTransaction still prepends register_user on a
 * first buy as a fallback.
 */
export async function buildRegisterTransaction(): Promise<RegisterBuildResult> {
  const user = await wallet();
  if (!user) return { ok: false, error: "Sign in first." };
  if (!isProgramConfigured()) return { ok: false, error: "Trading is not configured.", reason: "not-configured" };
  try {
    if (await fetchUserAccount(user)) return { ok: false, error: "Already registered.", reason: "already-registered" };
    const payer = payerFor(user);
    return { ok: true, ...(await assemble([registerUserIx({ payer: payer.payer, authority: user })], payer)) };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

/**
 * Refreshes the read cache for a transaction the wallet sent itself (the sponsor path does
 * this automatically). Rate limited per wallet like sponsorship.
 */
export async function refreshAfterTransaction(signature: string): Promise<{ ok: boolean }> {
  const session = await getSession();
  if (!session || typeof signature !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) return { ok: false };
  const limit = await getRateLimiter().take(`refresh:wallet:${session.wallet}`, LIMITS.sponsorSession);
  if (!limit.allowed) return { ok: false };
  try {
    await ingestSignature(signature);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  closeMarket as closeMarketAction,
  createEvent as createEventAction,
  createMarket as createMarketAction,
  resolveMarket as resolveMarketAction,
} from "@/actions/organizer-actions";
import { refreshAfterTransaction } from "@/actions/tx-actions";
import { useSessionContext } from "@/lib/privy/session-context";
import { signAndSend, type BuiltTransaction } from "@/lib/solana/submit";

/**
 * Organizer writes: events are off-chain (server action only); market create, close and
 * resolve are built by server actions, signed by the organizer's wallet and sent gasless.
 * Amounts are whole credits.
 */

export interface CreateEventInput {
  name: string;
  startsAt: string;
  endsAt: string;
  description?: string;
}

export interface CreateMarketInput {
  eventSlug: string;
  question: string;
  outcomes: string[];
  closeTime: string;
  /** LMSR liquidity b in whole credits (bounded by Config.max_liquidity_b). */
  liquidityB: number;
  rules: string;
  resolutionSource: string;
  description?: string;
}

type ActionResult = ({ ok: true } & BuiltTransaction) | { ok: false; error: string };

export function useOrganizer() {
  const session = useSessionContext();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const guard = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      setPending(true);
      setError(null);
      try {
        if (!session.wallet) throw new Error("Sign in first.");
        const result = await fn();
        router.refresh();
        return result;
      } catch (e) {
        setError(e);
        throw e;
      } finally {
        setPending(false);
      }
    },
    [session.wallet, router],
  );

  const send = useCallback(
    async (result: ActionResult) => {
      if (!result.ok) throw new Error(result.error);
      const signer = session.getSigner();
      if (!signer) throw new Error("Reconnect the wallet you signed in with.");
      return signAndSend(result, signer, refreshAfterTransaction);
    },
    [session],
  );

  const createEvent = useCallback(
    (input: CreateEventInput) =>
      guard(async () => {
        const result = await createEventAction(input);
        if (!result.ok) throw new Error(result.error);
        return { slug: result.slug, inviteCode: result.inviteCode };
      }),
    [guard],
  );

  const createMarket = useCallback(
    (input: CreateMarketInput) =>
      guard(async () => {
        const result = await createMarketAction(input);
        const signature = await send(result);
        return { slug: result.ok ? result.slug : null, signature };
      }),
    [guard, send],
  );

  const closeMarket = useCallback(
    (slug: string) => guard(async () => ({ signature: await send(await closeMarketAction(slug)) })),
    [guard, send],
  );

  const resolveMarket = useCallback(
    (slug: string, winningOutcome: number) =>
      guard(async () => ({ signature: await send(await resolveMarketAction(slug, winningOutcome)) })),
    [guard, send],
  );

  return useMemo(
    () => ({ createEvent, createMarket, closeMarket, resolveMarket, pending, error }),
    [createEvent, createMarket, closeMarket, resolveMarket, pending, error],
  );
}

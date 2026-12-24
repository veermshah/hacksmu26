"use server";

import { PublicKey } from "@solana/web3.js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { closeMarketIx, createMarketIx, resolveMarketIx } from "../../lib/solana/instructions";
import { slugHash } from "../../lib/solana/pdas";
import { fetchConfig, fetchMarketByAddress } from "../../lib/solana/program";
import { isProgramConfigured } from "../../lib/solana/program-id";
import { getRoleOnchain, type AppRole } from "@/lib/server/roles";
import { getSession } from "@/lib/server/session";
import { assemble, errorText, payerFor, randomSuffix, resolveMarketAddress, slugify, type BuiltTransaction } from "@/lib/server/tx-builder";
import { createAdminSupabaseClient } from "@/supabase/server";

/**
 * Organizer writes. Every action checks the SIWS session and the on-chain role (admin or
 * active Organizer). Chain writes return an unsigned transaction: the organizer's wallet
 * signs it and the client sends it through /api/tx/sponsor (or the wallet pays).
 */

type Fail = { ok: false; error: string };

async function requireOrganizer(): Promise<{ wallet: PublicKey; role: AppRole } | Fail> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Sign in first." };
  if (!isProgramConfigured()) return { ok: false, error: "The program is not configured." };
  let role: AppRole;
  try {
    role = await getRoleOnchain(session.wallet);
  } catch {
    return { ok: false, error: "Could not check your organizer status. Try again." };
  }
  if (role === "player") return { ok: false, error: "Only approved organizers can do this." };
  return { wallet: new PublicKey(session.wallet), role };
}

const isFail = (v: unknown): v is Fail => typeof v === "object" && v !== null && (v as Fail).ok === false;

const utf8Len = (s: string) => new TextEncoder().encode(s).length;
const isoDate = z.string().refine((s) => Number.isFinite(Date.parse(s)), "Invalid date");

const EventInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    startsAt: isoDate,
    endsAt: isoDate,
    description: z.string().trim().max(1000).optional(),
  })
  .refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt), "The event must end after it starts.");

export async function createEvent(
  input: z.input<typeof EventInput>,
): Promise<{ ok: true; slug: string; inviteCode: string } | Fail> {
  const auth = await requireOrganizer();
  if (isFail(auth)) return auth;
  const parsed = EventInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid event." };
  const db = createAdminSupabaseClient();
  if (!db) return { ok: false, error: "Events need Supabase to be configured." };

  const { name, startsAt, endsAt, description } = parsed.data;
  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = `${slugify(name, 40)}-${randomSuffix(4)}`;
    const inviteCode = randomSuffix(8);
    const { error } = await db.from("events").insert({
      slug,
      name,
      description: description || null,
      organizer_wallet: auth.wallet.toBase58(),
      starts_at: new Date(startsAt).toISOString(),
      ends_at: new Date(endsAt).toISOString(),
      invite_code: inviteCode,
    });
    if (!error) {
      revalidatePath("/organizer");
      return { ok: true, slug, inviteCode };
    }
    if (error.code !== "23505") return { ok: false, error: "Could not save the event." };
  }
  return { ok: false, error: "Could not save the event. Try again." };
}

async function eventOwnedBy(eventSlug: string, wallet: PublicKey, role: AppRole) {
  const db = createAdminSupabaseClient();
  if (!db) return { ok: false as const, error: "Events need Supabase to be configured." };
  const { data } = await db.from("events").select("id, organizer_wallet").eq("slug", eventSlug).maybeSingle();
  const event = data as { id: string; organizer_wallet: string } | null;
  if (!event) return { ok: false as const, error: "Event not found." };
  if (role !== "admin" && event.organizer_wallet !== wallet.toBase58()) {
    return { ok: false as const, error: "You can only add markets to your own events." };
  }
  return { ok: true as const, eventId: event.id, db };
}

const MarketInput = z.object({
  eventSlug: z.string().min(1).max(64),
  question: z.string().trim().min(5).refine((s) => utf8Len(s) <= 160, "Questions are limited to 160 bytes."),
  outcomes: z
    .array(z.string().trim().min(1).refine((s) => utf8Len(s) <= 32, "Outcome labels are limited to 32 bytes."))
    .min(2, "Markets need 2 to 8 outcomes.")
    .max(8, "Markets need 2 to 8 outcomes.")
    .refine((list) => new Set(list.map((s) => s.toLowerCase())).size === list.length, "Outcome labels must be unique."),
  closeTime: isoDate.refine((s) => Date.parse(s) > Date.now() + 60_000, "Close time must be in the future."),
  /** LMSR liquidity b in whole credits. */
  liquidityB: z.number().positive().max(1_000_000),
  rules: z.string().trim().min(1).max(2000),
  resolutionSource: z.string().trim().min(1).max(500),
  description: z.string().trim().max(1000).optional(),
});

/**
 * Saves the market's metadata (hidden until the chain has it) and returns the
 * create_market transaction for the organizer to sign. The indexer links the two by
 * slug hash once the transaction lands.
 */
export async function createMarket(
  input: z.input<typeof MarketInput>,
): Promise<({ ok: true; slug: string } & BuiltTransaction) | Fail> {
  const auth = await requireOrganizer();
  if (isFail(auth)) return auth;
  const parsed = MarketInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid market." };
  const m = parsed.data;

  const liquidityB = BigInt(Math.round(m.liquidityB * 1_000_000));
  try {
    const config = await fetchConfig();
    if (!config) return { ok: false, error: "The program is not initialized yet." };
    if (liquidityB > config.maxLiquidityB) {
      return { ok: false, error: `Liquidity is capped at ${Number(config.maxLiquidityB) / 1_000_000} credits.` };
    }
  } catch (error) {
    return { ok: false, error: `Could not read program config: ${errorText(error)}` };
  }

  const owned = await eventOwnedBy(m.eventSlug, auth.wallet, auth.role);
  if (!owned.ok) return owned;

  const slug = `${slugify(m.question)}-${randomSuffix()}`;
  const { error } = await owned.db.from("markets").insert({
    slug,
    slug_hash: Buffer.from(slugHash(slug)).toString("hex"),
    event_id: owned.eventId,
    creator_wallet: auth.wallet.toBase58(),
    question: m.question,
    description: m.description || null,
    rules: m.rules,
    resolution_source: m.resolutionSource,
    outcome_labels: m.outcomes,
    liquidity_b: liquidityB.toString(),
    close_time: new Date(m.closeTime).toISOString(),
    status: "pending",
  });
  if (error) return { ok: false, error: "Could not save the market." };

  try {
    const payer = payerFor(auth.wallet);
    const ix = createMarketIx({
      payer: payer.payer,
      creator: auth.wallet,
      slug,
      question: m.question,
      outcomeLabels: m.outcomes,
      liquidityB,
      closeTime: BigInt(Math.floor(Date.parse(m.closeTime) / 1000)),
      asOrganizer: auth.role !== "admin",
    });
    return { ok: true, slug, ...(await assemble([ix], payer)) };
  } catch (error) {
    await owned.db.from("markets").delete().eq("slug", slug).eq("status", "pending");
    return { ok: false, error: errorText(error) };
  }
}

async function marketForAuthority(slug: string, wallet: PublicKey, role: AppRole) {
  const address = await resolveMarketAddress(slug);
  const market = await fetchMarketByAddress(address);
  if (!market) return { ok: false as const, error: "Market not found on chain." };
  if (role !== "admin" && !market.creator.equals(wallet)) {
    return { ok: false as const, error: "Only the market's creator or the admin can do this." };
  }
  return { ok: true as const, address, market };
}

export async function closeMarket(slug: string): Promise<({ ok: true } & BuiltTransaction) | Fail> {
  const auth = await requireOrganizer();
  if (isFail(auth)) return auth;
  try {
    const found = await marketForAuthority(String(slug), auth.wallet, auth.role);
    if (!found.ok) return found;
    if (found.market.status !== "open") return { ok: false, error: "Market is already closed." };
    const payer = payerFor(auth.wallet);
    return { ok: true, ...(await assemble([closeMarketIx({ payer: payer.payer, authority: auth.wallet, market: found.address })], payer)) };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

export async function resolveMarket(
  slug: string,
  winningOutcome: number,
): Promise<({ ok: true } & BuiltTransaction) | Fail> {
  const auth = await requireOrganizer();
  if (isFail(auth)) return auth;
  try {
    const found = await marketForAuthority(String(slug), auth.wallet, auth.role);
    if (!found.ok) return found;
    if (!Number.isInteger(winningOutcome) || winningOutcome < 0 || winningOutcome >= found.market.outcomeLabels.length) {
      return { ok: false, error: "Pick a valid outcome." };
    }
    if (found.market.status !== "closed") return { ok: false, error: "Close the market before resolving it." };
    const payer = payerFor(auth.wallet);
    const ix = resolveMarketIx({ payer: payer.payer, authority: auth.wallet, market: found.address, winningOutcome });
    return { ok: true, ...(await assemble([ix], payer)) };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

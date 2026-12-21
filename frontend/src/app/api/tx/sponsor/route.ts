import { PublicKey, Transaction } from "@solana/web3.js";
import { after } from "next/server";
import { z } from "zod";
import { createSolanaConnection } from "../../../../../lib/solana/connection";
import { getHackOddsProgramId, isProgramConfigured } from "../../../../../lib/solana/program-id";
import { ingestSignature } from "@/lib/server/indexer";
import { getRateLimiter, LIMITS } from "@/lib/server/rate-limit";
import { clientIp, jsonError, readJson } from "@/lib/server/request";
import { getSession } from "@/lib/server/session";
import {
  checkSponsoredTransaction,
  isVersionedTransaction,
  loadFeePayer,
  simulate,
  waitForConfirmation,
} from "@/lib/server/sponsor";
import { claimSponsoredRegistration, releaseSponsoredRegistration } from "@/lib/server/sponsor-registrations";

export const maxDuration = 30;

/** Public sponsor info so the client can set the fee payer and `payer` account. */
export async function GET() {
  const feePayer = loadFeePayer();
  return Response.json(
    {
      enabled: Boolean(feePayer) && isProgramConfigured(),
      feePayer: feePayer?.publicKey.toBase58() ?? null,
      programId: isProgramConfigured() ? getHackOddsProgramId().toBase58() : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

const Body = z.object({ transaction: z.string().min(1).max(4096) });

export async function POST(request: Request) {
  const feePayer = loadFeePayer();
  if (!feePayer || !isProgramConfigured()) return jsonError(503, "Gasless transactions are not configured.");

  const session = await getSession();
  if (!session) return jsonError(401, "Sign in first.");

  const limiter = getRateLimiter();
  const [bySession, byIp] = await Promise.all([
    limiter.take(`sponsor:wallet:${session.wallet}`, LIMITS.sponsorSession),
    limiter.take(`sponsor:ip:${clientIp(request.headers)}`, LIMITS.sponsorIp),
  ]);
  if (!bySession.allowed || !byIp.allowed) {
    return jsonError(429, "Too many transactions. Slow down a little.", {
      retryAfter: Math.max(bySession.retryAfterSeconds, byIp.retryAfterSeconds),
    });
  }

  const parsed = Body.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(400, "Expected JSON { transaction: base64 }.");

  const raw = new Uint8Array(Buffer.from(parsed.data.transaction, "base64"));
  if (isVersionedTransaction(raw)) return jsonError(400, "Only legacy transactions are sponsored.");
  let tx: Transaction;
  try {
    tx = Transaction.from(raw);
  } catch {
    return jsonError(400, "Could not decode transaction.");
  }

  const check = checkSponsoredTransaction(tx, {
    feePayer: feePayer.publicKey,
    programId: getHackOddsProgramId(),
    sessionWallet: new PublicKey(session.wallet),
  });
  if (!check.ok) return jsonError(400, check.error);

  tx.partialSign(feePayer);
  const connection = createSolanaConnection();

  let sim;
  try {
    sim = await simulate(connection, tx);
  } catch (error) {
    console.error("[sponsor] simulate", error);
    return jsonError(502, "Could not reach Solana. Try again.");
  }
  if (sim.err) {
    return jsonError(400, "Transaction would fail.", { simulationError: sim.err, logs: sim.logs?.slice(-20) ?? [] });
  }

  if (check.registersUser && !(await claimSponsoredRegistration(session.wallet))) {
    return jsonError(409, "This wallet's free signup was already sponsored.");
  }

  let signature: string;
  try {
    signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 3 });
  } catch (error) {
    if (check.registersUser) await releaseSponsoredRegistration(session.wallet);
    console.error("[sponsor] send", error);
    return jsonError(502, "Could not send transaction. Try again.");
  }

  const status = await waitForConfirmation(connection, signature);
  if (status.err && check.registersUser) await releaseSponsoredRegistration(session.wallet);
  if (status.confirmed) {
    after(() => ingestSignature(signature).catch((e) => console.error("[sponsor] cache refresh", e)));
  }

  return Response.json(
    { signature, confirmed: status.confirmed, error: status.err ?? null, instructions: check.instructions },
    { status: status.err ? 400 : 200, headers: { "Cache-Control": "no-store" } },
  );
}

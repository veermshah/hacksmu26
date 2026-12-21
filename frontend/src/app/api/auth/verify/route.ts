import { z } from "zod";
import { consumeNonce } from "@/lib/server/nonce-store";
import { jsonError, readJson } from "@/lib/server/request";
import { getChainId, getExpectedDomain, getSessionSecret, startSession } from "@/lib/server/session";
import { verifySiwsMessage } from "@/lib/server/siws-verify";

const Body = z.object({
  message: z.string().min(1).max(2048),
  /** base58-encoded ed25519 signature over the UTF-8 message bytes. */
  signature: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  if (!getSessionSecret()) return jsonError(503, "Sign-in is not configured on this server.");
  const parsed = Body.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(400, "Expected JSON { message, signature }.");

  const expectedDomain = await getExpectedDomain();
  if (!expectedDomain) return jsonError(400, "Missing host.");

  const check = verifySiwsMessage({
    message: parsed.data.message,
    signature: parsed.data.signature,
    expectedDomain,
    expectedChainId: getChainId(),
  });
  if (!check.ok) return jsonError(401, check.error);

  let fresh = false;
  try {
    fresh = await consumeNonce(check.fields.nonce);
  } catch (error) {
    console.error("[auth/verify]", error);
    return jsonError(503, "Sign-in is temporarily unavailable.");
  }
  if (!fresh) return jsonError(401, "Sign-in nonce is invalid, expired or already used.");

  const session = await startSession(check.fields.address);
  return Response.json(
    { wallet: session.wallet, expiresAt: session.expiresAt.toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

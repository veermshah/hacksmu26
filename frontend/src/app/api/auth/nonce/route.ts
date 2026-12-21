import { issueNonce } from "@/lib/server/nonce-store";
import { getRateLimiter, LIMITS } from "@/lib/server/rate-limit";
import { clientIp, jsonError } from "@/lib/server/request";
import { getChainId } from "@/lib/server/session";

export async function POST(request: Request) {
  const limit = await getRateLimiter().take(`nonce:ip:${clientIp(request.headers)}`, LIMITS.authNonceIp);
  if (!limit.allowed) {
    return jsonError(429, "Too many sign-in attempts. Try again shortly.", { retryAfter: limit.retryAfterSeconds });
  }
  try {
    const { nonce, expiresAt } = await issueNonce();
    return Response.json(
      { nonce, expiresAt, chainId: getChainId() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[auth/nonce]", error);
    return jsonError(503, "Sign-in is temporarily unavailable.");
  }
}

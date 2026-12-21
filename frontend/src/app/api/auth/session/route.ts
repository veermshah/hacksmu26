import { getSession } from "@/lib/server/session";

/** Lets the client hook learn whether its cookie is still valid. */
export async function GET() {
  const session = await getSession();
  return Response.json(
    session ? { wallet: session.wallet, expiresAt: session.expiresAt.toISOString() } : { wallet: null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
